import { Router } from "express";
import { requireAuth } from "../auth.js";
import { getJobById, getProfileForMatching, getSourcesStatus, getSuggestions, listJobs, refreshJobs } from "../jobs.js";
import { HttpError, nowISO, toInt } from "../util.js";

export function jobRoutes(db) {
  const router = Router();

  router.get("/api/jobs/status", requireAuth, async (req, res) => {
    res.json({ status: await getSourcesStatus(db) });
  });

  router.post("/api/jobs/refresh", requireAuth, async (req, res) => {
    const status = await refreshJobs(db, { force: true });
    res.json({ status });
  });

  router.get("/api/jobs", requireAuth, async (req, res) => {
    try {
      await refreshJobs(db);
    } catch (err) {
      console.warn("[jobs] refresh failed:", err.message);
    }
    const profile = await getProfileForMatching(db, req.user.id);
    const result = await listJobs(
      db,
      {
        q: req.query.q,
        source: req.query.source,
        remote: req.query.remote,
        minSalary: req.query.minSalary,
        sort: req.query.sort,
        limit: req.query.limit,
        offset: req.query.offset,
        saved: req.query.saved === "1",
        userId: req.user.id,
      },
      profile
    );
    res.json({ ...result, status: await getSourcesStatus(db) });
  });

  router.get("/api/jobs/:id", requireAuth, async (req, res) => {
    const id = toInt(req.params.id, 0);
    const profile = await getProfileForMatching(db, req.user.id);
    const job = await getJobById(db, id, profile, req.user.id);
    if (!job) throw new HttpError(404, "Job not found");
    res.json({ job, suggestions: getSuggestions(db, job, 5), status: await getSourcesStatus(db) });
  });

  router.post("/api/jobs/:id/save", requireAuth, async (req, res) => {
    const id = toInt(req.params.id, 0);
    const job = await db.prepare("SELECT id FROM jobs WHERE id = ?").get(id);
    if (!job) throw new HttpError(404, "Job not found");
    const existing = await db.prepare("SELECT 1 FROM saved_jobs WHERE user_id = ? AND job_id = ?").get(req.user.id, id);
    if (existing) {
      await db.prepare("DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?").run(req.user.id, id);
      return res.json({ saved: false });
    }
    await db.prepare("INSERT INTO saved_jobs (user_id, job_id, created_at) VALUES (?, ?, ?)").run(req.user.id, id, nowISO());
    res.json({ saved: true });
  });

  return router;
}
