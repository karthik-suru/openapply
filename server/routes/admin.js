// Admin routes for monitoring and management. Every /overview, /settings,
// /applications, /answers, /users and /usage endpoint is restricted to
// administrators by requireAdmin (database is_admin flag or ADMIN_EMAILS).
import { Router } from "express";
import { requireAdmin, requireAuth, isAdminEmail } from "../auth.js";
import { HttpError, toInt } from "../util.js";

const router = Router();

function getDb(req) {
  const db = req.app.get("db");
  if (!db) throw new HttpError(500, "Database unavailable");
  return db;
}

// GET /api/admin/overview - headline counts for the admin dashboard
router.get("/overview", requireAdmin, async (req, res, next) => {
  try {
    const db = getDb(req);
    const count = async (sql) => Number((await db.prepare(sql).get()).count);
    const [users, applications, submitted, jobs, applyRuns, submittedRuns] = await Promise.all([
      count("SELECT COUNT(*) AS count FROM users"),
      count("SELECT COUNT(*) AS count FROM applications"),
      count("SELECT COUNT(*) AS count FROM applications WHERE status = 'submitted'"),
      count("SELECT COUNT(*) AS count FROM jobs"),
      count("SELECT COUNT(*) AS count FROM apply_runs"),
      count("SELECT COUNT(*) AS count FROM apply_runs WHERE status = 'submitted'"),
    ]);
    res.json({ users, applications, submitted, jobs, applyRuns, submittedRuns });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/settings - apply settings across all users
router.get("/settings", requireAdmin, async (req, res, next) => {
  try {
    const db = getDb(req);
    const settings = await db
      .prepare(
        `SELECT s.user_id, s.mode, s.daily_cap, s.min_score, s.include_cover_letter, s.updated_at,
                u.email AS user_email, u.name AS user_name
         FROM apply_settings s
         LEFT JOIN users u ON u.id = s.user_id
         ORDER BY s.updated_at DESC`
      )
      .all();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/applications - list applications with optional status/user filters
router.get("/applications", requireAdmin, async (req, res, next) => {
  try {
    const db = getDb(req);
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const userId = toInt(req.query.userId, 0, { min: 0 });
    const limit = toInt(req.query.limit, 50, { min: 1, max: 200 });
    const offset = toInt(req.query.offset, 0, { min: 0 });

    const conditions = [];
    const params = [];
    if (status) {
      conditions.push("a.status = ?");
      params.push(status);
    }
    if (userId) {
      conditions.push("a.user_id = ?");
      params.push(userId);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";

    const applications = await db
      .prepare(
        `SELECT a.id, a.user_id, u.email AS user_email, u.name AS user_name, a.job_id,
                j.title, j.company, j.source, j.apply_url, a.status, a.created_at, a.submitted_at
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         LEFT JOIN users u ON u.id = a.user_id
         ${where}
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    const total = Number((await db.prepare(`SELECT COUNT(*) AS count FROM applications a${where}`).get(...params)).count);

    res.json({ applications, total });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/answers - answer bank entries across all users
router.get("/answers", requireAdmin, async (req, res, next) => {
  try {
    const db = getDb(req);
    const limit = toInt(req.query.limit, 100, { min: 1, max: 500 });
    const answers = await db
      .prepare(
        `SELECT ab.id, ab.user_id, u.email AS user_email, ab.question, ab.answer, ab.category,
                ab.created_at, ab.updated_at
         FROM answer_bank ab
         LEFT JOIN users u ON u.id = ab.user_id
         ORDER BY ab.created_at DESC, ab.id DESC
         LIMIT ?`
      )
      .all(limit);
    res.json({ answers });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/users - user summaries
router.get("/users", requireAdmin, async (req, res, next) => {
  try {
    const db = getDb(req);
    const limit = toInt(req.query.limit, 100, { min: 1, max: 500 });
    const users = (await db
      .prepare("SELECT id, email, name, is_admin, created_at FROM users ORDER BY created_at DESC, id DESC LIMIT ?")
      .all(limit)).map((row) => ({ ...row, is_admin: Boolean(row.is_admin) || isAdminEmail(row.email) }));
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/usage - apply-run usage for today (day) or the last 7 days (week)
router.get("/usage", requireAdmin, async (req, res, next) => {
  try {
    const db = getDb(req);
    const period = req.query.period === "week" ? "week" : "day";
    const now = new Date();
    const since = new Date(
      period === "week" ? now.getTime() - 7 * 24 * 60 * 60 * 1000 : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    ).toISOString();

    // substr() on the ISO timestamp works identically on SQLite and Postgres.
    const dailyUsage = await db
      .prepare(
        `SELECT r.user_id, MAX(u.email) AS user_email, substr(r.started_at, 1, 10) AS date,
                COUNT(*) AS runs,
                SUM(CASE WHEN r.status = 'submitted' THEN 1 ELSE 0 END) AS submitted
         FROM apply_runs r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.started_at >= ?
         GROUP BY r.user_id, substr(r.started_at, 1, 10)
         ORDER BY date DESC`
      )
      .all(since);

    res.json({ period, dailyUsage });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/receipts/:id - receipt metadata for one apply run (owner only)
router.get("/receipts/:id", requireAuth, async (req, res, next) => {
  try {
    const db = getDb(req);
    const run = await db.prepare("SELECT * FROM apply_runs WHERE id = ?").get(toInt(req.params.id, 0));
    if (!run) throw new HttpError(404, "Run not found");
    if (req.user.id !== run.user_id) throw new HttpError(403, "Not authorized to view this receipt");
    res.json({ run, receiptAvailable: Boolean(run.receipt_file) });
  } catch (err) {
    next(err);
  }
});

export { router as adminRoutes };
