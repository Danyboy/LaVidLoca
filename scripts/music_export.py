#!/usr/bin/env python3
"""Build the music layer for the life archive.

Sources:
  * VK HTML export audio pages -> the list of tracks in the VK music library.
  * VK messages that contain numbered song lists -> dated playlists.
  * scripts/music_curated.json -> album releases and explicit mentions.
  * Navidrome (Subsonic API) -> song ids and covers for playback.

  python3 scripts/music_export.py \
      --vk-dir data/vk \
      --messages data/vk.json \
      --curated scripts/music_curated.json \
      --out data/music.json \
      --user USER --pass '...'

Set --no-resolve to skip network calls (tracks stay unresolved and are
matched on demand by the web app).
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import urllib.parse
import urllib.request
from hashlib import md5
from datetime import date, datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor, as_completed

AUDIO_TITLE = re.compile(r'<div class="fl_l audio__title">(.*?)</div>', re.S)
SONG_LINE = re.compile(r'^\s*\d{1,3}[.)]\s+(.+?)\s*[-–—]\s*(.+?)\.(mp3|m4a|flac|ogg|wav)\s*$', re.I | re.M)


def norm(s: str) -> str:
    s = (s or "").lower().replace("ё", "е")
    s = re.sub(r"[^a-zа-я0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def split_track(line: str) -> tuple[str, str] | None:
    line = re.sub(r"\s+", " ", html.unescape(line or "")).strip()
    if not line or line == "?":
        return None
    parts = re.split(r"\s+[—–-]\s+", line, maxsplit=1)
    if len(parts) != 2:
        return None
    artist, title = parts[0].strip(), parts[1].strip()
    # VK titles often carry the original track number in the artist field:
    # "03. Руки Вверх!", "392. Танцы Минус", "02.- Смысловые...".
    artist = re.sub(r"^\s*\d{1,3}\s*[.)]\s*[-–—]?\s*", "", artist).strip()
    if not artist or not title:
        return None
    return artist, title


def vk_library(vk_dir: str) -> list[dict]:
    base = os.path.join(vk_dir, "audio", "audio-albums", "-1")
    tracks = []
    seen = set()
    for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        if not name.startswith("audios") or not name.endswith(".html"):
            continue
        raw = open(os.path.join(base, name), "rb").read().decode("cp1251", errors="replace")
        for m in AUDIO_TITLE.finditer(raw):
            title = re.sub(r"<[^>]+>", "", m.group(1))
            pair = split_track(title)
            if not pair:
                continue
            artist, track = pair
            key = (norm(artist), norm(track))
            if not key[1] or key in seen:
                continue
            seen.add(key)
            tracks.append({"artist": artist, "title": track})
    tracks.sort(key=lambda x: (norm(x["artist"]), norm(x["title"])))
    return tracks


def playlists(messages: list[dict]) -> list[dict]:
    out = []
    for m in messages:
        text = m.get("text") or ""
        found = SONG_LINE.findall(text)
        if len(found) < 4:
            continue
        tracks = []
        seen = set()
        for artist, title, _ext in found:
            artist = re.sub(r"\s+", " ", html.unescape(artist)).strip()
            title = re.sub(r"\s+", " ", html.unescape(title)).strip()
            key = (norm(artist), norm(title))
            if not key[0] or not key[1] or key in seen:
                continue
            seen.add(key)
            tracks.append({"artist": artist, "title": title})
        if len(tracks) < 4:
            continue
        date = m.get("date") or ""
        author = m.get("thread") or m.get("person") or ""
        digest = hashlib.sha1((date + text).encode("utf-8")).hexdigest()[:8]
        out.append({
            "id": f"music_playlist_{date}_{digest}",
            "date": date,
            "kind": "playlist",
            "artist": "",
            "title": f"Плейлист из {len(tracks)} песен",
            "text": f"Список песен из сообщения VK{f', {author}' if author else ''}.",
            "source": "VK",
            "tracks": tracks,
        })
    return out


def subsonic_base(url: str) -> str:
    return url.rstrip("/") + "/rest/"


def subsonic(url: str, user: str, password: str, method: str, **params) -> dict:
    salt = os.urandom(8).hex()
    token = md5((password + salt).encode("utf-8")).hexdigest()
    q = {
        "u": user, "t": token, "s": salt, "v": "1.16.1",
        "c": "life-music-export", "f": "json",
    }
    q.update(params)
    full = subsonic_base(url) + method + "?" + urllib.parse.urlencode(q)
    req = urllib.request.Request(full, headers={"User-Agent": "life/0.1"})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = json.load(r)
    resp = body.get("subsonic-response", {})
    if resp.get("status") != "ok":
        raise RuntimeError(f"navidrome {method}: {resp.get('error')}")
    return resp


def pick_song(songs: list[dict], artist: str, title: str, album: str = "") -> dict | None:
    nt, na, nal = norm(title), norm(artist), norm(album)
    best = None
    best_score = -99
    for s in songs:
        st, sa = norm(s.get("title", "")), norm(s.get("artist", ""))
        if not st:
            continue
        if st == nt:
            score = 8
        elif nt and (nt in st or st in nt):
            score = 3
        else:
            continue
        if na:
            if na in sa or sa in na:
                score += 5
            else:
                score -= 3
        if nal and norm(s.get("album", "")) == nal:
            score += 4
        if score > best_score:
            best_score = score
            best = s
    return best if best_score >= 8 else None


def resolve_track(url: str, user: str, password: str, artist: str, title: str, cache: dict, album: str = "") -> dict | None:
    key = (norm(artist), norm(title), norm(album))
    if key in cache:
        return cache[key]
    words = [w for w in re.split(r"[^\wА-Яа-яЁё-]+", title) if len(w) >= 4]
    queries = [title]
    if words:
        queries.append(max(words, key=len))
        if len(words) > 1:
            queries.append(" ".join(words[:2]))
    seen = set()
    found = None
    for q in queries:
        q = q.strip()
        if not q or q.lower() in seen:
            continue
        seen.add(q.lower())
        try:
            resp = subsonic(url, user, password, "search3.view",
                            query=q, songCount="40",
                            albumCount="8", artistCount="4")
        except Exception as e:  # noqa: BLE001
            print(f"  ! search failed {artist} — {title}: {e}")
            continue
        songs = (resp.get("searchResult3") or {}).get("song", [])
        found = pick_song(songs, artist, title, album)
        if found:
            break
    cache[key] = found
    return found


def fetch_playlist_library(url: str, user: str, password: str, names: list[str]) -> list[dict]:
    """Use the user's Navidrome playlists as the playable library."""
    resp = subsonic(url, user, password, "getPlaylists.view")
    all_pls = (resp.get("playlists") or {}).get("playlist", [])
    wanted = {n.lower() for n in names if n}
    picked = [p for p in all_pls if (p.get("name") or "").lower() in wanted]
    out = []
    seen_ids = set()
    seen_pairs = set()
    for pl in picked:
        detail = subsonic(url, user, password, "getPlaylist.view", id=pl.get("id", ""))
        entries = (detail.get("playlist") or {}).get("entry", [])
        for x in entries:
            tid = x.get("id") or ""
            key = (norm(x.get("artist", "")), norm(x.get("title", "")))
            if not tid or tid in seen_ids or key in seen_pairs:
                continue
            seen_ids.add(tid)
            seen_pairs.add(key)
            out.append({
                "artist": x.get("artist") or "",
                "title": x.get("title") or "",
                "id": tid,
                "album": x.get("album") or "",
                "duration": x.get("duration") or 0,
                "cover": x.get("coverArt") or "",
            })
        print(f"  playlist {pl.get('name')}: {len(entries)} entries")
    out.sort(key=lambda x: (norm(x["artist"]), norm(x["title"])))
    return out


def local_pick(index: dict, artist: str, title: str, album: str = "") -> dict | None:
    nt = norm(title)
    na = norm(artist)
    nal = norm(album)
    candidates = index.get(nt) or []
    if not candidates:
        return None
    good = []
    for c in candidates:
        sa = norm(c.get("artist", ""))
        if na and (na in sa or sa in na):
            good.append(c)
    if not good:
        return None
    if nal:
        for c in good:
            if norm(c.get("album", "")) == nal:
                return c
    return good[0]


def spread_events(tracks: list[dict], lib_index: dict, start_s: str, end_s: str) -> list[dict]:
    """Spread the undated VK audio list evenly across a date range.

    These dates are artificial and must stay marked as approximate in the UI.
    Tracks found in the Navidrome library get a song id and become playable.
    """
    if not tracks:
        return []
    start = date.fromisoformat(start_s)
    end = date.fromisoformat(end_s)
    if end < start:
        return []
    ordered = sorted(tracks, key=lambda x: (norm(x.get("artist", "")), norm(x.get("title", ""))))
    total_days = (end - start).days + 1
    n = len(ordered)
    by_day: dict[date, list[dict]] = {}
    for i, tr in enumerate(ordered):
        offset = round(i * (total_days - 1) / max(1, n - 1)) if n > 1 else 0
        d = start + timedelta(days=offset)
        by_day.setdefault(d, []).append(tr)
    events = []
    for d, trs in sorted(by_day.items()):
        out_tracks = []
        for tr in trs:
            artist, title = tr.get("artist", ""), tr.get("title", "")
            found = local_pick(lib_index, artist, title, "")
            item = {"artist": artist, "title": title}
            if found:
                item["id"] = found.get("id") or ""
                item["album"] = found.get("album") or ""
                item["duration"] = found.get("duration") or 0
                item["cover"] = found.get("cover") or ""
            out_tracks.append(item)
        first = out_tracks[0] if len(out_tracks) == 1 else {}
        ev = {
            "id": f"music_spread_{d.isoformat()}",
            "date": d.isoformat(),
            "kind": "spread",
            "artist": first.get("artist", ""),
            "title": first.get("title") or "Из музыки VK",
            "text": "Условная дата: треки из VK распределены по 2010–2020.",
            "source": "VK",
            "approx": True,
            "tracks": out_tracks,
        }
        cover = next((t.get("cover") for t in out_tracks if t.get("cover")), "")
        if cover:
            ev["cover"] = cover
        events.append(ev)
    return events


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vk-dir", default="data/vk")
    ap.add_argument("--messages", default="data/vk.json")
    ap.add_argument("--curated", default="scripts/music_curated.json")
    ap.add_argument("--out", required=True)
    ap.add_argument("--navidrome-url", default=os.environ.get("NAVIDROME_URL", "http://127.0.0.1:4533"))
    ap.add_argument("--user", default=os.environ.get("NAVIDROME_USER", ""))
    ap.add_argument("--pass", dest="password", default=os.environ.get("NAVIDROME_PASS", ""))
    ap.add_argument("--playlists", default=os.environ.get("NAVIDROME_PLAYLISTS", "favorites"))
    ap.add_argument("--spread-from", default="2010-01-01")
    ap.add_argument("--spread-to", default="2020-12-31")
    ap.add_argument("--no-spread", action="store_true")
    ap.add_argument("--no-resolve", action="store_true")
    args = ap.parse_args()

    vk_titles = vk_library(args.vk_dir)
    library = vk_titles
    if os.path.exists(args.messages):
        msgs = json.load(open(args.messages, encoding="utf-8")).get("messages", [])
    else:
        msgs = []
    events = []
    if os.path.exists(args.curated):
        events.extend(json.load(open(args.curated, encoding="utf-8")).get("events", []))
    events.extend(playlists(msgs))
    events.sort(key=lambda e: (e.get("date") or "", e.get("id") or ""))

    resolve = not args.no_resolve and bool(args.user)
    cache: dict = {}
    if resolve:
        print(f"resolving tracks via {args.navidrome_url} ...")
        try:
            names = [n.strip() for n in args.playlists.split(",") if n.strip()]
            pl_lib = fetch_playlist_library(args.navidrome_url, args.user, args.password, names)
            if pl_lib:
                library = pl_lib
                print(f"  navidrome library: {len(library)} playable tracks")
        except Exception as e:  # noqa: BLE001
            print(f"  ! playlist library failed: {e}")
    lib_index: dict = {}
    for item in library:
        lib_index.setdefault(norm(item.get("title", "")), []).append(item)
    spread = []
    if not args.no_spread:
        spread = spread_events(vk_titles, lib_index, args.spread_from, args.spread_to)
        events.extend(spread)
        events.sort(key=lambda e: (e.get("date") or "", e.get("id") or ""))
    if resolve and spread:
        pending = []
        seen_pending = set()
        for ev in spread:
            for t in ev.get("tracks", []):
                if t.get("id"):
                    continue
                key = (norm(t.get("artist", "")), norm(t.get("title", "")))
                if key in seen_pending:
                    continue
                seen_pending.add(key)
                pending.append(t)
        if pending:
            print(f"  resolving {len(pending)} spread tracks ...")
            done = 0
            with ThreadPoolExecutor(max_workers=6) as ex:
                futures = {
                    ex.submit(resolve_track, args.navidrome_url, args.user, args.password,
                              t.get("artist", ""), t.get("title", ""), cache): t
                    for t in pending
                }
                for fut in as_completed(futures):
                    t = futures[fut]
                    found = fut.result()
                    done += 1
                    if found:
                        t["id"] = found.get("id") or ""
                        t["album"] = found.get("album") or t.get("album", "")
                        t["duration"] = found.get("duration") or 0
                        t["cover"] = found.get("coverArt") or ""
                    if done % 100 == 0:
                        print(f"    {done}/{len(pending)}")
            for ev in spread:
                if not ev.get("cover"):
                    ev["cover"] = next((t.get("cover") for t in ev.get("tracks", []) if t.get("cover")), "")

    for ev in events:
        tracks = ev.get("tracks") or []
        # Spread events were already matched against the playlist library;
        # resolving a thousand artificial days over the network is pointless.
        ev_resolve = resolve and ev.get("kind") != "spread"
        for t in tracks:
            if ev_resolve:
                found = local_pick(lib_index, t.get("artist", ""), t.get("title", ""),
                                   t.get("album") or ev.get("album") or "")
                if not found:
                    hit = resolve_track(args.navidrome_url, args.user, args.password,
                                        t.get("artist", ""), t.get("title", ""), cache,
                                        t.get("album") or ev.get("album") or "")
                    if hit:
                        found = {
                            "id": hit.get("id") or "",
                            "album": hit.get("album") or "",
                            "duration": hit.get("duration") or 0,
                            "coverArt": hit.get("coverArt") or "",
                        }
                if found:
                    t["id"] = found.get("id") or ""
                    t["album"] = found.get("album") or t.get("album", "")
                    t["duration"] = found.get("duration") or 0
                    t["cover"] = found.get("coverArt") or found.get("cover") or ""
        if not ev.get("cover"):
            for t in tracks:
                if t.get("cover"):
                    ev["cover"] = t["cover"]
                    break
        resolved = sum(1 for t in tracks if t.get("id"))
        if tracks and ev.get("kind") != "spread":
            print(f"  {ev.get('date')} {ev.get('title')}: {resolved}/{len(tracks)} playable")

    out = {
        "meta": {
            "source": "VK audio + VK messages + site posts + curated releases",
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "events": len(events),
            "library": len(library),
            "vk_titles": len(vk_titles),
            "spread_events": len(spread),
            "spread_from": args.spread_from,
            "spread_to": args.spread_to,
            "navidrome": args.navidrome_url if resolve else "",
        },
        "events": events,
        "library": library,
        "vk_titles": vk_titles,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: events={len(events)} library={len(library)}")


if __name__ == "__main__":
    main()
