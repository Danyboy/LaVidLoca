package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNormalizeMusicUsesTrackTitle(t *testing.T) {
	ds := &Dataset{Music: []MusicEvent{
		{
			Kind:   "spread",
			Title:  "Из музыки VK",
			Tracks: []MusicTrack{{Artist: "25/17", Title: "Звезда"}},
		},
		{
			Kind:   "spread",
			Title:  "Из музыки VK",
			Artist: "Someone",
			Tracks: []MusicTrack{{Artist: "Other", Title: "Song"}},
		},
		{
			Kind:   "spread",
			Title:  "A curated title",
			Tracks: []MusicTrack{{Artist: "Other", Title: "Song"}},
		},
		{
			Kind:   "mention",
			Title:  "Из музыки VK",
			Tracks: []MusicTrack{{Artist: "Other", Title: "Song"}},
		},
		{
			Kind:   "spread",
			Title:  "Из музыки VK",
			Tracks: []MusicTrack{{Artist: "A", Title: "One"}, {Artist: "B", Title: "Two"}},
		},
	}}
	ds.normalizeMusic()

	if got, want := ds.Music[0].Title, "Звезда"; got != want {
		t.Fatalf("title = %q, want %q", got, want)
	}
	if got, want := ds.Music[0].Artist, "25/17"; got != want {
		t.Fatalf("artist = %q, want %q", got, want)
	}
	if got, want := ds.Music[1].Artist, "Someone"; got != want {
		t.Fatalf("existing artist = %q, want %q", got, want)
	}
	if got, want := ds.Music[2].Title, "A curated title"; got != want {
		t.Fatalf("curated title = %q, want %q", got, want)
	}
	if got, want := ds.Music[3].Title, "Из музыки VK"; got != want {
		t.Fatalf("mention title = %q, want %q", got, want)
	}
	if got, want := ds.Music[4].Title, "Из музыки VK"; got != want {
		t.Fatalf("multi-track title = %q, want %q", got, want)
	}
}

func TestLoadDatasetNormalizesMusic(t *testing.T) {
	raw := `{"music":[{"id":"m","date":"2014-01-01","kind":"spread","title":"Из музыки VK","tracks":[{"artist":"A","title":"T"}]}],"days":[]}`
	path := filepath.Join(t.TempDir(), "dataset.json")
	if err := os.WriteFile(path, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	ds, err := LoadDataset(path)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := ds.Music[0].Title, "T"; got != want {
		t.Fatalf("title = %q, want %q", got, want)
	}
	if got, want := ds.Music[0].Artist, "A"; got != want {
		t.Fatalf("artist = %q, want %q", got, want)
	}
}

func TestLoadDatasetErrors(t *testing.T) {
	dir := t.TempDir()
	if _, err := LoadDataset(filepath.Join(dir, "missing.json")); err == nil {
		t.Fatal("missing file should fail")
	}
	badJSON := filepath.Join(dir, "bad.json")
	if err := os.WriteFile(badJSON, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadDataset(badJSON); err == nil {
		t.Fatal("invalid json should fail")
	}
	badDate := filepath.Join(dir, "bad-date.json")
	if err := os.WriteFile(badDate, []byte(`{"days":[{"date":"not-a-date"}]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadDataset(badDate); err == nil {
		t.Fatal("invalid day date should fail")
	}
}

func TestLoadDatasetDefaultsAndMediaEvents(t *testing.T) {
	raw := `{
		"meta":{"max_date":"2021-05-01"},
		"media":[
			{"id":"m1","title":"Film","type":"movie","date":"2019-02-03","year":2019},
			{"id":"m2","title":"No date","type":"movie","date":"bad"},
			{"id":"m3","title":"Later","type":"series","date":"2022-01-01"}
		],
		"events":[{"id":"e1","date":"2018-04-05","title":"Event","photos":["a.jpg"],"featured":true,"category":"trip"}],
		"days":[{"date":"2020-01-01","photo_count":1}],
		"books":[{"id":"b1","title":"Book"}]
	}`
	path := filepath.Join(t.TempDir(), "dataset.json")
	if err := os.WriteFile(path, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	ds, err := LoadDataset(path)
	if err != nil {
		t.Fatal(err)
	}
	if ds.Meta.MinDate != "1991-01-01" {
		t.Fatalf("default min date = %q", ds.Meta.MinDate)
	}
	if ds.Meta.MaxDate != "2022-01-01" {
		t.Fatalf("max date = %q, want 2022-01-01", ds.Meta.MaxDate)
	}
	if ds.Meta.MediaTotal != 3 || ds.Meta.EventsTotal != 1 {
		t.Fatalf("totals media=%d events=%d", ds.Meta.MediaTotal, ds.Meta.EventsTotal)
	}
	if _, ok := ds.ByDate["bad"]; ok {
		t.Fatal("invalid media date should not create a day")
	}
	eventDay := ds.ByDate["2018-04-05"]
	if eventDay == nil || eventDay.Events != 1 || len(eventDay.EventItems) != 1 {
		t.Fatalf("event day = %#v", eventDay)
	}
	if !ds.Events[0].Favorite {
		t.Fatal("featured event should default to favorite")
	}
	if eventDay.EventItems[0].Photo != "a.jpg" || eventDay.EventItems[0].Category != "trip" {
		t.Fatalf("event ref = %#v", eventDay.EventItems[0])
	}
	mediaDay := ds.ByDate["2019-02-03"]
	if mediaDay == nil || mediaDay.Media != 1 || len(mediaDay.MediaItems) != 1 || mediaDay.MediaItems[0].ID != "m1" {
		t.Fatalf("media day = %#v", mediaDay)
	}
	if !contains(mediaDay.Prov, "media") || !contains(eventDay.Prov, "events") {
		t.Fatalf("provenance not attached: media=%v event=%v", mediaDay.Prov, eventDay.Prov)
	}
	existing := ds.ByDate["2020-01-01"]
	if existing == nil || existing.PhotoCount != 1 {
		t.Fatalf("existing day lost: %#v", existing)
	}
}

func TestLoadDatasetPreservesExplicitMinDate(t *testing.T) {
	raw := `{"meta":{"min_date":"2001-02-03","max_date":"2002-03-04"},"days":[]}`
	path := filepath.Join(t.TempDir(), "dataset.json")
	if err := os.WriteFile(path, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	ds, err := LoadDataset(path)
	if err != nil {
		t.Fatal(err)
	}
	if ds.Meta.MinDate != "2001-02-03" || ds.Meta.MaxDate != "2002-03-04" {
		t.Fatalf("dates = %s..%s", ds.Meta.MinDate, ds.Meta.MaxDate)
	}
}
