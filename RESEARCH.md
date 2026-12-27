# Research notes

**Question:** can a complete "AI job application" workspace like [AIApply](https://aiapply.co/) be built as a free, open-source, self-hosted alternative — and what should we learn from the [awesome-reverse-engineer-anything](https://github.com/AIshihzong/awesome-reverse-engineer-anything) project before building it?

**Date of research:** 26 December 2026. Public pages change; figures below are snapshots with dates.

---

## 1. `awesome-reverse-engineer-anything` — what it is and what it teaches

### What the repo is

- Repo: `AIshihzong/awesome-reverse-engineer-anything` — "Awesome REA (Reverse Engineer Anything): curated AI reverse engineering cases. What AI agents (REA, Craft Anything, Claude Code, Codex) reverse-engineered and rebuilt, open-source alternatives by app, and which ones really used REA. Unofficial, bilingual, every case checked."
- License: **CC0-1.0** (content list). Created 13 Oct 2026; at fetch time (26 Dec 2026) about **1,449 stars, 306 forks**, primary language Python; a GitHub Pages site mirrors it.
- Explicitly **not affiliated with `morluto/rea`**. "REA" started as `morluto/rea`, an MIT-licensed MCP server + CLI (`rea-agents`) that lets coding agents inspect binaries, Electron apps, .NET assemblies, APKs, firmware and websites (driving Hopper, Ghidra, IDA, JADX) and explain/rebuild features with evidence.
- The list spans a wider wave: official showcases (DX-Ball, Notion clipboard bridge, TH04, Aegis, CTF challenge), community rebuilds of apps/games, static recompilation projects, hardware/protocol work and security tooling.

### What makes it credible

The repo is built around **claim verification**, not hype:

- Every case gets a tag: `REA` (project/post/official showcase says REA was used), `AI-RE` (AI reverse engineering with other or unnamed tools), `Rebuild` (clean-room rewrite with no RE evidence), `Claim?` (unverified), `Manual RE`.
- It states plainly that of the six most-shared cases, **only one** says in its own repo that it used REA; two say so only in the author's post; the rest used other tools or are unverified.
- It cites third-party controlled tests that are *not* flattering to the hype: `rea-lab` (five preregistered studies, 482 runs with Claude Code — no significant solve-rate gain with REA, roughly 2× time and cost) and `leanrea` (36 runs — a plain shell skill came close in accuracy at ~38% less wall time and ~35% less cost).
- It carries an explicit legal/controversy section: reverse engineering is governed by local law, licences and terms of service; the list covers public information for learning, interoperability and preservation. Static recompilation projects ship no game files and require your own legally dumped copy.
- It tracks "open-source alternatives" by the app they replace (38 rows with licence and status), e.g. projects built to replace or interoperate with OBS, Plex, Logitech G HUB, PowerToys, Figma `.fig` files, Axure `.rp`, QuickBooks, Synapse, etc. — several explicitly say "contains none of its code, icons, images or text".

### What we took from it for OpenApply

| Lesson from REA list | How OpenApply applies it |
| --- | --- |
| **Label the evidence, not the hype.** The list distinguishes `REA`, `AI-RE`, `Rebuild`, `Claim?`. | Every generated document carries a **Built-in** vs **AI** method badge, and API responses include `method` + `model` (plus `fallbackReason` when a real AI call failed and the deterministic engine stepped in). Job cards are labelled with their source; the offline fallback is visibly tagged **"Sample listing"** and the Jobs page says live feeds were unreachable. |
| **Clean-room rebuild of publicly visible behaviour, not copied internals/assets.** | OpenApply was designed from AIApply's *public* marketing pages and feature names. No AIApply code, copy, logo, brand assets, private APIs or logged-in flows were accessed or reused. The name, visual identity and all copy are original. |
| **Don't overclaim what automation did.** The list caught cases where "built with REA" wasn't true in the repo itself. | OpenApply's "Auto-Apply" is **explicitly assisted**: it auto-*prepares* tailored resume + cover letter + tracked application and stops there. Nothing is submitted to any third-party job board; the UI, landing FAQ, MCP tool descriptions and `nextStep` outputs all say the user submits on the original posting and marks it submitted. Sample jobs have no invented external URLs. |
| **Respect ToS and legality.** REA list devotes a section to it. | No login bypass, no scraping behind authentication, no CAPTCHA/anti-bot circumvention, no fake applications. Only keyless public job APIs and public Greenhouse boards. |
| **Ship real evidence.** | This repo includes integration tests over real HTTP (`tests/api.test.mjs`), an end-to-end production smoke test (`scripts/smoke.mjs`), an MCP protocol check using the official SDK (`scripts/mcp-check.mjs`), and automated screenshot/console QA (`scripts/screenshots.mjs`). Results are stated in the README. |
| **Open source should be genuinely usable, not a demo.** The list's "use it today" table highlights runnable projects with licences. | OpenApply is MIT, single-command run, zero mandatory paid services, zero mandatory API keys, and exports all user data as JSON. |

The meta-lesson: the interesting thing about the REA wave is not "AI clones any app in minutes" — the curated list itself pushes back on that, with unverified tags and neutral benchmarks — it is **evidence-driven rebuilding plus honest scoping**. OpenApply tries to hold that same standard for a closed SaaS product.

---

## 2. AIApply — public-page teardown

Source: [aiapply.co](https://aiapply.co/) homepage and linked public pages, reviewed 26 Dec 2026. AIApply is a UK-registered company (AIApply Ltd) offering a proprietary, vendor-hosted SaaS. Pricing and plan details are presented in its sign-up flow and change; they were not part of this pass, so we only describe what the public pages claim.

### Positioning

- Headline: **"Stop applying. Start interviewing."** Subhead: *"AiApply agents at work: one is looking for Software Engineer roles, another has found a Product Designer role at Google, remote in the UK, a 92% match. Our AI Agent finds the roles, tailors your resume and applies for you. You turn up to the interview."*
- Social-proof numbers on the page: **838,757 interviews landed**, **20 million jobs**, **310 interviews today** (marketing claims; not independently verified).
- Trust signals: large testimonial wall, Google Cloud partner badge, "Use AiApply in your AI chat" links (ChatGPT, Claude, Gemini, Grok, Perplexity).

### How it says it works (4 steps)

1. **Your agent scans the entire market** — every new listing across job boards and career pages.
2. **Finds the best matches** — scored against skills, salary and location, with user-set limits.
3. **Applies first** — a CV and cover letter rewritten for each role, sent automatically.
4. **Lands interviews** — practice questions for what's coming.

### Product modules on the public site

| Module | Public description | OpenApply response |
| --- | --- | --- |
| **Auto Apply** | "Applies to perfectly matched positions daily"; automated applications using credits. | **Replicated honestly as assisted auto-prepare**: scoring + batch kit creation + pipeline; submission stays manual. |
| **AI Resume Creator / resume builder** | Generates resumes and cover letters per job from skills and experience; ATS-friendly claims; LinkedIn-to-resume; resume examples. | **Replicated in full locally**: structured resume editor, live preview, PDF export, ATS check, tailor-to-job producing a new copy, cover letter generator + checker. No LinkedIn import (would need LinkedIn auth/API — out of scope, see below). |
| **Interview Copilot / Interview Buddy** | "Live AI coaching during the interview, then a feedback summary afterwards"; mock interviews. | **Mock interview practice replicated** (question sets, model answers, STAR outlines, scored feedback). **Not built:** real-time in-interview coaching / audio listening — it needs microphone capture + live model streaming, raises consent and platform concerns, and isn't free to run. Deliberately out of scope. |
| **Job board** | Internal job board with matched roles. | **Replicated with public keyless feeds** (Remotive, Jobicy, Himalayas, Arbeitnow, RemoteOK, Greenhouse boards) + profile match scores + filters + saved jobs. Not the same inventory as a proprietary 20M-listing index. |
| **Career tools** | AI cover letter generator, AI resume scanner, resume translator, "all free tools". | **Partly replicated**: cover letter check, resume quick scan, bullet booster, LinkedIn headline generator, follow-up email writer. **Not built:** resume translation to other languages (the AI layer could do it, no dedicated UI yet). |
| **AiApply MCP** | Hosted MCP server with OAuth so AI chats can use AIApply. | **Replicated self-hosted**: local stdio MCP server with 5 tools authenticated by a personal API token (`oa_…`). No OAuth. |
| **For businesses** (white label, coaches, affiliates, hire talent, human data labs) | B2B offerings. | **Out of scope** for a personal self-hosted tool. |

### What a user actually needs from a tool like this

Distilled from the public flow, the core job-to-be-done is:

1. *Find relevant roles without refreshing ten tabs.* → aggregated, de-duplicated, profile-scored feed.
2. *Don't send the same resume everywhere.* → tailored resume copy + matching cover letter in one kit.
3. *Don't lose track of what was sent.* → pipeline board with statuses and links to generated documents.
4. *Prepare for the interview once someone replies.* → role-specific questions, outlines, and feedback.
5. *Own my data and not pay a subscription for template AI.* → self-hosted MIT app, your own SQLite file or PostgreSQL database, free AI or none.

OpenApply covers 1–5. The one thing it intentionally does not do is press "submit" on third-party sites for you.

---

## 3. Replicated vs. adapted vs. excluded

| Capability | Decision | Notes |
| --- | --- | --- |
| Job discovery + matching | **Adapted** | Six keyless public feeds instead of proprietary crawling; local 0–100 match score with 5-part breakdown. |
| Resume builder, ATS analysis, tailoring | **Replicated** | Deterministic engine works with no key; AI polish optional. |
| Cover letter generation + checking | **Replicated** | Four tones; built only from real resume content; free-text mode for arbitrary jobs. |
| Auto Apply | **Adapted (assisted)** | `auto-prepare` top matches; user reviews, opens original posting, marks submitted. |
| Application tracker | **Replicated** | 6 statuses, notes, timestamps, dashboard summary. |
| Interview prep | **Partially replicated** | Mock Q&A, STAR, feedback; no live in-interview copilot. |
| Resume translator | **Excluded** | Could be added as a tool using the AI layer; low priority. |
| LinkedIn-to-resume import | **Excluded** | Requires LinkedIn account/API access; conflicts with no-auth-bypass rule. |
| Live job-board auto-submission | **Excluded by design** | ToS, anti-bot, legal and honesty reasons. |
| Hosted OAuth MCP | **Adapted** | Local stdio MCP with a personal API token. |
| White-label / B2B / affiliate | **Excluded** | Not relevant to a personal self-hosted tool. |
| Analytics, telemetry, paid tiers | **Excluded** | No tracking; MIT; all features unlocked. |

---

## 4. Free stack research

### Application stack

| Layer | Choice | Why it is free / good |
| --- | --- | --- |
| UI | React 19 + TypeScript + Vite 8 + react-router-dom 7 + lucide-react (ISC) | All MIT/ISC; fast build (~1s), simple static output served by the API. |
| Styling | Hand-written CSS partials, tokens + responsive + print CSS | No UI kit licence or Tailwind toolchain; full control of the distinctive indigo/lime design; Inter + Sora from Google Fonts with system fallbacks. |
| API | Node.js 22 + Express 5 | MIT; one runtime for frontend build scripts and backend. |
| Database | PostgreSQL (`pg`) when `DATABASE_URL` is set; Node built-in `node:sqlite` otherwise | SQLite: zero dependencies, zero native builds, zero DB server; single file, trivial backup. Postgres: same SQL through a thin async adapter, for managed hosts and no-disk deployments (free Neon/Supabase tiers). |
| Auth | Own scrypt + httpOnly cookie sessions + hashed personal API tokens | No paid auth provider; no secrets in the repo. |
| MCP | `@modelcontextprotocol/sdk` + `zod` | MIT; official SDK, local stdio transport. |
| Tests/QA | `node:test`, `playwright-core` + system Chrome | Built-in test runner; no browser download needed if Chrome/Edge is installed. |

### AI providers (bring your own free key, or use none)

| Provider | Free option | Default model in OpenApply | Notes from research |
| --- | --- | --- | --- |
| Built-in `local` | Always free, unlimited, offline | — | Deterministic tailoring, cover letters, questions, feedback, tools. Default for every new account. |
| OpenRouter | Free models tagged `:free` | `z-ai/glm-5.3:free` | One API key; model picker filters to `:free` models; free-model availability and rate limits change frequently. |
| Google Gemini API | AI Studio free tier | `gemini-flash-lite-latest` | Generous free requests/minute; key from aistudio.google.com/apikey. |
| Groq | Free tier | `llama-3.3-70b-versatile` | Very fast inference; free tier rate-limited. |
| Ollama | Self-hosted, unlimited | `llama3.2` | Runs on your own machine; no key, no cloud; needs a decent CPU/GPU and disk. |
| Custom | Depends on endpoint | — | Any OpenAI-compatible `/chat/completions` base URL (LM Studio, vLLM, Together free models, etc.). |

All AI paths in OpenApply are **best-effort with automatic local fallback**: if the provider errors, times out or returns an unexpected JSON shape, the response is still produced by the built-in engine and flagged `method: "local"` with `fallbackReason`.

### Job feeds (tested live on 26 Dec 2026)

A live refresh against a temp DB took **4.5 seconds** and inserted **2,591 jobs** (all six providers `ok=true`):

| Source | Type | Jobs returned | Notes |
| --- | --- | --- | --- |
| Remotive | Public API, no key | 11 | `remotive.com/api/remote-jobs?limit=150`; the free API's live window was small on the test day. |
| Jobicy | Public API, no key | 100 | `jobicy.com/api/v2/remote-jobs`; includes salary fields for some. |
| Himalayas | Public API, no key | 20 | `himalayas.app/jobs/api`; includes min/max salary and currency. |
| Arbeitnow | Public API, no key | 120 | `arbeitnow.com/api/job-board-api`; mostly EU/remote. |
| RemoteOK | Public API, no key | 100 | `remoteok.com/api`; legacy `legal` first row filtered. |
| Greenhouse boards | Public board API, no key | 2,230 | `boards-api.greenhouse.io/v1/boards/{stripe,figma,gitlab,datadog,anthropic}/jobs?content=true`; full descriptions; **largest source** and all URLs are original postings. |

Design consequences:

- A live-only feed would be thin on some days, so the **Greenhouse company boards** anchor volume and quality; the other five add breadth.
- Normalisation includes HTML stripping, entity decoding, salary parsing, remote inference and ISO date parsing; dedupe key is `(source, external_id)` with upsert.
- Top-10 live matches for the demo persona all had valid `https://` URLs; zero live jobs had descriptions under 80 characters.
- Sample fallback has **10 fictional listings** across frontend, backend, data, product, design, DevOps, marketing, customer success, ML and finance — enough to exercise search, filters, dashboard and scoring offline. They are hidden when any live job exists.

### Why the match score works the way it does

`role fit 35` (target titles in title/description) + `skills fit 35` (how many listed skills the posting mentions, against up to 6 required) + `location 15` (remote preference / target locations) + `salary 5` (posted max vs. minimum) + `freshness 10` (posting age). Each part returns a human-readable reason; the UI shows the breakdown, matched skills and missing skills. It is deterministic and explainable rather than a black box.

---

## 5. Legal, ethical and ToS guardrails

1. **No credential or auth bypass.** OpenApply never logs into user accounts on other sites and never uses unofficial private APIs.
2. **No automatic third-party submissions and no fake claims of them.** The product calls its feature "auto-prepare" / "assisted", and all docs/UI/MCP text repeat that the user submits.
3. **No fake inventory.** Sample listings are clearly labelled, carry no invented URLs, and are removed once live data exists. Live listings link to their original posting.
4. **Clean-room branding.** No AIApply logo, copy, layout clone, or trademark use beyond nominative comparison ("AIApply" named factually with a no-affiliation disclaimer).
5. **Public data only.** Keyless, publicly documented job APIs; respect their fair use with a 30-minute server-side cache.
6. **AI transparency.** Outputs distinguish AI-generated from built-in templates; no claims that AI-written content is human-written; the user is always the final reviewer.
7. **Data ownership.** Your SQLite file or your Postgres database + JSON export; no analytics or third-party trackers. Google Fonts is the only external asset request from the browser (and degrades gracefully offline).

---

## 6. Verification snapshot

| Check | Result |
| --- | --- |
| `npm run build` (tsc + Vite) | Passes; bundle ≈ 471 kB JS (135 kB gzip) + 108 kB CSS (20 kB gzip) |
| `npm test` | 15/15 test blocks pass (in-memory DB, offline feeds, real HTTP) |
| `npm run smoke` | 11/11 checks pass against the built production server on a temp DB — offline **and** online (online run: 1,800 live listings from 6 sources) |
| `npm run mcp:check` | 23/23 checks pass via the official MCP SDK client |
| Live feed refresh (temp DB) | 6/6 providers OK, 2,591 jobs in 4.5s |
| `npm run screenshots` | 21 screenshots (desktop + mobile, incl. job-detail kit modal); 0 console errors, 0 page errors, 0 failed requests, no horizontal overflow |
| Tests added for QA fixes | Regression test asserts canonical `DevOps` keyword casing and no doubled periods in generated letters; `npm test` is 15/15 |
| Screenshot QA fixes made | ATS keyword noise (`Engineer`, role words) removed from extracted keywords; natural-language lists in cover letters; a flexbox punctuation gap on the job detail banner fixed |

---

## Sources

- Repository metadata and README: <https://github.com/AIshihzong/awesome-reverse-engineer-anything> (fetched 26 Dec 2026) and raw README on `main`.
- REA upstream referenced by the list: <https://github.com/morluto/rea> · <https://rea.tools/>
- AIApply public homepage and linked product pages: <https://aiapply.co/> (reviewed 26 Dec 2026)
- Provider key/model pages: <https://openrouter.ai/keys> · <https://openrouter.ai/models> · <https://aistudio.google.com/apikey> · <https://console.groq.com/keys> · <https://ollama.com/download>
- Job feed endpoints (live-tested): `remotive.com/api/remote-jobs`, `jobicy.com/api/v2/remote-jobs`, `himalayas.app/jobs/api`, `arbeitnow.com/api/job-board-api`, `remoteok.com/api`, `boards-api.greenhouse.io/v1/boards/<token>/jobs`
