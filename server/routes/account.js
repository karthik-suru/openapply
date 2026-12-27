import { Router } from "express";
import {
  clearSessionCookie, createApiToken, createSession, destroySession, hashPassword, parseCookies,
  publicUserObject, requireAuth, SESSION_COOKIE, verifyPassword,
} from "../auth.js";
import { createUserWithDefaults, DEMO_EMAIL, ensureDemoUser } from "../seed.js";
import { getSavedSettings, listModels, publicSettings, resolveConfig, testProvider } from "../ai.js";
import { HttpError, nowISO, optionalString, parseJSON, requireString, toInt, toNumber, toStringArray } from "../util.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const attempts = new Map();

function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || rec.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  rec.count += 1;
  if (rec.count > max) throw new HttpError(429, "Too many attempts. Please wait a few minutes and try again.");
}

export function parseProfile(row) {
  if (!row) {
    return {
      headline: "", phone: "", location: "", linkedin: "", website: "", years_experience: 0,
      target_roles: [], target_locations: [], remote_only: false, min_salary: 0, currency: "USD", skills: [], summary: "",
    };
  }
  return {
    headline: row.headline || "",
    phone: row.phone || "",
    location: row.location || "",
    linkedin: row.linkedin || "",
    website: row.website || "",
    years_experience: row.years_experience || 0,
    target_roles: parseJSON(row.target_roles, []),
    target_locations: parseJSON(row.target_locations, []),
    remote_only: Boolean(row.remote_only),
    min_salary: row.min_salary || 0,
    currency: row.currency || "USD",
    skills: parseJSON(row.skills, []),
    summary: row.summary || "",
  };
}

export function profileCompleteness(profile) {
  const checks = [
    Boolean(profile.headline),
    Boolean(profile.location),
    (profile.target_roles || []).length > 0,
    (profile.skills || []).length >= 3,
    Boolean(profile.summary),
    Boolean(profile.phone || profile.linkedin),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function accountRoutes(db) {
  const router = Router();

  router.post("/api/auth/signup", async (req, res) => {
    rateLimit(`signup:${req.ip}`, 20, 10 * 60 * 1000);
    const name = requireString(req.body?.name, "Name", { min: 1, max: 80 });
    const email = requireString(req.body?.email, "Email", { min: 3, max: 160 }).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!EMAIL_RE.test(email)) throw new HttpError(400, "Enter a valid email address");
    if (password.length < 8) throw new HttpError(400, "Password must be at least 8 characters");
    if (password.length > 200) throw new HttpError(400, "Password is too long");
    const roleHint = optionalString(req.body?.role, "Role", { max: 100 });
    const existing = await db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) throw new HttpError(409, "An account with this email already exists. Try signing in.");
    const user = await createUserWithDefaults(db, { name, email, password, roleHint });
    const { token } = await createSession(db, user.id);
    res.setHeader("Set-Cookie", sessionCookieHeader(token));
    res.status(201).json({ user: publicUserObject(user) });
  });

  router.post("/api/auth/login", async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    rateLimit(`login:${req.ip}:${email}`, 15, 10 * 60 * 1000);
    const row = await db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!row || !verifyPassword(password, row.password_hash)) throw new HttpError(401, "Incorrect email or password");
    const { token } = await createSession(db, row.id);
    res.setHeader("Set-Cookie", sessionCookieHeader(token));
    res.json({ user: publicUserObject(row) });
  });

  router.post("/api/auth/demo", async (req, res) => {
    rateLimit(`demo:${req.ip}`, 60, 10 * 60 * 1000);
    const { user, created } = await ensureDemoUser(db);
    const { token } = await createSession(db, user.id);
    res.setHeader("Set-Cookie", sessionCookieHeader(token));
    res.json({ user: publicUserObject(user), created, demoEmail: DEMO_EMAIL });
  });

  router.post("/api/auth/logout", async (req, res) => {
    const cookies = parseCookies(req);
    const authHeader = req.headers.authorization || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (cookies[SESSION_COOKIE]) await destroySession(db, cookies[SESSION_COOKIE]);
    if (bearer && req.authMethod === "session") await destroySession(db, bearer);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get("/api/auth/me", (req, res) => {
    res.json({ user: req.user || null });
  });

  router.get("/api/profile", requireAuth, async (req, res) => {
    const row = await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(req.user.id);
    res.json({ profile: { ...parseProfile(row), name: req.user.name, email: req.user.email } });
  });

  router.put("/api/profile", requireAuth, async (req, res) => {
    const b = req.body || {};
    const headline = optionalString(b.headline, "Headline", { max: 160 });
    const phone = optionalString(b.phone, "Phone", { max: 60 });
    const location = optionalString(b.location, "Location", { max: 120 });
    const linkedin = optionalString(b.linkedin, "LinkedIn", { max: 200 });
    const website = optionalString(b.website, "Website", { max: 200 });
    const years = Math.min(60, Math.max(0, toNumber(b.years_experience, 0)));
    const targetRoles = toStringArray(b.target_roles, { max: 12, eachMax: 80 });
    const targetLocations = toStringArray(b.target_locations, { max: 12, eachMax: 80 });
    const skills = toStringArray(b.skills, { max: 60, eachMax: 50 });
    const remoteOnly = b.remote_only ? 1 : 0;
    const minSalary = toInt(b.min_salary, 0, { min: 0, max: 10000000 });
    const currency = optionalString(b.currency, "Currency", { max: 8 }) || "USD";
    const summary = optionalString(b.summary, "Summary", { max: 1500 });
    await db.prepare(
      `INSERT INTO profiles (user_id, headline, phone, location, linkedin, website, years_experience, target_roles, target_locations, remote_only, min_salary, currency, skills, summary, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline, phone=excluded.phone, location=excluded.location,
         linkedin=excluded.linkedin, website=excluded.website, years_experience=excluded.years_experience,
         target_roles=excluded.target_roles, target_locations=excluded.target_locations, remote_only=excluded.remote_only,
         min_salary=excluded.min_salary, currency=excluded.currency, skills=excluded.skills, summary=excluded.summary, updated_at=excluded.updated_at`
    ).run(
      req.user.id, headline, phone, location, linkedin, website, years, JSON.stringify(targetRoles), JSON.stringify(targetLocations),
      remoteOnly, minSalary, currency, JSON.stringify(skills), summary, nowISO()
    );
    const row = await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(req.user.id);
    res.json({ profile: { ...parseProfile(row), name: req.user.name, email: req.user.email } });
  });

  // ---- AI settings (bring your own key) ----
  router.get("/api/settings/ai", requireAuth, async (req, res) => {
    res.json({ settings: await publicSettings(db, req.user.id) });
  });

  router.put("/api/settings/ai", requireAuth, async (req, res) => {
    const b = req.body || {};
    const provider = requireString(b.provider, "Provider", { min: 1, max: 30 }).toLowerCase();
    if (!(await publicSettings(db, req.user.id)).providers.some((p) => p.id === provider)) throw new HttpError(400, "Unknown AI provider");
    const saved = await getSavedSettings(db, req.user.id);
    const model = optionalString(b.model, "Model", { max: 160 });
    const baseUrl = optionalString(b.baseUrl, "Base URL", { max: 300 });
    let apiKey = saved.ai_api_key || "";
    if (provider !== saved.ai_provider) apiKey = ""; // never carry another provider's key across
    if (typeof b.apiKey === "string") {
      const k = b.apiKey.trim();
      if (k === "__clear__") apiKey = "";
      else if (k) apiKey = k.slice(0, 400);
    }
    await db.prepare(
      `INSERT INTO settings (user_id, ai_provider, ai_model, ai_api_key, ai_base_url, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET ai_provider=excluded.ai_provider, ai_model=excluded.ai_model,
         ai_api_key=excluded.ai_api_key, ai_base_url=excluded.ai_base_url, updated_at=excluded.updated_at`
    ).run(req.user.id, provider, model, apiKey, baseUrl, nowISO());
    res.json({ settings: await publicSettings(db, req.user.id) });
  });

  router.post("/api/settings/ai/test", requireAuth, async (req, res) => {
    const b = req.body || {};
    const override = {
      provider: optionalString(b.provider, "Provider", { max: 30 }).toLowerCase() || undefined,
      model: optionalString(b.model, "Model", { max: 160 }) || undefined,
      baseUrl: optionalString(b.baseUrl, "Base URL", { max: 300 }) || undefined,
      apiKey: typeof b.apiKey === "string" ? b.apiKey.trim() : "",
    };
    try {
      const result = await testProvider(db, req.user.id, override);
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message || "Connection failed" });
    }
  });

  router.get("/api/settings/ai/models", requireAuth, async (req, res) => {
    const override = {
      provider: typeof req.query.provider === "string" ? req.query.provider.toLowerCase() : undefined,
      baseUrl: typeof req.query.baseUrl === "string" ? req.query.baseUrl : undefined,
      model: typeof req.query.model === "string" ? req.query.model : undefined,
    };
    try {
      const models = await listModels(db, req.user.id, override);
      res.json({ models, provider: (await resolveConfig(db, req.user.id, override)).provider });
    } catch (err) {
      res.status(400).json({ error: err.message || "Could not list models" });
    }
  });

  // ---- Personal API tokens (for the MCP server) ----
  router.get("/api/tokens", requireAuth, async (req, res) => {
    const rows = await db.prepare("SELECT id, name, prefix, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY id DESC").all(req.user.id);
    res.json({ tokens: rows });
  });

  router.post("/api/tokens", requireAuth, async (req, res) => {
    const name = requireString(req.body?.name || "MCP token", "Token name", { min: 1, max: 60 });
    const raw = await createApiToken(db, req.user.id, name);
    const row = await db.prepare("SELECT id, name, prefix, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1").get(req.user.id);
    res.status(201).json({ token: raw, tokenRecord: row, note: "Copy this token now — it is only shown once." });
  });

  router.delete("/api/tokens/:id", requireAuth, async (req, res) => {
    const result = await db.prepare("DELETE FROM api_tokens WHERE id = ? AND user_id = ?").run(toInt(req.params.id, 0), req.user.id);
    if (!result.changes) throw new HttpError(404, "Token not found");
    res.json({ ok: true });
  });

  // ---- Data export ----
  router.get("/api/export", requireAuth, async (req, res) => {
    const uid = req.user.id;
    const data = {
      exportedAt: nowISO(),
      user: req.user,
      profile: parseProfile(await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(uid)),
      resumes: (await db.prepare("SELECT id, title, is_default, data, created_at, updated_at FROM resumes WHERE user_id = ?").all(uid)).map((r) => ({ ...r, data: parseJSON(r.data, {}) })),
      coverLetters: await db.prepare("SELECT id, job_id, title, tone, body, method, created_at, updated_at FROM cover_letters WHERE user_id = ?").all(uid),
      applications: await db.prepare("SELECT * FROM applications WHERE user_id = ?").all(uid),
      savedJobs: await db.prepare("SELECT job_id, created_at FROM saved_jobs WHERE user_id = ?").all(uid),
      interviewSessions: (await db.prepare("SELECT * FROM interview_sessions WHERE user_id = ?").all(uid)).map((s) => ({ ...s, questions: parseJSON(s.questions, []), answers: parseJSON(s.answers, {}) })),
    };
    res.setHeader("Content-Disposition", 'attachment; filename="openapply-export.json"');
    res.json(data);
  });

  return router;
}

function sessionCookieHeader(token) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${30 * 86400}`,
  ];
  if (process.env.NODE_ENV === "production" && process.env.COOKIE_INSECURE !== "1") parts.push("Secure");
  return parts.join("; ");
}
