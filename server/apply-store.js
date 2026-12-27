// Persistence helpers for autonomous apply: settings, answer bank, run log.
import { HttpError, nowISO, optionalString, requireString, toInt } from "./util.js";
import { getMeta } from "./db.js";

export const APPLY_MODES = ["review", "auto"];
export const RUN_STATUSES = ["running", "filled", "submitted", "unverified", "needs_input", "unsupported", "failed"];
export const DEFAULT_APPLY_SETTINGS = { mode: "review", dailyCap: 10, minScore: 70, includeCoverLetter: true };

export async function getApplySettings(db, userId) {
  const row = await db.prepare("SELECT * FROM apply_settings WHERE user_id = ?").get(userId);
  if (!row) return { ...DEFAULT_APPLY_SETTINGS };
  return {
    mode: APPLY_MODES.includes(row.mode) ? row.mode : "review",
    dailyCap: Math.min(50, Math.max(1, Number(row.daily_cap) || 10)),
    minScore: Math.min(100, Math.max(0, Number(row.min_score ?? 70))),
    includeCoverLetter: Boolean(row.include_cover_letter),
  };
}

export async function saveApplySettings(db, userId, input = {}) {
  const cur = await getApplySettings(db, userId);
  const next = { ...cur };
  if (input.mode !== undefined) {
    if (!APPLY_MODES.includes(input.mode)) throw new HttpError(400, "Mode must be 'review' or 'auto'");
    next.mode = input.mode;
  }
  if (input.dailyCap !== undefined) next.dailyCap = toInt(input.dailyCap, cur.dailyCap, { min: 1, max: 50 });
  if (input.minScore !== undefined) next.minScore = toInt(input.minScore, cur.minScore, { min: 0, max: 100 });
  if (input.includeCoverLetter !== undefined) next.includeCoverLetter = Boolean(input.includeCoverLetter);
  await db.prepare(
    `INSERT INTO apply_settings (user_id, mode, daily_cap, min_score, include_cover_letter, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET mode = excluded.mode, daily_cap = excluded.daily_cap,
       min_score = excluded.min_score, include_cover_letter = excluded.include_cover_letter, updated_at = excluded.updated_at`
  ).run(userId, next.mode, next.dailyCap, next.minScore, next.includeCoverLetter ? 1 : 0, nowISO());
  return next;
}

export async function listBank(db, userId) {
  const rows = await db
    .prepare("SELECT id, question, answer, category, created_at, updated_at FROM answer_bank WHERE user_id = ? ORDER BY id DESC")
    .all(userId);
  return rows.map((r) => ({
    id: r.id, question: r.question, answer: r.answer, category: r.category,
    createdAt: r.created_at, updatedAt: r.updated_at,
  }));
}

export async function addBankEntry(db, userId, input = {}) {
  const question = requireString(input.question, "Question", { min: 2, max: 500 });
  const answer = requireString(String(input.answer ?? ""), "Answer", { min: 1, max: 4000 });
  const category = optionalString(input.category, "Category", { max: 40 }) || "custom";
  const now = nowISO();
  // Upsert by normalised question so the same question isn't stored twice.
  const norm = (s) => String(s || "").trim().toLowerCase();
  const entries = await db.prepare("SELECT id, question FROM answer_bank WHERE user_id = ?").all(userId);
  const existing = entries.find((r) => norm(r.question) === norm(question));
  if (existing) {
    await db.prepare("UPDATE answer_bank SET answer = ?, category = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(answer, category, now, existing.id, userId);
    return { ...(await listBank(db, userId)).find((e) => e.id === existing.id), updated: true };
  }
  const ins = await db
    .prepare("INSERT INTO answer_bank (user_id, question, answer, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(userId, question, answer, category, now, now);
  const entry = (await listBank(db, userId)).find((e) => e.id === Number(ins.lastInsertRowid));
  return { ...entry, updated: false };
}

export async function updateBankEntry(db, userId, id, input = {}) {
  const row = await db.prepare("SELECT * FROM answer_bank WHERE id = ? AND user_id = ?").get(id, userId);
  if (!row) throw new HttpError(404, "Answer not found");
  const question = input.question !== undefined ? requireString(input.question, "Question", { min: 2, max: 500 }) : row.question;
  const answer = input.answer !== undefined ? requireString(String(input.answer ?? ""), "Answer", { min: 1, max: 4000 }) : row.answer;
  const category = input.category !== undefined ? optionalString(input.category, "Category", { max: 40 }) || "custom" : row.category;
  await db.prepare("UPDATE answer_bank SET question = ?, answer = ?, category = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(question, answer, category, nowISO(), id, userId);
  return (await listBank(db, userId)).find((e) => e.id === id);
}

export async function deleteBankEntry(db, userId, id) {
  const res = await db.prepare("DELETE FROM answer_bank WHERE id = ? AND user_id = ?").run(id, userId);
  if (!res.changes) throw new HttpError(404, "Answer not found");
  return { ok: true };
}

export function parseRun(row) {
  if (!row) return null;
  const parse = (text, fallback) => {
    try {
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  };
  return {
    id: row.id,
    applicationId: row.application_id,
    jobId: row.job_id,
    mode: row.mode,
    status: row.status,
    site: row.site,
    applyUrl: row.apply_url,
    log: parse(row.log, []),
    fields: parse(row.fields, []),
    unresolved: parse(row.unresolved, []),
    confirmation: row.confirmation,
    hasReceipt: Boolean(row.receipt_file),
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export async function listRuns(db, userId, { applicationId, limit = 20 } = {}) {
  const rows = applicationId
    ? await db.prepare("SELECT * FROM apply_runs WHERE user_id = ? AND application_id = ? ORDER BY id DESC LIMIT ?").all(userId, applicationId, limit)
    : await db.prepare("SELECT * FROM apply_runs WHERE user_id = ? ORDER BY id DESC LIMIT ?").all(userId, limit);
  return rows.map(parseRun);
}

export async function getRun(db, userId, runId) {
  return parseRun(await db.prepare("SELECT * FROM apply_runs WHERE id = ? AND user_id = ?").get(runId, userId));
}

export function dayStartISO(d = new Date()) {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  return start.toISOString();
}

export async function submissionsToday(db, userId, now = new Date()) {
  const row = await db
    .prepare("SELECT COUNT(*) AS c FROM apply_runs WHERE user_id = ? AND status = 'submitted' AND finished_at >= ?")
    .get(userId, dayStartISO(now));
  return Number(row.c);
}

export async function applyUsage(db, userId, settings, now = new Date()) {
  const used = await submissionsToday(db, userId, now);
  return { submittedToday: used, dailyCap: settings.dailyCap, remaining: Math.max(0, settings.dailyCap - used) };
}

export function getReceiptDir() {
  return process.env.OPENAPPLY_RECEIPT_DIR || "";
}

export { getMeta };
