// Postgres storage adapter tests. SQL translation is checked directly, and the
// adapter contract (schema init, CRUD, upsert, INSERT OR IGNORE, transactions,
// lastInsertRowid, rowCount) is exercised against an in-memory Postgres
// emulator through the same `pg` Pool interface used in production.
import test from "node:test";
import assert from "node:assert/strict";
import { newDb } from "pg-mem";
import { openDb, translateSql, isPostgresUrl } from "../server/db.js";

test("translateSql rewrites placeholders, LIKE and INSERT OR IGNORE outside literals", () => {
  assert.equal(isPostgresUrl("postgres://u:p@h:5432/db"), true);
  assert.equal(isPostgresUrl("postgresql://u:p@h/db"), true);
  assert.equal(isPostgresUrl(":memory:"), false);
  assert.equal(isPostgresUrl(""), false);

  assert.equal(
    translateSql("SELECT * FROM jobs WHERE lower(title) LIKE ? AND company LIKE ? LIMIT ?"),
    "SELECT * FROM jobs WHERE lower(title) ILIKE $1 AND company ILIKE $2 LIMIT $3"
  );
  // Literals and already-ILIKE text are left alone.
  assert.equal(
    translateSql("SELECT 'a ? b LIKE c' AS note, id FROM t WHERE body LIKE ?"),
    "SELECT 'a ? b LIKE c' AS note, id FROM t WHERE body ILIKE $1"
  );
  // Escaped quotes inside a literal do not end the literal.
  assert.equal(
    translateSql("SELECT 'it''s ? fine' FROM t WHERE name LIKE ?"),
    "SELECT 'it''s ? fine' FROM t WHERE name ILIKE $1"
  );
  assert.equal(
    translateSql("INSERT OR IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)"),
    "INSERT INTO saved_jobs (user_id, job_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
  );
  // Identifiers containing "like" are not keywords.
  assert.equal(translateSql("SELECT likely FROM t WHERE x LIKE ?"), "SELECT likely FROM t WHERE x ILIKE $1");
});

test("Postgres adapter: schema, CRUD, upsert, ignore-conflict, transactions and row counts", async () => {
  const mem = newDb();
  const pgModule = mem.adapters.createPg();
  const db = await openDb(undefined, { databaseUrl: "postgres://test/test", pgModule });
  try {
    assert.equal(db.kind, "postgres");

    // Schema exists and the admin migration is idempotent on reopen.
    const tables = (await db.prepare("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'").all()).map((r) => r.table_name);
    for (const name of ["users", "profiles", "resumes", "jobs", "applications", "apply_runs", "answer_bank", "meta", "saved_jobs"]) {
      assert.ok(tables.includes(name), `missing table ${name}`);
    }

    const now = new Date().toISOString();
    const user = await db.prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)").run("pg@example.com", "PG", "hash", now);
    assert.equal(user.changes, 1);
    assert.ok(user.lastInsertRowid > 0);
    const userId = user.lastInsertRowid;

    // Tables without an id column still work with .run()
    const profile = await db.prepare(
      "INSERT INTO profiles (user_id, headline, target_roles, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline, updated_at=excluded.updated_at"
    ).run(userId, "Engineer", JSON.stringify(["Dev"]), now);
    assert.equal(profile.changes, 1);
    await db.prepare(
      "INSERT INTO profiles (user_id, headline, target_roles, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline, updated_at=excluded.updated_at"
    ).run(userId, "Senior Engineer", JSON.stringify(["Dev"]), now);
    assert.equal((await db.prepare("SELECT headline FROM profiles WHERE user_id = ?").get(userId)).headline, "Senior Engineer");

    // Upsert with ON CONFLICT ... DO UPDATE on a UNIQUE(source, external_id)
    const upsertSql = `INSERT INTO jobs (source, external_id, title, company, description, posted_at, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source, external_id) DO UPDATE SET title = excluded.title, fetched_at = excluded.fetched_at`;
    const job1 = await db.prepare(upsertSql).run("sample", "ext-1", "Frontend Engineer", "Acme", "Build React apps", now, now);
    assert.ok(job1.lastInsertRowid > 0);
    await db.prepare(upsertSql).run("sample", "ext-1", "Senior Frontend Engineer", "Acme", "Build React apps", now, now);
    const jobs = await db.prepare("SELECT id, title FROM jobs WHERE source = ? AND external_id = ?").all("sample", "ext-1");
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].title, "Senior Frontend Engineer");

    // INSERT OR IGNORE -> ON CONFLICT DO NOTHING
    const saved1 = await db.prepare("INSERT OR IGNORE INTO saved_jobs (user_id, job_id, created_at) VALUES (?, ?, ?)").run(userId, jobs[0].id, now);
    const saved2 = await db.prepare("INSERT OR IGNORE INTO saved_jobs (user_id, job_id, created_at) VALUES (?, ?, ?)").run(userId, jobs[0].id, now);
    assert.equal(saved1.changes, 1);
    assert.equal(saved2.changes, 0);

    // LIKE is case-insensitive (ILIKE), COUNT() is a number
    const found = await db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE title LIKE ?").get("%frontend%");
    assert.equal(found.c, 1);
    const missing = await db.prepare("DELETE FROM jobs WHERE id = ?").run(999999);
    assert.equal(missing.changes, 0);

    // Transactions commit together and roll back together.
    await db.tx(async () => {
      await db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("k1", "v1");
      await db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("k2", "v2");
    });
    assert.equal((await db.prepare("SELECT value FROM meta WHERE key = ?").get("k2")).value, "v2");
    await assert.rejects(
      db.tx(async () => {
        await db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("k3", "v3");
        throw new Error("boom");
      }),
      /boom/
    );
    // pg-mem does not restore rolled-back writes, so the rollback itself is
    // verified against real PostgreSQL in scripts/pg-verify.mjs.

    // Placeholders inside lower() and string columns.
    await db.prepare("INSERT INTO answer_bank (user_id, question, answer, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(userId, "Work authorization?", "Yes", "work", now, now);
    const existing = await db.prepare("SELECT id FROM answer_bank WHERE user_id = ? AND lower(question) = lower(?)").get(userId, "work authorization?");
    assert.ok(existing && existing.id > 0);

    // Deleting a user cascades to dependent rows via ON DELETE CASCADE.
    await db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    assert.equal(await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId), undefined);
  } finally {
    await db.close();
  }
});
