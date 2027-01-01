#!/usr/bin/env python3
"""Back up all Navidrome and Apple Music playlists.

Navidrome playlists are fetched through the Subsonic API, including every
track. Apple Music playlists come from the exported ``data/apple_music.json``.
The result is a JSON snapshot per source, a Markdown summary and a zip archive.

    set -a; . ./.env; set +a
    python3 scripts/backup_playlists.py
    python3 scripts/backup_playlists.py --date 2026-12-07 --out-dir data/backups
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path


def clean(value) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


class Navidrome:
    def __init__(self, base: str, user: str, password: str, timeout: int = 60):
        self.base = (base or "").rstrip("/")
        self.user = user
        self.password = password
        self.timeout = timeout

    def call(self, method: str, **params):
        salt = "life"
        token = hashlib.md5((self.password + salt).encode("utf-8")).hexdigest()
        query = {
            "u": self.user,
            "t": token,
            "s": salt,
            "v": "1.16.1",
            "c": "life",
            "f": "json",
        }
        query.update(params)
        url = f"{self.base}/rest/{method}?{urllib.parse.urlencode(query)}"
        req = urllib.request.Request(url, headers={"User-Agent": "life-archive/0.1"})
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            payload = json.load(resp)
        return payload.get("subsonic-response") or {}


def navidrome_playlists() -> dict:
    api = Navidrome(
        os.environ.get("NAVIDROME_URL", ""),
        os.environ.get("NAVIDROME_USER", ""),
        os.environ.get("NAVIDROME_PASS", ""),
        timeout=60,
    )
    playlists = (api.call("getPlaylists").get("playlists") or {}).get("playlist") or []
    if isinstance(playlists, dict):
        playlists = [playlists]
    result = []
    total_tracks = 0
    for playlist in playlists:
        entries = (api.call("getPlaylist", id=playlist.get("id")).get("playlist") or {}).get("entry") or []
        if isinstance(entries, dict):
            entries = [entries]
        tracks = []
        for song in entries:
            tracks.append(
                {
                    "id": str(song.get("id") or ""),
                    "title": clean(song.get("title")),
                    "artist": clean(song.get("artist")),
                    "album": clean(song.get("album")),
                    "duration": int(song.get("duration") or 0),
                    "track": song.get("track"),
                    "year": song.get("year"),
                    "discNumber": song.get("discNumber"),
                    "path": song.get("path"),
                }
            )
        total_tracks += len(tracks)
        result.append(
            {
                "id": str(playlist.get("id") or ""),
                "name": clean(playlist.get("name")),
                "comment": clean(playlist.get("comment")),
                "owner": clean(playlist.get("owner")),
                "public": bool(playlist.get("public")),
                "songCount": int(playlist.get("songCount") or len(tracks)),
                "duration": int(playlist.get("duration") or 0),
                "created": playlist.get("created"),
                "changed": playlist.get("changed"),
                "tracks": tracks,
            }
        )
    return {
        "meta": {
            "source": "Navidrome",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "playlists": len(result),
            "tracks": total_tracks,
        },
        "playlists": result,
    }


def apple_playlists(path: Path) -> dict:
    source = json.loads(path.read_text(encoding="utf-8"))
    playlists = []
    total_tracks = 0
    for playlist in source.get("playlists") or []:
        tracks = [dict(track) for track in playlist.get("tracks") or []]
        total_tracks += len(tracks)
        playlists.append(
            {
                "name": clean(playlist.get("name")),
                "playlist_id": playlist.get("playlist_id"),
                "master": playlist.get("master"),
                "smart": playlist.get("smart"),
                "track_count": len(tracks),
                "added_from": playlist.get("added_from"),
                "added_to": playlist.get("added_to"),
                "tracks": tracks,
            }
        )
    return {
        "meta": {
            "source": "Apple Music Library.xml",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "playlists": len(playlists),
            "tracks": total_tracks,
            "source_file": str(path),
        },
        "playlists": playlists,
    }


def markdown(nav: dict, apple: dict, date: str) -> str:
    lines = [
        f"# Playlists backup — {date}",
        "",
        f"Navidrome: **{nav['meta']['playlists']}** playlists, "
        f"**{nav['meta']['tracks']}** tracks.",
        "",
        f"Apple Music: **{apple['meta']['playlists']}** playlists, "
        f"**{apple['meta']['tracks']}** tracks.",
        "",
        "## Navidrome",
        "",
        "| Playlist | Tracks |",
        "| --- | ---: |",
    ]
    for playlist in sorted(nav["playlists"], key=lambda item: item["name"].casefold()):
        lines.append(f"| {playlist['name']} | {len(playlist['tracks'])} |")
    lines += ["", "## Apple Music", "", "| Playlist | Tracks |", "| --- | ---: |"]
    for playlist in sorted(apple["playlists"], key=lambda item: item["name"].casefold()):
        lines.append(f"| {playlist['name']} | {len(playlist['tracks'])} |")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apple", default="data/apple_music.json")
    ap.add_argument("--out-dir", default="data/backups")
    ap.add_argument("--date", default=datetime.now().strftime("%Y-%m-%d"))
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    nav = navidrome_playlists()
    apple = apple_playlists(Path(args.apple))
    nav_path = out_dir / f"navidrome_playlists_{args.date}.json"
    apple_path = out_dir / f"apple_music_playlists_{args.date}.json"
    md_path = out_dir / f"playlists_{args.date}.md"
    nav_path.write_text(json.dumps(nav, ensure_ascii=False, indent=1), encoding="utf-8")
    apple_path.write_text(json.dumps(apple, ensure_ascii=False, indent=1), encoding="utf-8")
    md_path.write_text(markdown(nav, apple, args.date), encoding="utf-8")

    zip_path = out_dir / f"playlists_{args.date}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.write(nav_path, nav_path.name)
        archive.write(apple_path, apple_path.name)
        archive.write(md_path, md_path.name)

    print(
        json.dumps(
            {
                "date": args.date,
                "navidrome_playlists": nav["meta"]["playlists"],
                "navidrome_tracks": nav["meta"]["tracks"],
                "apple_playlists": apple["meta"]["playlists"],
                "apple_tracks": apple["meta"]["tracks"],
                "files": [str(nav_path), str(apple_path), str(md_path), str(zip_path)],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
