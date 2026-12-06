# API

The API uses JSON. All routes except `GET /healthz` and the login pages need a
valid session cookie.

## Login

```bash
curl -c cookie.txt -d 'user=admin&password=change-me' http://127.0.0.1:18080/login
```

## Main endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | Health and dataset range. Public. |
| GET | `/api/bootstrap` | Light dataset for the first screen. |
| GET | `/api/day/{date}` | One full day. |
| GET | `/api/period?from=&to=` | Days in a range with full details. |
| GET | `/api/search?q=&kind=&limit=` | Search the archive. |
| GET | `/api/calendar?date=&zoom=` | Calendar tiles. |
| GET | `/api/notes` | Notes list. |
| GET | `/api/notes/{id}` | One note. |
| POST | `/api/notes` | Create a note. |
| PATCH | `/api/notes/{id}` | Update a note. |
| DELETE | `/api/notes/{id}` | Delete a note. |
| GET | `/api/books` | Book list. |
| GET | `/api/media` | Films and series. |
| GET | `/api/media/cover/{id}` | Film or series poster. |
| GET | `/api/lyrics` | Russian lyrics list. |
| GET | `/api/lyrics/search?q=` | Full-text lyrics search. |
| GET | `/api/lyrics/{id}` | One lyric text. |
| GET | `/api/events` | Important events. |
| GET | `/api/event-photo/{file}` | Event photo. |
| GET | `/api/blog` | All visible blog posts. |
| POST | `/api/books` | Add a book. |
| POST | `/api/favorite/{kind}/{id}` | Toggle a favorite: `media`, `event` or `book`. |
| GET | `/api/music/events` | Music events. |
| GET | `/api/music/library` | Playable tracks. |
| GET | `/api/music/albums` | Albums from Navidrome. |
| GET | `/api/music/album/{id}` | One album and its tracks. |
| GET | `/api/music/stream/{id}` | Audio stream. |
| GET | `/api/person/{id}` | Person profile. |
| GET | `/api/thread?date=&thread=&platform=` | One message thread. |

## Files

- OpenAPI YAML: `/openapi.yaml` or `/api/openapi.yaml`
- OpenAPI JSON: `/openapi.json`
- Source files: `web/assets/openapi.yaml` and `web/assets/openapi.json`

## Examples

```bash
curl -b cookie.txt 'http://127.0.0.1:18080/api/day/2024-05-01'
curl -b cookie.txt 'http://127.0.0.1:18080/api/search?q=demo&limit=20'
curl -b cookie.txt 'http://127.0.0.1:18080/api/period?from=2024-05-01&to=2024-06-01'
```

## Errors

Errors use JSON:

```json
{ "error": "message" }
```

Common codes: `400` bad request, `401` not logged in, `404` not found,
`503` service not configured.
