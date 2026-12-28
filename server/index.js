import "dotenv/config";
import { createApp } from "./app.js";
import { ensureDemoUser } from "./seed.js";
import { refreshJobs } from "./jobs.js";

const PORT = Number(process.env.PORT) || 8787;
const { app, db } = await createApp();
try {
  const row = await db.prepare("SELECT COUNT(*) AS count FROM users").get();
  // Only seed the demo account on a brand-new database. Once any account
  // exists, restarting the server must not resurrect a deleted demo user.
  if (Number(row?.count || 0) === 0) await ensureDemoUser(db);
} catch (err) {
  console.warn("[seed] demo user setup failed:", err.message);
}

const server = app.listen(PORT, () => {
  console.log(`\n  OpenApply is running → http://localhost:${PORT}`);
  console.log(`  Storage: ${db.kind === "postgres" ? "PostgreSQL (DATABASE_URL)" : "SQLite (local file)"}`);
  console.log(`  Demo account: demo@openapply.local / demo1234 ("Try the demo" on the sign-in page)\n`);
  if (process.env.OPENAPPLY_OFFLINE !== "1") {
    refreshJobs(db).catch((err) => console.warn("[jobs] initial refresh failed:", err.message));
  } else {
    console.log("  OPENAPPLY_OFFLINE=1 — using bundled sample jobs only.\n");
  }
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Set PORT in .env to a free port.`);
    process.exit(1);
  }
  throw err;
});

function shutdown() {
  server.close(() => {
    Promise.resolve()
      .then(() => db.close())
      .catch(() => {})
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
