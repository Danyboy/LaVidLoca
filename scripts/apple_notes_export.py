#!/usr/bin/env python3
"""Export Apple Notes from the local NoteStore.sqlite.

Apple stores modern note bodies as a gzipped protobuf in ZICNOTEDATA.ZDATA.
There is no public schema for the protobuf, so this script extracts all
length-delimited UTF-8 strings in order. That is enough to recover the note
text (including lists, tables and equations) without external dependencies.

Usage:
  python3 scripts/apple_notes_export.py --out data/apple_notes.json
"""

from __future__ import annotations

import argparse
import os
import gzip
import json
import os
import re
import sqlite3
import zlib
from datetime import datetime, timedelta, timezone

APPLE_EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)
UUID_RE = re.compile(r"^[0-9a-fA-F-]{16,}$")


def varint(buf: bytes, i: int):
    value = 0
    shift = 0
    while i < len(buf):
        c = buf[i]
        i += 1
        value |= (c & 0x7F) << shift
        if not (c & 0x80):
            return value, i
        shift += 7
        if shift > 63:
            break
    return None, i


def looks_text(payload: bytes) -> bool:
    try:
        text = payload.decode("utf-8")
    except UnicodeDecodeError:
        return False
    if len(text) < 2:
        return False
    printable = sum(1 for c in text if c.isprintable() or c in "\n\t\r ")
    if printable / len(text) < 0.85:
        return False
    if not any(c.isalpha() or c.isdigit() for c in text):
        return False
    if UUID_RE.match(text):
        return False
    low = text.strip().lower()
    if low.startswith(("com.apple.", "iccloud", "notestore", "ns", "__")):
        return False
    return True


def extract_strings(buf: bytes, out: list[str], depth: int = 0) -> None:
    if depth > 8:
        return
    i = 0
    while i < len(buf):
        key, i2 = varint(buf, i)
        if key is None:
            return
        i = i2
        wire = key & 7
        if wire == 0:
            _, i = varint(buf, i)
        elif wire == 1:
            i += 8
        elif wire == 5:
            i += 4
        elif wire == 2:
            length, i2 = varint(buf, i)
            if length is None:
                return
            i = i2
            if length < 0 or i + length > len(buf):
                return
            payload = buf[i:i + length]
            i += length
            if looks_text(payload):
                text = payload.decode("utf-8")
                if not out or out[-1] != text:
                    out.append(text)
            else:
                extract_strings(payload, out, depth + 1)
        else:
            return


def note_text(blob: bytes) -> str:
    if not blob:
        return ""
    try:
        raw = gzip.decompress(blob)
    except OSError:
        try:
            raw = zlib.decompress(blob)
        except zlib.error:
            return ""
    parts: list[str] = []
    extract_strings(raw, parts)
    text = "\n".join(parts)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text


def core_date(value) -> datetime | None:
    if value is None:
        return None
    try:
        return (APPLE_EPOCH + timedelta(seconds=float(value))).astimezone()
    except (TypeError, ValueError, OverflowError):
        return None


def clean_title(value: str) -> str:
    value = (value or "").replace("\t", " ").replace("\u200b", "")
    value = re.sub(r"\s+", " ", value).strip()
    return value.strip(" +")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=os.path.expanduser("~/Library/Group Containers/group.com.apple.notes/NoteStore.sqlite"))
    ap.add_argument("--out", default="data/apple_notes.json")
    args = ap.parse_args()

    con = sqlite3.connect("file:" + args.db + "?mode=ro", uri=True)
    folder_rows = con.execute("""
        SELECT Z_PK, coalesce(ZTITLE2,''), coalesce(ZUSERTITLE,''), coalesce(ZNAME,''), coalesce(ZFOLDERTYPE,0)
        FROM ZICCLOUDSYNCINGOBJECT
        WHERE ZTITLE2 IS NOT NULL OR ZUSERTITLE IS NOT NULL OR ZFOLDERTYPE IS NOT NULL
    """).fetchall()
    folders = {}
    for pk, title2, user_title, name, ftype in folder_rows:
        name = (user_title or title2 or name or "").strip()
        if name:
            folders[pk] = name
    rows = con.execute("""
        SELECT o.Z_PK, o.ZTITLE1, o.ZSNIPPET, o.ZIDENTIFIER, o.ZFOLDER,
               o.ZCREATIONDATE3, o.ZCREATIONDATE2, o.ZCREATIONDATE1,
               o.ZCREATIONDATE, o.ZMODIFICATIONDATE1, o.ZMODIFIEDDATE,
               d.ZDATA
        FROM ZICCLOUDSYNCINGOBJECT o
        JOIN ZICNOTEDATA d ON d.ZNOTE = o.Z_PK
        ORDER BY coalesce(o.ZCREATIONDATE3, o.ZMODIFICATIONDATE1, o.ZCREATIONDATE) 
    """).fetchall()

    notes = []
    for row in rows:
        pk, title1, snippet, ident, folder, c3, c2, c1, c0, m1, md, blob = row
        created = core_date(c3) or core_date(c2) or core_date(c1) or core_date(c0) or core_date(m1) or core_date(md)
        if created is None:
            continue
        text = note_text(blob)
        title = clean_title(title1 or "")
        if not title:
            first = text.splitlines()[0] if text else ""
            title = clean_title(first) or clean_title(snippet or "") or "Заметка"
        if not text:
            text = (snippet or "").strip()
        folder_name = folders.get(folder, "Notes") if folder else "Notes"
        if folder_name == "Recently Deleted":
            continue
        updated = core_date(m1) or core_date(md) or created
        notes.append({
            "id": "apple_note_" + (ident or str(pk)),
            "date": created.strftime("%Y-%m-%d"),
            "time": created.strftime("%H:%M"),
            "created": created.isoformat(timespec="seconds"),
            "updated": updated.isoformat(timespec="seconds"),
            "title": title,
            "text": text,
            "tags": ["apple_notes", folder_name] if folder_name else ["apple_notes"],
            "source": "apple_notes",
            "folder": folder_name,
        })

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({
            "meta": {
                "source": "Apple Notes NoteStore.sqlite",
                "count": len(notes),
                "from": min((n["date"] for n in notes), default=None),
                "to": max((n["date"] for n in notes), default=None),
            },
            "notes": notes,
        }, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(notes)} notes")


if __name__ == "__main__":
    main()
