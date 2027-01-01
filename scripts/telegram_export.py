#!/usr/bin/env python3
"""Parse Telegram Desktop HTML exports into normalized messages JSON."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from html.parser import HTMLParser

MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
    "января": 1, "февраля": 2, "марта": 3, "апреля": 4, "мая": 5, "июня": 6,
    "июля": 7, "августа": 8, "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12,
}
def parse_dt(title):
    if not title:
        return None
    s = re.sub(r"\s*UTC[+-]?\d*\s*$", "", title.strip())
    s = s.replace(",", " ")
    parts = s.split()
    if len(parts) < 4:
        return None
    try:
        day = int(parts[0])
        month = MONTHS.get(parts[1].lower())
        year = int(parts[2])
        hh, mm, ss = [int(x) for x in parts[3].split(":")]
        if not month:
            return None
        return datetime(year, month, day, hh, mm, ss)
    except Exception:
        return None


class TelegramParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.cur = None
        self.msg_depth = 0
        self.date_depth = 0
        self.name_depth = 0
        self.text_depth = 0
        self.msg = []
        self.last_name = ""

    def _cls(self, attrs):
        for k, v in attrs:
            if k == "class" and v:
                return v.split()
        return []

    def handle_starttag(self, tag, attrs):
        if tag != "div":
            if tag == "br" and self.cur is not None and self.text_depth:
                self.cur["text"].append("\n")
            return
        self.depth += 1
        cls = self._cls(attrs)
        if "message" in cls and "service" not in cls and self.cur is None:
            self.cur = {"id": "", "date": "", "name": "", "text": []}
            self.msg_depth = self.depth
            self.date_depth = self.name_depth = self.text_depth = 0
            for k, v in attrs:
                if k == "id":
                    self.cur["id"] = v
            return
        if self.cur is None:
            return
        if "date" in cls and not self.date_depth:
            self.date_depth = self.depth
            for k, v in attrs:
                if k == "title":
                    self.cur["date"] = v
            return
        if "from_name" in cls and not self.name_depth:
            self.name_depth = self.depth
            return
        if "text" in cls and not self.text_depth:
            self.text_depth = self.depth
            return

    def handle_endtag(self, tag):
        if tag != "div":
            return
        if self.cur is not None:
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
        if self.cur is None:
            return
        if self.name_depth:
            self.cur["name"] += data
        if self.text_depth:
            self.cur["text"].append(data)

    def flush(self):
        m = self.cur
        self.cur = None
        if not m:
            return
        dt = parse_dt(m["date"])
        text = "".join(m["text"]).strip()
        if not dt or not text:
            return
        name = " ".join((m["name"] or "").split())
        if name:
            self.last_name = name
        else:
            # Telegram HTML omits from_name for grouped messages; they belong
            # to the same sender as the previous message in the chat.
            name = self.last_name
        mid = m["id"] or hashlib.sha1(f"{dt.isoformat()}|{name}|{text[:200]}".encode()).hexdigest()[:20]
        self.msg.append({"id": mid, "date": dt, "name": name, "text": text})


def chat_title(path):
    base = os.path.basename(os.path.dirname(path))
    return re.sub(r"^ChatExport_", "", base) or base


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="data/telegram")
    ap.add_argument("--out", default="data/telegram.json")
    ap.add_argument("--owner-name", default=os.environ.get("LIFE_OWNER_NAME", ""),
                    help="your display name in the Telegram export; used to mark outgoing messages")
    args = ap.parse_args()
    owners = [x.strip().lower() for x in re.split(r"[|,]", args.owner_name or "") if x.strip()]

    messages = []
    chats = {}
    files = 0
    for root, dirs, names in os.walk(args.dir):
        for name in sorted(names):
            if not name.lower().endswith(".html"):
                continue
            path = os.path.join(root, name)
            title = chat_title(path)
            p = TelegramParser()
            try:
                p.feed(open(path, encoding="utf-8", errors="replace").read())
            except Exception as e:  # noqa: BLE001
                print(f"skip {path}: {e}", file=sys.stderr)
                continue
            for m in p.msg:
                out = any(x in m["name"].lower() for x in owners)
                raw_id = str(m["id"])
                mid = "tg_" + hashlib.sha1(f"{title}|{raw_id}".encode("utf-8")).hexdigest()[:20]
                messages.append({
                    "id": mid,
                    "platform": "telegram",
                    "thread": title,
                    "person": m["name"] or "—",
                    "direction": "out" if out else "in",
                    "date": m["date"].strftime("%Y-%m-%d"),
                    "time": m["date"].strftime("%H:%M"),
                    "sent_at": m["date"].strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "text": m["text"],
                    "source": "telegram_html",
                    "seq": 0,
                })
                chats[title] = chats.get(title, 0) + 1
            files += 1

    # sequence within each chat/day based on timestamp
    messages.sort(key=lambda m: (m["date"], m["time"], m["thread"]))
    counters = {}
    for m in messages:
        k = (m["thread"], m["date"])
        counters[k] = counters.get(k, 0) + 1
        m["seq"] = counters[k]
    dates = [m["date"] for m in messages]
    out = {
        "meta": {
            "source": "Telegram HTML exports",
            "files": files,
            "chats": len(chats),
            "messages": len(messages),
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
        },
        "chats": [{"id": k, "title": k, "count": v} for k, v in sorted(chats.items())],
        "messages": messages,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(messages)} messages in {len(chats)} chats", file=sys.stderr)


if __name__ == "__main__":
    main()
