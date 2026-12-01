#!/usr/bin/env python3
"""Import YouTube channel videos from the public RSS feed."""

from __future__ import annotations

import argparse
import os
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

UA = "Mozilla/5.0 (compatible; life-archive/0.1)"
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "media": "http://search.yahoo.com/mrss/"}


def get(url):
    req = urllib.request.Request(url, headers={"user-agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def resolve_channel(handle):
    html = get(f"https://www.youtube.com/@{handle}").decode("utf-8", "ignore")
    m = re.search(r'"externalId":"(UC[^"]+)"', html)
    if m:
        return m.group(1)
    raise SystemExit("cannot resolve channel id")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--handle", default=os.environ.get("YOUTUBE_HANDLE", ""))
    ap.add_argument("--channel", help="UC... (optional)")
    ap.add_argument("--out", default="data/youtube.json")
    args = ap.parse_args()

    channel = args.channel or resolve_channel(args.handle)
    feed = get(f"https://www.youtube.com/feeds/videos.xml?channel_id={channel}")
    root = ET.fromstring(feed)
    videos = []
    for e in root.findall("a:entry", NS):
        vid = e.findtext("yt:videoId", default="", namespaces=NS)
        title = e.findtext("a:title", default="", namespaces=NS)
        published = e.findtext("a:published", default="", namespaces=NS)
        group = e.find("media:group", NS)
        desc = ""
        thumb = ""
        if group is not None:
            desc = group.findtext("media:description", default="", namespaces=NS)
            t = group.find("media:thumbnail", NS)
            if t is not None:
                thumb = t.get("url", "")
        if not vid or not published:
            continue
        videos.append({
            "id": vid,
            "platform": "youtube",
            "kind": "video",
            "date": published[:10],
            "time": published[11:16],
            "published_at": published,
            "title": title,
            "text": desc or "",
            "url": f"https://www.youtube.com/watch?v={vid}",
            "thumbnail": thumb,
            "source": "youtube_rss",
        })
    videos.sort(key=lambda v: v["published_at"])
    dates = [v["date"] for v in videos]
    out = {
        "meta": {
            "source": "YouTube RSS",
            "channel": channel,
            "count": len(videos),
            "from": min(dates) if dates else None,
            "to": max(dates) if dates else None,
        },
        "videos": videos,
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {args.out}: {len(videos)} videos, {out['meta']['from']}..{out['meta']['to']}", file=sys.stderr)


if __name__ == "__main__":
    main()
