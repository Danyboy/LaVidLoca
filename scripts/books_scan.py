#!/usr/bin/env python3
"""Find book-related photos/screenshots in Immich and OCR them.

Run this on a Mac (Apple Vision OCR) or add another OCR backend.  The script
writes candidate assets with dates, OCR text and title guesses to
``data/book_scan/candidates.json`` and downloads the previews to
``data/book_scan/thumbs`` so the result can be reviewed as a gallery.

Example:
  IMMICH_URL=https://photos.example.com IMMICH_API_KEY=... \
    python3 scripts/books_scan.py --limit 60 --out data/book_scan/candidates.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from collections import OrderedDict
from datetime import datetime, timezone

UA = "life-archive/0.1"
QUERIES = [
    "book", "books", "book cover", "book page", "reading a book",
    "kindle", "bookstore", "library", "book shelf", "book stack",
    "книга", "книги", "обложка книги", "страница книги", "читаю книгу",
    "книжная полка", "книги стопка", "электронная книга",
]

BOOK_WORDS = re.compile(
    r"(?i)(книг|роман|повест|рассказ|автор|издательств|перевод|"
    r"глава|часть|страниц|isbn|тираж|литератур|проза|поэзи|"
    r"book|novel|author|publisher|chapter|page|kindle|epub|"
    r"чита|прочит|дочит|обложк|аннотац|серия|жанр|библиотек)"
)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def smart(url, key, query, size):
    body = json.dumps({"query": query, "size": size}).encode()
    req = urllib.request.Request(
        url.rstrip("/") + "/api/search/smart", data=body, method="POST",
        headers={"x-api-key": key, "content-type": "application/json", "user-agent": UA},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def download(url, key, asset_id, path):
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return True
    req = urllib.request.Request(
        url.rstrip("/") + f"/api/assets/{asset_id}/thumbnail?size=preview",
        headers={"x-api-key": key, "user-agent": UA},
    )
    tmp = path + ".part"
    try:
        with urllib.request.urlopen(req, timeout=90) as r, open(tmp, "wb") as f:
            shutil.copyfileobj(r, f)
        os.replace(tmp, path)
        return True
    except Exception as e:  # noqa: BLE001
        log(f"  ! download {asset_id}: {e}")
        try:
            os.remove(tmp)
        except OSError:
            pass
        return False


def run_ocr(paths, swift_script):
    out = {}
    batch = 40
    for i in range(0, len(paths), batch):
        chunk = paths[i:i + batch]
        log(f"  OCR {i + 1}..{min(i + batch, len(paths))} / {len(paths)}")
        cmd = ["swift", swift_script] + chunk
        try:
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        except Exception as e:  # noqa: BLE001
            log(f"  ! OCR failed: {e}")
            continue
        cur = None
        for line in p.stdout.splitlines():
            if line.startswith("FILE\t"):
                cur = line.split("\t", 1)[1]
                out[cur] = []
            elif line.startswith("ERR\t"):
                cur = None
            elif cur is not None:
                out[cur].append(line)
    return out


def title_guesses(lines):
    out = []
    for line in lines:
        s = " ".join(line.split())
        if len(s) < 2 or len(s) > 100:
            continue
        if re.search(r"https?://|@[a-z0-9_]+|t\.me/|youtube\.com|youtu\.be", s, re.I):
            continue
        if re.fullmatch(r"[\d\s.,:/–—-]+", s):
            continue
        score = 0
        if BOOK_WORDS.search(s):
            score += 3
        if re.search(r"[А-ЯЁA-Z][а-яёa-z]{2,}", s):
            score += 1
        if re.match(r"^(автор|author|название|title|издательство|publisher)\b", s, re.I):
            score += 4
        if score >= 3:
            out.append((score, s[:160]))
    out.sort(key=lambda x: -x[0])
    return [s for _, s in out[:12]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--immich-url", default=os.getenv("IMMICH_URL", "https://photos.example.com"))
    ap.add_argument("--immich-key", default=os.getenv("IMMICH_API_KEY", ""))
    ap.add_argument("--limit", type=int, default=60, help="smart-search results per query")
    ap.add_argument("--max", type=int, default=500, help="maximum unique assets")
    ap.add_argument("--work", default="data/book_scan")
    ap.add_argument("--out", default="data/book_scan/candidates.json")
    ap.add_argument("--ocr-script", default="scripts/ocr.swift")
    ap.add_argument("--no-ocr", action="store_true")
    ap.add_argument("--queries", default="")
    args = ap.parse_args()
    if not args.immich_key:
        raise SystemExit("IMMICH_API_KEY is required")

    queries = [q.strip() for q in args.queries.split(",") if q.strip()] or QUERIES
    assets = OrderedDict()
    hits = {}
    for q in queries:
        try:
            data = smart(args.immich_url, args.immich_key, q, args.limit)
        except Exception as e:  # noqa: BLE001
            log(f"query {q!r} failed: {e}")
            continue
        items = ((data.get("assets") or {}).get("items") or [])
        log(f"{q!r}: {len(items)}")
        for x in items:
            if x.get("type") and x.get("type") != "IMAGE":
                continue
            aid = x.get("id")
            if not aid:
                continue
            if aid not in assets and len(assets) < args.max:
                assets[aid] = x
            hits.setdefault(aid, []).append(q)

    os.makedirs(os.path.join(args.work, "thumbs"), exist_ok=True)
    paths = []
    for aid, x in assets.items():
        path = os.path.join(args.work, "thumbs", aid + ".jpg")
        if download(args.immich_url, args.immich_key, aid, path):
            paths.append(path)

    ocr = {}
    if not args.no_ocr and paths:
        if shutil.which("swift") and os.path.exists(args.ocr_script):
            ocr = run_ocr(paths, args.ocr_script)
        else:
            log("swift/Vision not available; skipping OCR")

    out = []
    for aid, x in assets.items():
        path = os.path.join(args.work, "thumbs", aid + ".jpg")
        lines = ocr.get(path, [])
        text = "\n".join(lines)
        score = len(BOOK_WORDS.findall(text))
        if any(q.lower() in (x.get("originalFileName") or "").lower() for q in ("book", "книг")):
            score += 4
        if hits.get(aid):
            score += 1
        out.append({
            "id": aid,
            "date": (x.get("localDateTime") or x.get("fileCreatedAt") or "")[:10],
            "time": (x.get("localDateTime") or "")[11:16],
            "filename": x.get("originalFileName") or "",
            "path": x.get("originalPath") or "",
            "queries": hits.get(aid, []),
            "thumb": os.path.relpath(path, os.path.dirname(args.out) or "."),
            "ocr": lines[:80],
            "titles": title_guesses(lines),
            "score": score,
        })
    out.sort(key=lambda x: (-x["score"], x["date"]))
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({
            "generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "queries": queries,
            "assets": len(out),
            "with_text": sum(1 for x in out if x["ocr"]),
            "candidates": out,
        }, f, ensure_ascii=False, indent=1)
    log(f"wrote {args.out}: {len(out)} assets, {sum(1 for x in out if x['ocr'])} with OCR text")
    for x in out[:20]:
        log(f"  {x['date']} score={x['score']} {x['filename']} | {x['titles'][:2]}")


if __name__ == "__main__":
    main()
