#!/usr/bin/env python3
"""Import workouts and daily distance from an Apple Health export.

The script streams ``export.xml`` from the zip, deduplicates records exported by
several devices, and writes a compact ``data/health.json``:

  * daily distance (walking/running/cycling/swimming records),
  * workout sessions with type, time, duration, distance and calories,
  * per-type workout distance (walking, hiking, running, cycling, swimming...).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from xml.sax.saxutils import unescape

DISTANCE_TYPES = {
    "HKQuantityTypeIdentifierDistanceWalkingRunning": "walk",
    "HKQuantityTypeIdentifierDistanceCycling": "bike",
    "HKQuantityTypeIdentifierDistanceSwimming": "swim",
    "HKQuantityTypeIdentifierDistanceWheelchair": "other",
    "HKQuantityTypeIdentifierDistanceDownhillSnowSports": "other",
}

ACTIVITY = {
    "Walking": ("walk", "Ходьба"),
    "Hiking": ("hike", "Хайкинг"),
    "Running": ("run", "Бег"),
    "Cycling": ("bike", "Велосипед"),
    "Swimming": ("swim", "Плавание"),
    "Rowing": ("row", "Гребля"),
    "Elliptical": ("elliptical", "Эллипсоид"),
    "StairClimbing": ("stairs", "Лестница"),
    "TraditionalStrengthTraining": ("strength", "Силовая"),
    "FunctionalStrengthTraining": ("strength", "Силовая"),
    "CoreTraining": ("core", "Кор"),
    "Yoga": ("yoga", "Йога"),
    "Pilates": ("pilates", "Пилатес"),
    "HighIntensityIntervalTraining": ("hiit", "HIIT"),
    "Dance": ("dance", "Танцы"),
    "Soccer": ("sport", "Футбол"),
    "Basketball": ("sport", "Баскетбол"),
    "Volleyball": ("sport", "Волейбол"),
    "Tennis": ("sport", "Теннис"),
    "Badminton": ("sport", "Бадминтон"),
    "SkatingSports": ("sport", "Скейт"),
    "Snowboarding": ("sport", "Сноуборд"),
    "Skiing": ("sport", "Лыжи"),
    "CrossCountrySkiing": ("sport", "Лыжи"),
    "SurfingSports": ("sport", "Сёрфинг"),
    "MartialArts": ("sport", "Единоборства"),
    "Climbing": ("climb", "Скалолазание"),
    "Cooldown": ("other", "Заминка"),
    "MindAndBody": ("other", "Майндфулнес"),
    "Other": ("other", "Другое"),
}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def parse_dt(s):
    if not s:
        return None
    s = s.strip()
    for fmt in ("%Y-%m-%d %H:%M:%S %z", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(s, fmt).astimezone()
        except ValueError:
            pass
    try:
        return datetime.fromisoformat(s).astimezone()
    except Exception:
        return None


def km(value, unit):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return 0.0
    u = (unit or "").lower()
    if u in ("mi", "mile", "miles"):
        v *= 1.609344
    elif u == "m":
        v /= 1000.0
    elif u == "ft":
        v *= 0.0003048
    return max(0.0, v)


def minutes(value, unit):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return 0
    u = (unit or "min").lower()
    if u == "s":
        v /= 60.0
    elif u in ("h", "hr", "hour", "hours"):
        v *= 60.0
    return max(0, round(v))


def activity_type(raw):
    if not raw:
        return ("other", "Тренировка")
    short = raw.replace("HKWorkoutActivityType", "").split(":")[0]
    return ACTIVITY.get(short, (short[:1].lower() + short[1:] or "other", short or "Тренировка"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True, help="Apple Health export.zip")
    ap.add_argument("--xml", default="apple_health_export/export.xml")
    ap.add_argument("--out", default="data/health.json")
    args = ap.parse_args()

    dist = {}
    workouts = {}
    export_date = ""
    source_files = 0

    with zipfile.ZipFile(args.zip) as z:
        with z.open(args.xml) as f:
            source_files = 1
            for event, elem in ET.iterparse(f, events=("end",)):
                tag = elem.tag.rsplit("}", 1)[-1]
                if tag == "ExportDate":
                    export_date = elem.get("value") or ""
                elif tag == "Record":
                    rtype = elem.get("type") or ""
                    if rtype in DISTANCE_TYPES:
                        start = parse_dt(elem.get("startDate"))
                        if start:
                            v = km(elem.get("value"), elem.get("unit"))
                            if v > 0:
                                # Several devices can export the same sample.
                                key = (rtype, start.isoformat(), round(v, 3))
                                old = dist.get(key)
                                if old is None or v > old[0]:
                                    dist[key] = (v, start, DISTANCE_TYPES[rtype])
                    elem.clear()
                elif tag == "Workout":
                    start = parse_dt(elem.get("startDate"))
                    end = parse_dt(elem.get("endDate"))
                    if start and end:
                        raw = elem.get("workoutActivityType") or ""
                        key, name = activity_type(raw)
                        d = km(elem.get("totalDistance"), elem.get("totalDistanceUnit"))
                        dur = minutes(elem.get("duration"), elem.get("durationUnit"))
                        energy = 0.0
                        # iPhone exports distance/energy inside WorkoutStatistics.
                        for st in elem.findall("WorkoutStatistics"):
                            stype = st.get("type") or ""
                            val = st.get("sum")
                            unit = st.get("unit")
                            if stype.startswith("HKQuantityTypeIdentifierDistance"):
                                d = max(d, km(val, unit))
                            elif stype == "HKQuantityTypeIdentifierActiveEnergyBurned":
                                try:
                                    energy = float(val or 0)
                                    if (unit or "").lower() == "kj":
                                        energy /= 4.184
                                except ValueError:
                                    pass
                        if energy == 0:
                            try:
                                energy = float(elem.get("totalEnergyBurned") or 0)
                            except ValueError:
                                pass
                        dedupe = (raw, start.isoformat(), end.isoformat(), dur, round(d, 3))
                        source = elem.get("sourceName") or ""
                        old = workouts.get(dedupe)
                        if old is None or (d, energy) > (old["distance_km"], old["energy_kcal"]):
                            workouts[dedupe] = {
                                "date": start.strftime("%Y-%m-%d"),
                                "start": start.isoformat(timespec="seconds"),
                                "end": end.isoformat(timespec="seconds"),
                                "time": start.strftime("%H:%M"),
                                "type": key,
                                "name": name,
                                "distance_km": round(d, 3),
                                "duration_min": dur,
                                "energy_kcal": round(energy, 1),
                                "source": source,
                            }
                    elem.clear()


    # Daily record distance; fall back to workout distance when records are absent.
    day_records = defaultdict(float)
    for v, start, _ in dist.values():
        day_records[start.strftime("%Y-%m-%d")] += v

    by_day = defaultdict(lambda: {
        "distance_km": 0.0, "record_km": 0.0, "workout_km": 0.0,
        "workout_minutes": 0, "workout_count": 0,
        "walk_km": 0.0, "hike_km": 0.0, "run_km": 0.0,
        "bike_km": 0.0, "swim_km": 0.0, "other_km": 0.0,
    })
    out_workouts = []
    for w in workouts.values():
        d = by_day[w["date"]]
        d["workout_count"] += 1
        d["workout_minutes"] += w["duration_min"]
        d["workout_km"] += w["distance_km"]
        key = w["type"]
        field = {"walk": "walk_km", "hike": "hike_km", "run": "run_km",
                 "bike": "bike_km", "swim": "swim_km"}.get(key, "other_km")
        d[field] += w["distance_km"]
        out_workouts.append(w)

    for date, kmv in day_records.items():
        by_day[date]["record_km"] = kmv
        by_day[date]["distance_km"] = kmv
    for date, d in by_day.items():
        if d["distance_km"] <= 0:
            d["distance_km"] = d["workout_km"]

    for i, w in enumerate(out_workouts):
        raw = f"{w['date']}|{w['start']}|{w['type']}|{w['distance_km']}"
        w["id"] = "wk_" + hashlib.sha1(raw.encode()).hexdigest()[:16]

    out_workouts.sort(key=lambda w: (w["start"], w["type"]))
    dates = sorted(by_day)
    days = []
    for date in dates:
        d = by_day[date]
        for k in ("distance_km", "record_km", "workout_km", "walk_km", "hike_km",
                  "run_km", "bike_km", "swim_km", "other_km"):
            d[k] = round(d[k], 3)
        d["date"] = date
        days.append(d)

    total_km = sum(d["distance_km"] for d in days)
    by_type = defaultdict(float)
    for w in out_workouts:
        by_type[w["type"]] += w["distance_km"]
    meta = {
        "source": "Apple Health export",
        "export_date": export_date,
        "days": len(days),
        "workouts": len(out_workouts),
        "from": dates[0] if dates else None,
        "to": dates[-1] if dates else None,
        "distance_km": round(total_km, 2),
        "workout_km": round(sum(w["distance_km"] for w in out_workouts), 2),
        "by_type_km": {k: round(v, 2) for k, v in sorted(by_type.items(), key=lambda kv: -kv[1])},
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "days": days, "workouts": out_workouts},
                  f, ensure_ascii=False, indent=1)
    log(f"wrote {args.out}: {len(days)} days, {len(out_workouts)} workouts, {total_km:.1f} km")
    log(f"  types: {meta['by_type_km']}")


if __name__ == "__main__":
    main()
