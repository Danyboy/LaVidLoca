# Deploy

This is a single Go binary. It needs a writable data directory, a photo cache
directory, and optionally PostgreSQL and photo/music services.

## 1. Build

```bash
CGO_ENABLED=0 go build -o bin/life .
```

## 2. Configure

```bash
cp deploy/life.env.example .env
chmod 600 .env
```

Set your own login, password, secret, database and optional services.

## 3. Run

```bash
set -a; . ./.env; set +a
./bin/life -addr 127.0.0.1:18080 -data data/demo.json
```

Open `http://127.0.0.1:18080`.

## 4. systemd

```bash
cp deploy/life.service ~/.config/systemd/user/life.service
systemctl --user daemon-reload
systemctl --user enable --now life
```

Edit paths and the user in `deploy/life.service` first.

## 5. nginx

Copy `deploy/nginx.conf.example` to your nginx sites directory. Change the
domain, certificate paths and upstream address. Enable gzip for JSON.

## 6. Database

See [../docs/DEPLOY.md](../docs/DEPLOY.md).
