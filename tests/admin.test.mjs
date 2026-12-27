// Admin console API tests: real HTTP against the real Express app.
// Verifies that admin endpoints are locked down and actually work.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";

process.env.OPENAPPLY_OFFLINE = "1";

let server;
let db;
let base;
const state = { memberCookie: "", adminCookie: "", memberId: 0, adminId: 0, otherId: 0, appId: 0, runId: 0 };
const ADMIN_EMAIL = `admin-${Date.now()}@example.com`;
const MEMBER_EMAIL = `member-${Date.now()}@example.com`;

async function req(method, path, { body, cookie = state.memberCookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, text, headers: res.headers };
}

function sessionCookie(res) {
  for (const c of res.headers.getSetCookie()) {
    const m = /openapply_session=([^;]+)/.exec(c);
    if (m && m[1]) return `openapply_session=${m[1]}`;
  }
  throw new Error("no session cookie returned");
}

before(async () => {
  const created = await createApp({ dbPath: ":memory:" });
  db = created.db;
  server = await new Promise((resolve) => {
    const s = created.app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;

  const memberSignup = await fetch(`${base}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Mia Member", email: MEMBER_EMAIL, password: "correct horse battery" }),
  });
  assert.equal(memberSignup.status, 201);
  state.memberCookie = sessionCookie(memberSignup);
  state.memberId = (await memberSignup.json()).user.id;

  // ADMIN_EMAILS makes the matching account an administrator without a DB flag.
  process.env.ADMIN_EMAILS = ADMIN_EMAIL;
  const adminSignup = await fetch(`${base}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Ada Admin", email: ADMIN_EMAIL, password: "correct horse battery" }),
  });
  assert.equal(adminSignup.status, 201);
  state.adminCookie = sessionCookie(adminSignup);
  const adminBody = await adminSignup.json();
  state.adminId = adminBody.user.id;
  assert.equal(adminBody.user.is_admin, true, "ADMIN_EMAILS account should be flagged as admin on signup");

  // Seed some data as the member: an answer, a job, an application and an apply run.
  const answer = await req("POST", "/api/apply/answers", {
    cookie: state.memberCookie,
    body: { question: "Will you require sponsorship?", answer: "No", category: "work" },
  });
  assert.equal(answer.status, 201);

  const now = new Date().toISOString();
  const job = await db
    .prepare(
      `INSERT INTO jobs (source, external_id, title, company, location, remote, tags, description, url, apply_url, posted_at, fetched_at)
       VALUES ('greenhouse', 'admin-test-1', 'Platform Engineer', 'Acme', 'Remote', 1, '["Node.js"]', 'Build things.', 'https://example.com/job', 'https://boards.greenhouse.io/acme/jobs/1', ?, ?)`
    )
    .run(now, now);
  const app = await db
    .prepare(
      `INSERT INTO applications (user_id, job_id, status, note, created_at, updated_at, submitted_at)
       VALUES (?, ?, 'submitted', '', ?, ?, ?)`
    )
    .run(state.memberId, Number(job.lastInsertRowid), now, now, now);
  state.appId = Number(app.lastInsertRowid);
  const run = await db
    .prepare(
      `INSERT INTO apply_runs (user_id, application_id, job_id, mode, status, started_at)
       VALUES (?, ?, ?, 'auto', 'submitted', ?)`
    )
    .run(state.memberId, state.appId, Number(job.lastInsertRowid), now);
  state.runId = Number(run.lastInsertRowid);
});

after(async () => {
  delete process.env.ADMIN_EMAILS;
  await new Promise((resolve) => server.close(resolve));
  try {
    await db.close();
  } catch {
    /* ignore */
  }
});

test("admin endpoints reject anonymous and non-admin users", async () => {
  const locked = ["/api/admin/overview", "/api/admin/users", "/api/admin/applications", "/api/admin/answers", "/api/admin/usage", "/api/admin/settings"];
  for (const path of locked) {
    const anon = await req("GET", path, { cookie: "" });
    assert.equal(anon.status, 401, `${path} anonymous should be 401`);
    const member = await req("GET", path, { cookie: state.memberCookie });
    assert.equal(member.status, 403, `${path} member should be 403`);
  }
  const me = await req("GET", "/api/auth/me", { cookie: state.memberCookie });
  assert.equal(me.data.user.is_admin, false, "regular members must not be admins");
});

test("admins can read overview, users, applications, answers, settings and usage", async () => {
  const cookie = state.adminCookie;

  const overview = await req("GET", "/api/admin/overview", { cookie });
  assert.equal(overview.status, 200, overview.text);
  assert.ok(overview.data.users >= 2);
  assert.equal(overview.data.applications, 1);
  assert.equal(overview.data.submitted, 1);
  assert.equal(overview.data.jobs, 1);
  assert.equal(overview.data.applyRuns, 1);
  assert.equal(overview.data.submittedRuns, 1);

  const users = await req("GET", "/api/admin/users", { cookie });
  assert.equal(users.status, 200, users.text);
  const emails = users.data.users.map((u) => u.email);
  assert.ok(emails.includes(MEMBER_EMAIL) && emails.includes(ADMIN_EMAIL));
  assert.equal(users.data.users.every((u) => u.password_hash === undefined), true, "never leak password hashes");
  assert.equal(users.data.users.find((u) => u.email === ADMIN_EMAIL).is_admin, true);

  const apps = await req("GET", "/api/admin/applications?status=submitted&limit=10", { cookie });
  assert.equal(apps.status, 200, apps.text);
  assert.equal(apps.data.total, 1);
  assert.equal(apps.data.applications.length, 1);
  assert.equal(apps.data.applications[0].title, "Platform Engineer");
  assert.equal(apps.data.applications[0].company, "Acme");
  assert.equal(apps.data.applications[0].user_email, MEMBER_EMAIL);

  const none = await req("GET", "/api/admin/applications?status=offer", { cookie });
  assert.equal(none.data.total, 0);
  assert.equal(none.data.applications.length, 0);

  const answers = await req("GET", "/api/admin/answers", { cookie });
  assert.equal(answers.status, 200, answers.text);
  assert.equal(answers.data.answers.length, 1);
  assert.equal(answers.data.answers[0].question, "Will you require sponsorship?");
  assert.equal(answers.data.answers[0].user_email, MEMBER_EMAIL);

  const settings = await req("GET", "/api/admin/settings", { cookie });
  assert.equal(settings.status, 200, settings.text);
  assert.ok(Array.isArray(settings.data.settings));

  const usage = await req("GET", "/api/admin/usage?period=week", { cookie });
  assert.equal(usage.status, 200, usage.text);
  assert.equal(usage.data.period, "week");
  assert.equal(usage.data.dailyUsage.length, 1);
  assert.equal(usage.data.dailyUsage[0].runs, 1);
  assert.equal(usage.data.dailyUsage[0].submitted, 1);
  assert.equal(usage.data.dailyUsage[0].user_email, MEMBER_EMAIL);
});

test("a database is_admin flag grants access even without ADMIN_EMAILS", async () => {
  await db.prepare("UPDATE users SET is_admin = 1 WHERE id = ?").run(state.adminId);
  delete process.env.ADMIN_EMAILS;

  const me = await req("GET", "/api/auth/me", { cookie: state.adminCookie });
  assert.equal(me.data.user.is_admin, true);
  const overview = await req("GET", "/api/admin/overview", { cookie: state.adminCookie });
  assert.equal(overview.status, 200, overview.text);
  const member = await req("GET", "/api/admin/overview", { cookie: state.memberCookie });
  assert.equal(member.status, 403);
});

test("admin receipt metadata is restricted to the run owner", async () => {
  const anon = await req("GET", `/api/admin/receipts/${state.runId}`, { cookie: "" });
  assert.equal(anon.status, 401);
  const owner = await req("GET", `/api/admin/receipts/${state.runId}`, { cookie: state.memberCookie });
  assert.equal(owner.status, 200, owner.text);
  assert.equal(owner.data.run.status, "submitted");
  assert.equal(owner.data.receiptAvailable, false);
  const other = await req("GET", `/api/admin/receipts/${state.runId}`, { cookie: state.adminCookie });
  assert.equal(other.status, 403, "even admins cannot read another user's receipt metadata here");
});
