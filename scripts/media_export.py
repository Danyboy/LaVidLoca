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
from collections import Counter, defaultdict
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


def epoch_year(v) -> int:
    d = epoch_date(v)
    return int(d[:4]) if len(d) >= 4 else 0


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


def loose_key(value: str) -> str:
    s = plain(value).lower().replace("ё", "е")
    return "".join(ch for ch in s if ch.isalnum())


RELEASE_SUFFIXES = (
    r"\s+(?:the\s+)?complete\s+series\b.*$",
    r"\bseason\s*\d+\b.*$",
    r"\bсезон\s*\d+\b.*$",
    r"\bs\d{1,2}(?:\s*e\d{1,2})?\b.*$",
    r"\bweb[- ]?dl(?:rip)?\b.*$",
    r"\bwebrip\b.*$",
    r"\bhdtv\b.*$",
    r"\b(?:hd|uhd)?(?:720|1080|2160)p?\b.*$",
    r"\b(?:x264|x265|hevc|aac)\b.*$",
    r"\b(?:lostfilm|alexfilm|whip\d*|hdrip|dvdrip)\b.*$",
    r"\bsub\s+by\b.*$",
    r"\bby\s+dalemake\b.*$",
    r"\bby\s+aktep\b.*$",
    r"\bopen\s+matte\b.*$",
)


def clean_view_title(title: str) -> str:
    """Clean an old Plex filename-like view title so deleted items can be merged."""
    s = plain(title)
    if not s:
        return ""
    s = re.sub(r"\.(?:mkv|mp4|avi|mov|m4v|webm)$", "", s, flags=re.I)
    for pat in RELEASE_SUFFIXES:
        s = re.sub(pat, "", s, flags=re.I).strip()
    s = re.sub(r"\s*\(\s*(?:19|20)\d{2}\s*\)\s*$", "", s).strip()
    return plain(s).strip(" -–—•*.,")


def view_title_year(raw: str) -> int:
    m = re.search(r"\(\s*((?:19|20)\d{2})\s*\)\s*$", plain(raw))
    return int(m.group(1)) if m else 0


def split_title_year(title: str, known_year: int = 0) -> tuple[str, int]:
    y = int(known_year or 0)
    m = re.search(r"\s+((?:19|20)\d{2})$", title or "")
    if m:
        found = year_from_text(m.group(1))
        if found:
            if not y:
                y = found
            title = (title[:m.start()] or "").strip()
    return title, y


def looks_like_episode(title: str) -> bool:
    t = plain(title).lower()
    if not t:
        return True
    if re.match(r"^\d{1,2}(?:[.,]\d+)?$", t):
        return True
    if re.match(r"^\d+acv\d+", t):
        return True
    if re.match(r"^\d{1,2}x\d{1,2}\b", t):
        return True
    if re.match(r"^\d{3}[.\s]", t):
        return True
    if re.search(r"\bсезон\b", t) and re.search(r"\bсерия\b", t):
        return True
    if re.search(r"\bsezon\b", t) or re.search(r"\bserija\b", t):
        return True
    if re.match(r"^\d{1,2}\s+the\s+one\b", t):
        return True
    if re.match(r"^top\s+gear\s+\d+$", t):
        return True
    return False


def pick_title(counts: Counter) -> str:
    return max(counts.items(), key=lambda kv: (kv[1], len(kv[0])))[0]


def synthetic_plex_id(kind: str, key: str) -> int:
    digest = hashlib.sha1(f"{kind}:{key}".encode("utf-8")).hexdigest()
    return -int(digest[:12], 16)


def rating_from_guids(guids: list[str], settings_by_guid: dict) -> dict | None:
    recs = []
    for guid in guids:
        if not guid:
            continue
        rec = settings_by_guid.get(norm(guid))
        if rec:
            recs.append(rec)
    if not recs:
        return None
    return {
        "user_rating": max(float(r.get("user_rating") or 0) for r in recs),
        "view_count": max(int(r.get("view_count") or 0) for r in recs),
        "last_viewed_at": max((r.get("last_viewed_at") or "" for r in recs), default=""),
    }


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
    settings_by_guid = {}
    if account_id:
        for r in db.execute(
            "select m.id, s.guid, s.rating, s.view_count, s.last_viewed_at "
            "from metadata_item_settings s join metadata_items m on m.guid=s.guid "
            "where s.account_id=? and m.metadata_type in (1,2)",
            (account_id,),
        ):
            rec = {
                "user_rating": float(r["rating"] or 0),
                "view_count": int(r["view_count"] or 0),
                "last_viewed_at": epoch_date(r["last_viewed_at"]),
            }
            ratings[int(r["id"])] = rec
            settings_by_guid[norm(r["guid"])] = rec
        for r in db.execute(
            "select guid, rating, view_count, last_viewed_at from metadata_item_settings where account_id=?",
            (account_id,),
        ):
            if not r["guid"]:
                continue
            settings_by_guid.setdefault(norm(r["guid"]), {
                "user_rating": float(r["rating"] or 0),
                "view_count": int(r["view_count"] or 0),
                "last_viewed_at": epoch_date(r["last_viewed_at"]),
            })

    movie_by_guid = {norm(r["guid"]): int(r["id"]) for r in movies if r.get("guid")}
    movie_by_key_lists = defaultdict(list)
    for r in movies:
        k = loose_key(r["title"])
        if k:
            movie_by_key_lists[k].append(r)
    movie_by_key = {k: v[0] for k, v in movie_by_key_lists.items() if len(v) == 1}

    movie_views = defaultdict(list)
    orphan_movie_groups = {}
    if account_id:
        for r in db.execute(
            "select guid, title, viewed_at, originally_available_at from metadata_item_views "
            "where account_id=? and metadata_type=1",
            (account_id,),
        ):
            d = epoch_date(r["viewed_at"])
            if not d:
                continue
            gkey = norm(r["guid"])
            mid = movie_by_guid.get(gkey)
            if mid is not None:
                movie_views[mid].append(d)
                continue
            key = gkey or "title:" + norm(r["title"])
            og = orphan_movie_groups.get(key)
            if og is None:
                og = orphan_movie_groups[key] = {
                    "guid": r["guid"] or "",
                    "titles": Counter(),
                    "dates": [],
                    "release_at": 0,
                }
            if r["title"]:
                og["titles"][plain(r["title"])] += 1
            og["dates"].append(d)
            try:
                og["release_at"] = max(og["release_at"], int(r["originally_available_at"] or 0))
            except (TypeError, ValueError):
                pass

    # Movies whose metadata_items row has already been purged still keep their
    # watch history in metadata_item_views. Rebuild them from the view rows.
    movie_groups = {}
    for og in orphan_movie_groups.values():
        if not og["titles"]:
            continue
        raw_title = pick_title(og["titles"])
        if looks_like_episode(raw_title):
            continue
        cleaned = clean_view_title(raw_title)
        if not cleaned or looks_junk(cleaned):
            continue
        title, year = split_title_year(cleaned, epoch_year(og["release_at"]) or view_title_year(raw_title))
        key = loose_key(title)
        if not title or not key:
            continue
        existing = movie_by_key.get(key) if len(key) >= 2 else None
        if existing is not None:
            movie_views[int(existing["id"])].extend(og["dates"])
            continue
        grp = movie_groups.get(key)
        if grp is None:
            grp = movie_groups[key] = {
                "titles": Counter(),
                "dates": [],
                "years": [],
                "guids": [],
            }
        grp["titles"][title] += len(og["dates"])
        grp["dates"].extend(og["dates"])
        if year:
            grp["years"].append(year)
        if og["guid"]:
            grp["guids"].append(og["guid"])

    for key, grp in movie_groups.items():
        sid = synthetic_plex_id("movie", key)
        year = Counter(grp["years"]).most_common(1)[0][0] if grp["years"] else 0
        movies.append({
            "id": sid,
            "title": pick_title(grp["titles"]),
            "original_title": "",
            "year": year,
            "rating": 0,
            "audience_rating": 0,
            "release_at": 0,
            "summary": "",
            "guid": grp["guids"][0] if grp["guids"] else "",
        })
        movie_views[sid].extend(grp["dates"])
        rec = rating_from_guids(grp["guids"], settings_by_guid)
        if rec:
            ratings[sid] = rec

    show_guids = {norm(r["guid"]): r for r in shows if r.get("guid")}
    show_titles = {norm(r["title"]): r for r in shows}
    show_by_key_lists = defaultdict(list)
    for r in shows:
        k = loose_key(r["title"])
        if k:
            show_by_key_lists[k].append(r)
    show_by_key = {k: v[0] for k, v in show_by_key_lists.items() if len(v) == 1}

    show_views = defaultdict(list)
    orphan_show_groups = {}
    clean_cache = {}
    if account_id:
        for r in db.execute(
            "select grandparent_title, grandparent_guid, viewed_at from metadata_item_views "
            "where account_id=? and metadata_type=4",
            (account_id,),
        ):
            d = epoch_date(r["viewed_at"])
            if not d:
                continue
            raw_title = r["grandparent_title"] or ""
            show = show_guids.get(norm(r["grandparent_guid"])) or show_titles.get(norm(raw_title))
            if show:
                show_views[int(show["id"])].append(d)
                continue
            info = clean_cache.get(raw_title)
            if info is None:
                if looks_like_episode(raw_title):
                    info = ("", 0, "")
                else:
                    cleaned = clean_view_title(raw_title)
                    if not cleaned or looks_junk(cleaned):
                        info = ("", 0, "")
                    else:
                        title, year = split_title_year(cleaned, view_title_year(raw_title))
                        info = (title, year, loose_key(title))
                clean_cache[raw_title] = info
            title, year, key = info
            if not title or not key:
                continue
            existing = show_by_key.get(key)
            if existing is not None:
                show_views[int(existing["id"])].append(d)
                continue
            grp = orphan_show_groups.get(key)
            if grp is None:
                grp = orphan_show_groups[key] = {
                    "titles": Counter(),
                    "dates": [],
                    "years": [],
                    "guids": [],
                }
            grp["titles"][title] += 1
            grp["dates"].append(d)
            if year:
                grp["years"].append(year)
            if r["grandparent_guid"]:
                grp["guids"].append(r["grandparent_guid"])

    # Series that were removed completely (metadata_items row purged) are rebuilt
    # from their episode view rows, grouped by cleaned grandparent title.
    for key, grp in orphan_show_groups.items():
        sid = synthetic_plex_id("series", key)
        year = Counter(grp["years"]).most_common(1)[0][0] if grp["years"] else 0
        shows.append({
            "id": sid,
            "title": pick_title(grp["titles"]),
            "original_title": "",
            "year": year,
            "rating": 0,
            "audience_rating": 0,
            "release_at": 0,
            "summary": "",
            "guid": grp["guids"][0] if grp["guids"] else "",
        })
        show_views[sid].extend(grp["dates"])
        rec = rating_from_guids(grp["guids"], settings_by_guid)
        if rec:
            ratings[sid] = rec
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
