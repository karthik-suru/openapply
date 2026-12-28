// HTTP API for autonomous apply: settings, answer bank, runs and autopilot.
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import { requireAuth } from "../auth.js";
import { computeMatch, getProfileForMatching } from "../jobs.js";
import { detectAts, ATS_INFO } from "../apply-lib.js";
import { runApplication, isApplyRunning, receiptDir } from "../apply.js";
import {
  getApplySettings, saveApplySettings, listBank, addBankEntry, updateBankEntry, deleteBankEntry,
  listRuns, getRun, applyUsage,
} from "../apply-store.js";
import { findBrowser } from "../browser.js";
import { HttpError, toInt } from "../util.js";

function parseTags(text) {
  try {
    const t = JSON.parse(text || "[]");
    return Array.isArray(t) ? t : [];
  } catch {
    return [];
  }
}

export function applyRoutes(db) {
  const router = Router();
  router.use("/api/apply", requireAuth);

  const settingsPayload = async (userId) => {
    const settings = await getApplySettings(db, userId);
    const exe = findBrowser();
    return {
      settings,
      usage: await applyUsage(db, userId, settings),
      running: isApplyRunning(userId),
      supported: ATS_INFO,
      browser: { available: Boolean(exe), name: exe ? path.basename(exe) : "" },
    };
  };

  router.get("/api/apply/settings", async (req, res) => {
    res.json(await settingsPayload(req.user.id));
  });

  router.put("/api/apply/settings", async (req, res) => {
    await saveApplySettings(db, req.user.id, req.body || {});
    res.json(await settingsPayload(req.user.id));
  });

  // ---------- Answer bank ----------
  router.get("/api/apply/answers", async (req, res) => {
    res.json({ answers: await listBank(db, req.user.id) });
  });

  router.post("/api/apply/answers", async (req, res) => {
    const entry = await addBankEntry(db, req.user.id, req.body || {});
    res.status(entry.updated ? 200 : 201).json({ answer: entry });
  });

  router.patch("/api/apply/answers/:id", async (req, res) => {
    const entry = await updateBankEntry(db, req.user.id, toInt(req.params.id, 0), req.body || {});
    res.json({ answer: entry });
  });

  router.delete("/api/apply/answers/:id", async (req, res) => {
    res.json(await deleteBankEntry(db, req.user.id, toInt(req.params.id, 0)));
  });

  // ---------- Runs ----------
  router.get("/api/apply/runs", async (req, res) => {
    const applicationId = toInt(req.query.applicationId, 0);
    const limit = toInt(req.query.limit, 20, { min: 1, max: 50 });
    res.json({ runs: await listRuns(db, req.user.id, { applicationId: applicationId || undefined, limit }), running: isApplyRunning(req.user.id) });
  });

  router.get("/api/apply/runs/:id/receipt", async (req, res) => {
    const run = await getRun(db, req.user.id, toInt(req.params.id, 0));
    if (!run) throw new HttpError(404, "Run not found");
    const row = await db.prepare("SELECT receipt_file FROM apply_runs WHERE id = ? AND user_id = ?").get(run.id, req.user.id);
    const file = path.basename(String(row?.receipt_file || ""));
    if (!file) throw new HttpError(404, "No screenshot for this run");
    const full = path.join(receiptDir(), file);
    if (!fs.existsSync(full)) throw new HttpError(404, "Screenshot file is no longer available");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.type("png").send(fs.readFileSync(full));
  });

  // Fill (review) or fill + submit (auto mode / explicit submit) one application.
  router.post("/api/apply/applications/:id", async (req, res) => {
    const appId = toInt(req.params.id, 0);
    const settings = await getApplySettings(db, req.user.id);
    const body = req.body || {};
    let submit = false;
    if (body.submit === false) submit = false;
    else if (body.submit === true) submit = true; // explicit human click on "Submit now"
    else submit = settings.mode === "auto";
    const run = await runApplication(db, req.user.id, appId, { submit, auto: settings.mode === "auto" && body.submit !== true });
    res.status(run.status === "failed" || run.status === "unsupported" ? 200 : 201).json({ run, settings: await settingsPayload(req.user.id) });
  });

  // Agentic auto-apply: find eligible roles and submit them one by one
  // with interactive assist for CAPTCHAs and unanswered questions.
  router.post("/api/agent/start", async (req, res) => {
    try {
      const agent = await import("./agent.js").then((m) => m.startAgent(db, req.user.id, req.body));
      res.json({ agent: agentSnapshot(agent) });
    } catch (err) {
      const message = err instanceof HttpError ? err.message : "Something went wrong. Please try again.";
      res.status(err instanceof HttpError ? err.status : 500).json({ error: message });
    }
  });

  router.get("/api/agent/status", async (req, res) => {
    const agent = agents.get(req.user.id);
    if (!agent) return res.json({ agent: null });
    res.json({ agent: agentSnapshot(agent) });
  });

  router.post("/api/agent/stop", async (req, res) => {
    try {
      stopAgent(req.user.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof HttpError ? err.message : "Something went wrong." });
    }
  });

  // ---------- Autopilot: submit applications for the best-matching prepared applications.
  router.post("/api/apply/autopilot", async (req, res) => {
    const uid = req.user.id;
    const settings = await getApplySettings(db, uid);
    if (settings.mode !== "auto") {
      throw new HttpError(400, "Autopilot only runs in Auto-submit mode. Switch the mode in Auto-Apply settings first — review mode never submits without you.");
    }
    if (isApplyRunning(uid)) throw new HttpError(409, "An apply run is already in progress. Wait for it to finish.");
    const limit = toInt(req.body?.limit, 3, { min: 1, max: 5 });
    const profile = await getProfileForMatching(db, uid);
    const rows = await db
      .prepare(
        `SELECT a.id, j.title, j.company, j.tags, j.location, j.remote, j.description, j.apply_url, j.url
         FROM applications a JOIN jobs j ON j.id = a.job_id
         WHERE a.user_id = ? AND a.status = 'ready'`
      )
      .all(uid);
    const eligible = rows
      .map((r) => {
        const applyUrl = r.apply_url || r.url || "";
        const ats = detectAts(applyUrl, { allowLocal: process.env.OPENAPPLY_ALLOW_LOCAL === "1" });
        const job = { title: r.title, company: r.company, tags: parseTags(r.tags), location: r.location, remote: Boolean(r.remote), description: r.description || "" };
        return { applicationId: r.id, title: r.title, company: r.company, applyUrl, ats, score: computeMatch(job, profile).score };
      })
      .filter((c) => c.ats && c.ats.supported && c.ats.submit && c.score >= settings.minScore)
      .sort((a, b) => b.score - a.score);

    const results = [];
    for (const c of eligible) {
      if (results.filter((r) => r.status === "submitted" || r.status === "unverified" || r.status === "needs_input").length >= limit) break;
      if ((await applyUsage(db, uid, settings)).remaining <= 0) {
        results.push({ applicationId: c.applicationId, title: c.title, company: c.company, status: "skipped", reason: "Daily auto-submit cap reached" });
        break;
      }
      try {
        const run = await runApplication(db, uid, c.applicationId, { submit: true, auto: true });
        results.push({
          applicationId: c.applicationId, title: c.title, company: c.company, score: c.score,
          status: run.status, runId: run.id, error: run.error, confirmation: run.confirmation,
        });
      } catch (err) {
        results.push({ applicationId: c.applicationId, title: c.title, company: c.company, score: c.score, status: "failed", error: String(err?.message || err) });
      }
    }
    res.json({ results, eligible: eligible.length, usage: await applyUsage(db, uid, settings), runs: await listRuns(db, uid, { limit: 20 }) });
  });

  return router;
}
