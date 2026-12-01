# Install

## 1. Get the code

```bash
git clone https://github.com/OWNER/myLife.git
cd life
```

## 2. Set secrets

```bash
cp deploy/life.env.example .env
chmod 600 .env
```

Edit `.env`:

- `LIFE_USER` — your login.
- `LIFE_PASSWORD` — a strong password.
- `LIFE_SECRET` — 32 random bytes in hex.

Generate a secret:

```bash
openssl rand -hex 32
```

## 3. Get a dataset

Use the synthetic demo:

```bash
mkdir -p data bin
cp examples/demo.json data/demo.json
```

Or build your own dataset. See [DATA.md](DATA.md).

## 4. Build and run

```bash
set -a; . ./.env; set +a
go build -o bin/life .
./bin/life -addr 127.0.0.1:18080 -data data/demo.json
```

Open `http://127.0.0.1:18080`.

## 5. PostgreSQL (optional)

Set `DATABASE_URL` in `.env`. Then import the JSON dataset:

```bash
set -a; . ./.env; set +a
./bin/life -db-import -data data/demo.json
./bin/life -addr 127.0.0.1:18080
```

The schema is in `migrations/schema.sql`.

## 6. Production

See [DEPLOY.md](DEPLOY.md).
