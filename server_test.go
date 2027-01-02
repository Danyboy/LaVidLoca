package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"
)

const testPhotoID = "11111111-2222-3333-4444-555555555555"

func serverTestDataset() *Dataset {
	ds := newDatasetWithDays(
		Day{
			Date: "2020-01-02", PhotoCount: 1, Messages: 2, Telegram: 1, Notes: 1, Posts: 1, Videos: 1,
			Photos: []Photo{{ID: testPhotoID, T: "2020-01-02T10:00:00Z"}},
			Spend:  100,
			Transactions: []Transaction{{
				T: "10:00", Amount: 100, Category: "Food", Payee: "Cafe", Comment: "Lunch meal", Currency: "RUB",
			}},
			MessageItems: []Message{{
				ID: "msg1", Platform: "vk", Thread: "t1", Person: "Stas", Direction: "in", Text: "Meeting in park", Source: "vk",
			}},
			NoteItems: []Note{{
				ID: "n1", Time: "12:00", Created: "2020-01-02T12:00:00Z", Title: "Note one",
				Text: "Alpha note text", Tags: []string{"tag"}, Source: "evernote", Folder: "Personal",
			}},
			PostItems: []Post{{
				ID: "post1", Platform: "telegram", Author: "Owner", Chat: "Travel", Title: "Post one",
				Text: "Travel post text here", Date: "2020-01-02", Time: "11:00",
			}},
			VideoItems: []Video{{
				ID: "vid1", Title: "Video title", Text: "Video text", Platform: "youtube", URL: "https://youtu.be/x",
			}},
		},
		Day{
			Date: "2020-02-03",
			NoteItems: []Note{{
				ID: "n2", Time: "09:30", Created: "2020-02-03T09:30:00Z", Title: "Work note",
				Text: "Beta note", Folder: "Work", Tags: []string{"job"}, Source: "user",
			}},
			MessageItems: []Message{{
				ID: "msg2", Platform: "telegram", Thread: "tg1", Person: "Anna", Text: "Hello Anna",
			}},
		},
	)
	ds.Books = []Book{
		{
			ID: "b1", Title: "Alpha Book", Author: "Author One", Status: "read", Genre: "Sci-Fi", Note: "great",
			Dates: []string{"2019-01-01", "2020-05-01"}, Annotations: []BookAnnotation{{Text: "quote alpha"}},
		},
		{ID: "b2", Title: "Beta Book", Author: "Неизвестен", Status: "reading", Dates: []string{"2021-03-02"}},
		{ID: "b3", Title: "YouTube", Author: "x", Status: "unread"},
		{
			ID: "b4", Title: "Gamma Book", Author: "Author Two", Status: "unread", Note: "annotation match",
			Annotations: []BookAnnotation{{Text: "hidden", Note: "special annotation"}},
		},
	}
	ds.Music = []MusicEvent{
		{ID: "m1", Date: "2020-01-02", Artist: "Band", Title: "Song", Album: "Album", Source: "vk"},
		{ID: "m2", Day: "2020-02-03", Artist: "Solo", Title: "Tune", Source: "apple"},
	}
	ds.People = []Person{
		{
			ID: "p1", Name: "Stas", Aliases: []string{"Стас"},
			Identities: []PersonIdentity{
				{Platform: "vk", Thread: "t1"},
				{Platform: "telegram", Thread: "tg1", Person: "Anna"},
			},
			Counts: PersonCounts{VK: 1, Telegram: 1, Photos: 2},
			From:   "2001-01-01", To: "2020-01-01",
		},
		{ID: "p2", Name: "Anastasia", Aliases: []string{"Настя"}},
	}
	ds.Meta = Meta{MinDate: "2020-01-01", MaxDate: "2020-02-03", Days: len(ds.Days), PhotoTotal: 1, BooksTotal: len(ds.Books)}
	return ds
}

func TestHealthAndSecurityHeaders(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	rec := serveRequest(srv.Handler(), "GET", "/healthz", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	out := decodeJSON[map[string]any](t, rec.Body.Bytes())
	if out["ok"] != true || int(out["days"].(float64)) != 2 {
		t.Fatalf("health = %#v", out)
	}
	for _, h := range []string{"X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy", "Content-Security-Policy", "X-Robots-Tag"} {
		if rec.Header().Get(h) == "" {
			t.Errorf("missing header %s", h)
		}
	}
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("nosniff = %q", got)
	}
	if strings.Contains(rec.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'") == false {
		t.Error("CSP should deny framing")
	}
	// Public demo photos must stay readable for preview bots.
	rec = serveRequest(srv.Handler(), "GET", "/assets/demo-photos/missing.jpg", nil)
	if got := rec.Header().Get("X-Robots-Tag"); got != "" {
		t.Fatalf("demo photo robots header = %q, want empty", got)
	}
}

func TestIndexAuthLoginLogout(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), func(c *Config) { c.CookieSecure = false })
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/", nil)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/login" {
		t.Fatalf("unauth index = %d %q", rec.Code, rec.Header().Get("Location"))
	}
	rec = serveRequest(h, "GET", "/api/bootstrap", nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth api = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/login", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "login-card") {
		t.Fatalf("login page = %d", rec.Code)
	}

	// Login is case-insensitive for the username and sets the session cookie.
	form := strings.NewReader("user=ADMIN&password=secret")
	req := httptest.NewRequest("POST", "/login", form)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/" {
		t.Fatalf("login = %d %q", rec.Code, rec.Header().Get("Location"))
	}
	cookies := rec.Result().Cookies()
	var session *http.Cookie
	for _, c := range cookies {
		if c.Name == cookieName {
			session = c
		}
	}
	if session == nil || session.Value == "" || !session.HttpOnly {
		t.Fatalf("session cookie = %#v", session)
	}
	rec = serveRequest(h, "GET", "/", nil, session)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<div id=\"app\">") {
		t.Fatalf("authed index = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/bootstrap", nil, session)
	if rec.Code != http.StatusOK {
		t.Fatalf("authed bootstrap = %d", rec.Code)
	}

	// Wrong password redirects with an error and does not authenticate.
	req = httptest.NewRequest("POST", "/login", strings.NewReader("user=admin&password=wrong"))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/login?error=1" {
		t.Fatalf("bad login = %d %q", rec.Code, rec.Header().Get("Location"))
	}

	// Logout clears the cookie.
	req = httptest.NewRequest("POST", "/logout", nil)
	req.AddCookie(session)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/login" {
		t.Fatalf("logout = %d %q", rec.Code, rec.Header().Get("Location"))
	}
	foundCleared := false
	for _, c := range rec.Result().Cookies() {
		if c.Name == cookieName && c.MaxAge < 0 {
			foundCleared = true
		}
	}
	if !foundCleared {
		t.Fatal("logout should expire session cookie")
	}
}

func TestAuthedCookieValidation(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), func(c *Config) { c.Secret = "s3cret" })
	cookie := sessionCookie(srv)
	req := httptest.NewRequest("GET", "/", nil)
	req.AddCookie(cookie)
	if !srv.authed(req) {
		t.Fatal("valid session should authenticate")
	}
	parts := strings.Split(cookie.Value, ".")
	req = httptest.NewRequest("GET", "/", nil)
	req.AddCookie(&http.Cookie{Name: cookieName, Value: parts[0] + ".tampered"})
	if srv.authed(req) {
		t.Fatal("tampered signature should fail")
	}
	// Expired payload with a valid signature.
	payload := base64.RawURLEncoding.EncodeToString([]byte("admin|1|nonce"))
	mac := hmac.New(sha256.New, []byte("s3cret"))
	_, _ = mac.Write([]byte(payload))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	req = httptest.NewRequest("GET", "/", nil)
	req.AddCookie(&http.Cookie{Name: cookieName, Value: payload + "." + sig})
	if srv.authed(req) {
		t.Fatal("expired session should fail")
	}
	// Valid signature for another user.
	other := base64.RawURLEncoding.EncodeToString([]byte("other|9999999999|nonce"))
	mac = hmac.New(sha256.New, []byte("s3cret"))
	_, _ = mac.Write([]byte(other))
	sig = base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	req = httptest.NewRequest("GET", "/", nil)
	req.AddCookie(&http.Cookie{Name: cookieName, Value: other + "." + sig})
	if srv.authed(req) {
		t.Fatal("wrong user should fail")
	}
	req = httptest.NewRequest("GET", "/", nil)
	req.AddCookie(&http.Cookie{Name: cookieName, Value: "malformed"})
	if srv.authed(req) {
		t.Fatal("malformed cookie should fail")
	}
}

func TestAllowLoginAndClientIP(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	for i := 0; i < maxLoginTry; i++ {
		if !srv.allowLogin("1.2.3.4") {
			t.Fatalf("attempt %d should be allowed", i)
		}
	}
	if srv.allowLogin("1.2.3.4") {
		t.Fatal("attempt over limit should be blocked")
	}
	if !srv.allowLogin("5.6.7.8") {
		t.Fatal("other ip should be allowed")
	}
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("X-Real-IP", "9.9.9.9")
	if got := clientIP(req); got != "9.9.9.9" {
		t.Fatalf("real ip = %q", got)
	}
	req = httptest.NewRequest("GET", "/", nil)
	req.Header.Set("X-Forwarded-For", "8.8.8.8, 1.1.1.1")
	if got := clientIP(req); got != "8.8.8.8" {
		t.Fatalf("forwarded ip = %q", got)
	}
	req = httptest.NewRequest("GET", "/", nil)
	req.RemoteAddr = "7.7.7.7:1234"
	if got := clientIP(req); got != "7.7.7.7" {
		t.Fatalf("remote ip = %q", got)
	}
	req.RemoteAddr = "unparsed"
	if got := clientIP(req); got != "unparsed" {
		t.Fatalf("raw ip = %q", got)
	}
}

func TestLightBootstrapTrimsPayload(t *testing.T) {
	ds := serverTestDataset()
	ds.MusicLibrary = []MusicTrack{{ID: "t1", Title: "Track"}}
	ds.Media = []MediaItem{{ID: "m1", Title: "Film"}}
	ds.Events = []LifeEvent{{ID: "e1", Title: "Event"}}
	ds.Books = append(ds.Books, Book{ID: "junk", Title: "IMG_1234", Author: "x"})
	ds.Books[0].Note = "secret note"
	ds.Books[0].Description = "long description"
	ds.Books[0].Annotations = []BookAnnotation{{Text: "quote"}}
	ds.Books[1].Author = "\ue000 Неизвестен"
	srv := newTestServer(t, ds, nil)

	light := srv.lightBootstrap()
	if light.MusicLibrary != nil || light.Media != nil || light.Events != nil {
		t.Fatalf("heavy collections not trimmed: music=%v media=%v events=%v", light.MusicLibrary != nil, light.Media != nil, light.Events != nil)
	}
	for _, b := range light.Books {
		if b.ID == "junk" {
			t.Fatal("junk book should be filtered")
		}
		if b.Note != "" || b.Description != "" || len(b.Annotations) != 0 {
			t.Fatalf("book details should be trimmed: %#v", b)
		}
	}
	if light.Books[1].Author != "" {
		t.Fatalf("unknown author not cleaned: %q", light.Books[1].Author)
	}
	for _, d := range light.Days {
		if d.NoteItems != nil || d.MessageItems != nil || d.PostItems != nil || d.VideoItems != nil || d.Transactions != nil {
			t.Fatalf("day details should be trimmed: %#v", d)
		}
	}
	if light.Days[0].Messages != 2 || light.Days[0].Photos[0].ID != testPhotoID {
		t.Fatalf("day summary lost: %#v", light.Days[0])
	}
	if light.ByDate != nil {
		t.Fatal("light bootstrap should not include ByDate")
	}
	// Cached until invalidated.
	if again := srv.lightBootstrap(); again != light {
		t.Fatal("expected cached light bootstrap")
	}
	srv.invalidateBootstrap()
	if again := srv.lightBootstrap(); again == light {
		t.Fatal("expected fresh bootstrap after invalidation")
	}
	empty := &Server{}
	if got := empty.lightBootstrap(); got == nil || len(got.Days) != 0 {
		t.Fatalf("nil dataset bootstrap = %#v", got)
	}
}

func TestPeriodAndDay(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	h := srv.Handler()
	c := sessionCookie(srv)

	rec := serveRequest(h, "GET", "/api/period?from=bad&to=2020-02-01", nil, c)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad period status = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/period?from=2020-01-01&to=2020-02-01", nil, c)
	if rec.Code != http.StatusOK {
		t.Fatalf("period status = %d", rec.Code)
	}
	out := decodeJSON[struct {
		From string `json:"from"`
		To   string `json:"to"`
		Days []Day  `json:"days"`
	}](t, rec.Body.Bytes())
	if len(out.Days) != 1 || out.Days[0].Date != "2020-01-02" {
		t.Fatalf("period = %#v", out)
	}

	rec = serveRequest(h, "GET", "/api/day/bad", nil, c)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad day status = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/day/2020-03-01", nil, c)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("missing day status = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/day/2020-01-02", nil, c)
	if rec.Code != http.StatusOK {
		t.Fatalf("day status = %d", rec.Code)
	}
	day := decodeJSON[Day](t, rec.Body.Bytes())
	if day.Date != "2020-01-02" || day.Spend != 100 {
		t.Fatalf("day = %#v", day)
	}

	rec = serveRequest(h, "GET", "/api/me", nil, c)
	if out := decodeJSON[map[string]string](t, rec.Body.Bytes()); out["user"] != "admin" {
		t.Fatalf("me = %#v", out)
	}
}

func TestPagesOpenAPIAndRobots(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()
	pages := map[string]string{
		"/":         "<div id=\"app\">",
		"/books":    "/assets/books.js",
		"/audio":    "/assets/audio.js",
		"/notes":    "/assets/notes.js",
		"/calendar": "/assets/calendar.js",
		"/events":   "/assets/events.js",
		"/films":    "/assets/films.js",
		"/blog":     "/assets/blog.js",
	}
	for path, marker := range pages {
		rec := serveRequest(h, "GET", path, nil)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), marker) {
			t.Errorf("%s = %d, marker %q present=%v", path, rec.Code, marker, strings.Contains(rec.Body.String(), marker))
		}
		if got := rec.Header().Get("Cache-Control"); got != "no-store" {
			t.Errorf("%s cache-control = %q", path, got)
		}
	}
	rec := serveRequest(h, "GET", "/api/openapi.json", nil)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "application/json; charset=utf-8" {
		t.Fatalf("openapi json = %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	rec = serveRequest(h, "GET", "/openapi.yaml", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "openapi:") {
		t.Fatalf("openapi yaml = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/robots.txt", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Allow: /pushkin/") {
		t.Fatalf("robots = %q", rec.Body.String())
	}
	rec = serveRequest(h, "GET", "/assets/app.js", nil)
	if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("asset = %d cache=%q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	rec = serveRequest(h, "GET", "/nope", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("unknown path = %d", rec.Code)
	}
}

func TestAssetFingerprintingAndCacheControl(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()
	rec := serveRequest(h, "GET", "/", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("index status = %d", rec.Code)
	}
	body := rec.Body.String()
	for _, name := range []string{"app.js", "style.css", "sheet.css", "theme.css"} {
		re := regexp.MustCompile(`/assets/` + regexp.QuoteMeta(name) + `\?v=([0-9a-f]{12})`)
		m := re.FindStringSubmatch(body)
		if len(m) != 2 {
			t.Fatalf("index does not reference fingerprinted %s", name)
		}
		if srv.assetHashes[name] != m[1] {
			t.Fatalf("%s hash = %q, html = %q", name, srv.assetHashes[name], m[1])
		}
		fresh := serveRequest(h, "GET", "/assets/"+name+"?v="+m[1], nil)
		if fresh.Code != http.StatusOK || fresh.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" {
			t.Fatalf("fingerprinted %s = %d cache=%q", name, fresh.Code, fresh.Header().Get("Cache-Control"))
		}
		stale := serveRequest(h, "GET", "/assets/"+name+"?v=deadbeef0000", nil)
		if stale.Code != http.StatusOK || stale.Header().Get("Cache-Control") != "no-cache" {
			t.Fatalf("stale %s = %d cache=%q", name, stale.Code, stale.Header().Get("Cache-Control"))
		}
	}
	if strings.Contains(body, "?v=133") || strings.Contains(body, "?v=120") {
		t.Fatal("hand-written asset version survived fingerprinting")
	}
	for _, marker := range []string{"/assets/vendor/maplibre-gl.css?v=", "/assets/vendor/maplibre-gl.js?v=", "/assets/login.js?v="} {
		if marker == "/assets/login.js?v=" {
			login := serveRequest(h, "GET", "/login", nil)
			if !strings.Contains(login.Body.String(), marker) {
				t.Fatal("login page asset is not fingerprinted")
			}
			continue
		}
		if !strings.Contains(body, marker) {
			t.Fatalf("index missing %s", marker)
		}
	}
}

func TestCleanBookAuthorAndJunkTitles(t *testing.T) {
	authorCases := map[string]string{
		"  Author  ":              "Author",
		"\ue000\ue001 Неизвестен": "",
		"unknown author":          "",
		"Unknown":                 "",
		"автор неизвестен":        "",
		"без автора":              "",
		"n/a":                     "",
		"—":                       "",
		"Достоевский":             "Достоевский",
	}
	for in, want := range authorCases {
		if got := cleanBookAuthor(in); got != want {
			t.Errorf("cleanBookAuthor(%q) = %q, want %q", in, got, want)
		}
	}
	junkCases := map[string]bool{
		"":                         true,
		"x":                        true,
		"YouTube video":            true,
		"IMG_1234":                 true,
		"Boarding pass Moscow":     true,
		"Посадочный талон":         true,
		"e-ticket":                 true,
		"QR code":                  true,
		"a1b2c3d4e5f6":             true,
		"0123456789abcdef12345678": true,
		"Brzozowski":               false,
		"Преступление и наказание": false,
		"1984": false,
	}
	for in, want := range junkCases {
		if got := isJunkBookTitle(in); got != want {
			t.Errorf("isJunkBookTitle(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestBooksList(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/books", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	out := decodeJSON[bookListResponse](t, rec.Body.Bytes())
	if len(out.Books) != 3 {
		t.Fatalf("books = %d, want 3 (junk filtered)", len(out.Books))
	}
	if out.Meta["total"].(float64) != 3 || out.Meta["annotations"].(float64) != 2 {
		t.Fatalf("meta = %#v", out.Meta)
	}
	if out.Meta["read"].(float64) != 1 || out.Meta["reading"].(float64) != 1 || out.Meta["unread"].(float64) != 1 {
		t.Fatalf("counts = %#v", out.Meta)
	}
	if len(out.Years) != 3 || out.Years[0]["year"] != "2021" {
		t.Fatalf("years = %#v", out.Years)
	}
	for _, b := range out.Books {
		if b.ID == "b2" && b.Author != "" {
			t.Fatalf("unknown author not cleaned: %q", b.Author)
		}
	}

	rec = serveRequest(h, "GET", "/api/books?q=special+annotation", nil)
	out = decodeJSON[bookListResponse](t, rec.Body.Bytes())
	if len(out.Books) != 1 || out.Books[0].ID != "b4" {
		t.Fatalf("annotation search = %#v", out.Books)
	}
	rec = serveRequest(h, "GET", "/api/books?status=read", nil)
	out = decodeJSON[bookListResponse](t, rec.Body.Bytes())
	if len(out.Books) != 1 || out.Books[0].ID != "b1" || out.Meta["shown"].(float64) != 1 {
		t.Fatalf("status filter = %#v meta=%#v", out.Books, out.Meta)
	}
	rec = serveRequest(h, "GET", "/api/books?q=alpha&status=unread", nil)
	out = decodeJSON[bookListResponse](t, rec.Body.Bytes())
	if len(out.Books) != 0 {
		t.Fatalf("combined filter = %#v", out.Books)
	}
}

func TestMediaAndEventsList(t *testing.T) {
	ds := serverTestDataset()
	ds.Media = []MediaItem{{ID: "z", Title: "Zed", Date: "2020-01-01"}, {ID: "a", Title: "A", Date: "2019-01-01"}}
	ds.Meta.MediaTotal = 2
	ds.Events = []LifeEvent{
		{ID: "e2", Date: "2021-01-01", Title: "Beta"},
		{ID: "e1", Date: "2020-01-01", Title: "Zeta"},
		{ID: "e3", Date: "2020-01-01", Title: "Alpha"},
	}
	srv := newTestServer(t, ds, nil)
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/media", nil)
	out := decodeJSON[struct {
		Items []MediaItem `json:"items"`
		Meta  Meta        `json:"meta"`
	}](t, rec.Body.Bytes())
	if len(out.Items) != 2 || out.Items[0].ID != "z" || out.Meta.MediaTotal != 2 {
		t.Fatalf("media = %#v", out)
	}
	rec = serveRequest(h, "GET", "/api/events", nil)
	events := decodeJSON[struct {
		Items []LifeEvent `json:"items"`
	}](t, rec.Body.Bytes())
	if len(events.Items) != 3 || events.Items[0].ID != "e3" || events.Items[1].ID != "e1" || events.Items[2].ID != "e2" {
		t.Fatalf("event order = %#v", events.Items)
	}
}

func TestFavoriteValidation(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()
	cases := []struct {
		method, path, body string
		status             int
	}{
		{"POST", "/api/favorite/bogus/x", `{"favorite":true}`, http.StatusBadRequest},
		{"POST", "/api/favorite/media/x", `{"favorite":true}`, http.StatusServiceUnavailable},
	}
	for _, tc := range cases {
		rec := serveRequest(h, tc.method, tc.path, strings.NewReader(tc.body))
		if rec.Code != tc.status {
			t.Errorf("%s %s = %d, want %d", tc.method, tc.path, rec.Code, tc.status)
		}
	}
	req := httptest.NewRequest("POST", "/api/favorite/media/", strings.NewReader(`{"favorite":true}`))
	req.SetPathValue("kind", "media")
	req.SetPathValue("id", "")
	rec := httptest.NewRecorder()
	srv.handleFavorite(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("empty favorite id = %d", rec.Code)
	}
}

func TestNotesFallbackAndHelpers(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/notes", nil)
	out := decodeJSON[struct {
		Notes   []Note `json:"notes"`
		HasMore bool   `json:"hasMore"`
		Offset  int    `json:"offset"`
	}](t, rec.Body.Bytes())
	if len(out.Notes) != 2 || out.Notes[0].ID != "n2" || out.Notes[1].ID != "n1" {
		t.Fatalf("notes = %#v", out)
	}
	rec = serveRequest(h, "GET", "/api/notes?folder=Personal", nil)
	folderOut := decodeJSON[struct {
		Notes []Note `json:"notes"`
	}](t, rec.Body.Bytes())
	if len(folderOut.Notes) != 1 || folderOut.Notes[0].ID != "n1" {
		t.Fatalf("folder notes = %#v", folderOut.Notes)
	}
	rec = serveRequest(h, "GET", "/api/notes?q=alpha&limit=1&offset=0", nil)
	queryOut := decodeJSON[struct {
		Notes   []Note `json:"notes"`
		HasMore bool   `json:"hasMore"`
	}](t, rec.Body.Bytes())
	if len(queryOut.Notes) != 1 || queryOut.Notes[0].ID != "n1" || queryOut.HasMore {
		t.Fatalf("query notes = %#v", queryOut)
	}
	rec = serveRequest(h, "GET", "/api/notes/folders", nil)
	folders := decodeJSON[struct {
		Folders []map[string]any `json:"folders"`
	}](t, rec.Body.Bytes())
	if len(folders.Folders) != 2 || folders.Folders[0]["name"] != "Personal" || folders.Folders[1]["name"] != "Work" {
		t.Fatalf("folders = %#v", folders.Folders)
	}
	rec = serveRequest(h, "GET", "/api/notes/n1", nil)
	if rec.Code != http.StatusOK || decodeJSON[Note](t, rec.Body.Bytes()).ID != "n1" {
		t.Fatalf("note detail = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/notes/missing", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("missing note = %d", rec.Code)
	}
	rec = serveRequest(h, "POST", "/api/notes", strings.NewReader(`{}`))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("note create without store = %d", rec.Code)
	}
	rec = serveRequest(h, "PATCH", "/api/notes/n1", strings.NewReader(`{}`))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("note update without store = %d", rec.Code)
	}
	rec = serveRequest(h, "DELETE", "/api/notes/n1", nil)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("note delete without store = %d", rec.Code)
	}

	// noteFromRequest validation.
	req := httptest.NewRequest("POST", "/api/notes", strings.NewReader(`{"date":"2020-01-01","title":"  ","text":"Body","tags":[" a ","","b"],"folder":"  F  "}`))
	n, err := srv.noteFromRequest(req, "id1")
	if err != nil {
		t.Fatal(err)
	}
	if n.Time != "12:00" || n.Title != "Заметка" || n.Folder != "F" || len(n.Tags) != 2 || n.Tags[0] != "a" || n.Source != "user" {
		t.Fatalf("note = %#v", n)
	}
	if n.Created != "2020-01-01T12:00:00Z" {
		t.Fatalf("created = %q", n.Created)
	}
	for _, body := range []string{`{`, `{"date":"bad"}`, `{"date":"2020-01-01","time":"25:99"}`} {
		_, err := srv.noteFromRequest(httptest.NewRequest("POST", "/", strings.NewReader(body)), "id1")
		if err == nil {
			t.Errorf("body %s should fail", body)
		}
	}
	manyTags := make([]string, 30)
	for i := range manyTags {
		manyTags[i] = fmt.Sprintf("t%d", i)
	}
	body := `{"date":"2020-01-01","tags":["` + strings.Join(manyTags, `","`) + `"]}`
	n, err = srv.noteFromRequest(httptest.NewRequest("POST", "/", strings.NewReader(body)), "id1")
	if err != nil || len(n.Tags) != 20 {
		t.Fatalf("tag limit: err=%v tags=%d", err, len(n.Tags))
	}

	// upsertNote and removeNote keep day metadata consistent.
	srv.upsertNote(Note{ID: "new", Created: "2020-03-04T10:00:00Z", Title: "New"})
	if d := srv.ds.ByDate["2020-03-04"]; d == nil || d.Notes != 1 || !contains(d.Prov, "notes") {
		t.Fatalf("new day note = %#v", d)
	}
	before := srv.ds.Meta.NotesTotal
	srv.upsertNote(Note{ID: "new", Created: "2020-03-04T10:00:00Z", Title: "Updated"})
	if srv.ds.Meta.NotesTotal != before || srv.ds.ByDate["2020-03-04"].NoteItems[0].Title != "Updated" {
		t.Fatalf("updated note = %#v total=%d before=%d", srv.ds.ByDate["2020-03-04"].NoteItems, srv.ds.Meta.NotesTotal, before)
	}
	srv.removeNote("new", "2020-03-04")
	if srv.ds.ByDate["2020-03-04"].Notes != 0 || srv.ds.Meta.NotesTotal != before-1 {
		t.Fatalf("removed note count=%d total=%d", srv.ds.ByDate["2020-03-04"].Notes, srv.ds.Meta.NotesTotal)
	}
	srv.removeNote("missing", "2020-03-04")
	// Applying a place without a store is rejected.
	rec = serveRequest(h, "POST", "/api/places/apply", strings.NewReader(`{}`))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("place apply without store = %d", rec.Code)
	}
}

func TestThreadAndPerson(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/thread?date=bad&thread=t1", nil)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad thread = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/thread?date=2020-01-02&thread=t1", nil)
	out := decodeJSON[struct {
		Messages []Message `json:"messages"`
	}](t, rec.Body.Bytes())
	if len(out.Messages) != 1 || out.Messages[0].ID != "msg1" {
		t.Fatalf("thread messages = %#v", out.Messages)
	}
	rec = serveRequest(h, "GET", "/api/thread?date=2020-01-02&thread=t1&platform=telegram", nil)
	out = decodeJSON[struct {
		Messages []Message `json:"messages"`
	}](t, rec.Body.Bytes())
	if len(out.Messages) != 0 {
		t.Fatalf("telegram thread = %#v", out.Messages)
	}

	if !personHasMessage(&srv.ds.People[0], Message{Platform: "vk", Thread: "t1"}) {
		t.Fatal("vk thread identity should match")
	}
	if !personHasMessage(&srv.ds.People[0], Message{Platform: "telegram", Thread: "tg1", Person: "Anna"}) {
		t.Fatal("telegram identity should match")
	}
	if personHasMessage(&srv.ds.People[0], Message{Platform: "vk", Thread: "other"}) {
		t.Fatal("unrelated thread should not match")
	}

	rec = serveRequest(h, "GET", "/api/person/", nil)
	if rec.Code != http.StatusNotFound && rec.Code != http.StatusBadRequest {
		// The mux pattern requires a non-empty id; a request to /api/person/ is unmatched.
		t.Fatalf("empty person = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/person/missing", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("missing person = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/person/p1", nil)
	person := decodeJSON[struct {
		Person   Person    `json:"person"`
		Messages []Message `json:"messages"`
	}](t, rec.Body.Bytes())
	if person.Person.Name != "Stas" || len(person.Messages) != 2 {
		t.Fatalf("person = %#v", person)
	}
	// Direct validation for a bad id length.
	req := httptest.NewRequest("GET", "/api/person/x", nil)
	req.SetPathValue("id", strings.Repeat("x", 101))
	rec = httptest.NewRecorder()
	srv.handlePerson(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("long person id = %d", rec.Code)
	}
	if got := personSnippet(&Person{}); got != "нет данных" {
		t.Fatalf("empty snippet = %q", got)
	}
	if got := personSnippet(&srv.ds.People[0]); !strings.Contains(got, "VK 1") || !strings.Contains(got, "2001–2020") {
		t.Fatalf("person snippet = %q", got)
	}
}

func TestSearchHelpersAndEndpoint(t *testing.T) {
	if !startsWord("Стас пришёл", "стас") {
		t.Fatal("should match at word start")
	}
	if startsWord("Анастасия", "стас") {
		t.Fatal("should not match inside a word")
	}
	if !startsWord("hello, world", "world") {
		t.Fatal("punctuation should start a word")
	}
	if startsWord("hello_world", "world") {
		t.Fatal("underscore is part of a word")
	}
	if startsWord("abc", "") != true || startsWord("abc", "zzz") {
		t.Fatal("empty token matches, missing token does not")
	}
	if !matchesWords("hello world", []string{"hello", "wor"}) || matchesWords("hello world", []string{"hello", "x"}) {
		t.Fatal("multi token matching")
	}
	if !personMatches(&Person{Name: "Anastasia", Aliases: []string{"Настя"}}, []string{"наст"}) {
		t.Fatal("alias should match")
	}
	if snippetAround("short text", "text") != "short text" {
		t.Fatal("short snippet should be unchanged")
	}
	long := strings.Repeat("a", 300) + "needle" + strings.Repeat("b", 300)
	got := snippetAround(long, "needle")
	if !strings.Contains(got, "needle") || !strings.HasPrefix(got, "…") || !strings.HasSuffix(got, "…") {
		t.Fatalf("snippet = %q", got)
	}

	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()
	rec := serveRequest(h, "GET", "/api/search?q=a", nil)
	if out := decodeJSON[map[string]any](t, rec.Body.Bytes()); len(out["results"].([]any)) != 0 {
		t.Fatalf("short query = %#v", out)
	}
	rec = serveRequest(h, "GET", "/api/search?q=alpha", nil)
	out := decodeJSON[struct {
		Results []searchResult `json:"results"`
		Count   int            `json:"count"`
		Query   string         `json:"query"`
	}](t, rec.Body.Bytes())
	if out.Query != "alpha" || out.Count == 0 || len(out.Results) == 0 {
		t.Fatalf("alpha search = %#v", out)
	}
	kinds := map[string]bool{}
	for _, r := range out.Results {
		kinds[r.Kind] = true
	}
	if !kinds["book"] || !kinds["note"] {
		t.Fatalf("alpha kinds = %#v", kinds)
	}
	type searchOnly struct {
		Results []searchResult `json:"results"`
	}
	rec = serveRequest(h, "GET", "/api/search?q=Stas", nil)
	personOut := decodeJSON[searchOnly](t, rec.Body.Bytes())
	if len(personOut.Results) == 0 || personOut.Results[0].Kind != "person" {
		t.Fatalf("person search = %#v", personOut.Results)
	}
	rec = serveRequest(h, "GET", "/api/search?q=Anastasia", nil)
	wordOut := decodeJSON[searchOnly](t, rec.Body.Bytes())
	if len(wordOut.Results) != 1 || wordOut.Results[0].ID != "p2" {
		t.Fatalf("word boundary search = %#v", wordOut.Results)
	}
	rec = serveRequest(h, "GET", "/api/search?q=2020", nil)
	yearOut := decodeJSON[searchOnly](t, rec.Body.Bytes())
	if len(yearOut.Results) == 0 || yearOut.Results[0].Kind != "year" || yearOut.Results[0].URL != "/?year=2020" {
		t.Fatalf("year search = %#v", yearOut.Results)
	}
	for _, tc := range []struct {
		q, kind, wantKind string
	}{
		{"Song", "music", "music"},
		{"Lunch", "transactions", "transaction"},
		{"Meeting", "messages", "message"},
		{"Travel", "blogs", "post"},
		{"Video", "youtube", "video"},
		{"Alpha", "notes", "note"},
		{"Alpha", "books", "book"},
	} {
		rec = serveRequest(h, "GET", "/api/search?q="+tc.q+"&kind="+tc.kind, nil)
		res := decodeJSON[struct {
			Results []searchResult `json:"results"`
		}](t, rec.Body.Bytes())
		found := false
		for _, r := range res.Results {
			if r.Kind == tc.wantKind {
				found = true
			}
		}
		if !found {
			t.Errorf("search %q kind %s: want %s in %#v", tc.q, tc.kind, tc.wantKind, res.Results)
		}
	}
	rec = serveRequest(h, "GET", "/api/search?q=Alpha&limit=1", nil)
	limitOut := decodeJSON[struct {
		Count int `json:"count"`
	}](t, rec.Body.Bytes())
	if limitOut.Count != 1 {
		t.Fatalf("limit search count = %d", limitOut.Count)
	}
	rec = serveRequest(h, "GET", "/api/search?q=Alpha&from=2021-01-01", nil)
	rangeOut := decodeJSON[searchOnly](t, rec.Body.Bytes())
	for _, r := range rangeOut.Results {
		if r.Date != "" && r.Date < "2021-01-01" {
			t.Errorf("range leak: %#v", r)
		}
	}
}

func TestBlogListAndEvents(t *testing.T) {
	ds := serverTestDataset()
	ds.Days[0].PostItems = append(ds.Days[0].PostItems,
		Post{ID: "vk1", Platform: "vk", Kind: "post", Author: "Owner", Title: "VK", Text: "one two three four five", Date: "2020-01-02", Time: "10:00"},
		Post{ID: "vk2", Platform: "vk", Kind: "post", Author: "Owner", Title: "Short", Text: "too short", Date: "2020-01-02"},
		Post{ID: "vk3", Platform: "vk", Kind: "comment", Author: "Owner", Text: "one two three four five", Date: "2020-01-02"},
		Post{ID: "dup", Platform: "telegram", Author: "Owner", Chat: "Travel", Text: "duplicate", Date: "2020-01-02"},
	)
	ds.Days[1].PostItems = append(ds.Days[1].PostItems,
		Post{ID: "dup", Platform: "telegram", Author: "Owner", Chat: "Travel", Text: "duplicate", Date: "2020-02-03"},
		Post{ID: "tg2", Platform: "telegram", Author: "Author", Chat: "News", Text: "telegram post", Date: "2020-02-03", Time: "09:00"},
	)
	srv := newTestServer(t, ds, func(c *Config) {
		c.OwnerName = "Owner"
		c.BlogChats = "Travel | News | "
	})
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/blog", nil)
	out := decodeJSON[struct {
		Posts []Post `json:"posts"`
		Meta  struct {
			Total         int            `json:"total"`
			ByPlatform    map[string]int `json:"by_platform"`
			Authors       map[string]int `json:"authors"`
			TelegramChats []struct {
				Title string `json:"title"`
				Count int    `json:"count"`
			} `json:"telegram_chats"`
			DefaultChats []string `json:"default_chats"`
		} `json:"meta"`
	}](t, rec.Body.Bytes())
	if out.Meta.Total != 4 {
		t.Fatalf("blog total = %d posts=%#v", out.Meta.Total, out.Posts)
	}
	seen := map[string]bool{}
	for _, p := range out.Posts {
		if p.ID == "vk2" || p.ID == "vk3" {
			t.Errorf("hidden post leaked: %#v", p)
		}
		if seen[p.ID] {
			t.Errorf("duplicate post leaked: %s", p.ID)
		}
		seen[p.ID] = true
		if p.Date == "" {
			t.Errorf("post missing date: %#v", p)
		}
	}
	if out.Posts[0].Date != "2020-02-03" {
		t.Fatalf("posts not sorted desc: %#v", out.Posts)
	}
	if out.Meta.ByPlatform["telegram"] != 3 || out.Meta.ByPlatform["vk"] != 1 {
		t.Fatalf("platform counts = %#v", out.Meta.ByPlatform)
	}
	if len(out.Meta.TelegramChats) != 2 || out.Meta.TelegramChats[0].Title != "News" {
		t.Fatalf("telegram chats = %#v", out.Meta.TelegramChats)
	}
	if len(out.Meta.DefaultChats) != 2 || out.Meta.DefaultChats[0] != "Travel" {
		t.Fatalf("default chats = %#v", out.Meta.DefaultChats)
	}
	// filterBlogPosts directly updates counts.
	other := newDatasetWithDays(Day{Date: "2020-01-01", PostItems: []Post{
		{ID: "a", Platform: "wordpress", Text: "keep"},
		{ID: "b", Platform: "vk", Author: "Owner", Text: "one two three four five"},
		{ID: "c", Platform: "vk", Author: "Stranger", Text: "one two three four five"},
	}})
	filterBlogPosts(other, "Owner")
	if other.Days[0].Posts != 2 || len(other.Days[0].PostItems) != 2 {
		t.Fatalf("filtered posts = %#v", other.Days[0].PostItems)
	}
	if ownerPost(Post{Platform: "wordpress"}, "") != true || ownerPost(Post{Author: " x "}, "X") != true || ownerPost(Post{Author: "y"}, "X") != false {
		t.Fatal("ownerPost rules")
	}
}

func TestPhotoCacheAndPeople(t *testing.T) {
	ds := serverTestDataset()
	var hits int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		if r.Header.Get("x-api-key") != "immich-key" {
			t.Errorf("immich key header = %q", r.Header.Get("x-api-key"))
		}
		if strings.HasSuffix(r.URL.Path, "/people") {
			t.Errorf("unexpected people path: %s", r.URL.Path)
		}
		if strings.HasSuffix(r.URL.Path, "/thumbnail") {
			w.Header().Set("Content-Type", "image/jpeg")
			_, _ = w.Write([]byte("jpeg-bytes"))
			return
		}
		if strings.Contains(r.URL.Path, "/assets/"+testPhotoID) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"people":[{"name":" Anna "},{"name":"Anna"},{"name":""},{"name":"Stas"}]}`)
			return
		}
		http.NotFound(w, r)
	}))
	defer upstream.Close()

	srv := newTestServer(t, ds, func(c *Config) {
		c.ImmichURL = upstream.URL
		c.ImmichKey = "immich-key"
	})
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/photo/bad", nil)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad photo id = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/photo/"+testPhotoID, nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "jpeg-bytes" {
		t.Fatalf("photo = %d %q", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Content-Type") != "image/jpeg" || rec.Header().Get("Cache-Control") != "private, max-age=31536000, immutable" {
		t.Fatalf("photo headers = %#v", rec.Header())
	}
	// Second request comes from the local cache.
	rec = serveRequest(h, "GET", "/api/photo/"+testPhotoID, nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "jpeg-bytes" {
		t.Fatalf("cached photo = %d", rec.Code)
	}
	if got := atomic.LoadInt32(&hits); got != 1 {
		t.Fatalf("upstream hits = %d, want 1", got)
	}
	if ct := readContentType(filepath.Join(srv.cfg.CacheDir, testPhotoID+"_thumbnail.jpg.ct"), ""); ct != "image/jpeg" {
		t.Fatalf("content type file = %q", ct)
	}

	rec = serveRequest(h, "GET", "/api/photo/"+testPhotoID+"/people", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("people = %d", rec.Code)
	}
	people := decodeJSON[struct {
		Names []string `json:"names"`
	}](t, rec.Body.Bytes())
	if len(people.Names) != 2 || people.Names[0] != "Anna" || people.Names[1] != "Stas" {
		t.Fatalf("people names = %#v", people.Names)
	}
	rec = serveRequest(h, "GET", "/api/photo/bad/people", nil)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad people id = %d", rec.Code)
	}
}

func TestPhotoUpstreamErrors(t *testing.T) {
	failServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "nope", http.StatusInternalServerError)
	}))
	defer failServer.Close()
	srv := newTestServer(t, serverTestDataset(), func(c *Config) {
		c.ImmichURL = failServer.URL
		c.ImmichKey = "key"
	})
	srv.public = true
	h := srv.Handler()
	rec := serveRequest(h, "GET", "/api/photo/"+testPhotoID, nil)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("upstream failure = %d", rec.Code)
	}
	rec = serveRequest(h, "GET", "/api/photo/"+testPhotoID+"/people", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("people upstream failure = %d", rec.Code)
	}
	if names := decodeJSON[struct {
		Names []string `json:"names"`
	}](t, rec.Body.Bytes()).Names; len(names) != 0 {
		t.Fatalf("names on failure = %#v", names)
	}

	noKey := newTestServer(t, serverTestDataset(), nil)
	noKey.public = true
	rec = serveRequest(noKey.Handler(), "GET", "/api/photo/"+testPhotoID, nil)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("no key = %d", rec.Code)
	}
	rec = serveRequest(noKey.Handler(), "GET", "/api/photo/"+testPhotoID+"/people", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("no key people = %d", rec.Code)
	}
}

func TestCoverAndPhotoFileHandlers(t *testing.T) {
	ds := serverTestDataset()
	ds.Books[0].CoverFile = "cover.jpg"
	ds.Media = []MediaItem{{ID: "film1", Title: "Film", CoverFile: "film.jpg"}, {ID: "bad", CoverFile: "../secret.jpg"}}
	srv := newTestServer(t, ds, nil)
	srv.public = true
	// Write fixture files into the configured directories.
	for _, pair := range []struct{ dir, name, body string }{
		{srv.cfg.BookCoverDir, "cover.jpg", "book-cover"},
		{srv.cfg.MediaCoverDir, "film.jpg", "media-cover"},
		{srv.cfg.EventPhotoDir, "event.jpg", "event-photo"},
		{srv.cfg.PostPhotoDir, "post.jpg", "post-photo"},
	} {
		if err := os.WriteFile(filepath.Join(pair.dir, pair.name), []byte(pair.body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	h := srv.Handler()
	cases := []struct {
		path, body string
	}{
		{"/api/books/cover/b1", "book-cover"},
		{"/api/media/cover/film1", "media-cover"},
		{"/api/event-photo/event.jpg", "event-photo"},
		{"/api/post-photo/post.jpg", "post-photo"},
	}
	for _, tc := range cases {
		rec := serveRequest(h, "GET", tc.path, nil)
		if rec.Code != http.StatusOK || rec.Body.String() != tc.body {
			t.Errorf("%s = %d %q", tc.path, rec.Code, rec.Body.String())
		}
	}
	for _, path := range []string{
		"/api/books/cover/missing",
		"/api/books/cover/b2",
		"/api/media/cover/bad",
		"/api/media/cover/missing",
		"/api/event-photo/missing.jpg",
		"/api/post-photo/missing.jpg",
	} {
		rec := serveRequest(h, "GET", path, nil)
		if rec.Code != http.StatusNotFound {
			t.Errorf("%s = %d, want 404", path, rec.Code)
		}
	}
	req := httptest.NewRequest("GET", "/api/event-photo/..", nil)
	req.SetPathValue("file", "..")
	rec := httptest.NewRecorder()
	srv.handleEventPhoto(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Errorf("traversal event photo = %d, want 404", rec.Code)
	}
}

func TestReadContentTypeDetectsFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "image.jpg")
	if err := os.WriteFile(path, []byte("\x89PNG\r\n\x1a\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if ct := readContentType(filepath.Join(dir, "missing.ct"), path); !strings.HasPrefix(ct, "image/png") {
		t.Fatalf("detected content type = %q", ct)
	}
	if ct := readContentType(filepath.Join(dir, "missing.ct"), filepath.Join(dir, "missing.jpg")); ct != "image/jpeg" {
		t.Fatalf("fallback content type = %q", ct)
	}
	rec := httptest.NewRecorder()
	serveFileWithCache(rec, filepath.Join(dir, "missing.jpg"), 1, "image/jpeg")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("missing serve file = %d", rec.Code)
	}
}
