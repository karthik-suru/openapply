#!/usr/bin/env node
// End-to-end smoke test: boots the real production server (built dist/ + Express)
// on a throwaway SQLite database, drives the main user journey over HTTP, and
// checks the built frontend is served correctly. Exits non-zero on any failure.
//
// Usage: npm run smoke   (requires `npm run build` first — `npm run serve` does both)

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OFFLINE = process.env.SMOKE_ONLINE === "1" ? "0" : "1";

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function fail(msg) {
  console.error(`\n  ✗ FAIL  ${msg}\n`);
  process.exitCode = 1;
  throw new Error(msg);
}

let passed = 0;
function pass(msg) {
  passed += 1;
  console.log(`  ✓ ${msg}`);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const distIndex = path.join(ROOT, "dist", "index.html");
if (!fs.existsSync(distIndex)) {
  console.error("dist/index.html not found — run `npm run build` first.");
  process.exit(1);
}

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const dbPath = path.join(os.tmpdir(), `openapply-smoke-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);

const child = spawn(process.execPath, ["server/index.js"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), OPENAPPLY_DB: dbPath, OPENAPPLY_OFFLINE: OFFLINE },
  stdio: ["ignore", "pipe", "pipe"],
});

let serverLog = "";
child.stdout.on("data", (d) => (serverLog += d.toString()));
child.stderr.on("data", (d) => (serverLog += d.toString()));

function cleanup() {
  try {
    if (!child.killed) child.kill();
  } catch {
    /* ignore */
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(dbPath + suffix, { force: true });
    } catch {
      /* ignore */
    }
  }
}

async function waitForServer(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) break;
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  fail(`server did not become healthy on ${base}\n--- server log ---\n${serverLog.slice(-2000)}`);
}

let cookie = "";
async function req(method, urlPath, { body, auth, useCookie = true, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (useCookie && cookie) h.Cookie = cookie;
  if (auth) h.Authorization = `Bearer ${auth}`;
  const res = await fetch(base + urlPath, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of setCookies) {
    const m = new RegExp(`openapply_session=([^;]+)`).exec(c);
    if (m) cookie = c.split(";")[0].includes("=") && /Max-Age=0/.test(c) ? "" : `openapply_session=${m[1]}`;
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: res.status, data, text, headers: res.headers };
}

function expectStatus(r, status, label) {
  assert(r.status === status, `${label}: expected HTTP ${status}, got ${r.status} — ${r.text.slice(0, 300)}`);
}

try {
  await waitForServer();
  console.log(`\nOpenApply smoke test → ${base}  (${OFFLINE === "1" ? "offline/sample jobs" : "live job feeds"})\n`);

  // ---------- static frontend ----------
  const home = await req("GET", "/", { useCookie: false });
  expectStatus(home, 200, "GET /");
  assert(home.text.includes('<div id="root">'), "index.html should mount #root");
  assert(/assets\/index-[^"]+\.js/.test(home.text), "index.html should reference a built JS bundle");
  const jsHref = /src="(\/assets\/index-[^"]+\.js)"/.exec(home.text)?.[1];
  const cssHref = /href="(\/assets\/index-[^"]+\.css)"/.exec(home.text)?.[1];
  assert(jsHref && cssHref, "built asset links missing from index.html");
  const js = await req("GET", jsHref, { useCookie: false });
  expectStatus(js, 200, `GET ${jsHref}`);
  assert(js.text.length > 50_000, "JS bundle looks too small");
  const css = await req("GET", cssHref, { useCookie: false });
  expectStatus(css, 200, `GET ${cssHref}`);
  assert(css.text.includes("--brand") || css.text.includes("--violet") || css.text.includes("#5b5bd6"), "CSS bundle should include app tokens");
  const deepLink = await req("GET", "/app/jobs", { useCookie: false, headers: { Accept: "text/html" } });
  expectStatus(deepLink, 200, "GET /app/jobs (SPA fallback)");
  assert(deepLink.text.includes('<div id="root">'), "SPA deep link should serve index.html");
  const security = home.headers.get("content-security-policy");
  assert(security && security.includes("default-src 'self'"), "CSP header should be set on HTML responses");
  pass("built frontend is served (HTML, JS, CSS, SPA deep links, CSP)");

  // ---------- health ----------
  const health = await req("GET", "/api/health", { useCookie: false });
  expectStatus(health, 200, "GET /api/health");
  assert(health.data?.ok === true && health.data?.name === "OpenApply", "health payload unexpected");
  pass("health check");

  // ---------- auth ----------
  const email = `smoke-${Date.now()}@example.com`;
  const signup = await req("POST", "/api/auth/signup", { body: { name: "Smoke Tester", email, password: "smoke-password-123", role: "Frontend Engineer" } });
  expectStatus(signup, 201, "POST /api/auth/signup");
  assert(cookie.startsWith("openapply_session="), "signup must set a session cookie");
  const me = await req("GET", "/api/auth/me");
  assert(me.data?.user?.email === email, "session should identify the new user");
  pass("signup + session cookie");

  // ---------- jobs ----------
  const jobs = await req("GET", "/api/jobs?limit=5&sort=match");
  expectStatus(jobs, 200, "GET /api/jobs");
  assert(jobs.data.jobs.length > 0, "expected at least one job (live or sample)");
  assert(jobs.data.jobs.every((j) => typeof j.match?.score === "number"), "jobs should be match-scored");
  if (OFFLINE === "1") {
    assert(jobs.data.hasLive === false && jobs.data.jobs.every((j) => j.source === "sample"), "offline mode should serve sample listings only");
    pass(`job feed (${jobs.data.total} sample listings, scored)`);
  } else {
    assert(jobs.data.hasLive === true, "online mode should have live feeds");
    const nonSample = jobs.data.jobs.filter((j) => j.source !== "sample");
    assert(nonSample.length > 0 && nonSample.every((j) => /^https?:\/\//.test(j.url)), "live jobs must carry original URLs");
    pass(`job feed (${jobs.data.total} live listings from ${jobs.data.status.providers.filter((p) => p.ok && p.id !== "sample").length} sources)`);
  }
  const jobId = jobs.data.jobs[0].id;
  const jobDetail = await req("GET", `/api/jobs/${jobId}`);
  expectStatus(jobDetail, 200, "GET /api/jobs/:id");
  assert(jobDetail.data.job.id === jobId && Array.isArray(jobDetail.data.suggestions), "job detail shape unexpected");
  pass("job detail");

  // ---------- resumes + ATS ----------
  const resumes = await req("GET", "/api/resumes");
  expectStatus(resumes, 200, "GET /api/resumes");
  const resumeId = resumes.data.resumes[0].id;
  const ats = await req("POST", "/api/ats", { body: { resumeId, jobId } });
  expectStatus(ats, 200, "POST /api/ats");
  assert(typeof ats.data.report.score === "number" && ats.data.report.checks.length >= 5, "ATS report shape unexpected");
  pass(`resume + ATS analysis (score ${ats.data.report.score}/100, grade ${ats.data.report.grade})`);

  // ---------- application kit ----------
  const kit = await req("POST", "/api/applications/kit", { body: { jobId } });
  expectStatus(kit, 201, "POST /api/applications/kit");
  const app = kit.data.application;
  assert(app.status === "ready" && app.resume?.id && app.coverLetter?.id, "kit should include a ready application, resume copy and cover letter");
  assert(app.coverLetter.body.length > 200, "cover letter should be substantial");
  const again = await req("POST", "/api/applications/kit", { body: { jobId } });
  expectStatus(again, 200, "POST /api/applications/kit (repeat)");
  assert(again.data.existing === true && again.data.application.id === app.id, "kit creation must be idempotent per job");
  const patched = await req("PATCH", `/api/applications/${app.id}`, { body: { status: "submitted", note: "Submitted on the company site." } });
  expectStatus(patched, 200, "PATCH /api/applications/:id");
  assert(patched.data.application.status === "submitted" && patched.data.application.submittedAt, "status change should be recorded");
  pass("application kit (tailored resume + cover letter + tracked application, idempotent)");

  // ---------- dashboard ----------
  const dash = await req("GET", "/api/dashboard");
  expectStatus(dash, 200, "GET /api/dashboard");
  assert(dash.data.stats.activeApplications >= 1, "dashboard should count the tracked application");
  assert(dash.data.recommended.length >= 1, "dashboard should recommend jobs");
  pass("dashboard summary");

  // ---------- cover letter + interview + tools ----------
  const letter = await req("POST", "/api/cover-letters", { body: { jobId, resumeId, tone: "confident", useAI: false } });
  expectStatus(letter, 201, "POST /api/cover-letters");
  assert(letter.data.coverLetter.body.length > 200 && letter.data.method === "local", "local cover letter should be generated");
  const session = await req("POST", "/api/interview/sessions", { body: { role: "Frontend Engineer", jobId, useAI: false } });
  expectStatus(session, 201, "POST /api/interview/sessions");
  assert(session.data.session.questions.length >= 6, "interview session should include questions");
  const q = session.data.session.questions[0];
  const answer = await req("POST", `/api/interview/sessions/${session.data.session.id}/answer`, {
    body: { questionId: q.id, useAI: false, answer: "When I led the checkout redesign at my last company, our conversion rate had dropped and release quality was inconsistent. I was asked to rebuild the frontend with React and TypeScript. I profiled the bundle, introduced code splitting and set up visual regression tests with the team. As a result, page load time dropped by 42 percent and checkout conversion rose by 11 percent." },
  });
  expectStatus(answer, 200, "POST /api/interview/sessions/:id/answer");
  assert(typeof answer.data.feedback.overall === "number" && answer.data.feedback.strengths.length > 0, "answer should receive structured feedback");
  const followUp = await req("POST", "/api/tools/follow-up", { body: { type: "post_interview", company: "Northwind Labs", role: "Frontend Engineer", interviewer: "Priya", useAI: false } });
  expectStatus(followUp, 200, "POST /api/tools/follow-up");
  assert(followUp.data.body.includes("Northwind Labs"), "follow-up email should reference the company");
  pass("cover letter, interview practice with feedback, career tools");

  // ---------- settings + tokens + MCP auth ----------
  const settings = await req("GET", "/api/settings/ai");
  expectStatus(settings, 200, "GET /api/settings/ai");
  assert(settings.data.settings.provider === "local", "new users should default to the free local engine");
  const tokenRes = await req("POST", "/api/tokens", { body: { name: "smoke" } });
  expectStatus(tokenRes, 201, "POST /api/tokens");
  const token = tokenRes.data.token;
  assert(/^oa_[0-9a-f]{48}$/.test(token), "API token format unexpected");
  const viaToken = await req("GET", "/api/jobs?limit=2", { useCookie: false, auth: token });
  expectStatus(viaToken, 200, "GET /api/jobs with Bearer token");
  assert(viaToken.data.jobs.length === 2, "Bearer token should authenticate API + MCP access");
  pass("AI settings (local default) + personal API token auth");

  // ---------- logout ----------
  const logout = await req("POST", "/api/auth/logout", { body: {} });
  expectStatus(logout, 200, "POST /api/auth/logout");
  const after = await req("GET", "/api/profile");
  expectStatus(after, 401, "GET /api/profile after logout");
  pass("logout invalidates session");

  console.log(`\n  All ${passed} smoke checks passed.\n`);
} catch (err) {
  if (!process.exitCode) console.error(err);
  if (process.exitCode) {
    console.error("--- server log (tail) ---");
    console.error(serverLog.slice(-1500));
  }
} finally {
  cleanup();
}

process.exit(process.exitCode || 0);
