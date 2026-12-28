import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";
import { makeAuthMiddleware } from "./auth.js";
import { accountRoutes } from "./routes/account.js";
import { jobRoutes } from "./routes/jobs.js";
import { resumeRoutes } from "./routes/resumes.js";
import { coverRoutes } from "./routes/cover.js";
import { applicationRoutes } from "./routes/applications.js";
import { practiceRoutes } from "./routes/practice.js";
import { adminRoutes } from "./routes/admin.js";
import { applyRoutes } from "./routes/apply.js";
import { HttpError } from "./util.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "..", "dist");

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "script-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Creates the Express app and opens its storage backend (PostgreSQL when
// DATABASE_URL is set, otherwise SQLite at dbPath / OPENAPPLY_DB).
export async function createApp({ dbPath, databaseUrl } = {}) {
  const db = await openDb(dbPath, { databaseUrl });
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.set("db", db);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (!req.path.startsWith("/api")) res.setHeader("Content-Security-Policy", CSP);
    next();
  });

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, name: "OpenApply", version: "1.0.0", time: new Date().toISOString() });
  });

  app.use(makeAuthMiddleware(db));
  app.use(accountRoutes(db));
  app.use(jobRoutes(db));
  app.use(resumeRoutes(db));
  app.use(coverRoutes(db));
  app.use(applicationRoutes(db));
  app.use(practiceRoutes(db));
  app.use(applyRoutes(db));
  app.use("/api/admin", adminRoutes);

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "API route not found")));

  // Serve the built single-page app when dist/ exists (npm run build).
  const indexHtml = path.join(DIST_DIR, "index.html");
  if (fs.existsSync(indexHtml)) {
    app.use(
      express.static(DIST_DIR, {
        index: false,
        maxAge: "1h",
        setHeaders(res, filePath) {
          const rel = path.relative(DIST_DIR, filePath).split(path.sep).join("/");
          if (rel === "sw.js" || rel === "manifest.json" || rel.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache");
          } else if (rel.startsWith("assets/")) {
            // Vite emits content-hashed filenames, so these can be cached forever.
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      })
    );
  }
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    if (!fs.existsSync(indexHtml)) {
      return res.status(503).type("text/plain").send("OpenApply API is running, but the web app is not built yet. Run `npm run build` (or `npm run dev` for the dev server) and reload.");
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexHtml);
  });

  // Central error handler: never leak stack traces to clients.
  app.use((err, req, res, _next) => {
    if (res.headersSent) return;
    let status = Number(err?.status || err?.statusCode) || 500;
    let message = err?.message || "Something went wrong";
    if (err?.type === "entity.too.large") {
      status = 413;
      message = "Request body is too large";
    } else if (err instanceof SyntaxError && status === 400) {
      message = "Invalid JSON body";
    }
    if (status >= 500) {
      console.error("[error]", req.method, req.path, err);
      message = "Something went wrong on the server. Please try again.";
    }
    res.status(status).json({ error: message });
  });

  return { app, db };
}
