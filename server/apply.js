// Autonomous apply engine: fills employer ATS application forms in a real
// browser (Chrome/Edge via playwright-core) and, when explicitly allowed,
// submits them. Guardrails are structural:
//   - only allowlisted ATS hosts are opened (no arbitrary URLs)
//   - review mode never clicks Submit; auto mode only submits when every
//     required question is answered from the user's profile or Answer Bank
//   - CAPTCHAs are detected and handed back to the human, never bypassed
//   - a submission is only reported as "submitted" after the ATS shows a
//     confirmation; otherwise the run is "unverified" and nothing is faked
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./browser.js";
import { detectAts, classifyField, splitName, countryFromLocation, resumeHtml, coverLetterHtml, normalizeQuestion } from "./apply-lib.js";
import { sanitizeResumeData, emptyResumeData } from "./resume.js";
import { getApplicationDetail } from "./kit.js";
import { getApplySettings, listBank, submissionsToday, parseRun, getReceiptDir } from "./apply-store.js";
import { HttpError, nowISO } from "./util.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_RECEIPT_DIR = path.resolve(__dirname, "..", "data", "apply-shots");
const active = new Set();

export function receiptDir() {
  return getReceiptDir() || DEFAULT_RECEIPT_DIR;
}

const CONFIRM_RE = /(thank you for applying|thanks for applying|application (has been |was )?(successfully )?(submitted|received|sent)|we('ve| have) (successfully )?(received|got) (your|the) application|successfully applied|your application (has been|was) (submitted|received|sent)|we received your application|application submitted|submission (was )?successful)/i;

const NEXT_RE = /^(next|next step|continue|continue application|save (and )?continue|save & continue|proceed|review( application)?)$/i;
const APPLY_LINK_RE = /^(apply( for this job| now| today| online| here| for this position)?|start (your )?application|begin application|start application)$/i;

// ---------- In-page scanners (run inside the browser) ----------

function scanPage() {
  if (!window.__oaSeq) window.__oaSeq = 0;
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const textOf = (el) => clean(el ? el.innerText || el.textContent : "");
  const shown = (el) => {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const ownLabel = (el) => {
    const parts = [];
    if (el.labels && el.labels.length) for (const l of el.labels) parts.push(textOf(l));
    const al = el.getAttribute("aria-label");
    if (al) parts.push(al);
    const lb = el.getAttribute("aria-labelledby");
    if (lb) {
      for (const id of lb.split(/\s+/)) {
        const e = document.getElementById(id);
        if (e) parts.push(textOf(e));
      }
    }
    const uniq = [];
    for (const p of parts.map(clean).filter(Boolean)) {
      if (!uniq.includes(p)) uniq.push(p);
    }
    return clean(uniq.join(" "));
  };
  const rawLabel = (el) => {
    let raw = ownLabel(el);
    if (!raw) {
      const wrap = el.closest("[class*='field'], [class*='form-group'], [class*='question'], [class*='input-wrapper'], [data-testid*='field'], li");
      if (wrap && wrap !== document.body) {
        const clone = wrap.cloneNode(true);
        clone.querySelectorAll("input,textarea,select,button,option,script,style,ul,ol").forEach((n) => n.remove());
        const t = clean(clone.textContent);
        if (t && t.length <= 180) raw = t;
      }
    }
    return raw;
  };
  const tidy = (s) =>
    clean(
      String(s || "")
        .replace(/\*+/g, " ")
        .replace(/\((optional|required)\)/gi, " ")
        .replace(/\b(optional|required)\b\s*$/i, " ")
    );
  const requiredOf = (el, raw) => {
    if (el.required || el.getAttribute("aria-required") === "true") return true;
    if (/\*/.test(String(raw || ""))) return true;
    if (/\brequired\b/i.test(String(raw || ""))) return true;
    const wrap = el.closest("[class*='field'], [class*='form-group'], [class*='question'], [data-testid*='field'], fieldset, li");
    if (wrap) {
      for (const m of wrap.querySelectorAll(".required, [class*='required']")) {
        const t = clean(m.textContent);
        if (t === "*" || /^required$/i.test(t)) return true;
      }
    }
    return false;
  };
  const seq = () => `oa-${++window.__oaSeq}`;
  const out = [];
  const radioGroups = new Map();
  const controls = Array.from(document.querySelectorAll("input, textarea, select"));

  for (const el of controls) {
    const tag = el.tagName.toLowerCase();
    const type = tag === "input" ? (el.getAttribute("type") || "text").toLowerCase() : tag;
    if (tag === "input" && ["hidden", "submit", "button", "reset", "image", "password"].includes(type)) continue;
    if (el.disabled || el.readOnly) continue;
    const isFile = tag === "input" && type === "file";
    const visible = shown(el);

    if (tag === "input" && type === "radio") {
      const labelEl = (el.labels && el.labels[0]) || (el.closest("label") || null);
      if (!visible && !(labelEl && shown(labelEl))) continue;
      const name = el.name || "";
      const formIdx = el.form ? Array.from(document.forms).indexOf(el.form) : -1;
      const gkey = `${formIdx}::${name || "anonymous-" + (el.closest("fieldset") ? Array.from(document.querySelectorAll("fieldset")).indexOf(el.closest("fieldset")) : "x")}`;
      let g = radioGroups.get(gkey);
      if (!g) {
        let glabel = "";
        const fs = el.closest("fieldset");
        if (fs) {
          const lg = fs.querySelector("legend");
          if (lg) glabel = textOf(lg);
        }
        if (!glabel) {
          const rg = el.closest("[role='radiogroup']");
          if (rg) {
            glabel = clean(rg.getAttribute("aria-label") || "");
            const lb = rg.getAttribute("aria-labelledby");
            if (!glabel && lb) {
              const e = document.getElementById(lb.split(/\s+/)[0]);
              if (e) glabel = textOf(e);
            }
          }
        }
        if (!glabel && name) glabel = name.replace(/[_\-.\[\]]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
        g = { key: "", tag: "input", type: "radio", kind: "radio", role: "", label: tidy(glabel) || "Select an option", rawLabel: glabel, name, id: el.id || "", placeholder: "", autocomplete: "", required: Boolean(el.required), options: [] };
        radioGroups.set(gkey, g);
      }
      if (el.required || /\*/.test(String(ownLabel(el)))) g.required = true;
      const key = seq();
      el.setAttribute("data-oa-key", key);
      let olabel = tidy(ownLabel(el)) || clean(el.getAttribute("aria-label") || el.getAttribute("title") || "");
      if (!olabel && labelEl) olabel = tidy(textOf(labelEl));
      if (!olabel) olabel = clean(el.value || "");
      const opt = { key, label: olabel.slice(0, 140), value: el.value || "", viaLabel: false };
      if (!visible && labelEl) {
        labelEl.setAttribute("data-oa-lbl", key);
        opt.viaLabel = true;
      }
      g.options.push(opt);
      if (!g.key) g.key = key;
      continue;
    }

    const isCheck = tag === "input" && type === "checkbox";
    if (!isFile && !visible) {
      if (!isCheck) continue;
      const labelEl = (el.labels && el.labels[0]) || el.closest("label");
      if (!labelEl || !shown(labelEl)) continue;
    }
    const own = ownLabel(el);
    const raw = own || rawLabel(el);
    const key = seq();
    el.setAttribute("data-oa-key", key);
    const role = (el.getAttribute("role") || "").toLowerCase();

    if (isCheck) {
      const labelEl = (el.labels && el.labels[0]) || el.closest("label");
      const desc = {
        key, tag, type, kind: "checkbox", role: "",
        label: (tidy(raw) || clean(el.getAttribute("aria-label") || el.value || "")).slice(0, 220),
        rawLabel: String(raw || "").slice(0, 260), name: el.name || "", id: el.id || "", placeholder: "", autocomplete: "",
        required: Boolean(el.required) || /\*/.test(String(own || "")), viaLabel: false,
      };
      if (!visible && labelEl) {
        labelEl.setAttribute("data-oa-lbl", key);
        desc.viaLabel = true;
      }
      out.push(desc);
      continue;
    }

    if (isFile) {
      out.push({
        key, tag, type, kind: "file", role: "",
        label: (tidy(raw) || clean(el.getAttribute("aria-label") || "")).slice(0, 220),
        rawLabel: String(raw || "").slice(0, 260), name: el.name || "", id: el.id || "", placeholder: "", autocomplete: "",
        required: Boolean(el.required) || /\*/.test(String(raw || "")), multiple: Boolean(el.multiple),
      });
      continue;
    }

    let label = tidy(raw);
    if (!label) label = clean(el.getAttribute("placeholder") || "");
    const desc = {
      key, tag, type, kind: "field",
      role: role === "combobox" ? "combobox" : "",
      label: label.slice(0, 220), rawLabel: String(raw || "").slice(0, 260),
      name: el.name || "", id: el.id || "", placeholder: (el.getAttribute("placeholder") || "").slice(0, 140),
      autocomplete: el.getAttribute("autocomplete") || "",
      required: requiredOf(el, raw),
    };
    if (tag === "select") {
      desc.options = Array.from(el.options).map((o) => ({ value: o.value, label: clean(o.textContent).slice(0, 160) || o.value })).filter((o) => o.label || o.value);
    }
    out.push(desc);
  }
  for (const g of radioGroups.values()) out.push(g);
  return out;
}

function markButtons() {
  document.querySelectorAll("[data-oa-btn]").forEach((el) => el.removeAttribute("data-oa-btn"));
  let n = 0;
  const out = [];
  const seen = new Set();
  const nodes = document.querySelectorAll("button, input[type='submit'], input[type='button'], a, [role='button']");
  for (const el of nodes) {
    if (seen.has(el)) continue;
    seen.add(el);
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (tag === "a" && !el.getAttribute("href") && el.getAttribute("role") !== "button") continue;
    if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const raw = el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("title") || "";
    const text = String(raw).replace(/\s+/g, " ").trim();
    if (!text || text.length > 60) continue;
    const key = `oab-${++n}`;
    el.setAttribute("data-oa-btn", key);
    out.push({ key, text, tag, type, href: tag === "a" ? el.getAttribute("href") || "" : "" });
  }
  return out;
}

function hasCaptcha() {
  const sel = "iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile'], iframe[title*='captcha' i], iframe[title*='challenge' i], [class*='captcha' i], [id*='captcha' i]";
  for (const el of document.querySelectorAll(sel)) {
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    // Real challenge widgets are wide; the tiny reCAPTCHA badge is not a blocker.
    if (r.width >= 140 && r.height >= 45) return true;
    if (/challenge|captcha/i.test(el.textContent || "") && r.width > 2 && r.height > 2) return true;
  }
  return false;
}

function formProblems() {
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const invalid = [];
  for (const el of document.querySelectorAll("input, textarea, select")) {
    if (el.disabled || el.type === "hidden") continue;
    let bad = false;
    try {
      bad = typeof el.checkValidity === "function" && !el.checkValidity();
    } catch {
      bad = false;
    }
    if (!bad) continue;
    const st = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (st.display === "none" || r.width < 2) continue;
    let label = "";
    if (el.labels && el.labels[0]) label = clean(el.labels[0].innerText || el.labels[0].textContent);
    if (!label) label = clean(el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.name || el.id);
    invalid.push(`${label || "field"}: ${el.validationMessage || "invalid"}`.slice(0, 160));
  }
  const errors = [];
  for (const el of document.querySelectorAll("[role='alert'], [class*='error' i], [class*='invalid' i], [aria-live='assertive']")) {
    const st = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (st.display === "none" || st.visibility === "hidden" || r.width < 2) continue;
    const t = clean(el.innerText || el.textContent);
    if (t && t.length <= 240 && !/^\s*$/.test(t)) errors.push(t);
  }
  return { invalid: invalid.slice(0, 8), errors: Array.from(new Set(errors)).slice(0, 6) };
}

// ---------- Context & browser helpers ----------

export async function buildApplyContext(db, userId, application) {
  const user = (await db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(userId)) || {};
  const profileRow = (await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId)) || {};
  let skills = [];
  try {
    skills = JSON.parse(profileRow.skills || "[]");
  } catch {
    skills = [];
  }
  const base = application.resume?.data
    ? sanitizeResumeData(application.resume.data)
    : emptyResumeData({
        name: user.name, email: user.email, phone: profileRow.phone, location: profileRow.location,
        linkedin: profileRow.linkedin, website: profileRow.website, headline: profileRow.headline,
        summary: profileRow.summary, skills,
      });
  const fullName = base.contact.fullName || user.name || "";
  const { first, last } = splitName(fullName);
  const location = base.contact.location || profileRow.location || "";
  const settings = await getApplySettings(db, userId);
  return {
    profile: {
      fullName,
      firstName: first,
      lastName: last,
      email: base.contact.email || user.email || "",
      phone: base.contact.phone || profileRow.phone || "",
      location,
      country: countryFromLocation(location),
      linkedin: base.contact.linkedin || profileRow.linkedin || "",
      website: base.contact.website || profileRow.website || "",
      yearsExperience: Number(profileRow.years_experience || 0),
    },
    resumeData: base,
    resume: true,
    coverLetter: settings.includeCoverLetter && application.coverLetter?.body ? application.coverLetter.body : "",
    coverTitle: application.coverLetter?.title || "Cover letter",
    bank: await listBank(db, userId),
    useCoverLetter: settings.includeCoverLetter,
  };
}

function safeFileName(name) {
  return String(name || "candidate").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "candidate";
}

async function renderPdf(browser, html) {
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    return await page.pdf({ format: "A4", printBackground: true });
  } finally {
    await page.close().catch(() => {});
  }
}

async function bodyText(page) {
  try {
    return await page.evaluate(() => document.body?.innerText || "");
  } catch {
    return "";
  }
}

function cleanSnippet(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

function pickSubmit(buttons) {
  const BAD = /search|save|draft|back|cancel|delete|remove|upload|sign in|log in|login|add another|privacy|terms|filter|clear/i;
  const cands = buttons.filter((b) => !BAD.test(b.text) && !/^apply$/i.test(b.text));
  return (
    cands.find((b) => /^submit(\s+(my|your|the))?\s*(application|profile)?$/i.test(b.text)) ||
    cands.find((b) => /^(send|finish|complete)\s+(application|submission)$/i.test(b.text)) ||
    cands.find((b) => b.type === "submit" && /submit|apply|send/i.test(b.text)) ||
    cands.find((b) => /submit (application|my application|your application)/i.test(b.text)) ||
    null
  );
}

function pickNext(buttons) {
  return (
    buttons.find((b) => NEXT_RE.test(b.text.trim()) && b.type !== "submit-final") ||
    buttons.find((b) => /^(continue|next|proceed)( to| with)?( application| next step)?$/i.test(b.text.trim())) ||
    null
  );
}

async function findApplyLink(page) {
  const buttons = await page.evaluate(markButtons);
  return buttons.find((b) => APPLY_LINK_RE.test(b.text.trim()) && b.type !== "submit") || null;
}

async function clickMarked(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  await loc.click({ timeout: 6000 });
}

async function waitSettle(page, ms = 1200) {
  await page.waitForTimeout(ms);
  try {
    await page.waitForLoadState("networkidle", { timeout: 3500 });
  } catch {
    /* long-polling pages never go idle; that's fine */
  }
}

// Fill a combobox (react-select style): open, type, click the best option.
async function chooseCombobox(page, locator, answer) {
  const variants = [];
  const pushVariant = (v) => {
    const t = String(v || "").trim();
    if (t && !variants.includes(t)) variants.push(t);
  };
  pushVariant(answer);
  for (const part of String(answer || "").split(",")) pushVariant(part);
  if (variants.length > 1) variants.unshift(variants.pop());

  for (const variant of variants.slice(0, 4)) {
    try {
      await locator.scrollIntoViewIfNeeded();
      await locator.click({ timeout: 4000 });
      await locator.fill("");
      await locator.fill(variant).catch(() => {});
      await page.waitForTimeout(700);
      const options = page.locator("[role='option']:visible");
      const count = Math.min(await options.count(), 60);
      if (!count) continue;
      const norm = normalizeQuestion(variant);
      let bestIdx = -1;
      let bestScore = 0;
      const texts = [];
      for (let i = 0; i < count; i++) {
        const t = cleanSnippet(await options.nth(i).innerText().catch(() => ""));
        texts.push(t);
        const nt = normalizeQuestion(t);
        if (!nt) continue;
        let score = 0;
        if (nt === norm) score = 3;
        else if (nt.startsWith(norm) || norm.startsWith(nt)) score = 2;
        else if (nt.includes(norm) || norm.includes(nt.split(" ")[0] || "@@")) score = 1;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        await options.nth(bestIdx).click({ timeout: 4000 });
        await page.waitForTimeout(250);
        return texts[bestIdx].slice(0, 80);
      }
      await page.keyboard.press("Escape").catch(() => {});
    } catch {
      await page.keyboard.press("Escape").catch(() => {});
    }
  }
  return null;
}

// Fill one scanned control according to its plan. Returns { ok, preview } or throws.
async function executePlan(page, desc, plan, files) {
  const sel = `[data-oa-key="${desc.kind === "radio" ? plan.option?.key || desc.key : desc.key}"]`;
  if (plan.action === "fill") {
    const loc = page.locator(`[data-oa-key="${desc.key}"]`).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.fill(plan.value, { timeout: 5000 });
    return { ok: true, preview: String(plan.value).slice(0, 90) };
  }
  if (plan.action === "select") {
    const loc = page.locator(`[data-oa-key="${desc.key}"]`).first();
    await loc.selectOption(plan.value || plan.option?.value || "", { timeout: 5000 });
    return { ok: true, preview: plan.option?.label || plan.value };
  }
  if (plan.action === "radio") {
    if (plan.option.viaLabel) await clickMarked(page, `[data-oa-lbl="${plan.option.key}"]`);
    else await page.locator(`[data-oa-key="${plan.option.key}"]`).first().check({ timeout: 5000 });
    return { ok: true, preview: plan.option.label };
  }
  if (plan.action === "checkbox") {
    if (desc.viaLabel) await clickMarked(page, `[data-oa-lbl="${desc.key}"]`);
    else await page.locator(`[data-oa-key="${desc.key}"]`).first().check({ timeout: 5000 });
    return { ok: true, preview: "Yes" };
  }
  if (plan.action === "upload") {
    const file = files[plan.file];
    if (!file) throw new Error("File was not generated");
    await page.locator(`[data-oa-key="${desc.key}"]`).first().setInputFiles(file, { timeout: 8000 });
    return { ok: true, preview: file.name };
  }
  if (plan.action === "combobox") {
    const loc = page.locator(`[data-oa-key="${desc.key}"]`).first();
    const picked = await chooseCombobox(page, loc, plan.value);
    if (picked) return { ok: true, preview: picked };
    throw new Error(`Could not find a matching dropdown option for "${plan.value}"`);
  }
  throw new Error(`Unsupported action ${plan.action}`);
}

async function fillStep(page, fields, unresolved, ctx, files, log) {
  const descs = await page.evaluate(scanPage);
  let filled = 0;
  for (const desc of descs) {
    const plan = classifyField(desc, ctx);
    const label = (desc.label || desc.name || desc.placeholder || "field").slice(0, 120);
    if (plan.action === "skip") {
      fields.push({ label, kind: plan.kind, status: "skipped", required: Boolean(desc.required), reason: plan.reason || "" });
      continue;
    }
    if (plan.action === "unresolved") {
      fields.push({ label, kind: plan.kind, status: "unresolved", required: Boolean(desc.required), reason: plan.reason || "No answer available" });
      if (desc.required) unresolved.push({ label, question: desc.label || label, kind: plan.kind, reason: plan.reason || "No answer available" });
      else log.push(`Left "${label}" for you (${plan.reason || "no answer"})`);
      continue;
    }
    try {
      const res = await executePlan(page, desc, plan, files);
      filled += 1;
      fields.push({ label, kind: plan.kind, status: "filled", required: Boolean(desc.required), value: res.preview || "" });
      log.push(`Filled "${label}"${res.preview ? ` → ${res.preview}` : ""}`);
    } catch (err) {
      const msg = String(err?.message || err).split("\n")[0].slice(0, 160);
      if (desc.required) {
        fields.push({ label, kind: plan.kind, status: "unresolved", required: true, reason: `Could not fill: ${msg}` });
        unresolved.push({ label, question: desc.label || label, kind: plan.kind, reason: `Could not fill: ${msg}` });
      } else {
        fields.push({ label, kind: plan.kind, status: "failed", required: false, reason: msg });
      }
      log.push(`Could not fill "${label}": ${msg}`);
    }
  }
  return { count: descs.length, filled };
}

async function detectConfirmation(context, originalPage, preText) {
  const pre = preText.toLowerCase();
  const waitMs = Math.max(300, Number(process.env.OPENAPPLY_CONFIRM_TIMEOUT_MS || 16000));
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    for (const p of context.pages()) {
      let text = "";
      try {
        text = await p.evaluate(() => document.body?.innerText || "");
      } catch {
        continue;
      }
      const m = CONFIRM_RE.exec(text);
      if (m) {
        const snippet = cleanSnippet(text.slice(Math.max(0, (m.index || 0) - 60), (m.index || 0) + 160));
        const wasThereBefore = p === originalPage && pre.includes(m[0].toLowerCase());
        if (!wasThereBefore) {
          return { confirmed: true, text: snippet, url: p.url() };
        }
      }
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  return { confirmed: false, text: "", url: originalPage.url() };
}

// ---------- Main entry point ----------

export function isApplyRunning(userId) {
  return active.has(Number(userId));
}

export async function runApplication(db, userId, appId, opts = {}) {
  const { submit = false, auto = false, headless = process.env.OPENAPPLY_APPLY_HEADED === "1" ? false : true, testUrl = "", timeoutMs = 110000 } = opts;
  const uid = Number(userId);
  if (active.has(uid)) throw new HttpError(409, "An apply run is already in progress. Wait for it to finish, then try again.");

  const application = await getApplicationDetail(db, userId, appId);
  if (!application) throw new HttpError(404, "Application not found");
  if (["submitted", "interview", "offer"].includes(application.status)) {
    throw new HttpError(409, "This application is already marked as submitted. Change its status first if you need to re-apply.");
  }
  const settings = await getApplySettings(db, userId);
  const applyUrl = testUrl || application.job?.applyUrl || application.job?.url || "";
  const ats = detectAts(applyUrl, { allowLocal: Boolean(testUrl) || process.env.OPENAPPLY_ALLOW_LOCAL === "1" });
  const now = new Date();
  const startedAt = nowISO();

  if (auto && submit) {
    const used = await submissionsToday(db, userId, now);
    if (used >= settings.dailyCap) {
      throw new HttpError(429, `Daily auto-submit cap reached (${settings.dailyCap} applications today). Raise the cap in Auto-Apply settings or continue tomorrow.`);
    }
  }

  const ins = await db
    .prepare("INSERT INTO apply_runs (user_id, application_id, job_id, mode, status, site, apply_url, started_at) VALUES (?, ?, ?, ?, 'running', ?, ?, ?)")
    .run(uid, application.id, application.jobId, submit ? "auto" : "review", ats?.label || "", String(applyUrl).slice(0, 600), startedAt);
  const runId = Number(ins.lastInsertRowid);

  const log = [];
  const fields = [];
  const unresolved = [];
  const finish = async (status, extra = {}) => {
    const finishedAt = nowISO();
    await db.prepare(
      "UPDATE apply_runs SET status = ?, log = ?, fields = ?, unresolved = ?, confirmation = ?, receipt_file = ?, error = ?, finished_at = ? WHERE id = ?"
    ).run(status, JSON.stringify(log.slice(0, 200)), JSON.stringify(fields.slice(0, 200)), JSON.stringify(unresolved.slice(0, 50)), extra.confirmation || "", extra.receipt || "", extra.error || "", finishedAt, runId);
    if (status === "submitted" && application.status === "ready") {
      await db.prepare("UPDATE applications SET status = 'submitted', submitted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(finishedAt, finishedAt, application.id, uid);
    }
    return parseRun(await db.prepare("SELECT * FROM apply_runs WHERE id = ?").get(runId));
  };

  if (!ats) {
    log.push(`Apply link is not on a supported ATS host: ${applyUrl || "(none)"}`);
    return finish("unsupported", { error: "This job's apply link is not a supported employer ATS (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Breezy HR or Recruitee). Open the original posting and apply there." });
  }
  if (!ats.supported) {
    log.push(`${ats.label} is not automated.`);
    return finish("unsupported", { error: ats.note || "This ATS requires an account and manual application." });
  }

  active.add(uid);
  let browser;
  try {
    const ctx = await buildApplyContext(db, userId, application);
    if (!ctx.profile.email || !ctx.profile.fullName) {
      throw new HttpError(400, "Add your name and email to your profile before applying.");
    }
    log.push(`Opening ${ats.label} application: ${applyUrl}`);
    browser = await launchBrowser({ headless });
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(40000);

    // Build the resume / cover letter PDFs in the same browser.
    const base = safeFileName(ctx.profile.fullName);
    const files = {
      resume: { name: `${base}-Resume.pdf`, mimeType: "application/pdf", buffer: await renderPdf(browser, resumeHtml(ctx.resumeData)) },
    };
    if (ctx.coverLetter) {
      files.coverLetter = { name: `${base}-Cover-Letter.pdf`, mimeType: "application/pdf", buffer: await renderPdf(browser, coverLetterHtml(ctx.coverLetter, ctx.profile.fullName)) };
    }

    const work = (async () => {
      let status = "failed";
      let error = "";
      let confirmation = "";
      let receipt = "";
      const wantsSubmit = Boolean(submit);

      await page.goto(ats.url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await waitSettle(page);

      // If the landing page is just a posting with an Apply button, open the form.
      let pre = await page.evaluate(scanPage);
      if (pre.filter((d) => d.kind !== "checkbox").length < 2) {
        const link = await findApplyLink(page);
        if (link) {
          log.push(`Clicked "${link.text}" to open the application form`);
          await clickMarked(page, `[data-oa-btn="${link.key}"]`).catch(() => {});
          await waitSettle(page, 1600);
        }
      }

      const MAX_STEPS = 4;
      let captchaSeen = false;
      for (let step = 1; step <= MAX_STEPS; step++) {
        if (await page.evaluate(hasCaptcha).catch(() => false)) {
          captchaSeen = true;
          break;
        }
        const beforeUnresolved = unresolved.length;
        const { count, filled } = await fillStep(page, fields, unresolved, ctx, files, log);
        log.push(`Step ${step}: inspected ${count} field(s), filled ${filled}`);
        // Re-scan for buttons after filling (custom widgets may rerender).
        let buttons = await page.evaluate(markButtons);
        let submitBtn = pickSubmit(buttons);
        const nextBtn = pickNext(buttons);
        const requiredOpen = unresolved.slice(beforeUnresolved).length > 0 || unresolved.length > 0;

        // A landing page that appeared after filling: click "Apply".
        if (count < 2 && !submitBtn && !nextBtn) {
          const link = await findApplyLink(page);
          if (link) {
            log.push(`Clicked "${link.text}" to open the application form`);
            await clickMarked(page, `[data-oa-btn="${link.key}"]`).catch(() => {});
            await waitSettle(page, 1600);
            continue;
          }
        }

        if (!nextBtn && !submitBtn) {
          // Some forms only expose a submit input at the end.
          buttons = await page.evaluate(markButtons);
          submitBtn = pickSubmit(buttons);
        }

        if (wantsSubmit && submitBtn) {
          if (await page.evaluate(hasCaptcha).catch(() => false)) {
            captchaSeen = true;
            break;
          }
          if (requiredOpen) {
            status = "needs_input";
            error = `${unresolved.length} required question(s) need an answer before submitting. Answer them in the Answer Bank, then run again.`;
            log.push("Stopped before Submit: some required questions are unanswered.");
            break;
          }
          const problems = await page.evaluate(formProblems).catch(() => ({ invalid: [], errors: [] }));
          if (problems.invalid.length) {
            status = "needs_input";
            error = `The form is still incomplete: ${problems.invalid.join("; ")}`;
            log.push(`Stopped before Submit: ${error}`);
            break;
          }
          const preText = await bodyText(page);
          log.push(`Clicking "${submitBtn.text}" to submit the application`);
          await clickMarked(page, `[data-oa-btn="${submitBtn.key}"]`).catch(async () => {
            // Fallback: submit the form programmatically only via a real click on a requestSubmit-capable form.
            throw new Error("Submit button could not be clicked");
          });
          const conf = await detectConfirmation(context, page, preText);
          if (conf.confirmed) {
            status = "submitted";
            confirmation = conf.text;
            log.push(`Confirmation detected at ${conf.url}: "${conf.text}"`);
          } else {
            const after = await page.evaluate(formProblems).catch(() => ({ invalid: [], errors: [] }));
            status = "unverified";
            error =
              "The Submit button was clicked, but the site did not show a confirmation. Nothing has been marked as submitted — check your email and the employer's site before assuming it went through." +
              (after.invalid.length ? ` Form still reports: ${after.invalid.join("; ")}` : "") +
              (after.errors.length ? ` Site message: ${after.errors.join("; ")}` : "");
            log.push("No confirmation detected after clicking Submit.");
          }
          break;
        }

        if (wantsSubmit && !submitBtn && nextBtn) {
          log.push(`Clicked "${nextBtn.text}"`);
          await clickMarked(page, `[data-oa-btn="${nextBtn.key}"]`).catch((err) => {
            log.push(`Could not click "${nextBtn.text}": ${String(err?.message || err).split("\n")[0].slice(0, 120)}`);
          });
          await waitSettle(page, 1500);
          continue;
        }

        if (!wantsSubmit && nextBtn && !captchaSeen) {
          // Review mode: walk through steps and fill them, but never click Submit.
          log.push(`Clicked "${nextBtn.text}" (review mode never clicks Submit)`);
          await clickMarked(page, `[data-oa-btn="${nextBtn.key}"]`).catch((err) => {
            log.push(`Could not click "${nextBtn.text}": ${String(err?.message || err).split("\n")[0].slice(0, 120)}`);
          });
          await waitSettle(page, 1500);
          continue;
        }
        break;
      }

      if (captchaSeen && !wantsSubmit) {
        log.push("CAPTCHA detected on the form; it was not bypassed.");
      }

      if (status === "failed" && !error) {
        if (captchaSeen) {
          status = "needs_input";
          error = "A CAPTCHA is blocking this application. OpenApply never bypasses CAPTCHAs — open the apply page in your browser and finish it there.";
          log.push("Stopped: CAPTCHA present (not bypassed).");
        } else if (wantsSubmit) {
          status = "needs_input";
          error = unresolved.length
            ? `${unresolved.length} required question(s) need an answer before submitting.`
            : "Could not find a Submit button on the application form. Open the apply page to finish manually.";
          log.push(error);
        } else {
          status = unresolved.length > 0 ? "needs_input" : "filled";
          if (status === "filled") log.push("Form filled and left unsubmitted (review mode).");
          else {
            error = `${unresolved.length} required question(s) need an answer before this application can be submitted.`;
            log.push(error);
          }
        }
      }

      // Receipt / preview screenshot.
      try {
        const dir = receiptDir();
        fs.mkdirSync(dir, { recursive: true });
        const fileName = `run-${runId}.png`;
        const shotPages = context.pages();
        const shotPage = shotPages[shotPages.length - 1] || page;
        await shotPage.screenshot({ path: path.join(dir, fileName), fullPage: false });
        receipt = fileName;
      } catch (err) {
        log.push(`Screenshot failed: ${String(err?.message || err).split("\n")[0].slice(0, 100)}`);
      }

      return finish(status, { confirmation, receipt, error });
    })();

    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("Apply run timed out before the form finished."), { code: "APPLY_TIMEOUT" })), timeoutMs);
    });
    try {
      return await Promise.race([work, timeout]);
    } catch (err) {
      if (err?.code === "APPLY_TIMEOUT") {
        log.push("Run timed out.");
        return finish("failed", { error: "The apply run timed out. The ATS site may be slow or blocking automation — open the apply page and finish manually." });
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err instanceof HttpError ? err.message : "Apply run failed: " + String(err?.message || err).split("\n")[0].slice(0, 200);
    log.push(message);
    if (err instanceof HttpError && err.status < 500) {
      // Setup problems (missing profile data, etc.) are still recorded as a run.
      return finish("failed", { error: message });
    }
    return finish("failed", { error: message });
  } finally {
    active.delete(uid);
    if (browser) await browser.close().catch(() => {});
  }
}
