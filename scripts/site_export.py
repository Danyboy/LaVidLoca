#!/usr/bin/env python3
"""Import posts from a WordPress site via the REST API."""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import urllib.request
from html.parser import HTMLParser

UA = "Mozilla/5.0 (compatible; life-archive/0.1)"


class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ("p", "div", "br", "li", "h1", "h2", "h3", "blockquote"):
            self.parts.append("\n")

    def handle_data(self, data):
        self.parts.append(data)

    def text(self):
        s = "".join(self.parts).replace("\r", "")
        s = re.sub(r"[ \t]+\n", "\n", s)
        s = re.sub(r"\n{3,}", "\n\n", s)
        return s.strip()


def plain(s):
    p = Text()
    try:
        p.feed(html.unescape(s or ""))
        p.close()
        return p.text()
    except Exception:
        return re.sub(r"<[^>]+>", " ", html.unescape(s or "")).strip()


def get(url):
    req = urllib.request.Request(url, headers={"user-agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r), r.headers


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("SITE_URL", ""))
    ap.add_argument("--out", default="data/site_posts.json")
    args = ap.parse_args()

    posts = []
    page = 1
    total_pages = 1
    while page <= total_pages:
        url = f"{args.base}/wp-json/wp/v2/posts?per_page=100&page={page}&_fields=id,date,link,title,excerpt,content"
        data, headers = get(url)
        total_pages = int(headers.get("X-WP-TotalPages", "1"))
        for x in data:
            if x["date"][:4] < "2000":
                # the "about" page has a bogus 1990 date; don't distort the timeline
                continue
            text = plain((x.get("content") or {}).get("rendered", "")) or plain((x.get("excerpt") or {}).get("rendered", ""))
            posts.append({
                "id": f"site_{x['id']}",
                "kind": "post",
                "platform": "wordpress",
                "date": x["date"][:10],
                "time": x["date"][11:16],
                "author": os.environ.get("SITE_AUTHOR", "Me"),
                "title": plain((x.get("title") or {}).get("rendered", "")),
                "text": text[:20000],
                "url": x.get("link", ""),
                "source": os.environ.get("SITE_URL", ""),
            })
        page += 1
    posts.sort(key=lambda p: (p["date"], p["time"]))
    dates = [p["date"] for p in posts]
    out = {
        "meta": {
            "source": os.environ.get("SITE_URL", "") + " WordPress",
            "count": len(posts),
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
        },
        "posts": posts,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(posts)} posts", file=sys.stderr)


if __name__ == "__main__":
    main()
