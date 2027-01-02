# Deploy

## Build

```bash
CGO_ENABLED=0 go build -o bin/life .
```

## Configure

```bash
cp deploy/life.env.example .env
chmod 600 .env
```

Set `LIFE_PASSWORD`, `LIFE_SECRET` and `DATABASE_URL` if you use PostgreSQL.

## Database

```bash
sudo -u postgres psql -c "CREATE ROLE life LOGIN PASSWORD 'change-me';"
sudo -u postgres createdb -O life life
set -a; . ./.env; set +a
./bin/life -db-import -data data/full.json
```

The app applies `schema.sql` at startup.

## systemd

Edit paths in `deploy/life.service`. Then:

```bash
cp deploy/life.service ~/.config/systemd/user/life.service
systemctl --user daemon-reload
systemctl --user enable --now life
```

## nginx

Copy `deploy/nginx.conf.example`. Change the domain and certificate paths.
Enable HTTPS. Keep the app on localhost or a private network.

## Health

```bash
curl -s http://127.0.0.1:18080/healthz
```

## Backup

Back up PostgreSQL and the `data/` directory. Keep backups private. They contain
personal archive data.

## Cache busting and web assets

The server embeds the `web/` directory into the binary. On startup it computes
a short content hash for every CSS/JS/image referenced by an HTML page and
rewrites `/assets/...?v=<hash>` URLs automatically; no manual `?v=` bump is
needed. HTML is served with `Cache-Control: no-store`. Fingerprinted asset URLs
are cached as `immutable`, while stale or unversioned asset URLs revalidate with
`no-cache`. The static GitHub Pages build applies the same content hashes in
`scripts/build_pages.py`.

Because the web tree is embedded, deploy the whole `web/` directory (or at
least every changed file in it), not just a single page or asset, then rebuild
the binary:

```bash
COPYFILE_DISABLE=1 tar --no-xattrs -cf web.tar web
# on the server, in the app directory:
tar -xf - < web.tar
CGO_ENABLED=0 go build -o bin/life .
systemctl --user restart life.service
```
