# Data

The app reads one JSON dataset. The dataset has days, periods, places, people,
books, workouts, music events, films, important events and lyrics.

## Minimal dataset

```json
{
  "meta": { "min_date": "2024-01-01", "max_date": "2024-01-03" },
  "periods": [],
  "devices": [],
  "places": [],
  "trips": [],
  "people": [],
  "books": [],
  "workouts": [],
  "music": [],
  "music_library": [],
  "media": [],
  "events": [],
  "lyrics": [],
  "days": [
    { "date": "2024-01-01", "photos": [], "note_items": [], "message_items": [], "transactions": [] }
  ]
}
```

A full example is in `examples/demo.json`.

## Demo datasets

The public demos have two datasets each:

- `web/pushkin/data/pushkin.json` — Pushkin, Russian.
- `web/pushkin/data/pushkin.en.json` — Pushkin, English.
- `web/einstein/data/einstein.json` — Einstein, Russian.
- `web/einstein/data/einstein.en.json` — Einstein, English.

The server chooses one from the `life_demo` kind and `life_demo_lang` cookie,
falling back to `Accept-Language`. The static Pushkin demo uses the browser
language in the same way.

## Money

Transactions use a signed amount: positive values are expenses, negative
values are income. `amount_rub` follows the same sign. The day's `spend` and
`income` fields are positive aggregates. The client renders expenses with `−`
and income with `+`.

## Add your own data

1. Copy `scripts/demo_config.example.json` to `scripts/demo_config.json`.
2. Set your birth date, places and periods.
3. Export each source. The scripts write JSON files to `data/`.
4. Build the dataset:

```bash
python3 scripts/build_dataset.py \
  --base data/base.json \
  --config scripts/demo_config.json \
  --out data/demo.json
```

Use `--base` for an existing dataset. The builder replaces only the sources
that you provide.

## Importers

| Source | Script | Output |
|---|---|---|
| Photos and places | `scripts/immich_export.py` | `data/demo.json` |
| Money | `scripts/money_export.py` | `data/money.json` |
| VK HTML export | `scripts/vk_html_export.py` | `data/vk.json`, `data/vk_posts.json` |
| Telegram | `scripts/telegram_export.py` | `data/telegram.json` |
| Telegram blogs with photos | `scripts/telegram_blogs_export.py` | `data/telegram_blogs.json`, `data/post_photos/` |
| Notes | `scripts/notes_export.py` | `data/notes.json` |
| Apple Notes | `scripts/apple_notes_export.py` | `data/apple_notes.json` |
| Books | `scripts/merge_books.py` | `data/books.json` |
| Apple Books | `scripts/apple_books_export.py` | `data/apple_books.json` |
| Music | `scripts/music_export.py` | `data/music.json` |
| Russian lyrics | `scripts/lyrics_export.py` | `data/lyrics.json` |
| Embedded file lyrics | `scripts/lyrics_file_scan.py` | `data/lyrics_files.json` |
| Lyrics merge / LRCLIB | `scripts/lyrics_merge.py`, `scripts/lyrics_web.py` | `data/lyrics.json` |
| Films and series | `scripts/media_export.py` | `data/media.json` |
| Film and series covers | `scripts/media_covers.py` | `data/media_covers/` |
| Important events | `scripts/events_export.py` | `data/events.json`, `data/event_photos/` |
| Apple Music | `scripts/apple_music_export.py` | `data/apple_music.json` |
| YouTube | `scripts/youtube_export.py` | `data/youtube.json` |
| WordPress site | `scripts/site_export.py` | `data/site_posts.json` |
| Health | `scripts/health_export.py` | `data/health.json` |
| People | `scripts/people_map.py` | `data/people.json` |

### Films and series

`scripts/media_export.py` reads the Plex library database and your notes/VK
exports. It uses the Plex account name and the VK owner name only as command
arguments, so neither is stored in the repository:

```bash
python3 scripts/media_export.py   --plex-db "/path/to/com.plexapp.plugins.library.db"   --notes data/notes_merged.json   --vk data/vk_posts.json   --plex-account YOUR_PLEX_USER   --owner-name "YOUR NAME"   --out data/media.json
```

The output is personal and stays under the ignored `data/` directory.

Plex already has posters on disk. `scripts/media_covers.py` maps each Plex
item to its metadata bundle, copies the poster into `data/media_covers/`,
shrinks it if Pillow is installed (360 px wide by default) and writes a
`cover_file` field back to `data/media.json`. It needs no Plex token and no
network access:

```bash
python3 scripts/media_covers.py \
  --media data/media.json \
  --plex-db "/path/to/com.plexapp.plugins.library.db" \
  --metadata-root "/path/to/Plex Media Server/Metadata"
```

### Lyrics

`scripts/lyrics_export.py` reads the playlists from Navidrome through the
Subsonic/OpenSubsonic API, deduplicates tracks by song id and asks Navidrome for
lyrics with `getLyricsBySongId` (with `getLyrics` as a fallback). It keeps only
texts that are predominantly Russian, so English and instrumental tracks are
skipped. The output is `data/lyrics.json` and stays under the ignored `data/`
directory.

```bash
set -a; . ./.env; set +a
python3 scripts/lyrics_export.py --workers 8 --out data/lyrics.json
```

The app exposes the collection through `/api/lyrics` and full-text search
through `/api/lyrics/search?q=...`.

If Navidrome has no text for a track, `scripts/lyrics_file_scan.py` reads
embedded lyrics tags from the audio files with Mutagen. `scripts/lyrics_merge.py`
maps those file tags back to Navidrome song ids. Finally,
`scripts/lyrics_web.py` asks LRCLIB for still-missing Russian texts; it sends
one request at a time, identifies itself to the API and honours `Retry-After`.

```bash
python3 scripts/lyrics_file_scan.py --root /path/to/music --out data/lyrics_files.json
python3 scripts/lyrics_merge.py --lyrics data/lyrics.json --files data/lyrics_files.json
python3 scripts/lyrics_web.py --lyrics data/lyrics.json --delay 0.65
```

### Important events and the blog room

`scripts/events_export.py` reads a private plan in `data/events_plan.json`.
The plan is the editorial layer: which site posts matter, their categories and
optional hand-written events with a local photo. The script fetches the post
text, date and lead image from WordPress, downloads the images to
`data/event_photos/`, and writes `data/events.json`. Nothing under `data/` is
committed.

```bash
python3 scripts/events_export.py \
  --plan data/events_plan.json \
  --out data/events.json \
  --photo-dir data/event_photos
```

The blog room uses the posts already attached to days. Set
`LIFE_OWNER_NAME` (or pass `--owner-name` to the builder) to the name used on
your VK wall. Foreign VK wall posts, VK comments and the owner's posts shorter
than five words are filtered out. Site and Telegram posts stay in the
collection.

Telegram HTML exports now keep the chat title on every post. Set
`LIFE_BLOG_TELEGRAM_CHATS` to the chat titles that should be visible by default,
separated by `|` (chat titles may contain commas). The blog page also has a
chat picker, so the selection can be changed without rebuilding the server.


Copy `scripts/music_curated.example.json` to `scripts/music_curated.json` if
you want to add your own music releases.

## Import blog posts into PostgreSQL

```bash
./bin/life -import-posts data/telegram_blogs.json
```

The command copies nothing. Put post photos in `data/post_photos` first, or use
`--photo-out` in the export script.

## Merge notes, books and music

```bash
python3 scripts/apply_merged.py \
  --base data/demo.json \
  --notes data/notes_merged.json \
  --books data/books_merged.json \
  --music data/music_merged.json \
  --config scripts/demo_config.json \
  --out data/full.json
```

## Privacy

Data files are ignored by git. Keep `data/`, `.env` and export archives out of
the repository. See [PRIVACY.md](PRIVACY.md).
