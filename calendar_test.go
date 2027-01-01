package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCalendarRangeAndLimit(t *testing.T) {
	cases := []struct {
		query    string
		from, to string
	}{
		{"", "1990-01-01", "2100-12-31"},
		{"?from=2020-01-01&to=2020-02-01", "2020-01-01", "2020-02-01"},
		{"?from=bad&to=2020-02-01", "1990-01-01", "2020-02-01"},
		{"?from=2020-03-01&to=2020-02-01", "2020-02-01", "2020-03-01"},
	}
	for _, tc := range cases {
		req := httptest.NewRequest("GET", "/api/calendar"+tc.query, nil)
		from, to := calendarRange(req)
		if from != tc.from || to != tc.to {
			t.Errorf("%q: range = %s..%s, want %s..%s", tc.query, from, to, tc.from, tc.to)
		}
	}
	limits := []struct {
		query         string
		limit, offset int
	}{
		{"", 120, 0},
		{"?limit=10&offset=5", 10, 5},
		{"?limit=999&offset=-1", 120, 0},
		{"?limit=0&offset=nan", 120, 0},
		{"?limit=300&offset=100", 300, 100},
	}
	for _, tc := range limits {
		req := httptest.NewRequest("GET", "/api/calendar"+tc.query, nil)
		limit, offset := calendarLimit(req)
		if limit != tc.limit || offset != tc.offset {
			t.Errorf("%q: limit/offset = %d/%d, want %d/%d", tc.query, limit, offset, tc.limit, tc.offset)
		}
	}
}

func TestPickDayPhoto(t *testing.T) {
	if pickDayPhoto(&Day{}) != nil {
		t.Fatal("empty day should have no photo")
	}
	day := &Day{Photos: []Photo{
		{ID: "", Favorite: true},
		{ID: "video", Video: true},
		{ID: "normal"},
	}}
	if got := pickDayPhoto(day); got == nil || got.ID != "normal" {
		t.Fatalf("preferred photo = %#v", got)
	}
	day.Photos = append(day.Photos, Photo{ID: "fav", Favorite: true, Video: true})
	if got := pickDayPhoto(day); got == nil || got.ID != "fav" {
		t.Fatalf("favorite photo = %#v", got)
	}
}

func TestSampleGroupPhotos(t *testing.T) {
	all := []calendarGroupPhoto{{ID: "a"}, {ID: "b"}, {ID: "c"}, {ID: "d"}}
	if got := sampleGroupPhotos(all, 10); len(got) != 4 {
		t.Fatalf("short sample = %d", len(got))
	}
	got := sampleGroupPhotos(all, 3)
	if len(got) != 3 || got[0].ID != "a" || got[1].ID != "b" || got[2].ID != "d" {
		t.Fatalf("sampled = %#v", got)
	}
	var many []calendarGroupPhoto
	for i := 0; i < 100; i++ {
		many = append(many, calendarGroupPhoto{ID: string(rune('A' + i%26))})
	}
	got = sampleGroupPhotos(many, 6)
	if len(got) != 6 || got[0].ID != many[0].ID || got[5].ID != many[99].ID {
		t.Fatalf("sample endpoints = %#v", got)
	}
}

func TestGroupKeyAndRange(t *testing.T) {
	if got := groupKey("2020-05-06", "year"); got != "2020" {
		t.Fatalf("year key = %q", got)
	}
	if got := groupKey("2020-05-06", "month"); got != "2020-05" {
		t.Fatalf("month key = %q", got)
	}
	if got := groupKey("20", "year"); got != "20" {
		t.Fatalf("short year key = %q", got)
	}
	if got := groupKey("2020", "month"); got != "2020" {
		t.Fatalf("short month key = %q", got)
	}
	from, to := groupRange("2020", "year")
	if from != "2020-01-01" || to != "2020-12-31" {
		t.Fatalf("year range = %s..%s", from, to)
	}
	from, to = groupRange("2020-02", "month")
	if from != "2020-02-01" || to != "2020-02-29" {
		t.Fatalf("leap month range = %s..%s", from, to)
	}
	from, to = groupRange("bad", "month")
	if from != "bad-01" || to != "bad-31" {
		t.Fatalf("bad month range = %s..%s", from, to)
	}
}

func calendarTestDataset() *Dataset {
	ds := newDatasetWithDays(
		Day{Date: "2020-01-02", Photos: []Photo{{ID: "p1"}, {ID: "vid", Video: true}}, PhotoCount: 2, Messages: 1, Telegram: 2, Notes: 3, Spend: 10, City: "Moscow"},
		Day{Date: "2020-01-10", Photos: []Photo{{ID: "p2", Favorite: true}, {ID: "p3"}}, PhotoCount: 2, Notes: 1, Spend: 5, City: "Kazan"},
		Day{Date: "2020-02-01"},
		Day{Date: "2021-03-04", Photos: []Photo{{ID: "p4"}}, PhotoCount: 1, Spend: 20},
	)
	ds.Music = []MusicEvent{
		{ID: "m1", Date: "2020-01-02", Tracks: []MusicTrack{{ID: "t1", Artist: "A", Title: "One"}, {ID: "t2", Artist: "B", Title: "Two"}}},
		{ID: "m2", Day: "2020-01-02", Tracks: []MusicTrack{{ID: "t1", Artist: "A", Title: "One"}, {ID: "t3", Artist: "C", Title: "Three"}}},
		{ID: "m3", Date: "2020-01-10", Tracks: []MusicTrack{{ID: "t4", Title: "Four"}, {Title: "No id"}}},
		{ID: "m4", Tracks: []MusicTrack{{ID: "t5"}}},
	}
	return ds
}

func TestMusicByGroup(t *testing.T) {
	srv := newTestServer(t, calendarTestDataset(), nil)
	month := srv.musicByGroup("month")
	if got := month["2020-01"]; len(got) != 4 || got[0].ID != "t1" || got[1].ID != "t2" || got[2].ID != "t3" || got[3].ID != "t4" {
		t.Fatalf("month music = %#v", got)
	}
	year := srv.musicByGroup("year")
	if got := year["2020"]; len(got) != 4 {
		t.Fatalf("year music = %#v", got)
	}
	// Entries without a day are ignored.
	for _, tracks := range month {
		for _, tr := range tracks {
			if tr.ID == "t5" {
				t.Fatal("music without a day should be skipped")
			}
		}
	}
}

func TestHandleCalendarAPI(t *testing.T) {
	srv := newTestServer(t, calendarTestDataset(), nil)
	req := httptest.NewRequest("GET", "/api/calendar?from=2020-01-01&to=2020-12-31&limit=1", nil)
	rec := httptest.NewRecorder()
	srv.handleCalendarAPI(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	var out struct {
		Days    []calendarDay `json:"days"`
		Total   int           `json:"total"`
		HasMore bool          `json:"hasMore"`
		From    string        `json:"from"`
		To      string        `json:"to"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.Total != 2 || !out.HasMore || len(out.Days) != 1 {
		t.Fatalf("response = %#v", out)
	}
	day := out.Days[0]
	if day.Date != "2020-01-10" || day.Photo == nil || day.Photo.ID != "p2" {
		t.Fatalf("first day = %#v", day)
	}
	if day.Photos != 2 || day.Notes != 1 || day.Spend != 5 || day.City != "Kazan" || day.Messages != 0 {
		t.Fatalf("day metrics = %#v", day)
	}
	if len(day.Music) != 1 || day.Music[0].ID != "t4" {
		t.Fatalf("day music = %#v", day.Music)
	}

	req = httptest.NewRequest("GET", "/api/calendar?from=2020-01-01&to=2020-12-31&limit=1&offset=1", nil)
	rec = httptest.NewRecorder()
	srv.handleCalendarAPI(rec, req)
	out.Days = nil
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Days) != 1 || out.Days[0].Date != "2020-01-02" || out.Days[0].Messages != 3 {
		t.Fatalf("second page = %#v", out)
	}
	if len(out.Days[0].Music) != 3 || out.Days[0].Music[0].ID != "t1" {
		t.Fatalf("deduped day music = %#v", out.Days[0].Music)
	}
}

func TestHandleCalendarGroups(t *testing.T) {
	srv := newTestServer(t, calendarTestDataset(), nil)
	req := httptest.NewRequest("GET", "/api/calendar/groups?by=month&from=2020-01-01&to=2021-12-31", nil)
	rec := httptest.NewRecorder()
	srv.handleCalendarGroups(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	var out struct {
		Groups  []calendarGroup `json:"groups"`
		Total   int             `json:"total"`
		HasMore bool            `json:"hasMore"`
		By      string          `json:"by"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.Total != 2 || len(out.Groups) != 2 || out.HasMore || out.By != "month" {
		t.Fatalf("groups = %#v", out)
	}
	if out.Groups[0].Key != "2021-03" || out.Groups[0].From != "2021-03-01" || out.Groups[0].To != "2021-03-31" {
		t.Fatalf("first group = %#v", out.Groups[0])
	}
	jan := out.Groups[1]
	if jan.Key != "2020-01" || jan.Days != 2 || len(jan.Photos) != 2 {
		t.Fatalf("january group = %#v", jan)
	}
	if jan.Messages != 3 || jan.Notes != 4 || jan.Spend != 15 {
		t.Fatalf("january totals = %#v", jan)
	}
	if len(jan.Music) != 4 {
		t.Fatalf("january music = %#v", jan.Music)
	}

	req = httptest.NewRequest("GET", "/api/calendar/groups?by=year&from=2020-01-01&to=2021-12-31&limit=1&offset=1", nil)
	rec = httptest.NewRecorder()
	srv.handleCalendarGroups(rec, req)
	out.Groups = nil
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.Total != 2 || len(out.Groups) != 1 || out.HasMore || out.By != "year" {
		t.Fatalf("year groups = %#v", out)
	}
	if out.Groups[0].Key != "2020" || out.Groups[0].From != "2020-01-01" || out.Groups[0].To != "2020-12-31" {
		t.Fatalf("year group = %#v", out.Groups[0])
	}

	// Unknown by falls back to month, and limit is capped to 200.
	req = httptest.NewRequest("GET", "/api/calendar/groups?by=week&limit=999", nil)
	rec = httptest.NewRecorder()
	srv.handleCalendarGroups(rec, req)
	out.Groups = nil
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.By != "month" {
		t.Fatalf("by = %q", out.By)
	}
}
