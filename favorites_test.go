package main

import "testing"

func TestFavoritesOverrideDefaults(t *testing.T) {
	ds := &Dataset{
		Media:  []MediaItem{{ID: "movie_1", Favorite: true}, {ID: "movie_2"}},
		Events: []LifeEvent{{ID: "event_1", Featured: true}, {ID: "event_2"}},
		Books:  []Book{{ID: "book_1"}, {ID: "book_2"}},
	}
	applyFavoriteDefaults(ds)
	if !ds.Events[0].Favorite {
		t.Fatal("featured event should start as a favorite")
	}
	if ds.Events[1].Favorite {
		t.Fatal("plain event should not start as a favorite")
	}

	applyFavorites(ds, map[string]bool{
		favoriteKey("media", "movie_1"): false,
		favoriteKey("media", "movie_2"): true,
		favoriteKey("event", "event_1"): false,
		favoriteKey("book", "book_1"):   true,
		favoriteKey("book", "book_2"):   false,
	})
	if ds.Media[0].Favorite || !ds.Media[1].Favorite {
		t.Fatalf("media favorites = %v/%v", ds.Media[0].Favorite, ds.Media[1].Favorite)
	}
	if ds.Events[0].Favorite {
		t.Fatal("event override should remove the default favorite")
	}
	if !ds.Books[0].Favorite || ds.Books[1].Favorite {
		t.Fatalf("book favorites = %v/%v", ds.Books[0].Favorite, ds.Books[1].Favorite)
	}
}
