#!/usr/bin/env python3
"""Normalize bank CSV exports into by-day spend aggregates.

Supports the files currently in ~/Projects/my/money:
  - zen_*.csv  (Tinkoff dump with a header line after a service preamble)
  - benz_*.csv, gt_86_*.csv (headerless, same column order)

Output: data/money.json with by_day aggregates and top transactions.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import sys
from collections import defaultdict
from datetime import date, datetime

# Approximate yearly RUB rates for mixed-currency exports. They are deliberately
# rough; the UI labels the resulting balance as approximate.
EUR_RUB = {2016: 75, 2017: 65, 2018: 70, 2019: 70, 2020: 75, 2021: 85,
           2022: 85, 2023: 95, 2024: 100, 2025: 100, 2026: 100}
USD_RUB = {2016: 67, 2017: 58, 2018: 65, 2019: 65, 2020: 72, 2021: 74,
           2022: 70, 2023: 85, 2024: 92, 2025: 90, 2026: 90}


def rub_rate(currency: str, year: int) -> float:
    c = (currency or "RUB").upper()
    if c == "RUB":
        return 1.0
    if c == "EUR":
        return float(EUR_RUB.get(year, 100))
    if c == "USD":
        return float(USD_RUB.get(year, 90))
    return 1.0


def num(v) -> float:
    if v is None:
        return 0.0
    s = str(v).replace("\xa0", "").replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


def parse_date(s: str):
    s = (s or "").strip()
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def read_rows(path: str):
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "cp1251"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    lines = text.splitlines()
    start = 0
    header = None
    for i, line in enumerate(lines):
        if line.startswith("date,") or line.startswith("Дата,"):
            header = next(csv.reader([line]))
            start = i + 1
            break
    if header is None:
        # headerless: same columns as benz/gt86
        start = 0
    rows = list(csv.reader(lines[start:]))
    return header, rows


def row_to_tx(row, header):
    if not row or len(row) < 6:
        return None
    # column order used by all current exports
    ds = row[0].strip()
    dt = parse_date(ds)
    if not dt or dt.year < 2000:
        # 1970 rows in the dump are account-balance autocorrections
        return None
    category = row[1].strip() if len(row) > 1 else ""
    payee = row[2].strip() if len(row) > 2 else ""
    comment = row[3].strip() if len(row) > 3 else ""
    acc_out = row[4].strip() if len(row) > 4 else ""
    outcome = num(row[5]) if len(row) > 5 else 0.0
    cur_out = row[6].strip() if len(row) > 6 else ""
    acc_in = row[7].strip() if len(row) > 7 else ""
    income = num(row[8]) if len(row) > 8 else 0.0
    cur_in = row[9].strip() if len(row) > 9 else ""
    created = row[10].strip() if len(row) > 10 else ""
    if outcome <= 0 and income <= 0:
        return None
    # Internal transfers between own accounts (both legs in one row) and
    # balance autocorrections are not income/spending.
    if outcome > 0 and income > 0:
        return None
    if category == "Корректировка":
        return None
    amount = outcome if outcome > 0 else -income
    currency = (cur_out or cur_in or "RUB").upper()
    amount_rub = amount * rub_rate(currency, dt.year)
    return {
        "date": dt.isoformat(),
        "amount": round(amount, 2),
        "amount_rub": round(amount_rub, 2),
        "currency": currency,
        "category": category,
        "payee": payee,
        "comment": comment,
        "account": acc_out or acc_in,
        "created": created,
        "raw_date": ds,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="data/money")
    ap.add_argument("--out", default="data/money.json")
    args = ap.parse_args()

    txs = {}
    files = 0
    for name in sorted(os.listdir(args.dir)):
        if not name.lower().endswith(".csv"):
            continue
        path = os.path.join(args.dir, name)
        header, rows = read_rows(path)
        n = 0
        for row in rows:
            tx = row_to_tx(row, header)
            if not tx:
                continue
            key = hashlib.sha1(
                "|".join(
                    [
                        tx["date"],
                        f"{tx['amount']:.2f}",
                        tx["currency"],
                        tx["payee"],
                        tx["account"],
                        tx["created"],
                    ]
                ).encode()
            ).hexdigest()
            if key in txs:
                continue
            txs[key] = tx
            n += 1
        files += 1
        print(f"{name}: {n} transactions", file=sys.stderr)

    by_day = defaultdict(lambda: {"spend": 0.0, "income": 0.0, "tx_count": 0, "transactions": []})
    for tx in txs.values():
        d = by_day[tx["date"]]
        amt = tx["amount"]
        amt_rub = tx["amount_rub"]
        if amt_rub > 0:
            d["spend"] += amt_rub
        else:
            d["income"] += -amt_rub
        d["tx_count"] += 1
        d["transactions"].append(
            {
                "t": (tx["created"] or "")[11:16] or "",
                "amount": amt,
                "amount_rub": amt_rub,
                "currency": tx["currency"],
                "category": tx["category"],
                "payee": tx["payee"],
                "comment": tx["comment"],
            }
        )

    for d in by_day.values():
        d["spend"] = round(d["spend"], 2)
        d["income"] = round(d["income"], 2)
        d["net"] = round(d["spend"] - d["income"], 2)
        d["transactions"].sort(key=lambda x: -abs(x.get("amount_rub") or x["amount"]))
        d["transactions"] = d["transactions"][:10]

    out = {
        "meta": {
            "files": files,
            "transactions": len(txs),
            "from": min((tx["date"] for tx in txs.values()), default=None),
            "to": max((tx["date"] for tx in txs.values()), default=None),
            "note": "2016–2026; внутренние переводы и корректировки исключены, EUR/USD пересчитаны в RUB по приблизительному курсу",
        },
        "by_day": dict(sorted(by_day.items())),
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(
        f"wrote {args.out}: {len(txs)} transactions, {len(by_day)} days, "
        f"{out['meta']['from']}..{out['meta']['to']}",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
