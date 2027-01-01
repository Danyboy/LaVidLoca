package main

import (
	"strings"
	"testing"
	"time"
)

func TestCountryKey(t *testing.T) {
	cases := map[string]string{
		"Россия":             "RU",
		"Russian Federation": "RU",
		"Испания":            "ES",
		"Spain":              "ES",
		"Франция":            "FR",
		"France":             "FR",
		"Германия":           "DE",
		"Germany":            "DE",
		"Финляндия":          "FI",
		"Finland":            "FI",
		"Сербия":             "RS",
		"Serbia":             "RS",
		"Чехия":              "CZ",
		"Czech Republic":     "CZ",
		"Czechia":            "CZ",
		"Нидерланды":         "NL",
		"Netherlands":        "NL",
		"Атлантида":          "",
		"":                   "",
	}
	for in, want := range cases {
		if got := countryKey(in); got != want {
			t.Errorf("countryKey(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDateAndTimeHelpers(t *testing.T) {
	d, err := parseDate("2020-02-29")
	if err != nil || d.Format("2006-01-02") != "2020-02-29" {
		t.Fatalf("parseDate = %v, %v", d, err)
	}
	if _, err := parseDate("2020-02-30"); err == nil {
		t.Fatal("invalid date should fail")
	}
	if p, err := datePtr(""); p != nil || err != nil {
		t.Fatalf("empty datePtr = %v, %v", p, err)
	}
	if p, err := datePtr("2020-01-02"); p == nil || err != nil || p.Format("2006-01-02") != "2020-01-02" {
		t.Fatalf("datePtr = %v, %v", p, err)
	}
	if p, err := datePtr("bad"); p != nil || err == nil {
		t.Fatalf("invalid datePtr = %v, %v", p, err)
	}
	want := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
	if got := noteTime("2020-01-02T03:04:05Z"); !got.Equal(want) {
		t.Fatalf("noteTime = %v, want %v", got, want)
	}
	if got := noteTime("2020-01-02T05:04:05+02:00"); !got.Equal(want) {
		t.Fatalf("noteTime offset = %v, want %v", got, want)
	}
	if got := noteTime("bad"); !got.Equal(time.Unix(0, 0).UTC()) {
		t.Fatalf("invalid noteTime = %v", got)
	}
}

func TestSchemaContainsCoreTablesAndNoLyrics(t *testing.T) {
	lower := strings.ToLower(schemaSQL)
	for _, table := range []string{
		"life_days", "life_photos", "life_transactions", "life_notes", "life_note_history",
		"life_messages", "life_posts", "life_videos", "life_books",
		"life_workouts", "life_favorites", "life_config",
	} {
		if !strings.Contains(lower, "create table if not exists "+table) && !strings.Contains(lower, "create table "+table) {
			t.Errorf("schema missing table %s", table)
		}
	}
	if strings.Contains(lower, "lyrics") || strings.Contains(lower, "lyric") {
		t.Fatal("lyrics were removed from the project and must not return to the schema")
	}
}
