package main

import (
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

func (s *Server) handleEventsPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.eventsHTML)
}

func (s *Server) handleEventsList(w http.ResponseWriter, r *http.Request) {
	s.dataMu.Lock()
	items := make([]LifeEvent, len(s.ds.Events))
	copy(items, s.ds.Events)
	meta := s.ds.Meta
	s.dataMu.Unlock()

	sort.SliceStable(items, func(i, j int) bool {
		if items[i].Date != items[j].Date {
			return items[i].Date < items[j].Date
		}
		return items[i].Title < items[j].Title
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"meta":  meta,
	})
}

func (s *Server) handleEventPhoto(w http.ResponseWriter, r *http.Request) {
	name := filepath.Base(r.PathValue("file"))
	if name == "" || name == "." || name == "/" || strings.ContainsAny(name, `/\`) || strings.Contains(name, "..") {
		http.NotFound(w, r)
		return
	}
	dir := s.cfg.EventPhotoDir
	if dir == "" {
		dir = "data/event_photos"
	}
	path := filepath.Join(dir, name)
	if st, err := os.Stat(path); err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=86400")
	http.ServeFile(w, r, path)
}

func (s *Server) handleBlogPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(s.blogHTML)
}

func ownerPost(p Post, owner string) bool {
	if p.Platform == "wordpress" {
		return true
	}
	name := strings.TrimSpace(owner)
	if name == "" {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(p.Author), name)
}

func (s *Server) ownerPost(p Post) bool {
	return ownerPost(p, s.cfg.OwnerName)
}

func wordCount(value string) int {
	return len(strings.Fields(value))
}

// blogPostVisible applies the editorial rule for the blog room:
//   - VK comments and posts on other people's walls are not blog entries;
//   - only the owner's VK wall posts are kept;
//   - the owner's very short posts are hidden.
//
// Site and Telegram entries stay in the collection even when they are short:
// they are project posts, not fragments of a wall conversation.
func blogPostVisible(p Post, owner string) bool {
	if p.Platform == "vk" {
		if p.Kind != "" && p.Kind != "post" {
			return false
		}
		if !ownerPost(p, owner) {
			return false
		}
	}
	if p.Platform == "vk" && ownerPost(p, owner) && wordCount(p.Text) < 5 {
		return false
	}
	return true
}

func (s *Server) blogPostVisible(p Post) bool {
	return blogPostVisible(p, s.cfg.OwnerName)
}

func filterBlogPosts(ds *Dataset, owner string) {
	for i := range ds.Days {
		d := &ds.Days[i]
		if len(d.PostItems) == 0 {
			continue
		}
		kept := d.PostItems[:0]
		for _, p := range d.PostItems {
			if blogPostVisible(p, owner) {
				kept = append(kept, p)
			}
		}
		d.PostItems = kept
		d.Posts = len(kept)
	}
}

func (s *Server) handleBlogList(w http.ResponseWriter, r *http.Request) {
	s.dataMu.Lock()
	seen := make(map[string]bool)
	posts := make([]Post, 0, 512)
	for i := range s.ds.Days {
		for _, p := range s.ds.Days[i].PostItems {
			if seen[p.ID] || !s.blogPostVisible(p) {
				continue
			}
			seen[p.ID] = true
			if p.Date == "" {
				p.Date = s.ds.Days[i].Date
			}
			posts = append(posts, p)
		}
	}
	s.dataMu.Unlock()

	sort.SliceStable(posts, func(i, j int) bool {
		if posts[i].Date != posts[j].Date {
			return posts[i].Date > posts[j].Date
		}
		if posts[i].Time != posts[j].Time {
			return posts[i].Time > posts[j].Time
		}
		return posts[i].ID < posts[j].ID
	})
	byPlatform := map[string]int{}
	authors := map[string]int{}
	telegramChats := map[string]int{}
	for _, p := range posts {
		platform := p.Platform
		if platform == "" {
			platform = "other"
		}
		byPlatform[platform]++
		if p.Author != "" {
			authors[p.Author]++
		}
		if platform == "telegram" {
			chat := p.Chat
			if chat == "" {
				chat = p.Author
			}
			if chat != "" {
				telegramChats[chat]++
			}
		}
	}
	chats := make([]map[string]any, 0, len(telegramChats))
	for name, count := range telegramChats {
		chats = append(chats, map[string]any{"title": name, "count": count})
	}
	sort.Slice(chats, func(i, j int) bool {
		return chats[i]["title"].(string) < chats[j]["title"].(string)
	})
	defaultChats := make([]string, 0, 4)
	for _, name := range strings.Split(s.cfg.BlogChats, "|") {
		name = strings.TrimSpace(name)
		if name != "" {
			defaultChats = append(defaultChats, name)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"posts": posts,
		"meta": map[string]any{
			"total":          len(posts),
			"by_platform":    byPlatform,
			"authors":        authors,
			"telegram_chats": chats,
			"default_chats":  defaultChats,
		},
	})
}
