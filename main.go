package main

import (
	"context"
	"embed"
	"encoding/json"
	"flag"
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
		addr        = flag.String("addr", envOr("LIFE_ADDR", "127.0.0.1:18080"), "listen address")
		dataPath    = flag.String("data", envOr("LIFE_DATA", "data/demo.json"), "timeline json")
		cacheDir    = flag.String("cache", envOr("LIFE_CACHE", "data/cache/photos"), "photo cache")
		bookCovers  = flag.String("book-covers", envOr("LIFE_BOOK_COVERS", "data/book_covers"), "book cover directory")
		postPhotos  = flag.String("post-photos", envOr("LIFE_POST_PHOTOS", "data/post_photos"), "post photo directory")
		immichURL   = flag.String("immich-url", envOr("IMMICH_URL", "http://127.0.0.1:2283"), "immich base url")
		demoData    = flag.String("demo-data", envOr("LIFE_DEMO_DATA", "web/pushkin/data/pushkin.json"), "optional public demo dataset")
		demoDataEN  = flag.String("demo-data-en", envOr("LIFE_DEMO_DATA_EN", "web/pushkin/data/pushkin.en.json"), "optional English public demo dataset")
		dbImport    = flag.Bool("db-import", false, "import the JSON dataset into PostgreSQL and exit")
		importPosts = flag.String("import-posts", "", "import blog posts JSON into PostgreSQL and exit")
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
	previewHTML, _ := fs.ReadFile(webFS, "pushkin/index.html")

	cfg := Config{
		Addr:          *addr,
		DataPath:      *dataPath,
		CacheDir:      *cacheDir,
		BookCoverDir:  *bookCovers,
		PostPhotoDir:  *postPhotos,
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

	demoSrv := buildDemoServer(cfg, *demoData, webFS, logger)
	var demoSrvEN *Server
	if *demoDataEN != "" && *demoDataEN != *demoData {
		demoSrvEN = buildDemoServer(cfg, *demoDataEN, webFS, logger)
	}

	var demoHandler, demoHandlerEN http.Handler
	if demoSrv != nil {
		demoHandler = demoSrv.Handler()
	}
	if demoSrvEN != nil {
		demoHandlerEN = demoSrvEN.Handler()
	}

	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           withDemo(srv.Handler(), demoHandler, demoHandlerEN, secureCookie, previewHTML),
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

func isDemoRequest(r *http.Request) bool {
	c, err := r.Cookie(demoCookieName)
	return err == nil && c.Value == "pushkin"
}

func setDemoCookie(w http.ResponseWriter, on, secure bool) {
	c := &http.Cookie{
		Name:     demoCookieName,
		Value:    "pushkin",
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

func buildDemoServer(cfg Config, path string, webFS fs.FS, logger *slog.Logger) *Server {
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
	srv.indexHTML = withDemoPreviewMeta(srv.indexHTML)
	logger.Info("demo dataset loaded", "path", path, "days", len(ds.Days))
	return srv
}

func withDemo(mainHandler, demoRU, demoEN http.Handler, secure bool, previewHTML []byte) http.Handler {
	hasDemo := demoRU != nil || demoEN != nil
	demoFor := func(r *http.Request) http.Handler {
		if demoEN == nil {
			return demoRU
		}
		if demoRU == nil {
			return demoEN
		}
		if demoLang(r) == "en" {
			return demoEN
		}
		return demoRU
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A dedicated hostname gives Telegram a clean preview cache.
		if hasDemo && r.Host == "pushkin.example.com" && (r.URL.Path == "/" || r.URL.Path == "") {
			if isDemoRequest(r) && r.URL.Query().Get("date") != "" {
				demoFor(r).ServeHTTP(w, r)
				return
			}
			setDemoCookie(w, true, secure)
			setDemoLangCookie(w, demoLang(r), secure)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=300")
			base := requestBase(r)
			_, _ = w.Write(demoShareHTML(base, base+"/"))
			return
		}
		// A fresh URL for social previews. Telegram caches by path, so query
		// parameters do not force a refetch.
		if hasDemo && (r.URL.Path == "/pushkin/share" || r.URL.Path == "/pushkin/share/") {
			setDemoCookie(w, true, secure)
			setDemoLangCookie(w, demoLang(r), secure)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=300")
			base := requestBase(r)
			_, _ = w.Write(demoShareHTML(base, base+r.URL.Path))
			return
		}
		if hasDemo && (r.URL.Path == "/pushkin" || r.URL.Path == "/pushkin/") {
			if len(previewHTML) > 0 && isSocialBot(r.UserAgent()) {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				w.Header().Set("Cache-Control", "public, max-age=300")
				_, _ = w.Write(previewHTML)
				return
			}
			setDemoCookie(w, true, secure)
			setDemoLangCookie(w, demoLang(r), secure)
			http.Redirect(w, r, "/?date=1799-06-06&zoom=life&play=1", http.StatusSeeOther)
			return
		}
		if hasDemo && r.URL.Path == "/pushkin/exit" {
			setDemoCookie(w, false, secure)
			clearDemoLangCookie(w, secure)
			http.Redirect(w, r, "/", http.StatusSeeOther)
			return
		}
		if hasDemo && isDemoRequest(r) {
			demoFor(r).ServeHTTP(w, r)
			return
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

const demoPreviewMeta = `  <meta property="og:type" content="website">
  <meta property="og:site_name" content="life">
  <meta property="og:title" content="Пушкин. Карта жизни">
  <meta property="og:description" content="27 событий, портреты, стихи, книги и путешествия Пушкина. Живое демо архива life.">
  <meta property="og:url" content="https://life.example.com/pushkin/">
  <meta property="og:image" content="https://life.example.com/assets/demo-photos/share-pushkin-v2.jpg">
  <meta property="og:image:secure_url" content="https://life.example.com/assets/demo-photos/share-pushkin-v2.jpg">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Портрет А. С. Пушкина работы Ореста Кипренского">
  <meta property="og:locale" content="ru_RU">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Пушкин. Карта жизни">
  <meta name="twitter:description" content="27 событий, портреты, стихи, книги и путешествия Пушкина. Живое демо архива life.">
  <meta name="twitter:image" content="https://life.example.com/assets/demo-photos/share-pushkin-v2.jpg">
  <meta name="twitter:image:src" content="https://life.example.com/assets/demo-photos/share-pushkin-v2.jpg">
  <meta name="twitter:image:alt" content="Портрет А. С. Пушкина работы Ореста Кипренского">
`

func withDemoPreviewMeta(index []byte) []byte {
	return []byte(strings.Replace(string(index), "</head>", demoPreviewMeta+"</head>", 1))
}

func demoShareHTML(base, canonical string) []byte {
	meta := strings.ReplaceAll(demoPreviewMeta, "https://life.example.com", base)
	meta = strings.Replace(meta, `<meta property="og:url" content="`+base+`/pushkin/">`, `<meta property="og:url" content="`+canonical+`">`, 1)
	return []byte(`<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Пушкин. Карта жизни</title>
` + meta + `</head>
<body>
<p><a href="/?date=1799-06-06&zoom=life&play=1">Открыть демо</a></p>
<script>location.replace("/?date=1799-06-06&zoom=life&play=1")</script>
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
