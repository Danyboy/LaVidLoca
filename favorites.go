package main

import (
	"encoding/json"
	"io"
	"net/http"
)

type favoriteRequest struct {
	Favorite bool `json:"favorite"`
}

func (s *Server) handleFavorite(w http.ResponseWriter, r *http.Request) {
	kind := r.PathValue("kind")
	id := r.PathValue("id")
	if id == "" || (kind != "media" && kind != "event" && kind != "book") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad favorite target"})
		return
	}
	if s.store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database is not configured"})
		return
	}
	var req favoriteRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad json"})
		return
	}
	if err := s.store.SaveFavorite(r.Context(), kind, id, req.Favorite); err != nil {
		s.log.Error("save favorite failed", "kind", kind, "id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save failed"})
		return
	}

	found := false
	s.dataMu.Lock()
	switch kind {
	case "media":
		for i := range s.ds.Media {
			if s.ds.Media[i].ID == id {
				s.ds.Media[i].Favorite = req.Favorite
				found = true
				break
			}
		}
		for i := range s.ds.Days {
			for j := range s.ds.Days[i].MediaItems {
				if s.ds.Days[i].MediaItems[j].ID == id {
					s.ds.Days[i].MediaItems[j].Favorite = req.Favorite
				}
			}
		}
	case "event":
		for i := range s.ds.Events {
			if s.ds.Events[i].ID == id {
				s.ds.Events[i].Favorite = req.Favorite
				found = true
				break
			}
		}
		for i := range s.ds.Days {
			for j := range s.ds.Days[i].EventItems {
				if s.ds.Days[i].EventItems[j].ID == id {
					s.ds.Days[i].EventItems[j].Favorite = req.Favorite
				}
			}
		}
	case "book":
		for i := range s.ds.Books {
			if s.ds.Books[i].ID == id {
				s.ds.Books[i].Favorite = req.Favorite
				found = true
				break
			}
		}
	}
	s.dataMu.Unlock()

	if !found {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	s.invalidateBootstrap()
	writeJSON(w, http.StatusOK, map[string]any{
		"kind": kind, "id": id, "favorite": req.Favorite,
	})
}
