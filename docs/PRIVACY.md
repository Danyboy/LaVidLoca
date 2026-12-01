# Privacy

This project is designed for private personal data.

## Keep out of git

- `.env` and all secret files.
- `data/` and export archives.
- Photo caches and thumbnails.
- Database dumps.
- Personal config files.

The repository `.gitignore` already covers these paths.

## Public demo

`examples/demo.json` is synthetic. It has no real people, places or messages.

## Secrets

Use a strong `LIFE_PASSWORD`. Use a random `LIFE_SECRET`. Put the app behind
HTTPS. Do not share session cookies.

## AI tools

MCP and API clients need your login. Keep their configuration private. Do not
paste real credentials into public issues or chats.

## Before you publish

1. Run `git grep` for your name, domain, email and old paths.
2. Check the full history, not only the current files.
3. Remove old data snapshots and exports.
4. Rotate any key that was ever committed.
