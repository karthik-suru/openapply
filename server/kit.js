// Application kits: tailored resume copy + cover letter + tracked application.
// Deterministic and instant, so "auto-prepare" works with zero AI keys.
import { getJobRowForKit, getProfileForMatching, listJobs } from "./jobs.js";
import { generateCoverLetterLocal } from "./cover.js";
import { emptyResumeData, sanitizeResumeData, tailorLocally } from "./resume.js";
import { HttpError, nowISO } from "./util.js";

export async function getApplicationDetail(db, userId, appId) {
  const row = await db.prepare("SELECT * FROM applications WHERE id = ? AND user_id = ?").get(appId, userId);
  if (!row) return null;
  const job = await db.prepare("SELECT * FROM jobs WHERE id = ?").get(row.job_id);
  const resume = row.resume_id ? await db.prepare("SELECT id, title, data FROM resumes WHERE id = ? AND user_id = ?").get(row.resume_id, userId) : null;
  const cover = row.cover_letter_id ? await db.prepare("SELECT id, title, body, tone, method FROM cover_letters WHERE id = ? AND user_id = ?").get(row.cover_letter_id, userId) : null;
  return {
    id: row.id,
    jobId: row.job_id,
    resumeId: row.resume_id,
    coverLetterId: row.cover_letter_id,
    status: row.status,
    note: row.note || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
    job: job
      ? {
          id: job.id,
          title: job.title,
          company: job.company,
          companyLogo: job.company_logo || "",
          location: job.location || "",
          remote: Boolean(job.remote),
          salaryMin: job.salary_min ?? null,
          salaryMax: job.salary_max ?? null,
          currency: job.currency || "USD",
          url: job.url || "",
          applyUrl: job.apply_url || job.url || "",
          source: job.source,
        }
      : null,
    resume: resume ? { id: resume.id, title: resume.title, data: JSON.parse(resume.data) } : null,
    coverLetter: cover || null,
  };
}

export async function createKit(db, userId, jobId) {
  const job = await getJobRowForKit(db, jobId);
  if (!job) throw new HttpError(404, "Job not found");

  const existing = await db.prepare("SELECT id FROM applications WHERE user_id = ? AND job_id = ? ORDER BY id DESC LIMIT 1").get(userId, jobId);
  if (existing) {
    return { existing: true, application: await getApplicationDetail(db, userId, existing.id) };
  }

  const user = await db.prepare("SELECT name, email FROM users WHERE id = ?").get(userId);
  const profile = (await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId)) || {};
  let baseResume = await db.prepare("SELECT * FROM resumes WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1").get(userId);
  let baseData;
  if (baseResume) {
    try {
      baseData = sanitizeResumeData(JSON.parse(baseResume.data));
    } catch {
      baseData = emptyResumeData({ name: user?.name, email: user?.email });
    }
  } else {
    let skills = [];
    try { skills = JSON.parse(profile.skills || "[]"); } catch { /* ignore */ }
    baseData = emptyResumeData({
      name: user?.name,
      email: user?.email,
      phone: profile.phone || "",
      location: profile.location || "",
      linkedin: profile.linkedin || "",
      website: profile.website || "",
      headline: profile.headline || "",
      summary: profile.summary || "",
      skills,
    });
  }

  const tailored = tailorLocally(baseData, job);
  const now = nowISO();
  const resumeTitle = `Tailored — ${job.company} · ${job.title}`.slice(0, 140);
  const resumeIns = await db
    .prepare("INSERT INTO resumes (user_id, title, is_default, data, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?)")
    .run(userId, resumeTitle, JSON.stringify(tailored.data), now, now);
  const resumeId = Number(resumeIns.lastInsertRowid);

  const cover = generateCoverLetterLocal({ resumeData: tailored.data, job, tone: "professional" });
  const coverIns = await db
    .prepare("INSERT INTO cover_letters (user_id, resume_id, job_id, title, tone, body, method, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'local', ?, ?)")
    .run(userId, resumeId, job.id, cover.title.slice(0, 160), cover.tone, cover.body, now, now);
  const coverId = Number(coverIns.lastInsertRowid);

  const appIns = await db
    .prepare("INSERT INTO applications (user_id, job_id, resume_id, cover_letter_id, status, note, created_at, updated_at) VALUES (?, ?, ?, ?, 'ready', '', ?, ?)")
    .run(userId, job.id, resumeId, coverId, now, now);
  const appId = Number(appIns.lastInsertRowid);

  return {
    existing: false,
    application: await getApplicationDetail(db, userId, appId),
    changes: tailored.changes,
    matchedKeywords: tailored.matchedKeywords,
    missingKeywords: tailored.missingKeywords,
  };
}

export async function autoPrepare(db, userId, { limit = 5, minScore = 60 } = {}) {
  const profile = await getProfileForMatching(db, userId);
  const { jobs } = await listJobs(db, { sort: "match", limit: 200, offset: 0, userId }, profile);
  const existing = new Set((await db.prepare("SELECT job_id FROM applications WHERE user_id = ?").all(userId)).map((r) => r.job_id));
  const candidates = jobs.filter((j) => j.match.score >= minScore && !existing.has(j.id)).slice(0, limit);
  const created = [];
  for (const j of candidates) {
    try {
      const kit = await createKit(db, userId, j.id);
      created.push({ applicationId: kit.application.id, jobId: j.id, title: j.title, company: j.company, matchScore: j.match.score });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
    }
  }
  return { created, matchedCount: jobs.filter((j) => j.match.score >= minScore).length, limit, minScore };
}
