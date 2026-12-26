#!/usr/bin/env node
// MCP integration check: boots OpenApply on a throwaway offline database with a
// personal API token, starts mcp/server.mjs as a real stdio MCP server, and
// calls every tool through the official MCP client SDK.
//
// Usage: npm run mcp:check

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(msg);
  passed += 1;
  console.log(`  ✓ ${msg}`);
}

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const dbPath = path.join(os.tmpdir(), `openapply-mcp-${Date.now()}.db`);
const server = spawn(process.execPath, ["server/index.js"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), OPENAPPLY_DB: dbPath, OPENAPPLY_OFFLINE: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});

async function cleanup() {
  if (server.exitCode === null) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2500);
      server.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        server.kill();
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(dbPath + suffix, { force: true });
    } catch {
      /* Windows may hold the file briefly; temp dir gets cleaned by the OS */
    }
  }
}

try {
  // Wait for the API.
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try {
      up = (await fetch(`${base}/api/health`)).ok;
    } catch {
      /* retry */
    }
    if (!up) await new Promise((r) => setTimeout(r, 120));
  }
  if (!up) throw new Error("OpenApply API did not start");

  // Create a user + API token (as a user would from Settings → Connect, data & MCP).
  const signup = await fetch(`${base}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "MCP Tester", email: `mcp-${Date.now()}@example.com`, password: "mcp-password-123", role: "Frontend Engineer" }),
  });
  const cookie = (signup.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  if (!signup.ok || !cookie) throw new Error("signup failed");
  const tokenRes = await fetch(`${base}/api/tokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "mcp-check" }),
  });
  const { token } = await tokenRes.json();
  if (!token) throw new Error("token creation failed");

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["mcp/server.mjs"],
    cwd: ROOT,
    env: { ...process.env, OPENAPPLY_API_URL: base, OPENAPPLY_API_TOKEN: token, OPENAPPLY_OFFLINE: "1" },
    stderr: "pipe",
  });
  const client = new Client({ name: "openapply-mcp-check", version: "1.0.0" });
  await client.connect(transport);

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  check(
    JSON.stringify(names) === JSON.stringify(["analyze_resume", "get_profile", "list_applications", "prepare_application", "search_jobs"]),
    `lists 5 tools: ${names.join(", ")}`
  );
  for (const t of tools) check(Boolean(t.description && t.inputSchema), `tool "${t.name}" has description + input schema`);

  async function call(name, args = {}) {
    const res = await client.callTool({ name, arguments: args });
    const text = res.content?.[0]?.text || "";
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not json */
    }
    return { res, text, json };
  }

  // get_profile
  const profile = await call("get_profile");
  check(!profile.res.isError && profile.json?.profile?.name === "MCP Tester", "get_profile returns the signed-in user's profile");

  // search_jobs
  const search = await call("search_jobs", { query: "frontend react", limit: 3 });
  check(!search.res.isError && search.json.jobs.length > 0 && search.json.jobs.length <= 3, "search_jobs returns compact scored jobs");
  const top = search.json.jobs[0];
  check(typeof top.matchScore === "number" && top.title && top.company, "search_jobs cards include title, company and match score");
  check(search.json.liveFeeds === false && /sample/i.test(search.json.note || ""), "search_jobs labels sample fallback honestly");

  const remote = await call("search_jobs", { remote: true, source: "sample", limit: 20, min_score: 0 });
  check(!remote.res.isError && remote.json.jobs.length > 0 && remote.json.jobs.every((j) => j.remote === true), "search_jobs honours remote + source + limit filters");

  // analyze_resume (raw text)
  const ats = await call("analyze_resume", {
    resumeText:
      "MCP Tester\nmcp@example.com\n\nSummary: Frontend engineer building accessible React and TypeScript applications.\n\nSkills: React, TypeScript, Next.js, GraphQL, CSS, Testing\n\nExperience:\n- Built a design system in React and TypeScript used by 4 teams, cutting UI build time by 30%.\n- Improved page load time by 42% through code splitting and performance profiling.",
    jobId: top.id,
  });
  check(!ats.res.isError && typeof ats.json.score === "number" && ats.json.checks.length >= 5, "analyze_resume returns score + checks (with jobId)");

  // prepare_application
  const kit = await call("prepare_application", { jobId: top.id });
  check(!kit.res.isError && kit.json.created === true && kit.json.applicationId > 0, "prepare_application creates a kit");
  check(kit.json.status === "ready" && kit.json.coverLetter?.body?.length > 200, "kit has status 'ready' and a written cover letter");
  check(/submit/i.test(kit.json.nextStep || ""), "prepare_application states the user must submit on the original posting themselves");
  const kitAgain = await call("prepare_application", { jobId: top.id });
  check(!kitAgain.res.isError && kitAgain.json.alreadyExisted === true && kitAgain.json.applicationId === kit.json.applicationId, "prepare_application is idempotent per job");

  // analyze_resume against the saved tailored resume
  const savedIds = await fetch(`${base}/api/resumes`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  const tailored = savedIds.resumes.find((r) => r.id === kit.json.tailoredResume?.id);
  check(Boolean(tailored), "tailored resume is saved in the user's resume library");
  const ats2 = await call("analyze_resume", { resumeId: tailored.id, jobId: top.id });
  check(!ats2.res.isError && ats2.json.resumeId === tailored.id && ats2.json.hasJobDescription === true, "analyze_resume works with resumeId + jobId");

  // list_applications
  const apps = await call("list_applications", { limit: 10 });
  check(!apps.res.isError && apps.json.applications.some((a) => a.id === kit.json.applicationId && a.status === "ready"), "list_applications shows the new kit");
  check(apps.json.counts?.ready >= 1, "list_applications includes status counts");

  // Error handling
  const bad = await call("prepare_application", { jobId: 999999 });
  check(bad.res.isError === true && /not found/i.test(bad.text), "unknown job returns a readable MCP tool error");
  const badAts = await call("analyze_resume", {});
  check(badAts.res.isError === true && /resumeId|resumeText/i.test(badAts.text), "analyze_resume validates missing arguments");

  // Schema validation
  let invalidRejected = false;
  try {
    const r = await client.callTool({ name: "search_jobs", arguments: { limit: 9999 } });
    invalidRejected = r.isError === true;
  } catch {
    invalidRejected = true;
  }
  check(invalidRejected, "input schema rejects out-of-range limit");

  await client.close();
  console.log(`\n  All ${passed} MCP checks passed.\n`);
} catch (err) {
  console.error(`\n  ✗ MCP check failed: ${err?.message || err}\n`);
  process.exitCode = 1;
} finally {
  await cleanup();
}
process.exit(process.exitCode || 0);
