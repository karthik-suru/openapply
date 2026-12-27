// End-to-end verification of the PostgreSQL storage backend against a real
// PostgreSQL server (no mocks). It creates an isolated schema, boots the full
// Express app on an ephemeral port against it, drives the HTTP API through
// every feature area, checks transactions, then drops the schema.
//
// Usage:
//   DATABASE_URL="postgres://user:pass@host:5432/dbname" node scripts/pg-verify.mjs
//   node scripts/pg-verify.mjs "postgres://..."     (URL can also be an argument)
//
// Nothing outside the temporary schema is touched.
import pg from "pg";
import { createApp } from "../server/app.js";

process.env.OPENAPPLY_OFFLINE = "1"; // sample jobs only: no live feed network calls
const ADMIN_EMAIL = "pg-admin@openapply.local";
const USER_EMAIL = "pg-user@openapply.local";
const PASSWORD = "verify-pass-12345";
process.env.ADMIN_EMAILS = ADMIN_EMAIL;

const rawUrl = process.argv[2] || process.env.DATABASE_URL;
if (!rawUrl || !/^postgres(ql)?:\/\//i.test(rawUrl)) {
  console.error("Usage: DATABASE_URL=postgres://... node scripts/pg-verify.mjs");
  process.exit(2);
}

const schema = `openapply_verify_${Date.now().toString(36)}`;
const parsed = new URL(rawUrl);
parsed.searchParams.delete("options");
const baseUrl = parsed.toString();

const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " - " + detail : ""}`);
};

function scopedUrl(schemaName, useSearchPath) {
  const u = new URL(baseUrl);
  if (useSearchPath) u.searchParams.set("options", `-c search_path=${schemaName}`);
  return u.toString();
}

const admin = new pg.Pool({ connectionString: scopedUrl(schema, false), max: 2 });
let created = null;
let server = null;

async function req(base, method, path, { cookie, body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const setCookies = res.headers.getSetCookie?.() || [res.headers.get("set-cookie")].filter(Boolean);
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON response */
  }
  return { status: res.status, json, cookie: setCookies.map((c) => c.split(";")[0]).join("; ") };
}

async function signup(base, name, email) {
  const r = await req(base, "POST", "/api/auth/signup", { body: { name, email, password: PASSWORD, role: "Frontend Engineer" } });
  return r;
}

try {
  // ---- isolated schema + app boot ----
  await admin.query(`CREATE SCHEMA ${schema}`);
  const url = scopedUrl(schema, true);
  created = await createApp({ databaseUrl: url });
  const { app, db } = created;
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  check("app boots against real PostgreSQL", db.kind === "postgres", `kind=${db.kind} schema=${schema}`);

  // ---- health & schema ----
  const health = await req(base, "GET", "/api/health");
  check("GET /api/health", health.status === 200 && health.json?.ok === true);

  const tables = (await admin.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name",
    [schema]
  )).rows.map((r) => r.table_name);
  const expected = ["users", "sessions", "profiles", "resumes", "jobs", "saved_jobs", "cover_letters", "applications", "interview_sessions", "settings", "api_tokens", "meta", "apply_settings", "answer_bank", "apply_runs"];
  const missing = expected.filter((t) => !tables.includes(t));
  check("schema created inside isolated schema", missing.length === 0, `tables=${tables.length} missing=${missing.join(",") || "none"}`);

  // Re-running schema init is idempotent (ALTER ... ADD COLUMN IF NOT EXISTS).
  let reopenOk = true;
  try {
    const second = await createApp({ databaseUrl: url });
    await second.db.close();
  } catch (err) {
    reopenOk = false;
    console.log("  reopen error:", err.message);
  }
  check("schema init is idempotent on reopen", reopenOk);

  // ---- demo seeding (ensureDemoUser + createKit + INSERT OR IGNORE) ----
  const demo1 = await req(base, "POST", "/api/auth/demo", { body: {} });
  const demo2 = await req(base, "POST", "/api/auth/demo", { body: {} });
  check("demo login seeds and is idempotent", demo1.status === 200 && demo2.status === 200 && demo2.json?.created === false, `created1=${demo1.json?.created} created2=${demo2.json?.created}`);
  const demoDash = await req(base, "GET", "/api/dashboard", { cookie: demo1.cookie });
  check("demo dashboard", demoDash.status === 200 && demoDash.json?.profile?.email === "demo@openapply.local" && demoDash.json?.stats?.resumes >= 1, `stats=${JSON.stringify(demoDash.json?.stats || {})}`);

  // ---- signup / login / profile ----
  const userSignup = await signup(base, "PG User", USER_EMAIL);
  check("signup creates user", userSignup.status === 201 && userSignup.json?.user?.email === USER_EMAIL, `status=${userSignup.status}`);
  const dup = await signup(base, "PG User", USER_EMAIL);
  check("duplicate signup rejected", dup.status === 409);
  const userLogin = await req(base, "POST", "/api/auth/login", { body: { email: USER_EMAIL, password: PASSWORD } });
  check("login returns session", userLogin.status === 200 && /openapply_session=/.test(userLogin.cookie));
  const uc = userLogin.cookie;

  const profilePut = await req(base, "PUT", "/api/profile", {
    cookie: uc,
    body: {
      headline: "Senior Frontend Engineer", phone: "+1 555 0100", location: "Remote", linkedin: "https://linkedin.com/in/pg",
      website: "", years_experience: 7, target_roles: ["Frontend Engineer", "Full Stack Engineer"], target_locations: ["Remote"],
      remote_only: true, min_salary: 90000, currency: "USD", skills: ["React", "TypeScript", "Node.js", "CSS"], summary: "Engineer who ships accessible interfaces.",
    },
  });
  const profileGet = await req(base, "GET", "/api/profile", { cookie: uc });
  check("profile upsert round-trips", profilePut.status === 200 && profileGet.json?.profile?.headline === "Senior Frontend Engineer" && profileGet.json?.profile?.skills?.includes("TypeScript") && profileGet.json?.profile?.remote_only === true, `skills=${profileGet.json?.profile?.skills?.join(",")}`);

  // ---- resumes (insert + lastInsertRowid, update, list, tailor) ----
  const resumeList0 = await req(base, "GET", "/api/resumes", { cookie: uc });
  const resumeId = resumeList0.json?.resumes?.[0]?.id;
  check("signup seeds a default resume", resumeList0.status === 200 && Boolean(resumeId), `id=${resumeId}`);
  const resumeGet = await req(base, "GET", `/api/resumes/${resumeId}`, { cookie: uc });
  const resumeData = resumeGet.json?.resume?.data || {};
  resumeData.contact = { ...(resumeData.contact || {}), fullName: "PG User", email: USER_EMAIL, phone: "+1 555 0100", location: "Remote" };
  resumeData.headline = "Senior Frontend Engineer";
  resumeData.summary = "Frontend engineer with seven years of experience building accessible React and TypeScript products for large teams.";
  resumeData.skills = ["React", "TypeScript", "Node.js", "CSS", "Accessibility", "Design Systems"];
  resumeData.experience = [
    {
      id: "exp1", company: "Acme", title: "Senior Frontend Engineer", location: "Remote", startDate: "2021-01", endDate: "", current: true,
      bullets: ["Built a design system in React and TypeScript used by 12 product teams.", "Improved accessibility and cut bundle size by 30 percent."],
    },
  ];
  const resumePut = await req(base, "PUT", `/api/resumes/${resumeId}`, { cookie: uc, body: { title: "PG Master Resume", data: resumeData } });
  check("resume update + profile sync", resumePut.status === 200 && resumePut.json?.resume?.title === "PG Master Resume", `status=${resumePut.status}`);
  const resumeNew = await req(base, "POST", "/api/resumes", { cookie: uc, body: { title: "Second Resume", duplicateOf: resumeId } });
  check("resume create (RETURNING id)", resumeNew.status === 201 && resumeNew.json?.resume?.id > resumeId, `newId=${resumeNew.json?.resume?.id}`);
  const defaultSet = await req(base, "POST", `/api/resumes/${resumeId}/default`, { cookie: uc, body: {} });
  check("resume set default", defaultSet.status === 200);

  // ---- jobs: offline sample upsert, ILIKE search, detail, save, refresh ----
  const jobsRes = await req(base, "GET", "/api/jobs?limit=10", { cookie: uc });
  const jobs = jobsRes.json?.jobs || [];
  check("jobs seeded via offline refresh", jobsRes.status === 200 && jobs.length > 0, `returned=${jobs.length} total=${jobsRes.json?.total}`);
  const search = await req(base, "GET", "/api/jobs?q=engineer&limit=10", { cookie: uc });
  check("job search (ILIKE) finds matches", search.status === 200 && (search.json?.jobs?.length || 0) > 0, `matches=${search.json?.jobs?.length}`);
  const searchEsc = await req(base, "GET", "/api/jobs?q=%25&limit=5", { cookie: uc });
  check("job search handles LIKE wildcard escaping", searchEsc.status === 200, `matches=${searchEsc.json?.jobs?.length}`);
  const jobId = jobs[0]?.id;
  const jobDetail = await req(base, "GET", `/api/jobs/${jobId}`, { cookie: uc });
  check("job detail + suggestions", jobDetail.status === 200 && jobDetail.json?.job?.id === jobId && Array.isArray(jobDetail.json?.suggestions), `score=${jobDetail.json?.job?.match?.score}`);
  const save1 = await req(base, "POST", `/api/jobs/${jobId}/save`, { cookie: uc, body: {} });
  const savedList = await req(base, "GET", "/api/jobs?saved=1", { cookie: uc });
  const save2 = await req(base, "POST", `/api/jobs/${jobId}/save`, { cookie: uc, body: {} });
  check("save/unsave job", save1.json?.saved === true && savedList.json?.jobs?.some((j) => j.id === jobId) && save2.json?.saved === false);
  const refresh = await req(base, "POST", "/api/jobs/refresh", { cookie: uc, body: {} });
  check("jobs refresh (offline, ON CONFLICT upsert)", refresh.status === 200 && refresh.json?.status?.providers?.length >= 1, `providers=${refresh.json?.status?.providers?.length}`);
  const status = await req(base, "GET", "/api/jobs/status", { cookie: uc });
  check("jobs status meta round-trip", status.status === 200 && status.json?.status?.hasLive === false);

  // ---- ATS + tailoring + kit + cover letter ----
  const ats = await req(base, "POST", "/api/ats", { cookie: uc, body: { resumeId, jobDescription: "Senior React TypeScript engineer with design systems and accessibility experience." } });
  check("ATS report", ats.status === 200 && typeof ats.json?.report?.score === "number", `score=${ats.json?.report?.score}`);
  const tailor = await req(base, "POST", `/api/resumes/${resumeId}/tailor`, { cookie: uc, body: { jobId, useAI: false } });
  check("local resume tailoring creates resume", tailor.status === 201 && tailor.json?.resume?.id > resumeId, `method=${tailor.json?.method}`);

  const kit = await req(base, "POST", "/api/applications/kit", { cookie: uc, body: { jobId } });
  const appId = kit.json?.application?.id;
  check("application kit creates resume + cover + application", kit.status === 201 && Boolean(appId) && Boolean(kit.json?.application?.resume?.id) && Boolean(kit.json?.application?.coverLetter?.id), `appId=${appId} status=${kit.status}`);
  const kitAgain = await req(base, "POST", "/api/applications/kit", { cookie: uc, body: { jobId } });
  check("kit is idempotent per job", kitAgain.status === 200 && kitAgain.json?.existing === true && kitAgain.json?.application?.id === appId);

  const appDetail = await req(base, "GET", `/api/applications/${appId}`, { cookie: uc });
  check("application detail", appDetail.status === 200 && appDetail.json?.application?.job?.id === jobId);
  const appPatch = await req(base, "PATCH", `/api/applications/${appId}`, { cookie: uc, body: { status: "interview", note: "Phone screen booked" } });
  check("application status update", appPatch.status === 200 && appPatch.json?.application?.status === "interview" && Boolean(appPatch.json?.application?.submittedAt));
  await req(base, "PATCH", `/api/applications/${appId}`, { cookie: uc, body: { status: "ready", note: "" } });
  const appList = await req(base, "GET", "/api/applications?status=ready", { cookie: uc });
  check("application list + counts", appList.status === 200 && appList.json?.applications?.some((a) => a.id === appId) && appList.json?.counts?.interview === 0, `counts=${JSON.stringify(appList.json?.counts)}`);

  const letters = await req(base, "GET", "/api/cover-letters", { cookie: uc });
  const letterId = letters.json?.letters?.[0]?.id;
  check("cover letter list", letters.status === 200 && Boolean(letterId));
  const letterGet = await req(base, "GET", `/api/cover-letters/${letterId}`, { cookie: uc });
  const letterPut = await req(base, "PUT", `/api/cover-letters/${letterId}`, { cookie: uc, body: { body: "Dear hiring team, I would love to help build accessible products with you." } });
  const letterCreate = await req(base, "POST", "/api/cover-letters", { cookie: uc, body: { jobId, resumeId, tone: "enthusiastic" } });
  check("cover letter CRUD", letterGet.status === 200 && letterPut.status === 200 && letterCreate.status === 201, `created=${letterCreate.json?.coverLetter?.id} method=${letterCreate.json?.coverLetter?.method}`);

  // ---- interview practice ----
  const session = await req(base, "POST", "/api/interview/sessions", { cookie: uc, body: { role: "Frontend Engineer", jobId, difficulty: "standard" } });
  const sessionId = session.json?.session?.id;
  const questionId = session.json?.session?.questions?.[0]?.id;
  const answer = await req(base, "POST", `/api/interview/sessions/${sessionId}/answer`, { cookie: uc, body: { questionId, answer: "In my last role I built a React design system in TypeScript that twelve teams adopted, improving accessibility across the product." } });
  const sample = await req(base, "POST", `/api/interview/sessions/${sessionId}/sample`, { cookie: uc, body: { questionId } });
  const outline = await req(base, "POST", `/api/interview/sessions/${sessionId}/outline`, { cookie: uc, body: { questionId } });
  check("interview session flow (create, answer, sample, outline)", session.status === 201 && answer.status === 200 && typeof answer.json?.feedback?.overall === "number" && sample.status === 200 && outline.status === 200, `sessionId=${sessionId} overall=${answer.json?.feedback?.overall}`);

  // ---- apply settings + answer bank + runs ----
  const applyGet0 = await req(base, "GET", "/api/apply/settings", { cookie: uc });
  const applyPut = await req(base, "PUT", "/api/apply/settings", { cookie: uc, body: { mode: "review", dailyCap: 7, minScore: 65, includeCoverLetter: false } });
  check("apply settings upsert", applyGet0.json?.settings?.mode === "review" && applyPut.status === 200 && applyPut.json?.settings?.dailyCap === 7 && applyPut.json?.settings?.includeCoverLetter === false && applyPut.json?.usage?.remaining === 7, `settings=${JSON.stringify(applyPut.json?.settings)}`);

  const bank1 = await req(base, "POST", "/api/apply/answers", { cookie: uc, body: { question: "Are you authorized to work?", answer: "Yes", category: "work" } });
  const bankId = bank1.json?.answer?.id;
  const bankDup = await req(base, "POST", "/api/apply/answers", { cookie: uc, body: { question: "  are you AUTHORIZED to work? ", answer: "Yes, without sponsorship", category: "work" } });
  const bankPatch = await req(base, "PATCH", `/api/apply/answers/${bankId}`, { cookie: uc, body: { category: "eligibility" } });
  const bankList = await req(base, "GET", "/api/apply/answers", { cookie: uc });
  check("answer bank create/upsert/patch/list", bank1.status === 201 && bankDup.status === 200 && bankDup.json?.answer?.updated === true && bankDup.json?.answer?.id === bankId && bankPatch.status === 200 && bankPatch.json?.answer?.category === "eligibility" && bankList.json?.answers?.length === 1, `entries=${bankList.json?.answers?.length}`);

  // Apply attempt on a sample job has no supported ATS URL -> recorded run.
  const runRes = await req(base, "POST", `/api/apply/applications/${appId}`, { cookie: uc, body: {} });
  const runId = runRes.json?.run?.id;
  check("apply attempt records run (lastInsertRowid + finish update)", runRes.status === 200 && ["unsupported", "failed", "unverified", "needs_input", "filled", "submitted"].includes(runRes.json?.run?.status), `status=${runRes.json?.run?.status} runId=${runId}`);
  const runs = await req(base, "GET", `/api/apply/runs?applicationId=${appId}`, { cookie: uc });
  check("apply run list", runs.status === 200 && runs.json?.runs?.some((r) => r.id === runId));
  const receipt = await req(base, "GET", `/api/apply/runs/${runId}/receipt`, { cookie: uc });
  check("receipt 404 when run has no screenshot", receipt.status === 404);
  const bankDel = await req(base, "DELETE", `/api/apply/answers/${bankId}`, { cookie: uc });
  check("answer delete", bankDel.status === 200 && bankDel.json?.ok === true);

  // ---- personal API token ----
  const tokenRes = await req(base, "POST", "/api/tokens", { cookie: uc, body: { name: "PG verify token" } });
  const tokenRaw = tokenRes.json?.token;
  const tokenRecordId = tokenRes.json?.tokenRecord?.id;
  const meByToken = await req(base, "GET", "/api/auth/me", { token: tokenRaw });
  const tokenList = await req(base, "GET", "/api/tokens", { cookie: uc });
  const tokenDel = await req(base, "DELETE", `/api/tokens/${tokenRecordId}`, { cookie: uc });
  const meAfterRevoke = await req(base, "GET", "/api/auth/me", { token: tokenRaw });
  check("personal API token create/use/revoke", tokenRes.status === 201 && meByToken.json?.user?.email === USER_EMAIL && tokenList.json?.tokens?.some((t) => t.id === tokenRecordId && t.last_used_at) && tokenDel.status === 200 && meAfterRevoke.json?.user === null, `revokedUser=${JSON.stringify(meAfterRevoke.json?.user)}`);

  // ---- export + logout ----
  const exportRes = await req(base, "GET", "/api/export", { cookie: uc });
  const logout = await req(base, "POST", "/api/auth/logout", { cookie: uc, body: {} });
  const meAfterLogout = await req(base, "GET", "/api/auth/me", { cookie: uc });
  check("data export + logout invalidates session", exportRes.status === 200 && exportRes.json?.resumes?.length >= 1 && Array.isArray(exportRes.json?.coverLetters) && exportRes.json?.applications?.length >= 1 && logout.status === 200 && meAfterLogout.json?.user === null);

  // ---- admin console ----
  const adminSignup = await signup(base, "PG Admin", ADMIN_EMAIL);
  const ac = adminSignup.cookie;
  const nonAdminTry = await req(base, "GET", "/api/admin/overview", { cookie: demo1.cookie });
  check("admin API forbidden for non-admin", nonAdminTry.status === 403);
  const adminCall = async (path) => (await req(base, "GET", path, { cookie: ac })).json;
  const overview = await adminCall("/api/admin/overview");
  const usageDay = await adminCall("/api/admin/usage?period=day");
  const usageWeek = await adminCall("/api/admin/usage?period=week");
  const adminApps = await adminCall("/api/admin/applications?status=ready&limit=10");
  const adminAnswers = await adminCall("/api/admin/answers");
  const adminSettings = await adminCall("/api/admin/settings");
  const adminUsers = await adminCall("/api/admin/users");
  check("admin overview counts", overview?.users >= 3 && overview?.jobs > 0 && overview?.applications >= 1 && overview?.applyRuns >= 1, JSON.stringify(overview));
  check("admin usage (substr group by)", Array.isArray(usageDay?.dailyUsage) && Array.isArray(usageWeek?.dailyUsage));
  check("admin applications filter", Array.isArray(adminApps?.applications) && adminApps.applications.some((a) => a.id === appId) && adminApps?.total >= 1, `total=${adminApps?.total}`);
  check("admin answers / settings / users", Array.isArray(adminAnswers?.answers) && Array.isArray(adminSettings?.settings) && Array.isArray(adminUsers?.users) && adminUsers.users.find((u) => u.email === ADMIN_EMAIL)?.is_admin === true, `users=${adminUsers?.users?.length}`);

  // ---- transaction semantics on real PostgreSQL ----
  await db.tx(async () => {
    await db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("pg_verify_commit", "committed");
  });
  const committed = await db.prepare("SELECT value FROM meta WHERE key = ?").get("pg_verify_commit");
  let rolledBack = false;
  try {
    await db.tx(async () => {
      await db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("pg_verify_rollback", "should-not-persist");
      throw new Error("intentional rollback");
    });
  } catch {
    rolledBack = true;
  }
  const leftover = await db.prepare("SELECT value FROM meta WHERE key = ?").get("pg_verify_rollback");
  check("transaction commit and rollback are real", committed?.value === "committed" && rolledBack && leftover === undefined, `leftover=${JSON.stringify(leftover)}`);

  // No unhandled server errors were printed above; a final dashboard call confirms the pool is healthy.
  const finalDemo = await req(base, "POST", "/api/auth/demo", { body: {} });
  check("pool healthy after full run", finalDemo.status === 200);
} catch (err) {
  console.error("\nVERIFY SCRIPT ERROR:", err);
  checks.push({ name: "unexpected script error", pass: false, detail: String(err?.message || err) });
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (created) await created.db.close().catch(() => {});
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch((err) => console.warn("drop schema failed:", err.message));
  await admin.end().catch(() => {});
}

const failed = checks.filter((c) => !c.pass);
console.log(`\nSUMMARY: ${checks.length - failed.length}/${checks.length} passed`);
process.exit(failed.length ? 1 : 0);
