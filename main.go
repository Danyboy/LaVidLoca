package main

import (
	"context"
	"embed"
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
		addr       = flag.String("addr", envOr("LIFE_ADDR", "127.0.0.1:18080"), "listen address")
		dataPath   = flag.String("data", envOr("LIFE_DATA", "data/demo.json"), "timeline json")
		cacheDir   = flag.String("cache", envOr("LIFE_CACHE", "data/cache/photos"), "photo cache")
		bookCovers = flag.String("book-covers", envOr("LIFE_BOOK_COVERS", "data/book_covers"), "book cover directory")
		immichURL  = flag.String("immich-url", envOr("IMMICH_URL", "https://photos.example.com"), "immich base url")
		dbImport   = flag.Bool("db-import", false, "import the JSON dataset into PostgreSQL and exit")
	)
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	user := envOr("LIFE_USER", "site")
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

	srv, err := NewServer(Config{
		Addr:          *addr,
		DataPath:      *dataPath,
		CacheDir:      *cacheDir,
		BookCoverDir:  *bookCovers,
		ImmichURL:     *immichURL,
		ImmichKey:     os.Getenv("IMMICH_API_KEY"),
		NavidromeURL:  strings.TrimRight(os.Getenv("NAVIDROME_URL"), "/"),
		NavidromeUser: os.Getenv("NAVIDROME_USER"),
		NavidromePass: os.Getenv("NAVIDROME_PASS"),
		User:          user,
		Password:      pass,
		Secret:        secret,
		CookieSecure:  secureCookie,
	}, ds, store, webFS, logger)
	if err != nil {
		logger.Error("init server", "err", err)
		os.Exit(1)
	}

	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           srv.Handler(),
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

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
