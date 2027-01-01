package main

import (
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func newMusicTestServer(t *testing.T, upstream string, ds *Dataset) *Server {
	t.Helper()
	return newTestServer(t, ds, func(c *Config) {
		c.NavidromeURL = upstream
		c.NavidromeUser = "life-user"
		c.NavidromePass = "life-pass"
	})
}

func newNavidromeStub(t *testing.T) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("u") != "life-user" || q.Get("v") != "1.16.1" || q.Get("c") != "life" || q.Get("f") != "json" {
			t.Errorf("bad auth query: %s", r.URL.RawQuery)
		}
		salt := q.Get("s")
		sum := md5.Sum([]byte("life-pass" + salt))
		if q.Get("p") != "" || q.Get("t") != hex.EncodeToString(sum[:]) || salt == "" {
			t.Errorf("bad token query: %s", r.URL.RawQuery)
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/rest/search3.view":
			if q.Get("query") == "bad" {
				_, _ = io.WriteString(w, `{"subsonic-response":{"status":"failed"}}`)
				return
			}
			_, _ = io.WriteString(w, `{"subsonic-response":{"status":"ok","version":"1.16.1","searchResult3":{"song":[{"id":"s1","title":"Song 1","artist":"Artist","album":"Album","duration":123,"coverArt":"cover1"}],"album":[{"id":"a1","name":"Album One","artist":"Artist","year":2001,"coverArt":"cover1","songCount":2},{"id":"a2","name":" ","artist":"Empty"}]}}}`)
		case "/rest/getAlbumList2.view":
			size := 0
			_, _ = fmt.Sscanf(q.Get("size"), "%d", &size)
			if size <= 1 {
				_, _ = io.WriteString(w, `{"subsonic-response":{"status":"ok","version":"1.16.1","albumList2":{"album":[{"id":"a1","name":"Album One","artist":"Artist","year":2001,"coverArt":"cover1","songCount":2}]}}}`)
				return
			}
			_, _ = io.WriteString(w, `{"subsonic-response":{"status":"ok","version":"1.16.1","albumList2":{"album":[{"id":"a1","name":"Album One","artist":"Artist","year":2001,"coverArt":"cover1","songCount":2},{"id":"a2","name":" ","artist":"Empty"}]}}}`)
		case "/rest/getAlbum.view":
			if q.Get("id") == "fail" {
				_, _ = io.WriteString(w, `{"subsonic-response":{"status":"failed"}}`)
				return
			}
			_, _ = io.WriteString(w, `{"subsonic-response":{"status":"ok","version":"1.16.1","album":{"id":"a1","name":"Album One","artist":"Artist","year":2001,"coverArt":"cover1","song":[{"id":"s1","title":"Song 1","artist":"Artist","album":"Album One","duration":123},{"id":"s2","title":"Song 2","artist":"Artist","album":"Album One","duration":100}]}}}`)
		case "/rest/stream.view":
			if q.Get("id") == "badstream" {
				http.Error(w, "gone", http.StatusGone)
				return
			}
			w.Header().Set("Content-Type", "audio/mpeg")
			w.Header().Set("Accept-Ranges", "bytes")
			w.Header().Set("ETag", `"etag"`)
			if r.Header.Get("Range") != "" {
				w.Header().Set("Content-Range", "bytes 0-3/10")
				w.WriteHeader(http.StatusPartialContent)
				_, _ = io.WriteString(w, "abcd")
				return
			}
			_, _ = io.WriteString(w, "0123456789")
		case "/rest/getCoverArt.view":
			if q.Get("id") != "cover1" {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "image/png")
			_, _ = io.WriteString(w, "png-bytes")
		default:
			http.NotFound(w, r)
		}
	}))
}

func TestNavidromeHelpersAndErrors(t *testing.T) {
	srv := newMusicTestServer(t, "http://example.invalid", serverTestDataset())
	if !srv.navidromeConfigured() {
		t.Fatal("navidrome should be configured")
	}
	q := srv.navidromeParams()
	if q.Get("u") != "life-user" || q.Get("v") != "1.16.1" || q.Get("c") != "life" || q.Get("f") != "json" {
		t.Fatalf("params = %v", q)
	}
	salt := q.Get("s")
	sum := md5.Sum([]byte("life-pass" + salt))
	if q.Get("t") != hex.EncodeToString(sum[:]) || q.Get("p") != "" {
		t.Fatalf("token params = %v", q)
	}
	if got := musicTrackFromSong(subsonicSong{ID: "s", Title: "T", Artist: "A", Album: "B", Duration: 5, CoverArt: "c"}); got.ID != "s" || got.Cover != "c" || got.Duration != 5 {
		t.Fatalf("track = %#v", got)
	}
	if got := albumFromSubsonic(subsonicAlbum{ID: "a", Name: "N", Artist: "A", Year: 2000, CoverArt: "c", SongCount: 3}); got.ID != "a" || got.Cover != "c" || got.SongCount != 3 {
		t.Fatalf("album = %#v", got)
	}
	unconfigured := newTestServer(t, serverTestDataset(), nil)
	if unconfigured.navidromeConfigured() {
		t.Fatal("empty navidrome config should be disabled")
	}
	if _, err := unconfigured.navidromeJSON(t.Context(), "ping.view", nil); err != errNoNavidrome {
		t.Fatalf("unconfigured error = %v", err)
	}
	badStatus := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "no", http.StatusInternalServerError)
	}))
	defer badStatus.Close()
	srv = newMusicTestServer(t, badStatus.URL, serverTestDataset())
	if _, err := srv.navidromeJSON(t.Context(), "ping.view", nil); err == nil || !strings.Contains(err.Error(), "navidrome status") {
		t.Fatalf("status error = %v", err)
	}
	badJSON := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "{")
	}))
	defer badJSON.Close()
	srv = newMusicTestServer(t, badJSON.URL, serverTestDataset())
	if _, err := srv.navidromeJSON(t.Context(), "ping.view", nil); err == nil {
		t.Fatal("bad json should fail")
	}
}

func TestMusicHandlersUnconfigured(t *testing.T) {
	srv := newTestServer(t, serverTestDataset(), nil)
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/music/library", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("library = %d", rec.Code)
	}
	lib := decodeJSON[struct {
		Tracks []MusicTrack `json:"tracks"`
	}](t, rec.Body.Bytes())
	if lib.Tracks == nil || len(lib.Tracks) != 0 {
		t.Fatalf("empty library = %#v", lib.Tracks)
	}
	rec = serveRequest(h, "GET", "/api/music/events", nil)
	events := decodeJSON[struct {
		Events []MusicEvent `json:"events"`
	}](t, rec.Body.Bytes())
	if len(events.Events) != 2 {
		t.Fatalf("music events = %#v", events)
	}
	rec = serveRequest(h, "GET", "/api/music/search?q=song", nil)
	search := decodeJSON[struct {
		Songs      []MusicTrack `json:"songs"`
		Configured bool         `json:"configured"`
	}](t, rec.Body.Bytes())
	if search.Configured || len(search.Songs) != 0 {
		t.Fatalf("unconfigured search = %#v", search)
	}
	rec = serveRequest(h, "GET", "/api/music/albums", nil)
	albums := decodeJSON[struct {
		Albums  []musicAlbum `json:"albums"`
		HasMore bool         `json:"hasMore"`
	}](t, rec.Body.Bytes())
	if len(albums.Albums) != 0 || albums.HasMore {
		t.Fatalf("unconfigured albums = %#v", albums)
	}
	if rec = serveRequest(h, "GET", "/api/music/album/a1", nil); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("unconfigured album = %d", rec.Code)
	}
	if rec = serveRequest(h, "GET", "/api/music/stream/s1", nil); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("unconfigured stream = %d", rec.Code)
	}
	if rec = serveRequest(h, "GET", "/api/music/cover/cover1", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("unconfigured cover = %d", rec.Code)
	}
}

func TestMusicHandlersConfigured(t *testing.T) {
	upstream := newNavidromeStub(t)
	defer upstream.Close()
	ds := serverTestDataset()
	ds.MusicLibrary = []MusicTrack{{ID: "lib1", Title: "Library"}}
	srv := newMusicTestServer(t, upstream.URL, ds)
	srv.public = true
	h := srv.Handler()

	rec := serveRequest(h, "GET", "/api/music/library", nil)
	lib := decodeJSON[struct {
		Tracks []MusicTrack `json:"tracks"`
	}](t, rec.Body.Bytes())
	if len(lib.Tracks) != 1 || lib.Tracks[0].ID != "lib1" {
		t.Fatalf("library = %#v", lib)
	}

	rec = serveRequest(h, "GET", "/api/music/search", nil)
	empty := decodeJSON[struct {
		Songs      []MusicTrack `json:"songs"`
		Configured bool         `json:"configured"`
	}](t, rec.Body.Bytes())
	if !empty.Configured || len(empty.Songs) != 0 {
		t.Fatalf("empty search = %#v", empty)
	}
	rec = serveRequest(h, "GET", "/api/music/search?q="+strings.Repeat("a", 201), nil)
	empty = decodeJSON[struct {
		Songs      []MusicTrack `json:"songs"`
		Configured bool         `json:"configured"`
	}](t, rec.Body.Bytes())
	if !empty.Configured || len(empty.Songs) != 0 {
		t.Fatalf("long search = %#v", empty)
	}
	rec = serveRequest(h, "GET", "/api/music/search?q=song", nil)
	search := decodeJSON[struct {
		Songs      []MusicTrack `json:"songs"`
		Configured bool         `json:"configured"`
	}](t, rec.Body.Bytes())
	if !search.Configured || len(search.Songs) != 1 || search.Songs[0].ID != "s1" || search.Songs[0].Cover != "cover1" {
		t.Fatalf("search = %#v", search)
	}
	if rec = serveRequest(h, "GET", "/api/music/search?q=bad", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("failed search = %d", rec.Code)
	}

	rec = serveRequest(h, "GET", "/api/music/albums", nil)
	albums := decodeJSON[struct {
		Albums     []musicAlbum `json:"albums"`
		HasMore    bool         `json:"hasMore"`
		Offset     int          `json:"offset"`
		NextOffset int          `json:"nextOffset"`
	}](t, rec.Body.Bytes())
	if len(albums.Albums) != 1 || albums.Albums[0].ID != "a1" || albums.HasMore || albums.NextOffset != 2 {
		t.Fatalf("albums = %#v", albums)
	}
	rec = serveRequest(h, "GET", "/api/music/albums?size=1&offset=5", nil)
	albums = decodeJSON[struct {
		Albums     []musicAlbum `json:"albums"`
		HasMore    bool         `json:"hasMore"`
		Offset     int          `json:"offset"`
		NextOffset int          `json:"nextOffset"`
	}](t, rec.Body.Bytes())
	if len(albums.Albums) != 1 || !albums.HasMore || albums.Offset != 5 || albums.NextOffset != 6 {
		t.Fatalf("paged albums = %#v", albums)
	}
	rec = serveRequest(h, "GET", "/api/music/albums?q=album", nil)
	albumSearch := decodeJSON[struct {
		Albums []musicAlbum `json:"albums"`
	}](t, rec.Body.Bytes())
	if len(albumSearch.Albums) != 1 || albumSearch.Albums[0].Name != "Album One" {
		t.Fatalf("album search = %#v", albumSearch)
	}
	if rec = serveRequest(h, "GET", "/api/music/albums?q=bad", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("failed albums = %d", rec.Code)
	}

	rec = serveRequest(h, "GET", "/api/music/album/a1", nil)
	album := decodeJSON[struct {
		Album  musicAlbum   `json:"album"`
		Tracks []MusicTrack `json:"tracks"`
	}](t, rec.Body.Bytes())
	if album.Album.ID != "a1" || album.Album.SongCount != 2 || len(album.Tracks) != 2 || album.Tracks[1].ID != "s2" {
		t.Fatalf("album detail = %#v", album)
	}
	if rec = serveRequest(h, "GET", "/api/music/album/fail", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("failed album detail = %d", rec.Code)
	}
	if rec = serveRequest(h, "GET", "/api/music/album/%20", nil); rec.Code != http.StatusBadRequest {
		t.Fatalf("empty album id = %d", rec.Code)
	}

	rec = serveRequest(h, "GET", "/api/music/stream/s1", nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "0123456789" || rec.Header().Get("Content-Type") != "audio/mpeg" {
		t.Fatalf("stream = %d %q %q", rec.Code, rec.Body.String(), rec.Header().Get("Content-Type"))
	}
	req := httptest.NewRequest("GET", "/api/music/stream/s1", nil)
	req.Header.Set("Range", "bytes=0-3")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusPartialContent || rec.Body.String() != "abcd" || rec.Header().Get("Content-Range") != "bytes 0-3/10" {
		t.Fatalf("range stream = %d %q %q", rec.Code, rec.Body.String(), rec.Header().Get("Content-Range"))
	}
	req = httptest.NewRequest("GET", "/api/music/stream/badstream", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusGone {
		t.Fatalf("upstream stream status = %d", rec.Code)
	}
	if rec = serveRequest(h, "GET", "/api/music/stream/%20", nil); rec.Code != http.StatusBadRequest {
		t.Fatalf("empty stream id = %d", rec.Code)
	}

	rec = serveRequest(h, "GET", "/api/music/cover/cover1?size=300", nil)
	if rec.Code != http.StatusOK || rec.Body.String() != "png-bytes" || rec.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("cover = %d %q %q", rec.Code, rec.Body.String(), rec.Header().Get("Content-Type"))
	}
	if rec = serveRequest(h, "GET", "/api/music/cover/noart", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("missing upstream cover = %d", rec.Code)
	}
	if rec = serveRequest(h, "GET", "/api/music/cover/%20", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("empty cover id = %d", rec.Code)
	}
}

func TestMusicHandlersUpstreamDown(t *testing.T) {
	// A closed server makes the HTTP client fail.
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	url := down.URL
	down.Close()
	srv := newMusicTestServer(t, url, serverTestDataset())
	srv.public = true
	h := srv.Handler()
	if rec := serveRequest(h, "GET", "/api/music/search?q=song", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("down search = %d", rec.Code)
	}
	if rec := serveRequest(h, "GET", "/api/music/albums", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("down albums = %d", rec.Code)
	}
	if rec := serveRequest(h, "GET", "/api/music/album/a1", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("down album = %d", rec.Code)
	}
	if rec := serveRequest(h, "GET", "/api/music/stream/s1", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("down stream = %d", rec.Code)
	}
	if rec := serveRequest(h, "GET", "/api/music/cover/cover1", nil); rec.Code != http.StatusBadGateway {
		t.Fatalf("down cover = %d", rec.Code)
	}
}
