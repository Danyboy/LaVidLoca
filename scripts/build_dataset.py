#!/usr/bin/env python3
"""Merge a base export with notes, config and approximate balance.

Produces the final JSON consumed by the Go server. Notes are attached by local
date; balance is a running net from the bank exports (labelled approximate).
"""

from __future__ import annotations

import argparse
import json
import os
import re
from collections import defaultdict
from datetime import date
import math


def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def haversine(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def nearest_place(lat, lon, places):
    best = None
    for p in places:
        d = haversine(lat, lon, p["lat"], p["lon"])
        if d <= float(p.get("radius_m") or 500) and (best is None or d < best[0]):
            best = (d, p)
    return best[1] if best else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--notes", default="data/notes.json")
    ap.add_argument("--vk", default="data/vk.json")
    ap.add_argument("--posts", default="data/vk_posts.json")
    ap.add_argument("--telegram", default="data/telegram.json")
    ap.add_argument("--youtube", default="data/youtube.json")
    ap.add_argument("--site", default="data/site_posts.json")
    ap.add_argument("--people", default="data/people.json")
    ap.add_argument("--books", default="data/books.json")
    ap.add_argument("--health", default="data/health.json")
    ap.add_argument("--money", default="data/money.json")
    ap.add_argument("--music", default="data/music.json")
    ap.add_argument("--media", default="data/media.json")
    ap.add_argument("--events", default="data/events.json")
    ap.add_argument("--lyrics", default="data/lyrics.json")
    ap.add_argument("--owner-name", default=os.environ.get("LIFE_OWNER_NAME", ""))
    ap.add_argument("--config", default="scripts/demo_config.json")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    base = load(args.base)
    cfg = load(args.config)
    notes = load(args.notes) if args.notes and os.path.exists(args.notes) else {"notes": [], "meta": {}}
    vk = load(args.vk) if args.vk and os.path.exists(args.vk) else {"messages": [], "meta": {}}
    posts = load(args.posts) if args.posts and os.path.exists(args.posts) else {"posts": [], "meta": {}}
    telegram = load(args.telegram) if args.telegram and os.path.exists(args.telegram) else {"messages": [], "meta": {}}
    youtube = load(args.youtube) if args.youtube and os.path.exists(args.youtube) else {"videos": [], "meta": {}}
    site = load(args.site) if args.site and os.path.exists(args.site) else {"posts": [], "meta": {}}
    people = load(args.people) if args.people and os.path.exists(args.people) else {"people": [], "meta": {}}
    books = load(args.books) if args.books and os.path.exists(args.books) else {"books": [], "meta": {}}
    health = load(args.health) if args.health and os.path.exists(args.health) else {"days": [], "workouts": [], "meta": {}}
    money = load(args.money) if args.money and os.path.exists(args.money) else {"meta": None, "by_day": {}}
    music = load(args.music) if args.music and os.path.exists(args.music) else {"events": [], "library": []}
    media = load(args.media) if args.media and os.path.exists(args.media) else {"items": [], "meta": {}}
    events = load(args.events) if args.events and os.path.exists(args.events) else {"items": [], "meta": {}}
    lyrics = load(args.lyrics) if args.lyrics and os.path.exists(args.lyrics) else {"items": [], "meta": {}}

    # config is authoritative for places/periods/devices
    base["places"] = cfg.get("places", base.get("places", []))
    base["periods"] = cfg.get("periods", base.get("periods", []))
    base["devices"] = cfg.get("devices", base.get("devices", []))

    days = {d["date"]: d for d in base.get("days", [])}
    birth = cfg.get("birth_date")
    if birth and birth not in days:
        bp = next((p for p in (base.get("places") or []) if p.get("id") == cfg.get("birth_place")), None)
        days[birth] = {
            "date": birth, "photo_count": 0, "video_count": 0, "photos": [],
            "city": bp.get("city") if bp else None,
            "country": bp.get("country") if bp else None,
            "country_key": "RU" if bp else None,
            "place": bp.get("name") if bp else None,
            "place_kind": bp.get("kind") if bp else None,
            "place_id": bp.get("id") if bp else None,
            "place_method": "birth_place" if bp else None,
            "place_confidence": 0.5 if bp else None,
            "lat": bp.get("lat") if bp else None, "lon": bp.get("lon") if bp else None,
            "device": None, "spend": 0.0, "income": 0.0, "tx_count": 0,
            "transactions": [], "messages": 0, "notes": 0, "videos": 0,
            "books": 0, "distance_km": 0.0, "workout_count": 0, "prov": ["birth"],
        }
    notes_by_day = defaultdict(list)
    for n in notes.get("notes", []):
        notes_by_day[n["date"]].append(n)

    # note-only days
    for ds, ns in sorted(notes_by_day.items()):
        if ds not in days:
            days[ds] = {
                "date": ds,
                "photo_count": 0,
                "video_count": 0,
                "photos": [],
                "city": None,
                "country": None,
                "country_key": None,
                "place": None,
                "place_kind": None,
                "place_id": None,
                "place_method": None,
                "place_confidence": None,
                "lat": None,
                "lon": None,
                "device": None,
                "spend": 0.0,
                "income": 0.0,
                "tx_count": 0,
                "transactions": [],
                "messages": 0,
                "notes": 0,
                "prov": ["notes"],
            }

    for ds, ns in notes_by_day.items():
        d = days[ds]
        ns = sorted(ns, key=lambda n: n["created"])
        d["notes"] = len(ns)
        d["note_items"] = [
            {
                "id": n["id"],
                "time": n["time"],
                "created": n["created"],
                "title": (n["title"] or "").replace("\x00", ""),
                "text": (n["text"] or "").replace("\x00", ""),
                "tags": n.get("tags") or [],
                "source": n.get("source") or "",
                "folder": n.get("folder") or "",
                "updated": n.get("updated") or "",
            }
            for n in ns
        ]
        if not d.get("lat"):
            # Evernote sometimes stamps a note with a stale or foreign GPS
            # location (for example Novosibirsk while the note was written in
            # Saint Petersburg). Trust note coordinates only when they resolve
            # to one of the configured places; otherwise leave the day without
            # a point instead of drawing a random city on the map. Prefer the
            # first note whose location actually resolves, because a day can
            # contain both a bad and a good location stamp.
            for n in ns:
                lat, lon = n.get("lat"), n.get("lon")
                if lat is None or lon is None:
                    continue
                p = nearest_place(lat, lon, base.get("places") or [])
                if not p:
                    continue
                d["lat"] = lat
                d["lon"] = lon
                d["place"] = p.get("name")
                d["place_kind"] = p.get("kind")
                d["place_id"] = p.get("id")
                d["place_method"] = "note_gps"
                d["place_confidence"] = 0.7
                d["city"] = p.get("city")
                d["country"] = p.get("country")
                if "gps" not in (d.get("prov") or []):
                    d.setdefault("prov", []).append("gps")
                break
        if "notes" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("notes")

    # VK text dumps: full count per day, a short list for the day panel.
    msgs_by_day = defaultdict(list)
    for m in vk.get("messages", []):
        msgs_by_day[m["date"]].append(m)
    for ds, ms in msgs_by_day.items():
        if ds not in days:
            days[ds] = {
                "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "prov": ["vk"],
            }
        d = days[ds]
        ms = sorted(ms, key=lambda m: (m.get("sent_at") or "", m.get("seq", 0)))
        d["messages"] = len(ms)
        d["message_items"] = [
            {
                "id": m["id"], "seq": m.get("seq", 0), "platform": "vk",
                "date": m.get("date") or ds,
                "time": m.get("time") or "",
                "sent_at": m.get("sent_at") or "",
                "thread": m.get("thread") or "",
                "person": m.get("person") or "",
                "direction": m.get("direction") or "in",
                "text": (m.get("text") or "")[:4000],
                "source": m.get("source") or "vk",
            }
            for m in ms
        ]
        if "vk" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("vk")

    # Telegram messages
    tg_by_day = defaultdict(list)
    for m in telegram.get("messages", []):
        if m.get("date"):
            tg_by_day[m["date"]].append(m)
    for ds, ms in tg_by_day.items():
        if ds not in days:
            days[ds] = {
                "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "telegram": 0, "prov": ["telegram"],
            }
        d = days[ds]
        ms = sorted(ms, key=lambda m: (m.get("sent_at") or "", m.get("seq", 0)))
        d["telegram"] = len(ms)
        items = d.setdefault("message_items", [])
        items.extend({
            "id": m["id"], "seq": m.get("seq", 0), "platform": "telegram",
            "date": m.get("date") or ds,
            "time": m.get("time") or "",
            "sent_at": m.get("sent_at") or "",
            "thread": m.get("thread") or "",
            "person": m.get("person") or "",
            "direction": m.get("direction") or "in",
            "text": (m.get("text") or "")[:4000],
            "source": m.get("source") or "telegram",
        } for m in ms)
        items.sort(key=lambda m: (m.get("sent_at") or "", m.get("seq", 0)))
        if "telegram" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("telegram")

    # YouTube videos
    yt_by_day = defaultdict(list)
    for v in youtube.get("videos", []):
        if v.get("date"):
            yt_by_day[v["date"]].append(v)
    for ds, vs in yt_by_day.items():
        if ds not in days:
            days[ds] = {
                "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "videos": 0, "prov": ["youtube"],
            }
        d = days[ds]
        vs = sorted(vs, key=lambda v: (v.get("time") or "", v.get("id") or ""))
        d["videos"] = len(vs)
        d["video_items"] = [{
            "id": v["id"], "platform": "youtube", "date": v.get("date"),
            "time": v.get("time") or "", "title": v.get("title") or "",
            "text": (v.get("text") or "")[:4000], "url": v.get("url") or "",
            "thumbnail": v.get("thumbnail") or "", "source": v.get("source") or "youtube",
        } for v in vs]
        if "youtube" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("youtube")

    # VK + site posts/comments. The owner's wall is an editorial source:
    # foreign wall posts and comments are not blog entries, and very short
    # owner posts are hidden. Site posts are always the owner's own writing.
    def is_owner_post(p):
        if p.get("platform") == "efnez":
            return True
        owner = (args.owner_name or "").strip().lower()
        return bool(owner) and (p.get("author") or "").strip().lower() == owner

    def blog_visible(p):
        if p.get("platform") == "vk":
            if p.get("kind") not in (None, "", "post"):
                return False
            if not is_owner_post(p):
                return False
        if p.get("platform") == "vk" and is_owner_post(p) and len(re.findall(r"\w+", p.get("text") or "", re.UNICODE)) < 5:
            return False
        return True

    all_posts = [p for p in (posts.get("posts", []) + site.get("posts", [])) if blog_visible(p)]
    posts_by_day = defaultdict(list)
    for p in all_posts:
        if p.get("date"):
            posts_by_day[p["date"]].append(p)
    for ds, ps in posts_by_day.items():
        if ds not in days:
            days[ds] = {
                "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "posts": 0, "videos": 0, "prov": ["vk_posts"],
            }
        d = days[ds]
        ps = sorted(ps, key=lambda p: (p.get("time") or "", p.get("id") or ""))
        d["posts"] = len(ps)
        d["post_items"] = [
            {
                "id": p["id"], "kind": p.get("kind") or "post",
                "platform": p.get("platform") or "VK",
                "chat": p.get("chat") or "",
                "date": p.get("date"), "time": p.get("time") or "",
                "author": p.get("author") or "",
                "title": p.get("title") or "",
                "text": (p.get("text") or "")[:10000],
                "url": p.get("url") or "", "source": p.get("source") or "",
            }
            for p in ps
        ]
        if "vk_posts" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("vk_posts")

    # money is authoritative: the new all-time dump replaces any spend baked
    # into the Immich base export, and adds transaction-only days.
    money_by_day = money.get("by_day") or {}
    for d in days.values():
        md = money_by_day.get(d["date"])
        if md:
            d["spend"] = float(md.get("spend") or 0)
            d["income"] = float(md.get("income") or 0)
            d["tx_count"] = int(md.get("tx_count") or 0)
            d["transactions"] = md.get("transactions") or []
            if "bank" not in (d.get("prov") or []):
                d.setdefault("prov", []).append("bank")
        else:
            d["spend"] = 0.0
            d["income"] = 0.0
            d["tx_count"] = 0
            d["transactions"] = []
    for ds, md in sorted(money_by_day.items()):
        if ds in days:
            continue
        days[ds] = {
            "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
            "city": None, "country": None, "country_key": None,
            "place": None, "place_kind": None, "place_id": None,
            "place_method": None, "place_confidence": None,
            "lat": None, "lon": None, "device": None,
            "spend": float(md.get("spend") or 0),
            "income": float(md.get("income") or 0),
            "tx_count": int(md.get("tx_count") or 0),
            "transactions": md.get("transactions") or [],
            "messages": 0, "notes": 0, "prov": ["bank"],
        }

    # Childhood fallback for days without any place/city: home until 1995,
    # then Saint Petersburg until 2013. Manual/bulk edits win.
    home = next((p for p in (base.get("places") or []) if p.get("id") == "home_engelsa"), None)
    spb = next((p for p in (base.get("places") or []) if p.get("id") == "spb_city"), None)
    real_place_methods = {"gps", "exif", "album", "manual", "note_gps", "place"}
    for d in days.values():
        if "birth" in (d.get("prov") or []):
            continue
        if d["date"] >= "2013-01-01":
            continue
        method = d.get("place_method")
        if method in real_place_methods and (d.get("place") or d.get("lat") is not None):
            continue
        target = home if (d["date"] < "1995-01-01" and home) else spb
        if not target:
            continue
        d["place"] = target.get("name")
        d["place_kind"] = target.get("kind")
        d["place_id"] = target.get("id")
        d["place_method"] = "childhood_rule"
        d["place_confidence"] = 0.35
        d["city"] = target.get("city")
        d["country"] = target.get("country")
        d["country_key"] = "RU"
        d["lat"] = target.get("lat")
        d["lon"] = target.get("lon")
        if "childhood" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("childhood")

    # Per-thread counts for the day panel even though the API loads only one
    # preview message per thread/day.
    for d in days.values():
        counts = defaultdict(int)
        for m in d.get("message_items", []):
            key = (m.get("platform") or "vk") + "|" + (m.get("thread") or m.get("person") or "—")
            counts[key] += 1
        if counts:
            d["thread_counts"] = dict(counts)

    # Books: attach reading dates to days and keep the library record.
    books_by_day = defaultdict(list)
    for b in books.get("books", []):
        for ds in sorted(set(b.get("dates") or [])):
            if len(ds) == 10:
                books_by_day[ds].append(b)
    for ds, bs in books_by_day.items():
        if ds not in days:
            days[ds] = {
                "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "videos": 0, "books": 0, "prov": ["books"],
            }
        d = days[ds]
        d["books"] = len(bs)
        d["book_items"] = [{"id": b["id"], "title": b.get("title") or "",
                            "author": b.get("author") or ""} for b in bs]
        if "books" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("books")
    base["books"] = books.get("books", [])

    # Apple Health: daily distance, workout counts and sessions.
    for hd in health.get("days", []):
        ds = hd.get("date")
        if not ds:
            continue
        if ds not in days:
            days[ds] = {
                "date": ds, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "videos": 0, "books": 0,
                "distance_km": 0.0, "workout_count": 0, "prov": ["apple_health"],
            }
        d = days[ds]
        for k in ("distance_km", "record_km", "workout_km", "walk_km", "hike_km",
                  "run_km", "bike_km", "swim_km", "other_km"):
            if k in hd:
                d[k] = hd[k]
        d["workout_minutes"] = int(hd.get("workout_minutes") or 0)
        d["workout_count"] = int(hd.get("workout_count") or 0)
        d["workout_items"] = [w for w in health.get("workouts", [])
                              if w.get("date") == ds]
        if "apple_health" not in (d.get("prov") or []):
            d.setdefault("prov", []).append("apple_health")
    base["workouts"] = health.get("workouts", [])

    # Music: release events and playlists. Events are keyed by date; the
    # library is a catalog of tracks from the VK music export.
    music_events = music.get("events", [])
    for ev in music_events:
        ds = ev.get("date")
        if not ds:
            continue
        # The archive starts at the birth date. Releases that happened before
        # it stay attached to the birthday page, with their true date kept.
        day = ds
        if birth and ds < birth:
            day = birth
            ev["day"] = day
            ev["pre_birth"] = True
        else:
            ev["day"] = ds
        if day not in days:
            days[day] = {
                "date": day, "photo_count": 0, "video_count": 0, "photos": [],
                "city": None, "country": None, "country_key": None,
                "place": None, "place_kind": None, "place_id": None,
                "place_method": None, "place_confidence": None,
                "lat": None, "lon": None, "device": None,
                "spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": [],
                "messages": 0, "notes": 0, "videos": 0, "books": 0,
                "prov": ["music"],
            }
        if "music" not in (days[day].get("prov") or []):
            days[day].setdefault("prov", []).append("music")
    base["music"] = music_events

    def music_key(t):
        artist = re.sub(r"[^\wА-Яа-яЁё]+", " ", (t.get("artist") or "").lower()).strip()
        title = re.sub(r"[^\wА-Яа-яЁё]+", " ", (t.get("title") or "").lower()).strip()
        return artist, title

    raw_library = music.get("library", [])
    vk_titles = music.get("vk_titles", [])
    seen_music = set()
    merged_library = []
    for t in list(raw_library) + list(vk_titles):
        key = music_key(t)
        if not key[1] or key in seen_music:
            continue
        seen_music.add(key)
        merged_library.append(t)
    merged_library.sort(key=music_key)
    base["music_library"] = merged_library
    base["music_meta"] = music.get("meta") or {}

    # Films and series: Plex watch history plus notes and VK mentions.
    # Their dates are attached to days by the Go loader.
    base["media"] = media.get("items", [])

    # Important events: a small hand-picked collection. Dates are attached to
    # days by the Go loader.
    base["events"] = events.get("items", [])
    base["lyrics"] = lyrics.get("items", [])

    # approximate running balance from the bank exports
    ordered = sorted(days.values(), key=lambda d: d["date"])
    start_balance = cfg.get("balance_start")
    kind = "account" if start_balance is not None else "flow"
    running = float(start_balance) if start_balance is not None else 0.0
    started = False
    last_tx = None
    for d in ordered:
        if d.get("tx_count"):
            running += float(d.get("income") or 0) - float(d.get("spend") or 0)
            started = True
            last_tx = d["date"]
        if started:
            d["balance"] = round(running, 2)
            d["balance_kind"] = kind
            d["balance_asof"] = last_tx
        else:
            d["balance"] = 0.0
            d["balance_kind"] = "account"
            d["balance_asof"] = None

    out_days = ordered
    base["days"] = out_days
    base["people"] = people.get("people", [])
    dates = [d["date"] for d in out_days]
    meta = base.setdefault("meta", {})
    meta["min_date"] = min(dates) if dates else meta.get("min_date")
    meta["max_date"] = max(dates) if dates else meta.get("max_date")
    meta["days"] = len(out_days)
    meta["photo_total"] = sum(d.get("photo_count") or 0 for d in out_days)
    meta["notes_total"] = sum(d.get("notes") or 0 for d in out_days)
    meta["bank"] = money.get("meta") or meta.get("bank")
    meta["notes_source"] = notes.get("meta", {}).get("source")
    meta["telegram_total"] = sum(d.get("telegram") or 0 for d in out_days)
    meta["telegram_source"] = telegram.get("meta", {}).get("source")
    meta["videos_total"] = sum(d.get("videos") or 0 for d in out_days)
    meta["youtube_source"] = youtube.get("meta", {}).get("source")
    meta["site_total"] = len(site.get("posts", []))
    meta["site_source"] = site.get("meta", {}).get("source")
    meta["messages_total"] = sum(d.get("messages") or 0 for d in out_days) + sum(d.get("telegram") or 0 for d in out_days)
    meta["vk_source"] = vk.get("meta", {}).get("source")
    meta["posts_total"] = len(all_posts)
    meta["posts_source"] = posts.get("meta", {}).get("source")
    meta["people_total"] = len(base["people"])
    meta["people_source"] = people.get("meta", {}).get("source")
    meta["books_total"] = len(base.get("books") or [])
    meta["books_source"] = books.get("meta", {}).get("source")
    meta["distance_km"] = round(sum(d.get("distance_km") or 0 for d in out_days), 2)
    meta["workout_km"] = round(sum(d.get("workout_km") or 0 for d in out_days), 2)
    meta["workouts_total"] = len(base.get("workouts") or [])
    meta["health_source"] = health.get("meta", {}).get("source")
    meta["music_total"] = len(music_events)
    meta["music_library_total"] = len(base.get("music_library", []))
    meta["music_source"] = (music.get("meta") or {}).get("source")
    meta["media_total"] = len(base.get("media") or [])
    meta["media_source"] = (media.get("meta") or {}).get("source")
    meta["events_total"] = len(base.get("events") or [])
    meta["events_source"] = (events.get("meta") or {}).get("source")
    meta["lyrics_total"] = len(base.get("lyrics") or [])
    meta["lyrics_source"] = (lyrics.get("meta") or {}).get("source")
    meta["generated_at"] = __import__("datetime").datetime.now().isoformat(timespec="seconds")

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(base, f, ensure_ascii=False, indent=1)
    print(
        f"wrote {args.out}: days={len(out_days)} photos={meta['photo_total']} "
        f"notes={meta['notes_total']} size={os.path.getsize(args.out)/1e6:.1f} MB",
        flush=True,
    )


if __name__ == "__main__":
    main()
