// Small shared helpers: errors, validation and JSON parsing.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const nowISO = () => new Date().toISOString();

export function parseJSON(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function requireString(value, name, { min = 1, max = 20000 } = {}) {
  if (typeof value !== "string") throw new HttpError(400, `${name} is required`);
  const v = value.trim();
  if (v.length < min) throw new HttpError(400, `${name} must be at least ${min} characters`);
  if (v.length > max) throw new HttpError(400, `${name} must be at most ${max} characters`);
  return v;
}

export function optionalString(value, name, { max = 20000 } = {}) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new HttpError(400, `${name} must be text`);
  const v = value.trim();
  if (v.length > max) throw new HttpError(400, `${name} must be at most ${max} characters`);
  return v;
}

export function toStringArray(value, { max = 60, eachMax = 80 } = {}) {
  let arr = value;
  if (typeof value === "string") arr = value.split(/[\n,;]+/);
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const v = item.trim().slice(0, eachMax);
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

export function toInt(value, fallback = 0, { min = -Infinity, max = Infinity } = {}) {
  const n = typeof value === "number" ? value : parseInt(String(value ?? "").replace(/[^0-9.-]/g, ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function toNumber(value, fallback = 0) {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : fallback;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function slugify(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function escapeLike(s) {
  return String(s).replace(/[%_\\]/g, "\\$&");
}
