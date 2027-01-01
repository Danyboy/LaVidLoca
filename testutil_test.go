package main

import (
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func testWebFS(t *testing.T) fs.FS {
	t.Helper()
	sub, err := fs.Sub(embedded, "web")
	if err != nil {
		t.Fatalf("sub web fs: %v", err)
	}
	return sub
}

func testConfig(t *testing.T) Config {
	t.Helper()
	return Config{
		CacheDir:      t.TempDir(),
		BookCoverDir:  t.TempDir(),
		PostPhotoDir:  t.TempDir(),
		EventPhotoDir: t.TempDir(),
		MediaCoverDir: t.TempDir(),
		User:          "admin",
		Password:      "secret",
		Secret:        "test-secret",
		OwnerName:     "Owner",
	}
}

func newTestServer(t *testing.T, ds *Dataset, mutate func(*Config)) *Server {
	t.Helper()
	cfg := testConfig(t)
	if mutate != nil {
		mutate(&cfg)
	}
	srv, err := NewServer(cfg, ds, nil, testWebFS(t), testLogger())
	if err != nil {
		t.Fatalf("new server: %v", err)
	}
	return srv
}

func sessionCookie(srv *Server) *http.Cookie {
	rec := httptest.NewRecorder()
	srv.setSession(rec)
	return rec.Result().Cookies()[0]
}

func serveRequest(h http.Handler, method, target string, body io.Reader, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, target, body)
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decodeJSON[T any](t *testing.T, body []byte) T {
	t.Helper()
	var out T
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("decode json: %v\n%s", err, body)
	}
	return out
}

func newDatasetWithDays(days ...Day) *Dataset {
	ds := &Dataset{
		Meta: Meta{MinDate: "2020-01-01", MaxDate: "2020-12-31"},
		Days: days,
	}
	ds.ByDate = make(map[string]*Day, len(ds.Days))
	for i := range ds.Days {
		if ds.Days[i].Photos == nil {
			ds.Days[i].Photos = []Photo{}
		}
		ds.ByDate[ds.Days[i].Date] = &ds.Days[i]
	}
	return ds
}
