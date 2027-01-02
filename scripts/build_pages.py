#!/usr/bin/env python3
"""Build the public Pushkin demo for GitHub Pages.

The demo is the full life web app (active map, timeline, story, rooms) served
from a static bundle.  A small fetch shim in ``scripts/static_demo.js`` answers
the demo's read-only API calls from the bundled Pushkin dataset.
"""

from __future__ import annotations

import argparse
import hashlib
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
ROUTES = ("books", "audio", "events", "films", "blog", "notes", "calendar")


def rewrite_html(text: str) -> str:
    text = re.sub(r'((?:href|src)=")/assets/', r'\1assets/', text)
    text = re.sub(
        r'((?:href|src|action)=")/(books|audio|events|films|blog|notes|calendar)(?=["?#])',
        lambda m: f'{m.group(1)}{m.group(2)}.html',
        text,
    )
    text = text.replace('href="/pushkin/"', 'href="./"')
    text = text.replace('href="/"', 'href="./"')
    text = text.replace('href="/#', 'href="./#')
    text = text.replace('href="/login"', 'href="./"')
    return text


def rewrite_js(text: str) -> str:
    text = text.replace("location.origin + '/pushkin/'", "location.href.split('?')[0]")
    for route in ROUTES:
        text = re.sub(
            r"(['\"`])/" + route + r"(?=[?#/'\"`]|$)",
            lambda m, r=route: f"{m.group(1)}{r}.html",
            text,
        )
    for quote in ("'", '"', "`"):
        text = text.replace(quote + "/?", quote + "./?")
        text = text.replace(quote + "/pushkin/", quote + "./")
        text = text.replace(quote + "/login", quote + "./")
    return text


def rewrite_css(text: str) -> str:
    return text.replace("url(/assets/", "url(assets/")


def fingerprint_html(text: str, assets_dir: Path) -> str:
    """Replace assets/... query strings with content hashes from the built files."""
    def repl(match: re.Match[str]) -> str:
        rel = match.group(1)
        path = assets_dir / rel
        if not path.is_file():
            return match.group(0)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
        return f"assets/{rel}?v={digest}"

    return re.sub(r"assets/([A-Za-z0-9._/-]+)(?:\?[^\"'\s<>#]*)?", repl, text)


def demo_meta(site_url: str) -> str:
    base = site_url.rstrip("/") + "/"
    title = "Пушкин. Карта жизни"
    desc = "27 событий, портреты, стихи, книги и путешествия Пушкина. Живое демо архива Life - La vida loca."
    image = base + "assets/demo-photos/share-pushkin-v2.jpg"
    return f'''  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Life - La vida loca">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="{base}">
  <meta property="og:image" content="{image}">
  <meta property="og:image:secure_url" content="{image}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Портрет А. С. Пушкина работы Ореста Кипренского">
  <meta property="og:locale" content="ru_RU">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{desc}">
  <meta name="twitter:image" content="{image}">
  <meta name="twitter:image:src" content="{image}">
  <meta name="twitter:image:alt" content="Портрет А. С. Пушкина работы Ореста Кипренского">
'''


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="_site")
    ap.add_argument("--site-url", default="https://danyboy.github.io/LaVidLoca/")
    args = ap.parse_args()

    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    (out / "assets").mkdir(parents=True)
    (out / "demo").mkdir(parents=True)

    # Copy assets (the Einstein gallery is not part of the Pushkin demo).
    for src in (WEB / "assets").rglob("*"):
        rel = src.relative_to(WEB / "assets")
        if rel.parts and rel.parts[0] == "einstein-photos":
            continue
        dst = out / "assets" / rel
        if src.is_dir():
            dst.mkdir(parents=True, exist_ok=True)
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.suffix == ".js":
            dst.write_text(rewrite_js(src.read_text(encoding="utf-8")), encoding="utf-8")
        elif src.suffix == ".css":
            dst.write_text(rewrite_css(src.read_text(encoding="utf-8")), encoding="utf-8")
        elif src.name == "manifest.webmanifest":
            text = src.read_text(encoding="utf-8")
            # The manifest itself lives in assets/, so icon URLs are relative to
            # assets/ and start_url/scope go one level up to the site root.
            text = text.replace('"/assets/', '"').replace('"start_url": "/"', '"start_url": "../"').replace('"scope": "/"', '"scope": "../"')
            dst.write_text(text, encoding="utf-8")
        else:
            shutil.copy2(src, dst)

    shutil.copy2(ROOT / "scripts" / "static_demo.js", out / "assets" / "static-demo.js")

    # Copy HTML pages with relative paths and the static API shim.
    for src in sorted(WEB.glob("*.html")):
        if src.name == "login.html":
            continue
        html = rewrite_html(src.read_text(encoding="utf-8"))
        if src.name == "index.html":
            html = re.sub(r"<title[^>]*>.*?</title>", "<title>Пушкин. Карта жизни</title>", html, count=1, flags=re.S)
            html = re.sub(r'<meta name="description"[^>]*>', '<meta name="description" content="Демо-архив Александра Пушкина: активная карта, таймлайн, портреты, книги и путешествия.">', html, count=1)
            html = html.replace("</head>", demo_meta(args.site_url) + "</head>", 1)
        html = html.replace("</head>", '<script src="assets/static-demo.js?v=1"></script>\n</head>', 1)
        html = fingerprint_html(html, out / "assets")
        (out / src.name).write_text(html, encoding="utf-8")

    shutil.copy2(ROOT / "examples" / "pushkin" / "pushkin.json", out / "demo" / "pushkin.ru.json")
    shutil.copy2(ROOT / "examples" / "pushkin" / "pushkin.en.json", out / "demo" / "pushkin.en.json")

    print(f"built {out}: {sum(1 for _ in out.rglob('*') if _.is_file())} files")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
