#!/usr/bin/env python3
"""Convert an Apple Music / iTunes `Library.xml` export into JSON.

Apple Music keeps its live library in a proprietary `hfma` database, so the
reliable route is the app's own XML export:

  Music → File → Library → Export Library… → save as data/apple_music.xml

Then run:
  python3 scripts/apple_music_export.py \
      --xml data/apple_music.xml --out data/apple_music.json

The XML contains user playlists, track metadata and track `Date Added`
values. A playlist itself has no creation date in the XML, so the script
reports the min/max added dates of its tracks.
"""

from __future__ import annotations

import argparse
import json
import os
import plistlib
from datetime import datetime


def iso(value):
    if isinstance(value, datetime):
        return value.isoformat(timespec="seconds")
    if value is None:
        return ""
    return str(value)


def track_json(track: dict) -> dict:
    return {
        "id": track.get("Track ID"),
        "name": track.get("Name") or "",
        "artist": track.get("Artist") or "",
        "album_artist": track.get("Album Artist") or "",
        "album": track.get("Album") or "",
        "genre": track.get("Genre") or "",
        "year": track.get("Year") or "",
        "duration_ms": track.get("Total Time") or 0,
        "date_added": iso(track.get("Date Added")),
        "play_count": track.get("Play Count") or 0,
        "play_date": iso(track.get("Play Date")),
        "kind": track.get("Kind") or "",
        "location": track.get("Location") or "",
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--xml", default="data/apple_music.xml")
    ap.add_argument("--out", default="data/apple_music.json")
    args = ap.parse_args()

    with open(args.xml, "rb") as f:
        data = plistlib.load(f)
    raw_tracks = data.get("Tracks") or {}
    tracks = {int(k): v for k, v in raw_tracks.items() if str(k).isdigit()}
    raw_playlists = data.get("Playlists") or []

    playlists = []
    for pl in raw_playlists:
        items = pl.get("Playlist Items") or []
        ids = [int(item.get("Track ID")) for item in items if item.get("Track ID") is not None]
        selected = [tracks[i] for i in ids if i in tracks]
        if not selected:
            continue
        selected_json = [track_json(t) for t in selected]
        dates = sorted(d["date_added"][:10] for d in selected_json if d.get("date_added"))
        name = pl.get("Name") or "Playlist"
        playlists.append({
            "name": name,
            "playlist_id": pl.get("Playlist ID"),
            "master": bool(pl.get("Master")),
            "smart": bool(pl.get("Smart Info")),
            "track_count": len(selected),
            "added_from": dates[0] if dates else "",
            "added_to": dates[-1] if dates else "",
            "tracks": selected_json,
        })
    playlists.sort(key=lambda p: (p["added_from"], p["name"]))

    out = {
        "meta": {
            "source": "Apple Music Library.xml",
            "playlists": len(playlists),
            "tracks": len(tracks),
            "generated_from": args.xml,
        },
        "playlists": playlists,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(playlists)} playlists, {len(tracks)} tracks")


if __name__ == "__main__":
    main()
