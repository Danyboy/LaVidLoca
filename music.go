package main

import (
	"context"
	"crypto/md5"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

var errNoNavidrome = errors.New("navidrome is not configured")

type subsonicSong struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Artist   string `json:"artist"`
	Album    string `json:"album"`
	Duration int    `json:"duration"`
	CoverArt string `json:"coverArt"`
	Year     int    `json:"year"`
}

type subsonicAlbum struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Artist    string `json:"artist"`
	Year      int    `json:"year"`
	CoverArt  string `json:"coverArt"`
	SongCount int    `json:"songCount"`
}

type subsonicAlbumDetail struct {
	ID       string         `json:"id"`
	Name     string         `json:"name"`
	Artist   string         `json:"artist"`
	Year     int            `json:"year"`
	CoverArt string         `json:"coverArt"`
	Song     []subsonicSong `json:"song"`
}

type subsonicBody struct {
	Status        string `json:"status"`
	Version       string `json:"version"`
	SearchResult3 struct {
		Song  []subsonicSong  `json:"song"`
		Album []subsonicAlbum `json:"album"`
	} `json:"searchResult3"`
	AlbumList2 struct {
		Album []subsonicAlbum `json:"album"`
	} `json:"albumList2"`
	Album *subsonicAlbumDetail `json:"album"`
}

type subsonicEnvelope struct {
	Response subsonicBody `json:"subsonic-response"`
}

func (s *Server) navidromeConfigured() bool {
	return s.cfg.NavidromeURL != "" && s.cfg.NavidromeUser != ""
}

func (s *Server) navidromeParams() url.Values {
	v := url.Values{}
	v.Set("u", s.cfg.NavidromeUser)
	v.Set("v", "1.16.1")
	v.Set("c", "life")
	v.Set("f", "json")
	var raw [8]byte
	if _, err := rand.Read(raw[:]); err == nil {
		salt := hex.EncodeToString(raw[:])
		sum := md5.Sum([]byte(s.cfg.NavidromePass + salt))
		v.Set("s", salt)
		v.Set("t", hex.EncodeToString(sum[:]))
	} else {
		v.Set("p", s.cfg.NavidromePass)
	}
	return v
}

func (s *Server) navidromeJSON(ctx context.Context, method string, extra url.Values) (*subsonicBody, error) {
	if !s.navidromeConfigured() {
		return nil, errNoNavidrome
	}
	q := s.navidromeParams()
	for k, vals := range extra {
		for _, v := range vals {
			q.Add(k, v)
		}
	}
	u := s.cfg.NavidromeURL + "/rest/" + method + "?" + q.Encode()
	req, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "life/0.1")
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("navidrome status " + resp.Status)
	}
	var env subsonicEnvelope
	if err := json.NewDecoder(resp.Body).Decode(&env); err != nil {
		return nil, err
	}
	if env.Response.Status != "ok" {
		return nil, errors.New("navidrome response is not ok")
	}
	return &env.Response, nil
}

func musicTrackFromSong(s subsonicSong) MusicTrack {
	return MusicTrack{
		Artist: s.Artist, Title: s.Title, ID: s.ID,
		Album: s.Album, Duration: s.Duration, Cover: s.CoverArt,
	}
}

func (s *Server) handleMusicLibrary(w http.ResponseWriter, r *http.Request) {
	s.dataMu.Lock()
	tracks := s.ds.MusicLibrary
	s.dataMu.Unlock()
	if tracks == nil {
		tracks = []MusicTrack{}
	}
	w.Header().Set("Cache-Control", "private, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"tracks": tracks})
}

func (s *Server) handleMusicEvents(w http.ResponseWriter, r *http.Request) {
	s.dataMu.Lock()
	events := s.ds.Music
	s.dataMu.Unlock()
	if events == nil {
		events = []MusicEvent{}
	}
	w.Header().Set("Cache-Control", "private, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
}

func (s *Server) handleMusicSearch(w http.ResponseWriter, r *http.Request) {
	if !s.navidromeConfigured() {
		writeJSON(w, http.StatusOK, map[string]any{"songs": []MusicTrack{}, "configured": false})
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" || len(q) > 200 {
		writeJSON(w, http.StatusOK, map[string]any{"songs": []MusicTrack{}, "configured": true})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	resp, err := s.navidromeJSON(ctx, "search3.view", url.Values{
		"query":       {q},
		"songCount":   {"40"},
		"albumCount":  {"8"},
		"artistCount": {"4"},
	})
	if err != nil {
		s.log.Warn("music search failed", "q", q, "err", err)
		writeJSON(w, http.StatusBadGateway, map[string]any{"songs": []MusicTrack{}, "error": "music search failed"})
		return
	}
	tracks := make([]MusicTrack, 0, len(resp.SearchResult3.Song))
	for _, song := range resp.SearchResult3.Song {
		tracks = append(tracks, musicTrackFromSong(song))
	}
	writeJSON(w, http.StatusOK, map[string]any{"songs": tracks, "configured": true})
}

type musicAlbum struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Artist    string `json:"artist"`
	Year      int    `json:"year"`
	Cover     string `json:"cover"`
	SongCount int    `json:"songCount"`
}

func albumFromSubsonic(a subsonicAlbum) musicAlbum {
	return musicAlbum{
		ID: a.ID, Name: a.Name, Artist: a.Artist, Year: a.Year,
		Cover: a.CoverArt, SongCount: a.SongCount,
	}
}

func (s *Server) handleMusicAlbums(w http.ResponseWriter, r *http.Request) {
	if !s.navidromeConfigured() {
		writeJSON(w, http.StatusOK, map[string]any{"albums": []musicAlbum{}, "hasMore": false})
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	size := 60
	offset := 0
	if n, err := strconv.Atoi(r.URL.Query().Get("size")); err == nil && n > 0 && n <= 100 {
		size = n
	}
	if n, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && n >= 0 {
		offset = n
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	var albums []subsonicAlbum
	hasMore := false
	if q != "" {
		resp, err := s.navidromeJSON(ctx, "search3.view", url.Values{
			"query": {q}, "albumCount": {strconv.Itoa(size)},
			"songCount": {"0"}, "artistCount": {"0"},
		})
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"albums": []musicAlbum{}, "hasMore": false, "error": "album search failed"})
			return
		}
		albums = resp.SearchResult3.Album
	} else {
		resp, err := s.navidromeJSON(ctx, "getAlbumList2.view", url.Values{
			"type": {"alphabeticalByName"}, "size": {strconv.Itoa(size)}, "offset": {strconv.Itoa(offset)},
		})
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"albums": []musicAlbum{}, "hasMore": false, "error": "album list failed"})
			return
		}
		albums = resp.AlbumList2.Album
		hasMore = len(albums) == size
	}
	rawCount := len(albums)
	out := make([]musicAlbum, 0, len(albums))
	for _, a := range albums {
		if strings.TrimSpace(a.Name) == "" {
			continue
		}
		out = append(out, albumFromSubsonic(a))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"albums": out, "hasMore": hasMore, "offset": offset, "nextOffset": offset + rawCount,
	})
}

func (s *Server) handleMusicAlbum(w http.ResponseWriter, r *http.Request) {
	if !s.navidromeConfigured() {
		http.Error(w, "music is not configured", http.StatusServiceUnavailable)
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		http.Error(w, "missing album id", http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	resp, err := s.navidromeJSON(ctx, "getAlbum.view", url.Values{"id": {id}})
	if err != nil || resp.Album == nil {
		http.Error(w, "album unavailable", http.StatusBadGateway)
		return
	}
	album := resp.Album
	tracks := make([]MusicTrack, 0, len(album.Song))
	for _, song := range album.Song {
		tracks = append(tracks, musicTrackFromSong(song))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"album":  albumFromSubsonic(subsonicAlbum{ID: album.ID, Name: album.Name, Artist: album.Artist, Year: album.Year, CoverArt: album.CoverArt, SongCount: len(album.Song)}),
		"tracks": tracks,
	})
}

func (s *Server) handleMusicStream(w http.ResponseWriter, r *http.Request) {
	if !s.navidromeConfigured() {
		http.Error(w, "music is not configured", http.StatusServiceUnavailable)
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		http.Error(w, "missing track id", http.StatusBadRequest)
		return
	}
	q := s.navidromeParams()
	q.Set("id", id)
	u := s.cfg.NavidromeURL + "/rest/stream.view?" + q.Encode()
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, u, nil)
	if err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	req.Header.Set("User-Agent", "life/0.1")
	if rng := r.Header.Get("Range"); rng != "" {
		req.Header.Set("Range", rng)
	}
	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		s.log.Warn("music stream failed", "id", id, "err", err)
		http.Error(w, "music stream failed", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	for _, h := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Last-Modified", "ETag"} {
		if v := resp.Header.Get(h); v != "" {
			w.Header().Set(h, v)
		}
	}
	if w.Header().Get("Cache-Control") == "" {
		w.Header().Set("Cache-Control", "private, max-age=86400")
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

func (s *Server) handleMusicCover(w http.ResponseWriter, r *http.Request) {
	if !s.navidromeConfigured() {
		http.NotFound(w, r)
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		http.NotFound(w, r)
		return
	}
	size := r.URL.Query().Get("size")
	if size == "" {
		size = "300"
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	q := s.navidromeParams()
	q.Set("id", id)
	q.Set("size", size)
	u := s.cfg.NavidromeURL + "/rest/getCoverArt.view?" + q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	req.Header.Set("User-Agent", "life/0.1")
	resp, err := s.client.Do(req)
	if err != nil {
		http.Error(w, "cover unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		http.NotFound(w, r)
		return
	}
	if ct := resp.Header.Get("Content-Type"); ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	w.Header().Set("Cache-Control", "private, max-age=2592000")
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, resp.Body)
}
