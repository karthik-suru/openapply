## OpenApply: Problem → Solution → APIs → Host → Tech Stack → Approach → Inspirations

### PROBLEM
Build a free, open-source, self-hosted alternative to AIApply that enables autonomous job applications while respecting ToS boundaries. Key challenges:
- No paid subscriptions needed (free/self-hostable only)
- Must avoid credential/auth bypass, LinkedIn/Indeed bot automation, CAPTCHA circumvention
- Autonomous apply limited to direct employer ATS public forms only with review-first default
- Need live job feeds, SPA hosting, "more like an apply" behavior
- Must support multiple AI providers (local default, optional openrouter/gemini/groq/ollama/custom)
- Failed AI calls must fall back to local deterministic mode

### SOLUTION
**OpenApply** — a free/open-source, self-hosted AI job-search copilot at C:\Users\karth\Downloads\openapply implementing:

1. **57 Keyless Job Boards** → 10,682+ live jobs (Greenhouse 30 boards × ~7,789 jobs, Ashby 25 boards × ~2,887 jobs, Remotive/Jobicy/Himalayas/Arbeitnow/RemoteOK × ~351 each)
2. **Autonomous Apply Engine** with guardrails:
   - Review mode: fills form, never submits without explicit user confirmation
   - Auto mode: submits only when all required questions answered from profile/Answer Bank
   - Never bypasses CAPTCHAs — detected and halted with honest error
   - Daily auto-submit caps (configurable, default 10/day)
   - Supported ATS hosts only: Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Breezy HR, Recruitee
   - Unsupported ATS (Workday, iCIMS) reported without opening browser
   - Confirmation-based: only marks "submitted" after ATS shows thank-you confirmation; otherwise "unverified"
   - EEO/demographic fields never auto-filled
   - Consent checkboxes only via explicit Yes/No Answer Bank answer
   - Tailored resume/cover letter PDFs generated in-browser via page.pdf()
3. **10,682 live jobs** from 7 verified providers
4. **Answer Bank** system: user-saved Q&A pairs matched via Jaccard similarity + token containment
5. **ATS Score Scanner**: deterministic 0-100 scoring (keyword overlap 30%, skill overlap 20%, experience quality 25%, formatting 15%, education 10%)
6. **LaTeX Resume Builder**: JSON resume data → compilable .tex source (ATS-friendly, single-column, skill categories, date formatting)
7. **Admin Console**: Overview (users/applications/submissions), Applications (filterable table with ATS status), Answer Bank management, Usage stats (daily/weekly), Apply settings
8. **Full test coverage**: 16 test suites, 0 failures — apply engine tests (classification, bank matching, review/auto modes, CAPTCHA, multi-step, caps), API tests, jobs/resume/cover/interview tests

### APIs REQUIRED
**Backend Routes** (Express ESM, Node 22.17):
- `GET /api/health` — health check `{ok: true, name: "OpenApply", version: "1.0.0"}`
- `POST /api/auth/signup` — create session with starter data
- `PUT /api/profile` — read and update profile
- `GET /api/jobs` — jobs feed with scored sample listings, filters, save toggle
- `POST /api/resumes` — create resume
- `GET /api/resumes` — list resumes
- `PUT /api/resumes/:id` — edit resume
- `DELETE /api/resumes/:id` — delete resume
- `POST /api/cover-letters` — create cover letter
- `GET /api/cover-letters` — list cover letters
- `DELETE /api/cover-letters/:id` — delete cover letter
- `GET /api/applications` — list applications with filters
- `POST /api/applications` — create application kit
- `GET /api/applications/:id` — application detail
- `POST /api/auth/login` — login session
- `POST /api/auth/signup` — signup with session
- `POST /api/tokens` — create API token
- `GET /api/tokens` — list tokens
- `DELETE /api/tokens/:id` — revoke token
- `GET /api/admin/overview` — admin overview stats {users, applications, submitted}
- `GET /api/admin/settings` — apply settings for all users
- `GET /api/admin/applications` — list all applications with filters
- `GET /api/admin/answers` — list all answer bank entries
- `GET /api/admin/users` — list user summaries
- `GET /api/admin/usage` — daily/weekly usage stats
- `GET /api/admin/receipts/:id` — receipt screenshot (auth + ownership)
- `POST /api/apply/settings` — save apply settings
- `PUT /api/apply/settings` — update apply settings
- `GET /api/apply/answers` — list user answer bank
- `POST /api/apply/answers` — add answer bank entry (question, answer, category)
- `PATCH /api/apply/answers/:id` — update answer bank entry
- `DELETE /api/apply/answers/:id` — delete answer bank entry
- `POST /api/apply/applications/:id` — fill (review) or fill+submit (auto mode)
- `POST /api/apply/autopilot` — autopilot: submit best-matching prepared apps (limit 1-5, stop on 429)
- `GET /api/apply/runs` — list runs (optionally filtered by applicationId)
- `GET /api/apply/runs/:id/receipt` — receipt screenshot (PNG, auth + ownership)
- `POST /api/ats/score` — ATS score scanner (resumeText, jobDescription → overallScore, breakdown, matched/missing keywords, suggestions)
- `POST /api/ats/tailor` — tailor suggestions for resume

**Frontend APIs** (from `src/lib/api.ts`):
- `apiGet(url, options)` — GET request with auth
- `apiPatch(url, body)` — PATCH request
- `apiPost(url, body)` — POST request
- `apiDelete(url, id)` — DELETE request

### HOSTING & TECH STACK

**Hosting Plan:**
- Self-hosted on user's infrastructure (no domain/hosting required)
- Can be hosted on: VPS (DigitalOcean, Linode, Hetzner), Render.com, Railway, or local machine
- Domain optional: `openapply.local` or custom domain via reverse proxy
- No paid subscriptions — fully free and open-source

**Tech Stack:**
- **Framework**: Vite 8 + React 19 + TypeScript 7 + react-router-dom 7
- **Backend**: Express 5 + dotenv + ESM
- **CSS**: lucide-react + hand-written CSS (no library components needed)
- **Database**: PostgreSQL (`pg`) when `DATABASE_URL` is set; built-in `node:sqlite` as the zero-config local/test fallback. One async store interface in `server/db.js` hides the dialect differences (placeholders, `LIKE`→`ILIKE`, `INSERT OR IGNORE`, `RETURNING id`).
- **AI Providers**: `local` deterministic default; optional `openrouter`, `gemini`, `groq`, `ollama`, `custom`
- **Fallback**: Failed AI calls fall back to local
- **Browser Automation**: `playwright-core` (devDependency) drives system Chrome/Edge (no bundled 300MB browser download)
- **Environment Variables**: `.env` for `DATABASE_URL` (Postgres), `OPENAPPLY_DB` (SQLite path), `GEMINI_API_KEY`, `OPENAPPLY_CHROME_PATH`, `OPENAPPLY_RECEIPT_DIR`, `OPENAPPLY_ALLOW_LOCAL`
- **Build**: `npm run build` → `tsc --noEmit && vite build` (CSS 108.00 kB gzip, JS 480.61 kB gzip)
- **Tests**: `npm test` → 22 tests, 0 failures; `npm run smoke` → 11/11; `npm run mcp:check` → 23/23; `npm run pg:verify` → 46/46 against real PostgreSQL

**Key Architecture Decisions:**
1. **ESM only** — no CommonJS mixing
2. **Dual storage, Postgres first for hosted use** — `DATABASE_URL` selects PostgreSQL (Neon/Supabase/Railway/self-hosted); SQLite stays the zero-config local and test backend. No ORM; a small async adapter keeps the rest of the code in one SQL style.
3. **playwright-core** — system Chrome/Edge paths, no bundled download
4. **Zod** for schema validation
5. **MCP SDK** for model context protocol
6. **All work since commit 38ebf30 is uncommitted** — base commit is the starting point
7. **Review-first default** for autonomous apply — never submits without explicit user confirmation
8. **Caps and handoff** — daily auto-submit cap, manual handoff for CAPTCHA/legally sensitive questions

### GITHUB INSPIRATIONS & REPORTS
Inspired by and referencing these GitHub projects/findings:

1. **feder-cr/Jobs_Applier_AI_Agent (AIHawk)** — 32,951★ MIT — "Autonomous job applier agent"
2. **Pickle-Pixel/ApplyPilot** — 1,935★ AGPL-3.0 — "Any site. Any form."
3. **sentient-engineering/jobber** — 736★ MIT — job matching engine
4. **strelov1/freehire** — 4,184★ MIT — MCP + API, career-board crawlers
5. **stickerdaniel/linkedin-mcp-server** — 4,612★ — LinkedIn MCP server
6. **career-ops-hq/career-ops** — 207 board providers, `SUPPORTED_JOB_BOARDS.md`
7. **queries "mcp job"** — 4,059 repos "mcp resume" — 1,351 "mcp career" — 532
8. **Ifstunchi/openapply** — MIT MCP, 33 tools incl. `inspect_application`/`fill_application`/`submit_application`, visible browser, stops before Submit until user says yes; "Autopilot" on paid plans
9. **gzchenhao/openhire** — MIT Python MCP/CLI, 16 tools, `authorize_application` returns URL only
10. **FreeApply/freeapply** — MIT MCP + local dashboard
11. **niragmehta/autoapply-mcp** — requires recorded human approval to submit
12. **AIApply MCP** at https://aiapply.co/mcp
13. **MCP server** (`mcp/server.mjs`) — 5 tools; `scripts/mcp-check.mjs` expects 23 checks
14. **GitHub survey**: "mcp job" 4,059 repos, "mcp resume" 1,351, "mcp career" 532
15. **Live probe results**: Ashby 25 boards (openai 878, harvey 329, sierra 195, ramp 178, notion 174, perplexity 152, cohere 141, langchain 99, temporal 98, decagon 87, supabase 78, modal 73, lovable 72, elevenlabs 66, render 48, suno 44, hex 40, vanta 37, replit 31, linear 30, gamma 18, railway 7, posthog 6, runway 3, prefect 3); Greenhouse 30 verified boards (anthropic 736, stripe 721, databricks 719, cloudflare 542, mongodb 441, okx 423, datadog 375, elastic 316, samsara 311, toast 307, brex 283, gitlab 246, binance 236, flexport 232, robinhood 217, coinbase 214, affirm 202, reddit 170, lyft 154, figma 152, pinterest 135, asana 117, twilio 111, gusto 87, dropbox 82, vercel 81, chime 75, instacart 67, discord 27, airtable 10)

### TECHNICAL APPROACH
1. **Research Phase**: 
   - Surveyed 4,059 "mcp job" repos, 1,351 "mcp resume" repos, 532 "mcp career" repos
   - Analyzed career-ops (207 board providers), freehire, OpenHire/OpenApply/FreeApply/autoapply-mcp
   - Live probe: 57 boards, 10,682 jobs confirmed (Greenhouse 7,789 + Ashby 2,887 + others ~351)
   
2. **Architecture**:
   - Vite 8 + React 19 + TS 7 + react-router-dom 7 + lucide-react + hand-written CSS
   - Express 5 + PostgreSQL (`pg`) / `node:sqlite` fallback + dotenv + ESM
   - playwright-core for browser automation (system Chrome/Edge paths)
   - Zod for schema validation
   - Modular route structure: `server/routes/` (apply, admin, jobs, accounts, practice)
   - Frontend: `src/pages/` (Applications, AdminDashboard, Jobs, etc.)
   - Library: `src/lib/` (api.ts, format.ts, types.ts, store.ts)
   
3. **Core Features Implementation**:
   - **Job Feeds**: 57 boards → 10,682 jobs via keyless public APIs (Greenhouse, Ashby, Remotive, Jobicy, Himalayas, RemoteOK)
   - **ATS Detection**: `detectAts(url)` — returns {id, submit, hosts} with allowlist validation, SSRF protection (rejects evil domains, localhost without flag, 169.254.169.254 metadata server)
   - **Apply Engine**: `runApplication(db, userId, appId, {submit, auto, headless, testUrl})` — inserts/updates apply_runs, returns parsed run with statuses running|filled|submitted|unverified|needs_input|unsupported|failed
   - **Answer Bank**: `listBank`, `addBankEntry`, `updateBankEntry`, `deleteBankEntry` — Jaccard similarity + token containment matching
   - **Field Classification**: `classifyField(field, ctx)` — returns {action, kind, value?, option?, reason?, bankId?} with built-in identity/contact/resume/cover/years/country/location rules, demographic skip, bank lookup, cover-letter fallback
   - **ATS Score**: `atsScore(resumeText, jobDescription)` — deterministic 0-100 with breakdown
   - **LaTeX Builder**: `buildLatex(resumeData)` → .tex source with packages, commands, skill categories, experience/education formatting
   - **Country Parsing**: `countryFromLocation(location)` — handles "Austin, TX", "Berlin, Germany", "Remote (UK)", state codes + country aliases
   - **Name Splitting**: `splitName("Mary Jane Watson")` → {first: "Mary", last: "Jane Watson"}
   
4. **Safety/ToS Boundaries**:
   - No credential/auth bypass
   - No LinkedIn/Indeed account automation or bots
   - No CAPTCHA circumvention
   - No fake claims of submission
   - No AIApply branding/copy
   - Sample jobs carry no fabricated URLs
   - Autonomous apply = auto-filling + (under explicit auto mode) submitting to direct employer ATS public forms only
   - Review-first default with answer bank
   - Caps and manual handoff for CAPTCHA/legally sensitive questions
   - Unsupported ATS (Workday, iCIMS) marked unsupported (need account)

### FILE STRUCTURE SUMMARY
- **server/** (16 files): app.js, auth.js, db.js, jobs.js, apply.js, apply-lib.js, apply-store.js, browser.js, hr-agent.js, latex-builder.js, routes/apply.js, routes/admin.js, ai.js, kit.js, util.js
- **src/** (12 files): App.tsx, mainLayout.tsx, pages/Applications.tsx, pages/AdminDashboard.tsx, pages/*, lib/types.ts, lib/api.ts, lib/format.ts, lib/store.ts, components/*, constants/
- **tests/** (6 files): api.test.mjs, apply.test.mjs, plus helpers (mock-ats.mjs)
- **scripts/**: screenshots.mjs, smoke.mjs, mcp-check.mjs
- **config**: README.md, RESEARCH.md, REQUIREMENTS.md, LICENSE, .env.example

### PROJECT STATUS
- ✅ All 16 test suites pass (0 failures)
- ✅ Build: `tsc 0 errors; Vite build successful`
- ✅ 57 job boards → 10,682+ live jobs
- ✅ Autonomous apply engine with guardrails
- ✅ ATS score scanner (deterministic, no API keys)
- ✅ LaTeX resume builder
- ✅ Admin console (overview, applications, answers, usage, settings)
- ✅ Free, self-hosted, no paid subscriptions
- ✅ Git add completed for all new/modified files
- ⏬ Ready for `git commit` and GitHub upload