#!/usr/bin/env python3
"""Parse an Evernote ENEX export into normalized notes JSON.

Streaming parser: attachments (resources) are skipped, text is extracted from
the en-note HTML. Suitable for the 165 MB export in /mnt/efm/Projects/ever.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime
from html.parser import HTMLParser


class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag in ("br",):
            self.parts.append("\n")
        elif tag in ("div", "p", "li", "tr", "h1", "h2", "h3", "blockquote"):
            if self.parts and not self.parts[-1].endswith("\n"):
                self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1
        elif tag in ("div", "p", "li", "tr", "h1", "h2", "h3", "blockquote"):
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)

    def text(self):
        s = "".join(self.parts)
        s = s.replace("\r\n", "\n").replace("\r", "\n")
        s = re.sub(r"[ \t]+\n", "\n", s)
        s = re.sub(r"\n{3,}", "\n\n", s)
        return s.strip()


def html_to_text(content: str) -> str:
    if not content:
        return ""
    m = re.search(r"<en-note[^>]*>(.*?)</en-note>", content, re.S | re.I)
    body = m.group(1) if m else content
    p = TextExtractor()
    try:
        p.feed(body)
        p.close()
    except Exception:
        return html.unescape(re.sub(r"<[^>]+>", " ", body)).strip()
    return p.text()


def parse_dt(s: str):
    if not s:
        return None
    s = s.strip()
    for fmt in ("%Y%m%dT%H%M%SZ", "%Y%m%dT%H%M%S"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            pass
    return None


def child_text(elem, tag):
    x = elem.find(tag)
    return (x.text or "").strip() if x is not None and x.text else ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--enex", default="/mnt/efm/Projects/ever/Evernote.enex")
    ap.add_argument("--out", default="data/notes.json")
    ap.add_argument("--max-text", type=int, default=20000)
    args = ap.parse_args()

    notes = []
    total = 0
    skipped = 0
    start = time.time()
    context = ET.iterparse(args.enex, events=("end",))
    for _, elem in context:
        if elem.tag != "note":
            continue
        total += 1
        title = child_text(elem, "title") or "(без названия)"
        created = parse_dt(child_text(elem, "created"))
        updated = parse_dt(child_text(elem, "updated"))
        when = created or updated
        if not when:
            skipped += 1
            elem.clear()
            continue
        content = child_text(elem, "content")
        # content is the raw en-note HTML; ElementTree returns it as text
        text = html_to_text(content)
        if len(text) > args.max_text:
            text = text[: args.max_text].rstrip() + "\n…"
        tags = [(t.text or "").strip() for t in elem.findall("tag") if (t.text or "").strip()]
        attrs = elem.find("note-attributes")
        lat = lon = None
        source = ""
        if attrs is not None:
            for key in ("latitude", "longitude"):
                v = child_text(attrs, key)
                if v:
                    try:
                        f = float(v)
                        if key == "latitude":
                            lat = f
                        else:
                            lon = f
                    except ValueError:
                        pass
            source = child_text(attrs, "source")
        nid = hashlib.sha1(
            f"{title}|{when.isoformat()}|{text[:200]}".encode("utf-8")
        ).hexdigest()[:20]
        notes.append({
            "id": nid,
            "created": when.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "date": when.strftime("%Y-%m-%d"),
            "time": when.strftime("%H:%M"),
            "updated": updated.strftime("%Y-%m-%dT%H:%M:%SZ") if updated else None,
            "title": title,
            "text": text,
            "tags": tags,
            "lat": lat,
            "lon": lon,
            "source": source,
        })
        elem.clear()
        if total % 100 == 0:
            print(f"  {total} notes, {len(notes)} kept, {time.time()-start:.1f}s", flush=True)

    notes.sort(key=lambda n: (n["created"], n["title"]))
    dates = [n["date"] for n in notes]
    out = {
        "meta": {
            "source": os.path.basename(args.enex),
            "count": len(notes),
            "total": total,
            "skipped": skipped,
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
            "generated_at": datetime.now().isoformat(timespec="seconds"),
        },
        "notes": notes,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(
        f"wrote {args.out}: {len(notes)} notes ({total} total, {skipped} skipped), "
        f"{out['meta']['from']}..{out['meta']['to']}, {os.path.getsize(args.out)/1e6:.1f} MB",
        flush=True,
    )


if __name__ == "__main__":
    main()
