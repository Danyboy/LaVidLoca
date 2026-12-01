#!/usr/bin/env python3
"""Merge Evernote notes.json and Apple Notes apple_notes.json.

Evernote notebooks were not preserved in the original ENEX export; its tags
are the closest folder information. Apple Notes folders come from ZTITLE2.
Obvious duplicate folder names are normalised, while the rest are preserved.

Usage:
  python3 scripts/merge_notes.py \
      --evernote data/notes.json \
      --apple data/apple_notes.json \
      --out data/notes.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
from collections import Counter

FOLDER_MAP = {
    "notes": "Заметки",
    "заметки": "Заметки",
    "книги 1": "Книги",
    "рецепты 1": "Рецепты",
    "путешествие": "Путешествия",
    "путешествие💛": "Путешествия",
    "travel": "Путешествия",
    "испания моё": "Испания",
    "spain": "Испания",
    "home": "Дом",
    "дома": "Дом",
    "машины": "Машина",
    "болезни": "Здоровье",
    "пп": "Здоровье",
    "технологии": "Техника",
    "электроника": "Техника",
    "it": "IT",
    "мелочи": "Разное",
    "полезное": "Разное",
    "заметки без названия": "Разное",
}
DROP_FOLDERS = {"recently deleted", "корзина"}


def norm_folder(value: str) -> str:
    value = re.sub(r"\s+", " ", (value or "").strip())
    if not value:
        return "Разное"
    low = value.lower()
    if low in DROP_FOLDERS:
        return ""
    return FOLDER_MAP.get(low, value[:60])


def clean_text(value: str) -> str:
    """PostgreSQL text cannot contain NUL bytes."""
    return (value or "").replace("\x00", "")


def norm_text(value: str) -> str:
    value = (value or "").lower().replace("ё", "е")
    value = re.sub(r"[^\wа-я0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def note_key(n: dict) -> tuple[str, str, str]:
    return (n.get("date") or "", norm_text(n.get("title") or ""), norm_text(n.get("text") or "")[:220])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--evernote", default="data/notes.json")
    ap.add_argument("--apple", default="data/apple_notes.json")
    ap.add_argument("--out", default="data/notes.json")
    args = ap.parse_args()

    evernote = json.load(open(args.evernote, encoding="utf-8")).get("notes", [])
    apple = json.load(open(args.apple, encoding="utf-8")).get("notes", [])

    merged: dict[tuple[str, str, str], dict] = {}
    for n in evernote:
        folder = norm_folder((n.get("tags") or ["Разное"])[0])
        if not folder:
            continue
        item = dict(n)
        item["folder"] = folder
        item["source"] = "evernote"
        item["title"] = clean_text(item.get("title"))
        item["text"] = clean_text(item.get("text"))
        item.setdefault("updated", n.get("created"))
        item.setdefault("tags", [])
        key = note_key(item)
        merged[key] = item

    for n in apple:
        folder = norm_folder(n.get("folder") or "Разное")
        if not folder:
            continue
        item = dict(n)
        item["folder"] = folder
        item["title"] = clean_text(item.get("title"))
        item["text"] = clean_text(item.get("text"))
        key = note_key(item)
        previous = merged.get(key)
        if previous is None or len(item.get("text") or "") > len(previous.get("text") or ""):
            merged[key] = item

    notes = list(merged.values())
    notes.sort(key=lambda n: (n.get("created") or "", n.get("id") or ""))
    folders = Counter(n["folder"] for n in notes)
    out = {
        "meta": {
            "source": "Evernote + Apple Notes",
            "count": len(notes),
            "folders": len(folders),
            "evernote": len(evernote),
            "apple": len(apple),
            "from": min((n["date"] for n in notes), default=None),
            "to": max((n["date"] for n in notes), default=None),
        },
        "folders": [{"name": f, "count": c} for f, c in sorted(folders.items(), key=lambda x: (-x[1], x[0]))],
        "notes": notes,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(notes)} notes, {len(folders)} folders")


if __name__ == "__main__":
    main()
