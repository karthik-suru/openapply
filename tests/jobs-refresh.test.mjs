// Regression test for the live outage where a database created before the job
// lifecycle columns existed failed every feed refresh with
// `column "first_seen_at" of relation "jobs" does not exist`, and where the
// refresh upsert passed fewer parameters than it had placeholders.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDb } from "../server/db.js";
import { refreshJobs, ensureSamples, getSourcesStatus } from "../server/jobs.js";

test("jobs refresh migrates a legacy jobs table and upserts feed rows", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "openapply-jobs-"));
  const file = path.join(dir, "legacy.sqlite");
  const legacy = new DatabaseSync(file);
  legacy.exec(`
    CREATE TABLE jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      external_id TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      company_logo TEXT DEFAULT '',
      location TEXT DEFAULT '',
      remote INTEGER DEFAULT 0,
      employment_type TEXT DEFAULT '',
      salary_min INTEGER,
      salary_max INTEGER,
      currency TEXT DEFAULT 'USD',
      tags TEXT DEFAULT '[]',
      description TEXT DEFAULT '',
      url TEXT DEFAULT '',
      apply_url TEXT DEFAULT '',
      posted_at TEXT DEFAULT '',
      fetched_at TEXT NOT NULL,
      UNIQUE(source, external_id)
    )
  `);
  legacy.close();

  const db = await openDb(file);
  const origFetch = globalThis.fetch;
  const origOffline = process.env.OPENAPPLY_OFFLINE;
  delete process.env.OPENAPPLY_OFFLINE;
  let remotiveCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://remotive.com/")) {
      remotiveCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jobs: [
            {
              id: 42,
              title: "Machine Learning Engineer",
              company_name: "Acme AI",
              candidate_required_location: "Remote",
              job_type: "full_time",
              tags: ["Python"],
              description: `<p>Build RAG systems with Python. ${"x".repeat(5000)}</p>`,
              url: "https://example.com/job/42",
              publication_date: "2026-12-27T10:00:00Z",
            },
          ],
        }),
      };
    }
    return { ok: false, status: 503, json: async () => ({}) };
  };
  try {
    const status = await refreshJobs(db, { force: true });
    assert.equal(remotiveCalls, 1);
    const remotive = status.providers.find((p) => p.id === "remotive");
    assert.equal(remotive.ok, true);
    assert.equal(remotive.count, 1);

    const row = await db.prepare("SELECT * FROM jobs WHERE source = ? AND external_id = ?").get("remotive", "remotive-42");
    assert.ok(row, "feed job should be upserted");
    assert.equal(row.title, "Machine Learning Engineer");
    assert.ok(row.description.length <= 2600, "stored description should be capped");
    assert.ok(row.first_seen_at, "first_seen_at should be filled");
    assert.ok(row.last_seen_at, "last_seen_at should be filled");

    // A later refresh updates last_seen_at but preserves first_seen_at.
    await new Promise((resolve) => setTimeout(resolve, 15));
    await refreshJobs(db, { force: true });
    const again = await db.prepare("SELECT first_seen_at, last_seen_at, fetched_at FROM jobs WHERE id = ?").get(row.id);
    assert.equal(again.first_seen_at, row.first_seen_at);
    assert.ok(Date.parse(again.last_seen_at) >= Date.parse(row.last_seen_at));
    // Unchanged content on the same day is not rewritten (keeps WAL small).
    assert.equal(again.fetched_at, row.fetched_at);

    // Sample seeding shares the same upsert statement and must keep working.
    await ensureSamples(db);
    const samples = await db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE source = 'sample'").get();
    assert.ok(samples.c > 0, "sample jobs should be inserted");
    const sources = await getSourcesStatus(db);
    assert.equal(sources.hasLive, true);
  } finally {
    globalThis.fetch = origFetch;
    if (origOffline !== undefined) process.env.OPENAPPLY_OFFLINE = origOffline;
    await db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
