#!/usr/bin/env python3
"""Import VK posts/comments.

Sources:
  * official VK JSON exports (posts.json / comments.json) if provided;
  * quoted wall comments found in the old VK txt dumps (a handful).

Output: data/vk_posts.json. With no export the file simply has few/zero posts.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import sys
from datetime import datetime

QUOTED = re.compile(r"^(\d{2})\.(\d{2})\.(\d{2})\s+(.+?):\s*(.+)$")
HEADER = re.compile(r"^(\d{2})\.(\d{2})\.(\d{2})\s+([^:]{1,80}):\s*$")


def decode(path):
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "cp1251"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return raw.decode("utf-8", errors="replace")


def parse_quoted(dir_path):
    out = []
    for name in sorted(os.listdir(dir_path)):
        if not name.lower().endswith(".txt"):
            continue
        try:
            lines = decode(os.path.join(dir_path, name)).splitlines()
        except Exception:
            continue
        for line in lines:
            s = line.strip()
            if HEADER.match(s):
                continue
            m = QUOTED.match(s)
            if not m:
                continue
            yy = int(m.group(3))
            year = 2000 + yy if yy <= 30 else 1900 + yy
            date = f"{year:04d}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
            author = html.unescape(m.group(4).strip())
            text = html.unescape(m.group(5).strip())
            if not text:
                continue
            pid = hashlib.sha1(f"quote|{date}|{author}|{text}".encode()).hexdigest()[:20]
            out.append({
                "id": pid, "kind": "comment", "platform": "VK",
                "date": date, "time": "", "author": author,
                "title": author, "text": text, "url": "",
                "source": "vk_txt_quote",
            })
    return out


def ts_to_date(v):
    if isinstance(v, (int, float)):
        return datetime.utcfromtimestamp(v).strftime("%Y-%m-%d")
    s = str(v or "")
    if s.isdigit():
        return datetime.utcfromtimestamp(int(s)).strftime("%Y-%m-%d")
    return s[:10]


def parse_json_export(path):
    if not path or not os.path.exists(path):
        return []
    data = json.load(open(path, encoding="utf-8"))
    if isinstance(data, dict):
        data = data.get("items") or data.get("posts") or data.get("comments") or []
    out = []
    for x in data if isinstance(data, list) else []:
        text = x.get("text") or ""
        if not text:
            continue
        date = ts_to_date(x.get("date") or x.get("published_at") or x.get("created_at"))
        kind = "comment" if path.lower().endswith("comments.json") else "post"
        author = str(x.get("author") or x.get("from_id") or ("me" if kind == "post" else ""))
        pid = hashlib.sha1(f"{path}|{x.get('id')}|{date}|{text[:100]}".encode()).hexdigest()[:20]
        out.append({
            "id": pid, "kind": kind, "platform": "VK", "date": date, "time": "",
            "author": author, "title": text.splitlines()[0][:120],
            "text": text, "url": x.get("url") or "", "source": "vk_json",
        })
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="/mnt/3tb/backup/life/Notes")
    ap.add_argument("--export", help="posts.json/comments.json from VK export")
    ap.add_argument("--out", default="data/vk_posts.json")
    args = ap.parse_args()

    posts = parse_quoted(args.dir)
    if args.export:
        if os.path.isdir(args.export):
            for name in ("posts.json", "comments.json"):
                posts += parse_json_export(os.path.join(args.export, name))
        else:
            posts += parse_json_export(args.export)

    posts.sort(key=lambda p: (p["date"], p["id"]))
    dates = [p["date"] for p in posts]
    out = {
        "meta": {
            "source": "VK posts/comments",
            "count": len(posts),
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
        },
        "posts": posts,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(posts)} posts/comments", file=sys.stderr)


if __name__ == "__main__":
    main()
