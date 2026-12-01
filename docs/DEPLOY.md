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

The app applies `migrations/schema.sql` at startup.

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
