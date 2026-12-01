#!/usr/bin/env python3
"""Merge curated books with the Apple Books library.

Date policy (nothing is invented silently):
  * date_finished  -> real reading date
  * status=reading -> last_opened (real recent activity)
  * purchased      -> real acquisition date
  * otherwise      -> evenly spread over 2010-2025 and marked approx

Usage:
  python3 scripts/merge_books.py \
      --curated data/books.json \
      --apple data/apple_books.json \
      --out data/books.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
from datetime import date, timedelta


def norm(value: str) -> str:
    value = (value or "").lower().replace("ё", "е")
    value = re.sub(r"[^\wа-я0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def book_key(b: dict) -> str:
    return norm(b.get("title") or "") + "|" + norm(b.get("author") or "")


def spread_dates(books: list[dict]) -> None:
    """Give undated books an evenly spaced approximate date."""
    start = date(2010, 1, 1)
    end = date(2025, 12, 31)
    span = (end - start).days
    n = len(books)
    for i, b in enumerate(books):
        offset = 0 if n <= 1 else round(span * i / (n - 1))
        when = (start + timedelta(days=offset)).isoformat()
        b["dates"] = [when]
        b["date_source"] = "spread"
        b["approx"] = True


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--curated", default="data/books.json")
    ap.add_argument("--apple", default="data/apple_books.json")
    ap.add_argument("--meta", default="data/book_meta.json")
    ap.add_argument("--out", default="data/books.json")
    args = ap.parse_args()

    curated = json.load(open(args.curated, encoding="utf-8")).get("books", [])
    apple = json.load(open(args.apple, encoding="utf-8")).get("books", [])
    book_meta = {}
    if os.path.exists(args.meta):
        book_meta = json.load(open(args.meta, encoding="utf-8"))

    merged: dict[str, dict] = {}
    for b in curated:
        item = dict(b)
        item.setdefault("status", "read" if not b.get("status") else b["status"])
        item["source"] = b.get("source") or "curated"
        item["date_source"] = "curated"
        item["approx"] = False
        merged[book_key(item)] = item

    undated: list[dict] = []
    for b in apple:
        item = dict(b)
        item["annotations"] = b.get("annotations") or []
        finished = (b.get("date_finished") or "").strip()
        opened = (b.get("last_opened") or "").strip()
        purchased = (b.get("purchased") or "").strip()
        if finished:
            item["dates"] = [finished]
            item["date_source"] = "finished"
            item["approx"] = False
        elif b.get("status") == "reading" and opened:
            item["dates"] = [opened]
            item["date_source"] = "opened"
            item["approx"] = False
        elif purchased:
            item["dates"] = [purchased]
            item["date_source"] = "purchased"
            item["approx"] = False
        else:
            item["dates"] = []
            item["date_source"] = "spread"
            item["approx"] = True
            undated.append(item)
        item["finished"] = bool(b.get("finished"))
        item["progress"] = float(b.get("progress") or 0)
        key = book_key(item)
        if key in merged:
            # Keep curated metadata but attach Apple progress/annotations.
            base = merged[key]
            base.setdefault("progress", item["progress"])
            if item["annotations"] and not base.get("annotations"):
                base["annotations"] = item["annotations"]
                if not base.get("dates"):
                    base["dates"] = item["dates"]
            continue
        merged[key] = item

    spread_dates([b for b in undated if not b.get("dates")])

    books = list(merged.values())
    for b in books:
        extra = book_meta.get(b.get("id") or "")
        if extra:
            if extra.get("year"):
                b["year"] = int(extra["year"])
            if extra.get("cover_file"):
                b["cover_file"] = extra["cover_file"]
        b.setdefault("dates", [])
        b["dates"] = sorted({d for d in b["dates"] if len(d) == 10})
        if b.get("approx", False) and not b.get("dates"):
            b["approx"] = True
    books.sort(key=lambda b: ((b.get("dates") or ["9999-99-99"])[0], b.get("title") or ""))

    dates = [d for b in books for d in b.get("dates") or []]
    out = {
        "meta": {
            "source": "curated + Apple Books",
            "count": len(books),
            "curated": len(curated),
            "apple": len(apple),
            "approx": sum(1 for b in books if b.get("approx")),
            "annotations": sum(len(b.get("annotations") or []) for b in books),
            "with_year": sum(1 for b in books if b.get("year")),
            "with_cover": sum(1 for b in books if b.get("cover_file")),
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
        },
        "books": books,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(books)} books, {out['meta']['annotations']} annotations, "
          f"{out['meta']['approx']} approximate")


if __name__ == "__main__":
    main()
