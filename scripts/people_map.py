#!/usr/bin/env python3
"""Map VK/Telegram conversations and Immich faces into one people index.

The script reads the exported message JSON, the named people from Immich, and an
optional alias file, then writes ``data/people.json``.  Each person record keeps
the conversation identities (platform/thread/person) and a small set of photo
thumbnails, so the UI can show one profile across all sources.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone

UA = "life-archive/0.1"

RU_NAMES = {
    "Anastasia": "Анастасия",
    "Valeria": "Валерия",
    "Sveta": "Света",
    "Alina": "Алина",
    "Liza": "Лиза",
    "Ray": "Рая",
    "Veronika": "Вероника",
    "Lena S": "Лена",
    "Yury": "Юра",
    "Alexandra": "Александра",
}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


TRANSLIT = dict(zip(
    "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
    ["a", "b", "v", "g", "d", "e", "e", "zh", "z", "i", "y", "k", "l", "m",
     "n", "o", "p", "r", "s", "t", "u", "f", "h", "ts", "ch", "sh", "sch", "",
     "y", "", "e", "yu", "ya"],
))


def slug(s: str) -> str:
    s = (s or "").strip().lower()
    s = "".join(TRANSLIT.get(ch, ch) for ch in s)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "person"


def norm(s: str) -> str:
    s = (s or "").strip().lower().replace("ё", "е")
    s = re.sub(r"[^\w]+", " ", s, flags=re.UNICODE)
    return re.sub(r"\s+", " ", s).strip()


def is_bot(name: str) -> bool:
    n = (name or "").strip().lower()
    return (not n or n == "—" or "bot" in n or "chat ai" in n
            or n == "deleted account" or n == os.environ.get("OWNER_NAME", "").lower())


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def immich_people(url, key):
    req = urllib.request.Request(
        url.rstrip("/") + "/api/people?withHidden=false&page=1&size=1000",
        headers={"x-api-key": key, "user-agent": UA},
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    return [p for p in data.get("people", []) if (p.get("name") or "").strip() and not p.get("isHidden")]


def immich_photos(url, key, person_id, size):
    body = json.dumps({"personIds": [person_id], "size": size, "page": 1}).encode()
    req = urllib.request.Request(
        url.rstrip("/") + "/api/search/metadata", data=body, method="POST",
        headers={"x-api-key": key, "content-type": "application/json", "user-agent": UA},
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    assets = (data.get("assets") or {})
    items = []
    for a in assets.get("items") or []:
        if a.get("type") and a.get("type") != "IMAGE":
            continue
        dt = a.get("localDateTime") or a.get("fileCreatedAt") or ""
        items.append({"id": a["id"], "date": dt[:10]})
    items.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
    return int(assets.get("total") or len(items)), items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--telegram", default="data/telegram.json")
    ap.add_argument("--vk", default="data/vk.json")
    ap.add_argument("--aliases", default="data/people_aliases.json")
    ap.add_argument("--out", default="data/people.json")
    ap.add_argument("--immich-url", default=os.getenv("IMMICH_URL", "http://127.0.0.1:2283"))
    ap.add_argument("--immich-key", default=os.getenv("IMMICH_API_KEY", ""))
    ap.add_argument("--photos", type=int, default=48, help="photos kept per person")
    ap.add_argument("--no-photos", action="store_true")
    ap.add_argument("--owner-name", default=os.environ.get("OWNER_NAME", ""),
                    help="your display name in the message exports")
    args = ap.parse_args()
    if args.owner_name:
        os.environ["OWNER_NAME"] = args.owner_name
    owner_norm = norm(args.owner_name)

    tg = load(args.telegram).get("messages", []) if os.path.exists(args.telegram) else []
    vk = load(args.vk).get("messages", []) if os.path.exists(args.vk) else []
    aliases = load(args.aliases) if args.aliases and os.path.exists(args.aliases) else {}
    log(f"messages: telegram={len(tg)} vk={len(vk)}")

    named = immich_people(args.immich_url, args.immich_key) if args.immich_key else []
    log(f"immich named people: {len(named)}")

    # Immich identity groups. Duplicate names stay separate so we never merge
    # two different people just because they share a first name.
    people = []
    by_immich = {}
    for ip in named:
        name = (ip.get("name") or "").strip()
        rec = {
            "id": f"im-{slug(name)}-{ip['id'][:8]}",
            "name": name,
            "aliases": [name],
            "birth_date": ip.get("birthDate") or "",
            "immich": [{"id": ip["id"], "name": name}],
            "identities": [],
            "counts": {"vk": 0, "telegram": 0, "photos": 0},
            "photo_items": [],
        }
        people.append(rec)
        by_immich[ip["id"]] = rec

    # alias target -> immich person id.  Targets are matched by normalized name.
    alias_to_immich = {}
    for target, names in aliases.items():
        tn = norm(target)
        hit = next((p for p in named if norm(p.get("name")) == tn), None)
        if not hit:
            log(f"  ! alias target not found in Immich: {target}")
            continue
        for n in names:
            alias_to_immich[norm(n)] = hit["id"]

    # Collapse source identities.
    identities = []
    # VK: one conversation per thread.
    vk_threads = defaultdict(lambda: {"n": 0, "from": None, "to": None})
    for m in vk:
        t = (m.get("thread") or "").strip()
        if not t:
            continue
        c = vk_threads[t]
        c["n"] += 1
        d = m.get("date") or ""
        c["from"] = d if not c["from"] or d < c["from"] else c["from"]
        c["to"] = d if not c["to"] or d > c["to"] else c["to"]
    for t, c in vk_threads.items():
        identities.append({"platform": "vk", "thread": t, "person": "",
                           "count": c["n"], "from": c["from"], "to": c["to"]})
    # VK outgoing messages by the owner.
    out = [m for m in vk if (m.get("direction") == "out") or (m.get("person") == "User") or (owner_norm and norm(m.get("person")) == owner_norm)]
    if out:
        dates = [m.get("date") for m in out if m.get("date")]
        identities.append({"platform": "vk", "thread": "", "person": "User",
                           "count": len(out), "from": min(dates), "to": max(dates)})

    # Telegram: person inside a chat (chat names themselves are groups).
    tg_people = defaultdict(lambda: {"n": 0, "from": None, "to": None})
    for m in tg:
        t = (m.get("thread") or "").strip()
        p = (m.get("person") or "").strip()
        if not t or is_bot(p):
            continue
        c = tg_people[(t, p)]
        c["n"] += 1
        d = m.get("date") or ""
        c["from"] = d if not c["from"] or d < c["from"] else c["from"]
        c["to"] = d if not c["to"] or d > c["to"] else c["to"]
    for (t, p), c in tg_people.items():
        identities.append({"platform": "telegram", "thread": t, "person": p,
                           "count": c["n"], "from": c["from"], "to": c["to"]})

    # The owner's outgoing Telegram messages.
    owner = [m for m in tg if owner_norm and norm(m.get("person")) == owner_norm]
    if owner:
        dates = [m.get("date") for m in owner if m.get("date")]
        identities.append({"platform": "telegram", "thread": "", "person": os.environ.get("OWNER_NAME", "Me"),
                           "count": len(owner), "from": min(dates), "to": max(dates)})

    # Match each source identity to an Immich person or create a conversation-only one.
    unmatched = {}
    for ident in identities:
        display = ident["person"] or ident["thread"]
        ip_id = alias_to_immich.get(norm(display))
        rec = by_immich.get(ip_id) if ip_id else None
        if not rec:
            # Conservative exact match against Immich names.
            exact = [p for p in named if norm(p.get("name")) == norm(display)]
            if len(exact) == 1:
                rec = by_immich[exact[0]["id"]]
        if not rec:
            key = norm(display)
            rec = unmatched.get(key)
            if not rec:
                rec = {
                    "id": f"p-{slug(display)}",
                    "name": display,
                    "aliases": [display],
                    "birth_date": "",
                    "immich": [],
                    "identities": [],
                    "counts": {"vk": 0, "telegram": 0, "photos": 0},
                    "photo_items": [],
                }
                unmatched[key] = rec
                people.append(rec)
        rec["identities"].append({k: ident[k] for k in ("platform", "thread", "person", "count")})
        rec["counts"][ident["platform"]] += ident["count"]
        d1, d2 = ident.get("from"), ident.get("to")
        if d1 and (not rec.get("from") or d1 < rec["from"]):
            rec["from"] = d1
        if d2 and (not rec.get("to") or d2 > rec["to"]):
            rec["to"] = d2
        # A VK thread name is the contact; a Telegram chat name is a group,
        # so only the person inside it identifies the person.
        alias = ident["thread"] if ident["platform"] == "vk" else ident["person"]
        if alias and alias not in rec["aliases"]:
            rec["aliases"].append(alias)
        ru = RU_NAMES.get(alias or "")
        if ru and ru not in rec["aliases"]:
            rec["aliases"].append(ru)

    # Fetch each linked person's photos. The browser uses /api/photo/:id.
    if not args.no_photos and args.immich_key:
        for rec in people:
            ids = [x["id"] for x in rec.get("immich") or []]
            seen = set()
            total = 0
            items = []
            for pid in ids:
                try:
                    n, ph = immich_photos(args.immich_url, args.immich_key, pid, args.photos)
                except Exception as e:
                    log(f"  ! photos for {rec['name']} ({pid[:8]}): {e}")
                    continue
                total += n
                for x in ph:
                    if x["id"] not in seen:
                        seen.add(x["id"])
                        items.append(x)
            items.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
            rec["counts"]["photos"] = total
            rec["photo_items"] = items[:args.photos]

    # Keep people with data; sort by strongest archive presence.
    people = [p for p in people if p["counts"]["vk"] or p["counts"]["telegram"] or p["counts"]["photos"]]
    people.sort(key=lambda p: (p["counts"]["photos"] + p["counts"]["vk"] + p["counts"]["telegram"], p["name"]), reverse=True)

    out = {
        "meta": {
            "source": "Immich people + VK/Telegram conversations",
            "generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "people": len(people),
            "linked_immich": sum(1 for p in people if p.get("immich")),
            "with_photos": sum(1 for p in people if p["counts"]["photos"]),
            "messages": sum(p["counts"]["vk"] + p["counts"]["telegram"] for p in people),
        },
        "people": people,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    log(f"wrote {args.out}: {len(people)} people, "
        f"{out['meta']['linked_immich']} linked to Immich, "
        f"{out['meta']['with_photos']} with photos")
    for p in people[:12]:
        c = p["counts"]
        log(f"  {p['name']}: vk={c['vk']} tg={c['telegram']} photos={c['photos']}")


if __name__ == "__main__":
    main()
