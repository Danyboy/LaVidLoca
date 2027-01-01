package main

import (
	"crypto/tls"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func demoTestMeta(lang, title, image, locale string) demoMeta {
	return demoMeta{
		Title:       title,
		Description: "Description for " + title,
		Image:       image,
		ImageAlt:    "Alt " + title,
		Canonical:   "/" + lang + "/",
		Locale:      locale,
	}
}

func demoTestHandler(marker string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = io.WriteString(w, marker+" "+r.URL.Path)
	})
}

func TestSplitDemoPath(t *testing.T) {
	demos := map[string]*demoSpec{"pushkin": {}, "einstein": {}}
	cases := []struct {
		path, kind, rest string
		ok               bool
	}{
		{"/pushkin", "pushkin", "", true},
		{"/pushkin/", "pushkin", "/", true},
		{"/pushkin/share", "pushkin", "/share", true},
		{"/einstein?x=1", "", "", false},
		{"/other", "", "", false},
		{"/pushkinx", "", "", false},
	}
	for _, tc := range cases {
		kind, rest, ok := splitDemoPath(demos, tc.path)
		if kind != tc.kind || rest != tc.rest || ok != tc.ok {
			t.Errorf("splitDemoPath(%q) = %q, %q, %v; want %q, %q, %v", tc.path, kind, rest, ok, tc.kind, tc.rest, tc.ok)
		}
	}
}

func TestIsSocialBot(t *testing.T) {
	for _, ua := range []string{"TelegramBot (like TwitterBot)", "facebookexternalhit/1.1", "Slackbot-LinkExpanding", "Mozilla WhatsApp/2", "Preview"} {
		if !isSocialBot(ua) {
			t.Errorf("%q should be detected as social bot", ua)
		}
	}
	for _, ua := range []string{"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", "curl/8.0", ""} {
		if isSocialBot(ua) {
			t.Errorf("%q should not be detected as social bot", ua)
		}
	}
}

func TestDemoLangAndCookies(t *testing.T) {
	req := httptest.NewRequest("GET", "/", nil)
	if got := demoLang(req); got != "en" {
		t.Fatalf("default lang = %q", got)
	}
	req.Header.Set("Accept-Language", "ru-RU,ru;q=0.9")
	if got := demoLang(req); got != "ru" {
		t.Fatalf("header lang = %q", got)
	}
	req.AddCookie(&http.Cookie{Name: demoLangCookieName, Value: "en"})
	if got := demoLang(req); got != "en" {
		t.Fatalf("cookie lang = %q", got)
	}
	req = httptest.NewRequest("GET", "/", nil)
	req.AddCookie(&http.Cookie{Name: demoLangCookieName, Value: "de"})
	req.Header.Set("Accept-Language", "ru")
	if got := demoLang(req); got != "ru" {
		t.Fatalf("invalid cookie should fall back to header: %q", got)
	}

	rec := httptest.NewRecorder()
	setDemoCookie(rec, "pushkin", true, true)
	c := rec.Result().Cookies()[0]
	if c.Name != demoCookieName || c.Value != "pushkin" || c.MaxAge != demoCookieMaxAge || !c.Secure {
		t.Fatalf("demo cookie = %#v", c)
	}
	rec = httptest.NewRecorder()
	setDemoCookie(rec, "", false, false)
	c = rec.Result().Cookies()[0]
	if c.Value != "" || c.MaxAge != -1 || c.Secure {
		t.Fatalf("cleared demo cookie = %#v", c)
	}
	rec = httptest.NewRecorder()
	setDemoLangCookie(rec, "de", false)
	if len(rec.Result().Cookies()) != 0 {
		t.Fatal("invalid lang cookie should be ignored")
	}
	rec = httptest.NewRecorder()
	clearDemoLangCookie(rec, true)
	c = rec.Result().Cookies()[0]
	if c.Name != demoLangCookieName || c.MaxAge != -1 || !c.Secure {
		t.Fatalf("cleared lang cookie = %#v", c)
	}
}

func TestDemoMetaAndShareHTML(t *testing.T) {
	meta := demoMeta{
		Title:       `Pushkin & "friends"`,
		Description: `<b>desc</b>`,
		Image:       "/img.jpg",
		ImageAlt:    `alt & <img>`,
		Canonical:   "/pushkin/",
		Locale:      "ru_RU",
	}
	html := demoMetaHTML(meta, "https://example.com/pushkin/")
	for _, want := range []string{
		`property="og:title" content="Pushkin &amp; &#34;friends&#34;"`,
		`property="og:url" content="https://example.com/pushkin/"`,
		`name="twitter:card" content="summary_large_image"`,
		`content="alt &amp; &lt;img&gt;"`,
	} {
		if !strings.Contains(html, want) {
			t.Errorf("meta html missing %q:\n%s", want, html)
		}
	}
	index := []byte("<html><head></head><body></body></html>")
	got := string(withDemoPreviewMeta(index, meta))
	if !strings.Contains(got, `property="og:title"`) || !strings.Contains(got, "</head>") {
		t.Fatalf("preview meta = %s", got)
	}
	abs := absolutizeDemoMeta(meta, "https://example.com/")
	if abs.Image != "https://example.com/img.jpg" {
		t.Fatalf("absolute image = %q", abs.Image)
	}
	meta.Image = "https://cdn.example.com/img.jpg"
	if got := absolutizeDemoMeta(meta, "https://example.com/"); got.Image != meta.Image {
		t.Fatalf("absolute image changed: %q", got.Image)
	}
	meta.Image = "/img.jpg"

	share := string(demoShareHTML("http://localhost:8080", "http://localhost:8080/pushkin/", meta, "1799-06-06", "ru"))
	for _, want := range []string{
		`<html lang="ru">`,
		`<title>Pushkin &amp; &#34;friends&#34;</title>`,
		`property="og:image" content="http://localhost:8080/img.jpg"`,
		`href="/?date=1799-06-06&zoom=life&play=1"`,
		`Открыть демо`,
		`location.replace("/?date=1799-06-06&zoom=life&play=1")`,
	} {
		if !strings.Contains(share, want) {
			t.Errorf("share html missing %q:\n%s", want, share)
		}
	}
	en := string(demoShareHTML("https://example.com", "https://example.com/pushkin/share/", meta, "1799-06-06", "en"))
	if !strings.Contains(en, "Open demo") || !strings.Contains(en, `<html lang="en">`) {
		t.Fatalf("english share html = %s", en)
	}
}

func TestRequestBaseAndEnvOr(t *testing.T) {
	cases := []struct {
		host string
		tls  bool
		want string
	}{
		{"localhost:8080", false, "http://localhost:8080"},
		{"127.0.0.1:18080", false, "http://127.0.0.1:18080"},
		{"life.example.com", false, "https://life.example.com"},
		{"localhost:8080", true, "https://localhost:8080"},
	}
	for _, tc := range cases {
		req := httptest.NewRequest("GET", "http://example.com/", nil)
		req.Host = tc.host
		if tc.tls {
			req.TLS = &tls.ConnectionState{}
		}
		if got := requestBase(req); got != tc.want {
			t.Errorf("requestBase(%s tls=%v) = %q, want %q", tc.host, tc.tls, got, tc.want)
		}
	}
	t.Setenv("LIFE_TEST_KEY", "")
	if got := envOr("LIFE_TEST_KEY", "fallback"); got != "fallback" {
		t.Fatalf("envOr fallback = %q", got)
	}
	t.Setenv("LIFE_TEST_KEY", "value")
	if got := envOr("LIFE_TEST_KEY", "fallback"); got != "value" {
		t.Fatalf("envOr value = %q", got)
	}
}

func TestWithDemoRouting(t *testing.T) {
	demos := map[string]*demoSpec{
		"pushkin": {
			Kind: "pushkin", StartDate: "1799-06-06",
			MetaRU:   demoTestMeta("ru", "Пушкин", "/assets/demo-photos/share.jpg", "ru_RU"),
			MetaEN:   demoTestMeta("en", "Pushkin", "/assets/demo-photos/share.jpg", "en_US"),
			Handlers: map[string]http.Handler{"ru": demoTestHandler("ru-demo"), "en": demoTestHandler("en-demo")},
		},
	}
	main := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "main")
	})
	handler := withDemo(main, demos, false, "")

	rec := serveRequest(handler, "GET", "/pushkin", nil)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/?date=1799-06-06&zoom=life&play=1" {
		t.Fatalf("demo root = %d %q", rec.Code, rec.Header().Get("Location"))
	}
	foundDemo, foundLang := false, false
	for _, c := range rec.Result().Cookies() {
		if c.Name == demoCookieName && c.Value == "pushkin" {
			foundDemo = true
		}
		if c.Name == demoLangCookieName && c.Value == "en" {
			foundLang = true
		}
	}
	if !foundDemo || !foundLang {
		t.Fatalf("demo redirect cookies = %#v", rec.Result().Cookies())
	}

	// Social bot sees share HTML instead of a redirect.
	req := httptest.NewRequest("GET", "/pushkin/", nil)
	req.Header.Set("User-Agent", "TelegramBot")
	req.Header.Set("Accept-Language", "ru-RU")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Пушкин") || !strings.Contains(rec.Body.String(), "og:title") {
		t.Fatalf("bot share = %d %s", rec.Code, rec.Body.String())
	}

	rec = serveRequest(handler, "GET", "/pushkin/share", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "og:image") {
		t.Fatalf("share = %d", rec.Code)
	}

	// Demo cookie routes requests to the selected demo handler.
	rec = serveRequest(handler, "GET", "/api/bootstrap", nil,
		&http.Cookie{Name: demoCookieName, Value: "pushkin"},
		&http.Cookie{Name: demoLangCookieName, Value: "ru"})
	if rec.Code != http.StatusOK || rec.Body.String() != "ru-demo /api/bootstrap" {
		t.Fatalf("pushkin route = %q", rec.Body.String())
	}
	rec = serveRequest(handler, "GET", "/api/bootstrap", nil,
		&http.Cookie{Name: demoCookieName, Value: "pushkin"},
		&http.Cookie{Name: demoLangCookieName, Value: "en"})
	if rec.Body.String() != "en-demo /api/bootstrap" {
		t.Fatalf("english pushkin route = %q", rec.Body.String())
	}
	rec = serveRequest(handler, "GET", "/api/bootstrap", nil, &http.Cookie{Name: demoCookieName, Value: "unknown"})
	if rec.Body.String() != "main" {
		t.Fatalf("unknown demo route = %q", rec.Body.String())
	}

	// Exit clears cookies and returns to main app.
	rec = serveRequest(handler, "GET", "/pushkin/exit", nil, &http.Cookie{Name: demoCookieName, Value: "pushkin"})
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/" {
		t.Fatalf("exit = %d %q", rec.Code, rec.Header().Get("Location"))
	}
	cleared := 0
	for _, c := range rec.Result().Cookies() {
		if c.MaxAge < 0 && (c.Name == demoCookieName || c.Name == demoLangCookieName) {
			cleared++
		}
	}
	if cleared != 2 {
		t.Fatalf("exit cleared %d cookies, want 2", cleared)
	}

	// Login/logout always reach the main handler and clear demo cookies.
	rec = serveRequest(handler, "POST", "/logout", nil, &http.Cookie{Name: demoCookieName, Value: "pushkin"})
	if rec.Body.String() != "main" {
		t.Fatalf("logout route = %q", rec.Body.String())
	}
	rec = serveRequest(handler, "GET", "/login", nil, &http.Cookie{Name: demoCookieName, Value: "pushkin"})
	if rec.Body.String() != "main" {
		t.Fatalf("login route = %q", rec.Body.String())
	}
}

func TestWithDemoDedicatedPushkinHost(t *testing.T) {
	demos := map[string]*demoSpec{
		"pushkin": {
			Kind: "pushkin", StartDate: "1799-06-06",
			MetaRU:   demoTestMeta("ru", "Пушкин", "/assets/demo-photos/share.jpg", "ru_RU"),
			MetaEN:   demoTestMeta("en", "Pushkin", "/assets/demo-photos/share.jpg", "en_US"),
			Handlers: map[string]http.Handler{"ru": demoTestHandler("ru-demo"), "en": demoTestHandler("en-demo")},
		},
	}
	main := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, "main") })
	handler := withDemo(main, demos, false, "pushkin.example.com")

	req := httptest.NewRequest("GET", "https://pushkin.example.com/", nil)
	req.Host = "pushkin.example.com"
	req.Header.Set("Accept-Language", "en-US")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Pushkin") || !strings.Contains(rec.Body.String(), "https://pushkin.example.com/assets/demo-photos/share.jpg") {
		t.Fatalf("dedicated host = %d %s", rec.Code, rec.Body.String())
	}
	// With the demo cookie and date query the app HTML is served.
	req = httptest.NewRequest("GET", "https://pushkin.example.com/?date=1799-06-06", nil)
	req.Host = "pushkin.example.com"
	req.AddCookie(&http.Cookie{Name: demoCookieName, Value: "pushkin"})
	req.AddCookie(&http.Cookie{Name: demoLangCookieName, Value: "ru"})
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Body.String() != "ru-demo /" {
		t.Fatalf("dedicated app = %q", rec.Body.String())
	}
}

func TestDemoSpecBuilder(t *testing.T) {
	dir := t.TempDir()
	ru := filepath.Join(dir, "ru.json")
	en := filepath.Join(dir, "en.json")
	raw := `{"meta":{"title":"Demo","min_date":"1800-01-01","max_date":"1800-01-02","fixed_max_date":true},"days":[{"date":"1800-01-01"}]}`
	if err := os.WriteFile(ru, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(en, []byte(strings.Replace(raw, "1800-01-01", "1800-01-02", 1)), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg := testConfig(t)
	web := testWebFS(t)
	metaRU := demoTestMeta("ru", "Демо", "/assets/demo-photos/share.jpg", "ru_RU")
	metaEN := demoTestMeta("en", "Demo", "/assets/demo-photos/share.jpg", "en_US")

	spec := buildDemoSpec("demo", "1800-01-01", ru, en, metaRU, metaEN, cfg, web, testLogger())
	if spec == nil || len(spec.Handlers) != 2 {
		t.Fatalf("spec = %#v", spec)
	}
	if got := spec.meta("ru"); got.Title != "Демо" {
		t.Fatalf("ru meta = %#v", got)
	}
	if got := spec.meta("en"); got.Title != "Demo" {
		t.Fatalf("en meta = %#v", got)
	}
	if spec.handler("en") == nil || spec.handler("ru") == nil {
		t.Fatal("missing handlers")
	}
	// The app page carries preview meta for bots.
	rec := serveRequest(spec.Handlers["ru"], "GET", "/", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `property="og:title" content="Демо"`) {
		t.Fatalf("demo index = %d", rec.Code)
	}

	// If only a Russian dataset is present, English falls back to it.
	onlyRU := buildDemoSpec("demo", "1800-01-01", ru, "", metaRU, metaEN, cfg, web, testLogger())
	if onlyRU == nil || onlyRU.handler("en") == nil {
		t.Fatal("english fallback missing")
	}
	// Same path for both languages shares one server for both handlers.
	same := buildDemoSpec("demo", "1800-01-01", ru, ru, metaRU, metaEN, cfg, web, testLogger())
	if same == nil || same.handler("en") == nil || same.handler("ru") == nil {
		t.Fatalf("same data spec = %#v", same)
	}
	if bad := buildDemoSpec("demo", "1800-01-01", filepath.Join(dir, "missing.json"), "", metaRU, metaEN, cfg, web, testLogger()); bad != nil {
		t.Fatalf("missing dataset should produce nil spec: %#v", bad)
	}
	if srv := buildDemoServer(cfg, "", web, testLogger(), metaRU); srv != nil {
		t.Fatal("empty path should return nil server")
	}
	if srv := buildDemoServer(cfg, filepath.Join(dir, "missing.json"), web, testLogger(), metaRU); srv != nil {
		t.Fatal("missing path should return nil server")
	}
	srv := buildDemoServer(cfg, ru, web, testLogger(), metaRU)
	if srv == nil || !srv.public || srv.cfg.User != "demo" || srv.cfg.NavidromeURL != "" || srv.cfg.PostPhotoDir != "data/post_photos_demo" {
		t.Fatalf("demo server = %#v", srv)
	}
}
