#!/usr/bin/env python3
"""Parse the VK HTML export (messages + wall) into life JSON.

Messages are read from ``data/vk/messages/<peer>/*.html``.  The export is
windows-1251.  Message and post ids are stable and deduplicated; the resulting
files replace the old VK imports completely.

  python3 scripts/vk_html_export.py --dir data/vk \
      --messages data/vk.json --posts data/vk_posts.json
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime
from html.parser import HTMLParser

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
    "янв": 1, "фев": 2, "мар": 3, "апр": 4, "май": 5, "июн": 6,
    "июл": 7, "авг": 8, "сен": 9, "окт": 10, "ноя": 11, "дек": 12,
}
OWNER = os.environ.get("VK_OWNER_NAME", "Me")
OWNER_NAMES = {x.strip().lower() for x in os.environ.get("VK_OWNER_NAMES", "me").split(",") if x.strip()}
STOP_NAMES = set("""
привет здравствуй здравствуйте доброе добрый доброго спасибо пожалуйста
да нет ну ага угу ок хорошо конечно извини прости пока свидания
как что это ты вы я он она мы они ладно давай слушай кстати отлично
класс классно круто ого норм точно ясно жаль дома завтра сегодня
красотка солнце зайка кот котенок дорогая милая любимая родная
человек парень девушка друг подруга
если пришли блин почти можно слушай давай ничего вообще кстати
""".split())
NICK = {
    "шур": "Шура", "саш": "Саша", "паш": "Паша", "миш": "Миша",
    "вов": "Вова", "дим": "Дима", "кать": "Катя", "насть": "Настя",
    "маш": "Маша", "даш": "Даша", "юр": "Юра", "сер": "Серёжа",
    "федь": "Федя", "вить": "Витя", "коль": "Коля", "тём": "Тёма",
    "илюх": "Илья", "дан": "Даня",
}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def clean(s):
    s = html.unescape(s or "").replace("\u200b", "")
    s = s.replace("\r", "")
    s = re.sub(r"[ \t]+\n", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def month_num(name):
    return MONTHS.get((name or "").lower()[:3])


def parse_header_date(header):
    # "You, at 10:07:25 pm on 29 May 2008"
    m = re.search(r"at\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?\s+on\s+(\d{1,2})\s+([A-Za-zА-Яа-я]+)\s+(\d{4})", header, re.I)
    if not m:
        return None
    hh, mm, ss, ap, day, mon, year = m.groups()
    hh, mm, ss = int(hh), int(mm), int(ss or 0)
    if ap:
        if ap.lower() == "pm" and hh != 12:
            hh += 12
        elif ap.lower() == "am" and hh == 12:
            hh = 0
    mo = month_num(mon)
    if not mo:
        return None
    try:
        return datetime(int(year), mo, int(day), hh, mm, ss)
    except ValueError:
        return None


class MessageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.in_msg = False
        self.msg_depth = 0
        self.header_depth = 0
        self.kludge_depth = 0
        self.header = []
        self.body = []
        self.msg_id = ""
        self.messages = []

    def handle_starttag(self, tag, attrs):
        if tag == "br":
            if self.in_msg and not self.header_depth and not self.kludge_depth:
                self.body.append("\n")
            return
        if tag != "div":
            return
        self.depth += 1
        cls = ""
        for k, v in attrs:
            if k == "class" and v:
                cls = v.split()
            if k == "data-id" and self.in_msg:
                self.msg_id = v or ""
        if "message" in cls and not self.in_msg:
            self.in_msg = True
            self.msg_depth = self.depth
            self.header_depth = self.kludge_depth = 0
            self.header = []
            self.body = []
            self.msg_id = ""
            for k, v in attrs:
                if k == "data-id":
                    self.msg_id = v or ""
            return
        if not self.in_msg:
            return
        if "message__header" in cls and not self.header_depth:
            self.header_depth = self.depth
        elif "kludges" in cls and not self.kludge_depth:
            self.kludge_depth = self.depth

    def handle_endtag(self, tag):
        if tag != "div":
            return
        if self.in_msg:
            if self.header_depth == self.depth:
                self.header_depth = 0
            if self.kludge_depth == self.depth:
                self.kludge_depth = 0
            if self.depth == self.msg_depth:
                self.flush()
                self.in_msg = False
        self.depth -= 1

    def handle_data(self, data):
        if not self.in_msg:
            return
        if self.header_depth:
            self.header.append(data)
        elif not self.kludge_depth:
            self.body.append(data)

    def flush(self):
        text = clean("".join(self.body))
        header = clean("".join(self.header))
        if not text or not header:
            return
        self.messages.append({"id": self.msg_id, "header": header, "text": text})


class WallParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.in_item = False
        self.item_depth = 0
        self.in_meta = 0
        self.in_kludge = 0
        self.in_link = 0
        self.body = []
        self.meta = []
        self.href = ""
        self.items = []

    def handle_starttag(self, tag, attrs):
        if tag == "br":
            if self.in_item and not self.in_meta and not self.in_kludge and not self.in_link:
                self.body.append("\n")
            return
        if tag != "div" and tag != "a":
            return
        if tag == "a":
            if self.in_item and not self.in_meta and not self.in_kludge:
                cls = ""
                href = ""
                for k, v in attrs:
                    if k == "class" and v:
                        cls = v
                    if k == "href" and v:
                        href = v
                if "post__link" in cls and not self.href:
                    self.href = href
                    self.in_link = 1
            return
        self.depth += 1
        cls = ""
        for k, v in attrs:
            if k == "class" and v:
                cls = v.split()
        if "item" in cls and not self.in_item:
            self.in_item = True
            self.item_depth = self.depth
            self.body = []
            self.meta = []
            self.href = ""
            self.in_meta = self.in_kludge = self.in_link = 0
            return
        if not self.in_item:
            return
        if "item__tertiary" in cls and not self.in_meta:
            self.in_meta = self.depth
        elif "kludges" in cls and not self.in_kludge:
            self.in_kludge = self.depth

    def handle_endtag(self, tag):
        if tag == "a":
            self.in_link = 0
            return
        if tag != "div":
            return
        if self.in_item:
            if self.in_meta == self.depth:
                self.in_meta = 0
            if self.in_kludge == self.depth:
                self.in_kludge = 0
            if self.depth == self.item_depth:
                self.flush()
                self.in_item = False
        self.depth -= 1

    def handle_data(self, data):
        if not self.in_item or self.in_link:
            return
        if self.in_meta:
            self.meta.append(data)
        elif not self.in_kludge:
            self.body.append(data)

    def flush(self):
        text = clean("".join(self.body))
        meta = clean("".join(self.meta))
        if not text or not self.href:
            return
        self.items.append({"href": self.href, "text": text, "meta": meta})


def chat_title(text):
    vals = re.findall(r'class="ui_crumb"[^>]*>(.*?)</div>', text, re.I | re.S)
    if not vals:
        return ""
    return clean(re.sub(r"<[^>]+>", "", vals[-1]))


def is_deleted_title(title):
    t = (title or "").strip().lower()
    return (not t or t in ("deleted", "deleted user", "deleted account",
                           "удалённый", "удаленный", "удалённый пользователь",
                           "удаленный пользователь") or t.startswith("deleted"))


def infer_name(messages):
    patterns = [
        r"(?i)(?:привет|здравствуй(?:те)?|доброе утро|добрый день|добрый вечер|хай|hi|hello)[\s,!]+([А-ЯЁ][а-яё]{2,20})",
        r"(?i)(?:дня|вечера|утра|ночи|выходных)[, ]+([А-ЯЁ][а-яё]{2,20})",
        r"(?m)^([А-ЯЁ][а-яё]{2,20})\s*[,!?]",
        r"(?i)(?:спасибо|благодарю|пока|до встречи)[, ]+([А-ЯЁ][а-яё]{2,20})",
    ]
    counts = Counter()
    for m in messages:
        if m.get("direction") != "out":
            continue
        text = m.get("text") or ""
        for pat in patterns:
            for name in re.findall(pat, text):
                low = name.lower()
                if low in OWNER_NAMES or low in STOP_NAMES or len(name) < 2:
                    continue
                counts[NICK.get(low, name)] += 1
    if not counts:
        return ""
    best, n = counts.most_common(1)[0]
    # Only trust names that repeat; a single sentence-start word is usually not
    # a name ("Блин, ...", "Если, ...").
    return best if n >= 3 else ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="data/vk")
    ap.add_argument("--messages", default="data/vk.json")
    ap.add_argument("--posts", default="data/vk_posts.json")
    args = ap.parse_args()

    msgs = {}
    peer_msgs = defaultdict(list)
    chats = Counter()
    files = 0
    for root, dirs, names in os.walk(os.path.join(args.dir, "messages")):
        for name in sorted(names):
            if not name.lower().endswith(".html") or name.startswith("index"):
                continue
            path = os.path.join(root, name)
            try:
                text = open(path, encoding="windows-1251", errors="replace").read()
            except Exception as e:  # noqa: BLE001
                log(f"skip {path}: {e}")
                continue
            title = chat_title(text) or os.path.basename(os.path.dirname(path))
            peer = os.path.basename(os.path.dirname(path))
            p = MessageParser()
            p.feed(text)
            files += 1
            for m in p.messages:
                dt = parse_header_date(m["header"])
                if not dt:
                    continue
                raw = re.sub(r",\s*at\s+.*$", "", m["header"]).strip()
                out = raw.lower().startswith("you") or raw.lower().startswith("вы")
                person = OWNER if out else raw
                mid = f"vk_{peer}_{m['id'] or hashlib.sha1((title + m['text'] + m['header']).encode()).hexdigest()[:16]}"
                if mid in msgs:
                    continue
                msgs[mid] = {
                    "id": mid,
                    "platform": "vk",
                    "thread": title,
                    "person": person,
                    "direction": "out" if out else "in",
                    "date": dt.strftime("%Y-%m-%d"),
                    "time": dt.strftime("%H:%M"),
                    "sent_at": dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "text": m["text"],
                    "source": "vk_html",
                    "seq": 0,
                }
                peer_msgs[peer].append(msgs[mid])
                chats[title] += 1

    # Deleted VK accounts often have title "DELETED". For one-to-one chats we
    # can recover the name from greetings/vocatives written by the owner.
    deleted_peers = 0
    deleted_named = 0
    for peer, arr in peer_msgs.items():
        title = arr[0].get("thread") or ""
        if not is_deleted_title(title):
            continue
        deleted_peers += 1
        name = infer_name(arr)
        if name:
            deleted_named += 1
            for m in arr:
                m["thread"] = name
                if m["direction"] == "in":
                    m["person"] = name
        else:
            for m in arr:
                m["thread"] = "Удалённый · " + peer
                if m["direction"] == "in":
                    m["person"] = "DELETED"
    # recompute chat counters after renames
    chats = Counter(m["thread"] for m in msgs.values())

    messages = list(msgs.values())
    messages.sort(key=lambda m: (m["date"], m["time"], m["thread"], m["id"]))
    counters = {}
    for m in messages:
        k = (m["thread"], m["date"])
        counters[k] = counters.get(k, 0) + 1
        m["seq"] = counters[k]
    dates = [m["date"] for m in messages]
    by_year = Counter(m["date"][:4] for m in messages)
    meta = {
        "source": "VK HTML export",
        "files": files,
        "chats": len(chats),
        "messages": len(messages),
        "from": min(dates) if dates else None,
        "to": max(dates) if dates else None,
        "by_year": dict(sorted(by_year.items())),
        "deleted_peers": deleted_peers,
        "deleted_named": deleted_named,
    }
    os.makedirs(os.path.dirname(args.messages) or ".", exist_ok=True)
    with open(args.messages, "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "threads": [{"title": k, "count": v} for k, v in chats.most_common()],
                   "messages": messages}, f, ensure_ascii=False, indent=1)
    log(f"wrote {args.messages}: {len(messages)} messages, {len(chats)} chats")

    posts = {}
    wall_files = 0
    wall_dir = os.path.join(args.dir, "wall")
    for root, dirs, names in os.walk(wall_dir):
        for name in sorted(names):
            if not name.lower().endswith(".html"):
                continue
            path = os.path.join(root, name)
            try:
                text = open(path, encoding="windows-1251", errors="replace").read()
            except Exception as e:  # noqa: BLE001
                log(f"skip {path}: {e}")
                continue
            parser = WallParser()
            parser.feed(text)
            wall_files += 1
            comment = os.path.basename(os.path.dirname(path)).isdigit()
            for item in parser.items:
                href = item["href"]
                mid = re.search(r"wall\d+_(\d+)", href)
                reply = re.search(r"[?&]reply=(\d+)", href)
                if not mid:
                    continue
                pid = reply.group(1) if reply else mid.group(1)
                kind = "comment" if reply or comment else "post"
                date_m = re.search(r"(\d{1,2})\s+([A-Za-zА-Яа-я]+)\s+(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*([ap]m)?", item["meta"], re.I)
                if not date_m:
                    continue
                day, mon, year, hh, mm, ap = date_m.groups()
                mo = month_num(mon)
                if not mo:
                    continue
                hh, mm = int(hh), int(mm)
                if ap:
                    if ap.lower() == "pm" and hh != 12:
                        hh += 12
                    elif ap.lower() == "am" and hh == 12:
                        hh = 0
                dt = datetime(int(year), mo, int(day), hh, mm)
                author = item["meta"][:date_m.start()].strip(" ,")
                if author.lower().startswith("you") or author.lower().startswith("вы"):
                    author = OWNER
                pidkey = f"vk_{kind}_{pid}"
                if pidkey in posts:
                    continue
                posts[pidkey] = {
                    "id": pidkey,
                    "kind": kind,
                    "platform": "vk",
                    "date": dt.strftime("%Y-%m-%d"),
                    "time": dt.strftime("%H:%M"),
                    "author": author or "VK",
                    "title": "",
                    "text": item["text"],
                    "url": "https://vk.ru/wall" + mid.group(1) + (f"?reply={reply.group(1)}" if reply else ""),
                    "source": "vk_html",
                }
    post_list = sorted(posts.values(), key=lambda p: (p["date"], p["time"], p["id"]))
    pmeta = {
        "source": "VK HTML export",
        "files": wall_files,
        "posts": sum(1 for p in post_list if p["kind"] == "post"),
        "comments": sum(1 for p in post_list if p["kind"] == "comment"),
        "from": min((p["date"] for p in post_list), default=None),
        "to": max((p["date"] for p in post_list), default=None),
    }
    with open(args.posts, "w", encoding="utf-8") as f:
        json.dump({"meta": pmeta, "posts": post_list}, f, ensure_ascii=False, indent=1)
    log(f"wrote {args.posts}: {pmeta['posts']} posts, {pmeta['comments']} comments")


if __name__ == "__main__":
    main()
