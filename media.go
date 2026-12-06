package main

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

func (s *Server) handleMediaCover(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s.dataMu.Lock()
	file := ""
	for _, item := range s.ds.Media {
		if item.ID == id {
			file = item.CoverFile
			break
		}
	}
	s.dataMu.Unlock()
	if file == "" || strings.ContainsAny(file, `/\`) || strings.Contains(file, "..") {
		http.NotFound(w, r)
		return
	}
	dir := s.cfg.MediaCoverDir
	if dir == "" {
		dir = "data/media_covers"
	}
	path := filepath.Join(dir, filepath.Base(file))
	if st, err := os.Stat(path); err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeFile(w, r, path)
}
