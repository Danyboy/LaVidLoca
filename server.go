package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	cookieName  = "life_session"
	sessionTTL  = 30 * 24 * time.Hour
	maxLoginTry = 10
	loginWindow = 5 * time.Minute
)

var (
	photoIDRe = regexp.MustCompile(`^[0-9a-fA-F-]{36}$`)
	dateRe    = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

type Config struct {
	Addr          string
	DataPath      string
	CacheDir      string
	BookCoverDir  string
	PostPhotoDir  string
	EventPhotoDir string
	MediaCoverDir string
	OwnerName     string
	BlogChats     string
	ImmichURL     string
	ImmichKey     string
	NavidromeURL  string
	NavidromeUser string
	NavidromePass string
	User          string
	Password      string
	Secret        string
	CookieSecure  bool
}

type Server struct {
	cfg          Config
	public       bool
	ds           *Dataset
	store        *Store
	dataMu       sync.Mutex
	assets       fs.FS
	assetHashes  map[string]string
	indexHTML    []byte
	loginHTML    []byte
	calendarHTML []byte
	notesHTML    []byte
	booksHTML    []byte
	filmsHTML    []byte
	eventsHTML   []byte
	blogHTML     []byte
	audioHTML    []byte
	client       *http.Client
	log          *slog.Logger

	loginMu  sync.Mutex
	attempts map[string][]time.Time

	bootstrapMu sync.Mutex
	light       *Dataset
	lightDirty  bool
}

func NewServer(cfg Config, ds *Dataset, store *Store, webFS fs.FS, logger *slog.Logger) (*Server, error) {
	index, err := fs.ReadFile(webFS, "index.html")
	if err != nil {
		return nil, err
	}
	login, err := fs.ReadFile(webFS, "login.html")
	if err != nil {
		return nil, err
	}
	calendar, err := fs.ReadFile(webFS, "calendar.html")
	if err != nil {
		return nil, err
	}
	notes, err := fs.ReadFile(webFS, "notes.html")
	if err != nil {
		return nil, err
	}
	books, err := fs.ReadFile(webFS, "books.html")
	if err != nil {
		return nil, err
	}
	films, err := fs.ReadFile(webFS, "films.html")
	if err != nil {
		return nil, err
	}
	events, err := fs.ReadFile(webFS, "events.html")
	if err != nil {
		return nil, err
	}
	blog, err := fs.ReadFile(webFS, "blog.html")
	if err != nil {
		return nil, err
	}
	audio, err := fs.ReadFile(webFS, "audio.html")
	if err != nil {
		return nil, err
	}
	assets, err := fs.Sub(webFS, "assets")
	if err != nil {
		return nil, err
	}
	assetHashes := make(map[string]string)
	index = fingerprintHTML(assets, assetHashes, index)
	login = fingerprintHTML(assets, assetHashes, login)
	calendar = fingerprintHTML(assets, assetHashes, calendar)
	notes = fingerprintHTML(assets, assetHashes, notes)
	books = fingerprintHTML(assets, assetHashes, books)
	films = fingerprintHTML(assets, assetHashes, films)
	events = fingerprintHTML(assets, assetHashes, events)
	blog = fingerprintHTML(assets, assetHashes, blog)
	audio = fingerprintHTML(assets, assetHashes, audio)
	if err := os.MkdirAll(cfg.CacheDir, 0o755); err != nil {
		return nil, err
	}
	if ds != nil {
		filterBlogPosts(ds, cfg.OwnerName)
	}
	return &Server{
		cfg:          cfg,
		ds:           ds,
		store:        store,
		assets:       assets,
		assetHashes:  assetHashes,
		indexHTML:    index,
		loginHTML:    login,
		calendarHTML: calendar,
		notesHTML:    notes,
		booksHTML:    books,
		filmsHTML:    films,
		eventsHTML:   events,
		blogHTML:     blog,
		audioHTML:    audio,
		client: &http.Client{
			Timeout: 45 * time.Second,
		},
		log:      logger,
		attempts: make(map[string][]time.Time),
	}, nil
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.handleHealth)
	mux.HandleFunc("GET /openapi.yaml", func(w http.ResponseWriter, r *http.Request) { s.handleOpenAPI(w, "openapi.yaml", "application/yaml") })
	mux.HandleFunc("GET /openapi.json", func(w http.ResponseWriter, r *http.Request) { s.handleOpenAPI(w, "openapi.json", "application/json") })
	mux.HandleFunc("GET /api/openapi.yaml", func(w http.ResponseWriter, r *http.Request) { s.handleOpenAPI(w, "openapi.yaml", "application/yaml") })
	mux.HandleFunc("GET /api/openapi.json", func(w http.ResponseWriter, r *http.Request) { s.handleOpenAPI(w, "openapi.json", "application/json") })
	mux.HandleFunc("GET /robots.txt", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = io.WriteString(w, "User-agent: TelegramBot\nAllow: /\n\nUser-agent: *\nDisallow: /\nAllow: /pushkin/\nAllow: /assets/demo-photos/\n")
	})
	mux.HandleFunc("GET /login", s.handleLoginPage)
	mux.HandleFunc("POST /login", s.handleLogin)
	mux.HandleFunc("POST /logout", s.handleLogout)
	mux.Handle("GET /assets/", http.StripPrefix("/assets/", cacheAssets(s.assetHashes, http.FileServer(http.FS(s.assets)))))
	mux.Handle("GET /api/bootstrap", s.requireAuth(http.HandlerFunc(s.handleBootstrap)))
	mux.Handle("GET /api/day/{date}", s.requireAuth(http.HandlerFunc(s.handleDay)))
	mux.Handle("GET /api/period", s.requireAuth(http.HandlerFunc(s.handlePeriod)))
	mux.Handle("GET /api/me", s.requireAuth(http.HandlerFunc(s.handleMe)))
	mux.Handle("GET /api/photo/{id}", s.requireAuth(http.HandlerFunc(s.handlePhoto)))
	mux.Handle("GET /api/photo/{id}/people", s.requireAuth(http.HandlerFunc(s.handlePhotoPeople)))
	mux.Handle("GET /api/notes", s.requireAuth(http.HandlerFunc(s.handleNotesList)))
	mux.Handle("GET /api/notes/folders", s.requireAuth(http.HandlerFunc(s.handleNoteFolders)))
	mux.Handle("GET /api/notes/{id}", s.requireAuth(http.HandlerFunc(s.handleNoteDetail)))
	mux.Handle("POST /api/notes", s.requireAuth(http.HandlerFunc(s.handleNoteCreate)))
	mux.Handle("PATCH /api/notes/{id}", s.requireAuth(http.HandlerFunc(s.handleNoteUpdate)))
	mux.Handle("DELETE /api/notes/{id}", s.requireAuth(http.HandlerFunc(s.handleNoteDelete)))
	mux.Handle("POST /api/books", s.requireAuth(http.HandlerFunc(s.handleBookCreate)))
	mux.Handle("POST /api/favorite/{kind}/{id}", s.requireAuth(http.HandlerFunc(s.handleFavorite)))
	mux.Handle("POST /api/places/apply", s.requireAuth(http.HandlerFunc(s.handleApplyPlace)))
	mux.Handle("GET /api/search", s.requireAuth(http.HandlerFunc(s.handleSearch)))
	mux.Handle("GET /api/calendar", s.requireAuth(http.HandlerFunc(s.handleCalendarAPI)))
	mux.Handle("GET /api/calendar/groups", s.requireAuth(http.HandlerFunc(s.handleCalendarGroups)))
	mux.Handle("GET /api/music/search", s.requireAuth(http.HandlerFunc(s.handleMusicSearch)))
	mux.Handle("GET /api/music/albums", s.requireAuth(http.HandlerFunc(s.handleMusicAlbums)))
	mux.Handle("GET /api/music/album/{id}", s.requireAuth(http.HandlerFunc(s.handleMusicAlbum)))
	mux.Handle("GET /api/music/stream/{id}", s.requireAuth(http.HandlerFunc(s.handleMusicStream)))
	mux.Handle("GET /api/music/cover/{id}", s.requireAuth(http.HandlerFunc(s.handleMusicCover)))
	mux.Handle("GET /api/thread", s.requireAuth(http.HandlerFunc(s.handleThread)))
	mux.Handle("GET /api/person/{id}", s.requireAuth(http.HandlerFunc(s.handlePerson)))
	mux.Handle("GET /calendar", s.requireAuth(http.HandlerFunc(s.handleCalendarPage)))
	mux.Handle("GET /notes", s.requireAuth(http.HandlerFunc(s.handleNotesPage)))
	mux.Handle("GET /books", s.requireAuth(http.HandlerFunc(s.handleBooksPage)))
	mux.Handle("GET /films", s.requireAuth(http.HandlerFunc(s.handleFilmsPage)))
	mux.Handle("GET /api/media", s.requireAuth(http.HandlerFunc(s.handleMediaList)))
	mux.Handle("GET /api/media/cover/{id}", s.requireAuth(http.HandlerFunc(s.handleMediaCover)))
	mux.Handle("GET /events", s.requireAuth(http.HandlerFunc(s.handleEventsPage)))
	mux.Handle("GET /api/events", s.requireAuth(http.HandlerFunc(s.handleEventsList)))
	mux.Handle("GET /api/event-photo/{file}", s.requireAuth(http.HandlerFunc(s.handleEventPhoto)))
	mux.Handle("GET /blog", s.requireAuth(http.HandlerFunc(s.handleBlogPage)))
	mux.Handle("GET /api/blog", s.requireAuth(http.HandlerFunc(s.handleBlogList)))
	mux.Handle("GET /audio", s.requireAuth(http.HandlerFunc(s.handleAudioPage)))
	mux.Handle("GET /api/music/library", s.requireAuth(http.HandlerFunc(s.handleMusicLibrary)))
	mux.Handle("GET /api/music/events", s.requireAuth(http.HandlerFunc(s.handleMusicEvents)))
	mux.Handle("GET /api/books", s.requireAuth(http.HandlerFunc(s.handleBooksList)))
	mux.Handle("GET /api/books/cover/{id}", s.requireAuth(http.HandlerFunc(s.handleBookCover)))
	mux.Handle("GET /api/post-photo/{file}", s.requireAuth(http.HandlerFunc(s.handlePostPhoto)))
	mux.HandleFunc("GET /", s.handleIndex)
	return s.securityHeaders(mux)
}

func cacheAssets(hashes map[string]string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Fingerprinted URLs are immutable because the content hash changes
		// whenever the file changes. Old or unversioned URLs revalidate.
		rel := strings.TrimPrefix(r.URL.Path, "/")
		v := r.URL.Query().Get("v")
		if v != "" && hashes[rel] == v {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	csp := strings.Join([]string{
		"default-src 'self'",
		"script-src 'self' https://unpkg.com",
		"style-src 'self' 'unsafe-inline' https://unpkg.com",
		"img-src 'self' data: blob: https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://*.ytimg.com https://i.ytimg.com https://img.youtube.com https://tiles.openfreemap.org https://upload.wikimedia.org https://*.wikimedia.org https://*.tile.openstreetmap.org https://tile.openstreetmap.org",
		"connect-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://tiles.basemaps.cartocdn.com https://tiles.openfreemap.org",
		"font-src 'self' data: https://tiles.basemaps.cartocdn.com https://tiles.openfreemap.org",
		"worker-src 'self' blob:",
		"child-src blob:",
		"media-src 'self'",
		"frame-ancestors 'none'",
		"base-uri 'self'",
	}, "; ")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		// Public demo images must be readable by social preview crawlers.
		if !strings.HasPrefix(r.URL.Path, "/assets/demo-photos/") {
			w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		}
		w.Header().Set("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
		w.Header().Set("Content-Security-Policy", csp)
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleOpenAPI(w http.ResponseWriter, name, contentType string) {
	b, err := fs.ReadFile(s.assets, name)
	if err != nil {
		http.NotFound(w, nil)
		return
	}
	w.Header().Set("Content-Type", contentType+"; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(b)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"days": len(s.ds.Days),
		"from": s.ds.Meta.MinDate,
		"to":   s.ds.Meta.MaxDate,
	})
}

func (s *Server) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	if !s.public && !s.authed(r) {
		http.Redirect(w, r, "/login", http.StatusSeeOther)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.indexHTML)
}

func (s *Server) handleLoginPage(w http.ResponseWriter, r *http.Request) {
	if s.authed(r) {
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.loginHTML)
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		http.Redirect(w, r, "/login?error=1", http.StatusSeeOther)
		return
	}
	ip := clientIP(r)
	if !s.allowLogin(ip) {
		s.log.Warn("login rate limited", "ip", ip)
		http.Redirect(w, r, "/login?error=slow", http.StatusSeeOther)
		return
	}
	user := r.FormValue("user")
	pass := r.FormValue("password")
	// iPhone keyboards often capitalise the first letter of a text field.
	// Usernames are not secrets, so accept them case-insensitively; the
	// password comparison stays exact.
	okUser := subtle.ConstantTimeCompare([]byte(strings.ToLower(user)), []byte(strings.ToLower(s.cfg.User))) == 1
	okPass := subtle.ConstantTimeCompare([]byte(pass), []byte(s.cfg.Password)) == 1
	if !okUser || !okPass {
		s.log.Warn("login failed", "ip", ip, "user", user)
		time.Sleep(250 * time.Millisecond)
		http.Redirect(w, r, "/login?error=1", http.StatusSeeOther)
		return
	}
	s.setSession(w)
	// A successful login always means the personal archive, never a demo.
	setDemoCookie(w, "", false, s.cfg.CookieSecure)
	clearDemoLangCookie(w, s.cfg.CookieSecure)
	s.log.Info("login ok", "ip", ip)
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
	setDemoCookie(w, "", false, s.cfg.CookieSecure)
	clearDemoLangCookie(w, s.cfg.CookieSecure)
	http.Redirect(w, r, "/login", http.StatusSeeOther)
}

func (s *Server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.public {
			next.ServeHTTP(w, r)
			return
		}
		if !s.authed(r) {
			if strings.HasPrefix(r.URL.Path, "/api/") {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
			} else {
				http.Redirect(w, r, "/login", http.StatusSeeOther)
			}
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleBootstrap(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, max-age=30")
	writeJSON(w, http.StatusOK, s.lightBootstrap())
}

// lightBootstrap keeps the first payload small: note bodies become snippets
// and the day panel keeps one preview per thread. Full notes and threads stay
// available through their own endpoints.
func (s *Server) lightBootstrap() *Dataset {
	s.bootstrapMu.Lock()
	defer s.bootstrapMu.Unlock()
	if s.light != nil && !s.lightDirty {
		return s.light
	}
	s.dataMu.Lock()
	defer s.dataMu.Unlock()
	if s.ds == nil {
		return &Dataset{}
	}
	light := *s.ds
	// The audio page has its own endpoints, and the map only needs light book
	// metadata for the statistics tile.
	light.MusicLibrary = nil
	light.Media = nil
	light.Events = nil
	light.Books = make([]Book, 0, len(s.ds.Books))
	for _, b := range s.ds.Books {
		if isJunkBookTitle(b.Title) {
			continue
		}
		b.Author = cleanBookAuthor(b.Author)
		b.Note = ""
		b.Description = ""
		b.Annotations = nil
		light.Books = append(light.Books, b)
	}
	light.Days = make([]Day, len(s.ds.Days))
	for i, d := range s.ds.Days {
		nd := d
		// Texts and event lists are loaded on demand through /api/day and
		// /api/period, so the first paint only carries counts and geometry.
		nd.NoteItems = nil
		nd.MessageItems = nil
		nd.PostItems = nil
		nd.VideoItems = nil
		nd.Transactions = nil
		nd.WorkoutItems = nil
		light.Days[i] = nd
	}
	light.ByDate = nil
	s.light = &light
	s.lightDirty = false
	return s.light
}

func (s *Server) invalidateBootstrap() {
	s.bootstrapMu.Lock()
	s.lightDirty = true
	s.light = nil
	s.bootstrapMu.Unlock()
}

func (s *Server) handlePeriod(w http.ResponseWriter, r *http.Request) {
	from := r.URL.Query().Get("from")
	to := r.URL.Query().Get("to")
	if !dateRe.MatchString(from) || !dateRe.MatchString(to) || from >= to {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad range"})
		return
	}
	days := make([]Day, 0, 32)
	s.dataMu.Lock()
	for i := range s.ds.Days {
		d := s.ds.Days[i]
		if d.Date >= from && d.Date < to {
			days = append(days, d)
		}
	}
	s.dataMu.Unlock()
	w.Header().Set("Cache-Control", "private, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"from": from, "to": to, "days": days})
}

func (s *Server) handleDay(w http.ResponseWriter, r *http.Request) {
	date := r.PathValue("date")
	if !dateRe.MatchString(date) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad date"})
		return
	}
	d, ok := s.ds.ByDate[date]
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no data"})
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=30")
	writeJSON(w, http.StatusOK, d)
}

type noteRequest struct {
	Date   string   `json:"date"`
	Time   string   `json:"time"`
	Title  string   `json:"title"`
	Text   string   `json:"text"`
	Tags   []string `json:"tags"`
	Folder string   `json:"folder"`
}

var noteIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

func (s *Server) noteFromRequest(r *http.Request, id string) (Note, error) {
	var req noteRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 200_000)).Decode(&req); err != nil {
		return Note{}, err
	}
	if !dateRe.MatchString(req.Date) {
		return Note{}, fmt.Errorf("bad date")
	}
	if req.Time == "" {
		req.Time = "12:00"
	}
	if _, err := time.Parse("15:04", req.Time); err != nil {
		return Note{}, fmt.Errorf("bad time")
	}
	title := strings.TrimSpace(req.Title)
	if title == "" {
		title = "Заметка"
	}
	var tags []string
	for _, t := range req.Tags {
		t = strings.TrimSpace(t)
		if t != "" && len(tags) < 20 {
			tags = append(tags, t)
		}
	}
	if tags == nil {
		tags = []string{}
	}
	return Note{
		ID:      id,
		Time:    req.Time,
		Created: req.Date + "T" + req.Time + ":00Z",
		Title:   title,
		Text:    req.Text,
		Tags:    tags,
		Folder:  strings.TrimSpace(req.Folder),
		Source:  "user",
	}, nil
}

type bookRequest struct {
	Title  string   `json:"title"`
	Author string   `json:"author"`
	Status string   `json:"status"`
	Note   string   `json:"note"`
	Cover  string   `json:"cover"`
	Date   string   `json:"date"`
	Dates  []string `json:"dates"`
}

func (s *Server) handleBookCreate(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database is not configured"})
		return
	}
	var req bookRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad json"})
		return
	}
	title := strings.TrimSpace(req.Title)
	if title == "" || len([]rune(title)) > 300 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "title is required"})
		return
	}
	dates := []string{}
	seen := map[string]bool{}
	for _, d := range append(req.Dates, req.Date) {
		d = strings.TrimSpace(d)
		if !dateRe.MatchString(d) || seen[d] {
			continue
		}
		seen[d] = true
		dates = append(dates, d)
	}
	sort.Strings(dates)
	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = "read"
	}
	b := Book{
		ID: "bk_" + randHex(8), Title: title, Author: strings.TrimSpace(req.Author),
		Status: status, Source: "user", Note: strings.TrimSpace(req.Note), Cover: strings.TrimSpace(req.Cover),
		Dates: dates, Created: time.Now().UTC().Format(time.RFC3339),
	}
	if err := s.store.SaveBook(r.Context(), b); err != nil {
		s.log.Error("save book failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save failed"})
		return
	}
	s.attachBook(b)
	s.invalidateBootstrap()
	writeJSON(w, http.StatusOK, b)
}

func (s *Server) attachBook(b Book) {
	s.dataMu.Lock()
	defer s.dataMu.Unlock()
	s.ds.Books = append(s.ds.Books, b)
	s.ds.Meta.BooksTotal++
	for _, date := range b.Dates {
		d := s.ds.ByDate[date]
		if d == nil {
			d = &Day{Date: date, Photos: []Photo{}, Transactions: []Transaction{}, NoteItems: []Note{}}
			s.ds.Days = append(s.ds.Days, *d)
			sort.Slice(s.ds.Days, func(i, j int) bool { return s.ds.Days[i].Date < s.ds.Days[j].Date })
			s.ds.Meta.Days = len(s.ds.Days)
			s.ds.ByDate = make(map[string]*Day, len(s.ds.Days))
			for i := range s.ds.Days {
				s.ds.ByDate[s.ds.Days[i].Date] = &s.ds.Days[i]
			}
			d = s.ds.ByDate[date]
		}
		d.BookItems = append(d.BookItems, BookRef{ID: b.ID, Title: b.Title, Author: b.Author})
		d.Books = len(d.BookItems)
		if !contains(d.Prov, "books") {
			d.Prov = append(d.Prov, "books")
		}
	}
}

func (s *Server) handleBookCover(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s.dataMu.Lock()
	file := ""
	for _, b := range s.ds.Books {
		if b.ID == id {
			file = b.CoverFile
			break
		}
	}
	s.dataMu.Unlock()
	if file == "" || strings.ContainsAny(file, "/\\") || strings.Contains(file, "..") {
		http.NotFound(w, r)
		return
	}
	dir := s.cfg.BookCoverDir
	if dir == "" {
		dir = "data/book_covers"
	}
	path := filepath.Join(dir, file)
	if st, err := os.Stat(path); err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeFile(w, r, path)
}

func (s *Server) handleAudioPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.audioHTML)
}

func (s *Server) handleBooksPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.booksHTML)
}

func (s *Server) handleFilmsPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.filmsHTML)
}

func (s *Server) handleMediaList(w http.ResponseWriter, r *http.Request) {
	s.dataMu.Lock()
	defer s.dataMu.Unlock()
	items := make([]MediaItem, len(s.ds.Media))
	copy(items, s.ds.Media)
	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"meta":  s.ds.Meta,
	})
}

type bookListResponse struct {
	Books []Book           `json:"books"`
	Meta  map[string]any   `json:"meta"`
	Years []map[string]any `json:"years"`
}

var junkBookTitleRe = regexp.MustCompile(`(?i)^(youtube|thenewstack|cncf|contract signed|boarding|ticket|invoice|receipt|scan|img_|dsc_|photo_)|boarding pass|посадочн|авиабилет|e-?ticket|electronic ticket|qr[- ]?code|штрихкод`)

func cleanBookAuthor(value string) string {
	s := strings.TrimSpace(strings.Map(func(r rune) rune {
		if r >= 0xE000 && r <= 0xF8FF {
			return -1
		}
		return r
	}, value))
	switch strings.ToLower(s) {
	case "unknown", "unknownauthor", "unknown author", "автор неизвестен", "без автора", "неизвестен", "неизвестный", "n/a", "—":
		return ""
	}
	return s
}

func isJunkBookTitle(value string) bool {
	t := strings.TrimSpace(value)
	if len([]rune(t)) < 2 {
		return true
	}
	if strings.Contains(strings.ToLower(t), "brz") {
		return false
	}
	if junkBookTitleRe.MatchString(t) {
		return true
	}
	if ok, _ := regexp.MatchString(`^[0-9a-f]{12,}$`, t); ok {
		return true
	}
	if ok, _ := regexp.MatchString(`[0-9a-f]{16,}`, t); ok && len([]rune(t)) > 20 {
		return true
	}
	return false
}

func (s *Server) handleBooksList(w http.ResponseWriter, r *http.Request) {
	q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	s.dataMu.Lock()
	raw := make([]Book, len(s.ds.Books))
	copy(raw, s.ds.Books)
	s.dataMu.Unlock()

	all := make([]Book, 0, len(raw))
	for _, b := range raw {
		if isJunkBookTitle(b.Title) {
			continue
		}
		b.Author = cleanBookAuthor(b.Author)
		all = append(all, b)
	}

	books := make([]Book, 0, len(all))
	counts := map[string]int{"read": 0, "reading": 0, "unread": 0, "all": len(all)}
	years := map[string]int{}
	annotations := 0
	for _, b := range all {
		if status != "" && status != "all" && b.Status != status {
			continue
		}
		if q != "" {
			hay := strings.ToLower(b.Title + " " + b.Author + " " + b.Genre + " " + b.Note)
			if !strings.Contains(hay, q) {
				matched := false
				for _, a := range b.Annotations {
					if strings.Contains(strings.ToLower(a.Text+" "+a.Note), q) {
						matched = true
						break
					}
				}
				if !matched {
					continue
				}
			}
		}
		books = append(books, b)
	}
	for _, b := range all {
		counts[b.Status]++
		annotations += len(b.Annotations)
		for _, d := range b.Dates {
			if len(d) >= 4 {
				years[d[:4]]++
			}
		}
	}
	yearList := make([]map[string]any, 0, len(years))
	for y, n := range years {
		yearList = append(yearList, map[string]any{"year": y, "count": n})
	}
	sort.Slice(yearList, func(i, j int) bool { return yearList[i]["year"].(string) > yearList[j]["year"].(string) })
	meta := map[string]any{
		"total": len(all), "shown": len(books), "annotations": annotations,
		"read": counts["read"], "reading": counts["reading"], "unread": counts["unread"],
	}
	writeJSON(w, http.StatusOK, bookListResponse{Books: books, Meta: meta, Years: yearList})
}

func (s *Server) handleNotesPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.notesHTML)
}

func (s *Server) datasetNotes() []Note {
	out := make([]Note, 0, 32)
	for i := range s.ds.Days {
		out = append(out, s.ds.Days[i].NoteItems...)
	}
	sort.SliceStable(out, func(i, j int) bool {
		return out[i].Created > out[j].Created
	})
	return out
}

func (s *Server) datasetNoteByID(id string) *Note {
	for i := range s.ds.Days {
		for j := range s.ds.Days[i].NoteItems {
			if s.ds.Days[i].NoteItems[j].ID == id {
				return &s.ds.Days[i].NoteItems[j]
			}
		}
	}
	return nil
}

func (s *Server) handleNotesList(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	folder := strings.TrimSpace(r.URL.Query().Get("folder"))
	limit, offset := 600, 0
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 && n <= 2000 {
		limit = n
	}
	if n, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && n >= 0 {
		offset = n
	}
	if s.store == nil {
		all := s.datasetNotes()
		out := make([]Note, 0, len(all))
		for _, n := range all {
			if folder != "" && n.Folder != folder {
				continue
			}
			if q != "" && !strings.Contains(strings.ToLower(n.Title+" "+n.Text+" "+strings.Join(n.Tags, " ")), strings.ToLower(q)) {
				continue
			}
			out = append(out, n)
		}
		start := offset
		if start > len(out) {
			start = len(out)
		}
		end := start + limit
		if end > len(out) {
			end = len(out)
		}
		writeJSON(w, http.StatusOK, map[string]any{"notes": out[start:end], "hasMore": end < len(out), "offset": offset})
		return
	}
	notes, hasMore, err := s.store.ListNotes(r.Context(), q, folder, limit, offset)
	if err != nil {
		s.log.Error("list notes failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "list failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"notes": notes, "hasMore": hasMore, "offset": offset})
}

func (s *Server) handleNoteFolders(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		counts := map[string]int{}
		for _, n := range s.datasetNotes() {
			if n.Folder != "" {
				counts[n.Folder]++
			}
		}
		folders := make([]map[string]any, 0, len(counts))
		for name, count := range counts {
			folders = append(folders, map[string]any{"name": name, "count": count})
		}
		sort.Slice(folders, func(i, j int) bool { return fmt.Sprint(folders[i]["name"]) < fmt.Sprint(folders[j]["name"]) })
		writeJSON(w, http.StatusOK, map[string]any{"folders": folders})
		return
	}
	folders, err := s.store.NoteFolders(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "folders failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"folders": folders})
}

func (s *Server) handleNoteDetail(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if s.store == nil {
		n := s.datasetNoteByID(id)
		if n == nil {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "note not found"})
			return
		}
		writeJSON(w, http.StatusOK, n)
		return
	}
	n, err := s.store.GetNote(r.Context(), id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "note not found"})
		return
	}
	history, err := s.store.NoteHistory(r.Context(), id)
	if err == nil {
		n.History = history
	}
	writeJSON(w, http.StatusOK, n)
}

func (s *Server) handleNoteCreate(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database is not configured"})
		return
	}
	id := "u_" + randHex(8)
	n, err := s.noteFromRequest(r, id)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if err := s.store.SaveNote(r.Context(), n); err != nil {
		s.log.Error("save note failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save failed"})
		return
	}
	s.upsertNote(n)
	s.invalidateBootstrap()
	writeJSON(w, http.StatusCreated, n)
}

func (s *Server) handleNoteUpdate(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database is not configured"})
		return
	}
	id := r.PathValue("id")
	if !noteIDRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad id"})
		return
	}
	n, err := s.noteFromRequest(r, id)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	existing, err := s.store.GetNote(r.Context(), id)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "note not found"})
		return
	}
	n.Created = existing.Created
	n.Time = existing.Time
	n.Updated = ""
	if strings.TrimSpace(n.Folder) == "" {
		n.Folder = existing.Folder
	}
	if err := s.store.SaveNote(r.Context(), n); err != nil {
		s.log.Error("update note failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save failed"})
		return
	}
	if saved, err := s.store.GetNote(r.Context(), id); err == nil {
		n = saved
	}
	s.upsertNote(n)
	s.invalidateBootstrap()
	writeJSON(w, http.StatusOK, n)
}

func (s *Server) handleNoteDelete(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database is not configured"})
		return
	}
	id := r.PathValue("id")
	if !noteIDRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad id"})
		return
	}
	day, err := s.store.DeleteNote(r.Context(), id)
	if err != nil {
		s.log.Error("delete note failed", "id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "delete failed"})
		return
	}
	s.removeNote(id, day)
	s.invalidateBootstrap()
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) upsertNote(n Note) {
	s.dataMu.Lock()
	defer s.dataMu.Unlock()
	date := n.Created
	if len(date) >= 10 {
		date = date[:10]
	}
	d := s.ds.ByDate[date]
	if d == nil {
		d = &Day{Date: date, Photos: []Photo{}, Transactions: []Transaction{}, NoteItems: []Note{}}
		s.ds.Days = append(s.ds.Days, *d)
		sort.Slice(s.ds.Days, func(i, j int) bool { return s.ds.Days[i].Date < s.ds.Days[j].Date })
		s.ds.Meta.Days = len(s.ds.Days)
		s.ds.ByDate = make(map[string]*Day, len(s.ds.Days))
		for i := range s.ds.Days {
			s.ds.ByDate[s.ds.Days[i].Date] = &s.ds.Days[i]
		}
		d = s.ds.ByDate[date]
	}
	found := false
	for i := range d.NoteItems {
		if d.NoteItems[i].ID == n.ID {
			d.NoteItems[i] = n
			found = true
			break
		}
	}
	if !found {
		d.NoteItems = append(d.NoteItems, n)
		s.ds.Meta.NotesTotal++
	}
	sort.Slice(d.NoteItems, func(i, j int) bool { return d.NoteItems[i].Created < d.NoteItems[j].Created })
	d.Notes = len(d.NoteItems)
	if !contains(d.Prov, "notes") {
		d.Prov = append(d.Prov, "notes")
	}
}

func (s *Server) removeNote(id, day string) {
	s.dataMu.Lock()
	defer s.dataMu.Unlock()
	d := s.ds.ByDate[day]
	if d == nil {
		return
	}
	out := d.NoteItems[:0]
	for _, n := range d.NoteItems {
		if n.ID != id {
			out = append(out, n)
		}
	}
	if len(out) != len(d.NoteItems) {
		s.ds.Meta.NotesTotal--
	}
	d.NoteItems = out
	d.Notes = len(out)
}

func contains(xs []string, v string) bool {
	for _, x := range xs {
		if x == v {
			return true
		}
	}
	return false
}

type placeApplyRequest struct {
	From      string `json:"from"`
	To        string `json:"to"`
	PlaceID   string `json:"place_id"`
	OnlyEmpty bool   `json:"only_empty"`
}

func (s *Server) handleApplyPlace(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database is not configured"})
		return
	}
	var req placeApplyRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 10_000)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad json"})
		return
	}
	if !dateRe.MatchString(req.From) || !dateRe.MatchString(req.To) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad dates"})
		return
	}
	if req.From > req.To {
		req.From, req.To = req.To, req.From
	}
	var place *Place
	for i := range s.ds.Places {
		if s.ds.Places[i].ID == req.PlaceID {
			place = &s.ds.Places[i]
			break
		}
	}
	if place == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "place not found"})
		return
	}
	updated, err := s.store.SetPlaceRange(r.Context(), req.From, req.To, *place, req.OnlyEmpty)
	if err != nil {
		s.log.Error("apply place failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "apply failed"})
		return
	}
	s.dataMu.Lock()
	for i := range s.ds.Days {
		d := &s.ds.Days[i]
		if d.Date < req.From || d.Date > req.To {
			continue
		}
		if req.OnlyEmpty && d.Place != "" {
			continue
		}
		lat, lon, conf := place.Lat, place.Lon, 1.0
		d.Place = place.Name
		d.PlaceKind = place.Kind
		d.PlaceID = place.ID
		d.City = place.City
		d.Country = place.Country
		d.CountryKey = countryKey(place.Country)
		d.Lat = &lat
		d.Lon = &lon
		d.PlaceMethod = "manual"
		d.PlaceConf = &conf
		if !contains(d.Prov, "manual") {
			d.Prov = append(d.Prov, "manual")
		}
	}
	s.dataMu.Unlock()
	s.invalidateBootstrap()
	writeJSON(w, http.StatusOK, map[string]any{"updated": updated, "place": place})
}

type searchResult struct {
	Kind     string  `json:"kind"`
	ID       string  `json:"id"`
	Date     string  `json:"date"`
	Time     string  `json:"time"`
	Title    string  `json:"title"`
	Snippet  string  `json:"snippet"`
	Person   string  `json:"person"`
	Thread   string  `json:"thread"`
	Platform string  `json:"platform"`
	Source   string  `json:"source"`
	URL      string  `json:"url,omitempty"`
	Amount   float64 `json:"amount,omitempty"`
	Currency string  `json:"currency,omitempty"`
}

func snippetAround(text, q string) string {
	r := []rune(text)
	lower := strings.ToLower(text)
	idx := strings.Index(lower, strings.ToLower(q))
	if idx < 0 {
		if len(r) > 160 {
			return string(r[:160]) + "…"
		}
		return text
	}
	// idx is byte-based; approximate by rune count before it
	runeIdx := len([]rune(text[:idx]))
	start := runeIdx - 50
	if start < 0 {
		start = 0
	}
	end := runeIdx + 110
	if end > len(r) {
		end = len(r)
	}
	out := string(r[start:end])
	if start > 0 {
		out = "…" + out
	}
	if end < len(r) {
		out += "…"
	}
	return out
}

func (s *Server) handleThread(w http.ResponseWriter, r *http.Request) {
	day := r.URL.Query().Get("date")
	thread := r.URL.Query().Get("thread")
	platform := r.URL.Query().Get("platform")
	if platform == "" {
		platform = "vk"
	}
	if !dateRe.MatchString(day) || thread == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad params"})
		return
	}
	if s.store != nil {
		msgs, err := s.store.MessagesForThread(r.Context(), day, thread, platform)
		if err != nil {
			s.log.Error("thread query failed", "err", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "query failed"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"messages": msgs})
		return
	}
	d := s.ds.ByDate[day]
	out := []Message{}
	if d != nil {
		for _, m := range d.MessageItems {
			if m.Thread == thread && (m.Platform == platform || (m.Platform == "" && platform == "vk")) {
				out = append(out, m)
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"messages": out})
}

func (s *Server) handlePerson(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if id == "" || len(id) > 100 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad id"})
		return
	}
	var person *Person
	for i := range s.ds.People {
		if s.ds.People[i].ID == id {
			person = &s.ds.People[i]
			break
		}
	}
	if person == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no person"})
		return
	}
	msgs := []Message{}
	if s.store != nil {
		m, err := s.store.PersonMessages(r.Context(), person.Identities, 300)
		if err != nil {
			s.log.Error("person messages failed", "err", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "query failed"})
			return
		}
		msgs = m
	} else {
		for _, d := range s.ds.Days {
			for _, m := range d.MessageItems {
				if personHasMessage(person, m) {
					msgs = append(msgs, m)
				}
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"person": person, "messages": msgs})
}

func personHasMessage(p *Person, m Message) bool {
	for _, id := range p.Identities {
		if id.Platform == "vk" {
			if id.Thread != "" && m.Thread == id.Thread {
				return true
			}
			if id.Thread == "" && id.Person != "" && m.Person == id.Person {
				return true
			}
		}
		if id.Platform == "telegram" && m.Thread == id.Thread {
			if id.Person == "" || m.Person == id.Person {
				return true
			}
		}
	}
	return false
}

func isWordRune(r rune) bool {
	return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

// startsWord matches a token only at the beginning of a word, so "стас"
// finds "Стас" but not "Анастасия".
func startsWord(hay, token string) bool {
	h := strings.ToLower(hay)
	t := strings.ToLower(token)
	if t == "" {
		return true
	}
	for off := 0; off <= len(h)-len(t); {
		i := strings.Index(h[off:], t)
		if i < 0 {
			return false
		}
		pos := off + i
		if pos == 0 {
			return true
		}
		prev, _ := utf8.DecodeLastRuneInString(h[:pos])
		if !isWordRune(prev) {
			return true
		}
		off = pos + len(t)
	}
	return false
}

func matchesWords(hay string, tokens []string) bool {
	for _, t := range tokens {
		if !startsWord(hay, t) {
			return false
		}
	}
	return true
}

func personMatches(p *Person, tokens []string) bool {
	if matchesWords(p.Name, tokens) {
		return true
	}
	for _, a := range p.Aliases {
		if matchesWords(a, tokens) {
			return true
		}
	}
	return false
}

func personSnippet(p *Person) string {
	parts := []string{}
	if p.Counts.VK > 0 {
		parts = append(parts, fmt.Sprintf("VK %d", p.Counts.VK))
	}
	if p.Counts.Telegram > 0 {
		parts = append(parts, fmt.Sprintf("Telegram %d", p.Counts.Telegram))
	}
	if p.Counts.Photos > 0 {
		parts = append(parts, fmt.Sprintf("фото %d", p.Counts.Photos))
	}
	if len(parts) == 0 {
		parts = append(parts, "нет данных")
	}
	if p.From != "" && p.To != "" && len(p.From) >= 4 && len(p.To) >= 4 {
		parts = append(parts, p.From[:4]+"–"+p.To[:4])
	}
	return strings.Join(parts, " · ")
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	kind := r.URL.Query().Get("kind")
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	limit := 80
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 && n <= 200 {
		limit = n
	}
	if len([]rune(q)) < 2 {
		writeJSON(w, http.StatusOK, map[string]any{"results": []any{}, "query": q})
		return
	}
	tokens := strings.Fields(strings.ToLower(q))
	match := func(hay string) bool {
		return matchesWords(hay, tokens)
	}
	inRange := func(day string) bool {
		if from != "" && day < from {
			return false
		}
		if to != "" && day > to {
			return false
		}
		return true
	}
	results := []searchResult{}
	personResults := []searchResult{}
	yearResults := []searchResult{}
	if kind == "" || kind == "all" || kind == "year" {
		if len([]rune(q)) == 4 {
			if y, err := strconv.Atoi(q); err == nil && y >= 1900 && y <= 2100 {
				yearResults = append(yearResults, searchResult{
					Kind: "year", ID: q, Date: q + "-01-01", Title: q,
					Snippet: q, URL: "/?year=" + q,
				})
			}
		}
	}
	if kind == "" || kind == "all" || kind == "books" {
		count := 0
		for i := range s.ds.Books {
			b := &s.ds.Books[i]
			if isJunkBookTitle(b.Title) {
				continue
			}
			hay := b.Title + " " + b.Author + " " + b.Genre + " " + b.Note + " " + b.Description
			if !match(hay) {
				continue
			}
			date := b.DateFinished
			if date == "" {
				dates := append([]string(nil), b.Dates...)
				sort.Strings(dates)
				if len(dates) > 0 {
					date = dates[len(dates)-1]
				}
			}
			if date != "" && !inRange(date) {
				continue
			}
			snippet := strings.Trim(strings.Join([]string{b.Author, b.Genre}, " · "), " ·")
			results = append(results, searchResult{
				Kind: "book", ID: b.ID, Date: date, Title: b.Title,
				Snippet: snippet, Source: b.Source, URL: "/books?book=" + b.ID,
			})
			count++
			if count >= 30 {
				break
			}
		}
	}
	if kind == "" || kind == "all" || kind == "music" {
		count := 0
		for i := range s.ds.Music {
			ev := &s.ds.Music[i]
			hay := ev.Artist + " " + ev.Title + " " + ev.Album + " " + ev.Text + " " + ev.Source
			if !match(hay) {
				continue
			}
			date := ev.Date
			if date == "" {
				date = ev.Day
			}
			if date != "" && !inRange(date) {
				continue
			}
			title := strings.Trim(strings.Join([]string{ev.Artist, ev.Title}, " — "), " —")
			snippet := strings.Trim(strings.Join([]string{ev.Album, ev.Source}, " · "), " ·")
			results = append(results, searchResult{
				Kind: "music", ID: ev.ID, Date: date, Title: title,
				Snippet: snippet, Source: ev.Source, URL: "/?date=" + date,
			})
			count++
			if count >= 30 {
				break
			}
		}
	}
	if kind == "" || kind == "all" || kind == "people" {
		for i := range s.ds.People {
			p := &s.ds.People[i]
			if !personMatches(p, tokens) {
				continue
			}
			personResults = append(personResults, searchResult{
				Kind: "person", ID: p.ID, Date: p.To, Title: p.Name,
				Snippet: personSnippet(p), Person: p.Name, Source: "people",
			})
			if len(personResults) >= 20 {
				break
			}
		}
	}
	// Messages live in Postgres (Telegram is too large for the bootstrap), so
	// search them with SQL and merge with the in-memory notes/posts/videos.
	if s.store != nil && (kind == "" || kind == "all" || kind == "messages" || kind == "telegram" || kind == "vk") {
		platform := ""
		if kind == "telegram" {
			platform = "telegram"
		} else if kind == "vk" {
			platform = "vk"
		}
		msgs, err := s.store.SearchMessages(r.Context(), q, platform, from, to, limit)
		if err == nil {
			for _, m := range msgs {
				results = append(results, searchResult{
					Kind: "message", ID: m.ID, Date: m.Date, Time: m.Time,
					Title: m.Person, Snippet: snippetAround(m.Text, q),
					Person: m.Person, Thread: m.Thread, Platform: m.Platform, Source: m.Source,
				})
			}
		}
	}
	for _, d := range s.ds.Days {
		if !inRange(d.Date) {
			continue
		}
		if s.store == nil && (kind == "" || kind == "all" || kind == "messages") {
			for _, m := range d.MessageItems {
				hay := m.Text + " " + m.Person + " " + m.Thread + " " + m.Direction + " vk " + m.Source
				if !match(hay) {
					continue
				}
				results = append(results, searchResult{
					Kind: "message", ID: m.ID, Date: d.Date, Time: m.Time,
					Title: m.Person, Snippet: snippetAround(m.Text, q),
					Person: m.Person, Thread: m.Thread, Platform: m.Platform, Source: m.Source,
				})
			}
		}
		if kind == "" || kind == "all" || kind == "notes" {
			for _, n := range d.NoteItems {
				hay := n.Title + " " + n.Text + " " + strings.Join(n.Tags, " ") + " evernote " + n.Source
				if !match(hay) {
					continue
				}
				results = append(results, searchResult{
					Kind: "note", ID: n.ID, Date: d.Date, Time: n.Time,
					Title: n.Title, Snippet: snippetAround(n.Text, q),
					Source: n.Source,
				})
			}
		}
		if kind == "" || kind == "all" || kind == "posts" || kind == "blogs" {
			for _, p := range d.PostItems {
				hay := p.Title + " " + p.Text + " " + p.Author + " " + p.Kind + " " + p.Platform + " vk " + p.Source
				if !match(hay) {
					continue
				}
				results = append(results, searchResult{
					Kind: "post", ID: p.ID, Date: d.Date, Time: p.Time,
					Title: p.Title, Snippet: snippetAround(p.Text, q),
					Person: p.Author, Platform: p.Platform, Source: p.Source, URL: p.URL,
				})
			}
		}
		if kind == "" || kind == "all" || kind == "youtube" || kind == "blogs" {
			for _, v := range d.VideoItems {
				hay := v.Title + " " + v.Text + " youtube " + v.Source
				if !match(hay) {
					continue
				}
				results = append(results, searchResult{
					Kind: "video", ID: v.ID, Date: d.Date, Time: v.Time,
					Title: v.Title, Snippet: snippetAround(v.Text, q),
					Platform: v.Platform, Source: v.Source, URL: v.URL,
				})
			}
		}
		if kind == "" || kind == "all" || kind == "transactions" {
			for _, t := range d.Transactions {
				hay := t.Payee + " " + t.Category + " " + t.Comment + " bank"
				if !match(hay) {
					continue
				}
				results = append(results, searchResult{
					Kind: "transaction", Date: d.Date, Time: t.T,
					Title: t.Payee, Snippet: snippetAround(t.Category+" "+t.Comment, q),
					Source: "bank", Amount: t.Amount, Currency: t.Currency,
				})
			}
		}
	}
	sort.SliceStable(results, func(i, j int) bool {
		if results[i].Date == results[j].Date {
			return results[i].Kind < results[j].Kind
		}
		return results[i].Date > results[j].Date
	})
	all := append([]searchResult{}, yearResults...)
	all = append(all, personResults...)
	all = append(all, results...)
	results = all
	if len(results) > limit {
		results = results[:limit]
	}
	writeJSON(w, http.StatusOK, map[string]any{"results": results, "query": q, "count": len(results)})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"user": s.cfg.User})
}

func (s *Server) handlePostPhoto(w http.ResponseWriter, r *http.Request) {
	name := filepath.Base(r.PathValue("file"))
	if name == "" || name == "." || name == "/" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeFile(w, r, filepath.Join(s.cfg.PostPhotoDir, name))
}

func (s *Server) handlePhotoPeople(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !photoIDRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad id"})
		return
	}
	if s.cfg.ImmichKey == "" {
		writeJSON(w, http.StatusOK, map[string]any{"names": []string{}})
		return
	}
	url := fmt.Sprintf("%s/api/assets/%s", strings.TrimRight(s.cfg.ImmichURL, "/"), id)
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, url, nil)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"names": []string{}})
		return
	}
	req.Header.Set("x-api-key", s.cfg.ImmichKey)
	resp, err := s.client.Do(req)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"names": []string{}})
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		writeJSON(w, http.StatusOK, map[string]any{"names": []string{}})
		return
	}
	var asset struct {
		People []struct {
			Name string `json:"name"`
		} `json:"people"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&asset); err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"names": []string{}})
		return
	}
	names := []string{}
	seen := map[string]bool{}
	for _, p := range asset.People {
		name := strings.TrimSpace(p.Name)
		if name == "" || seen[name] {
			continue
		}
		seen[name] = true
		names = append(names, name)
	}
	writeJSON(w, http.StatusOK, map[string]any{"names": names})
}

func (s *Server) handlePhoto(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !photoIDRe.MatchString(id) {
		http.Error(w, "bad id", http.StatusBadRequest)
		return
	}
	size := r.URL.Query().Get("size")
	if size != "preview" {
		size = "thumbnail"
	}
	name := id + "_" + size + ".jpg"
	path := filepath.Join(s.cfg.CacheDir, name)
	ctPath := path + ".ct"
	if st, err := os.Stat(path); err == nil && st.Size() > 0 {
		ct := readContentType(ctPath, path)
		serveFileWithCache(w, path, st.Size(), ct)
		return
	}
	if s.cfg.ImmichKey == "" {
		http.Error(w, "immich key not configured", http.StatusServiceUnavailable)
		return
	}
	url := fmt.Sprintf("%s/api/assets/%s/thumbnail?size=%s",
		strings.TrimRight(s.cfg.ImmichURL, "/"), id, size)
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, url, nil)
	if err != nil {
		http.Error(w, "bad upstream", http.StatusBadGateway)
		return
	}
	req.Header.Set("x-api-key", s.cfg.ImmichKey)
	req.Header.Set("user-agent", "life/0.1")
	resp, err := s.client.Do(req)
	if err != nil {
		s.log.Warn("immich thumb failed", "id", id, "err", err)
		http.Error(w, "immich unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		s.log.Warn("immich thumb status", "id", id, "status", resp.StatusCode)
		http.Error(w, "immich error", http.StatusBadGateway)
		return
	}
	tmp := path + ".tmp." + randHex(4)
	f, err := os.Create(tmp)
	if err != nil {
		http.Error(w, "cache error", http.StatusInternalServerError)
		return
	}
	n, err := io.Copy(f, resp.Body)
	closeErr := f.Close()
	if err != nil || closeErr != nil || n == 0 {
		_ = os.Remove(tmp)
		http.Error(w, "cache error", http.StatusInternalServerError)
		return
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		http.Error(w, "cache error", http.StatusInternalServerError)
		return
	}
	ct := resp.Header.Get("Content-Type")
	if ct == "" {
		ct = "image/jpeg"
	}
	_ = os.WriteFile(ctPath, []byte(ct), 0o644)
	serveFileWithCache(w, path, n, ct)
}

func readContentType(ctPath, path string) string {
	if b, err := os.ReadFile(ctPath); err == nil {
		if ct := strings.TrimSpace(string(b)); ct != "" {
			return ct
		}
	}
	f, err := os.Open(path)
	if err != nil {
		return "image/jpeg"
	}
	defer f.Close()
	buf := make([]byte, 512)
	n, _ := f.Read(buf)
	return http.DetectContentType(buf[:n])
}

func serveFileWithCache(w http.ResponseWriter, path string, size int64, contentType string) {
	f, err := os.Open(path)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	_, _ = io.Copy(w, f)
}

func (s *Server) authed(r *http.Request) bool {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return false
	}
	parts := strings.Split(c.Value, ".")
	if len(parts) != 2 {
		return false
	}
	payload, sig := parts[0], parts[1]
	mac := hmac.New(sha256.New, []byte(s.cfg.Secret))
	_, _ = mac.Write([]byte(payload))
	want := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(want), []byte(sig)) {
		return false
	}
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil {
		return false
	}
	fields := strings.Split(string(raw), "|")
	if len(fields) != 3 {
		return false
	}
	exp, err := strconv.ParseInt(fields[1], 10, 64)
	if err != nil || time.Now().Unix() >= exp {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(fields[0]), []byte(s.cfg.User)) == 1
}

func (s *Server) setSession(w http.ResponseWriter) {
	exp := time.Now().Add(sessionTTL)
	raw := fmt.Sprintf("%s|%d|%s", s.cfg.User, exp.Unix(), randHex(8))
	payload := base64.RawURLEncoding.EncodeToString([]byte(raw))
	mac := hmac.New(sha256.New, []byte(s.cfg.Secret))
	_, _ = mac.Write([]byte(payload))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    payload + "." + sig,
		Path:     "/",
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
		Expires:  exp,
		MaxAge:   int(sessionTTL.Seconds()),
	})
}

func (s *Server) allowLogin(ip string) bool {
	now := time.Now()
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	arr := s.attempts[ip]
	keep := arr[:0]
	for _, t := range arr {
		if now.Sub(t) < loginWindow {
			keep = append(keep, t)
		}
	}
	if len(keep) >= maxLoginTry {
		s.attempts[ip] = keep
		return false
	}
	keep = append(keep, now)
	s.attempts[ip] = keep
	return true
}

func clientIP(r *http.Request) string {
	if v := r.Header.Get("X-Real-IP"); v != "" {
		return v
	}
	if v := r.Header.Get("X-Forwarded-For"); v != "" {
		return strings.TrimSpace(strings.Split(v, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func randHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

func shutdownContext() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), 10*time.Second)
}
