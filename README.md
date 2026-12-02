# life

A personal life archive. It shows a map and a timeline of your days: photos,
places, messages, notes, spending, posts, books, workouts and music.

The app is a Go server with a small web client. It runs on a laptop, a phone,
or a home server. PostgreSQL is optional.

## What you get

- Map and timeline with life, 10-year, 3-year, year, quarter, month, week and day views.
- Day panel with photos, people, messages, notes, books, money and workouts.
- Year and month overview pages.
- Separate library, music and notes pages.
- Full-text search across the archive.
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
git clone https://github.com/OWNER/myLife.git
cd life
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

## How AI can work with this project

AI can use the project in three ways:

1. **MCP tools.** Search the archive, read a day, read a period, list books and
   open music albums.
2. **HTTP API.** Use the OpenAPI file to call the same endpoints from a script.
3. **Code work.** The repository is small. The server is Go. The client is plain
   JavaScript and CSS. There is no build step for the web client.

Do not give AI tools your real password in a public place. Use a local `.env`
file or a private MCP client configuration.

## Security

- Data files and `.env` are ignored by git.
- The server uses a signed cookie session.
- Login attempts are rate-limited.
- Change `LIFE_PASSWORD` and `LIFE_SECRET` before you start.
- Put the app behind HTTPS in production.

See [docs/PRIVACY.md](docs/PRIVACY.md).

## Live demo

The Pushkin demo runs on the real life app with a separate JSON dataset.
It needs no database.

- Real app: `https://life.example.com/pushkin/`
- Exit demo: `https://life.example.com/pushkin/exit`
- Static GitHub Pages version: `web/pushkin/index.html`
- GitHub Pages: `https://OWNER.github.io/myLife/`

The demo stays on until you open `/pushkin/exit`. The main archive is not changed.

Enable **Settings → Pages → Source: GitHub Actions** once in the repository.
For a private repository, GitHub Pages requires a paid plan; alternatively add a
`PAGES_TOKEN` secret (a PAT with `repo` or `pages:write`) and the workflow will
create the Pages site on its first run.

The workflow builds `_site` from `web/pushkin` and copies the demo photos from
`web/assets/demo-photos`, so the static page has no external image dependencies.

## Docs

- [Install](docs/INSTALL.md)
- [Data and importers](docs/DATA.md)
- [API](docs/API.md)
- [MCP](docs/MCP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Deploy](docs/DEPLOY.md)
- [Privacy](docs/PRIVACY.md)
- [Testing](docs/TESTING.md)

## License

MIT. See [LICENSE](LICENSE).
