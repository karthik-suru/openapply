// Local email/password auth, sessions and personal API tokens.
import crypto from "node:crypto";
import { HttpError, nowISO } from "./util.js";

export const SESSION_COOKIE = "openapply_session";
const SESSION_DAYS = 30;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const expected = Buffer.from(hash, "hex");
    const actual = crypto.scryptSync(password, salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

export async function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    sha256(token),
    userId,
    expires,
    nowISO()
  );
  return { token, expires };
}

export async function destroySession(db, token) {
  if (!token) return;
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

export function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function setSessionCookie(res, token) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_DAYS * 86400}`,
  ];
  if (process.env.NODE_ENV === "production" && process.env.COOKIE_INSECURE !== "1") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export async function createApiToken(db, userId, name) {
  const raw = "oa_" + crypto.randomBytes(24).toString("hex");
  const prefix = raw.slice(0, 11) + "…";
  await db.prepare("INSERT INTO api_tokens (user_id, name, token_hash, prefix, created_at) VALUES (?, ?, ?, ?, ?)").run(
    userId,
    name,
    sha256(raw),
    prefix,
    nowISO()
  );
  return raw;
}

function adminEmails() {
  return new Set(
    String(process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

// An administrator is either flagged in the database (is_admin = 1) or listed
// in the ADMIN_EMAILS environment variable (comma-separated).
export function isAdminEmail(email) {
  return adminEmails().has(String(email || "").trim().toLowerCase());
}

function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    is_admin: Boolean(row.is_admin) || isAdminEmail(row.email),
    created_at: row.created_at,
  };
}

// Resolves the current user from a session cookie, a Bearer session token, or a personal API token.
export function makeAuthMiddleware(db) {
  return async function attachUser(req, _res, next) {
    try {
      req.user = null;
      req.authMethod = null;
      const cookies = parseCookies(req);
      let sessionToken = cookies[SESSION_COOKIE] || null;
      const authHeader = req.headers.authorization || "";
      if (authHeader.startsWith("Bearer ")) {
        const bearer = authHeader.slice(7).trim();
        if (bearer.startsWith("oa_")) {
          const row = await db.prepare("SELECT * FROM api_tokens WHERE token_hash = ?").get(sha256(bearer));
          if (row) {
            const user = await db.prepare("SELECT * FROM users WHERE id = ?").get(row.user_id);
            if (user) {
              req.user = publicUser(user);
              req.authMethod = "api_token";
              await db.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").run(nowISO(), row.id);
              return next();
            }
          }
          return next();
        }
        if (bearer) sessionToken = bearer;
      }
      if (sessionToken) {
        const sess = await db.prepare("SELECT * FROM sessions WHERE token_hash = ?").get(sha256(sessionToken));
        if (sess && new Date(sess.expires_at).getTime() > Date.now()) {
          const user = await db.prepare("SELECT * FROM users WHERE id = ?").get(sess.user_id);
          if (user) {
            req.user = publicUser(user);
            req.authMethod = "session";
          }
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, "Please sign in to continue"));
  next();
}

export function publicUserObject(row) {
  return publicUser(row);
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, "Please sign in to continue"));
  if (!req.user.is_admin) return next(new HttpError(403, "Administrator access required"));
  next();
}