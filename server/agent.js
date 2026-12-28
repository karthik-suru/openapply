// Auto-Apply Agent: a background worker that finds your best-matching roles,
// prepares tailored application kits when needed, and submits them one by one
// through the apply engine. When a site asks for a CAPTCHA or needs an answer,
// the engine pauses and the Auto-Apply page lets you step in live — the agent
// never solves or bypasses CAPTCHAs itself.
import { HttpError, nowISO } from "./util.js";
import { applyUsage, getApplySettings } from "./apply-store.js";
import { runApplication, isApplyRunning } from "./apply.js";
import { cancelLiveRunForUser } from "./apply-live.js";
import { computeMatch, getProfileForMatching, listJobs } from "./jobs.js";
import { createKit } from "./kit.js";
import { detectAts } from "./apply-lib.js";

const agents = new Map(); // userId -> latest agent state
const ACTIVE = new Set(["running"]);
const MAX_LOG = 80;

function parseTags(text) {
  try {
    const t = JSON.parse(text || "[]");
    return Array.isArray(t) ? t : [];
  } catch {
    return [];
  }
}

function pushLog(agent, message) {
  agent.log.push({ at: nowISO(), message: String(message).slice(0, 400) });
  if (agent.log.length > MAX_LOG) agent.log.splice(0, agent.log.length - MAX_LOG);
}

function supportedAts(applyUrl) {
  const ats = detectAts(applyUrl, { allowLocal: process.env.OPENAPPLY_ALLOW_LOCAL === "1" });
  return Boolean(ats && ats.supported && ats.submit);
}

// Prepared ("ready") applications that the engine can submit unattended,
// ranked by match score. Shared by the agent and the synchronous autopilot.
export async function findEligibleApplications(db, userId, { minScore = 0 } = {}) {
  const profile = await getProfileForMatching(db, userId);
  const rows = await db
    .prepare(
      `SELECT a.id, a.job_id, j.title, j.company, j.tags, j.location, j.remote, j.description, j.apply_url, j.url
       FROM applications a JOIN jobs j ON j.id = a.job_id
       WHERE a.user_id = ? AND a.status = 'ready'`
    )
    .all(userId);
  return rows
    .map((r) => {
      const applyUrl = r.apply_url || r.url || "";
      const job = {
        title: r.title,
        company: r.company,
        tags: parseTags(r.tags),
        location: r.location,
        remote: Boolean(r.remote),
        description: r.description || "",
      };
      return {
        applicationId: r.id,
        jobId: r.job_id,
        title: r.title,
        company: r.company,
        applyUrl,
        supported: supportedAts(applyUrl),
        score: computeMatch(job, profile).score,
      };
    })
    .filter((c) => c.supported && c.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

// Build fresh tailored kits for top matches when there aren't enough prepared
// applications in the queue. Only roles on automatable ATS hosts qualify.
async function prepareNewKits(db, userId, { need, minScore }) {
  if (need <= 0) return [];
  const profile = await getProfileForMatching(db, userId);
  const { jobs } = await listJobs(db, { sort: "match", limit: 100, offset: 0, userId }, profile);
  const existing = new Set((await db.prepare("SELECT job_id FROM applications WHERE user_id = ?").all(userId)).map((r) => r.job_id));
  const prepared = [];
  const threshold = Math.max(minScore, 60);
  for (const j of jobs) {
    if (prepared.length >= need) break;
    if (existing.has(j.id) || j.source === "sample") continue;
    const score = j.match?.score ?? 0;
    if (score < threshold) continue;
    if (!supportedAts(j.applyUrl || j.url || "")) continue;
    try {
      const kit = await createKit(db, userId, j.id);
      if (kit?.application?.id) {
        existing.add(j.id);
        prepared.push({ applicationId: kit.application.id, jobId: j.id, title: j.title, company: j.company, score });
      }
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
    }
  }
  return prepared;
}

export function getAgent(userId) {
  return agents.get(Number(userId)) || null;
}

export function agentSnapshot(agent) {
  if (!agent) return null;
  const counts = {};
  for (const item of agent.queue) counts[item.state] = (counts[item.state] || 0) + 1;
  return {
    id: agent.id,
    status: agent.status,
    startedAt: agent.startedAt,
    finishedAt: agent.finishedAt,
    limit: agent.limit,
    minScore: agent.minScore,
    prepare: agent.prepare,
    cancelRequested: agent.cancelRequested,
    error: agent.error,
    currentApplicationId: agent.currentApplicationId,
    queue: agent.queue.map((i) => ({ ...i })),
    results: agent.results.map((r) => ({ ...r })),
    counts,
    log: agent.log.map((l) => ({ ...l })),
  };
}

export async function startAgent(db, userId, { limit = 3, prepare = true, minScore } = {}) {
  const uid = Number(userId);
  const existing = agents.get(uid);
  if (existing && ACTIVE.has(existing.status)) {
    throw new HttpError(409, "The agent is already running. Wait for it to finish or stop it first.");
  }
  const settings = await getApplySettings(db, uid);
  if (settings.mode !== "auto") {
    throw new HttpError(
      400,
      "Autopilot only runs in Auto-submit mode. Switch the mode in Auto-Apply settings first — review mode never submits without you."
    );
  }
  if (isApplyRunning(uid)) throw new HttpError(409, "An apply run is already in progress. Wait for it to finish.");
  const effectiveMin = minScore === undefined ? settings.minScore : Number(minScore);
  if (!Number.isFinite(effectiveMin) || effectiveMin < 0 || effectiveMin > 100) {
    throw new HttpError(400, "minScore must be between 0 and 100.");
  }
  const usage = await applyUsage(db, uid, settings);
  if (usage.remaining <= 0) {
    throw new HttpError(429, `Daily auto-submit cap reached (${settings.dailyCap} today). Raise the cap in Auto-Apply settings or come back tomorrow.`);
  }

  const agent = {
    id: `agent-${Date.now()}`,
    userId: uid,
    status: "running",
    startedAt: nowISO(),
    finishedAt: "",
    limit,
    prepare,
    minScore: effectiveMin,
    cancelRequested: false,
    error: "",
    currentApplicationId: null,
    queue: [],
    results: [],
    log: [],
  };
  agents.set(uid, agent);
  pushLog(agent, `Agent started — up to ${limit} application(s), minimum match ${effectiveMin}%, ${usage.remaining} auto-submit(s) left today.`);

  // Fill the queue with prepared applications first, then prepare new kits for
  // strong matches (supported ATS only) if the user allowed it.
  let eligible = await findEligibleApplications(db, uid, { minScore: effectiveMin });
  if (prepare && eligible.length < limit) {
    const prepared = await prepareNewKits(db, uid, { need: limit - eligible.length, minScore: effectiveMin });
    if (prepared.length) {
      pushLog(agent, `Prepared ${prepared.length} new tailored kit(s): ${prepared.map((p) => `${p.title} at ${p.company}`).join("; ")}.`);
      eligible = await findEligibleApplications(db, uid, { minScore: effectiveMin });
    } else if (!eligible.length) {
      agent.status = "done";
      agent.finishedAt = nowISO();
      agent.error = "No eligible applications found.";
      throw new HttpError(
        400,
        "No eligible applications to run. The agent can only automate applications on supported ATS hosts (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Breezy HR, Recruitee) at or above your minimum match score."
      );
    }
  }
  if (!eligible.length) {
    agent.status = "done";
    agent.finishedAt = nowISO();
    agent.error = "No eligible applications found.";
    throw new HttpError(
      400,
      "No eligible applications to run. Prepare kits for your top matches or lower the minimum match score in Auto-Apply settings."
    );
  }

  agent.queue = eligible.slice(0, limit).map((c) => ({
    applicationId: c.applicationId,
    jobId: c.jobId,
    title: c.title,
    company: c.company,
    score: c.score,
    state: "queued",
    runId: null,
    note: "",
  }));
  pushLog(agent, `Queue ready: ${agent.queue.map((q) => `${q.title} at ${q.company} (${q.score}%)`).join(", ")}.`);

  void runAgentLoop(db, agent, settings);
  return agent;
}

export function stopAgent(userId) {
  const agent = agents.get(Number(userId));
  if (!agent) return null;
  if (ACTIVE.has(agent.status) && !agent.cancelRequested) {
    agent.cancelRequested = true;
    pushLog(agent, "Stop requested — finishing up…");
    // Wake a paused live-assist session so the running apply can end promptly.
    cancelLiveRunForUser(agent.userId);
  }
  return agent;
}

async function runAgentLoop(db, agent, settings) {
  const uid = agent.userId;
  try {
    for (const item of agent.queue) {
      if (agent.cancelRequested) break;
      const counted = agent.results.filter((r) => r.status !== "skipped").length;
      if (counted >= agent.limit) break;

      const usage = await applyUsage(db, uid, settings);
      if (usage.remaining <= 0) {
        item.state = "skipped";
        item.note = "Daily auto-submit cap reached";
        agent.results.push({ applicationId: item.applicationId, title: item.title, company: item.company, score: item.score, status: "skipped", runId: null, error: "", reason: item.note });
        pushLog(agent, `Skipped ${item.title} at ${item.company}: ${item.note}.`);
        break;
      }

      item.state = "applying";
      item.startedAt = nowISO();
      agent.currentApplicationId = item.applicationId;
      pushLog(agent, `Applying: ${item.title} at ${item.company}${item.score != null ? ` (${item.score}% match)` : ""}…`);
      try {
        const run = await runApplication(db, uid, item.applicationId, { submit: true, auto: true, interactive: true });
        item.runId = run.id;
        item.state = run.status;
        item.note = run.error || run.confirmation || "";
        agent.results.push({
          applicationId: item.applicationId,
          title: item.title,
          company: item.company,
          score: item.score,
          status: run.status,
          runId: run.id,
          error: run.error || "",
          confirmation: run.confirmation || "",
        });
        if (run.status === "submitted") {
          pushLog(agent, `Submitted ${item.title} at ${item.company}: "${String(run.confirmation || "").slice(0, 140)}"`);
        } else if (run.status === "unverified") {
          pushLog(agent, `${item.company}: Submit clicked but no confirmation was detected — marked unverified, not submitted.`);
        } else {
          pushLog(agent, `${item.company}: ${run.status}${run.error ? ` — ${String(run.error).slice(0, 180)}` : ""}`);
        }
      } catch (err) {
        const message = String(err?.message || err).split("\n")[0].slice(0, 220);
        item.state = "failed";
        item.note = message;
        agent.results.push({ applicationId: item.applicationId, title: item.title, company: item.company, score: item.score, status: "failed", runId: null, error: message });
        pushLog(agent, `${item.company}: failed — ${message}`);
        if (err?.status === 429) break;
      } finally {
        agent.currentApplicationId = null;
      }
    }
  } catch (err) {
    agent.error = String(err?.message || err).split("\n")[0].slice(0, 300);
    pushLog(agent, `Agent error: ${agent.error}`);
  } finally {
    for (const item of agent.queue) {
      if (item.state === "queued") {
        item.state = "skipped";
        item.note = agent.cancelRequested ? "Stopped by you" : "Not needed";
      }
    }
    agent.status = agent.cancelRequested ? "stopped" : agent.error ? "error" : "done";
    agent.finishedAt = nowISO();
    agent.currentApplicationId = null;
    if (agent.cancelRequested) {
      pushLog(agent, "Agent stopped.");
    } else {
      const submitted = agent.results.filter((r) => r.status === "submitted").length;
      const other = agent.results.filter((r) => r.status !== "submitted" && r.status !== "skipped").length;
      pushLog(agent, `Agent finished — ${submitted} submitted, ${other} need attention.`);
    }
  }
}
