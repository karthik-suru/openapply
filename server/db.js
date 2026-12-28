// Persistence layer. PostgreSQL is used when DATABASE_URL is configured;
// otherwise OpenApply falls back to local SQLite via Node's built-in
// node:sqlite (zero-config default, used by tests and local development).
//
// Both backends expose the same tiny async store interface:
//   db.prepare(sql).get(...params)  -> row | undefined
//   db.prepare(sql).all(...params)  -> rows
//   db.prepare(sql).run(...params)  -> { changes, lastInsertRowid }
//   db.exec(sql)                    -> runs raw SQL (schema / multi-statement)
//   db.tx(async fn)                 -> runs fn inside a transaction
//   db.close()                      -> releases the connection / pool
// All application SQL is written in SQLite-compatible syntax; the Postgres
// adapter translates placeholders, LIKE and INSERT OR IGNORE, and appends
// RETURNING id to INSERTs so lastInsertRowid keeps working.
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = path.resolve(__dirname, "..", "data", "openapply.db");

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  headline TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  location TEXT DEFAULT '',
  linkedin TEXT DEFAULT '',
  website TEXT DEFAULT '',
  years_experience REAL DEFAULT 0,
  target_roles TEXT DEFAULT '[]',
  target_locations TEXT DEFAULT '[]',
  remote_only INTEGER DEFAULT 0,
  min_salary INTEGER DEFAULT 0,
  currency TEXT DEFAULT 'USD',
  skills TEXT DEFAULT '[]',
  summary TEXT DEFAULT '',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS resumes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  is_default INTEGER DEFAULT 0,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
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
  first_seen_at TEXT NOT NULL DEFAULT '',
  last_seen_at TEXT NOT NULL DEFAULT '',
  UNIQUE(source, external_id)
);
CREATE INDEX IF NOT EXISTS idx_jobs_posted ON jobs(posted_at);
CREATE INDEX IF NOT EXISTS idx_jobs_source ON jobs(source);
CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, job_id)
);
CREATE TABLE IF NOT EXISTS cover_letters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resume_id INTEGER,
  job_id INTEGER,
  title TEXT NOT NULL,
  tone TEXT DEFAULT 'professional',
  body TEXT NOT NULL,
  method TEXT DEFAULT 'local',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  resume_id INTEGER,
  cover_letter_id INTEGER,
  status TEXT NOT NULL DEFAULT 'ready',
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT
);
CREATE TABLE IF NOT EXISTS interview_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  job_id INTEGER,
  difficulty TEXT DEFAULT 'standard',
  questions TEXT NOT NULL,
  answers TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  ai_provider TEXT DEFAULT '',
  ai_model TEXT DEFAULT '',
  ai_api_key TEXT DEFAULT '',
  ai_base_url TEXT DEFAULT '',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS api_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS apply_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'review',
  daily_cap INTEGER NOT NULL DEFAULT 10,
  min_score INTEGER NOT NULL DEFAULT 70,
  include_cover_letter INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS answer_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'custom',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_answer_bank_user ON answer_bank(user_id);
CREATE TABLE IF NOT EXISTS apply_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER NOT NULL,
  job_id INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'review',
  status TEXT NOT NULL,
  site TEXT NOT NULL DEFAULT '',
  apply_url TEXT NOT NULL DEFAULT '',
  log TEXT NOT NULL DEFAULT '[]',
  fields TEXT NOT NULL DEFAULT '[]',
  unresolved TEXT NOT NULL DEFAULT '[]',
  confirmation TEXT NOT NULL DEFAULT '',
  receipt_file TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_apply_runs_user ON apply_runs(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_apply_runs_app ON apply_runs(application_id, id DESC);
`;

// The same schema in PostgreSQL dialect: identity primary keys, double
// precision floats. Flags stay INTEGER (0/1) so callers can treat both
// backends identically.
const POSTGRES_SCHEMA = SQLITE_SCHEMA.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/g, "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY")
  .replace(/\bREAL\b/g, "DOUBLE PRECISION");

// Tables whose `id` column is generated and can be returned after INSERT.
const TABLES_WITH_ID = new Set([
  "users", "resumes", "jobs", "cover_letters", "applications", "interview_sessions", "api_tokens", "answer_bank", "apply_runs",
]);

export function isPostgresUrl(url) {
  return /^postgres(ql)?:\/\//i.test(String(url || ""));
}

// Convert SQLite-flavoured SQL to PostgreSQL. Only touches syntax outside
// quoted literals / identifiers:
//   - `?` placeholders become `$1`, `$2`, ...
//   - `LIKE` becomes `ILIKE` (SQLite LIKE is case-insensitive for ASCII)
//   - `INSERT OR IGNORE INTO ...` becomes `INSERT INTO ... ON CONFLICT DO NOTHING`
export function translateSql(sql) {
  const text = String(sql);
  let out = "";
  let count = 0;
  let i = 0;
  const isWordChar = (c) => Boolean(c) && /[A-Za-z0-9_$]/.test(c);
  const copyQuoted = (quote) => {
    let j = i + 1;
    while (j < text.length) {
      if (text[j] === quote) {
        if (text[j + 1] === quote) {
          j += 2;
          continue;
        }
        return text.slice(i, j + 1);
      }
      j += 1;
    }
    return text.slice(i);
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === "'" || ch === '"') {
      const literal = copyQuoted(ch);
      out += literal;
      i += literal.length;
      continue;
    }
    if (ch === "?") {
      count += 1;
      out += `$${count}`;
      i += 1;
      continue;
    }
    if ((ch === "L" || ch === "l") && !isWordChar(text[i - 1]) && /^like\b/i.test(text.slice(i, i + 5)) && !isWordChar(text[i + 4])) {
      out += "ILIKE";
      i += 4;
      continue;
    }
    out += ch;
    i += 1;
  }
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO/i.test(out)) {
    out = out.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO/i, "INSERT INTO");
    const returning = /\bRETURNING\b/i.exec(out);
    if (returning) out = `${out.slice(0, returning.index)}ON CONFLICT DO NOTHING ${out.slice(returning.index)}`;
    else out = `${out.trimEnd()} ON CONFLICT DO NOTHING`;
  }
  return out;
}

function sqliteStore(sqlite) {
  return {
    kind: "sqlite",
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {
        async get(...params) {
          return stmt.get(...params);
        },
        async all(...params) {
          return stmt.all(...params);
        },
        async run(...params) {
          const res = stmt.run(...params);
          return { changes: Number(res.changes), lastInsertRowid: Number(res.lastInsertRowid) };
        },
      };
    },
    async exec(sql) {
      sqlite.exec(sql);
    },
    async tx(fn) {
      sqlite.exec("BEGIN");
      try {
        const result = await fn();
        sqlite.exec("COMMIT");
        return result;
      } catch (err) {
        try {
          sqlite.exec("ROLLBACK");
        } catch {
          /* ignore */
        }
        throw err;
      }
    },
    async close() {
      try {
        sqlite.close();
      } catch {
        /* ignore */
      }
    },
  };
}

function openSqlite(dbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(SQLITE_SCHEMA);
  // Lightweight migration for databases created before the admin flag of the
  // job lifecycle timestamp columns existed. CREATE TABLE IF NOT EXISTS does
  // not add columns to an existing table, so add them explicitly.
  const userColumns = sqlite.prepare("PRAGMA table_info(users)").all();
  if (!userColumns.some((col) => col.name === "is_admin")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0");
  }
  const jobColumns = sqlite.prepare("PRAGMA table_info(jobs)").all();
  if (!jobColumns.some((col) => col.name === "first_seen_at")) {
    sqlite.exec("ALTER TABLE jobs ADD COLUMN first_seen_at TEXT NOT NULL DEFAULT ''");
  }
  if (!jobColumns.some((col) => col.name === "last_seen_at")) {
    sqlite.exec("ALTER TABLE jobs ADD COLUMN last_seen_at TEXT NOT NULL DEFAULT ''");
  }
  return sqliteStore(sqlite);
}

function pgPoolOptions(connectionString) {
  // Managed providers (Neon, Supabase, Railway) hand out URLs with
  // `sslmode=require`, which pg treats as "encrypt but do not verify" in
  // libpq-compat mode. verify-full / verify-ca stay strict.
  let url = connectionString;
  if (/[?&]sslmode=(require|prefer|verify-ca)(&|$)/i.test(url) && !/[?&]uselibpqcompat=/i.test(url)) {
    url += (url.includes("?") ? "&" : "?") + "uselibpqcompat=true";
  }
  return {
    connectionString: url,
    max: Math.max(1, Number(process.env.PG_POOL_MAX) || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 20000,
  };
}

async function openPostgres(connectionString, pgModule, waitUntilReady = false) {
  const driver = pgModule || pg;
  // COUNT()/SUM() come back as bigint (int8) from Postgres; return numbers so
  // the API shapes match the SQLite backend.
  driver.types?.setTypeParser?.(20, (value) => Number.parseInt(value, 10));
  const pool = new driver.Pool(pgPoolOptions(connectionString));
  pool.on("error", (err) => console.warn("[db] idle Postgres client error:", err.message));
  const txContext = new AsyncLocalStorage();

  const query = (text, params) => {
    const txClient = txContext.getStore();
    return txClient ? txClient.query(text, params) : pool.query(text, params);
  };

  const store = {
    kind: "postgres",
    prepare(sql) {
      const translated = translateSql(sql);
      const insertMatch = /^\s*INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)/i.exec(translated);
      const needsReturning =
        insertMatch && !/\bRETURNING\b/i.test(translated) && TABLES_WITH_ID.has(insertMatch[1].toLowerCase());
      const runSql = needsReturning ? `${translated.trim().replace(/;\s*$/, "")} RETURNING id` : translated;
      return {
        async get(...params) {
          const res = await query(translated, params);
          return res.rows[0];
        },
        async all(...params) {
          const res = await query(translated, params);
          return res.rows;
        },
        async run(...params) {
          const res = await query(runSql, params);
          const inserted = res.rows && res.rows[0] && res.rows[0].id;
          return { changes: Number(res.rowCount ?? 0), lastInsertRowid: inserted === undefined ? 0 : Number(inserted) };
        },
      };
    },
    async exec(sql) {
      const statements = String(sql)
        .split(/;\s*(?:\r?\n|$)/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const statement of statements) {
        await query(statement);
      }
    },
    async tx(fn) {
      if (txContext.getStore()) return fn();
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await txContext.run(client, fn);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch {
          /* ignore */
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end().catch(() => {});
    },
  };

  await store.exec(POSTGRES_SCHEMA);
  // Lightweight migrations for databases created by an older release.
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin INTEGER NOT NULL DEFAULT 0");
  await query("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS first_seen_at TEXT NOT NULL DEFAULT ''");
  await query("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS last_seen_at TEXT NOT NULL DEFAULT ''");
  if (waitUntilReady) await query("SELECT 1");
  return store;
}

// Opens the configured store. Explicit dbPath (e.g. ":memory:" in tests)
// always means SQLite; otherwise DATABASE_URL selects PostgreSQL.
export async function openDb(dbPath, { databaseUrl, pgModule } = {}) {
  const explicit = dbPath === undefined || dbPath === null ? "" : String(dbPath);
  const url = databaseUrl || (explicit ? "" : process.env.DATABASE_URL || "");
  if (isPostgresUrl(url)) return openPostgres(url, pgModule);
  const file = explicit || process.env.OPENAPPLY_DB || DEFAULT_DB_PATH;
  return openSqlite(file);
}

export async function getMeta(db, key, fallback = null) {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
  return row ? row.value : fallback;
}

export async function setMeta(db, key, value) {
  await db.prepare(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, String(value));
}

export async function tx(db, fn) {
  return db.tx(fn);
}
