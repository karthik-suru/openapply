// Display formatting helpers shared across pages.
import type { ApplicationStatus } from "./types";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function initials(name: string): string {
  const parts = String(name || "")
    .replace(/[^A-Za-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!parts.length) return "OA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function firstName(name: string): string {
  return String(name || "").trim().split(/\s+/)[0] || "there";
}

const CURRENCY_SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$", INR: "₹" };

export function formatMoney(value: number, currency = "USD"): string {
  const sym = CURRENCY_SYMBOLS[currency] || `${currency} `;
  if (value >= 1000) {
    const k = value / 1000;
    const digits = Number.isInteger(k) ? 0 : 1;
    return `${sym}${k.toFixed(digits)}k`;
  }
  return `${sym}${value.toLocaleString()}`;
}

export function formatSalary(min: number | null | undefined, max: number | null | undefined, currency = "USD"): string {
  const a = Number(min) || 0;
  const b = Number(max) || 0;
  if (!a && !b) return "";
  if (a && b) return a === b ? `${formatMoney(a, currency)}/yr` : `${formatMoney(a, currency)} – ${formatMoney(b, currency)}/yr`;
  return `${formatMoney(a || b, currency)}${a && !b ? "+" : ""}/yr`;
}

export function formatSalaryRange(min: number | null | undefined, max: number | null | undefined, currency = "USD"): string {
  const a = Number(min) || 0;
  const b = Number(max) || 0;
  if (!a && !b) return "";
  if (a && b) return a === b ? formatMoney(a, currency) : `${formatMoney(a, currency)} – ${formatMoney(b, currency)}`;
  return `${formatMoney(a || b, currency)}${a && !b ? "+" : ""}`;
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const diff = Date.now() - t;
  const future = diff < 0;
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  if (mins < 1) return future ? "in a moment" : "just now";
  if (mins < 60) return future ? `in ${mins}m` : `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return future ? `in ${hours}h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return future ? `in ${days}d` : `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function todayLong(): string {
  return new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export const STATUS_META: Record<ApplicationStatus, { label: string; tone: string; dot: string }> = {
  ready: { label: "Ready to send", tone: "violet", dot: "#5b5bd6" },
  submitted: { label: "Submitted", tone: "blue", dot: "#1d6fd6" },
  interview: { label: "Interview", tone: "amber", dot: "#c2740c" },
  offer: { label: "Offer", tone: "green", dot: "#12a150" },
  rejected: { label: "Rejected", tone: "red", dot: "#c62d3b" },
  withdrawn: { label: "Withdrawn", tone: "gray", dot: "#7b8296" },
};

export const STATUS_ORDER: ApplicationStatus[] = ["ready", "submitted", "interview", "offer", "rejected", "withdrawn"];

export const TONE_LABELS: Record<string, string> = {
  professional: "Professional",
  enthusiastic: "Enthusiastic",
  concise: "Concise",
  confident: "Confident",
};

export function scoreTone(score: number): "good" | "mid" | "low" {
  return score >= 75 ? "good" : score >= 55 ? "mid" : "low";
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFilename(s: string): string {
  return String(s || "openapply")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "openapply";
}
