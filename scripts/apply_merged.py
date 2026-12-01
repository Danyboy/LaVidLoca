#!/usr/bin/env python3
"""Apply merged Apple Notes/Books/Music data to an already built dataset.

Rebuilding the whole archive from sources can duplicate messages when the base
already contains them. This script keeps every existing day (photos, messages,
places, money, health) and replaces only notes, books and music.

Usage:
  python3 scripts/apply_merged.py --base data/full.json \
      --notes data/notes_merged.json --books data/books_merged.json \
      --music data/music_merged.json --out data/full-new.json
"""

from __future__ import annotations

import argparse
import json
import os
from collections import defaultdict
from datetime import datetime


def empty_day(ds: str, prov: str) -> dict:
    return {
        "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
        "city": None, "country": None, "country_key": None,
        "place": None, "place_kind": None, "place_id": None,
        "place_method": None, "place_confidence": None,
        "lat": None, "lon": None, "device": None,
        "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
        "messages": 0, "notes": 0, "videos": 0, "books": 0, "prov": [prov],
    }


def add_prov(day: dict, prov: str) -> None:
    if prov not in (day.get("prov") or []):
        day.setdefault("prov", []).append(prov)


def clean(value: str) -> str:
    return (value or "").replace("\x00", "")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--notes", default="data/notes_merged.json")
    ap.add_argument("--books", default="data/books_merged.json")
    ap.add_argument("--music", default="data/music_merged.json")
    ap.add_argument("--config", default="scripts/demo_config.json")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    base = json.load(open(args.base, encoding="utf-8"))
    notes = json.load(open(args.notes, encoding="utf-8"))
    books = json.load(open(args.books, encoding="utf-8"))
    music = json.load(open(args.music, encoding="utf-8"))
    config = json.load(open(args.config, encoding="utf-8")) if os.path.exists(args.config) else {}
    if config.get("periods"):
        base["periods"] = config["periods"]
    days = {d["date"]: d for d in base.get("days") or []}

    # --- notes -----------------------------------------------------------
    for d in days.values():
        if d.get("note_items") or d.get("notes"):
            d["note_items"] = []
            d["notes"] = 0
            d["prov"] = [p for p in (d.get("prov") or []) if p != "notes"]
    notes_by_day: dict[str, list[dict]] = defaultdict(list)
    for n in notes.get("notes") or []:
        ds = n.get("date")
        if ds:
            notes_by_day[ds].append(n)
    for ds, ns in notes_by_day.items():
        if ds not in days:
            days[ds] = empty_day(ds, "notes")
        d = days[ds]
        ns.sort(key=lambda n: n.get("created") or "")
        d["notes"] = len(ns)
        d["note_items"] = [{
            "id": n.get("id"),
            "time": n.get("time") or "",
            "created": n.get("created") or "",
            "title": clean(n.get("title")),
            "text": clean(n.get("text")),
            "tags": n.get("tags") or [],
            "source": n.get("source") or "",
            "folder": n.get("folder") or "",
            "updated": n.get("updated") or "",
        } for n in ns]
        add_prov(d, "notes")

    # --- books -----------------------------------------------------------
    for d in days.values():
        d["book_items"] = []
        d["books"] = 0
    books_by_day: dict[str, list[dict]] = defaultdict(list)
    for b in books.get("books") or []:
        for ds in sorted(set(b.get("dates") or [])):
            if len(ds) == 10:
                books_by_day[ds].append(b)
    for ds, bs in books_by_day.items():
        if ds not in days:
            days[ds] = empty_day(ds, "books")
        d = days[ds]
        d["books"] = len(bs)
        d["book_items"] = [{"id": b["id"], "title": b.get("title") or "",
                            "author": b.get("author") or ""} for b in bs]
        add_prov(d, "books")

    # --- music -----------------------------------------------------------
    music_events = music.get("events") or []
    base["music"] = music_events
    base["music_library"] = music.get("library") or []
    base["music_meta"] = music.get("meta") or {}
    dates = {e.get("date") for e in music_events if e.get("date")}
    for ds in dates:
        if ds in days:
            add_prov(days[ds], "music")

    # --- config / meta ---------------------------------------------------
    out_days = sorted(days.values(), key=lambda d: d["date"])
    base["days"] = out_days
    base["books"] = books.get("books") or []
    meta = base.setdefault("meta", {})
    meta["min_date"] = out_days[0]["date"] if out_days else meta.get("min_date")
    meta["max_date"] = out_days[-1]["date"] if out_days else meta.get("max_date")
    meta["days"] = len(out_days)
    meta["photo_total"] = sum(d.get("photo_count") or 0 for d in out_days)
    meta["notes_total"] = sum(d.get("notes") or 0 for d in out_days)
    meta["notes_source"] = notes.get("meta", {}).get("source")
    meta["books_total"] = len(base["books"])
    meta["books_source"] = books.get("meta", {}).get("source")
    meta["music_total"] = len(music_events)
    meta["music_library_total"] = len(base["music_library"])
    meta["music_source"] = music.get("meta", {}).get("source")
    meta["generated_at"] = datetime.now().isoformat(timespec="seconds")

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(base, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: days={len(out_days)} photos={meta['photo_total']} "
          f"notes={meta['notes_total']} books={meta['books_total']} "
          f"music={len(music_events)} size={os.path.getsize(args.out)/1e6:.1f} MB")


if __name__ == "__main__":
    main()
