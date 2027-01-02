# Architecture

## Server

- `main.go` — flags, config, startup.
- `server.go` — HTTP routes, auth, pages, search, day and period endpoints.
- `assets.go` — content-hash asset fingerprinting for cache-safe HTML.
- `store.go` — PostgreSQL store and import.
- `data.go` — dataset types and JSON loader.
- `music.go` — Navidrome and music endpoints.
- `calendar.go` — calendar API.
- `schema.sql` — database schema.

## Web client

- `web/index.html` — map, timeline and day panel.
- `web/assets/app.js` — app orchestration.
- `web/assets/map.js` — MapLibre map.
- `web/assets/player.js` — music player.
- `web/assets/search.js` — search UI.
- `web/assets/i18n.js` — strings and `data-i18n`.
- `web/assets/icons.js` — SVG icons.
- `web/assets/focus.js` — modal focus trap.
- `web/assets/cache.js` — IndexedDB bootstrap cache.

Page modules: books, audio, notes, calendar, films, events, blog.

`web/assets/collection.js` and `collection.css` hold the shared search, tabs,
dialog, date and card helpers used by the collection-style rooms.

## Data flow

```text
sources -> raw files -> importers -> JSON dataset -> API -> web client
                                      |
                                      +-> PostgreSQL (optional)
```

The first request gets a light dataset. The client loads full days and periods
on demand.

## Design rules

- Data is separate from code.
- Unknown dates and places are valid values.
- Manual overrides are a separate layer.
- Importers are independent scripts.
- The API is the only interface for clients.
