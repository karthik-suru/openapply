import { Router } from "express";
import { requireAuth } from "../auth.js";
import { resolveConfig } from "../ai.js";
import { getProfileForMatching, getSourcesStatus, listJobs, refreshJobs } from "../jobs.js";
import { autoPrepare, createKit, getApplicationDetail } from "../kit.js";
import { parseProfile, profileCompleteness } from "./account.js";
import { HttpError, nowISO, optionalString, toInt } from "../util.js";

const STATUSES = ["ready", "submitted", "interview", "offer", "rejected", "withdrawn"];

function emptyCounts() {
  return Object.fromEntries(STATUSES.map((s) => [s, 0]));
}

function listForUser(db, userId) {
  return db
    .prepare(
      `SELECT a.id, a.job_id, a.resume_id, a.cover_letter_id, a.status, a.note, a.created_at, a.updated_at, a.submitted_at,
              j.title AS job_title, j.company AS job_company, j.company_logo AS job_logo, j.location AS job_location,
              j.remote AS job_remote, j.url AS job_url, j.apply_url AS job_apply_url, j.source AS job_source,
              j.salary_min, j.salary_max, j.currency, r.title AS resume_title, c.title AS cover_title
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       LEFT JOIN resumes r ON r.id = a.resume_id
       LEFT JOIN cover_letters c ON c.id = a.cover_letter_id
       WHERE a.user_id = ? ORDER BY a.updated_at DESC`
    )
    .all(userId)
    .map((r) => ({
      id: r.id,
      jobId: r.job_id,
      resumeId: r.resume_id,
      coverLetterId: r.cover_letter_id,
      status: r.status,
      note: r.note || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      submittedAt: r.submitted_at,
      job: {
        id: r.job_id, title: r.job_title, company: r.job_company, companyLogo: r.job_logo || "",
        location: r.job_location || "", remote: Boolean(r.job_remote), url: r.job_url || "",
        applyUrl: r.job_apply_url || r.job_url || "", source: r.job_source,
        salaryMin: r.salary_min ?? null, salaryMax: r.salary_max ?? null, currency: r.currency || "USD",
      },
      resume: r.resume_id ? { id: r.resume_id, title: r.resume_title || "Resume" } : null,
      coverLetter: r.cover_letter_id ? { id: r.cover_letter_id, title: r.cover_title || "Cover letter" } : null,
    }));
}

export function applicationRoutes(db) {
  const router = Router();
  router.use("/api/applications", requireAuth);
  router.use("/api/dashboard", requireAuth);

  router.get("/api/applications", (req, res) => {
    const statusFilter = typeof req.query.status === "string" && STATUSES.includes(req.query.status) ? req.query.status : "";
    const all = listForUser(db, req.user.id);
    const counts = emptyCounts();
    for (const a of all) counts[a.status] = (counts[a.status] || 0) + 1;
    res.json({ applications: statusFilter ? all.filter((a) => a.status === statusFilter) : all, counts, statuses: STATUSES });
  });

  router.post("/api/applications/kit", (req, res) => {
    const jobId = toInt(req.body?.jobId, 0);
    if (!jobId) throw new HttpError(400, "jobId is required");
    const result = createKit(db, req.user.id, jobId);
    res.status(result.existing ? 200 : 201).json(result);
  });

  router.post("/api/applications/auto-prepare", (req, res) => {
    const limit = toInt(req.body?.limit, 5, { min: 1, max: 10 });
    const minScore = toInt(req.body?.minScore, 60, { min: 0, max: 100 });
    const result = autoPrepare(db, req.user.id, { limit, minScore });
    res.json(result);
  });

  router.post("/api/applications", (req, res) => {
    const jobId = toInt(req.body?.jobId, 0);
    const job = db.prepare("SELECT id FROM jobs WHERE id = ?").get(jobId);
    if (!job) throw new HttpError(404, "Job not found");
    const status = STATUSES.includes(req.body?.status) ? req.body.status : "ready";
    const existing = db.prepare("SELECT id FROM applications WHERE user_id = ? AND job_id = ?").get(req.user.id, jobId);
    if (existing) throw new HttpError(409, "You are already tracking this job");
    const now = nowISO();
    const ins = db
      .prepare("INSERT INTO applications (user_id, job_id, resume_id, cover_letter_id, status, note, created_at, updated_at, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(req.user.id, jobId, toInt(req.body?.resumeId, 0) || null, toInt(req.body?.coverLetterId, 0) || null, status, optionalString(req.body?.note, "Note", { max: 2000 }), now, now, status === "submitted" || status === "interview" || status === "offer" ? now : null);
    res.status(201).json({ application: getApplicationDetail(db, req.user.id, Number(ins.lastInsertRowid)) });
  });

  router.get("/api/applications/:id", (req, res) => {
    const detail = getApplicationDetail(db, req.user.id, toInt(req.params.id, 0));
    if (!detail) throw new HttpError(404, "Application not found");
    res.json({ application: detail });
  });

  router.patch("/api/applications/:id", (req, res) => {
    const id = toInt(req.params.id, 0);
    const row = db.prepare("SELECT * FROM applications WHERE id = ? AND user_id = ?").get(id, req.user.id);
    if (!row) throw new HttpError(404, "Application not found");
    let status = row.status;
    if (req.body?.status !== undefined) {
      if (!STATUSES.includes(req.body.status)) throw new HttpError(400, "Invalid application status");
      status = req.body.status;
    }
    const note = req.body?.note !== undefined ? optionalString(req.body.note, "Note", { max: 2000 }) : row.note;
    const now = nowISO();
    const submittedAt = status === "submitted" || status === "interview" || status === "offer" ? row.submitted_at || now : row.submitted_at;
    db.prepare("UPDATE applications SET status = ?, note = ?, submitted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(status, note, submittedAt, now, id, req.user.id);
    res.json({ application: getApplicationDetail(db, req.user.id, id) });
  });

  router.delete("/api/applications/:id", (req, res) => {
    const result = db.prepare("DELETE FROM applications WHERE id = ? AND user_id = ?").run(toInt(req.params.id, 0), req.user.id);
    if (!result.changes) throw new HttpError(404, "Application not found");
    res.json({ ok: true });
  });

  // Dashboard summary: everything the home screen needs in one request.
  router.get("/api/dashboard", async (req, res) => {
    const uid = req.user.id;
    const statusBefore = getSourcesStatus(db);
    if (!statusBefore.lastRefresh) {
      const p = refreshJobs(db).catch(() => null);
      await Promise.race([p, new Promise((r) => setTimeout(r, 3500))]);
    } else {
      refreshJobs(db).catch(() => null); // refresh in the background when stale
    }
    const profileRow = db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(uid);
    const profile = { ...parseProfile(profileRow), name: req.user.name, email: req.user.email };
    const matching = getProfileForMatching(db, uid);
    const jobsResult = listJobs(db, { sort: "match", limit: 6, offset: 0, userId: uid }, matching);
    const apps = listForUser(db, uid);
    const counts = emptyCounts();
    for (const a of apps) counts[a.status] = (counts[a.status] || 0) + 1;
    const saved = db.prepare("SELECT COUNT(*) AS c FROM saved_jobs WHERE user_id = ?").get(uid).c;
    const resumeCount = db.prepare("SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?").get(uid).c;
    const coverCount = db.prepare("SELECT COUNT(*) AS c FROM cover_letters WHERE user_id = ?").get(uid).c;
    const sessionCount = db.prepare("SELECT COUNT(*) AS c FROM interview_sessions WHERE user_id = ?").get(uid).c;
    const cfg = resolveConfig(db, uid);
    const aiConfigured = cfg.provider !== "local" && (!cfg.keyRequired || Boolean(cfg.apiKey));
    res.json({
      profile,
      completeness: profileCompleteness(profile),
      stats: {
        recommended: jobsResult.jobs.filter((j) => j.match.score >= 60).length,
        totalJobs: db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE source != 'sample' OR (SELECT COUNT(*) FROM jobs WHERE source != 'sample') = 0").get().c,
        saved,
        resumes: resumeCount,
        coverLetters: coverCount,
        interviewSessions: sessionCount,
        activeApplications: counts.ready + counts.submitted + counts.interview + counts.offer,
        submitted: counts.submitted + counts.interview + counts.offer,
        interviews: counts.interview + counts.offer,
        offers: counts.offer,
      },
      counts,
      ai: { configured: aiConfigured, provider: cfg.provider, model: cfg.model, label: cfg.label },
      recommended: jobsResult.jobs.filter((j) => !j.application).slice(0, 4),
      recentApplications: apps.slice(0, 5),
      sources: getSourcesStatus(db),
    });
  });

  return router;
}
