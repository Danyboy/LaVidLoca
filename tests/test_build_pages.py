from __future__ import annotations

import hashlib
import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_build_pages():
    spec = importlib.util.spec_from_file_location("build_pages", ROOT / "scripts" / "build_pages.py")
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module


class RewriteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bp = load_build_pages()

    def test_rewrite_html_uses_relative_assets_and_routes(self):
        text = (
            '<link href="/assets/style.css">'
            '<a href="/books">Books</a>'
            '<a href="/notes?x=1">Notes</a>'
            '<a href="/pushkin/">Demo</a>'
            '<a href="/">Home</a>'
            '<a href="/#settings">Settings</a>'
            '<a href="/login">Login</a>'
        )
        out = self.bp.rewrite_html(text)
        for expected in [
            'href="assets/style.css"',
            'href="books.html"',
            'href="notes.html?x=1"',
            'href="./"',
            'href="./#settings"',
        ]:
            self.assertIn(expected, out)
        self.assertNotIn('"/assets/', out)
        self.assertNotIn('href="/books', out)
        self.assertNotIn('href="/login"', out)

    def test_rewrite_js_maps_routes_and_absolute_paths(self):
        text = (
            "const a = '/api/books';\n"
            "const b = '/books?book=1';\n"
            "const c = `/notes`;\n"
            "const d = location.origin + '/pushkin/';\n"
            "const e = '/?date=2020-01-01';\n"
            "const f = '/pushkin/share';\n"
            "const g = '/login';\n"
            "const h = \"/calendar#top\";\n"
        )
        out = self.bp.rewrite_js(text)
        self.assertIn("const a = '/api/books'", out)
        self.assertIn("const b = 'books.html?book=1'", out)
        self.assertIn("const c = `notes.html`", out)
        self.assertIn("const d = location.href.split('?')[0]", out)
        self.assertIn("const e = './?date=2020-01-01'", out)
        self.assertIn("const f = './share'", out)
        self.assertIn("const g = './'", out)
        self.assertIn('const h = "calendar.html#top"', out)

    def test_rewrite_css_makes_asset_urls_relative(self):
        text = "background: url(/assets/ink.svg); mask: url(/assets/foo.svg#id);"
        out = self.bp.rewrite_css(text)
        self.assertEqual(out, "background: url(assets/ink.svg); mask: url(assets/foo.svg#id);")

    def test_fingerprint_html_uses_content_hashes(self):
        with tempfile.TemporaryDirectory() as tmp:
            assets = Path(tmp)
            (assets / "style.css").write_text("body{color:red}", encoding="utf-8")
            html = '<link href="assets/style.css?v=1"><script src="assets/missing.js?v=2"></script>'
            out = self.bp.fingerprint_html(html, assets)
            digest = hashlib.sha256(b"body{color:red}").hexdigest()[:12]
            self.assertIn(f'href="assets/style.css?v={digest}"', out)
            self.assertIn('src="assets/missing.js?v=2"', out)

    def test_demo_meta_uses_site_url(self):
        meta = self.bp.demo_meta("https://example.test/demo/")
        self.assertIn('property="og:url" content="https://example.test/demo/"', meta)
        self.assertIn('content="https://example.test/demo/assets/demo-photos/share-pushkin-v2.jpg"', meta)
        self.assertIn('property="og:title" content="Пушкин. Карта жизни"', meta)
        self.assertIn("twitter:card", meta)


class BuildPagesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name) / "site"
        subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "build_pages.py"), "--out", str(cls.out), "--site-url", "https://example.test/demo/"],
            check=True,
            capture_output=True,
            text=True,
        )

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_output_contains_demo_pages_and_data(self):
        for name in ["index.html", "books.html", "audio.html", "events.html", "films.html", "blog.html", "notes.html", "calendar.html"]:
            self.assertTrue((self.out / name).is_file(), name)
        self.assertFalse((self.out / "login.html").exists())
        self.assertTrue((self.out / "assets" / "static-demo.js").is_file())
        self.assertTrue((self.out / "demo" / "pushkin.ru.json").is_file())
        self.assertTrue((self.out / "demo" / "pushkin.en.json").is_file())
        self.assertFalse((self.out / "assets" / "einstein-photos").exists())

    def test_index_is_pushkin_preview_with_static_shim(self):
        html = (self.out / "index.html").read_text(encoding="utf-8")
        self.assertIn("<title>Пушкин. Карта жизни</title>", html)
        self.assertIn('property="og:url" content="https://example.test/demo/"', html)
        self.assertRegex(html, r'<script src="assets/static-demo\.js\?v=[0-9a-f]{12}"></script>')
        self.assertIn('href="assets/style.css', html)
        self.assertNotIn('href="assets/style.css?v=120"', html)
        self.assertRegex(html, r'href="assets/style\.css\?v=[0-9a-f]{12}"')
        self.assertIn('href="books.html"', html)
        self.assertNotIn('href="/assets/', html)
        self.assertNotIn('href="/books"', html)
        self.assertIn('src="assets/app.js', html)

    def test_assets_are_rewritten(self):
        manifest = (self.out / "assets" / "manifest.webmanifest").read_text(encoding="utf-8")
        self.assertIn('"start_url": "../"', manifest)
        self.assertIn('"scope": "../"', manifest)
        self.assertIn('"src": "icon-192.png?v=2"', manifest)
        self.assertNotIn('"/assets/', manifest)
        css = (self.out / "assets" / "style.css").read_text(encoding="utf-8")
        self.assertNotIn("url(/assets/", css)
        js = (self.out / "assets" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("location.origin + '/pushkin/'", js)
        self.assertIn("books.html", js)

    def test_second_build_replaces_stale_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "site"
            out.mkdir()
            (out / "stale.txt").write_text("old", encoding="utf-8")
            subprocess.run(
                [sys.executable, str(ROOT / "scripts" / "build_pages.py"), "--out", str(out)],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertFalse((out / "stale.txt").exists())
            self.assertTrue((out / "index.html").is_file())


if __name__ == "__main__":
    unittest.main()
