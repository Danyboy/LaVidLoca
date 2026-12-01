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

func (s *Server) handleCalendarPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.calendarHTML)
}

func (s *Server) handleCalendarAPI(w http.ResponseWriter, r *http.Request) {
	from := strings.TrimSpace(r.URL.Query().Get("from"))
	to := strings.TrimSpace(r.URL.Query().Get("to"))
	if from == "" {
		from = s.ds.Meta.MinDate
	}
	if to == "" {
		to = s.ds.Meta.MaxDate
	}
	if _, err := time.Parse("2006-01-02", from); err != nil {
		from = s.ds.Meta.MinDate
	}
	if _, err := time.Parse("2006-01-02", to); err != nil {
		to = s.ds.Meta.MaxDate
	}
	if from > to {
		from, to = to, from
	}
	limit := 120
	offset := 0
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 && n <= 300 {
		limit = n
	}
	if n, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && n >= 0 {
		offset = n
	}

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

	days := make([]*Day, 0)
	for i := range s.ds.Days {
		d := &s.ds.Days[i]
		if d.Date < from || d.Date > to {
			continue
		}
		var pick *Photo
		for j := range d.Photos {
			p := &d.Photos[j]
			if p.ID == "" {
				continue
			}
			if pick == nil || (p.Favorite && !pick.Favorite) || (!p.Video && pick.Video) {
				pick = p
			}
		}
		if pick == nil {
			continue
		}
		days = append(days, d)
	}
	total := len(days)
	sort.Slice(days, func(i, j int) bool { return days[i].Date > days[j].Date })
	start := offset
	if start > total {
		start = total
	}
	end := start + limit
	if end > total {
		end = total
	}

	out := make([]calendarDay, 0, end-start)
	for _, d := range days[start:end] {
		var pick *Photo
		for j := range d.Photos {
			p := &d.Photos[j]
			if p.ID == "" {
				continue
			}
			if pick == nil || (p.Favorite && !pick.Favorite) || (!p.Video && pick.Video) {
				pick = p
			}
		}
		if pick == nil {
			continue
		}
		out = append(out, calendarDay{
			Date:     d.Date,
			Photo:    pick,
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
