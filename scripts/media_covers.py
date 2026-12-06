#!/usr/bin/env python3
"""Copy film and series posters from a local Plex metadata directory.

Plex keeps the selected poster on disk under ``Metadata/Movies`` or
``Metadata/TV Shows``.  This script maps each Plex item in ``data/media.json``
to its metadata bundle, copies the poster into ``data/media_covers`` and adds a
``cover_file`` field to the item.  It needs no Plex token.

If a poster was never written to the bundle, ``--fallback-web`` tries the
public Plex metadata URL from a duplicate library row and then the Wikipedia
summary image.  It is intended for the important items only.

    python3 scripts/media_covers.py \
        --media data/media.json \
        --plex-db "/var/lib/plexmediaserver/.../com.plexapp.plugins.library.db" \
        --metadata-root "/var/lib/plexmediaserver/.../Metadata" \
        --fallback-web
"""

from __future__ import annotations

import argparse
import io
import json
import re
import shutil
import sqlite3
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # optional: keep the original Plex poster untouched
    Image = None

ID_RE = re.compile(r"^(movie|series)_(\d+)$")
USER_AGENT = "life-media-covers/1.0"


def image_ext(data: bytes) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return ".webp"
    if data.startswith(b"GIF8"):
        return ".gif"
    return ".jpg"


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def save_cover(raw: bytes, dest: Path, args: argparse.Namespace) -> bool:
    if Image and args.max_width:
        try:
            with Image.open(io.BytesIO(raw)) as image:
                image = image.convert("RGB")
                if image.width > args.max_width:
                    height = max(1, round(image.height * args.max_width / image.width))
                    image = image.resize((args.max_width, height), Image.LANCZOS)
                image.save(dest, "JPEG", quality=args.quality, optimize=True)
            return True
        except Exception:
            dest.unlink(missing_ok=True)
            return False
    dest.write_bytes(raw)
    return True


def wiki_image(title: str) -> str:
    base = title.replace(" ", "_")
    for suffix in ("", "_(film)", "_(TV_series)", "_(American_TV_series)"):
        slug = urllib.parse.quote(base + suffix, safe="()_,")
        url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{slug}"
        try:
            data = json.loads(download(url))
        except Exception:
            continue
        image = data.get("originalimage") or data.get("thumbnail") or {}
        if image.get("source"):
            return image["source"]
    return ""


def tvmaze_image(title: str) -> str:
    url = "https://api.tvmaze.com/singlesearch/shows?q=" + urllib.parse.quote(title)
    try:
        data = json.loads(download(url))
    except Exception:
        return ""
    image = data.get("image") or {}
    return image.get("original") or image.get("medium") or ""


def important(item: dict) -> bool:
    if item.get("favorite") or item.get("watched"):
        return True
    return float(item.get("rating") or 0) >= 8.5 and int(item.get("year") or 0) > 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--media", default="data/media.json")
    ap.add_argument("--plex-db", required=True)
    ap.add_argument("--metadata-root", required=True)
    ap.add_argument("--out-dir", default="data/media_covers")
    ap.add_argument("--max-width", type=int, default=360, help="resize wider posters to this width (Pillow only)")
    ap.add_argument("--quality", type=int, default=82, help="JPEG quality for resized posters")
    ap.add_argument("--force", action="store_true", help="overwrite an existing cover")
    ap.add_argument("--fallback-web", action="store_true", help="try public Plex/Wikipedia images for important missing covers")
    ap.add_argument("--fallback-limit", type=int, default=60, help="maximum number of web fallbacks")
    ap.add_argument("--no-update", action="store_true", help="only copy posters, do not write media JSON")
    args = ap.parse_args()

    media_path = Path(args.media)
    data = json.loads(media_path.read_text(encoding="utf-8"))
    items = data.get("items") or []
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    metadata_root = Path(args.metadata_root)

    db = sqlite3.connect(f"file:{args.plex_db}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row

    if args.force:
        for item in items:
            item.pop("cover_file", None)

    copied = 0
    missing = 0
    no_hash = 0
    invalid = 0
    for item in items:
        match = ID_RE.match(str(item.get("id") or ""))
        if not match:
            continue
        kind, plex_id = match.groups()
        row = db.execute(
            "select hash, coalesce(user_thumb_url,'') thumb from metadata_items where id=?",
            (int(plex_id),),
        ).fetchone()
        if not row or not row["hash"] or not row["thumb"].startswith("metadata://posters/"):
            no_hash += 1
            continue
        section = "Movies" if kind == "movie" else "TV Shows"
        digest = row["hash"]
        poster = row["thumb"][len("metadata://posters/"):]
        bundle = metadata_root / section / digest[0] / (digest[1:] + ".bundle")
        candidates = [
            bundle / "Contents" / "_combined" / "posters" / poster,
            bundle / "Contents" / "Posters" / poster,
        ]
        source = next((p for p in candidates if p.is_file()), None)
        if source is None:
            missing += 1
            continue
        raw = source.read_bytes()
        ext = image_ext(raw)
        dest = out_dir / (str(item["id"]) + (".jpg" if Image and args.max_width else ext))
        if args.force or not dest.exists() or dest.stat().st_size != len(raw):
            if not save_cover(raw, dest, args):
                invalid += 1
                item.pop("cover_file", None)
                continue
        item["cover_file"] = dest.name
        copied += 1

    web = 0
    if args.fallback_web:
        for item in items:
            if web >= args.fallback_limit:
                break
            if item.get("cover_file") or not important(item):
                continue
            title = str(item.get("title") or "").strip()
            url = ""
            if title:
                url = tvmaze_image(title) if item.get("type") == "series" else wiki_image(title)
            if not url:
                continue
            try:
                raw = download(url)
            except Exception:
                continue
            ext = image_ext(raw)
            dest = out_dir / (str(item["id"]) + (".jpg" if Image and args.max_width else ext))
            if not save_cover(raw, dest, args):
                invalid += 1
                continue
            item["cover_file"] = dest.name
            web += 1

    db.close()
    if not args.no_update:
        media_path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({
        "items": len(items), "covers": copied + web, "plex_bundle": copied,
        "web_fallback": web, "missing_bundle": missing,
        "no_plex_poster": no_hash, "invalid_image": invalid,
        "out": str(out_dir), "updated": not args.no_update,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
