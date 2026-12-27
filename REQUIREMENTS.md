# What I need from you

**Short version: nothing.** OpenApply is already built and working at `C:\Users\karth\Downloads\openapply` with zero paid services, zero API keys and zero accounts. Everything below is optional — it is split into "nothing required locally", "optional free extras" and "only if you want it online".

---

## A. Required to run it locally

| Item | Status | Notes |
| --- | --- | --- |
| Node.js **22.5 or newer** | ✅ Already installed (22.17) | Only runtime requirement; uses Node's built-in SQLite (or PostgreSQL if you set `DATABASE_URL`). No Docker, Python, or database server needed for local use. |
| Free port (default `8787`) | ✅ Default works | Change with `PORT=xxxx` in `.env` or the environment if taken. |
| Dependencies installed | ✅ Done (`node_modules/` present) | On another machine: `npm install` (needs internet once). |
| Disk space | ✅ A few hundred MB | ~150 MB `node_modules` + SQLite file that starts under 1 MB. |
| A modern browser | ✅ | Chrome, Edge, Firefox, Safari. |

Start it with:

```bash
cd C:\Users\karth\Downloads\openapply
npm run build
npm start
# open http://localhost:8787 → "Try the live demo account"
```

No `.env` file, no AI key, no job-board key, no email/SMTP, no payment card.

---

## B. Optional free extras (do these only if you want them)

| Extra | What you need | Cost | Time | Where |
| --- | --- | --- | --- | --- |
| **Better AI writing** (otherwise the built-in deterministic engine handles everything) | A free API key from **one** of: OpenRouter (`:free` models), Google AI Studio (Gemini), or Groq — *or* install **Ollama** to run models locally with no key | $0 (free tiers; rate limits apply) | 2–5 min per key | Add in **Settings → AI provider** in the app, or in `.env`; links in README. |
| **Live job feeds** | Outbound internet from the machine running OpenApply | $0 | automatic | Keyless APIs; refresh happens at boot and every 30 min. Without internet the app uses 10 labelled sample listings. |
| **More company job boards** | Company names you want tracked and their public Greenhouse board tokens (e.g. a `boards.greenhouse.io/<company>` page) | $0 | 1 min per company | Edit `GREENHOUSE_BOARDS` in `server/jobs.js` (currently Stripe, Figma, GitLab, Datadog, Anthropic). |

You do **not** need to give me any of these keys — never paste secrets into chat. Enter them directly in the app's Settings page on your machine.

---

## C. Requirements only if you want it online for other people

These are the real "requirements from your end" for a public deployment. Nothing here is needed for local use.

| # | Requirement | Recommended free option | Notes / cost |
| --- | --- | --- | --- |
| 1 | **A host that runs Node 22** | Your own PC/home server, an old laptop, Raspberry Pi, a free-tier cloud VM, or a container host like Railway | Use the local SQLite file with a persistent disk, or set `DATABASE_URL` to a free Neon/Supabase Postgres. Serverless hosts (Vercel/Netlify) are not a drop-in fit because of Chromium apply runs + background refresh. Free VM tiers change often and may sleep. |
| 2 | **HTTPS + a URL** | [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) (`cloudflared`, free, no domain needed for a quick tunnel) or [Caddy](https://caddyserver.com/) with a domain | A custom domain is optional; costs roughly $10–15/year if you want one. Caddy issues free Let's Encrypt certificates automatically. |
| 3 | **Environment config** | Set `NODE_ENV=production`, `TRUST_PROXY=1`, `PORT`, and optionally `APP_URL` | See `.env.example`. `TRUST_PROXY=1` makes login rate limits see real client IPs behind the proxy. |
| 4 | **Backups** | Copy `data/openapply.db` (plus `-wal`/`-shm` if running) on a schedule, or use your Postgres provider's backups / `pg_dump` | SQLite: one file holds everything. Postgres: use snapshots or `pg_dump`. JSON export is built into Settings. |
| 5 | **Demo account policy** | Change `demo@openapply.local` / `demo1234` password or remove the demo account before exposing publicly | Demo credentials are public in the README. `server/seed.js` handles seeding. |
| 6 | **Signup policy** | Decide whether anyone may sign up or you pre-create accounts | Signup is open by default; rate-limited per IP. For a personal instance, remove/disable the signup route or keep the host unlisted. |
| 7 | **Privacy / legal note** | Add a short statement of who operates the instance and what is stored | If only you use it, this is optional. If others do, tell them what is saved (profile, resumes, applications, optional AI key) and that data is sent to their chosen AI provider only when they enable one. |

**Time to go live:** about 15–30 minutes on a machine you already control, plus DNS propagation if you use a custom domain. **Recurring cost:** $0 if you self-host on your own machine and use a free tunnel; a domain is the only possible expense.

---

## D. Decisions I need from you (pick one per line)

You can answer these in one sentence each; defaults work if you skip them.

1. **Hosting:** local only *(default)*, or publish online? If online: which machine/host, and do you have a domain?
2. **AI:** built-in engine only *(default)*, a free OpenRouter / Gemini / Groq key, or local Ollama?
3. **Demo account in production:** keep it, change the password, or remove it? *(Default for local: keep.)*
4. **Branding:** keep the name "OpenApply" and the current indigo/lime design, or customize name/colors/logo?
5. **Job boards:** keep the default five Greenhouse companies (Stripe, Figma, GitLab, Datadog, Anthropic), or add specific companies you're targeting?
6. **Features:** anything from AIApply you want added next — e.g. resume translation, a browser extension, live interview coaching, email reminders? *(None required.)*

---

## E. What I do **not** need from you

- ❌ No subscription, credits, or payment details
- ❌ No AIApply account (and none was used to build this)
- ❌ No OpenAI/Anthropic paid key
- ❌ No job-board accounts, scrapers or passwords (LinkedIn, Indeed, etc.)
- ❌ No SMTP/email provider or transactional email service
- ❌ No cloud database, Redis, Docker or Kubernetes
- ❌ No personal data from you — the demo persona is fictional and any real data stays in your local SQLite file

---

## F. Pre-public checklist (if you deploy)

- [ ] `npm run build && npm test` pass on the deploy machine
- [ ] `NODE_ENV=production` and `TRUST_PROXY=1` set; app reachable only via HTTPS
- [ ] Demo password changed or demo account removed
- [ ] Signup policy decided (open vs. locked down)
- [ ] Backups of `data/openapply.db` configured
- [ ] `GET /api/health` returns `{ "ok": true }` externally; `/api/jobs/status` shows live feeds OK
- [ ] Privacy note added if anyone other than you will use it

---

## G. Requirement mapping (why nothing else is needed)

| Need | Covered by | Cost |
| --- | --- | --- |
| Web UI | React 19 + Vite built locally, served by Express | $0 |
| API & auth | Express 5, scrypt, httpOnly cookies, hashed API tokens | $0 |
| Storage | Node built-in `node:sqlite` in `data/openapply.db`, or PostgreSQL via `DATABASE_URL` (Neon/Supabase/Railway free tiers) | $0 |
| AI writing | Deterministic built-in engine by default; optional free OpenRouter/Gemini/Groq/Ollama | $0 |
| Job data | Six keyless public feeds + sample fallback | $0 |
| PDF export | Browser print dialog + print stylesheet | $0 |
| MCP / API access for agents | Local stdio MCP server + personal tokens | $0 |
| Hosting (optional) | Your machine or free-tier VM; Caddy or Cloudflare Tunnel for HTTPS | $0–$15/yr domain |
