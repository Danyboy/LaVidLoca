#!/usr/bin/env python3
"""Import old VK message dumps from /mnt/3tb/backup/life/Notes/*.txt.

The dumps are text pages with blocks like:

    28.06.10 	Valeria:
    message text
    28.06.10 	User:
    ...

This is intentionally heuristic; unknown files are skipped (no headers).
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

HEADER = re.compile(r"^(\d{2})\.(\d{2})\.(\d{2})\s+([^:]{1,80}):\s*$")
OWNER = {x.strip().lower() for x in os.environ.get("VK_OWNER_NAMES", "me").split(",") if x.strip()}


def decode(path):
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "cp1251"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return raw.decode("utf-8", errors="replace")


def parse_file(path):
    text = decode(path)
    lines = text.splitlines()
    thread = os.path.splitext(os.path.basename(path))[0]
    out = []
    cur = None

    def flush():
        nonlocal cur
        if not cur:
            return
        body = "\n".join(cur["lines"]).strip()
        if body:
            name = cur["name"]
            d = cur["date"]
            mid = hashlib.sha1(
                f"{thread}|{d}|{name}|{len(out)}|{body}".encode("utf-8")
            ).hexdigest()[:20]
            out.append({
                "id": mid,
                "seq": len(out),
                "thread": thread,
                "person": name,
                "direction": "out" if name.strip().lower() in OWNER else "in",
                "date": d,
                "time": "",
                "sent_at": d + "T00:00:00Z",
                "text": body,
                "source": "vk_txt",
            })
        cur = None

    for raw in lines:
        line = raw.rstrip()
        m = HEADER.match(line.strip())
        if m:
            flush()
            yy = int(m.group(3))
            year = 2000 + yy if yy <= 30 else 1900 + yy
            d = f"{year:04d}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
            cur = {"date": d, "name": html.unescape(m.group(4).strip()), "lines": []}
            continue
        if cur is not None:
            sline = line.strip()
            if not sline:
                continue
            if (sline.startswith("VK ©") or sline.startswith("Attach")
                    or sline.startswith("PhotoVideoAudio")
                    or sline in {"English", "Log Out", "New Message", "ВКонтакте", "User Mihaylov"}):
                continue
            cur["lines"].append(html.unescape(line))
    flush()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="/mnt/3tb/backup/life/Notes")
    ap.add_argument("--out", default="data/vk.json")
    args = ap.parse_args()

    all_msgs = []
    files = 0
    for name in sorted(os.listdir(args.dir)):
        if not name.lower().endswith(".txt"):
            continue
        path = os.path.join(args.dir, name)
        try:
            msgs = parse_file(path)
        except Exception as e:  # noqa: BLE001
            print(f"skip {name}: {e}", file=sys.stderr)
            continue
        if msgs:
            files += 1
            all_msgs.extend(msgs)
            print(f"{name}: {len(msgs)}", file=sys.stderr)

    all_msgs.sort(key=lambda m: (m["date"], m.get("seq", 0)))
    threads = defaultdict(lambda: {"people": set(), "count": 0})
    for m in all_msgs:
        t = threads[m["thread"]]
        t["people"].add(m["person"])
        t["count"] += 1
    thread_objs = [
        {"id": k, "title": k, "people": sorted(v["people"]), "count": v["count"]}
        for k, v in sorted(threads.items())
    ]
    dates = [m["date"] for m in all_msgs]
    out = {
        "meta": {
            "source": "VK text dumps",
            "files": files,
            "messages": len(all_msgs),
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
            "by_year": dict(sorted(Counter(d[:4] for d in dates).items())),
        },
        "threads": thread_objs,
        "messages": all_msgs,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(
        f"wrote {args.out}: {len(all_msgs)} messages from {files} files, "
        f"{out['meta']['from']}..{out['meta']['to']}, {os.path.getsize(args.out)/1e6:.1f} MB",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
