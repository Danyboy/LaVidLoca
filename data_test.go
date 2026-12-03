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
