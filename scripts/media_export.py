#!/usr/bin/env python3
"""Build the film/series layer from Plex, notes and VK posts.

    python3 scripts/media_export.py \
        --plex-db "/var/lib/plexmediaserver/Library/Application Support/Plex Media Server/Plug-in Support/Databases/com.plexapp.plugins.library.db" \
        --notes data/notes_merged.json \
        --vk data/vk_posts.json \
        --plex-account YOUR_PLEX_USER \
        --owner-name "YOUR NAME" \
        --out data/media.json

The output is intentionally ignored by git: it contains personal viewing
history. The repository only keeps this importer and the synthetic examples.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sqlite3
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

FAVORITE_MOVIES = [
    "The Bourne Identity",
    "The Lord of the Rings",
    "Requiem for a Dream",
]
FAVORITE_SERIES = [
    "Friends",
    "The Big Bang Theory",
    "Eureka",
]

ALIASES = {
    "матрица": ["The Matrix"],
    "аватар": ["Avatar"],
    "властелин колец": ["The Lord of the Rings"],
    "идентификация борна": ["The Bourne Identity"],
    "реквием по мечте": ["Requiem for a Dream"],
    "друзья": ["Friends"],
    "теория большого взрыва": ["The Big Bang Theory"],
    "эврика": ["Eureka"],
    "интерстеллар": ["Interstellar", "Интерстеллар"],
    "принцесса-невеста": ["The Princess Bride"],
    "малкольм в центре внимания": ["Malcolm in the Middle"],
    "король говорит": ["The King's Speech"],
    "в погоне за счастьем": ["The Pursuit of Happyness"],
    "паттерсон": ["Paterson"],
    "остров собак": ["Isle of Dogs"],
    "джой": ["Joy"],
    "клаус": ["Klaus"],
    "балто": ["Balto"],
    "мулан": ["Mulan"],
    "атлантида": ["Atlantis"],
    "интерстеллар": ["Interstellar", "Интерстеллар"],
    "вечное сияние чистого разума": ["Eternal Sunshine of the Spotless Mind"],
    "12 разгневанных мужчин": ["12 Angry Men"],
    "всё везде и сразу": ["Everything Everywhere All at Once"],
    "на западном фронте без перемен": ["All Quiet on the Western Front"],
    "общество мёртвых поэтов": ["Dead Poets Society"],
    "трудности перевода": ["Lost in Translation"],
    "блондинка в законе": ["Legally Blonde"],
    "умница уилл хандинг": ["Good Will Hunting"],
    "миллионер из трущоб": ["Slumdog Millionaire"],
    "8 миля": ["8 Mile"],
    "волшебник страны оз": ["The Wizard of Oz"],
    "принц египта": ["The Prince of Egypt"],
    "мария из назарета": ["Mary of Nazareth"],
    "писатели свободы": ["Freedom Writers"],
}

SKIP_LINES = {
    "фильмы и сериалы",
    "фильмы",
    "сериалы",
    "посмотреть мультики",
    "диснеевские",
    "ситкомы",
    "мультики",
}

SERIES_HINTS = (
    "сериал",
    "series",
)

KNOWN_SERIES = {
    "вечность", "без ума от тебя", "эпизоды", "мистический квест",
    "черное зеркало", "чёрное зеркало", "это мы", "супермаркет",
    "курс биологии", "как я встретила вашего папу", "жизнь в деталях",
    "чудесные годы", "малкольм в центре внимания", "быть эрикой",
    "терапия", "merli профессор философии",
    "да любовь смерть и роботы",
}


def plain(v) -> str:
    return re.sub(r"\s+", " ", str(v or "")).strip()


def norm(v) -> str:
    s = plain(v).lower().replace("ё", "е")
    s = re.sub(r"[^a-zа-я0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def norm_key(v) -> str:
    return re.sub(r"[^a-zа-я0-9]+", "", norm(v))


def epoch_date(v) -> str:
    try:
        n = int(v or 0)
    except (TypeError, ValueError):
        return ""
    if n <= 0:
        return ""
    return datetime.fromtimestamp(n, timezone.utc).date().isoformat()


def year_from_text(text: str) -> int:
    m = re.search(r"(?<!\d)((?:19|20)\d{2})(?!\d)", text or "")
    if not m:
        return 0
    y = int(m.group(1))
    return y if 1900 <= y <= 2029 else 0


def clean_note_title(line: str) -> tuple[str, int, bool, bool]:
    raw = plain(line)
    if not raw:
        return "", 0, False, False
    if raw.lower().startswith(("http://", "https://")):
        return "", 0, False, False
    liked = "✅" in raw
    disliked = "❌" in raw
    is_series = any(h in raw.lower() for h in SERIES_HINTS)
    s = raw.strip(" \t-–—•*")
    for mark in ("✅", "❌", "👀"):
        s = s.replace(mark, " ")
    s = plain(s)
    s = re.sub(r"^(сериал|series|фильм|мультфильм|мультик|movie)\s*[:\-]?\s*", "", s, flags=re.I)

    # Prefer a quoted title, e.g. Фильм ... «Последний сеанс».
    m = re.search(r"[«\"]([^»\"]{2,})[»\"]", s)
    if m:
        s = m.group(1)
    else:
        # Drop trailing commentary after a spaced dash.
        parts = re.split(r"\s+[-–—]\s+", s, maxsplit=1)
        if len(parts) == 2 and len(parts[0].strip()) >= 3:
            s = parts[0]
    s = re.sub(r"\s*\([^)]*\)\s*$", "", s).strip()
    y = year_from_text(s)
    if y:
        s = re.sub(r"\s*\(?\b" + str(y) + r"\b\)?\s*$", "", s).strip()
    s = s.strip(" .,;:»«\"'")
    if not s or s.lower() in SKIP_LINES or s.lower().startswith("интересно"):
        return "", 0, liked, disliked
    if re.search(r"википеди|youtu\.?be|https?://", s, re.I):
        return "", 0, liked, disliked
    if len(norm_key(s)) < 2:
        return "", 0, liked, disliked
    return s, y, liked, disliked


def pick_note(notes: list[dict]) -> dict | None:
    for n in notes:
        title = (n.get("title") or "").lower()
        if "фильм" in title and "сериал" in title:
            return n
    for n in notes:
        if "фильмы" in (n.get("title") or "").lower():
            return n
    return None


def note_titles(note: dict) -> list[dict]:
    out = []
    seen = set()
    for line in (note.get("text") or "").splitlines():
        title, year, liked, disliked = clean_note_title(line)
        if not title:
            continue
        key = norm_key(title)
        if not key or key in seen:
            continue
        seen.add(key)
        out.append({
            "title": title,
            "year": year,
            "liked": liked,
            "disliked": disliked,
            "is_series": any(h in line.lower() for h in SERIES_HINTS)
            or norm(title) in KNOWN_SERIES,
        })
    return out


VK_STOP = {
    "супермаркет", "начало", "youtube", "my", "часы", "джой", "клаус",
    "балто", "атлантида", "мулан", "элио", "видео", "клип",
}


def looks_junk(title: str) -> bool:
    t = plain(title).lower()
    if not t:
        return True
    if t in {"youtube", "my", "сезон 1 1080", "video", "видео"}:
        return True
    if re.search(r"(^|\s)(img|vid|dsc|photo)[_-]?\d", t):
        return True
    if re.search(r"\b(19|20)\d{2}\b.*\b\d{1,2}\s+\d{2}\b", t):
        return True
    if re.search(r"\b(s\d{2}\s*e\d{2}|s\d{2}\s+s\d{2}|season\s+\d+|complete series|web[- ]?dl|webrip|hdtv|x264|hevc|aac|1080p?|720p?|2160p?)\b", t):
        return True
    if "by dalemake" in t or "alexfilm" in t or "by aktep" in t:
        return True
    if "pyrenees" in t or "обливает" in t or t.startswith("15 03 2016"):
        return True
    if "_" in t and re.search(r"\d", t):
        return True
    return False


def clean_plex_title(title: str) -> str:
    return re.sub(r"^\d+\.\s*", "", plain(title)).strip()


def favorite(title: str, kind: str) -> bool:
    n = norm(title)
    faves = FAVORITE_MOVIES if kind == "movie" else FAVORITE_SERIES
    for x in faves:
        nx = norm(x)
        if n == nx or (len(nx) >= 10 and nx in n):
            return True
    return False


def open_plex(path: str) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def load_plex(path: str, account_name: str) -> tuple[list[dict], list[dict], dict, int, dict, dict]:
    db = open_plex(path)
    db.row_factory = sqlite3.Row
    account_id = 0
    if account_name:
        row = db.execute("select id from accounts where name = ? limit 1", (account_name,)).fetchone()
        if row:
            account_id = int(row["id"])
    if not account_id:
        row = db.execute(
            "select account_id, count(*) n from metadata_item_views group by account_id order by n desc limit 1"
        ).fetchone()
        if row:
            account_id = int(row["account_id"])

    movies = []
    for r in db.execute(
        "select id,title,coalesce(original_title,'') original_title,coalesce(year,0) year,"
        "coalesce(rating,0) rating,coalesce(audience_rating,0) audience_rating,"
        "coalesce(originally_available_at,0) release_at,coalesce(summary,'') summary,guid "
        "from metadata_items where library_section_id=1 and metadata_type=1"
    ):
        movies.append(dict(r))
    shows = []
    for r in db.execute(
        "select id,title,coalesce(original_title,'') original_title,coalesce(year,0) year,"
        "coalesce(rating,0) rating,coalesce(audience_rating,0) audience_rating,"
        "coalesce(originally_available_at,0) release_at,coalesce(summary,'') summary,guid "
        "from metadata_items where library_section_id=4 and metadata_type=2"
    ):
        shows.append(dict(r))

    ratings = {}
    if account_id:
        for r in db.execute(
            "select m.id, s.rating, s.view_count, s.last_viewed_at "
            "from metadata_item_settings s join metadata_items m on m.guid=s.guid "
            "where s.account_id=? and m.metadata_type in (1,2)",
            (account_id,),
        ):
            ratings[int(r["id"])] = {
                "user_rating": float(r["rating"] or 0),
                "view_count": int(r["view_count"] or 0),
                "last_viewed_at": epoch_date(r["last_viewed_at"]),
            }

    movie_views = defaultdict(list)
    if account_id:
        for r in db.execute(
            "select m.id, v.viewed_at from metadata_item_views v "
            "join metadata_items m on m.guid=v.guid "
            "where v.account_id=? and v.metadata_type=1",
            (account_id,),
        ):
            d = epoch_date(r["viewed_at"])
            if d:
                movie_views[int(r["id"])].append(d)

    show_guids = {norm(r["guid"]): r for r in shows}
    show_titles = {norm(r["title"]): r for r in shows}
    show_views = defaultdict(list)
    if account_id:
        for r in db.execute(
            "select grandparent_title, grandparent_guid, viewed_at from metadata_item_views "
            "where account_id=? and metadata_type=4",
            (account_id,),
        ):
            show = show_guids.get(norm(r["grandparent_guid"])) or show_titles.get(norm(r["grandparent_title"]))
            if not show:
                continue
            d = epoch_date(r["viewed_at"])
            if d:
                show_views[int(show["id"])].append(d)
    db.close()
    return movies, shows, ratings, account_id, movie_views, show_views


def find_plex(note_title: str, pool: list[dict]) -> dict | None:
    n = norm(note_title)
    if not n:
        return None
    for alias in ALIASES.get(n, []):
        key = norm(alias)
        for item in pool:
            if key and (key == norm(item["title"]) or key in norm(item["title"])):
                return item
    exact = [x for x in pool if norm(x["title"]) == n]
    if exact:
        return exact[0]
    if len(n) >= 5:
        hits = [x for x in pool if n in norm(x["title"]) or norm(x["title"]) in n]
        if hits:
            return sorted(hits, key=lambda x: abs(len(norm(x["title"])) - len(n)))[0]
    return None


def add_mention(items: dict, item_id: str, kind: str, when: str, text: str, url: str = "") -> None:
    if item_id not in items:
        return
    arr = items[item_id].setdefault(kind, [])
    mention = {"date": when, "text": plain(text)[:1200], "url": url}
    if mention not in arr:
        arr.append(mention)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plex-db", default=os.environ.get("PLEX_DB", ""))
    ap.add_argument("--notes", default="data/notes_merged.json")
    ap.add_argument("--vk", default="data/vk_posts.json")
    ap.add_argument("--plex-account", default=os.environ.get("PLEX_ACCOUNT", ""))
    ap.add_argument("--owner-name", default=os.environ.get("MEDIA_OWNER_NAME", ""))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    if not args.plex_db or not os.path.exists(args.plex_db):
        raise SystemExit("plex database not found; pass --plex-db")

    movies, shows, ratings, account_id, movie_views, show_views = load_plex(
        args.plex_db, args.plex_account
    )
    items = {}
    for kind, rows, views in (("movie", movies, movie_views), ("series", shows, show_views)):
        for row in rows:
            if looks_junk(row["title"]):
                continue
            mid = int(row["id"])
            seen = sorted(set(views.get(mid, [])))
            if not seen and ratings.get(mid, {}).get("last_viewed_at"):
                seen = [ratings[mid]["last_viewed_at"]]
            rec = ratings.get(mid, {})
            items[f"{kind}_{mid}"] = {
                "id": f"{kind}_{mid}",
                "type": kind,
                "title": clean_plex_title(row["title"]),
                "original_title": plain(row["original_title"]),
                "year": int(row["year"] or 0),
                "rating": round(float(row["rating"] or 0), 1),
                "audience_rating": round(float(row["audience_rating"] or 0), 1),
                "user_rating": round(float(rec.get("user_rating") or 0), 1),
                "favorite": favorite(row["title"], kind),
                "watched": seen,
                "first_watched": seen[0] if seen else "",
                "last_watched": seen[-1] if seen else "",
                "episodes": len(seen) if kind == "series" else 0,
                "release_date": epoch_date(row["release_at"]),
                "summary": plain(row["summary"])[:2000],
                "source": "Plex",
                "approx": False,
                "date": "",
                "date_source": "",
                "notes": [],
                "vk": [],
            }

    note = None
    notes = []
    if os.path.exists(args.notes):
        data = json.load(open(args.notes, encoding="utf-8"))
        notes = data.get("notes") or data.get("items") or []
        note = pick_note(notes)
    all_pool = [x for x in items.values() if x["source"] == "Plex"]
    movie_pool = [x for x in all_pool if x["type"] == "movie"]
    series_pool = [x for x in all_pool if x["type"] == "series"]

    if note:
        note_date = (note.get("created") or "")[:10]
        for nt in note_titles(note):
            pool = series_pool if nt["is_series"] else movie_pool
            hit = find_plex(nt["title"], pool)
            if hit:
                item = items[hit["id"]]
                add_mention(items, item["id"], "notes", note_date, nt["title"], "")
                item["note_liked"] = bool(nt["liked"])
                item["note_disliked"] = bool(nt["disliked"])
                continue
            nid = "note_" + hashlib.sha1(norm_key(nt["title"]).encode()).hexdigest()[:12]
            if nid in items:
                continue
            items[nid] = {
                "id": nid,
                "type": "series" if nt["is_series"] else "movie",
                "title": nt["title"],
                "original_title": "",
                "year": nt["year"],
                "rating": 0,
                "audience_rating": 0,
                "user_rating": 0,
                "favorite": favorite(nt["title"], "series" if nt["is_series"] else "movie"),
                "watched": [],
                "first_watched": "",
                "last_watched": "",
                "episodes": 0,
                "release_date": "",
                "summary": "",
                "source": "Notes",
                "approx": True,
                "date": "",
                "date_source": "",
                "notes": [{"date": note_date, "text": nt["title"], "url": ""}],
                "vk": [],
                "note_liked": bool(nt["liked"]),
                "note_disliked": bool(nt["disliked"]),
            }

    # Attach notes that mention an item by name.
    note_titles_cache = [
        (item["id"], item["title"], norm(item["title"]))
        for item in items.values()
        if len(norm_key(item["title"])) >= 5
    ]
    for n in notes:
        nd = (n.get("created") or "")[:10]
        text = plain(n.get("text") or "")
        if not text:
            continue
        ntext = " " + norm(text) + " "
        for iid, title, ntitle in note_titles_cache:
            if ntitle and " " + ntitle + " " in ntext:
                add_mention(items, iid, "notes", nd, title, "")

    # Attach the owner's VK posts/comments that mention a title.
    if args.vk and os.path.exists(args.vk):
        vk = json.load(open(args.vk, encoding="utf-8"))
        posts = vk.get("posts") or []
        owner = norm(args.owner_name) if args.owner_name else ""
        for p in posts:
            if owner and norm(p.get("author")) != owner:
                continue
            text = plain(p.get("text") or "")
            if not text:
                continue
            ntext = " " + norm(text) + " "
            for iid, title, ntitle in note_titles_cache:
                if len(ntitle) < 7 or ntitle in VK_STOP:
                    continue
                if ntitle and " " + ntitle + " " in ntext:
                    add_mention(items, iid, "vk", p.get("date") or "", text, p.get("url") or "")

    # Choose the timeline date.
    for item in items.values():
        watched = item["watched"]
        if watched:
            item["date"] = watched[-1] if item["type"] == "movie" else watched[0]
            item["date_source"] = "watched"
        elif item["release_date"] and 2000 <= item["year"] <= 2027:
            item["date"] = item["release_date"]
            item["date_source"] = "release"
        elif item["vk"]:
            item["date"] = min(x["date"] for x in item["vk"] if x.get("date"))
            item["date_source"] = "vk"
        else:
            item["date"] = ""
            item["date_source"] = "spread"
        item["approx"] = item["date_source"] in ("spread", "vk") or (item["source"] == "Notes" and not watched)

    spread = [x for x in items.values() if not x["date"]]
    spread.sort(key=lambda x: norm(x["title"]))
    if len(spread) == 1:
        spread[0]["date"] = "2000-01-01"
        spread[0]["date_source"] = "spread"
    elif spread:
        start = date(2000, 1, 1)
        end = date(2020, 12, 31)
        span = (end - start).days
        for i, item in enumerate(spread):
            d = start + timedelta(days=round(i * span / (len(spread) - 1)))
            item["date"] = d.isoformat()
            item["date_source"] = "spread"

    out = {
        "meta": {
            "source": "Plex + notes + VK",
            "account_id": account_id,
            "movies": sum(1 for x in items.values() if x["type"] == "movie"),
            "series": sum(1 for x in items.values() if x["type"] == "series"),
            "favorites": sum(1 for x in items.values() if x["favorite"]),
            "watched": sum(1 for x in items.values() if x["watched"]),
            "notes": sum(1 for x in items.values() if x["notes"]),
            "vk": sum(1 for x in items.values() if x["vk"]),
        },
        "items": sorted(items.values(), key=lambda x: (x.get("date") or "9999", norm(x["title"]))),
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps(out["meta"], ensure_ascii=False))


def hit_id(plex_id, kind):
    return f"{kind}_{int(plex_id)}"


if __name__ == "__main__":
    main()
