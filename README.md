<p align="left"><img src="web/assets/icon-192.png" alt="life" width="64"></p>

# life

A personal life archive. It shows a map and a timeline of your days: photos,
places, messages, notes, spending, posts, books, workouts and music.

The app is a Go server with a small web client. It runs on a laptop, a phone,
or a home server. PostgreSQL is optional.

## Web app

The web client is embedded in the Go binary and served from `/`; there is no
separate frontend build. It is responsive, works in a normal browser and can be
added to the home screen as a standalone app. On a phone it uses bottom
navigation, and includes the map, timeline, day and period views, search, the
library, notes, music and a photo viewer.

## What you get

- Map and timeline with life, 10-year, 3-year, year, quarter, month, week and day views.
- Day panel with photos, people, messages, notes, books, money and workouts.
- Year and month overview pages.
- Separate library, films, events, blog and notes pages.
- Full-text search across the archive.
- Films and series with Plex watch history, ratings, notes, posters and a year-by-year view.
- Favorites for films, events and books.
- A lyrics room with full-text search across Navidrome playlists, embedded tags and LRCLIB, backed by a standalone `lyrics.example.com` service.
- A photo shelf of important events with links back to the timeline.
- One blog room for site, Telegram and the owner's VK wall.
- Four themes, including a system theme.
- Mobile layout with bottom navigation.
- JSON API and OpenAPI file.
- MCP server for AI tools.

## Requirements

- Go 1.24 or newer.
- A JSON dataset, or PostgreSQL.
- Optional: Immich for photos.
- Optional: Navidrome for music.

## Quick start

```bash
git clone https://github.com/Danyboy/LaVidLoca.git
cd myLife
mkdir -p data bin
cp examples/demo.json data/demo.json
cp deploy/life.env.example .env
# Edit .env. Set LIFE_PASSWORD and LIFE_SECRET.
set -a; . ./.env; set +a
go build -o bin/life .
./bin/life -addr 127.0.0.1:18080 -data data/demo.json
```

Open `http://127.0.0.1:18080`.

The demo file has synthetic data. It has no personal data.

## Add your data

1. Copy `scripts/demo_config.example.json` to `scripts/demo_config.json`.
2. Edit the file. Set your birth date, places and periods.
3. Export data from your sources. See [docs/DATA.md](docs/DATA.md).
4. Build the dataset:

```bash
python3 scripts/build_dataset.py --base data/base.json --config scripts/demo_config.json --out data/demo.json
```

You can also import one JSON file directly. The file must follow the dataset
schema in [docs/DATA.md](docs/DATA.md).

The server reads JSON when `DATABASE_URL` is empty. It reads PostgreSQL when
`DATABASE_URL` is set.

## API

The API uses JSON and cookie login.

- OpenAPI file: [`web/assets/openapi.yaml`](web/assets/openapi.yaml)
- Download: `/openapi.yaml` or `/api/openapi.yaml`
- JSON version: `/openapi.json`
- Short guide: [docs/API.md](docs/API.md)

## MCP

The MCP server lets AI tools read the archive.

```bash
go run ./cmd/life-mcp
```

Set these variables:

```bash
LIFE_URL=http://127.0.0.1:18080
LIFE_USER=admin
LIFE_PASSWORD=change-me
```

See [docs/MCP.md](docs/MCP.md) for client configuration.

## Demos

The archive includes two public demos: Pushkin and Einstein. With the server
running, open `/pushkin/` or `/einstein/`; `/pushkin/exit` and `/einstein/exit`
return to the personal archive.

The demos follow the browser language: Russian for `ru-*`, English otherwise.
The interface and the story always use the same language.

The Pushkin demo also has a standalone static build in [`web/pushkin`](web/pushkin).
The workflow in `.github/workflows/pages.yml` can publish it to GitHub Pages;
enable Pages in the repository settings if you want the static version too.

<p align="center">
  <img src="docs/images/pushkin-demo.jpg" alt="Pushkin demo in life: 1 June 1827, portrait by Orest Kiprensky" width="360">
  <br>
  <sub>1 June 1827. Kiprensky's portrait is in the public domain. <a href="docs/ATTRIBUTION.md">Image credits</a>.</sub>
</p>

The static page contains no personal data: it uses the demo photos from
`web/assets/demo-photos`, so it has no external image dependencies. For a
private repository, GitHub Pages requires a paid plan; alternatively add a
`PAGES_TOKEN` secret (a PAT with `repo` or `pages:write`) and the workflow can
create the Pages site on its first run.

## Docs

- [Install](docs/INSTALL.md)
- [Data and importers](docs/DATA.md)
- [API](docs/API.md)
- [MCP](docs/MCP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Deploy](docs/DEPLOY.md)
- [Privacy](docs/PRIVACY.md)
- [Attribution](docs/ATTRIBUTION.md)
- [Testing](docs/TESTING.md)

## License

MIT. See [LICENSE](LICENSE).
