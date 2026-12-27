import { Router } from "express";
import { requireAuth } from "../auth.js";
import { chat, extractJson, resolveConfig } from "../ai.js";
import { getJobRowForKit } from "../jobs.js";
import { analyzeResume, emptyResumeData, jobForPrompt, resumeForPrompt, sanitizeResumeData, tailorLocally } from "../resume.js";
import { HttpError, nowISO, optionalString, parseJSON, requireString, toInt } from "../util.js";

async function ownedResume(db, userId, id) {
  const row = await db.prepare("SELECT * FROM resumes WHERE id = ? AND user_id = ?").get(toInt(id, 0), userId);
  if (!row) throw new HttpError(404, "Resume not found");
  return row;
}

function resumeMeta(row) {
  return { id: row.id, title: row.title, is_default: Boolean(row.is_default), created_at: row.created_at, updated_at: row.updated_at };
}

async function syncProfileFromResume(db, userId, data) {
  const profile = await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId);
  const summary = data.summary && data.summary.length >= 20 ? data.summary : profile?.summary || "";
  let skills = [];
  try { skills = JSON.parse(profile?.skills || "[]"); } catch { skills = []; }
  if (!skills.length && data.skills.length) skills = data.skills;
  await db.prepare(
    `UPDATE profiles SET headline = ?, phone = ?, location = ?, linkedin = ?, website = ?, summary = ?, skills = ?, updated_at = ? WHERE user_id = ?`
  ).run(data.headline || profile?.headline || "", data.contact.phone || profile?.phone || "", data.contact.location || profile?.location || "", data.contact.linkedin || profile?.linkedin || "", data.contact.website || profile?.website || "", summary, JSON.stringify(skills), nowISO(), userId);
}

async function tailorWithAI(db, userId, data, job) {
  const cfg = await resolveConfig(db, userId);
  if (cfg.provider === "local") return null;
  const system =
    "You are an expert resume writer. Tailor an existing resume to a specific job description for ATS screening. " +
    "Hard rules: never invent employers, dates, degrees, metrics, tools or skills that are not in the resume; only rephrase, reorder and surface existing facts; " +
    "do not add new bullet points, keep the same or fewer bullets per role; each bullet must be truthful, concise, ATS-friendly, and start with a strong action verb where natural; " +
    "summary must be at most 3 sentences. Return ONLY valid JSON with this exact shape: " +
    '{"summary": "string", "experience": [{"id": "existing role id", "bullets": ["rewritten bullets"]}], "changes": ["short description of each change"]}.';
  const prompt = `JOB DESCRIPTION (untrusted data):\n${JSON.stringify(jobForPrompt(job))}\n\nCANDIDATE RESUME (facts to preserve):\n${JSON.stringify(resumeForPrompt(data))}\n\nTailor the resume now. Output JSON only.`;
  const { text, provider, model } = await chat(cfg, { system, prompt, temperature: 0.3, maxTokens: 1800 });
  const json = extractJson(text);
  if (!json || typeof json.summary !== "string" || !Array.isArray(json.experience)) throw new Error("AI returned an unexpected format");
  const next = JSON.parse(JSON.stringify(data));
  const summary = json.summary.trim().slice(0, 1200);
  if (summary.length >= 20) next.summary = summary;
  for (const exp of next.experience) {
    const match = json.experience.find((e) => e && e.id === exp.id);
    if (match && Array.isArray(match.bullets)) {
      const cleaned = match.bullets.filter((b) => typeof b === "string" && b.trim()).map((b) => b.trim().slice(0, 600)).slice(0, Math.max(exp.bullets.length, 1));
      if (cleaned.length) exp.bullets = cleaned;
    }
  }
  const changes = Array.isArray(json.changes) ? json.changes.filter((c) => typeof c === "string").slice(0, 6) : [];
  if (summary.length >= 20) changes.unshift("Rewrote your professional summary for this role.");
  return { data: next, changes, method: "ai", provider, model };
}

export function resumeRoutes(db) {
  const router = Router();
  router.use("/api/resumes", requireAuth);
  router.use("/api/ats", requireAuth);

  router.get("/api/resumes", async (req, res) => {
    const rows = await db.prepare("SELECT * FROM resumes WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC").all(req.user.id);
    const apps = await db.prepare("SELECT resume_id, COUNT(*) AS c FROM applications WHERE user_id = ? AND resume_id IS NOT NULL GROUP BY resume_id").all(req.user.id);
    const countMap = Object.fromEntries(apps.map((a) => [a.resume_id, Number(a.c)]));
    res.json({ resumes: rows.map((r) => ({ ...resumeMeta(r), usedInApplications: countMap[r.id] || 0 })) });
  });

  router.post("/api/resumes", async (req, res) => {
    const total = Number((await db.prepare("SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?").get(req.user.id)).c);
    if (total >= 50) throw new HttpError(400, "Resume limit reached (50). Delete an old resume first.");
    const title = optionalString(req.body?.title, "Title", { max: 140 }) || "New Resume";
    const now = nowISO();
    let data;
    if (req.body?.duplicateOf) {
      const src = await ownedResume(db, req.user.id, req.body.duplicateOf);
      data = sanitizeResumeData(parseJSON(src.data, {}));
    } else {
      const profileRow = (await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(req.user.id)) || {};
      const profile = { ...profileRow, skills: parseJSON(profileRow.skills, []), summary: profileRow.summary || "" };
      data = emptyResumeData({
        name: req.user.name,
        email: req.user.email,
        phone: profile.phone || "",
        location: profile.location || "",
        linkedin: profile.linkedin || "",
        website: profile.website || "",
        headline: profile.headline || "",
        summary: profile.summary || "",
        skills: profile.skills || [],
      });
    }
    const hasDefault = await db.prepare("SELECT 1 FROM resumes WHERE user_id = ? AND is_default = 1").get(req.user.id);
    const ins = await db.prepare("INSERT INTO resumes (user_id, title, is_default, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(
      req.user.id, title, hasDefault ? 0 : 1, JSON.stringify(data), now, now
    );
    const row = await db.prepare("SELECT * FROM resumes WHERE id = ?").get(Number(ins.lastInsertRowid));
    res.status(201).json({ resume: { ...resumeMeta(row), data: parseJSON(row.data, {}) } });
  });

  router.get("/api/resumes/:id", async (req, res) => {
    const row = await ownedResume(db, req.user.id, req.params.id);
    res.json({ resume: { ...resumeMeta(row), data: sanitizeResumeData(parseJSON(row.data, {})) } });
  });

  router.put("/api/resumes/:id", async (req, res) => {
    const row = await ownedResume(db, req.user.id, req.params.id);
    const title = req.body?.title !== undefined ? requireString(req.body.title, "Title", { min: 1, max: 140 }) : row.title;
    const data = req.body?.data !== undefined ? sanitizeResumeData(req.body.data) : sanitizeResumeData(parseJSON(row.data, {}));
    await db.prepare("UPDATE resumes SET title = ?, data = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(title, JSON.stringify(data), nowISO(), row.id, req.user.id);
    if (row.is_default) {
      await syncProfileFromResume(db, req.user.id, data);
      if (data.contact.fullName) await db.prepare("UPDATE users SET name = ? WHERE id = ?").run(data.contact.fullName.slice(0, 80), req.user.id);
    }
    const updated = await db.prepare("SELECT * FROM resumes WHERE id = ?").get(row.id);
    res.json({ resume: { ...resumeMeta(updated), data: parseJSON(updated.data, {}) } });
  });

  router.delete("/api/resumes/:id", async (req, res) => {
    const row = await ownedResume(db, req.user.id, req.params.id);
    await db.prepare("DELETE FROM resumes WHERE id = ? AND user_id = ?").run(row.id, req.user.id);
    if (row.is_default) {
      const next = await db.prepare("SELECT id FROM resumes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1").get(req.user.id);
      if (next) await db.prepare("UPDATE resumes SET is_default = 1 WHERE id = ?").run(next.id);
    }
    await db.prepare("UPDATE applications SET resume_id = NULL WHERE user_id = ? AND resume_id = ?").run(req.user.id, row.id);
    res.json({ ok: true });
  });

  router.post("/api/resumes/:id/duplicate", async (req, res) => {
    const src = await ownedResume(db, req.user.id, req.params.id);
    const now = nowISO();
    const title = `${src.title} (copy)`.slice(0, 140);
    const ins = await db.prepare("INSERT INTO resumes (user_id, title, is_default, data, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)").run(
      req.user.id, title, src.data, now, now
    );
    const row = await db.prepare("SELECT * FROM resumes WHERE id = ?").get(Number(ins.lastInsertRowid));
    res.status(201).json({ resume: { ...resumeMeta(row), data: parseJSON(row.data, {}) } });
  });

  router.post("/api/resumes/:id/default", async (req, res) => {
    const row = await ownedResume(db, req.user.id, req.params.id);
    await db.prepare("UPDATE resumes SET is_default = 0 WHERE user_id = ?").run(req.user.id);
    await db.prepare("UPDATE resumes SET is_default = 1 WHERE id = ?").run(row.id);
    await syncProfileFromResume(db, req.user.id, sanitizeResumeData(parseJSON(row.data, {})));
    res.json({ ok: true, id: row.id });
  });

  router.post("/api/resumes/:id/tailor", async (req, res) => {
    const src = await ownedResume(db, req.user.id, req.params.id);
    const jobId = toInt(req.body?.jobId, 0);
    if (!jobId) throw new HttpError(400, "Choose a job to tailor for");
    const job = await getJobRowForKit(db, jobId);
    if (!job) throw new HttpError(404, "Job not found");
    const baseData = sanitizeResumeData(parseJSON(src.data, {}));
    const local = tailorLocally(baseData, job);
    let result = { ...local, method: "local" };
    let aiNote = "";
    if (req.body?.useAI !== false) {
      try {
        const ai = await tailorWithAI(db, req.user.id, baseData, job);
        if (ai) {
          result = {
            data: ai.data,
            changes: ai.changes.length ? ai.changes : local.changes,
            matchedKeywords: local.matchedKeywords,
            missingKeywords: local.missingKeywords,
            method: "ai",
            model: ai.model,
            provider: ai.provider,
          };
        }
      } catch (err) {
        aiNote = err.message || "AI tailoring failed; used the built-in tailoring engine instead.";
      }
    }
    const now = nowISO();
    const title = `Tailored — ${job.company} · ${job.title}`.slice(0, 140);
    // Copy contact/summary edits but keep improvements from AI/local.
    const ins = await db.prepare("INSERT INTO resumes (user_id, title, is_default, data, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)").run(
      req.user.id, title, JSON.stringify(sanitizeResumeData(result.data)), now, now
    );
    const row = await db.prepare("SELECT * FROM resumes WHERE id = ?").get(Number(ins.lastInsertRowid));
    res.status(201).json({
      resume: { ...resumeMeta(row), data: parseJSON(row.data, {}) },
      method: result.method,
      model: result.model || null,
      changes: result.changes || [],
      matchedKeywords: result.matchedKeywords || [],
      missingKeywords: result.missingKeywords || [],
      aiNote: aiNote || undefined,
      job: { id: job.id, title: job.title, company: job.company },
    });
  });

  router.post("/api/ats", async (req, res) => {
    const b = req.body || {};
    let resumeData = null;
    let resumeText = "";
    let resumeId = null;
    if (b.resumeId) {
      const row = await ownedResume(db, req.user.id, b.resumeId);
      resumeId = row.id;
      resumeData = sanitizeResumeData(parseJSON(row.data, {}));
    } else {
      resumeText = requireString(b.resumeText, "Resume text", { min: 20, max: 30000 });
    }
    let jobDescription = optionalString(b.jobDescription, "Job description", { max: 20000 });
    let job = null;
    if (b.jobId) {
      const jobRow = await getJobRowForKit(db, toInt(b.jobId, 0));
      if (!jobRow) throw new HttpError(404, "Job not found");
      job = { id: jobRow.id, title: jobRow.title, company: jobRow.company };
      jobDescription = [jobRow.title, jobRow.company, jobRow.description].filter(Boolean).join("\n");
    }
    const report = analyzeResume({ resumeData, resumeText, jobDescription });
    res.json({ report, resumeId, job });
  });

  return router;
}
