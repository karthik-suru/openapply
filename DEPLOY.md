# Deploying OpenApply

OpenApply is a single Node 22 process that serves the built React SPA and the REST API from one port, using one SQLite file for storage. The repository ships a multi-stage `Dockerfile` (with headless Chromium for the apply engine) and a `docker-compose.yml`.

## Current live deployment

| Item | Value |
| --- | --- |
| Source | <https://github.com/karthik-suru/openapply> (public, MIT) |
| Live app | <https://openapply-production-d17edfae.up.railway.app> |
| Health check | <https://openapply-production-d17edfae.up.railway.app/api/health> |
| Host | Railway — project `openapply`, service `openapply`, region `ams` (Amsterdam) |
| Volume | `openapply-volume` (500 MB) mounted at `/app/data` |
| Runtime | `Dockerfile` (`railway.json` selects the Dockerfile builder; health check `/api/health`) |
| Data | SQLite at `/app/data/openapply.db` + receipt screenshots in `/app/data/apply-shots` |

Environment variables set on the Railway service: `PORT=8787`, `APP_URL=https://openapply-production-d17edfae.up.railway.app`, `ADMIN_EMAILS=karthik939075@gmail.com,instaaid08@gmail.com`, `OPENAPPLY_OFFLINE=0`. The Dockerfile supplies `NODE_ENV=production`, `OPENAPPLY_DB`, `OPENAPPLY_CHROME_PATH` and `OPENAPPLY_CHROME_NO_SANDBOX`. `COOKIE_INSECURE` is left unset because Railway terminates HTTPS (session cookies are `Secure`).

The container entrypoint (`docker-entrypoint.sh`) starts as root, fixes ownership of `/app/data` (Railway and Docker volumes mount owned by root), then drops privileges to the `node` user via `gosu` before launching the app.

### Updating the Railway deployment

```bash
railway link                # select project openapply → service openapply
railway up --service openapply --ci    # builds the Dockerfile and deploys
railway logs --service openapply       # runtime logs
railway variable set ADMIN_EMAILS=you@example.com --service openapply
```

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
# Optional free AI keys (users can also save their own in Settings → AI provider):
# GEMINI_API_KEY=
# OPENROUTER_API_KEY=
# GROQ_API_KEY=
```

`docker-compose.yml` maps these into the container and sets `NODE_ENV=production`, `TRUST_PROXY=1`, `OPENAPPLY_DB=/app/data/openapply.db`, `OPENAPPLY_CHROME_PATH=/usr/bin/chromium` and `OPENAPPLY_CHROME_NO_SANDBOX=1`.

Access the admin console (`/app/admin`) by signing in with an account whose email is listed in `ADMIN_EMAILS`. To grant the database flag instead:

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
- **Render** — create a Web Service from this repo using the `Dockerfile`; set `ADMIN_EMAILS` and `APP_URL`. Note: persistent disks require a paid instance; without one the SQLite file resets on every deploy/restart.
- **Fly.io** — `fly launch --dockerfile Dockerfile`, create a volume (`fly volumes create openapply_data --size 1`), mount it at `/app/data`, set `ADMIN_EMAILS`, then `fly deploy`.
- **Koyeb / Northflank / any Docker host** — build the Dockerfile, mount a persistent volume at `/app/data`, expose port `8787`.

Important environment details for managed hosts:
- Set `PORT` to whatever the platform expects, or map it to container port `8787`.
- Provide a persistent disk/volume at `/app/data` (database + receipt screenshots).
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

**Backup** the database and receipt screenshots:

```bash
docker run --rm -v openapply_openapply_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/openapply-data-$(date +%F).tgz -C /data .
```

**Update** is `git pull` + `docker compose up -d --build`; the SQLite schema is created/migrated automatically on start (including the `users.is_admin` column).

## Notes

- The public demo account (`demo@openapply.local` / `demo1234`) is for exploring the UI; do not put real personal data in it on a public instance.
- Back up `openapply.db` (+ `-wal`/`-shm`) while stopped, or use `sqlite3 .backup`.
- Serverless platforms (Vercel/Netlify functions) are not a drop-in fit: the app needs a persistent SQLite file, background job refresh and a Chromium-capable container for apply runs.
