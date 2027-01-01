package main

import (
	"context"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"html"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

//go:embed web
var embedded embed.FS

func init() {
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
}

func main() {
	var (
		addr               = flag.String("addr", envOr("LIFE_ADDR", "127.0.0.1:18080"), "listen address")
		dataPath           = flag.String("data", envOr("LIFE_DATA", "data/demo.json"), "timeline json")
		cacheDir           = flag.String("cache", envOr("LIFE_CACHE", "data/cache/photos"), "photo cache")
		bookCovers         = flag.String("book-covers", envOr("LIFE_BOOK_COVERS", "data/book_covers"), "book cover directory")
		postPhotos         = flag.String("post-photos", envOr("LIFE_POST_PHOTOS", "data/post_photos"), "post photo directory")
		eventPhotos        = flag.String("event-photos", envOr("LIFE_EVENT_PHOTOS", "data/event_photos"), "event photo directory")
		mediaCovers        = flag.String("media-covers", envOr("LIFE_MEDIA_COVERS", "data/media_covers"), "film and series cover directory")
		ownerName          = flag.String("owner-name", envOr("LIFE_OWNER_NAME", ""), "owner name used to filter the VK wall")
		blogChats          = flag.String("blog-telegram-chats", envOr("LIFE_BLOG_TELEGRAM_CHATS", ""), "default Telegram chats shown in the blog, separated by |")
		immichURL          = flag.String("immich-url", envOr("IMMICH_URL", "http://127.0.0.1:2283"), "immich base url")
		demoData           = flag.String("demo-data", envOr("LIFE_DEMO_DATA", "examples/pushkin/pushkin.json"), "optional public Pushkin demo dataset")
		demoDataEN         = flag.String("demo-data-en", envOr("LIFE_DEMO_DATA_EN", "examples/pushkin/pushkin.en.json"), "optional English Pushkin demo dataset")
		demoEinsteinData   = flag.String("demo-einstein-data", envOr("LIFE_DEMO_EINSTEIN_DATA", "web/einstein/data/einstein.json"), "optional Einstein demo dataset")
		demoEinsteinDataEN = flag.String("demo-einstein-data-en", envOr("LIFE_DEMO_EINSTEIN_DATA_EN", "web/einstein/data/einstein.en.json"), "optional English Einstein demo dataset")
		dbImport           = flag.Bool("db-import", false, "import the JSON dataset into PostgreSQL and exit")
		importPosts        = flag.String("import-posts", "", "import blog posts JSON into PostgreSQL and exit")
	)
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	user := envOr("LIFE_USER", "admin")
	pass := os.Getenv("LIFE_PASSWORD")
	if pass == "" {
		logger.Error("LIFE_PASSWORD is empty; refusing to start")
		os.Exit(1)
	}
	secret := os.Getenv("LIFE_SECRET")
	if secret == "" {
		secret = randHex(32)
		logger.Warn("LIFE_SECRET is empty; using an ephemeral secret (sessions reset on restart)")
	}
	secureCookie := strings.ToLower(envOr("LIFE_COOKIE_SECURE", "true")) != "false"

	dbURL := os.Getenv("DATABASE_URL")
	var ds *Dataset
	var store *Store
	if dbURL != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		st, err := OpenStore(ctx, dbURL)
		cancel()
		if err != nil {
			logger.Error("open postgres failed", "err", err)
			os.Exit(1)
		}
		store = st
		defer store.Close()

		if *importPosts != "" {
			raw, err := os.ReadFile(*importPosts)
			if err != nil {
				logger.Error("read posts failed", "path", *importPosts, "err", err)
				os.Exit(1)
			}
			var file struct {
				Posts []Post `json:"posts"`
			}
			if err := json.Unmarshal(raw, &file); err != nil {
				logger.Error("parse posts failed", "path", *importPosts, "err", err)
				os.Exit(1)
			}
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
			n, err := store.UpsertPosts(ctx, file.Posts)
			cancel()
			if err != nil {
				logger.Error("import posts failed", "err", err)
				os.Exit(1)
			}
			logger.Info("posts import done", "count", n)
			return
		}

		if *dbImport {
			d, err := LoadDataset(*dataPath)
			if err != nil {
				logger.Error("load dataset for import failed", "path", *dataPath, "err", err)
				os.Exit(1)
			}
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
			stats, err := st.Import(ctx, d)
			cancel()
			if err != nil {
				logger.Error("db import failed", "err", err)
				os.Exit(1)
			}
			logger.Info("db import done", "stats", stats)
			return
		}

		ctx, cancel = context.WithTimeout(context.Background(), 2*time.Minute)
		ds, err = st.Load(ctx)
		cancel()
		if err != nil {
			logger.Error("load from postgres failed", "err", err)
			os.Exit(1)
		}
		logger.Info("dataset loaded from postgres", "days", len(ds.Days))
	} else {
		var err error
		ds, err = LoadDataset(*dataPath)
		if err != nil {
			logger.Error("load dataset failed", "path", *dataPath, "err", err)
			os.Exit(1)
		}
	}

	webFS, err := fs.Sub(embedded, "web")
	if err != nil {
		logger.Error("web fs", "err", err)
		os.Exit(1)
	}

	cfg := Config{
		Addr:          *addr,
		DataPath:      *dataPath,
		CacheDir:      *cacheDir,
		BookCoverDir:  *bookCovers,
		PostPhotoDir:  *postPhotos,
		EventPhotoDir: *eventPhotos,
		MediaCoverDir: *mediaCovers,
		OwnerName:     *ownerName,
		BlogChats:     *blogChats,
		ImmichURL:     *immichURL,
		ImmichKey:     os.Getenv("IMMICH_API_KEY"),
		NavidromeURL:  strings.TrimRight(os.Getenv("NAVIDROME_URL"), "/"),
		NavidromeUser: os.Getenv("NAVIDROME_USER"),
		NavidromePass: os.Getenv("NAVIDROME_PASS"),
		User:          user,
		Password:      pass,
		Secret:        secret,
		CookieSecure:  secureCookie,
	}
	srv, err := NewServer(cfg, ds, store, webFS, logger)
	if err != nil {
		logger.Error("init server", "err", err)
		os.Exit(1)
	}

	pushkinSpec := buildDemoSpec("pushkin", "1799-06-06", *demoData, *demoDataEN, pushkinMetaRU, pushkinMetaEN, cfg, webFS, logger)
	einsteinSpec := buildDemoSpec("einstein", "1879-03-14", *demoEinsteinData, *demoEinsteinDataEN, einsteinMetaRU, einsteinMetaEN, cfg, webFS, logger)
	demos := map[string]*demoSpec{}
	if pushkinSpec != nil {
		demos["pushkin"] = pushkinSpec
	}
	if einsteinSpec != nil {
		demos["einstein"] = einsteinSpec
	}

	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           withDemo(srv.Handler(), demos, secureCookie, envOr("LIFE_PUSHKIN_HOST", "")),
		ReadHeaderTimeout: 15 * time.Second,
		IdleTimeout:       120 * time.Second,
		WriteTimeout:      120 * time.Second,
	}

	go func() {
		logger.Info("life is up",
			"addr", *addr,
			"days", len(ds.Days),
			"from", ds.Meta.MinDate,
			"to", ds.Meta.MaxDate,
			"data", *dataPath,
		)
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("listen failed", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	ctx, cancel := shutdownContext()
	defer cancel()
	_ = httpSrv.Shutdown(ctx)
	logger.Info("bye")
}

const demoCookieName = "life_demo"
const demoCookieMaxAge = 10 * 365 * 24 * 60 * 60

type demoMeta struct {
	Title       string
	Description string
	Image       string
	ImageAlt    string
	Canonical   string
	Locale      string
}

type demoSpec struct {
	Kind      string
	StartDate string
	MetaRU    demoMeta
	MetaEN    demoMeta
	Handlers  map[string]http.Handler
}

var pushkinMetaRU = demoMeta{
	Title:       "Пушкин. Карта жизни",
	Description: "27 событий, портреты, стихи, книги и путешествия Пушкина. Живое демо архива Life - La vida loca.",
	Image:       "/assets/demo-photos/share-pushkin-v2.jpg",
	ImageAlt:    "Портрет А. С. Пушкина работы Ореста Кипренского",
	Canonical:   "/pushkin/",
	Locale:      "ru_RU",
}

var pushkinMetaEN = demoMeta{
	Title:       "Pushkin. A Life in Maps",
	Description: "27 events, portraits, poems, books and travels of Pushkin. A live demo of the Life - La vida loca archive.",
	Image:       "/assets/demo-photos/share-pushkin-v2.jpg",
	ImageAlt:    "Portrait of Alexander Pushkin by Orest Kiprensky",
	Canonical:   "/pushkin/",
	Locale:      "en_US",
}

var einsteinMetaRU = demoMeta{
	Title:       "Эйнштейн. Карта жизни",
	Description: "44 события, открытия, встречи, теории и путешествия Эйнштейна. Живое демо архива Life - La vida loca.",
	Image:       "/assets/einstein-photos/share-einstein.jpg",
	ImageAlt:    "Портрет Альберта Эйнштейна",
	Canonical:   "/einstein/",
	Locale:      "ru_RU",
}

var einsteinMetaEN = demoMeta{
	Title:       "Einstein. A Life in Maps",
	Description: "44 events, discoveries, meetings, theories and travels of Einstein. A live demo of the Life - La vida loca archive.",
	Image:       "/assets/einstein-photos/share-einstein.jpg",
	ImageAlt:    "Portrait of Albert Einstein",
	Canonical:   "/einstein/",
	Locale:      "en_US",
}

func (s *demoSpec) meta(lang string) demoMeta {
	if lang == "en" {
		return s.MetaEN
	}
	return s.MetaRU
}

func (s *demoSpec) handler(lang string) http.Handler {
	if lang == "en" {
		if h := s.Handlers["en"]; h != nil {
			return h
		}
	}
	return s.Handlers["ru"]
}

func buildDemoSpec(kind, startDate, ruData, enData string, metaRU, metaEN demoMeta, cfg Config, webFS fs.FS, logger *slog.Logger) *demoSpec {
	spec := &demoSpec{
		Kind:      kind,
		StartDate: startDate,
		MetaRU:    metaRU,
		MetaEN:    metaEN,
		Handlers:  map[string]http.Handler{},
	}
	if ruData != "" {
		if srv := buildDemoServer(cfg, ruData, webFS, logger, metaRU); srv != nil {
			spec.Handlers["ru"] = srv.Handler()
		}
	}
	if enData != "" && enData != ruData {
		if srv := buildDemoServer(cfg, enData, webFS, logger, metaEN); srv != nil {
			spec.Handlers["en"] = srv.Handler()
		}
	}
	if len(spec.Handlers) == 0 {
		return nil
	}
	if spec.Handlers["en"] == nil {
		spec.Handlers["en"] = spec.Handlers["ru"]
	}
	if spec.Handlers["ru"] == nil {
		spec.Handlers["ru"] = spec.Handlers["en"]
	}
	return spec
}

func buildDemoServer(cfg Config, path string, webFS fs.FS, logger *slog.Logger, meta demoMeta) *Server {
	if path == "" {
		return nil
	}
	ds, err := LoadDataset(path)
	if err != nil {
		logger.Info("demo dataset not available", "path", path, "err", err)
		return nil
	}
	demoCfg := cfg
	demoCfg.DataPath = path
	demoCfg.User = "demo"
	demoCfg.Password = randHex(16)
	demoCfg.ImmichKey = ""
	demoCfg.NavidromeURL = ""
	demoCfg.NavidromeUser = ""
	demoCfg.NavidromePass = ""
	demoCfg.PostPhotoDir = "data/post_photos_demo"
	srv, err := NewServer(demoCfg, ds, nil, webFS, logger)
	if err != nil {
		logger.Warn("demo server disabled", "err", err)
		return nil
	}
	srv.public = true
	// The headless preview crawler follows the redirect into the real app,
	// so the app page itself must carry the demo's Open Graph metadata.
	srv.indexHTML = withDemoPreviewMeta(srv.indexHTML, meta)
	logger.Info("demo dataset loaded", "title", meta.Title, "path", path, "days", len(ds.Days))
	return srv
}

func demoKind(r *http.Request) string {
	c, err := r.Cookie(demoCookieName)
	if err != nil {
		return ""
	}
	return c.Value
}

func setDemoCookie(w http.ResponseWriter, kind string, on, secure bool) {
	c := &http.Cookie{
		Name:     demoCookieName,
		Value:    kind,
		Path:     "/",
		HttpOnly: false,
		SameSite: http.SameSiteLaxMode,
		Secure:   secure,
		MaxAge:   demoCookieMaxAge,
	}
	if !on {
		c.Value = ""
		c.MaxAge = -1
	}
	http.SetCookie(w, c)
}

func splitDemoPath(demos map[string]*demoSpec, p string) (string, string, bool) {
	for kind := range demos {
		if p == "/"+kind {
			return kind, "", true
		}
		if p == "/"+kind+"/" {
			return kind, "/", true
		}
		if strings.HasPrefix(p, "/"+kind+"/") {
			return kind, strings.TrimPrefix(p, "/"+kind), true
		}
	}
	return "", "", false
}

func withDemo(mainHandler http.Handler, demos map[string]*demoSpec, secure bool, pushkinHost string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A dedicated hostname gives Telegram a clean preview cache.
		if spec := demos["pushkin"]; spec != nil && pushkinHost != "" && r.Host == pushkinHost && (r.URL.Path == "/" || r.URL.Path == "") {
			if demoKind(r) == "pushkin" && r.URL.Query().Get("date") != "" {
				spec.handler(demoLang(r)).ServeHTTP(w, r)
				return
			}
			lang := demoLang(r)
			setDemoCookie(w, "pushkin", true, secure)
			setDemoLangCookie(w, lang, secure)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=300")
			base := requestBase(r)
			_, _ = w.Write(demoShareHTML(base, base+"/", spec.meta(lang), spec.StartDate, lang))
			return
		}
		if kind, rest, ok := splitDemoPath(demos, r.URL.Path); ok {
			spec := demos[kind]
			lang := demoLang(r)
			switch rest {
			case "", "/":
				if isSocialBot(r.UserAgent()) {
					w.Header().Set("Content-Type", "text/html; charset=utf-8")
					w.Header().Set("Cache-Control", "public, max-age=300")
					base := requestBase(r)
					_, _ = w.Write(demoShareHTML(base, base+"/"+kind+"/", spec.meta(lang), spec.StartDate, lang))
					return
				}
				setDemoCookie(w, kind, true, secure)
				setDemoLangCookie(w, lang, secure)
				http.Redirect(w, r, "/?date="+spec.StartDate+"&zoom=life&play=1", http.StatusSeeOther)
				return
			case "/share", "/share/":
				setDemoCookie(w, kind, true, secure)
				setDemoLangCookie(w, lang, secure)
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				w.Header().Set("Cache-Control", "public, max-age=300")
				base := requestBase(r)
				_, _ = w.Write(demoShareHTML(base, base+"/"+kind+"/share/", spec.meta(lang), spec.StartDate, lang))
				return
			case "/exit":
				setDemoCookie(w, "", false, secure)
				clearDemoLangCookie(w, secure)
				http.Redirect(w, r, "/", http.StatusSeeOther)
				return
			}
		}
		// Login and logout must always reach the real app: otherwise a demo
		// cookie traps the visitor in the public demo and the normal login
		// page is never reached.
		if r.URL.Path == "/login" || r.URL.Path == "/logout" {
			setDemoCookie(w, "", false, secure)
			clearDemoLangCookie(w, secure)
			mainHandler.ServeHTTP(w, r)
			return
		}
		if kind := demoKind(r); kind != "" {
			if spec := demos[kind]; spec != nil {
				spec.handler(demoLang(r)).ServeHTTP(w, r)
				return
			}
		}
		mainHandler.ServeHTTP(w, r)
	})
}

func isSocialBot(ua string) bool {
	ua = strings.ToLower(ua)
	for _, bot := range []string{
		"telegrambot", "facebookexternalhit", "twitterbot", "linkedinbot",
		"slackbot", "discordbot", "whatsapp", "pinterest", "googlebot",
		"bingbot", "applebot", "redditbot", "embedly", "vkshare", "mastodon",
		"preview",
	} {
		if strings.Contains(ua, bot) {
			return true
		}
	}
	return false
}

const demoLangCookieName = "life_demo_lang"

func demoLang(r *http.Request) string {
	if c, err := r.Cookie(demoLangCookieName); err == nil {
		if c.Value == "en" || c.Value == "ru" {
			return c.Value
		}
	}
	al := strings.ToLower(strings.TrimSpace(r.Header.Get("Accept-Language")))
	if strings.HasPrefix(al, "ru") {
		return "ru"
	}
	return "en"
}

func setDemoLangCookie(w http.ResponseWriter, lang string, secure bool) {
	if lang != "ru" && lang != "en" {
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name: demoLangCookieName, Value: lang, Path: "/", MaxAge: demoCookieMaxAge,
		SameSite: http.SameSiteLaxMode, Secure: secure,
	})
}

func clearDemoLangCookie(w http.ResponseWriter, secure bool) {
	http.SetCookie(w, &http.Cookie{
		Name: demoLangCookieName, Value: "", Path: "/", MaxAge: -1,
		SameSite: http.SameSiteLaxMode, Secure: secure,
	})
}

func demoMetaHTML(m demoMeta, canonical string) string {
	e := html.EscapeString
	return fmt.Sprintf(`  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Life - La vida loca">
  <meta property="og:title" content="%s">
  <meta property="og:description" content="%s">
  <meta property="og:url" content="%s">
  <meta property="og:image" content="%s">
  <meta property="og:image:secure_url" content="%s">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="%s">
  <meta property="og:locale" content="%s">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="%s">
  <meta name="twitter:description" content="%s">
  <meta name="twitter:image" content="%s">
  <meta name="twitter:image:src" content="%s">
  <meta name="twitter:image:alt" content="%s">
`, e(m.Title), e(m.Description), e(canonical), e(m.Image), e(m.Image), e(m.ImageAlt), e(m.Locale), e(m.Title), e(m.Description), e(m.Image), e(m.Image), e(m.ImageAlt))
}

func withDemoPreviewMeta(index []byte, m demoMeta) []byte {
	return []byte(strings.Replace(string(index), "</head>", demoMetaHTML(m, m.Canonical)+"</head>", 1))
}

func absolutizeDemoMeta(m demoMeta, base string) demoMeta {
	base = strings.TrimRight(base, "/")
	if strings.HasPrefix(m.Image, "/") {
		m.Image = base + m.Image
	}
	return m
}

func demoShareHTML(base, canonical string, m demoMeta, startDate, lang string) []byte {
	meta := demoMetaHTML(absolutizeDemoMeta(m, base), canonical)
	title := m.Title
	open := "Открыть демо"
	if lang == "en" {
		open = "Open demo"
	}
	href := "/?date=" + startDate + "&zoom=life&play=1"
	return []byte(`<!doctype html>
<html lang="` + lang + `">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>` + html.EscapeString(title) + `</title>
<link rel="icon" href="/assets/favicon.svg?v=2" type="image/svg+xml">
<link rel="icon" href="/assets/icon-32.png?v=2" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png?v=2">
` + meta + `</head>
<body>
<p><a href="` + href + `">` + open + `</a></p>
<script>location.replace("` + href + `")</script>
</body>
</html>`)
}

func requestBase(r *http.Request) string {
	scheme := "https"
	if r.TLS == nil && (strings.HasPrefix(r.Host, "127.0.0.1") || strings.HasPrefix(r.Host, "localhost")) {
		scheme = "http"
	}
	return scheme + "://" + r.Host
}

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
