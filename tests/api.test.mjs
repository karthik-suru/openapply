// OpenApply API integration tests — real HTTP against the real Express app
// with an in-memory SQLite database and offline (sample) job data.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";

process.env.OPENAPPLY_OFFLINE = "1";

let server;
let db;
let base;

const state = {
  cookie: "",
  userEmail: "",
  token: "",
  tokenId: 0,
  jobId: 0,
  resumeId: 0,
  tailoredId: 0,
  dupId: 0,
  letterId: 0,
  appId: 0,
  sessionId: 0,
};

async function req(method, path, { body, cookie = state.cookie, token, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (cookie) h.Cookie = cookie;
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const rawSetCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, text, setCookie: rawSetCookie, headers: res.headers };
}

function grabCookie(setCookies) {
  for (const c of setCookies) {
    const m = /openapply_session=([^;]+)/.exec(c);
    if (m && m[1]) return decodeURIComponent(m[1]);
  }
  return "";
}

before(async () => {
  const created = await createApp({ dbPath: ":memory:" });
  db = created.db;
  server = await new Promise((resolve) => {
    const s = created.app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try {
    await db.close();
  } catch {
    /* ignore */
  }
});

/* ------------------------------------------------------------------ */

test("health check and unknown API routes", async () => {
  const health = await req("GET", "/api/health", { cookie: "" });
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.name, "OpenApply");
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "DENY");

  const missing = await req("GET", "/api/definitely-not-a-route", { cookie: "" });
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, "API route not found");

  const badJson = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
  assert.equal(badJson.status, 400);
  const badBody = await badJson.json();
  assert.match(badBody.error, /Invalid JSON/i);
});

test("protected endpoints reject anonymous requests", async () => {
  for (const path of ["/api/profile", "/api/jobs", "/api/dashboard", "/api/resumes", "/api/applications", "/api/tokens", "/api/settings/ai"]) {
    const r = await req("GET", path, { cookie: "" });
    assert.equal(r.status, 401, `${path} should require auth`);
    assert.match(r.data.error, /sign in/i);
  }
  const me = await req("GET", "/api/auth/me", { cookie: "" });
  assert.equal(me.status, 200);
  assert.equal(me.data.user, null);
});

test("signup validates input and creates a session with starter data", async () => {
  const badEmail = await req("POST", "/api/auth/signup", { cookie: "", body: { name: "X", email: "not-an-email", password: "password123" } });
  assert.equal(badEmail.status, 400);
  assert.match(badEmail.data.error, /valid email/i);

  const shortPw = await req("POST", "/api/auth/signup", { cookie: "", body: { name: "X", email: "x@example.com", password: "short" } });
  assert.equal(shortPw.status, 400);
  assert.match(shortPw.data.error, /at least 8/i);

  state.userEmail = `tester-${Date.now()}@example.com`;
  const signup = await req("POST", "/api/auth/signup", {
    cookie: "",
    body: { name: "Taylor Tester", email: state.userEmail, password: "correct horse battery", role: "Frontend Engineer" },
  });
  assert.equal(signup.status, 201);
  assert.equal(signup.data.user.email, state.userEmail);
  assert.equal(signup.data.user.name, "Taylor Tester");
  assert.equal(signup.data.user.password_hash, undefined);
  state.cookie = `openapply_session=${grabCookie(signup.setCookie)}`;
  assert.ok(state.cookie.length > 30, "signup should set a session cookie");
  assert.match(signup.setCookie.join(";"), /HttpOnly/i);

  const dup = await req("POST", "/api/auth/signup", { cookie: "", body: { name: "Taylor", email: state.userEmail, password: "another password" } });
  assert.equal(dup.status, 409);
  assert.match(dup.data.error, /already exists/i);

  const me = await req("GET", "/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, state.userEmail);

  const resumes = await req("GET", "/api/resumes");
  assert.equal(resumes.status, 200);
  assert.equal(resumes.data.resumes.length, 1);
  assert.equal(resumes.data.resumes[0].is_default, true);

  const profile = await req("GET", "/api/profile");
  assert.equal(profile.data.profile.email, state.userEmail);
  assert.ok(Array.isArray(profile.data.profile.skills));
});

test("profile can be read and updated", async () => {
  const payload = {
    headline: "Senior Frontend Engineer · React & TypeScript",
    phone: "+1 (555) 111-2222",
    location: "Austin, TX",
    linkedin: "linkedin.com/in/taylor-tester",
    website: "taylor.dev",
    years_experience: 7,
    target_roles: ["Senior Frontend Engineer", "Frontend Engineer"],
    target_locations: ["Remote", "Austin, TX"],
    remote_only: false,
    min_salary: 120000,
    currency: "USD",
    skills: ["React", "TypeScript", "Next.js", "Node.js", "GraphQL", "Accessibility", "Design Systems", "Testing"],
    summary: "Senior frontend engineer with 7 years building fast, accessible React applications and design systems used by millions.",
  };
  const put = await req("PUT", "/api/profile", { body: payload });
  assert.equal(put.status, 200);
  assert.equal(put.data.profile.headline, payload.headline);
  assert.equal(put.data.profile.years_experience, 7);
  assert.deepEqual(put.data.profile.target_roles, payload.target_roles);
  assert.deepEqual(put.data.profile.skills, payload.skills);
  assert.equal(put.data.profile.min_salary, 120000);

  const get = await req("GET", "/api/profile");
  assert.deepEqual(get.data.profile.skills, payload.skills);
  assert.equal(get.data.profile.website, "taylor.dev");
});

test("jobs feed returns scored sample listings with filters, save toggle and detail", async () => {
  const list = await req("GET", "/api/jobs?limit=50&sort=match");
  assert.equal(list.status, 200);
  assert.equal(list.data.hasLive, false, "offline mode should use bundled samples");
  assert.ok(list.data.jobs.length > 5, "expected sample jobs");
  assert.equal(list.data.status.hasLive, false);
  assert.ok(list.data.total >= list.data.jobs.length);

  const scores = list.data.jobs.map((j) => j.match.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a), "match sort must be descending");
  for (const j of list.data.jobs.slice(0, 5)) {
    assert.equal(j.source, "sample");
    assert.equal(j.match.breakdown.length, 5);
    assert.ok(j.match.score >= 0 && j.match.score <= 100);
    assert.ok(j.description.length > 40);
    // Sample listings never pretend to link to a real external posting.
    assert.equal(j.url, "");
    assert.equal(j.applyUrl, "");
  }
  state.jobId = list.data.jobs[0].id;
  assert.match(list.data.status.lastRefresh, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(list.data.status.providers.some((p) => p.offline));

  const remote = await req("GET", "/api/jobs?remote=1&limit=50");
  assert.ok(remote.data.jobs.length > 0);
  assert.ok(remote.data.jobs.every((j) => j.remote === true));

  const search = await req("GET", "/api/jobs?q=react&limit=50");
  assert.ok(search.data.jobs.length > 0);
  assert.ok(search.data.jobs.length < list.data.total, "text query should narrow results");
  assert.ok(search.data.jobs.some((j) => j.tags.some((t) => /react/i.test(t))));

  const byCompany = await req("GET", "/api/jobs?q=northwind&limit=50");
  assert.ok(byCompany.data.jobs.length > 0);
  assert.ok(byCompany.data.jobs.every((j) => /northwind/i.test(j.company)));

  const page = await req("GET", "/api/jobs?limit=3&offset=0&sort=newest");
  assert.equal(page.data.jobs.length, 3);
  assert.equal(page.data.limit, 3);

  state.jobId = list.data.jobs[0].id;
  const detail = await req("GET", `/api/jobs/${state.jobId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.job.id, state.jobId);
  assert.ok(Array.isArray(detail.data.suggestions));

  const notFound = await req("GET", "/api/jobs/999999");
  assert.equal(notFound.status, 404);

  const save = await req("POST", `/api/jobs/${state.jobId}/save`, { body: {} });
  assert.equal(save.data.saved, true);
  const savedList = await req("GET", "/api/jobs?saved=1&limit=50");
  assert.ok(savedList.data.jobs.some((j) => j.id === state.jobId && j.saved === true));
  const unsave = await req("POST", `/api/jobs/${state.jobId}/save`, { body: {} });
  assert.equal(unsave.data.saved, false);
});

test("resumes: create, edit, duplicate, default, ATS, tailor, delete", async () => {
  const created = await req("POST", "/api/resumes", { body: { title: "Frontend — Master" } });
  assert.equal(created.status, 201);
  const resume = created.data.resume;
  state.resumeId = resume.id;
  assert.equal(resume.title, "Frontend — Master");
  assert.equal(resume.is_default, false);
  assert.equal(resume.data.contact.fullName, "Taylor Tester");
  assert.ok(Array.isArray(resume.data.experience));

  const data = {
    ...resume.data,
    headline: "Senior Frontend Engineer",
    summary: "Senior frontend engineer with 7 years of experience building accessible React and TypeScript applications, design systems and performance improvements for SaaS products.",
    skills: ["React", "TypeScript", "Next.js", "GraphQL", "Accessibility", "Design Systems", "Testing", "Performance Optimization", "Storybook", "Node.js"],
    experience: [
      {
        id: "exp-test-1",
        title: "Senior Frontend Engineer",
        company: "Cloudline Software",
        location: "Remote",
        start: "2022",
        end: "",
        current: true,
        bullets: [
          "Led migration of a 400-screen dashboard from legacy JavaScript to React and TypeScript, cutting page load time by 42%.",
          "Built a shared component library in Storybook adopted by 3 product teams, reducing UI build time by 30%.",
          "Improved Lighthouse accessibility scores from 71 to 98 across core workflows and mentored 4 engineers.",
        ],
      },
    ],
    education: [{ id: "edu-test-1", school: "University of Texas at Austin", degree: "B.S.", field: "Computer Science", start: "2013", end: "2017", details: "" }],
  };
  const put = await req("PUT", `/api/resumes/${resume.id}`, { body: { title: "Frontend — Master", data } });
  assert.equal(put.status, 200);
  assert.equal(put.data.resume.title, "Frontend — Master");
  assert.equal(put.data.resume.data.experience.length, 1);
  assert.equal(put.data.resume.data.skills.length, 10);

  const fetched = await req("GET", `/api/resumes/${resume.id}`);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.data.resume.data.summary, data.summary);

  const dup = await req("POST", `/api/resumes/${resume.id}/duplicate`, { body: {} });
  assert.equal(dup.status, 201);
  state.dupId = dup.data.resume.id;
  assert.match(dup.data.resume.title, /\(copy\)$/);

  const makeDefault = await req("POST", `/api/resumes/${resume.id}/default`, { body: {} });
  assert.equal(makeDefault.status, 200);
  assert.equal(makeDefault.data.ok, true);
  const list = await req("GET", "/api/resumes");
  const def = list.data.resumes.find((r) => r.id === resume.id);
  assert.equal(def.is_default, true);
  assert.equal(list.data.resumes.filter((r) => r.is_default).length, 1);

  // ATS against a pasted job description
  const jd =
    "We are hiring a Senior Frontend Engineer to build accessible React and TypeScript applications. Experience with Next.js, design systems, GraphQL, testing and performance optimization is required. You will partner with product and design and mentor engineers.";
  const ats = await req("POST", "/api/ats", { body: { resumeId: resume.id, jobDescription: jd } });
  assert.equal(ats.status, 200);
  assert.ok(ats.data.report.score >= 50 && ats.data.report.score <= 100);
  assert.ok(typeof ats.data.report.grade === "string" && ats.data.report.grade.length > 0);
  assert.ok(ats.data.report.checks.length >= 6);
  assert.ok(ats.data.report.checks.every((c) => typeof c.score === "number" && typeof c.max === "number" && c.max > 0));
  assert.equal(ats.data.report.hasJobDescription, true);
  assert.ok(ats.data.report.matchedKeywords.includes("react") || ats.data.report.matchedKeywords.some((k) => k.toLowerCase() === "react"));

  // ATS on raw text requires at least 20 chars
  const tooShort = await req("POST", "/api/ats", { body: { resumeText: "too short" } });
  assert.equal(tooShort.status, 400);
  const raw = await req("POST", "/api/ats", {
    body: { resumeText: "Jordan Lee\njordan@example.com\n\nSkills: React, TypeScript, SQL, Python\n\nExperience: Built dashboards in React that reduced report time by 40% across 5 teams." },
  });
  assert.equal(raw.status, 200);
  assert.ok(raw.data.report.score > 0);
  assert.equal(raw.data.report.hasJobDescription, false);

  // Tailor creates a new copy and keeps the original
  const tailor = await req("POST", `/api/resumes/${resume.id}/tailor`, { body: { jobId: state.jobId, useAI: false } });
  assert.equal(tailor.status, 201);
  assert.equal(tailor.data.method, "local");
  assert.notEqual(tailor.data.resume.id, resume.id);
  assert.match(tailor.data.resume.title, /^Tailored — /);
  assert.ok(Array.isArray(tailor.data.changes));
  assert.ok(Array.isArray(tailor.data.matchedKeywords));
  assert.equal(tailor.data.job.id, state.jobId);
  state.tailoredId = tailor.data.resume.id;

  const original = await req("GET", `/api/resumes/${resume.id}`);
  assert.equal(original.data.resume.data.experience.length, 1, "original resume must be untouched");

  // Ownership: another user cannot read this resume
  const other = await req("POST", "/api/auth/signup", { cookie: "", body: { name: "Other Person", email: `other-${Date.now()}@example.com`, password: "password12345" } });
  const otherCookie = `openapply_session=${grabCookie(other.setCookie)}`;
  const stolen = await req("GET", `/api/resumes/${resume.id}`, { cookie: otherCookie });
  assert.equal(stolen.status, 404);

  const del = await req("DELETE", `/api/resumes/${state.dupId}`);
  assert.equal(del.status, 200);
  const gone = await req("GET", `/api/resumes/${state.dupId}`);
  assert.equal(gone.status, 404);
});

test("cover letters: generate, edit, check, delete", async () => {
  const gen = await req("POST", "/api/cover-letters", { body: { jobId: state.jobId, resumeId: state.resumeId, tone: "enthusiastic", useAI: false } });
  assert.equal(gen.status, 201);
  const letter = gen.data.coverLetter;
  state.letterId = letter.id;
  assert.equal(gen.data.method, "local");
  assert.equal(letter.tone, "enthusiastic");
  assert.equal(letter.jobId, state.jobId);
  assert.ok(letter.body.length > 300, "cover letter should be substantial");
  assert.ok(letter.body.includes("Taylor Tester") || letter.body.includes("Taylor"), "letter should be signed");
  assert.equal(gen.data.fallbackReason, undefined);
  assert.equal(letter.method, "local");
  assert.ok(!/\.\./.test(letter.body.replace(/\.\.\./g, "")), "cover letter must not contain doubled periods");

  const list = await req("GET", "/api/cover-letters");
  assert.equal(list.status, 200);
  assert.ok(list.data.letters.some((l) => l.id === letter.id));
  assert.ok(list.data.letters[0].snippet.length > 0);

  const one = await req("GET", `/api/cover-letters/${letter.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.data.coverLetter.job.id, state.jobId);

  const edited = await req("PUT", `/api/cover-letters/${letter.id}`, { body: { title: "My edited letter", body: `${letter.body}\n\nP.S. Available to start within two weeks.` } });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.coverLetter.title, "My edited letter");
  assert.match(edited.data.coverLetter.body, /two weeks/);

  // Free-text generation without a job
  const free = await req("POST", "/api/cover-letters", {
    cookie: state.cookie,
    body: { role: "Product Engineer", company: "Northwind Labs", jobDescription: "Build customer-facing product features in TypeScript and React, own reliability and work closely with design.", tone: "concise", useAI: false },
  });
  assert.equal(free.status, 201);
  assert.equal(free.data.coverLetter.jobId, null);

  const noTarget = await req("POST", "/api/cover-letters", { body: { useAI: false } });
  assert.equal(noTarget.status, 400);

  const checkText =
    "Dear Hiring Team,\n\nI am excited to apply for the Senior Frontend Engineer role at Northwind Labs. In my current role at Cloudline Software I led the migration of a 400-screen dashboard to React and TypeScript, cutting page load time by 42% and improving accessibility scores from 71 to 98. I built a shared component library in Storybook adopted by three product teams, reducing UI build time by 30%. I would love to bring that same focus on performance and accessible design systems to your team.\n\nThank you for your time and consideration. I would welcome the chance to discuss how I can contribute.\n\nSincerely,\nTaylor Tester";
  const check = await req("POST", "/api/cover-letters/check", { body: { text: checkText, jobDescription: "Senior Frontend Engineer. React, TypeScript, accessibility, design systems, performance." } });
  assert.equal(check.status, 200);
  assert.ok(check.data.report.score >= 40 && check.data.report.score <= 100);
  assert.ok(check.data.report.checks.length >= 4);
  assert.equal(check.data.report.hasJobDescription, true);
  assert.ok(check.data.report.wordCount > 80);

  const tooShort = await req("POST", "/api/cover-letters/check", { body: { text: "Too short." } });
  assert.equal(tooShort.status, 400);

  const del = await req("DELETE", `/api/cover-letters/${free.data.coverLetter.id}`);
  assert.equal(del.status, 200);
});

test("application kits, auto-prepare, pipeline PATCH and dashboard", async () => {
  const kit = await req("POST", "/api/applications/kit", { body: { jobId: state.jobId } });
  assert.equal(kit.status, 201);
  assert.equal(kit.data.existing, false);
  const app = kit.data.application;
  state.appId = app.id;
  assert.equal(app.status, "ready");
  assert.equal(app.jobId, state.jobId);
  assert.ok(app.resume?.id, "kit should include a tailored resume");
  assert.ok(app.coverLetter?.id, "kit should include a cover letter");
  assert.ok(app.coverLetter.body.length > 200);
  assert.ok(Array.isArray(kit.data.changes));
  assert.ok(Array.isArray(kit.data.matchedKeywords));
  assert.equal(app.job.source, "sample");
  assert.equal(app.job.url, "", "sample listings must not fabricate external URLs");
  assert.equal(app.job.applyUrl, "");

  // Idempotent: asking again returns the same kit
  const again = await req("POST", "/api/applications/kit", { body: { jobId: state.jobId } });
  assert.equal(again.status, 200);
  assert.equal(again.data.existing, true);
  assert.equal(again.data.application.id, app.id);

  const noJob = await req("POST", "/api/applications/kit", { body: {} });
  assert.equal(noJob.status, 400);
  const missingJob = await req("POST", "/api/applications/kit", { body: { jobId: 999999 } });
  assert.equal(missingJob.status, 404);

  // Auto-prepare top matches (sample jobs exist, so this creates kits without AI)
  const auto = await req("POST", "/api/applications/auto-prepare", { body: { limit: 2, minScore: 0 } });
  assert.equal(auto.status, 200);
  assert.equal(auto.data.created.length, 2);
  assert.ok(auto.data.matchedCount >= 2);
  for (const c of auto.data.created) {
    assert.notEqual(c.jobId, state.jobId, "already tracked job should be skipped");
    assert.ok(c.applicationId > 0 && c.matchScore >= 0);
  }
  const autoJobId = auto.data.created[0].jobId;

  // Free-text application (no kit)
  const manual = await req("POST", "/api/applications", { body: { jobId: autoJobId } });
  if (manual.status === 201) {
    assert.equal(manual.data.application.status, "ready");
    await req("DELETE", `/api/applications/${manual.data.application.id}`);
  } else {
    assert.equal(manual.status, 409, "job already tracked by auto-prepare");
  }
  const manualOther = await req("POST", "/api/applications", { body: { jobId: 999999 } });
  assert.equal(manualOther.status, 404);

  const detail = await req("GET", `/api/applications/${app.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.application.id, app.id);
  assert.ok(detail.data.application.resume.data.skills.length > 0);

  const badStatus = await req("PATCH", `/api/applications/${app.id}`, { body: { status: "hired!!" } });
  assert.equal(badStatus.status, 400);

  const submitted = await req("PATCH", `/api/applications/${app.id}`, { body: { status: "submitted", note: "Submitted on the company site with the tailored resume." } });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.data.application.status, "submitted");
  assert.ok(submitted.data.application.submittedAt, "submittedAt should be stamped");
  assert.match(submitted.data.application.note, /company site/);

  const interview = await req("PATCH", `/api/applications/${app.id}`, { body: { status: "interview" } });
  assert.equal(interview.data.application.status, "interview");

  const all = await req("GET", "/api/applications");
  assert.equal(all.status, 200);
  assert.ok(all.data.counts.interview >= 1);
  assert.ok(Array.isArray(all.data.statuses));
  const filtered = await req("GET", "/api/applications?status=interview");
  assert.ok(filtered.data.applications.length >= 1);
  assert.ok(filtered.data.applications.every((a) => a.status === "interview"));

  // The job now shows the linked application on the feed
  const job = await req("GET", `/api/jobs/${state.jobId}`);
  assert.equal(job.data.job.application.id, app.id);
  assert.equal(job.data.job.application.status, "interview");

  const dash = await req("GET", "/api/dashboard");
  assert.equal(dash.status, 200);
  assert.equal(dash.data.profile.email, state.userEmail);
  assert.ok(dash.data.completeness > 0);
  assert.ok(dash.data.stats.activeApplications >= 1);
  assert.ok(dash.data.stats.resumes >= 2);
  assert.ok(dash.data.stats.coverLetters >= 2);
  assert.ok(Array.isArray(dash.data.recommended));
  assert.ok(dash.data.recentApplications.some((a) => a.id === app.id));
  assert.equal(dash.data.ai.configured, false);
  assert.equal(dash.data.ai.provider, "local");

  // Delete one auto-prepared application
  const del = await req("DELETE", `/api/applications/${auto.data.created[0].applicationId}`);
  assert.equal(del.status, 200);
  const gone = await req("GET", `/api/applications/${auto.data.created[0].applicationId}`);
  assert.equal(gone.status, 404);
  const dashAfter = await req("GET", "/api/dashboard");
  assert.equal(dashAfter.data.stats.activeApplications, dash.data.stats.activeApplications - 1);
});

test("interview prep: session, sample answer, outline, feedback", async () => {
  const created = await req("POST", "/api/interview/sessions", { body: { role: "Senior Frontend Engineer", difficulty: "standard", useAI: false } });
  assert.equal(created.status, 201);
  assert.equal(created.data.method, "local");
  const session = created.data.session;
  state.sessionId = session.id;
  assert.ok(Array.isArray(session.questions));
  assert.equal(session.questions.length, 8);
  assert.equal(session.answered, 0);
  assert.equal(session.averageScore, null);
  for (const q of session.questions) {
    assert.ok(q.id && q.text.length > 12);
    assert.ok(["behavioral", "role", "company"].includes(q.type));
    assert.ok(q.hint.length > 5);
  }

  const noRole = await req("POST", "/api/interview/sessions", { body: { useAI: false } });
  assert.equal(noRole.status, 400);

  const list = await req("GET", "/api/interview/sessions");
  assert.ok(list.data.sessions.some((s) => s.id === session.id));
  assert.ok(list.data.sessions[0].questionCount >= 6);

  const one = await req("GET", `/api/interview/sessions/${session.id}`);
  assert.equal(one.data.session.id, session.id);

  const q1 = session.questions.find((q) => q.type === "behavioral") || session.questions[0];
  const sample = await req("POST", `/api/interview/sessions/${session.id}/sample`, { body: { questionId: q1.id } });
  assert.equal(sample.status, 200);
  assert.ok(sample.data.sample.text.length > 80);

  const outline = await req("POST", `/api/interview/sessions/${session.id}/outline`, { body: { questionId: q1.id } });
  assert.equal(outline.status, 200);
  for (const k of ["S", "T", "A", "R"]) assert.ok(outline.data.outline[k].length > 10);
  assert.equal(outline.data.outline.question, q1.text);

  const tooShort = await req("POST", `/api/interview/sessions/${session.id}/answer`, { body: { questionId: q1.id, answer: "short", useAI: false } });
  assert.equal(tooShort.status, 400);

  const answer =
    "In my last role at Cloudline Software, our dashboard took over six seconds to load and users were churning. I was tasked with leading a performance overhaul within one quarter. I profiled the bundle, migrated 400 screens to React and TypeScript, and introduced route-level code splitting with a shared component library. As a result, page load time dropped by 42%, Lighthouse accessibility rose from 71 to 98, and the three product teams adopted the library, reducing UI build time by 30%.";
  const feedback = await req("POST", `/api/interview/sessions/${session.id}/answer`, { body: { questionId: q1.id, answer, useAI: false } });
  assert.equal(feedback.status, 200);
  const fb = feedback.data.feedback;
  assert.equal(fb.method, "local");
  assert.ok(fb.overall >= 0 && fb.overall <= 100);
  assert.ok(fb.grade.length > 0);
  assert.ok(Array.isArray(fb.strengths) && fb.strengths.length > 0);
  assert.ok(Array.isArray(fb.improvements) && fb.improvements.length > 0);
  assert.ok(fb.summary.length > 20);
  assert.equal(typeof fb.star.situation, "boolean");
  assert.ok(fb.star.situation === true, "STAR situation should be detected");
  assert.ok(fb.star.result === true, "STAR result should be detected");
  assert.equal(feedback.data.session.answered, 1);
  assert.equal(typeof feedback.data.session.averageScore, "number");

  const persisted = await req("GET", `/api/interview/sessions/${session.id}`);
  assert.equal(persisted.data.session.answers[q1.id].overall, fb.overall);

  const badQuestion = await req("POST", `/api/interview/sessions/${session.id}/answer`, { body: { questionId: "nope", answer, useAI: false } });
  assert.equal(badQuestion.status, 400);

  const del = await req("DELETE", `/api/interview/sessions/${session.id}`);
  assert.equal(del.status, 200);
  const gone = await req("GET", `/api/interview/sessions/${session.id}`);
  assert.equal(gone.status, 404);
});

test("free tools: follow-up email, headline, bullet booster", async () => {
  const email = await req("POST", "/api/tools/follow-up", {
    body: { type: "post_interview", company: "Northwind Labs", role: "Senior Frontend Engineer", interviewer: "Priya Shah", notes: "the design-system migration", useAI: false },
  });
  assert.equal(email.status, 200);
  assert.equal(email.data.method, "local");
  assert.match(email.data.subject, /Thank you/i);
  assert.match(email.data.body, /Hi Priya/);
  assert.match(email.data.body, /Northwind Labs/);
  assert.match(email.data.body, /design-system migration/);

  const headline = await req("POST", "/api/tools/headline", { body: { role: "Frontend Engineer", skills: ["React", "TypeScript", "GraphQL"], years: 6, useAI: false } });
  assert.equal(headline.status, 200);
  assert.equal(headline.data.method, "local");
  assert.ok(Array.isArray(headline.data.headlines));
  assert.ok(headline.data.headlines.length >= 3);
  assert.ok(headline.data.headlines[0].includes("Frontend Engineer"));
  assert.ok(headline.data.headlines.some((h) => /React/.test(h)));

  const bullet = await req("POST", "/api/tools/bullet", { body: { bullet: "Responsible for fixing bugs in the checkout page and helping with releases", useAI: false } });
  assert.equal(bullet.status, 200);
  assert.equal(bullet.data.method, "local");
  assert.ok(bullet.data.improved.length > 10);
  assert.ok(!/^Responsible for/i.test(bullet.data.improved), "weak opener should be rewritten");
  assert.ok(Array.isArray(bullet.data.notes) && bullet.data.notes.length > 0);
  assert.ok(Array.isArray(bullet.data.variants) && bullet.data.variants.length > 0);

  const shortBullet = await req("POST", "/api/tools/bullet", { body: { bullet: "fix" } });
  assert.equal(shortBullet.status, 400);
});

test("AI settings: save/mask key, provider switch drops key, local test works", async () => {
  const initial = await req("GET", "/api/settings/ai");
  assert.equal(initial.status, 200);
  const s = initial.data.settings;
  assert.equal(s.provider, "local");
  assert.equal(s.hasKey, false);
  const ids = s.providers.map((p) => p.id);
  for (const id of ["local", "openrouter", "gemini", "groq", "ollama", "custom"]) assert.ok(ids.includes(id), `provider ${id} should be listed`);
  const openrouter = s.providers.find((p) => p.id === "openrouter");
  assert.equal(openrouter.keyRequired, true);
  assert.match(openrouter.defaultModel, /:free$/);
  assert.equal(s.providers.find((p) => p.id === "local").keyRequired, false);
  assert.equal(s.providers.find((p) => p.id === "local").ready, true);
  assert.equal(s.providers.find((p) => p.id === "ollama").ready, true);
  assert.equal(
    s.providers.find((p) => p.id === "gemini").ready,
    Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    "a keyless provider is only ready when a server env key exists"
  );

  const secret = "sk-or-v1-super-secret-test-key-123";
  const saved = await req("PUT", "/api/settings/ai", { body: { provider: "openrouter", model: "z-ai/glm-5.3:free", apiKey: secret } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.settings.provider, "openrouter");
  assert.equal(saved.data.settings.model, "z-ai/glm-5.3:free");
  assert.equal(saved.data.settings.hasKey, true);
  assert.equal(saved.data.settings.saved.hasKey, true);
  assert.ok(!saved.text.includes(secret), "API key must never be returned to the client");
  assert.ok(!JSON.stringify(saved.data).includes(secret));
  assert.equal(saved.data.settings.providers.find((p) => p.id === "openrouter").ready, true);

  // Updating without a key keeps the saved key
  const rename = await req("PUT", "/api/settings/ai", { body: { provider: "openrouter", model: "meta-llama/llama-3.3-70b-instruct:free" } });
  assert.equal(rename.data.settings.hasKey, true);
  assert.equal(rename.data.settings.model, "meta-llama/llama-3.3-70b-instruct:free");

  // Switching provider must not carry the OpenRouter key to Groq
  const switched = await req("PUT", "/api/settings/ai", { body: { provider: "groq", model: "llama-3.3-70b-versatile" } });
  assert.equal(switched.data.settings.provider, "groq");
  assert.equal(switched.data.settings.hasKey, false);
  assert.ok(!switched.text.includes(secret));
  // The OpenRouter key was dropped on provider switch, so OpenRouter is only ready
  // if a server-level key exists.
  assert.equal(switched.data.settings.providers.find((p) => p.id === "openrouter").ready, Boolean(process.env.OPENROUTER_API_KEY));
  assert.equal(switched.data.settings.providers.find((p) => p.id === "groq").ready, Boolean(process.env.GROQ_API_KEY));

  const unknown = await req("PUT", "/api/settings/ai", { body: { provider: "not-a-provider" } });
  assert.equal(unknown.status, 400);

  // Local provider test needs no network
  const testLocal = await req("POST", "/api/settings/ai/test", { body: { provider: "local" } });
  assert.equal(testLocal.status, 200);
  assert.equal(testLocal.data.ok, true);
  assert.equal(testLocal.data.provider, "local");

  // Back to local; the key is cleared when leaving its provider
  const back = await req("PUT", "/api/settings/ai", { body: { provider: "local", model: "", baseUrl: "" } });
  assert.equal(back.data.settings.provider, "local");
  assert.equal(back.data.settings.hasKey, false);

  // Clearing via magic value works for a saved provider
  await req("PUT", "/api/settings/ai", { body: { provider: "gemini", apiKey: "AIza-test-key" } });
  const withKey = await req("GET", "/api/settings/ai");
  assert.equal(withKey.data.settings.hasKey, true);
  assert.equal(withKey.data.settings.providers.find((p) => p.id === "gemini").ready, true);
  const cleared = await req("PUT", "/api/settings/ai", { body: { provider: "gemini", apiKey: "__clear__" } });
  assert.equal(cleared.data.settings.hasKey, false);
  assert.equal(cleared.data.settings.providers.find((p) => p.id === "gemini").ready, Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY));
  await req("PUT", "/api/settings/ai", { body: { provider: "local" } });
});

test("personal API tokens authenticate requests and can be revoked", async () => {
  const created = await req("POST", "/api/tokens", { body: { name: "Integration test token" } });
  assert.equal(created.status, 201);
  assert.match(created.data.token, /^oa_[0-9a-f]{48}$/);
  assert.equal(created.data.note.includes("only shown once"), true);
  state.token = created.data.token;
  state.tokenId = created.data.tokenRecord.id;
  assert.ok(!JSON.stringify(created.data.tokenRecord).includes(state.token.slice(3)));

  const list = await req("GET", "/api/tokens");
  assert.equal(list.status, 200);
  assert.ok(list.data.tokens.some((t) => t.id === state.tokenId && t.name === "Integration test token"));
  assert.ok(!list.text.includes(state.token), "raw token must not be listed");

  // Token works without a cookie
  const profile = await req("GET", "/api/profile", { cookie: "", token: state.token });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.profile.email, state.userEmail);

  const jobs = await req("GET", "/api/jobs?limit=2", { cookie: "", token: state.token });
  assert.equal(jobs.status, 200);
  assert.equal(jobs.data.jobs.length, 2);

  const badToken = await req("GET", "/api/profile", { cookie: "", token: "oa_deadbeef" });
  assert.equal(badToken.status, 401);

  const afterUse = await req("GET", "/api/tokens");
  assert.ok(afterUse.data.tokens.find((t) => t.id === state.tokenId).last_used_at, "last_used_at should be stamped");

  // Export includes the user's data
  const exp = await req("GET", "/api/export");
  assert.equal(exp.status, 200);
  assert.equal(exp.data.user.email, state.userEmail);
  assert.ok(exp.data.resumes.length >= 2);
  assert.ok(exp.data.applications.length >= 1);
  assert.match(exp.headers.get("content-disposition"), /attachment/);

  const revoke = await req("DELETE", `/api/tokens/${state.tokenId}`);
  assert.equal(revoke.status, 200);
  const afterRevoke = await req("GET", "/api/profile", { cookie: "", token: state.token });
  assert.equal(afterRevoke.status, 401);
});

test("demo account: one-click login yields a populated dashboard", async () => {
  const demo = await req("POST", "/api/auth/demo", { cookie: "", body: {} });
  assert.equal(demo.status, 200);
  assert.equal(demo.data.user.email, "demo@openapply.local");
  const cookie = `openapply_session=${grabCookie(demo.setCookie)}`;
  assert.ok(cookie.length > 20);

  const dash = await req("GET", "/api/dashboard", { cookie });
  assert.equal(dash.status, 200);
  assert.ok(dash.data.stats.resumes >= 1);
  assert.ok(dash.data.stats.totalJobs >= 1);
  assert.ok(dash.data.recommended.length >= 1);
  assert.ok(dash.data.recentApplications.length >= 1);
  assert.ok(dash.data.completeness >= 60);
});

test("logout invalidates the session", async () => {
  const logout = await req("POST", "/api/auth/logout", { body: {} });
  assert.equal(logout.status, 200);
  assert.equal(logout.data.ok, true);
  assert.match(logout.setCookie.join(";"), /Max-Age=0/);

  const me = await req("GET", "/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.data.user, null);
  const profile = await req("GET", "/api/profile");
  assert.equal(profile.status, 401);
});

test("local writing: canonical skill names and clean punctuation", async () => {
  const { extractKeywords } = await import("../server/resume.js");
  const { generateCoverLetterLocal } = await import("../server/cover.js");

  const keywords = extractKeywords("We need a DevOps engineer for AWS infrastructure, platform reliability and CI/CD pipelines.", 20);
  const terms = keywords.map((k) => k.term);
  assert.ok(terms.includes("DevOps"), `expected canonical DevOps, got: ${terms.join(", ")}`);
  assert.ok(!terms.includes("Devops"), "role-derived keyword must not override canonical skill casing");

  const out = generateCoverLetterLocal({
    resumeData: {
      contact: { fullName: "Sam Rivera", email: "sam@example.com" },
      skills: ["AWS", "DevOps", "Terraform"],
      summary: "DevOps engineer with 6 years of experience automating cloud infrastructure.",
      experience: [
        { id: "e1", title: "DevOps Engineer", company: "Acme Cloud", start: "2021", end: "", current: true, bullets: ["Cut deployment time by 42%."] },
      ],
    },
    job: {
      title: "Senior DevOps Engineer",
      company: "Cobalt Security",
      description: "Own AWS infrastructure, Terraform modules and CI/CD pipelines with Kubernetes and Docker.",
    },
    tone: "professional",
  });
  assert.match(out.body, /cut deployment time by 42%\./);
  assert.ok(!/\.\./.test(out.body.replace(/\.\.\./g, "")), `unexpected doubled period in: ${out.body}`);
  assert.match(out.body, /DevOps/);
  assert.doesNotMatch(out.body, /\bDevops\b/);
});
