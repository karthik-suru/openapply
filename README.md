# OpenApply

**A free, open-source, self-hosted career copilot — a working alternative to paid "AI job application" tools like AIApply.**

Live job feed with fit scores · ATS resume builder · tailored application kits · cover letters · interview practice · follow-up tools · MCP server for your own AI assistant. Bring your own free AI key — **or none at all**: every feature works with a built-in deterministic engine.

> Independent project. Not affiliated with AIApply or any job board. MIT licensed.

**Live instance:** <https://openapply-production-d17edfae.up.railway.app> — public HTTPS on Railway (Docker + persistent volume). Deployment details in [DEPLOY.md](DEPLOY.md).

![OpenApply landing page](docs/screenshots/landing.png)

## Try it in one command

```bash
npm install
npm run build
npm start
# → http://localhost:8787
```

Click **"Try the live demo account"** on the sign-in page (or use `demo@openapply.local` / `demo1234`). The demo account is seeded with a realistic persona (Alex Morgan, senior frontend engineer), resumes, cover letters, applications and job data so every screen is populated immediately.

**Requirements:** Node.js **22.5+** (tested on 22.17; uses the built-in `node:sqlite`, no native modules). Works on Windows, macOS and Linux. Out of the box it needs no external database — SQLite is the zero-config default — and you can point it at PostgreSQL instead by setting `DATABASE_URL` (Neon, Supabase, Railway or your own server).

For development with hot reload:

```bash
npm run dev      # Vite on :5173 proxies /api to Express on :8787
```

## What it does

| Area | What you get |
| --- | --- |
| **Job feed** | Live remote jobs from six keyless public APIs — Remotive, Jobicy, Himalayas, Arbeitnow, RemoteOK and Greenhouse boards (Stripe, Figma, GitLab, Datadog, Anthropic). Normalised into one list, cached 30 minutes, every live job links to the original posting. Search, remote / on-site filter, source filter, minimum salary, saved jobs, sort by best match / newest / salary. |
| **Match scoring** | Every job gets a 0–100 fit score with a five-part breakdown — role fit, skills, location, salary, freshness — computed locally from your profile. |
| **Resume builder** | Structured editor (basics, summary, skills, experience with bullets, education, projects, certifications) with live preview, ATS analysis, "tailor to a job" that creates a tailored **copy**, duplicate, set default, and PDF export via the browser's print dialog (print stylesheet included). |
| **Application kits** | One click creates a tailored copy of your resume, a matching cover letter and a tracked application with status `ready`. **Auto-prepare top matches** does this for your best-scoring roles. Kits are idempotent per job. |
| **Application tracker** | Pipeline with statuses: Ready to send → Submitted → Interview → Offer / Rejected / Withdrawn. Notes, links to the tailored resume and letter, and a button to open the original posting. |
| **Cover letters** | Generated from your real resume content against a job or pasted description, in four tones (professional, enthusiastic, concise, confident). Edit, copy, download `.txt`, and run a cover-letter check (structure, evidence, fit, length). |
| **Interview prep** | Mock interview sessions (Starter / Standard / Senior) for a role or a specific job. Model answers, STAR outlines, and structured feedback on your typed answers with scores and improvement tips. |
| **Career tools** | Follow-up email writer (post-interview thank-you, post-apply nudge, networking intro), LinkedIn headline generator, bullet booster, cover letter check, pasted-resume quick scan. |
| **Your data** | Everything lives in a database you control — a single SQLite file by default, or PostgreSQL when `DATABASE_URL` is set. One-click JSON export of profile, resumes, letters, applications and settings. |
| **MCP server** | Expose your job search to Claude Desktop / Claude Code / Cursor / any MCP client through a local stdio MCP server authenticated with a personal API token. |

### Screenshots

| Dashboard | Job feed |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Jobs](docs/screenshots/jobs.png) |

| Resume editor | Application tracker | Interview prep |
| --- | --- | --- |
| ![Resume editor](docs/screenshots/resume-editor.png) | ![Applications](docs/screenshots/applications.png) | ![Interview prep](docs/screenshots/interview.png) |

### About "Auto-Apply" — what OpenApply does and does not do

OpenApply ships a **review-first apply engine** for direct employer ATS forms. The safety boundaries are enforced in code, not just in copy:

- **It does:** score jobs, auto-prepare tailored application kits (resume copy + cover letter + tracked application), and open an employer's public ATS application form in headless Chromium to fill it from your profile and Answer Bank. In the default **review** mode it fills the form and stops; only if you switch to **auto** mode (with a daily cap, default 10) may it click Submit.
- **Supported ATS hosts only:** Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Breezy HR and Recruitee. Unknown or account-based sites (Workday, iCIMS, LinkedIn, Indeed, anything not on the allowlist) are refused with an honest "unsupported" status and never opened. Localhost/private/metadata addresses are blocked by an SSRF guard.
- **It does not:** bypass CAPTCHAs (detected → run stops and reports `needs_input`), guess work-authorization/sponsorship answers (must come from your Answer Bank), fill EEO/demographic questions (always skipped), tick consent checkboxes without an explicit saved Yes answer, or claim success without evidence. A submission is only marked `submitted` when the ATS shows a confirmation; otherwise it is `unverified` and the application stays `ready`.
- **You do:** keep your profile and Answer Bank accurate, review filled runs, and handle any run that stops for manual input.

## AI: optional, and free if you want it

Without any configuration, OpenApply uses its **built-in engine** — deterministic code that writes tailorings, cover letters, questions, feedback and tools locally on your server. It is instant, private, free and always available. Badges on generated output show whether it came from the built-in engine or a real AI model.

If you want richer writing, add a free AI provider key in **Settings → AI provider & API keys** (also reachable from the sidebar's "AI engine · change" card; keys are stored per user in your database — SQLite file or Postgres — so keep it private) or via `.env`. Each provider card shows whether it is ready (`Ready`, `Server key ready` or `Needs a key`), and **Test connection** checks a key before you save it:

| Provider | Default model | Key | Notes |
| --- | --- | --- | --- |
| `local` (default) | — | none | Built-in templates, zero network, unlimited |
| `openrouter` | `z-ai/glm-5.3:free` | free key from [openrouter.ai/keys](https://openrouter.ai/keys) | Lists free `:free` models in the model picker |
| `gemini` | `gemini-flash-lite-latest` | free key from [Google AI Studio](https://aistudio.google.com/apikey) | Generous free tier |
| `groq` | `llama-3.3-70b-versatile` | free key from [console.groq.com/keys](https://console.groq.com/keys) | Very fast |
| `ollama` | `llama3.2` | none | Fully local, unlimited; run `ollama serve` |
| `custom` | your choice | optional | Any OpenAI-compatible `/chat/completions` endpoint |

Free tiers and model names change over time — the default model for OpenRouter is a listing filter (`:free`) you can change in the UI. **If an AI call fails for any reason** (rate limit, bad key, network), OpenApply falls back to the built-in engine and reports `method: "local"` plus a `fallbackReason` instead of failing the request.

API keys are never returned to the browser after saving (only `hasKey: true`). Keys are saved per user; switching provider clears the old key so a key is never sent to a different provider. Environment keys (`OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OLLAMA_BASE_URL`) work as a server-wide fallback when a user hasn't saved their own.

## Job data — honest by design

- Live feeds are **public, keyless APIs**: Remotive, Jobicy, Himalayas, Arbeitnow, RemoteOK and five Greenhouse company boards. Results are cached in the database for 30 minutes (the Jobs page shows feed status per source and a Refresh button).
- If every feed is unreachable, or `OPENAPPLY_OFFLINE=1` is set, OpenApply falls back to ten clearly labelled **sample listings** (badge: "Sample listing"). They are realistic fictional roles for exploring the product; they carry **no fabricated external URL** and are hidden automatically as soon as live jobs exist. Sample companies are fictional.

## MCP server & personal API

OpenApply ships a stdio MCP server (`mcp/server.mjs`) so your own coding agent or chat client can use your job search:

1. Sign in → **Settings → Connect, data & MCP** → create a personal API token (`oa_…`, shown once; only its SHA-256 hash is stored).
2. Add this to your MCP client config (Claude Desktop, Claude Code, Cursor, etc.):

```json
{
  "mcpServers": {
    "openapply": {
      "command": "node",
      "args": ["C:/Users/you/Downloads/openapply/mcp/server.mjs"],
      "env": {
        "OPENAPPLY_API_URL": "http://localhost:8787",
        "OPENAPPLY_API_TOKEN": "oa_your_token_here"
      }
    }
  }
}
```

For Claude Code: `claude mcp add openapply -e OPENAPPLY_API_URL=http://localhost:8787 -e OPENAPPLY_API_TOKEN=oa_... -- node C:/Users/you/Downloads/openapply/mcp/server.mjs`

**Tools exposed:**

| Tool | What it does |
| --- | --- |
| `search_jobs` | Search the scored job feed (query, remote, source, sort, min score, limit) |
| `get_profile` | Read the user's profile that drives matching |
| `analyze_resume` | Run the local ATS check on a saved resume or raw text, optionally against a job |
| `prepare_application` | Create (idempotently) a tailored resume + cover letter + tracked application for a job |
| `list_applications` | List tracked applications and status counts |

`prepare_application` returns a `nextStep` reminding the caller that the user must submit on the original posting themselves. Every REST endpoint is also usable with `Authorization: Bearer oa_…`.

## Configuration

Copy `.env.example` to `.env`. Everything is optional; sensible defaults apply.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | HTTP port |
| `DATABASE_URL` | — | PostgreSQL connection string (`postgres://…`). When set, PostgreSQL is used instead of SQLite; the schema is created/migrated on startup. Works with Neon, Supabase, Railway and self-hosted Postgres. |
| `OPENAPPLY_DB` | `./data/openapply.db` | SQLite file, used when `DATABASE_URL` is unset (`:memory:` supported for tests) |
| `PG_POOL_MAX` | `10` | PostgreSQL connection pool size |
| `OPENAPPLY_OFFLINE` | `0` | `1` = skip live feeds, use sample listings only |
| `APP_URL` | `http://localhost:8787` | Public URL (OpenRouter referer header) |
| `NODE_ENV` | — | `production` adds the `Secure` flag to the session cookie (use behind HTTPS) |
| `TRUST_PROXY` | — | `1` when behind Caddy/nginx so rate limits see the real client IP |
| `COOKIE_INSECURE` | — | `1` to allow cookies over plain HTTP even with `NODE_ENV=production` (LAN demos only) |
| `OPENROUTER_API_KEY` / `GEMINI_API_KEY` / `GROQ_API_KEY` | — | Server-wide AI keys (optional; users can also save their own) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `http://localhost:11434/v1` / `llama3.2` | Local Ollama |
| `AI_PROVIDER` / `AI_MODEL` / `AI_API_KEY` / `AI_BASE_URL` | — | Generic override |
| `ADMIN_EMAILS` | — | Comma-separated account emails allowed to use `/app/admin` and `/api/admin/*` (a DB `users.is_admin = 1` flag also grants access) |
| `OPENAPPLY_CHROME_PATH` | auto-detect | Chrome/Chromium/Edge binary used by the apply engine (`/usr/bin/chromium` in Docker) |
| `OPENAPPLY_CHROME_NO_SANDBOX` | — | `1` = pass `--no-sandbox --disable-dev-shm-usage` to Chromium (containers only) |
| `OPENAPPLY_RECEIPT_DIR` | `./data/apply-shots` | Where confirmation screenshots are saved |
| `OPENAPPLY_API_URL` / `OPENAPPLY_API_TOKEN` | — | Read by `mcp/server.mjs` only |

### Storage: SQLite by default, PostgreSQL when you want it

- **SQLite (`OPENAPPLY_DB`, default `./data/openapply.db`)** — zero config. Good for local use, tests and single-volume containers.
- **PostgreSQL (`DATABASE_URL`)** — set the standard `postgresql://user:pass@host:5432/db?sslmode=require` URL and OpenApply uses Postgres for everything (users, sessions, profiles, resumes, jobs cache, applications, answer bank, apply runs, admin data). Tables are created on first start inside the connected database/schema; no manual migration step. Works with free tiers from **Neon** and **Supabase**, Railway's Postgres, or your own server. `sslmode=require`/`verify-full` are honoured; `PG_POOL_MAX` tunes the pool (default 10).
- The schema is recreated automatically; there is no automatic data copy from an existing SQLite file. Live jobs are re-fetched on start and the demo account is re-seeded, so the only thing worth migrating by hand is real user accounts/content (export JSON from the old instance first).

## Architecture

```
openapply/
├─ server/                 Express 5 API (ESM, no build step)
│  ├─ index.js             boot: dotenv, listen, demo seed, initial job refresh
│  ├─ app.js               createApp({dbPath, databaseUrl}) — middleware, routes, SPA fallback, error handler
│  ├─ db.js                one async store interface over PostgreSQL (`pg`) or SQLite (`node:sqlite`)
│  ├─ apply-store.js       apply settings, answer bank and run log persistence
│  ├─ apply.js / apply-lib.js / browser.js   review-first apply engine (allowlisted ATS only)
│  ├─ auth.js              scrypt passwords, httpOnly cookie sessions, hashed API tokens
│  ├─ ai.js                provider registry, OpenAI-compatible/Gemini clients, fallback
│  ├─ resume.js            ATS analysis, keyword extraction, local tailoring
│  ├─ cover.js             local cover letters + cover-letter checker
│  ├─ jobs.js              six feed adapters, normalisation, cache, match scoring
│  ├─ kit.js               application kit creation + auto-prepare
│  ├─ interview.js         question bank, local feedback, tools logic
│  ├─ seed.js              demo account
│  └─ routes/              account · jobs · resumes · cover · applications · practice · apply · admin
├─ src/                    React 19 + TypeScript + Vite 8 SPA
│  ├─ pages/               Landing, Login, Signup, Dashboard, Jobs, JobDetail, Resumes,
│  │                       ResumeEditor, CoverLetters, Applications, InterviewPrep, Tools, Settings
│  ├─ components/          AppLayout (sidebar), JobCard, ResumePreview, Modal, UI bits…
│  ├─ context/             AuthContext, ToastContext
│  ├─ lib/                 typed API client, formatting, shared types
│  └─ styles/              hand-written CSS partials (no Tailwind), print + responsive rules
├─ mcp/server.mjs          MCP stdio server (official SDK + zod)
├─ scripts/                smoke.mjs, mcp-check.mjs, screenshots.mjs, pg-verify.mjs
├─ tests/                  api · admin · apply · db-postgres (node:test, real HTTP, in-memory SQLite)
└─ docs, screenshots/
```

**Stack:** React 19, TypeScript, Vite, react-router-dom, lucide-react, hand-written CSS (Inter + Sora via Google Fonts, system fallback); Express 5, `pg` (PostgreSQL) with Node's built-in `node:sqlite` as the zero-config fallback — one small async store interface in `server/db.js`, no ORM, no paid services, no telemetry; `dotenv`, `@modelcontextprotocol/sdk`, `zod`, `playwright-core` (system Chromium for apply runs).

**Security notes:** passwords hashed with scrypt + per-user salt; sessions are random 256-bit httpOnly, SameSite=Lax cookies (30 days); API tokens stored as SHA-256 hashes, shown once; rate limits on login/signup/demo; strict CSP on HTML responses, `X-Frame-Options: DENY`, `nosniff`; 1 MB JSON body cap; error handler never leaks stack traces; all user-owned rows are queried by `user_id`; AI keys are never sent back to clients. No default admin account or hard-coded secrets — change the demo password or disable the demo account by not seeding it / editing the database for public deployments.

## REST API (quick reference)

All `/api/*` routes except health and auth require a session cookie or `Authorization: Bearer oa_…`.

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | Liveness check |
| `POST /api/auth/signup` · `login` · `demo` · `logout` | Auth (`{name, email, password, role?}`) |
| `GET /api/auth/me` | Current user or `null` |
| `GET/PUT /api/profile` | Profile + matching preferences |
| `GET /api/settings/ai` · `PUT /api/settings/ai` · `POST /api/settings/ai/test` · `GET /api/settings/ai/models` | AI provider config |
| `GET/POST /api/tokens` · `DELETE /api/tokens/:id` | Personal API tokens |
| `GET /api/export` | Download all your data as JSON |
| `GET /api/jobs` · `GET /api/jobs/:id` · `POST /api/jobs/:id/save` · `GET /api/jobs/status` · `POST /api/jobs/refresh` | Job feed |
| `GET/POST /api/resumes` · `GET/PUT/DELETE /api/resumes/:id` · `POST /api/resumes/:id/duplicate` · `POST /api/resumes/:id/default` · `POST /api/resumes/:id/tailor` · `POST /api/ats` | Resumes + ATS |
| `GET/POST /api/cover-letters` · `GET/PUT/DELETE /api/cover-letters/:id` · `POST /api/cover-letters/check` | Cover letters |
| `GET /api/applications` · `GET /api/dashboard` · `POST /api/applications` · `POST /api/applications/kit` · `POST /api/applications/auto-prepare` · `GET/PATCH/DELETE /api/applications/:id` | Kits, pipeline, dashboard |
| `GET/POST /api/interview/sessions` · `GET/DELETE /api/interview/sessions/:id` · `POST .../answer` · `POST .../sample` · `POST .../outline` | Interview prep |
| `POST /api/tools/follow-up` · `/api/tools/headline` · `/api/tools/bullet` | Career tools |

Every error is JSON `{ "error": "message" }`.

## Deploying it for real (still free)

OpenApply is a single Node 22 process serving the built SPA and API, backed by PostgreSQL (`DATABASE_URL`) or one SQLite file. The repo includes a multi-stage `Dockerfile` (with headless Chromium for apply runs) and a `docker-compose.yml` — full instructions in [DEPLOY.md](DEPLOY.md).

```bash
cp .env.example .env   # edit ADMIN_EMAILS and APP_URL
docker compose up -d --build
curl http://localhost:8787/api/health
```

Or without Docker: `npm ci && npm run build`, then run `NODE_ENV=production TRUST_PROXY=1 PORT=8787 node server/index.js` behind Caddy/nginx with HTTPS.

Key points:
- Set `ADMIN_EMAILS=you@example.com` to unlock the Admin console at `/app/admin` (or database flag: `UPDATE users SET is_admin = 1 WHERE email = 'you@example.com'`).
- `COOKIE_INSECURE=1` only while serving plain HTTP; behind HTTPS keep it unset so session cookies are `Secure`.
- With PostgreSQL, data lives in Postgres and only receipt screenshots live in the `/app/data` volume (`apply-shots/`). Without `DATABASE_URL`, everything (SQLite `openapply.db` + screenshots) lives in that volume — back it up while stopped or with `sqlite3 .backup`.
- The public demo account (`demo@openapply.local` / `demo1234`) is for exploring the UI; do not put real personal data in it on a public instance.
- Vercel/Netlify serverless functions are *not* a drop-in fit because of Chromium-based apply runs, receipt files on disk and background job refresh — use a small VM/container host. With `DATABASE_URL` set, a persistent volume is only needed for receipt screenshots.

## Tests & verification

```bash
npm test               # 22 tests: API integration, apply engine (mock ATS), admin auth/routes, Postgres adapter (pg-mem); offline feeds
npm run smoke          # builds nothing; boots the production server on a temp DB and drives the main journey (11 checks)
npm run mcp:check      # spins up the MCP server as a real stdio server and calls all 5 tools (23 checks)
DATABASE_URL=postgres://… npm run pg:verify   # 46 checks against a real PostgreSQL in a throwaway schema (nothing outside it is touched)
npm run screenshots    # optional visual QA in real Chrome/Edge (requires `npm run build`; needs Chrome or CHROME_PATH)
```

- `tests/api.test.mjs` covers health/security headers, auth validation, profile, job filtering/search/saving, resumes CRUD + ATS + tailor + ownership isolation, cover letters + checker, application kits + idempotency + auto-prepare + pipeline + dashboard, interview sessions + feedback, tools, AI settings key handling, API tokens, export, demo account and logout. The last block is a focused regression test for the local-writing fixes (canonical `DevOps` casing, no doubled periods in generated prose).
- `npm run screenshots` writes every page (desktop + mobile) to `screenshots/` and fails on console errors, page errors, failed requests or horizontal overflow.
- `tests/apply.test.mjs` runs the real apply engine in Chromium against a local mock ATS (review mode never submits, auto mode submits only when complete, CAPTCHA stops the run, multi-step forms, daily caps, unverified submissions stay `ready`). `tests/admin.test.mjs` verifies admin endpoints return 401/403 for anonymous/member users and work for `ADMIN_EMAILS`/DB-flagged admins.
- `tests/db-postgres.test.mjs` checks the SQL translator and runs the Postgres adapter contract through `pg-mem`; `scripts/pg-verify.mjs` boots the full app on a real PostgreSQL and drives every API area (46/46 checks passed on PostgreSQL 17).
- The current suite passes: **22/22 tests** (0 failures), **11/11 smoke checks** (offline and with live feeds), **23/23 MCP checks**, **46/46 real-Postgres checks**, with **0 console errors** across 21 screenshots.

## Research behind the project

- [`RESEARCH.md`](RESEARCH.md) — what `awesome-reverse-engineer-anything` (REA) is and what we learned from it, an AIApply public-page teardown, what OpenApply replicated vs. deliberately did not, free AI tier and job-feed research, and live feed verification results.
- [`REQUIREMENTS.md`](REQUIREMENTS.md) — everything needed from you, split into "nothing required for local use" vs. optional items (free AI key, domain/host, legal review) with time estimates.

## Limitations (honest list)

- Job sources are the public, keyless feeds listed above; OpenApply does not scrape logged-in job boards (LinkedIn, Indeed, etc.), and some niche roles may not appear.
- Matching and ATS scores are deterministic heuristics — useful guidance, not hiring predictions.
- The apply engine only drives allowlisted ATS forms (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Breezy HR, Recruitee). Workday/iCIMS and LinkedIn/Indeed are not automated; the default mode is review-first, and CAPTCHAs or missing Answer Bank answers stop a run for manual handling.
- Without an AI key, writing is template-driven and factual rather than flowing prose; the built-in engine never invents experience, but you should always proofread generated documents.
- No email/SMTP or password reset yet. Accounts live in your own database (SQLite or Postgres); the Admin console (`/app/admin`) is limited to `ADMIN_EMAILS` / `users.is_admin` accounts and is a monitoring view, not a full user-management back office.
- Intended for personal or small-team use. PostgreSQL makes the data layer shareable across restarts and hosts, but background job refresh, in-process rate limits and the apply-run lock assume a single Node process (no horizontal scaling story yet).
- Live feeds depend on third-party availability and may change their formats; the fallback keeps the app usable, and `GET /api/jobs/status` shows which sources responded.

## License

[MIT](LICENSE). You are free to use, modify, self-host and share it. AIApply, Greenhouse, Stripe, Figma, GitLab, Datadog, Anthropic, Remotive, Jobicy, Himalayas, Arbeitnow and RemoteOK are trademarks of their respective owners; this project is independent and not endorsed by or affiliated with them.
