#!/usr/bin/env python3
"""Collect book mentions from the Telegram export.

Resolves Flibs/Goodreads links to their titles where possible and writes a
review file with dates, people, message text and title guesses.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import urllib.request
from collections import OrderedDict

UA = "Mozilla/5.0 (compatible; life-archive/0.1)"
BOOK = re.compile(
    r"(?i)(книг|роман|повест|рассказ|автор|издательств|перевод|"
    r"глава|страниц|isbn|литератур|проза|поэзи|book|novel|author|"
    r"чита[юл]|читаю|прочит|дочит|обложк|аннотац|библиотек)"
)
URL_RE = re.compile(r"https?://[^\s<>()]+")


def get_title(url):
    if "flibs.cloud" in url:
        norm = url
    else:
        norm = url
    try:
        req = urllib.request.Request(norm, headers={"user-agent": UA})
        with urllib.request.urlopen(req, timeout=25) as r:
            text = r.read(250000).decode("utf-8", "ignore")
    except Exception:
        return ""
    m = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)', text, re.I)
    if not m:
        m = re.search(r"<title[^>]*>(.*?)</title>", text, re.I | re.S)
    return html.unescape(m.group(1)).strip() if m else ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--telegram", default="data/telegram.json")
    ap.add_argument("--out", default="data/books_telegram.json")
    ap.add_argument("--resolve", action="store_true", help="resolve book links")
    args = ap.parse_args()
    with open(args.telegram, encoding="utf-8") as f:
        msgs = json.load(f).get("messages", [])

    titles = {}
    out = []
    for m in msgs:
        text = m.get("text") or ""
        urls = URL_RE.findall(text)
        has_book = bool(BOOK.search(text))
        if not has_book and not any(("flibs.cloud" in u or "goodreads.com/book" in u or "eksmo.ru/ebook" in u) for u in urls):
            continue
        links = []
        for u in urls:
            if not ("flibs.cloud" in u or "goodreads.com/book" in u or "eksmo.ru/ebook" in u):
                continue
            title = ""
            if args.resolve:
                if u not in titles:
                    titles[u] = get_title(u)
                title = titles[u]
            links.append({"url": u, "title": title})
        guesses = []
        for q in re.findall(r"[«\"]([^»\"]{3,90})[»\"]", text):
            if BOOK.search(text) or links:
                guesses.append(q.strip())
        out.append({
            "date": m.get("date"),
            "time": m.get("time"),
            "person": m.get("person"),
            "thread": m.get("thread"),
            "text": text[:1500],
            "book": has_book,
            "links": links,
            "title_guesses": list(OrderedDict.fromkeys(guesses))[:5],
        })

    # Aggregate likely titles from links and explicit names.
    agg = OrderedDict()
    for x in out:
        for link in x["links"]:
            if link["title"]:
                agg.setdefault(link["title"], []).append(x["date"])
        for g in x["title_guesses"]:
            agg.setdefault(g, []).append(x["date"])
    result = {
        "meta": {
            "source": "Telegram HTML exports",
            "messages": len(out),
            "titles": len(agg),
            "from": min((x["date"] for x in out if x["date"]), default=None),
            "to": max((x["date"] for x in out if x["date"]), default=None),
        },
        "titles": [{"title": k, "dates": sorted(set(v))} for k, v in agg.items()],
        "messages": out,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(out)} messages, {len(agg)} titles", file=sys.stderr)
    for t in result["titles"][:30]:
        print(f"  {t['dates'][-1]}  {t['title']}", file=sys.stderr)


if __name__ == "__main__":
    main()
