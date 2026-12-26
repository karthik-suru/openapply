#!/usr/bin/env node
// OpenApply MCP server — exposes your self-hosted OpenApply job search as MCP tools.
//
// Environment:
//   OPENAPPLY_API_URL    Base URL of your OpenApply server (default http://localhost:8787)
//   OPENAPPLY_API_TOKEN  Personal API token from Settings → Connect, data & MCP (starts with oa_)
//
// Transport: stdio. stdout is reserved for the MCP protocol; logs go to stderr.

import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_URL = (process.env.OPENAPPLY_API_URL || "http://localhost:8787").replace(/\/+$/, "");
const TOKEN = (process.env.OPENAPPLY_API_TOKEN || "").trim();

if (!TOKEN) {
  console.error(
    [
      "OpenApply MCP server: OPENAPPLY_API_TOKEN is not set.",
      "  1. Start OpenApply (npm start or npm run dev) and sign in.",
      "  2. Open Settings → Connect, data & MCP and create a personal API token.",
      "  3. Run with: OPENAPPLY_API_TOKEN=oa_... node mcp/server.mjs",
      "     (or put OPENAPPLY_API_TOKEN and OPENAPPLY_API_URL in the env block of your MCP client config)",
    ].join("\n")
  );
  process.exit(1);
}

/* ------------------------------------------------------------------ */
/* HTTP helper                                                         */
/* ------------------------------------------------------------------ */

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(`Could not reach OpenApply at ${API_URL} (${err?.cause?.code || err?.message || "network error"}). Is the server running?`);
  }
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  if (!res.ok) {
    if (res.status === 401) throw new Error("OpenApply rejected the API token (401). Create a new token in Settings → Connect, data & MCP.");
    throw new Error(data?.error || `OpenApply API returned HTTP ${res.status}`);
  }
  return data;
}

function ok(data) {
  return { content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] };
}

function fail(err) {
  return { isError: true, content: [{ type: "text", text: `Error: ${err?.message || String(err)}` }] };
}

function salaryText(min, max, currency) {
  const fmt = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v) || v <= 0) return "";
    if (v >= 1000) return `${Math.round(v / 1000)}k`;
    return String(Math.round(v));
  };
  const a = fmt(min);
  const b = fmt(max);
  if (!a && !b) return null;
  return `${currency || "USD"} ${a || "?"}–${b || "?"}`;
}

/* ------------------------------------------------------------------ */
/* Server + tools                                                      */
/* ------------------------------------------------------------------ */

const server = new McpServer(
  { name: "openapply", version: "1.0.0" },
  {
    instructions:
      "OpenApply is a self-hosted job-search workspace for the signed-in user. Use search_jobs to find matching roles, " +
      "get_profile to understand their targets, analyze_resume to check ATS readiness, prepare_application to create a tailored " +
      "resume copy + cover letter + tracked application (status 'ready'), and list_applications to review their pipeline. " +
      "OpenApply never submits applications to third-party sites on its own: after prepare_application, the user reviews the kit, " +
      "applies on the original posting URL, and marks the application submitted in OpenApply.",
  }
);

server.registerTool(
  "search_jobs",
  {
    title: "Search jobs",
    description:
      "Search the user's OpenApply job feed (live remote-job APIs plus their Greenhouse boards, with a bundled sample fallback) ranked by fit to their profile. " +
      "Returns compact job cards with id, title, company, salary, match score and the original posting URL.",
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      query: z.string().max(120).optional().describe("Keywords to match in the job title, company, tags or description (e.g. 'frontend react')."),
      remote: z.boolean().optional().describe("Set true to return remote roles only."),
      source: z.string().max(40).optional().describe("Filter by source id (e.g. remotive, jobicy, himalayas, arbeitnow, remoteok, greenhouse, sample)."),
      sort: z.enum(["match", "newest", "salary"]).optional().describe("Sort order. Defaults to 'match' (best fit first)."),
      min_score: z.number().int().min(0).max(100).optional().describe("Only return jobs whose profile match score is at least this value (0–100)."),
      limit: z.number().int().min(1).max(50).optional().describe("Maximum number of jobs to return (1–50, default 10)."),
    },
  },
  async ({ query, remote, source, sort, min_score, limit }) => {
    try {
      const max = Math.min(Math.max(limit ?? 10, 1), 50);
      const filtered = typeof min_score === "number" && min_score > 0;
      const params = new URLSearchParams();
      params.set("sort", sort || "match");
      params.set("limit", String(filtered ? 100 : max));
      params.set("offset", "0");
      if (query) params.set("q", query);
      if (remote) params.set("remote", "1");
      if (source) params.set("source", source);
      const res = await api("GET", `/api/jobs?${params.toString()}`);
      let jobs = res.jobs || [];
      if (filtered) jobs = jobs.filter((j) => (j.match?.score ?? 0) >= min_score);
      jobs = jobs.slice(0, max);
      const live = Boolean(res.hasLive);
      const out = {
        returned: jobs.length,
        totalMatchingFilters: res.total,
        liveFeeds: live,
        ...(live ? {} : { note: "No live feeds are available right now, so these are bundled sample listings for exploring the app. Check the Jobs page in OpenApply for feed status." }),
        jobs: jobs.map((j) => ({
          id: j.id,
          title: j.title,
          company: j.company,
          location: j.location || (j.remote ? "Remote" : ""),
          remote: Boolean(j.remote),
          employmentType: j.employmentType || null,
          salary: salaryText(j.salaryMin, j.salaryMax, j.currency),
          matchScore: j.match?.score ?? null,
          matchLabel: j.match?.label ?? null,
          matchedSkills: (j.match?.matchedSkills || []).slice(0, 8),
          missingSkills: (j.match?.missingSkills || []).slice(0, 6),
          tags: (j.tags || []).slice(0, 8),
          source: j.source === "sample" ? "sample listing" : j.sourceLabel,
          postedAt: j.postedAt || null,
          url: j.url,
          alreadyTracked: Boolean(j.application),
          applicationStatus: j.application?.status ?? null,
        })),
      };
      return ok(out);
    } catch (err) {
      return fail(err);
    }
  }
);

server.registerTool(
  "get_profile",
  {
    title: "Get profile",
    description:
      "Get the signed-in user's OpenApply profile: headline, contact details, years of experience, target roles, target locations, remote preference, minimum salary, skills and summary. This is what job matching and generated documents use.",
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: {},
  },
  async () => {
    try {
      const { profile } = await api("GET", "/api/profile");
      return ok({ profile });
    } catch (err) {
      return fail(err);
    }
  }
);

server.registerTool(
  "list_applications",
  {
    title: "List applications",
    description:
      "List the user's tracked applications (tailored resume + cover letter kits) with their status, newest first. Statuses: ready, submitted, interview, offer, rejected, withdrawn. " +
      "'ready' means the kit is prepared but the user still needs to submit it on the original posting.",
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: {
      status: z.enum(["ready", "submitted", "interview", "offer", "rejected", "withdrawn"]).optional().describe("Only return applications with this status."),
      limit: z.number().int().min(1).max(100).optional().describe("Maximum number of applications to return (default 25)."),
    },
  },
  async ({ status, limit }) => {
    try {
      const qs = status ? `?status=${encodeURIComponent(status)}` : "";
      const res = await api("GET", `/api/applications${qs}`);
      const max = Math.min(Math.max(limit ?? 25, 1), 100);
      const apps = (res.applications || []).slice(0, max);
      return ok({
        counts: res.counts,
        returned: apps.length,
        total: (res.applications || []).length,
        applications: apps.map((a) => ({
          id: a.id,
          status: a.status,
          note: a.note || "",
          createdAt: a.createdAt,
          updatedAt: a.updatedAt,
          submittedAt: a.submittedAt,
          job: {
            id: a.job.id,
            title: a.job.title,
            company: a.job.company,
            location: a.job.location,
            remote: a.job.remote,
            source: a.job.source,
            url: a.job.url,
            applyUrl: a.job.applyUrl,
          },
          resumeId: a.resume?.id ?? null,
          resumeTitle: a.resume?.title ?? null,
          coverLetterId: a.coverLetter?.id ?? null,
          coverLetterTitle: a.coverLetter?.title ?? null,
        })),
      });
    } catch (err) {
      return fail(err);
    }
  }
);

server.registerTool(
  "prepare_application",
  {
    title: "Prepare application kit",
    description:
      "Prepare an application kit for one job: creates a tailored copy of the user's resume, writes a cover letter, and adds a tracked application with status 'ready'. " +
      "Idempotent — calling it again for the same job returns the existing kit. It does NOT submit anything to the employer: the user must open the original posting, submit, then mark it submitted in OpenApply.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      jobId: z.number().int().positive().describe("Job id from search_jobs."),
    },
  },
  async ({ jobId }) => {
    try {
      const res = await api("POST", "/api/applications/kit", { jobId });
      const app = res.application;
      return ok({
        created: !res.existing,
        alreadyExisted: Boolean(res.existing),
        applicationId: app.id,
        status: app.status,
        job: {
          id: app.job.id,
          title: app.job.title,
          company: app.job.company,
          location: app.job.location,
          remote: app.job.remote,
          source: app.job.source,
          url: app.job.url,
          applyUrl: app.job.applyUrl,
        },
        tailoredResume: app.resume ? { id: app.resume.id, title: app.resume.title } : null,
        coverLetter: app.coverLetter
          ? { id: app.coverLetter.id, title: app.coverLetter.title, tone: app.coverLetter.tone, method: app.coverLetter.method, body: app.coverLetter.body }
          : null,
        changes: res.changes || [],
        matchedKeywords: (res.matchedKeywords || []).slice(0, 20),
        missingKeywords: (res.missingKeywords || []).slice(0, 20),
        nextStep:
          `Review the tailored resume (id ${app.resume?.id}) and cover letter, open the original posting at ${app.job.applyUrl || app.job.url}, submit the application yourself, then mark application ${app.id} as submitted in OpenApply.`,
      });
    } catch (err) {
      return fail(err);
    }
  }
);

server.registerTool(
  "analyze_resume",
  {
    title: "Analyze resume (ATS check)",
    description:
      "Run OpenApply's local ATS analysis on a resume (by resumeId from the user's resume library, or raw resumeText) optionally compared against a job description or a job from the feed. " +
      "Returns a 0–100 score, grade, per-check breakdown, improvement advice and matched/missing keywords. Runs deterministically on the server — no AI key needed.",
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: {
      resumeId: z.number().int().positive().optional().describe("Id of a resume in the user's OpenApply resume library."),
      resumeText: z.string().min(20).max(30000).optional().describe("Raw resume text to analyze instead of a saved resume."),
      jobId: z.number().int().positive().optional().describe("A job id from search_jobs to compare keywords against."),
      jobDescription: z.string().max(20000).optional().describe("Raw job description text to compare keywords against."),
    },
  },
  async ({ resumeId, resumeText, jobId, jobDescription }) => {
    try {
      if (!resumeId && !resumeText) {
        return fail(new Error("Provide resumeId (from the resume library) or resumeText."));
      }
      const body = {};
      if (resumeId) body.resumeId = resumeId;
      else body.resumeText = resumeText;
      if (jobId) body.jobId = jobId;
      else if (jobDescription) body.jobDescription = jobDescription;
      const res = await api("POST", "/api/ats", body);
      const r = res.report;
      return ok({
        resumeId: res.resumeId ?? null,
        job: res.job ?? null,
        score: r.score,
        grade: r.grade,
        hasJobDescription: r.hasJobDescription,
        wordCount: r.wordCount,
        bulletCount: r.bulletCount,
        stats: r.stats,
        checks: (r.checks || []).map((c) => ({ label: c.label, score: c.score, max: c.max, tip: c.tip })),
        advice: r.advice || [],
        matchedKeywords: (r.matchedKeywords || []).slice(0, 25),
        missingKeywords: (r.missingKeywords || []).slice(0, 25),
      });
    } catch (err) {
      return fail(err);
    }
  }
);

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`OpenApply MCP server running (stdio) → ${API_URL}`);
