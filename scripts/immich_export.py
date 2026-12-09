#!/usr/bin/env python3
"""Export a life timeline from Immich.

The script is intentionally dependency-free (stdlib only) so it can run in the
background on the server. It writes one JSON document with days, photo picks,
places, periods, devices and trips.

Examples:
  IMMICH_API_KEY=... python3 scripts/immich_export.py \
    --range 2022-07-01:2023-01-01:5 \
    --range 2026-01-01:2027-01-01:3:3 \
    --range 1990-01-01:2001-01-01:3 \
    --money data/money.json --out data/demo.json

Full volume later:
  IMMICH_API_KEY=... python3 scripts/immich_export.py \
    --range 2000-01-01:2027-01-01:5 --out data/full.json
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

DEFAULT_URL = os.environ.get("IMMICH_URL", "http://127.0.0.1:2283")
NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
BIGDATACLOUD = "https://api.bigdatacloud.net/data/reverse-geocode-client"
UA = os.environ.get("LIFE_UA", "life-archive/0.1")

# Verified location corrections for photos whose camera stored impossible GPS.
# 2014-12-03: the pictures show a Russian ship control panel with the date
# 03.12.2014, but the phone's EXIF points to Pekanbaru (Indonesia) and Paris.
# The whole day was spent in Solyanka, Astrakhan Oblast, with the surrounding
# days. Keeping the fixes here prevents a re-export from restoring the wrong
# point and the phantom Indonesia trip.
PHOTO_LOCATION_FIXES = {
    "a6a371e8-821c-495d-a1de-59123fa5148d": (46.386633501181485, 48.05684275466537, "Solyanka", "Россия"),
    "097791cf-74fa-444a-96b4-7dd21fbfae7e": (46.386633501181485, 48.05684275466537, "Solyanka", "Россия"),
    "ad5129f4-85df-46b9-bda4-a759fce48243": (46.386633501181485, 48.05684275466537, "Solyanka", "Россия"),
}

# The archive also contains photos from family phones. If a day has GPS from
# the owner's current phone, prefer it over other devices; otherwise fall back
# to the whole day. EXIF model names sometimes differ from the config names.
DEVICE_ALIASES = {
    "Motorola Defy": {"mb525", "mb526", "moto defy"},
    "Motorola G": {"xt1032", "xt1033", "moto g"},
}

COUNTRY = {
    "Russian Federation": ("RU", "Россия"),
    "Россия": ("RU", "Россия"),
    "Spain": ("ES", "Испания"),
    "Испания": ("ES", "Испания"),
    "France": ("FR", "Франция"),
    "Франция": ("FR", "Франция"),
    "Germany": ("DE", "Германия"),
    "Германия": ("DE", "Германия"),
    "Finland": ("FI", "Финляндия"),
    "Финляндия": ("FI", "Финляндия"),
    "Denmark": ("DK", "Дания"),
    "Sweden": ("SE", "Швеция"),
    "Andorra": ("AD", "Андорра"),
    "Estonia": ("EE", "Эстония"),
    "Latvia": ("LV", "Латвия"),
    "Lithuania": ("LT", "Литва"),
    "Italy": ("IT", "Италия"),
    "Netherlands": ("NL", "Нидерланды"),
    "Belgium": ("BE", "Бельгия"),
    "Switzerland": ("CH", "Швейцария"),
    "Austria": ("AT", "Австрия"),
    "Czechia": ("CZ", "Чехия"),
    "Poland": ("PL", "Польша"),
    "Portugal": ("PT", "Португалия"),
    "United Kingdom": ("GB", "Великобритания"),
    "United States": ("US", "США"),
}

CITY_RU = {
    "Saint Petersburg": "Санкт-Петербург",
    "Sitges": "Сиджес",
    "Barcelona": "Барселона",
    "Berlin": "Берлин",
    "Hamburg": "Гамбург",
    "Paris": "Париж",
    "Helsinki": "Хельсинки",
    "Frankfurt am Main": "Франкфурт",
    "Castelldefels": "Кастельдефельс",
    "Bugry": "Бугры",
    "Zimogor’ye": "Зимогорье",
    "Zimogorye": "Зимогорье",
    "Valday": "Валдай",
    "Валдайский район": "Валдай",
    "Sosnovo": "Сосново",
    "Pargolovo": "Парголово",
    "Sant Martí": "Сант-Марти",
    "Vilanova i la Geltrú": "Виланова-и-ла-Жельтру",
    "Banyuls de la Marenda": "Баньюльс-де-ла-Маранда",
    "Portvendres": "Порт-Вандр",
    "Itä-Pasila": "Хельсинки",
    "Kallahti": "Хельсинки",
    "Pötenitz": "Пётениц",
    "Neuilly-sur-Seine": "Нёйи-сюр-Сен",
    "Saint-Ouen": "Сент-Уэн",
    "Espot": "Эспот",
    "Toses": "Тосес",
    "Les Angles": "Ле-Англь",
    "Toloriu": "Толориу",
    "Begues": "Бегес",
    "Vilafranca del Penedès": "Вилафранка-дель-Пенедес",
    "Sant Pere de Ribes": "Сант-Пере-де-Рибес",
    "Borisova Griva": "Борисова Грива",
    "Maçanet de la Selva": "Массанет-де-ла-Сельва",
    "Boulogne-Billancourt": "Булонь-Бийанкур",
}


def country_norm(name):
    if not name:
        return None, None
    hit = COUNTRY.get(name)
    if hit:
        return hit
    return name, name


def country_same(a, b):
    """Compare country names from different sources (China vs People's Republic of China)."""
    if not a or not b:
        return False
    x, y = str(a).strip().lower(), str(b).strip().lower()
    return x == y or x in y or y in x


def city_ru(name):
    if not name:
        return name
    return CITY_RU.get(name, name)



def log(*a):
    print(*a, file=sys.stderr, flush=True)


def iso_day(s: str) -> date:
    return datetime.strptime(s, "%Y-%m-%d").date()


class Immich:
    def __init__(self, url: str, key: str):
        self.url = url.rstrip("/")
        self.key = key

    def _req(self, path: str, method: str = "GET", body: dict | None = None) -> dict:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            self.url + path,
            data=data,
            method=method,
            headers={
                "x-api-key": self.key,
                "content-type": "application/json",
                "accept": "application/json",
                "user-agent": UA,
            },
        )
        last = None
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    return json.load(r)
            except Exception as e:  # noqa: BLE001
                last = e
                time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"Immich request failed: {path}: {last}")

    def search_page(self, after: str, before: str, page: int, size: int = 1000) -> dict:
        return self._req(
            "/api/search/metadata",
            "POST",
            {
                "takenAfter": after,
                "takenBefore": before,
                "size": size,
                "page": page,
                "withExif": True,
            },
        )

    def iter_assets(self, after: str, before: str):
        page = 1
        seen = set()
        while True:
            d = self.search_page(after, before, page)
            assets = (d.get("assets") or {})
            items = assets.get("items") or []
            if not items:
                break
            for x in items:
                if x.get("id") in seen:
                    continue
                seen.add(x.get("id"))
                yield x
            nxt = assets.get("nextPage")
            if not nxt:
                break
            page = int(nxt)
        log(f"  fetched {len(seen)} assets")


def exif(x):
    return x.get("exifInfo") or {}


def photo_point(x):
    fix = PHOTO_LOCATION_FIXES.get(x.get("id"))
    if fix:
        return fix[0], fix[1]
    e = exif(x)
    return e.get("latitude"), e.get("longitude")


def photo_city(x):
    fix = PHOTO_LOCATION_FIXES.get(x.get("id"))
    return fix[2] if fix else exif(x).get("city")


def photo_country(x):
    fix = PHOTO_LOCATION_FIXES.get(x.get("id"))
    return fix[3] if fix else exif(x).get("country")


def device_match(model, expected):
    if not model or not expected:
        return False
    a = str(model).strip().lower()
    b = str(expected).strip().lower()
    if a == b:
        return True
    return a in DEVICE_ALIASES.get(expected, set())


def local_dt(x) -> datetime:
    s = x.get("localDateTime") or x.get("fileCreatedAt") or ""
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return datetime(1970, 1, 1)


def num(v) -> float:
    if v is None:
        return 0.0
    s = str(v).replace("\xa0", "").replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


def haversine(lat1, lon1, lat2, lon2) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def load_places(cfg):
    places = []
    for p in cfg.get("places", []):
        p = dict(p)
        p["radius_m"] = float(p.get("radius_m", 500))
        places.append(p)
    return places


def nearest_place(lat, lon, places):
    best = None
    for p in places:
        d = haversine(lat, lon, p["lat"], p["lon"])
        if d <= p["radius_m"] and (best is None or d < best[0]):
            best = (d, p)
    return best[1] if best else None


def reverse_geocode(lat, lon, cache: dict, enabled: bool):
    if not enabled:
        return None
    k = f"{round(lat, 3)},{round(lon, 3)}"
    if k in cache:
        return cache[k]
    out = None
    try:
        q = urllib.parse.urlencode(
            {"format": "jsonv2", "lat": f"{lat:.6f}", "lon": f"{lon:.6f}", "accept-language": "ru"}
        )
        req = urllib.request.Request(NOMINATIM + "?" + q, headers={"user-agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:
            d = json.load(r)
        a = d.get("address") or {}
        city = a.get("city") or a.get("town") or a.get("village") or a.get("municipality")
        country = a.get("country")
        if city:
            out = {"city": city, "country": country}
    except Exception as e:  # noqa: BLE001
        log(f"  geocode {k} failed: {e}")
    if out is None:
        try:
            q = urllib.parse.urlencode(
                {"latitude": f"{lat:.6f}", "longitude": f"{lon:.6f}", "localityLanguage": "ru"}
            )
            with urllib.request.urlopen(BIGDATACLOUD + "?" + q, timeout=15) as r:
                d = json.load(r)
            city = d.get("city") or d.get("locality")
            if city:
                out = {"city": city, "country": d.get("countryName")}
        except Exception as e:  # noqa: BLE001
            log(f"  geocode fallback {k} failed: {e}")
    cache[k] = out
    time.sleep(1.1)  # Nominatim policy
    return out


def pick_indices(n: int, k: int):
    if n <= 0:
        return []
    if k >= n:
        return list(range(n))
    if k == 1:
        return [n // 2]
    return sorted({round(i * (n - 1) / (k - 1)) for i in range(k)})


def pick_photos(items, per_day: int):
    imgs = [x for x in items if x.get("type") == "IMAGE" and not x.get("isTrashed")]
    if not imgs:
        imgs = [x for x in items if not x.get("isTrashed")]
    imgs.sort(key=lambda x: x.get("localDateTime") or x.get("fileCreatedAt") or "")
    # de-duplicate re-saved copies by checksum, keep the first
    seen = set()
    uniq = []
    for x in imgs:
        ck = x.get("checksum")
        if ck and ck in seen:
            continue
        if ck:
            seen.add(ck)
        uniq.append(x)
    imgs = uniq
    idx = pick_indices(len(imgs), per_day)
    # if a chosen photo has no GPS but neighbours in the same minute do, prefer GPS
    out = []
    for i in idx:
        x = imgs[i]
        if not exif(x).get("latitude"):
            for j in range(max(0, i - 2), min(len(imgs), i + 3)):
                y = imgs[j]
                if exif(y).get("latitude") and abs(j - i) <= 2:
                    x = y
                    break
        out.append(x)
    # unique, preserve order
    seen = set()
    res = []
    for x in out:
        if x.get("id") in seen:
            continue
        seen.add(x.get("id"))
        res.append(x)
    return res


def photo_obj(x):
    e = exif(x)
    lat, lon = photo_point(x)
    return {
        "id": x.get("id"),
        "t": (x.get("localDateTime") or x.get("fileCreatedAt") or "")[11:16],
        "w": e.get("exifImageWidth") or 0,
        "h": e.get("exifImageHeight") or 0,
        "lat": lat,
        "lon": lon,
        "city": city_ru(photo_city(x)),
        "favorite": bool(x.get("isFavorite")),
        "video": x.get("type") == "VIDEO",
    }


def dominant_cluster(points, radius_m=50000):
    """Pick the largest compact cluster of GPS points in a day.

    Days can mix photos from several cities (wrong camera clock, imported
    albums); averaging all points then lands in a random country such as
    Romania. The dominant cluster is what the day actually shows.

    A 50 km cluster can still merge an airport with the nearby city. When the
    winning cluster has a denser 5 km core, use that core so the point lands
    on the place where most photos were actually taken.
    """
    if not points:
        return []
    best = []
    for p in points:
        cluster = [q for q in points if haversine(p[0], p[1], q[0], q[1]) <= radius_m]
        if len(cluster) > len(best):
            best = cluster
    if len(best) < 2:
        return best
    core = []
    for p in best:
        cluster = [q for q in best if haversine(p[0], p[1], q[0], q[1]) <= 5000]
        if len(cluster) > len(core):
            core = cluster
    return core if len(core) >= 2 else best


def cluster_center(points):
    if not points:
        return None, None
    return (sum(p[0] for p in points) / len(points),
            sum(p[1] for p in points) / len(points))


def day_place(points, city, places):
    if points:
        lat, lon = cluster_center(points)
        p = nearest_place(lat, lon, places)
        if p:
            return p, lat, lon
        return None, lat, lon
    return None, None, None


def device_for(day: date, devices):
    best = None
    for d in devices:
        try:
            a = iso_day(d["from"])
            b = iso_day(d["to"])
        except Exception:
            continue
        if a <= day <= b and (best is None or a >= iso_day(best["from"])):
            best = d
    return best


def parse_ranges(args):
    ranges = []
    for r in args.range or []:
        parts = r.split(":")
        if len(parts) < 2:
            raise SystemExit(f"bad --range {r}, expected FROM:TO[:PER_DAY[:SAMPLE_DAYS]]")
        a, b = iso_day(parts[0]), iso_day(parts[1])
        per_day = int(parts[2]) if len(parts) > 2 and parts[2] else args.per_day
        sample = int(parts[3]) if len(parts) > 3 and parts[3] else 0
        ranges.append({"from": a, "to": b, "per_day": per_day, "sample_days": sample})
    if not ranges:
        if not args.since or not args.until:
            raise SystemExit("need --range or --since/--until")
        ranges.append(
            {
                "from": iso_day(args.since),
                "to": iso_day(args.until),
                "per_day": args.per_day,
                "sample_days": 0,
            }
        )
    return ranges


def month_chunks(a: date, b: date):
    cur = date(a.year, a.month, 1)
    while cur < b:
        nxt = date(cur.year + (cur.month == 12), (cur.month % 12) + 1, 1)
        yield max(a, cur), min(b, nxt)
        cur = nxt


def sample_days(days: list[date], n: int):
    if n <= 0 or len(days) <= n:
        return set(days)
    idx = pick_indices(len(days), n)
    return {days[i] for i in idx}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--immich-url", default=os.environ.get("IMMICH_URL", DEFAULT_URL))
    ap.add_argument("--range", action="append", help="FROM:TO[:PER_DAY[:SAMPLE_DAYS_PER_MONTH]]")
    ap.add_argument("--since")
    ap.add_argument("--until")
    ap.add_argument("--per-day", type=int, default=5)
    ap.add_argument("--config", default="scripts/demo_config.json")
    ap.add_argument("--money", help="money.json from money_export.py")
    ap.add_argument("--out", default="data/demo.json")
    ap.add_argument("--geocode-cache", default="data/cache/geocode.json")
    ap.add_argument("--no-geocode", action="store_true")
    ap.add_argument("--no-money", action="store_true")
    args = ap.parse_args()

    key = os.environ.get("IMMICH_API_KEY")
    if not key:
        raise SystemExit("IMMICH_API_KEY is required (env)")

    cfg = json.load(open(args.config, encoding="utf-8"))
    places = load_places(cfg)
    devices = cfg.get("devices", [])
    periods = cfg.get("periods", [])

    cache = {}
    if os.path.exists(args.geocode_cache):
        try:
            cache = json.load(open(args.geocode_cache, encoding="utf-8"))
        except Exception:
            cache = {}

    ranges = parse_ranges(args)
    immich = Immich(args.immich_url, key)

    # assets grouped by local day, plus total counts for the selected sample
    days_items = defaultdict(list)
    total_assets = 0
    for r in ranges:
        log(f"range {r['from']} .. {r['to']} per_day={r['per_day']} sample={r['sample_days']}")
        for a, b in month_chunks(r["from"], r["to"]):
            after = a.strftime("%Y-%m-%dT00:00:00.000Z")
            before = b.strftime("%Y-%m-%dT00:00:00.000Z")
            log(f" chunk {a} .. {b}")
            for x in immich.iter_assets(after, before):
                dt = local_dt(x)
                d = dt.date()
                if not (r["from"] <= d < r["to"]):
                    continue
                days_items[d].append(x)
                total_assets += 1

    # optional per-month day sampling
    for r in ranges:
        if not r["sample_days"]:
            continue
        cur = date(r["from"].year, r["from"].month, 1)
        while cur < r["to"]:
            nxt = date(cur.year + (cur.month == 12), (cur.month % 12) + 1, 1)
            ds = sorted(d for d in days_items if cur <= d < nxt and r["from"] <= d < r["to"])
            keep = sample_days(ds, r["sample_days"])
            for d in ds:
                if d not in keep:
                    days_items.pop(d, None)
            cur = nxt

    log(f"days with data: {len(days_items)}, assets: {total_assets}")

    # money
    money_by_day = {}
    money_meta = None
    if args.money and not args.no_money and os.path.exists(args.money):
        m = json.load(open(args.money, encoding="utf-8"))
        money_by_day = m.get("by_day") or {}
        money_meta = m.get("meta")

    # build days
    out_days = []
    geocoded = 0
    for d in sorted(days_items):
        items = days_items[d]
        picked = pick_photos(items, next((r["per_day"] for r in ranges if r["from"] <= d < r["to"]), args.per_day))
        dev = device_for(d, devices)
        # Family photos can be mixed into the same day. Prefer the owner's
        # current phone when it has GPS; use other devices only as a fallback.
        own_items = items
        if dev:
            own = [x for x in items if device_match(exif(x).get("model"), dev.get("model"))]
            if any(photo_point(x)[0] is not None and photo_point(x)[1] is not None for x in own):
                own_items = own
        points = [
            pt for x in own_items if (pt := photo_point(x)) and pt[0] and pt[1]
        ]
        cluster = dominant_cluster(points)
        clat, clon = cluster_center(cluster)
        if cluster:
            cluster_items = [
                x for x in own_items
                if (pt := photo_point(x)) and pt[0] and pt[1]
                and haversine(pt[0], pt[1], clat, clon) <= 50000
            ]
        else:
            cluster_items = own_items
        cities = Counter(photo_city(x) for x in cluster_items if photo_city(x))
        countries = Counter(photo_country(x) for x in cluster_items if photo_country(x))
        place, lat, lon = day_place(cluster, None, places)
        city = cities.most_common(1)[0][0] if cities else None
        country_raw = countries.most_common(1)[0][0] if countries else None
        if not city and points and not args.no_geocode:
            g = reverse_geocode(lat, lon, cache, True)
            if g:
                city = g.get("city")
                country_raw = country_raw or g.get("country")
                geocoded += 1
        if place:
            city = city or place.get("city")
            country_raw = country_raw or place.get("country")
        country_key, country = country_norm(country_raw)
        city = city_ru(city)
        if place:
            place_method = "gps" if points else "place"
            place_conf = 0.9 if points else 0.7
        elif city:
            place_method = "exif" if cities else ("geocode" if points else "gps")
            place_conf = 0.75 if cities else 0.55
        elif points:
            place_method = "gps"
            place_conf = 0.5
        else:
            place_method = None
            place_conf = None
        md = money_by_day.get(d.isoformat()) or {}
        photos = [photo_obj(x) for x in picked]
        day = {
            "date": d.isoformat(),
            "photo_count": len(items),
            "video_count": sum(1 for x in items if x.get("type") == "VIDEO"),
            "photos": photos,
            "city": city,
            "country": country,
            "country_key": country_key,
            "place": (place or {}).get("name") or city,
            "place_kind": (place or {}).get("kind") or ("city" if city else None),
            "place_id": (place or {}).get("id"),
            "place_method": place_method,
            "place_confidence": place_conf,
            "lat": lat,
            "lon": lon,
            "device": (dev or {}).get("model"),
            "spend": float(md.get("spend") or 0),
            "income": float(md.get("income") or 0),
            "tx_count": int(md.get("tx_count") or 0),
            "transactions": md.get("transactions") or [],
            "messages": 0,
            "notes": 0,
            "prov": [p for p in ("gps" if points else None, "exif" if cities else None, "geocode" if (not cities and points and not place) else None) if p],
        }
        out_days.append(day)

    # add transaction-only days (bank data 2016-2021)
    for ds, md in money_by_day.items():
        try:
            d = iso_day(ds)
        except Exception:
            continue
        if any(x["date"] == ds for x in out_days):
            continue
        out_days.append(
            {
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
                "device": (device_for(d, devices) or {}).get("model"),
                "spend": float(md.get("spend") or 0),
                "income": float(md.get("income") or 0),
                "tx_count": int(md.get("tx_count") or 0),
                "transactions": md.get("transactions") or [],
                "messages": 0,
                "notes": 0,
                "prov": ["bank"],
            }
        )
    out_days.sort(key=lambda x: x["date"])

    # Guess places for photo days without GPS/city from nearby days. This is
    # explicitly marked as a guess; it never overwrites a known place.
    def fill_neighbours(days, max_gap=4):
        for i, d in enumerate(days):
            if not d.get("photo_count") or d.get("city") or d.get("place"):
                continue
            if d.get("lat") is not None:
                # has its own GPS; do not overwrite it with a neighbour's city
                continue
            best = None
            for j in range(max(0, i - max_gap), min(len(days), i + max_gap + 1)):
                if j == i:
                    continue
                n = days[j]
                if not n.get("city") and not n.get("place"):
                    continue
                if n["date"][:4] != d["date"][:4]:
                    continue
                dist = abs(j - i)
                # prefer a stable place (home/rent/dacha) over a one-off city
                score = dist - (2 if n.get("place_kind") in ("home", "rent", "dacha") else 0)
                if best is None or score < best[0]:
                    best = (score, n)
            if best:
                n = best[1]
                d["city"] = n.get("city")
                d["country"] = n.get("country")
                d["country_key"] = n.get("country_key")
                d["place"] = n.get("place")
                d["place_kind"] = n.get("place_kind")
                d["place_id"] = n.get("place_id")
                d["place_method"] = "neighbour"
                d["place_confidence"] = 0.4
                d["lat"] = n.get("lat")
                d["lon"] = n.get("lon")
                if "neighbour" not in d.setdefault("prov", []):
                    d["prov"].append("neighbour")

    fill_neighbours(out_days)

    # trips: days outside the year's home country
    by_year = defaultdict(Counter)
    for d in out_days:
        if d.get("country_key") and d["photo_count"]:
            by_year[d["date"][:4]][d["country_key"]] += d["photo_count"]
    home_country = {y: c.most_common(1)[0][0] for y, c in by_year.items() if c}

    day_countries = {}
    for ds, items in days_items.items():
        countries = set()
        for x in items:
            c = photo_country(x)
            if c:
                countries.add(c.strip().lower())
        day_countries[ds.isoformat()] = countries

    core_trip_days = []
    for d in out_days:
        if not d["photo_count"]:
            continue
        hc = home_country.get(d["date"][:4])
        if d.get("country_key") and hc and d["country_key"] != hc:
            core_trip_days.append(d)

    # Include a transit day at the edge of a trip when it has a photo from the
    # same foreign country. 2019-03-02 (Beijing → Novosibirsk → Petersburg) is
    # a return day whose dominant city is home, but its Beijing photo belongs
    # to the China trip.
    trip_date_set = {d["date"] for d in core_trip_days}
    core_date_set = set(trip_date_set)
    for i, d in enumerate(out_days):
        ds = d["date"]
        if ds in trip_date_set or not d["photo_count"]:
            continue
        foreign = day_countries.get(ds) or set()
        if not foreign:
            continue
        for j in range(max(0, i - 2), min(len(out_days), i + 3)):
            if j == i:
                continue
            n = out_days[j]
            if n["date"] not in core_date_set:
                continue
            n_country = (n.get("country") or n.get("country_key") or "").strip().lower()
            if any(country_same(f, n_country) for f in foreign):
                trip_date_set.add(ds)
                break
    trip_days = [d for d in out_days if d["date"] in trip_date_set]

    trips = []
    group = []
    prev = None
    for d in trip_days:
        cur = iso_day(d["date"])
        if prev and (cur - prev).days > 7:
            if group:
                trips.append(group)
            group = []
        group.append(d)
        prev = cur
    if group:
        trips.append(group)

    trip_objs = []
    for i, g in enumerate(trips, 1):
        if len(g) < 2 and sum(x["photo_count"] for x in g) < 5:
            continue
        cs = []
        for x in g:
            if x["city"] and x["city"] not in cs:
                cs.append(x["city"])
        cos = []
        for x in g:
            if x["country"] and x["country"] not in cos:
                cos.append(x["country"])
        if len(cos) > 1:
            title = " → ".join(cos[:4]) + ("…" if len(cos) > 4 else "")
        elif cos:
            title = f"{cos[0]} · {cs[0]}" if cs else cos[0]
        else:
            title = "Поездка"
        t = {
            "id": f"t{len(trip_objs)+1}",
            "title": title,
            "from": g[0]["date"],
            "to": g[-1]["date"],
            "countries": cos,
            "cities": cs[:8],
            "photo_count": sum(x["photo_count"] for x in g),
            "days": len(g),
        }
        for x in g:
            x["trip_id"] = t["id"]
            x["trip_title"] = t["title"]
        trip_objs.append(t)

    all_dates = [d["date"] for d in out_days]
    min_date = min(all_dates) if all_dates else date.today().isoformat()
    max_date = max(all_dates) if all_dates else date.today().isoformat()

    result = {
        "meta": {
            "title": "It's my life",
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "min_date": min_date,
            "max_date": max_date,
            "photo_total": sum(d["photo_count"] for d in out_days),
            "days": len(out_days),
            "geocoded_days": geocoded,
            "bank": money_meta,
            "source": "Immich",
        },
        "periods": periods,
        "devices": devices,
        "places": places,
        "trips": trip_objs,
        "days": out_days,
    }

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    os.makedirs(os.path.dirname(args.geocode_cache) or ".", exist_ok=True)
    with open(args.geocode_cache, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=1)

    log(
        f"wrote {args.out}: days={len(out_days)} photos={result['meta']['photo_total']} "
        f"trips={len(trip_objs)} geocoded={geocoded}"
    )


if __name__ == "__main__":
    main()
