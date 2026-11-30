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
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	cookieName   = "life_session"
	sessionTTL   = 30 * 24 * time.Hour
	maxLoginTry  = 10
	loginWindow  = 5 * time.Minute
)

var (
	photoIDRe = regexp.MustCompile(`^[0-9a-fA-F-]{36}$`)
	dateRe    = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

type Config struct {
	Addr         string
	DataPath     string
	CacheDir     string
	ImmichURL    string
	ImmichKey    string
	User         string
	Password     string
	Secret       string
	CookieSecure bool
}

type Server struct {
	cfg       Config
	ds        *Dataset
	assets    fs.FS
	indexHTML []byte
	loginHTML []byte
	client    *http.Client
	log       *slog.Logger

	loginMu  sync.Mutex
	attempts map[string][]time.Time
}

func NewServer(cfg Config, ds *Dataset, webFS fs.FS, logger *slog.Logger) (*Server, error) {
	index, err := fs.ReadFile(webFS, "index.html")
	if err != nil {
		return nil, err
	}
	login, err := fs.ReadFile(webFS, "login.html")
	if err != nil {
		return nil, err
	}
	assets, err := fs.Sub(webFS, "assets")
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(cfg.CacheDir, 0o755); err != nil {
		return nil, err
	}
	return &Server{
		cfg:       cfg,
		ds:        ds,
		assets:    assets,
		indexHTML: index,
		loginHTML: login,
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
	mux.HandleFunc("GET /robots.txt", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = io.WriteString(w, "User-agent: *\nDisallow: /\n")
	})
	mux.HandleFunc("GET /login", s.handleLoginPage)
	mux.HandleFunc("POST /login", s.handleLogin)
	mux.HandleFunc("POST /logout", s.handleLogout)
	mux.Handle("GET /assets/", http.StripPrefix("/assets/", http.FileServer(http.FS(s.assets))))
	mux.Handle("GET /api/bootstrap", s.requireAuth(http.HandlerFunc(s.handleBootstrap)))
	mux.Handle("GET /api/day/{date}", s.requireAuth(http.HandlerFunc(s.handleDay)))
	mux.Handle("GET /api/me", s.requireAuth(http.HandlerFunc(s.handleMe)))
	mux.Handle("GET /api/photo/{id}", s.requireAuth(http.HandlerFunc(s.handlePhoto)))
	mux.HandleFunc("GET /", s.handleIndex)
	return s.securityHeaders(mux)
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	csp := strings.Join([]string{
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob: https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com",
		"connect-src 'self' https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://tiles.basemaps.cartocdn.com",
		"font-src 'self' data: https://tiles.basemaps.cartocdn.com",
		"worker-src 'self' blob:",
		"child-src blob:",
		"frame-ancestors 'none'",
		"base-uri 'self'",
	}, "; ")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		w.Header().Set("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
		w.Header().Set("Content-Security-Policy", csp)
		next.ServeHTTP(w, r)
	})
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
	if !s.authed(r) {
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
	okUser := subtle.ConstantTimeCompare([]byte(user), []byte(s.cfg.User)) == 1
	okPass := subtle.ConstantTimeCompare([]byte(pass), []byte(s.cfg.Password)) == 1
	if !okUser || !okPass {
		s.log.Warn("login failed", "ip", ip, "user", user)
		time.Sleep(250 * time.Millisecond)
		http.Redirect(w, r, "/login?error=1", http.StatusSeeOther)
		return
	}
	s.setSession(w)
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
	http.Redirect(w, r, "/login", http.StatusSeeOther)
}

func (s *Server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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
	writeJSON(w, http.StatusOK, s.ds)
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

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"user": s.cfg.User})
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
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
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
