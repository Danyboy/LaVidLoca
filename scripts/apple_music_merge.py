#!/usr/bin/env python3
"""Merge Apple Music playlists into the archive music file.

Policy:
  * master / synthetic playlists (Library, Music, Focus, New Music Mix) are skipped;
  * playlists without Date Added are skipped;
  * songs are deduplicated by normalised artist+title, first playlist wins;
  * playlists that share a Date Added are spread inside a window of at most
    60 days or until the next playlist date;
  * every generated event is marked approximate because a playlist has no
    creation date in the XML, only per-track Date Added values.

Usage:
  python3 scripts/apple_music_merge.py \
      --music data/music.json --apple data/apple_music.json \
      --out data/music.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
from collections import defaultdict
from datetime import date, timedelta

SKIP_NAMES = {"library", "music", "focus", "new music mix"}
MAX_WINDOW_DAYS = 60


def norm(value: str) -> str:
    value = (value or "").lower().replace("ё", "е")
    value = re.sub(r"[^\wа-я0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def track_key(artist: str, title: str) -> str:
    return norm((artist or "") + " " + (title or ""))


def parse_day(value: str) -> date | None:
    try:
        return date.fromisoformat((value or "")[:10])
    except ValueError:
        return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--music", default="data/music.json")
    ap.add_argument("--apple", default="data/apple_music.json")
    ap.add_argument("--out", default="data/music.json")
    args = ap.parse_args()

    music = json.load(open(args.music, encoding="utf-8"))
    apple = json.load(open(args.apple, encoding="utf-8"))

    playlists = []
    for p in apple.get("playlists") or []:
        name = (p.get("name") or "").strip()
        if p.get("master") or norm(name) in SKIP_NAMES:
            continue
        start = parse_day(p.get("added_from") or "")
        if not start:
            continue
        playlists.append((start, p))
    playlists.sort(key=lambda x: (x[0], x[1].get("playlist_id") or 0))

    # Deduplicate playlists with the same name and start date (XML duplicates).
    uniq = []
    seen_playlists = set()
    for start, p in playlists:
        key = (norm(p.get("name") or ""), start.isoformat())
        if key in seen_playlists:
            continue
        seen_playlists.add(key)
        uniq.append((start, p))
    playlists = uniq

    # Group by start date so colliding playlists can be spread in time.
    groups: dict[date, list[dict]] = defaultdict(list)
    for start, p in playlists:
        groups[start].append(p)
    group_dates = sorted(groups)

    seen_tracks: set[str] = set()
    events = []
    added_tracks = []
    for gi, start in enumerate(group_dates):
        next_start = group_dates[gi + 1] if gi + 1 < len(group_dates) else None
        window_end = start + timedelta(days=MAX_WINDOW_DAYS)
        if next_start and next_start < window_end:
            window_end = next_start
        span = max(1, (window_end - start).days)

        # Only playlists that contribute new songs get an event.
        prepared = []
        for p in groups[start]:
            fresh = []
            for t in p.get("tracks") or []:
                key = track_key(t.get("artist") or "", t.get("name") or "")
                if not key or key in seen_tracks:
                    continue
                seen_tracks.add(key)
                fresh.append(t)
                added_tracks.append(t)
            if fresh:
                prepared.append((p, fresh))
        count = len(prepared)
        for i, (p, fresh) in enumerate(prepared):
            offset = 0 if count <= 1 else round(span * i / count)
            when = start + timedelta(days=offset)
            approx = when != start
            tracks = [{
                "artist": t.get("artist") or "",
                "title": t.get("name") or "",
                "album": t.get("album") or "",
                "duration": int(round((t.get("duration_ms") or 0) / 1000)),
            } for t in fresh]
            events.append({
                "id": "music_apple_playlist_" + str(p.get("playlist_id") or norm(p.get("name") or "x"))[:48],
                "date": when.isoformat(),
                "kind": "playlist",
                "artist": "",
                "title": p.get("name") or "Apple Music",
                "text": f"{len(tracks)} треков · дата приблизительная",
                "source": "Apple Music",
                "approx": True,
                "tracks": tracks,
            })

    existing = list(music.get("events") or [])
    ids = {e.get("id") for e in existing}
    for ev in events:
        if ev["id"] in ids:
            ev["id"] += "_2"
        ids.add(ev["id"])
    existing.extend(events)
    existing.sort(key=lambda e: (e.get("date") or "", e.get("id") or ""))

    library = list(music.get("library") or [])
    lib_keys = {track_key(t.get("artist") or "", t.get("title") or "") for t in library}
    for t in added_tracks:
        key = track_key(t.get("artist") or "", t.get("name") or "")
        if not key or key in lib_keys:
            continue
        lib_keys.add(key)
        library.append({
            "artist": t.get("artist") or "",
            "title": t.get("name") or "",
            "album": t.get("album") or "",
            "duration": int(round((t.get("duration_ms") or 0) / 1000)),
        })

    meta = dict(music.get("meta") or {})
    meta.update({
        "events": len(existing),
        "library": len(library),
        "apple_playlists": len(events),
        "apple_tracks": len(added_tracks),
        "apple_spread_from": group_dates[0].isoformat() if group_dates else None,
        "apple_spread_to": group_dates[-1].isoformat() if group_dates else None,
    })
    out = dict(music)
    out["meta"] = meta
    out["events"] = existing
    out["library"] = library

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    print(f"wrote {args.out}: +{len(events)} playlist events, +{len(added_tracks)} unique tracks, "
          f"library={len(library)}, events={len(existing)}")


if __name__ == "__main__":
    main()
