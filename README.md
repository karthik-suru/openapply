# OpenApply

**A free, open-source, self-hosted career copilot — a working alternative to paid "AI job application" tools like AIApply.**

Live job feed with fit scores · ATS resume builder · tailored application kits · cover letters · interview practice · follow-up tools · MCP server for your own AI assistant. Bring your own free AI key — **or none at all**: every feature works with a built-in deterministic engine.

> Independent project. Not affiliated with AIApply or any job board. MIT licensed.

![OpenApply landing page](docs/screenshots/landing.png)

## Try it in one command

```bash
npm install
npm run build
npm start
# → http://localhost:8787
```

Click **"Try the live demo account"** on the sign-in page (or use `demo@openapply.local` / `demo1234`). The demo account is seeded with a realistic persona (Alex Morgan, senior frontend engineer), resumes, cover letters, applications and job data so every screen is populated immediately.

**Requirements:** Node.js **22.5+** (tested on 22.17; uses the built-in `node:sqlite`, no native modules, no external database). Works on Windows, macOS and Linux.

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
| **Your data** | Everything lives in one SQLite file you own. One-click JSON export of profile, resumes, letters, applications and settings. |
| **MCP server** | Expose your job search to Claude Desktop / Claude Code / Cursor / any MCP client through a local stdio MCP server authenticated with a personal API token. |

### Screenshots

| Dashboard | Job feed |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Jobs](docs/screenshots/jobs.png) |

| Resume editor | Application tracker | Interview prep |
| --- | --- | --- |
| ![Resume editor](docs/screenshots/resume-editor.png) | ![Applications](docs/screenshots/applications.png) | ![Interview prep](docs/screenshots/interview.png) |

### About "Auto-Apply" — what OpenApply does and does not do

OpenApply is an **assisted** autopilot, and the UI says so plainly.

- **It does:** score jobs, auto-prepare tailored application kits for your top matches (resume copy + cover letter + tracked application), and keep the pipeline organised for you.
- **It does not:** log into third-party job boards, fill in and submit applications on your behalf, or claim on your behalf that an application was sent. That would depend on each site's terms and anti-bot measures, and pretending otherwise would be dishonest.
- **You do:** review the kit, open the original posting, submit it yourself, then move the card to **Submitted** (or **Interview**, etc.).

This keeps the workflow on the right side of job-board terms of service and keeps you in control of what goes out under your name.

## AI: optional, and free if you want it

Without any configuration, OpenApply uses its **built-in engine** — deterministic code that writes tailorings, cover letters, questions, feedback and tools locally on your server. It is instant, private, free and always available. Badges on generated output show whether it came from the built-in engine or a real AI model.

If you want richer writing, add a free AI provider key in **Settings → AI provider** (keys are stored per user in your local SQLite database, so keep `data/openapply.db` private) or via `.env`:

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

- Live feeds are **public, keyless APIs**: Remotive, Jobicy, Himalayas, Arbeitnow, RemoteOK and five Greenhouse company boards. Results are cached in SQLite for 30 minutes (the Jobs page shows feed status per source and a Refresh button).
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
| `OPENAPPLY_DB` | `./data/openapply.db` | SQLite database file (`:memory:` supported for tests) |
| `OPENAPPLY_OFFLINE` | `0` | `1` = skip live feeds, use sample listings only |
| `APP_URL` | `http://localhost:8787` | Public URL (OpenRouter referer header) |
| `NODE_ENV` | — | `production` adds the `Secure` flag to the session cookie (use behind HTTPS) |
| `TRUST_PROXY` | — | `1` when behind Caddy/nginx so rate limits see the real client IP |
| `COOKIE_INSECURE` | — | `1` to allow cookies over plain HTTP even with `NODE_ENV=production` (LAN demos only) |
| `OPENROUTER_API_KEY` / `GEMINI_API_KEY` / `GROQ_API_KEY` | — | Server-wide AI keys (optional; users can also save their own) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `http://localhost:11434/v1` / `llama3.2` | Local Ollama |
| `AI_PROVIDER` / `AI_MODEL` / `AI_API_KEY` / `AI_BASE_URL` | — | Generic override |
| `OPENAPPLY_API_URL` / `OPENAPPLY_API_TOKEN` | — | Read by `mcp/server.mjs` only |

## Architecture

```
openapply/
├─ server/                 Express 5 API (ESM, no build step)
│  ├─ index.js             boot: dotenv, listen, demo seed, initial job refresh
│  ├─ app.js               createApp({dbPath}) — middleware, routes, SPA fallback, error handler
│  ├─ db.js                node:sqlite schema + helpers
│  ├─ auth.js              scrypt passwords, httpOnly cookie sessions, hashed API tokens
│  ├─ ai.js                provider registry, OpenAI-compatible/Gemini clients, fallback
│  ├─ resume.js            ATS analysis, keyword extraction, local tailoring
│  ├─ cover.js             local cover letters + cover-letter checker
│  ├─ jobs.js              six feed adapters, normalisation, cache, match scoring
│  ├─ kit.js               application kit creation + auto-prepare
│  ├─ interview.js         question bank, local feedback, tools logic
│  ├─ seed.js              demo account
│  └─ routes/              account · jobs · resumes · cover · applications · practice
├─ src/                    React 19 + TypeScript + Vite 8 SPA
│  ├─ pages/               Landing, Login, Signup, Dashboard, Jobs, JobDetail, Resumes,
│  │                       ResumeEditor, CoverLetters, Applications, InterviewPrep, Tools, Settings
│  ├─ components/          AppLayout (sidebar), JobCard, ResumePreview, Modal, UI bits…
│  ├─ context/             AuthContext, ToastContext
│  ├─ lib/                 typed API client, formatting, shared types
│  └─ styles/              hand-written CSS partials (no Tailwind), print + responsive rules
├─ mcp/server.mjs          MCP stdio server (official SDK + zod)
├─ scripts/                smoke.mjs, mcp-check.mjs, screenshots.mjs
├─ tests/api.test.mjs      integration tests (node:test, real HTTP, in-memory SQLite)
└─ docs, screenshots/
```

**Stack:** React 19, TypeScript, Vite, react-router-dom, lucide-react, hand-written CSS (Inter + Sora via Google Fonts, system fallback); Express 5, Node built-in `node:sqlite`, `dotenv`, `@modelcontextprotocol/sdk`, `zod`. No paid services, no telemetry, no external DB, no ORM.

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

OpenApply is a single Node process serving the built SPA and the API, backed by one SQLite file — it runs comfortably on a free-tier VM, an old laptop, a Raspberry Pi or a home server.

1. `npm ci && npm run build`
2. Put it behind Caddy or nginx with HTTPS (Caddy: `reverse_proxy 127.0.0.1:8787` gets a free Let's Encrypt certificate automatically).
3. Run with:

```bash
NODE_ENV=production TRUST_PROXY=1 PORT=8787 node server/index.js
```

   (systemd unit, PM2, or `docker run -v openapply-data:/app/data` in any Node 22 image.)
4. Back up `data/openapply.db` (plus `-wal` / `-shm` files while running, or stop the server first / use `sqlite3 .backup`). All your data is that one file.
5. Before exposing it publicly: change or remove the demo account, decide whether signups should be open, and add your own privacy note if you collect real user data.

Free hosting tiers change often — any host that runs Node 22 and gives you a persistent disk works. Vercel/Netlify serverless functions are *not* a drop-in fit because of the persistent SQLite file and background job refresh.

## Tests & verification

```bash
npm test            # 15 test blocks: 14 HTTP integration tests + 1 local-writing regression; in-memory DB, offline feeds
npm run smoke       # builds nothing; boots the production server on a temp DB and drives the main journey (11 checks)
npm run mcp:check   # spins up the MCP server as a real stdio server and calls all 5 tools (23 checks)
npm run screenshots # optional visual QA in real Chrome/Edge (requires `npm run build`; needs Chrome or CHROME_PATH)
```

- `tests/api.test.mjs` covers health/security headers, auth validation, profile, job filtering/search/saving, resumes CRUD + ATS + tailor + ownership isolation, cover letters + checker, application kits + idempotency + auto-prepare + pipeline + dashboard, interview sessions + feedback, tools, AI settings key handling, API tokens, export, demo account and logout. The last block is a focused regression test for the local-writing fixes (canonical `DevOps` casing, no doubled periods in generated prose).
- `npm run screenshots` writes every page (desktop + mobile) to `screenshots/` and fails on console errors, page errors, failed requests or horizontal overflow.
- The current suite passes: **15/15 test blocks**, **11/11 smoke checks** (offline and with live feeds), **23/23 MCP checks**, with **0 console errors** across 21 screenshots.

## Research behind the project

- [`RESEARCH.md`](RESEARCH.md) — what `awesome-reverse-engineer-anything` (REA) is and what we learned from it, an AIApply public-page teardown, what OpenApply replicated vs. deliberately did not, free AI tier and job-feed research, and live feed verification results.
- [`REQUIREMENTS.md`](REQUIREMENTS.md) — everything needed from you, split into "nothing required for local use" vs. optional items (free AI key, domain/host, legal review) with time estimates.

## Limitations (honest list)

- Job sources are the public, keyless feeds listed above; OpenApply does not scrape logged-in job boards (LinkedIn, Indeed, etc.), and some niche roles may not appear.
- Matching and ATS scores are deterministic heuristics — useful guidance, not hiring predictions.
- "Auto-apply" means auto-**prepare**; final submission is always you.
- Without an AI key, writing is template-driven and factual rather than flowing prose; the built-in engine never invents experience, but you should always proofread generated documents.
- No email/SMTP, password reset or multi-user admin UI (self-hosted single-tenant focus). Accounts are local and stored in SQLite.
- One Node process + SQLite is intended for personal or small-team use; there is no horizontal scaling story.
- Live feeds depend on third-party availability and may change their formats; the fallback keeps the app usable, and `GET /api/jobs/status` shows which sources responded.

## License

[MIT](LICENSE). You are free to use, modify, self-host and share it. AIApply, Greenhouse, Stripe, Figma, GitLab, Datadog, Anthropic, Remotive, Jobicy, Himalayas, Arbeitnow and RemoteOK are trademarks of their respective owners; this project is independent and not endorsed by or affiliated with them.
