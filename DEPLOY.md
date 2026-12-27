# Deploying OpenApply

OpenApply is a single Node 22 process that serves the built React SPA and the REST API from one port. Storage is either **PostgreSQL** (set `DATABASE_URL`; schema is created automatically on first start) or a local **SQLite file** (default, zero config). The repository ships a multi-stage `Dockerfile` (with headless Chromium for the apply engine) and a `docker-compose.yml`.

## Current live deployment

| Item | Value |
| --- | --- |
| Source | <https://github.com/karthik-suru/openapply> (public, MIT) |
| Live app | <https://openapply-production-d17edfae.up.railway.app> |
| Health check | <https://openapply-production-d17edfae.up.railway.app/api/health> |
| Host | Railway — project `openapply`: service `openapply` (app) + service `Postgres` (database), region `ams` (Amsterdam) |
| Volume | `openapply-volume` (500 MB) mounted at `/app/data` — receipt screenshots (`apply-shots/`) |
| Runtime | `Dockerfile` (`railway.json` selects the Dockerfile builder; health check `/api/health`) |
| Data | PostgreSQL (`DATABASE_URL` references `Postgres` over Railway's private network) — users, sessions, resumes, job cache, applications, answer bank, apply runs; receipts on the volume |

Environment variables set on the `openapply` service: `DATABASE_URL=${{Postgres.DATABASE_URL}}` (Railway resolves this to `postgresql://postgres:…@postgres.railway.internal:5432/railway`), `PORT=8787`, `APP_URL=https://openapply-production-d17edfae.up.railway.app`, `ADMIN_EMAILS=karthik939075@gmail.com,instaaid08@gmail.com`, `OPENAPPLY_OFFLINE=0`. The Dockerfile supplies `NODE_ENV=production`, `OPENAPPLY_DB` (ignored while `DATABASE_URL` is set), `OPENAPPLY_CHROME_PATH` and `OPENAPPLY_CHROME_NO_SANDBOX`. `COOKIE_INSECURE` is left unset because Railway terminates HTTPS (session cookies are `Secure`).

The container entrypoint (`docker-entrypoint.sh`) starts as root, fixes ownership of `/app/data` (Railway and Docker volumes mount owned by root), then drops privileges to the `node` user via `gosu` before launching the app. On startup the app logs `Storage: PostgreSQL (DATABASE_URL)` and creates/migrates its tables in the `railway` database automatically.

Switching the live service from SQLite to Postgres was a configuration change: the old `/app/data/openapply.db` file is still on the volume as a backup, and the fresh Postgres database was seeded with the demo account and live jobs on first boot.

### Updating the Railway deployment

```bash
railway link                # select project openapply → service openapply
railway up --service openapply --ci    # builds the Dockerfile and deploys
railway logs --service openapply       # runtime logs (expect "Storage: PostgreSQL (DATABASE_URL)")
railway variable set ADMIN_EMAILS=you@example.com --service openapply
railway connect Postgres --ssh --tunnel-only -P 55432   # local psql/node access to the live DB
```

The Postgres service (added with `railway add -d postgres -s openapply-db`, shown by Railway as `Postgres`) needs no public proxy for the app: `DATABASE_URL` on `openapply` is a Railway reference variable, so credentials stay in sync automatically. To verify the database from a laptop, open the tunnel above and run `DATABASE_URL=postgresql://postgres:<password>@127.0.0.1:55432/railway npm run pg:verify` (it works in a throwaway schema and touches nothing else).

Pushing to GitHub does not auto-deploy: this project is deployed from the local working copy with `railway up`. Variable changes trigger a Railway redeploy.

## Environment

Create `.env` next to `docker-compose.yml` (or copy `.env.example`):

```dotenv
OPENAPPLY_PORT=8787
APP_URL=https://your-domain.example
# Keep COOKIE_INSECURE unset when serving over HTTPS (cookies get the Secure flag).
# Set COOKIE_INSECURE=1 only while the app is reached over plain HTTP.
# COOKIE_INSECURE=1
ADMIN_EMAILS=you@example.com
OPENAPPLY_OFFLINE=0
# Optional: use PostgreSQL instead of the local SQLite file
# DATABASE_URL=postgresql://user:password@host:5432/dbname?sslmode=require
# Optional free AI keys (users can also save their own in Settings → AI provider & API keys):
# GEMINI_API_KEY=
# OPENROUTER_API_KEY=
# GROQ_API_KEY=
```

`docker-compose.yml` maps these into the container and sets `NODE_ENV=production`, `TRUST_PROXY=1`, `OPENAPPLY_DB=/app/data/openapply.db`, `OPENAPPLY_CHROME_PATH=/usr/bin/chromium` and `OPENAPPLY_CHROME_NO_SANDBOX=1`. If `DATABASE_URL` is set it takes precedence over `OPENAPPLY_DB`; the container still keeps `/app/data` for receipt screenshots.

## PostgreSQL (optional)

OpenApply picks PostgreSQL automatically when `DATABASE_URL` starts with `postgres://` or `postgresql://`. No extra command is needed: on startup it creates the tables in the connected database (or the schema selected via `search_path`), and re-running the app is idempotent.

Free/cheap options that work with the standard connection string:

- **Neon** — create a project, copy the pooled or direct connection string (`?sslmode=require`), set `DATABASE_URL`.
- **Supabase** — Project Settings → Database → Connection string (URI); use the session pooler string if the direct one is IPv6-only.
- **Railway** — add a Postgres service (`railway add -d postgres`) and on the app service set `DATABASE_URL=${{Postgres.DATABASE_URL}}` (internal private network, no public proxy needed). That is how the live instance is configured.
- **Self-hosted** — any PostgreSQL 14+ with a TCP endpoint; e.g. in `docker-compose.yml` add a `postgres:17-alpine` service and set `DATABASE_URL=postgresql://openapply:secret@db:5432/openapply`.

Notes:

- SSL is honoured from the URL: `sslmode=require` encrypts without certificate verification (managed providers' default), `verify-full`/`verify-ca` verify strictly.
- `PG_POOL_MAX` (default 10) caps the connection pool. With serverless/limits on Neon use the pooled connection string.
- Verify a database before/after deploying with the bundled end-to-end check. It works in a throwaway schema and touches nothing else:
  ```bash
  DATABASE_URL="postgresql://…" npm run pg:verify    # 46 checks
  ```
- Switching an existing SQLite instance to Postgres does **not** copy data (schema only): live jobs re-fetch on start, the demo account re-seeds, and real accounts/content can be moved by exporting JSON from the old instance. Keep a backup of the old `openapply.db` until you are satisfied.
- Admins can be granted either via `ADMIN_EMAILS` or by updating the flag in the database, e.g. `UPDATE users SET is_admin = 1 WHERE email = 'you@example.com';` with `psql`.

Access the admin console (`/app/admin`) by signing in with an account whose email is listed in `ADMIN_EMAILS`. To grant the database flag instead (SQLite setup):

```bash
docker exec openapply node --input-type=commonjs -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/app/data/openapply.db');db.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run('you@example.com');console.log('done')"
```

## Deploy with Docker Compose

```bash
git clone https://github.com/karthik-suru/openapply.git
cd openapply
cp .env.example .env    # set ADMIN_EMAILS, APP_URL, OPENAPPLY_PORT
docker compose up -d --build
curl -fsS http://127.0.0.1:8787/api/health
```

## Deploy on a managed container platform

Any platform that runs a Dockerfile with a persistent volume works:

- **Railway** — `railway init`, `railway add --service openapply`, set `PORT=8787`, `APP_URL` and `ADMIN_EMAILS`, add a volume mounted at `/app/data`, then `railway up --service openapply --ci` and `railway domain --service openapply --port 8787`. The included `railway.json` selects the Dockerfile builder and `/api/health` health check. Railway's volume is mounted owned by root; `docker-entrypoint.sh` fixes ownership before dropping to the `node` user.
- **Render** — create a Web Service from this repo using the `Dockerfile`; set `ADMIN_EMAILS`, `APP_URL` and `DATABASE_URL` (free Neon/Supabase Postgres). Persistent disks require a paid instance; with Postgres only receipt screenshots are ephemeral unless you attach one.
- **Fly.io** — `fly launch --dockerfile Dockerfile`, create a volume (`fly volumes create openapply_data --size 1`), mount it at `/app/data`, set `ADMIN_EMAILS`, then `fly deploy`.
- **Koyeb / Northflank / any Docker host** — build the Dockerfile, mount a persistent volume at `/app/data`, expose port `8787`.

Important environment details for managed hosts:
- Set `PORT` to whatever the platform expects, or map it to container port `8787`.
- Either set `DATABASE_URL` to a managed Postgres (then `/app/data` is only needed for receipt screenshots), or provide a persistent disk/volume at `/app/data` for the SQLite database + receipts.
- Set `APP_URL` to the public URL of the service.
- If the platform terminates HTTPS for you, leave `COOKIE_INSECURE` unset. If the app is reached over plain HTTP, set `COOKIE_INSECURE=1`.
- Chromium runs headless in the container; the apply engine needs at least ~512 MB RAM.

## Deploy on a VPS (any provider)

```bash
git clone https://github.com/karthik-suru/openapply.git
cd openapply
cp .env.example .env
docker compose up -d --build
```

Put Caddy or nginx in front for HTTPS (`reverse_proxy 127.0.0.1:8787`; Caddy obtains a Let's Encrypt certificate automatically), set `APP_URL=https://your-domain`, leave `COOKIE_INSECURE` unset, and optionally bind port 8787 to loopback only (`127.0.0.1:8787:8787`).

## Bare Node (no Docker)

Requires Node 22.5+ and a Chromium/Chrome binary if you want browser apply runs:

```bash
npm ci
npm run build
NODE_ENV=production TRUST_PROXY=1 PORT=8787 node server/index.js
```

Run it under systemd or PM2. Set `OPENAPPLY_CHROME_PATH` if Chrome/Chromium is not in a standard location.

## Operations

```bash
docker logs -f --tail=200 openapply     # logs (first job refresh takes ~15s)
docker compose restart openapply        # restart
docker compose down                      # stop, keeps the data volume
```

**Backup** receipt screenshots (and the SQLite database when you are not using Postgres):

```bash
docker run --rm -v openapply_openapply_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/openapply-data-$(date +%F).tgz -C /data .
```

When `DATABASE_URL` is set, back up Postgres with your provider's snapshots or `pg_dump "$DATABASE_URL" -Fc -f openapply-$(date +%F).dump`.

**Update** is `git pull` + `docker compose up -d --build`; the schema is created/migrated automatically on start on both SQLite and Postgres (including the `users.is_admin` column).

## Notes

- The public demo account (`demo@openapply.local` / `demo1234`) is for exploring the UI; do not put real personal data in it on a public instance.
- Back up `openapply.db` (+ `-wal`/`-shm`) while stopped, or use `sqlite3 .backup`; with Postgres use `pg_dump` or provider backups.
- Serverless platforms (Vercel/Netlify functions) are not a drop-in fit: the app needs a long-running process for background job refresh and a Chromium-capable container for apply runs. With Postgres the data layer itself is no longer tied to local disk; only receipt screenshots live on disk.
