#!/usr/bin/env python3
"""Build the important-events collection from a WordPress site.

The script reads a local, ignored plan file (``data/events_plan.json`` by
default).  The plan contains the editorial selection: which site posts are
important, their manual category, and optional hand-written events with a
local photo.  WordPress is used only as the source of the post text, date and
lead photo; the result is stored as ``data/events.json`` and the photos are
copied into ``data/event_photos``.  Both paths stay under the ignored data
directory.
"""

from __future__ import annotations

import argparse
import html
import json
import mimetypes
import os
import re
import shutil
import sys
import urllib.parse
import urllib.request
from pathlib import Path

TAG_RE = re.compile(r"<[^>]+>")
IMG_RE = re.compile(r"<img[^>]+(?:src|data-src)=[\"']([^\"']+)[\"']", re.I)
SPACE_RE = re.compile(r"[ \t\r\f\v]+")
BLANK_RE = re.compile(r"\n{3,}")


def fetch_json(url: str) -> object:
    req = urllib.request.Request(url, headers={"User-Agent": "life-events-export/1.0"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.load(resp)


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "life-events-export/1.0"})
    with urllib.request.urlopen(req, timeout=90) as resp:
        return resp.read()


def plain_text(value: str) -> str:
    value = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", value or "")
    value = re.sub(r"(?i)<br\s*/?>", "\n", value)
    value = re.sub(r"(?i)</(p|div|figure|figcaption|li|h[1-6])>", "\n", value)
    value = TAG_RE.sub(" ", value)
    value = html.unescape(value)
    value = SPACE_RE.sub(" ", value)
    value = "\n".join(line.strip() for line in value.splitlines())
    return BLANK_RE.sub("\n\n", value).strip()


def short_summary(text: str, limit: int = 260) -> str:
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    for mark in (". ", "! ", "? "):
        pos = cut.rfind(mark)
        if pos >= limit // 2:
            return cut[: pos + 1].strip()
    return cut.rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"


def extension_for(url: str, fallback: str = ".jpg") -> str:
    path = urllib.parse.urlparse(url).path
    ext = Path(path).suffix.lower()
    if ext in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".heic"}:
        return ".jpg" if ext == ".jpeg" else ext
    return fallback


def pick_image(post: dict) -> str:
    media = (post.get("_embedded") or {}).get("wp:featuredmedia") or []
    if media and isinstance(media[0], dict):
        details = media[0].get("media_details") or {}
        sizes = details.get("sizes") or {}
        for key in ("large", "full", "medium_large", "medium"):
            item = sizes.get(key) or {}
            if item.get("source_url"):
                return item["source_url"]
        if media[0].get("source_url"):
            return media[0]["source_url"]
    content = (post.get("content") or {}).get("rendered") or ""
    match = IMG_RE.search(content)
    return html.unescape(match.group(1)) if match else ""


def save_image(url: str, dest_without_ext: Path) -> str:
    ext = extension_for(url)
    dest = dest_without_ext.with_suffix(ext)
    if not dest.exists():
        dest.write_bytes(fetch_bytes(url))
    return dest.name


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", default="data/events_plan.json")
    ap.add_argument("--out", default="data/events.json")
    ap.add_argument("--photo-dir", default="data/event_photos")
    args = ap.parse_args()

    plan = json.loads(Path(args.plan).read_text(encoding="utf-8"))
    site = (plan.get("site") or "https://example.com").rstrip("/")
    owner = plan.get("owner_name") or ""
    photo_dir = Path(args.photo_dir)
    photo_dir.mkdir(parents=True, exist_ok=True)

    posts = fetch_json(
        f"{site}/wp-json/wp/v2/posts?per_page=100&orderby=date&order=asc&_embed=1"
    )
    posts_by_id = {int(p["id"]): p for p in posts}

    items = []
    for spec in plan.get("items") or []:
        kind = spec.get("kind") or "wp"
        if kind == "manual":
            item = {
                "id": spec["id"],
                "date": spec["date"],
                "title": spec["title"],
                "summary": spec.get("summary") or short_summary(spec.get("description") or ""),
                "description": spec.get("description") or "",
                "category": spec.get("category") or "people",
                "featured": bool(spec.get("featured")),
                "approx": bool(spec.get("approx")),
                "source": "manual",
                "url": "",
                "photos": [],
            }
            photo = spec.get("photo") or ""
            if photo and Path(photo).exists():
                ext = extension_for(photo)
                dest = photo_dir / (item["id"] + ext)
                if not dest.exists():
                    shutil.copyfile(photo, dest)
                item["photos"] = [dest.name]
            elif photo.startswith(("http://", "https://")):
                item["photos"] = [save_image(photo, photo_dir / item["id"])]
            items.append(item)
            continue

        post_id = int(spec["wp_id"])
        post = posts_by_id.get(post_id)
        if not post:
            print(f"skip missing WordPress post {post_id}", file=sys.stderr)
            continue
        title = plain_text((post.get("title") or {}).get("rendered") or "")
        content_html = (post.get("content") or {}).get("rendered") or ""
        text = plain_text(content_html)
        item = {
            "id": spec["id"],
            "date": (post.get("date") or "")[:10],
            "title": spec.get("title") or title,
            "summary": spec.get("summary") or short_summary(text),
            "description": spec.get("description") or text[:6000],
            "category": spec.get("category") or "people",
            "featured": bool(spec.get("featured")),
            "approx": bool(spec.get("approx")),
            "source": "example.com",
            "url": post.get("link") or "",
            "photos": [],
        }
        image_url = pick_image(post)
        if image_url:
            item["photos"] = [save_image(image_url, photo_dir / item["id"])]
        items.append(item)

    items.sort(key=lambda x: (x.get("date") or "", x.get("id") or ""))
    meta = {
        "source": "WordPress + manual",
        "site": site,
        "owner_name": owner,
        "count": len(items),
        "with_photos": sum(1 for x in items if x.get("photos")),
        "from": items[0]["date"] if items else "",
        "to": items[-1]["date"] if items else "",
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"meta": meta, "items": items}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(meta, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
