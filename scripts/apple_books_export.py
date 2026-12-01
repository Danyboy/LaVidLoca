#!/usr/bin/env python3
"""Export Apple Books library, reading progress and annotations.

Sources:
  BKLibrary/BKLibrary-*.sqlite       titles, authors, progress, dates
  AEAnnotation/AEAnnotation_*.sqlite highlights and notes

Usage:
  python3 scripts/apple_books_export.py --out data/apple_books.json
"""

from __future__ import annotations

import argparse
import os
import glob
import json
import os
import sqlite3
from datetime import datetime, timedelta, timezone

APPLE_EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)


def core_date(value):
    if value is None:
        return None
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return None
    if seconds <= 0:
        return None
    try:
        return (APPLE_EPOCH + timedelta(seconds=seconds)).astimezone()
    except (OverflowError, OSError):
        return None


def first_match(pattern: str) -> str:
    matches = sorted(glob.glob(pattern))
    if not matches:
        raise SystemExit("not found: " + pattern)
    return matches[-1]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--library", default=os.path.expanduser("~/Library/Containers/com.apple.iBooksX/Data/Documents/BKLibrary/BKLibrary-*.sqlite"))
    ap.add_argument("--annotations", default=os.path.expanduser("~/Library/Containers/com.apple.iBooksX/Data/Documents/AEAnnotation/AEAnnotation_*.sqlite"))
    ap.add_argument("--out", default="data/apple_books.json")
    args = ap.parse_args()

    library_path = first_match(args.library)
    annotation_path = first_match(args.annotations)
    lib = sqlite3.connect("file:" + library_path + "?mode=ro", uri=True)
    ann = sqlite3.connect("file:" + annotation_path + "?mode=ro", uri=True)

    by_asset: dict[str, list[dict]] = {}
    rows = ann.execute("""
        SELECT ZANNOTATIONASSETID, ZANNOTATIONSELECTEDTEXT, ZANNOTATIONNOTE,
               ZANNOTATIONTYPE, ZANNOTATIONCREATIONDATE, ZANNOTATIONMODIFICATIONDATE
        FROM ZAEANNOTATION
        WHERE coalesce(ZANNOTATIONDELETED, 0) = 0
          AND ZANNOTATIONASSETID IS NOT NULL
    """).fetchall()
    for asset_id, selected, note, kind, created, modified in rows:
        text = (selected or "").strip()
        note = (note or "").strip()
        if not text and not note:
            continue
        dt = core_date(created) or core_date(modified)
        by_asset.setdefault(asset_id, []).append({
            "date": dt.strftime("%Y-%m-%d") if dt else "",
            "time": dt.strftime("%H:%M") if dt else "",
            "created": dt.isoformat(timespec="seconds") if dt else "",
            "text": text,
            "note": note,
            "type": kind,
        })

    assets = lib.execute("""
        SELECT ZASSETID, ZTITLE, ZAUTHOR, ZREADINGPROGRESS, ZISFINISHED,
               ZDATEFINISHED, ZLASTOPENDATE, ZPURCHASEDATE, ZPAGECOUNT,
               ZGENRE, ZBOOKDESCRIPTION, ZCOVERURL
        FROM ZBKLIBRARYASSET
        WHERE ZTITLE IS NOT NULL AND trim(ZTITLE) <> ''
        ORDER BY coalesce(ZDATEFINISHED, ZLASTOPENDATE, ZPURCHASEDATE, 0) DESC
    """).fetchall()

    books = []
    for asset_id, title, author, progress, finished, date_finished, last_opened, purchased, pages, genre, description, cover in assets:
        progress = max(0.0, min(1.0, float(progress or 0)))
        notes = by_asset.get(asset_id, [])
        finished_flag = bool(finished) or progress >= 0.995
        status = "read" if finished_flag else ("reading" if progress > 0 or notes else "unread")
        df = core_date(date_finished)
        lo = core_date(last_opened)
        pu = core_date(purchased)
        dates = []
        for d in (df, lo):
            if d:
                value = d.strftime("%Y-%m-%d")
                if value not in dates:
                    dates.append(value)
        note_summary = []
        if finished_flag:
            note_summary.append("Прочитано")
        elif progress > 0:
            note_summary.append(f"Прочитано {round(progress * 100)}%")
        if notes:
            note_summary.append(f"{len(notes)} заметок")
        books.append({
            "id": "apple_book_" + (asset_id or title),
            "asset_id": asset_id or "",
            "title": (title or "").strip(),
            "author": (author or "").strip(),
            "status": status,
            "source": "apple_books",
            "progress": round(progress, 4),
            "finished": finished_flag,
            "date_finished": df.strftime("%Y-%m-%d") if df else "",
            "last_opened": lo.strftime("%Y-%m-%d") if lo else "",
            "purchased": pu.strftime("%Y-%m-%d") if pu else "",
            "pages": pages or 0,
            "genre": genre or "",
            "description": (description or "").strip(),
            "cover_url": cover or "",
            "note": " · ".join(note_summary),
            "dates": dates,
            "annotations": notes,
        })

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({
            "meta": {
                "source": "Apple Books BKLibrary + AEAnnotation",
                "count": len(books),
                "with_progress": sum(1 for b in books if b["progress"] > 0 or b["finished"]),
                "with_annotations": sum(1 for b in books if b["annotations"]),
                "annotations": sum(len(b["annotations"]) for b in books),
            },
            "books": books,
        }, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(books)} books, "
          f"{sum(1 for b in books if b['annotations'])} with notes, "
          f"{sum(1 for b in books if b['progress'] > 0 or b['finished'])} with progress")


if __name__ == "__main__":
    main()
