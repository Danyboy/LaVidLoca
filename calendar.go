package main

import (
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

type calendarDay struct {
	Date     string       `json:"date"`
	Photo    *Photo       `json:"photo"`
	Photos   int          `json:"photos"`
	Messages int          `json:"messages"`
	Notes    int          `json:"notes"`
	Spend    float64      `json:"spend"`
	Music    []MusicTrack `json:"music,omitempty"`
	City     string       `json:"city,omitempty"`
}

type calendarGroupPhoto struct {
	ID   string `json:"id"`
	Date string `json:"date"`
}

type calendarGroup struct {
	Key      string               `json:"key"`
	From     string               `json:"from"`
	To       string               `json:"to"`
	Days     int                  `json:"days"`
	Photos   []calendarGroupPhoto `json:"photos"`
	Messages int                  `json:"messages"`
	Notes    int                  `json:"notes"`
	Spend    float64              `json:"spend"`
	Music    []MusicTrack         `json:"music,omitempty"`
}

func (s *Server) handleCalendarPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.calendarHTML)
}

func calendarRange(r *http.Request) (string, string) {
	from := strings.TrimSpace(r.URL.Query().Get("from"))
	to := strings.TrimSpace(r.URL.Query().Get("to"))
	if from == "" {
		from = "1990-01-01"
	}
	if to == "" {
		to = "2100-12-31"
	}
	if _, err := time.Parse("2006-01-02", from); err != nil {
		from = "1990-01-01"
	}
	if _, err := time.Parse("2006-01-02", to); err != nil {
		to = "2100-12-31"
	}
	if from > to {
		from, to = to, from
	}
	return from, to
}

func calendarLimit(r *http.Request) (int, int) {
	limit := 120
	offset := 0
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 && n <= 300 {
		limit = n
	}
	if n, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && n >= 0 {
		offset = n
	}
	return limit, offset
}

func pickDayPhoto(d *Day) *Photo {
	var pick *Photo
	for i := range d.Photos {
		p := &d.Photos[i]
		if p.ID == "" {
			continue
		}
		if pick == nil || (p.Favorite && !pick.Favorite) || (!p.Video && pick.Video) {
			pick = p
		}
	}
	return pick
}

func sampleGroupPhotos(all []calendarGroupPhoto, max int) []calendarGroupPhoto {
	if len(all) <= max {
		return all
	}
	out := make([]calendarGroupPhoto, 0, max)
	for i := 0; i < max; i++ {
		idx := i * (len(all) - 1) / (max - 1)
		out = append(out, all[idx])
	}
	return out
}

func groupKey(date, by string) string {
	if by == "year" {
		if len(date) >= 4 {
			return date[:4]
		}
		return date
	}
	if len(date) >= 7 {
		return date[:7]
	}
	return date
}

func groupRange(key, by string) (string, string) {
	if by == "year" {
		return key + "-01-01", key + "-12-31"
	}
	t, err := time.Parse("2006-01", key)
	if err != nil {
		return key + "-01", key + "-31"
	}
	return t.Format("2006-01-02"), t.AddDate(0, 1, -1).Format("2006-01-02")
}

func (s *Server) musicByGroup(by string) map[string][]MusicTrack {
	out := make(map[string][]MusicTrack)
	seen := make(map[string]map[string]bool)
	for _, ev := range s.ds.Music {
		day := ev.Day
		if day == "" {
			day = ev.Date
		}
		if day == "" {
			continue
		}
		key := groupKey(day, by)
		for _, tr := range ev.Tracks {
			if tr.ID == "" {
				continue
			}
			if seen[key] == nil {
				seen[key] = make(map[string]bool)
			}
			if seen[key][tr.ID] {
				continue
			}
			seen[key][tr.ID] = true
			if len(out[key]) < 5 {
				out[key] = append(out[key], tr)
			}
		}
	}
	return out
}

func (s *Server) handleCalendarAPI(w http.ResponseWriter, r *http.Request) {
	from, to := calendarRange(r)
	limit, offset := calendarLimit(r)

	musicByDay := make(map[string][]MusicTrack)
	seenMusic := make(map[string]map[string]bool)
	for _, ev := range s.ds.Music {
		day := ev.Day
		if day == "" {
			day = ev.Date
		}
		if day == "" {
			continue
		}
		for _, tr := range ev.Tracks {
			if tr.ID == "" {
				continue
			}
			if seenMusic[day] == nil {
				seenMusic[day] = make(map[string]bool)
			}
			if seenMusic[day][tr.ID] {
				continue
			}
			seenMusic[day][tr.ID] = true
			if len(musicByDay[day]) < 8 {
				musicByDay[day] = append(musicByDay[day], tr)
			}
		}
	}

	type dayEntry struct {
		day   *Day
		photo *Photo
	}
	entries := make([]dayEntry, 0)
	for i := range s.ds.Days {
		d := &s.ds.Days[i]
		if d.Date < from || d.Date > to {
			continue
		}
		photo := pickDayPhoto(d)
		if photo == nil {
			continue
		}
		entries = append(entries, dayEntry{day: d, photo: photo})
	}
	total := len(entries)
	sort.Slice(entries, func(i, j int) bool { return entries[i].day.Date > entries[j].day.Date })
	start := offset
	if start > total {
		start = total
	}
	end := start + limit
	if end > total {
		end = total
	}

	out := make([]calendarDay, 0, end-start)
	for _, e := range entries[start:end] {
		d := e.day
		out = append(out, calendarDay{
			Date:     d.Date,
			Photo:    e.photo,
			Photos:   d.PhotoCount,
			Messages: d.Messages + d.Telegram,
			Notes:    d.Notes,
			Spend:    d.Spend,
			Music:    musicByDay[d.Date],
			City:     d.City,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"days": out, "total": total, "hasMore": end < total, "from": from, "to": to,
	})
}

func (s *Server) handleCalendarGroups(w http.ResponseWriter, r *http.Request) {
	from, to := calendarRange(r)
	limit, offset := calendarLimit(r)
	by := strings.TrimSpace(r.URL.Query().Get("by"))
	if by != "year" {
		by = "month"
	}
	if limit > 200 {
		limit = 200
	}

	type groupAcc struct {
		key      string
		from     string
		to       string
		days     int
		photos   []calendarGroupPhoto
		messages int
		notes    int
		spend    float64
	}
	groups := make(map[string]*groupAcc)
	for i := range s.ds.Days {
		d := &s.ds.Days[i]
		if d.Date < from || d.Date > to {
			continue
		}
		photo := pickDayPhoto(d)
		if photo == nil {
			continue
		}
		key := groupKey(d.Date, by)
		g := groups[key]
		if g == nil {
			gf, gt := groupRange(key, by)
			g = &groupAcc{key: key, from: gf, to: gt}
			groups[key] = g
		}
		g.days++
		g.photos = append(g.photos, calendarGroupPhoto{ID: photo.ID, Date: d.Date})
		g.messages += d.Messages + d.Telegram
		g.notes += d.Notes
		g.spend += d.Spend
	}

	keys := make([]string, 0, len(groups))
	for k := range groups {
		keys = append(keys, k)
	}
	sort.Sort(sort.Reverse(sort.StringSlice(keys)))
	total := len(keys)
	start := offset
	if start > total {
		start = total
	}
	end := start + limit
	if end > total {
		end = total
	}
	music := s.musicByGroup(by)
	out := make([]calendarGroup, 0, end-start)
	for _, key := range keys[start:end] {
		g := groups[key]
		out = append(out, calendarGroup{
			Key:      g.key,
			From:     g.from,
			To:       g.to,
			Days:     g.days,
			Photos:   sampleGroupPhotos(g.photos, 6),
			Messages: g.messages,
			Notes:    g.notes,
			Spend:    g.spend,
			Music:    music[key],
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"groups": out, "total": total, "hasMore": end < total,
		"from": from, "to": to, "by": by,
	})
}
