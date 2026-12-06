#!/usr/bin/env python3
"""Export Telegram Desktop HTML chats as blog posts with photos.

Example:
  python3 scripts/telegram_blogs_export.py \
    --dir "data/telegram/ChatExport_Письмо" \
    --dir "data/telegram/ChatExport_Картинки, приключения, переживания из путешествия в Испанию" \
    --out data/telegram_blogs.json \
    --photo-out data/post_photos
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import shutil
import sys
from datetime import datetime
from html.parser import HTMLParser

MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
    "января": 1, "февраля": 2, "марта": 3, "апреля": 4, "мая": 5, "июня": 6,
    "июля": 7, "августа": 8, "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12,
}


def parse_full_dt(value):
    if not value:
        return None
    s = re.sub(r"\s*UTC[+-]?\d*\s*$", "", value.strip())
    s = s.replace(",", " ")
    parts = s.split()
    if len(parts) < 4:
        return None
    try:
        day = int(parts[0])
        month = MONTHS.get(parts[1].lower())
        year = int(parts[2])
        hh, mm, ss = [int(x) for x in parts[3].split(":")[:3]]
        if not month:
            return None
        return datetime(year, month, day, hh, mm, ss)
    except Exception:
        return None


def parse_date_header(value):
    m = re.search(r"(\d{1,2})\s+([A-Za-zА-Яа-яЁё]+)\s+(\d{4})", value or "")
    if not m:
        return None
    month = MONTHS.get(m.group(2).lower())
    if not month:
        return None
    return datetime(int(m.group(3)), month, int(m.group(1)))


def parse_time(value):
    m = re.search(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", value or "")
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)


class TelegramParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.msg = None
        self.msg_depth = 0
        self.date_depth = 0
        self.name_depth = 0
        self.text_depth = 0
        self.current_date = None
        self.last_name = ""
        self.posts = []

    def _classes(self, attrs):
        for key, value in attrs:
            if key == "class" and value:
                return value.split()
        return []

    def handle_starttag(self, tag, attrs):
        if tag == "br" and self.msg is not None and self.text_depth:
            self.msg["text"].append("\n")
            return
        if tag == "a" and self.msg is not None:
            cls = self._classes(attrs)
            if "photo_wrap" in cls:
                for key, value in attrs:
                    if key == "href" and value:
                        self.msg["photos"].append(value)
            return
        if tag != "div":
            return
        self.depth += 1
        cls = self._classes(attrs)
        if "message" in cls:
            service = "service" in cls
            self.msg = {"id": "", "date_title": "", "date_text": "", "name": "", "text": [], "photos": [], "service": service, "service_text": []}
            self.msg_depth = self.depth
            self.date_depth = self.name_depth = self.text_depth = 0
            for key, value in attrs:
                if key == "id":
                    self.msg["id"] = value
            return
        if self.msg is None:
            return
        if "date" in cls and not self.date_depth:
            self.date_depth = self.depth
            for key, value in attrs:
                if key == "title":
                    self.msg["date_title"] = value
            return
        if "from_name" in cls and not self.name_depth:
            self.name_depth = self.depth
            return
        if "text" in cls and not self.text_depth:
            self.text_depth = self.depth
            return

    def handle_endtag(self, tag):
        if tag != "div" or self.msg is None:
            return
        if self.text_depth == self.depth:
            self.text_depth = 0
        if self.name_depth == self.depth:
            self.name_depth = 0
        if self.date_depth == self.depth:
            self.date_depth = 0
        if self.depth == self.msg_depth:
            self.flush()
        self.depth -= 1

    def handle_data(self, data):
        if self.msg is None:
            return
        if self.msg["service"]:
            self.msg["service_text"].append(data)
            return
        if self.name_depth:
            self.msg["name"] += data
        if self.date_depth:
            self.msg["date_text"] += data
        if self.text_depth:
            self.msg["text"].append(data)

    def flush(self):
        msg = self.msg
        self.msg = None
        if not msg:
            return
        if msg["service"]:
            header = parse_date_header(" ".join(msg["service_text"]))
            if header:
                self.current_date = header
            return
        full = parse_full_dt(msg["date_title"])
        if full:
            self.current_date = full
        if not self.current_date:
            return
        tm = parse_time(msg["date_title"]) or parse_time(msg["date_text"])
        dt = datetime(self.current_date.year, self.current_date.month, self.current_date.day,
                      tm[0], tm[1], tm[2]) if tm else self.current_date
        text = html.unescape("".join(msg["text"])).strip()
        photos = list(dict.fromkeys(msg["photos"]))
        if not text and not photos:
            return
        name = " ".join(msg["name"].split())
        if name:
            self.last_name = name
        else:
            name = self.last_name
        self.posts.append({
            "raw_id": msg["id"],
            "date": dt,
            "name": name,
            "text": text,
            "photos": photos,
        })


def chat_title(path):
    return re.sub(r"^ChatExport_", "", os.path.basename(os.path.dirname(path))) or "Telegram"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", action="append", required=True, help="Telegram HTML export directory")
    ap.add_argument("--out", default="data/telegram_blogs.json")
    ap.add_argument("--photo-out", default="data/post_photos")
    args = ap.parse_args()

    os.makedirs(args.photo_out, exist_ok=True)
    posts = []
    chats = {}
    copied = 0
    files = 0
    for source_dir in args.dir:
        path = os.path.join(source_dir, "messages.html")
        if not os.path.exists(path):
            print(f"skip missing {path}", file=sys.stderr)
            continue
        title = chat_title(path)
        parser = TelegramParser()
        parser.feed(open(path, encoding="utf-8", errors="replace").read())
        base = os.path.dirname(path)
        for item in parser.posts:
            raw = item["raw_id"] or hashlib.sha1(
                f"{item['date']}|{item['name']}|{item['text'][:120]}".encode()
            ).hexdigest()[:16]
            post_id = "tgblog_" + hashlib.sha1(f"{title}|{raw}".encode()).hexdigest()[:20]
            photo_names = []
            for index, href in enumerate(item["photos"]):
                src = os.path.join(base, href)
                if not os.path.isfile(src):
                    continue
                ext = os.path.splitext(href)[1].lower() or ".jpg"
                name = f"{post_id}_{index}{ext}"
                dst = os.path.join(args.photo_out, name)
                if not os.path.exists(dst):
                    shutil.copyfile(src, dst)
                    copied += 1
                photo_names.append(name)
            posts.append({
                "id": post_id,
                "kind": "post",
                "platform": "telegram",
                "chat": title,
                "date": item["date"].strftime("%Y-%m-%d"),
                "time": item["date"].strftime("%H:%M"),
                "author": item["name"] or title,
                "title": "",
                "text": item["text"],
                "url": "",
                "source": "telegram_html",
                "photos": photo_names,
            })
            chats[title] = chats.get(title, 0) + 1
        files += 1

    dates = [p["date"] for p in posts]
    out = {
        "meta": {
            "source": "Telegram HTML exports",
            "files": files,
            "chats": len(chats),
            "posts": len(posts),
            "photos": copied,
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
        },
        "chats": [{"title": k, "count": v} for k, v in sorted(chats.items())],
        "posts": sorted(posts, key=lambda p: (p["date"], p["time"], p["id"])),
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(posts)} posts, {copied} photos, {len(chats)} chats", file=sys.stderr)


if __name__ == "__main__":
    main()
