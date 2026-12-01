#!/usr/bin/env python3
"""Extract local book covers and publication years from Apple Books EPUBs.

The files in iCloud Drive are unzipped EPUB directories. For each book we read
META-INF/container.xml and the OPF package, then copy the cover image (resized
with sips) into data/book_covers and record the publication year.

Output:
  data/book_covers/<asset_id>.jpg
  data/book_meta.json  {"apple_book_<asset_id>": {"year": 2016, "cover_file": "..."}}

Usage:
  python3 scripts/apple_books_covers.py
"""

from __future__ import annotations

import argparse
import os
import glob
import json
import os
import re
import shutil
import sqlite3
import subprocess
import xml.etree.ElementTree as ET

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
YEAR_RE = re.compile(r"\b(1[5-9]\d\d|20\d\d)\b")


def first_match(pattern: str) -> str:
    matches = sorted(glob.glob(pattern))
    if not matches:
        raise SystemExit("not found: " + pattern)
    return matches[-1]


def local(tag: str) -> str:
    return tag.split("}")[-1]


def opf_path_for(directory: str) -> str | None:
    container = os.path.join(directory, "META-INF", "container.xml")
    if not os.path.exists(container):
        return None
    try:
        root = ET.parse(container).getroot()
    except ET.ParseError:
        return None
    for elem in root.iter():
        if local(elem.tag) == "rootfile":
            path = elem.attrib.get("full-path")
            if path:
                return os.path.join(directory, path)
    return None


def read_opf(opf_path: str) -> tuple[int | None, str | None]:
    try:
        root = ET.parse(opf_path).getroot()
    except ET.ParseError:
        return None, None
    base = os.path.dirname(opf_path)

    manifest: dict[str, dict] = {}
    for elem in root.iter():
        if local(elem.tag) == "item":
            manifest[elem.attrib.get("id", "")] = dict(elem.attrib)

    # Publication year: prefer dc:date with event=publication, else the first.
    dates = []
    for elem in root.iter():
        if local(elem.tag) != "date" or not (elem.text or "").strip():
            continue
        value = elem.text.strip()
        match = YEAR_RE.search(value)
        if not match:
            continue
        event = (elem.attrib.get("event") or "").lower()
        dates.append((0 if "publication" in event else 1, match.group(1)))
    year = int(sorted(dates)[0][1]) if dates else None

    cover_href = None
    for item in manifest.values():
        if "cover-image" in (item.get("properties") or ""):
            cover_href = item.get("href")
            break
    if not cover_href:
        for elem in root.iter():
            if local(elem.tag) == "meta" and (elem.attrib.get("name") or "").lower() == "cover":
                item = manifest.get(elem.attrib.get("content") or "")
                if item:
                    cover_href = item.get("href")
                break

    cover_path = os.path.join(base, cover_href) if cover_href else None
    if cover_path and not os.path.exists(cover_path):
        cover_path = None
    if not cover_path:
        # Fallback: any image whose name mentions a cover.
        for root_dir in (base, os.path.dirname(base)):
            if not os.path.isdir(root_dir):
                continue
            for name in sorted(os.listdir(root_dir)):
                stem, ext = os.path.splitext(name)
                if ext.lower() in IMAGE_EXT and "cover" in stem.lower():
                    cover_path = os.path.join(root_dir, name)
                    break
            if cover_path:
                break
    return year, cover_path


def copy_cover(src: str, dst: str) -> bool:
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if shutil.which("sips"):
        proc = subprocess.run(
            ["sips", "-s", "format", "jpeg", "-Z", "600", src, "--out", dst],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if proc.returncode == 0 and os.path.exists(dst) and os.path.getsize(dst) > 0:
            return True
    try:
        shutil.copyfile(src, dst)
        return True
    except OSError:
        return False


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--library", default=os.path.expanduser(
        "~/Library/Containers/com.apple.iBooksX/Data/Documents/BKLibrary/BKLibrary-*.sqlite"))
    ap.add_argument("--books", default="data/apple_books.json")
    ap.add_argument("--covers", default="data/book_covers")
    ap.add_argument("--meta", default="data/book_meta.json")
    args = ap.parse_args()

    library = first_match(args.library)
    con = sqlite3.connect("file:" + library + "?mode=ro", uri=True)
    rows = con.execute("""
        SELECT ZASSETID, ZTITLE, ZPATH FROM ZBKLIBRARYASSET
        WHERE ZTITLE IS NOT NULL AND trim(ZTITLE) <> ''
    """).fetchall()

    known = {}
    if os.path.exists(args.meta):
        known = json.load(open(args.meta, encoding="utf-8"))

    meta = dict(known)
    years = covers = 0
    os.makedirs(args.covers, exist_ok=True)
    for asset_id, title, path in rows:
        book_id = "apple_book_" + (asset_id or title)
        if not path or not os.path.isdir(path):
            continue
        opf_path = opf_path_for(path)
        if not opf_path:
            continue
        year, cover = read_opf(opf_path)
        entry = dict(meta.get(book_id) or {})
        if year:
            entry["year"] = year
            years += 1
        if cover:
            name = (asset_id or re.sub(r"\W+", "_", title)) + ".jpg"
            if copy_cover(cover, os.path.join(args.covers, name)):
                entry["cover_file"] = name
                covers += 1
        if entry:
            meta[book_id] = entry
        if len(meta) % 50 == 0:
            print(f"processed {len(meta)}", flush=True)

    with open(args.meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.meta}: {len(meta)} books, {years} years, {covers} covers; "
          f"covers dir {args.covers}")


if __name__ == "__main__":
    main()
