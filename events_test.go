package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadDatasetAttachesEvents(t *testing.T) {
	raw := `{"events":[{"id":"e1","date":"1992-06-15","title":"Rooster","photos":["rooster.jpg"],"featured":true}],"days":[]}`
	path := filepath.Join(t.TempDir(), "dataset.json")
	if err := os.WriteFile(path, []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	ds, err := LoadDataset(path)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := ds.Meta.EventsTotal, 1; got != want {
		t.Fatalf("events total = %d, want %d", got, want)
	}
	d := ds.ByDate["1992-06-15"]
	if d == nil {
		t.Fatal("event day was not attached")
	}
	if got, want := d.Events, 1; got != want {
		t.Fatalf("day events = %d, want %d", got, want)
	}
	if len(d.EventItems) != 1 || d.EventItems[0].Photo != "rooster.jpg" {
		t.Fatalf("event ref = %#v", d.EventItems)
	}
}

func TestBlogPostVisibility(t *testing.T) {
	owner := "Test User"
	cases := []struct {
		name string
		post Post
		want bool
	}{
		{"foreign wall post", Post{Platform: "vk", Kind: "post", Author: "Someone", Text: "one two three four five"}, false},
		{"wall comment", Post{Platform: "vk", Kind: "comment", Author: owner, Text: "one two three four five"}, false},
		{"short owner post", Post{Platform: "vk", Kind: "post", Author: owner, Text: "one two three four"}, false},
		{"owner post", Post{Platform: "vk", Kind: "post", Author: owner, Text: "one two three four five"}, true},
		{"wordpress post", Post{Platform: "wordpress", Kind: "post", Author: "wordpress", Text: "short"}, true},
		{"telegram post", Post{Platform: "telegram", Kind: "post", Author: "Travel", Text: "short"}, true},
	}
	for _, tc := range cases {
		if got := blogPostVisible(tc.post, owner); got != tc.want {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}
