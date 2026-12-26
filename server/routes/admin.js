// Admin routes for monitoring and management
import { Router } from "express";
import { requireAuth, requireAdmin } from "../auth.js";
import { openDb } from "../db.js";
import { HttpError } from "../util.js";

const router = Router();

// GET /api/admin/overview - return overview stats
router.get("/overview", requireAdmin, async (req, res) => {
  try {
    const db = openDb();
    const users = db.prepare("SELECT COUNT(*) as count FROM users").get().count;
    const applications = db.prepare("SELECT COUNT(*) as count FROM applications").get().count;
    const submitted = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status = 'submitted'").get().count;
    res.json({ users, applications, submitted });
  } catch (err) {
    console.error("[admin overview] error:", err);
    res.status(500).json({ error: "Failed to fetch overview" });
  }
});

// GET /api/admin/settings - return all apply settings
router.get("/settings", requireAdmin, async (req, res) => {
  try {
    const db = openDb();
    const settings = db.prepare("SELECT * FROM apply_settings").all();
    res.json({ settings });
  } catch (err) {
    console.error("[admin settings] error:", err);
    res.status(500).json({ error: "Failed to fetch settings" });
  }
});

// GET /api/admin/applications - list all applications with filters
router.get("/applications", requireAdmin, async (req, res) => {
  try {
    const db = openDb();
    const { status, userId, limit = 50, offset = 0 } = req.query;
    let query = "SELECT a.id, a.user_id, a.job_id, a.status, a.applied_at, j.title, j.company, j.source, j.apply_url FROM applications a JOIN jobs j ON j.id = a.job_id";
    const params = [];
    const conditions = []

    if (status) {
      conditions.push("a.status = ?");
      params.push(status);
    }
    if (userId) {
      conditions.push("a.user_id = ?");
      params.push(userId);
    }

    if (conditions.length > 0) {
      query += " WHERE " + conditions.join(" AND ");
    }

    query += " ORDER BY a.applied_at DESC LIMIT ? OFFSET ?";
    params.push(Number(limit), Number(offset));

    const applications = db.prepare(query).all(...params);
    const total = db
      .prepare(
        `SELECT COUNT(*) as count FROM applications a JOIN jobs j ON j.id = a.job_id ${
          conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : ""
        }`
      )
      .get(...params.map((p, i) => (i < conditions.length ? p : null))).count;

    res.json({ applications, total });
  } catch (err) {
    console.error("[admin applications] error:", err);
    res.status(500).json({ error: "Failed to fetch applications" });
  }
});

// GET /api/admin/answers - list all answer bank entries
router.get("/answers", requireAdmin, async (req, res) => {
  try {
    const db = openDb();
    const { limit = 100 } = req.query;
    const answers = db
      .prepare(`SELECT * FROM answer_bank ORDER BY created_at DESC LIMIT ?`)
      .all(Number(limit));
    res.json({ answers });
  } catch (err) {
    console.error("[admin answers] error:", err);
    res.status(500).json({ error: "Failed to fetch answers" });
  }
});

// GET /api/admin/users - list user summaries
router.get("/users", requireAdmin, async (req, res) => {
  try {
    const db = openDb();
    const users = db.prepare("SELECT id, email, name, created_at, last_login_at FROM users ORDER BY created_at DESC LIMIT 100").all();
    res.json({ users });
  } catch (err) {
    console.error("[admin users] error:", err);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});

// GET /api/admin/usage - daily/weekly usage stats
router.get("/usage", requireAdmin, async (req, res) => {
  try {
    const db = openDb();
    const { period = "day" } = req.query;
    const now = new Date();
    const since =
      period === "week"
        ? new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
        : new Date(new Date().setHours(0, 0, 0, 0));

    const dailyUsage = db.prepare(`
      SELECT user_id, DATE(created_at) as date, COUNT(*) as runs,
             SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) as submitted
      FROM apply_runs WHERE created_at >= ?
      GROUP BY user_id, DATE(created_at)
      ORDER BY date DESC
    `).all(since);

    res.json({ period, dailyUsage });
  } catch (err) {
    console.error("[admin usage] error:", err);
    res.status(500).json({ error: "Failed to fetch usage stats" });
  }
});

// GET /api/admin/receipts/:id - serve receipt screenshot
router.get("/receipts/:id", requireAuth, async (req, res) => {
  try {
    const db = openDb();
    const run = db.prepare("SELECT * FROM apply_runs WHERE id = ?").get(req.params.id);
    if (!run) throw new HttpError(404, "Run not found");

    if (req.user.id !== run.user_id) {
      throw new HttpError(403, "Not authorized to view this receipt");
    }

    res.json({ run, receiptAvailable: true });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
    } else {
      console.error("[admin receipt] error:", err);
      res.status(500).json({ error: "Failed to fetch receipt" });
    }
  }
});

export { router as adminRoutes };
