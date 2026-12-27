# Deploying OpenApply

OpenApply is a single Node 22 process that serves the built React SPA and the REST API from one port, using one SQLite file for storage. The repository ships a multi-stage `Dockerfile` (with headless Chromium for the apply engine) and a `docker-compose.yml`.

## Current live deployment

| Item | Value |
| --- | --- |
| Source | <https://github.com/karthik-suru/openapply> (public, MIT) |
| Live app | <http://152.228.243.69:8787> |
| Health check | <http://152.228.243.69:8787/api/health> |
| Host | OVH VPS `reflect` (`ubuntu@152.228.243.69`), Docker Compose |
| Compose project | `~/openapply` on the VPS, own volume `openapply_openapply_data`, own port `8787` |
| Database | SQLite inside the named volume (`/app/data/openapply.db`) |

The container is isolated from the other stack on the same VPS (`~/REFELCT`, ports 80/443): it has its own compose project, volume and published port.

> Plain HTTP on port 8787 for now. When a domain is pointed at the VPS, put Caddy/nginx in front for HTTPS and remove `COOKIE_INSECURE=1` (see below).

## Environment on the server (`~/openapply/.env`)

```dotenv
OPENAPPLY_PORT=8787
APP_URL=http://152.228.243.69:8787
COOKIE_INSECURE=1          # remove when served over HTTPS
ADMIN_EMAILS=you@example.com
OPENAPPLY_OFFLINE=0
# Optional free AI keys (users can also save their own in Settings → AI provider):
# GEMINI_API_KEY=
# OPENROUTER_API_KEY=
# GROQ_API_KEY=
```

`docker-compose.yml` maps these into the container and sets `NODE_ENV=production`, `TRUST_PROXY=1`, `OPENAPPLY_DB=/app/data/openapply.db`, `OPENAPPLY_CHROME_PATH=/usr/bin/chromium` and `OPENAPPLY_CHROME_NO_SANDBOX=1`.

Access the admin console by signing in with an account whose email is listed in `ADMIN_EMAILS` (or flagged in the database):

```bash
docker exec openapply node -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/app/data/openapply.db');db.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run('you@example.com');console.log('done')"
```

## Deploy or update

On the VPS:

```bash
cd ~/openapply
git pull --ff-only
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8787/api/health
```

First-time deploy from scratch on any Docker host:

```bash
git clone https://github.com/karthik-suru/openapply.git
cd openapply
cp .env.example .env    # set ADMIN_EMAILS, APP_URL, COOKIE_INSECURE
docker compose up -d --build
curl -fsS http://127.0.0.1:8787/api/health
```

## Operations

```bash
docker logs -f --tail=200 openapply          # logs (first job refresh takes ~15s)
docker compose restart openapply             # restart
docker stats openapply                        # resource use
docker compose down                           # stop (data stays in the volume)
```

**Backup** the database and receipt screenshots:

```bash
docker run --rm -v openapply_openapply_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/openapply-data-$(date +%F).tgz -C /data .
```

**Upgrade** is `git pull` + `docker compose up -d --build`; the SQLite schema is created/migrated automatically on start (including the `users.is_admin` column).

## HTTPS behind a domain

1. Point a domain (e.g. `openapply.example.com`) at `152.228.243.69`.
2. Run Caddy or nginx on the host (or a container publishing 80/443) with `reverse_proxy 127.0.0.1:8787` (Caddy obtains a Let's Encrypt certificate automatically).
3. Set `APP_URL=https://openapply.example.com`, remove `COOKIE_INSECURE=1`, keep `TRUST_PROXY=1`, then `docker compose up -d`.
4. Optional: stop publishing `8787` publicly (`127.0.0.1:8787:8787`) so traffic only arrives through the TLS proxy.

## Alternative hosts

- **Any VPS with Docker** (Hetzner, DigitalOcean, OVH, etc.) — use the commands above.
- **Render / Railway / Fly.io** — deploy the repo with the included `Dockerfile`; attach a persistent volume mounted at `/app/data`; set `PORT=8787`, `OPENAPPLY_PORT` handling per provider, `ADMIN_EMAILS`, and `COOKIE_INSECURE=1` only if the provider does not terminate HTTPS.
- **Bare Node 22.5+** — `npm ci && npm run build`, then `NODE_ENV=production TRUST_PROXY=1 PORT=8787 node server/index.js` under systemd/PM2. Browser-based apply runs need Chrome/Chromium installed (`OPENAPPLY_CHROME_PATH`).

Serverless platforms (Vercel/Netlify functions) are not a fit: the app needs a persistent SQLite file, background job refresh and a Chromium-capable container for apply runs.
