// Pure logic for the autonomous apply engine: ATS detection, field
// classification, answer-bank matching and resume PDF markup. No browser or
// database access here so every rule is unit-testable.

// ---------- ATS detection & URL allowlist ----------

const ATS_RULES = [
  { id: "greenhouse", label: "Greenhouse", hosts: ["boards.greenhouse.io", "job-boards.greenhouse.io", "boards.eu.greenhouse.io", "job-boards.eu.greenhouse.io"], submit: true },
  { id: "lever", label: "Lever", hosts: ["jobs.lever.co", "jobs.eu.lever.co"], submit: true },
  { id: "ashby", label: "Ashby", hosts: ["jobs.ashbyhq.com"], submit: true },
  { id: "workable", label: "Workable", hosts: ["apply.workable.com"], submit: true },
  { id: "smartrecruiters", label: "SmartRecruiters", hosts: ["jobs.smartrecruiters.com"], submit: true },
  { id: "breezy", label: "Breezy HR", suffix: ".breezy.hr", submit: true },
  { id: "recruitee", label: "Recruitee", suffix: ".recruitee.com", submit: true },
  { id: "workday", label: "Workday", suffix: ".myworkdayjobs.com", submit: false, note: "Workday requires creating an account and signing in. Open this job and apply manually." },
  { id: "icims", label: "iCIMS", suffix: ".icims.com", submit: false, note: "iCIMS requires an account. Open this job and apply manually." },
];

export const ATS_INFO = ATS_RULES.map((r) => ({
  id: r.id, label: r.label, supported: r.submit, note: r.note || "",
  hosts: r.hosts || [`*${r.suffix}`],
}));

// Returns { id, label, supported, submit, note, url } or null when the URL is
// not a known ATS host (we never navigate the apply browser to arbitrary sites).
export function detectAts(rawUrl, { allowLocal = false } = {}) {
  let u;
  try {
    u = new URL(String(rawUrl || ""));
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  if (allowLocal && (host === "127.0.0.1" || host === "localhost")) {
    return { id: "test", label: "Local test form", supported: true, submit: true, note: "", url: u.toString() };
  }
  for (const rule of ATS_RULES) {
    const match = (rule.hosts || []).includes(host) || (rule.suffix && host.endsWith(rule.suffix));
    if (match) {
      return { id: rule.id, label: rule.label, supported: true, submit: rule.submit, note: rule.note || "", url: u.toString() };
    }
  }
  return null;
}

// ---------- Answer bank matching ----------

const BANK_STOPWORDS = new Set([
  "what", "is", "are", "your", "the", "a", "an", "of", "to", "in", "for", "and", "or", "do", "does", "did",
  "you", "how", "why", "with", "on", "at", "be", "have", "has", "if", "this", "that", "it", "we", "our", "us",
  "please", "describe", "tell", "about", "would", "will", "can", "could", "should", "as", "by", "from", "was", "were",
]);

export function normalizeQuestion(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(please|kindly)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bankTokens(normalized) {
  return normalized.split(" ").filter((t) => t && !BANK_STOPWORDS.has(t));
}

// Returns 0..1 similarity between a form question and a saved bank question.
export function questionSimilarity(a, b) {
  const na = normalizeQuestion(a);
  const nb = normalizeQuestion(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = bankTokens(na);
  const tb = bankTokens(nb);
  if (!ta.length || !tb.length) return 0;
  const setA = new Set(ta);
  const setB = new Set(tb);
  let shared = 0;
  for (const t of setA) if (setB.has(t)) shared += 1;
  const union = setA.size + setB.size - shared;
  const jaccard = shared / union;
  const containment = shared / Math.min(setA.size, setB.size);
  if (shared >= 2 && containment >= 0.85) return Math.max(jaccard, containment * 0.95);
  if (setA.size === 1 && setB.size === 1 && shared === 1) return 0.9;
  return jaccard;
}

export function matchBank(question, bank, threshold = 0.8) {
  let best = null;
  let bestScore = 0;
  for (const entry of bank || []) {
    const score = questionSimilarity(question, entry.question);
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return best && bestScore >= threshold ? { entry: best, score: Number(bestScore.toFixed(2)) } : null;
}

const YES_RE = /^(yes|y|true|i agree|agree|i consent|consent|i acknowledge|acknowledge|i accept|accept|i confirm|confirm|ok|okay)$/i;
const NO_RE = /^(no|n|false|i do not agree|do not agree|decline|i do not consent|no thanks)$/i;

export function bankBoolean(answer) {
  const a = String(answer || "").trim();
  if (YES_RE.test(a)) return true;
  if (NO_RE.test(a)) return false;
  return null;
}

// ---------- Field classification ----------

const DEMOGRAPHIC_RE = /\b(gender|gender identity|race|racial|ethnicity|ethnic|veteran|disability|disabled|pronouns?|sexual orientation|lgbtq?|date of birth|birth ?date|\bdob\b|marital status|religion|national origin|genetic information|age)\b/i;

const RESUME_RE = /\b(resume|resumes|cv|r[ée]sum[ée]|curriculum vitae)\b/i;

function attrWords(s) {
  return String(s || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.\[\]0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function ensureUrl(v, prefix) {
  const s = String(v || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s)) return `https://${s}`;
  return prefix ? `${prefix}${s.replace(/^\/+/, "")}` : s;
}

export function splitName(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0], last: "" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

const US_STATE_CODES = new Set(["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC", "PR"]);

const COUNTRY_ALIASES = {
  us: "United States", usa: "United States", "u.s.": "United States", "u.s.a.": "United States",
  "united states": "United States", "united states of america": "United States",
  uk: "United Kingdom", "u.k.": "United Kingdom", "united kingdom": "United Kingdom", "great britain": "United Kingdom", england: "United Kingdom",
  uae: "United Arab Emirates", "united arab emirates": "United Arab Emirates",
  canada: "Canada", india: "India", germany: "Germany", france: "France", spain: "Spain", portugal: "Portugal",
  netherlands: "Netherlands", ireland: "Ireland", poland: "Poland", sweden: "Sweden", norway: "Norway",
  denmark: "Denmark", finland: "Finland", switzerland: "Switzerland", austria: "Austria", belgium: "Belgium",
  italy: "Italy", australia: "Australia", "new zealand": "New Zealand", singapore: "Singapore", japan: "Japan",
  "south korea": "South Korea", korea: "South Korea", china: "China", "hong kong": "Hong Kong", taiwan: "Taiwan",
  brazil: "Brazil", mexico: "Mexico", argentina: "Argentina", colombia: "Colombia", chile: "Chile", peru: "Peru",
  israel: "Israel", turkey: "Turkey", "türkiye": "Turkey", egypt: "Egypt", nigeria: "Nigeria", kenya: "Kenya",
  "south africa": "South Africa", ghana: "Ghana", philippines: "Philippines", indonesia: "Indonesia",
  malaysia: "Malaysia", thailand: "Thailand", vietnam: "Vietnam", pakistan: "Pakistan", bangladesh: "Bangladesh",
  "czech republic": "Czech Republic", czechia: "Czech Republic", romania: "Romania", greece: "Greece",
  "saudi arabia": "Saudi Arabia", "costa rica": "Costa Rica", ukraine: "Ukraine", hungary: "Hungary",
};

// Best-effort country name from a free-text location like "Austin, TX" or "Berlin, Germany".
// Returns "" when it cannot tell (the field then needs an Answer Bank entry).
export function countryFromLocation(location) {
  const raw = String(location || "").trim();
  if (!raw) return "";
  const paren = /\(([^)]+)\)\s*$/.exec(raw);
  if (paren) {
    const p = COUNTRY_ALIASES[paren[1].trim().toLowerCase()];
    if (p) return p;
  }
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return "";
  const last = parts[parts.length - 1];
  if (US_STATE_CODES.has(last.toUpperCase())) return "United States";
  const alias = COUNTRY_ALIASES[last.toLowerCase()];
  if (alias) return alias;
  if (parts.length >= 2 && /^[A-Za-z .]+$/.test(last)) {
    // Looks like a full country name (e.g. "Lisbon, Portugal") — only accept known names.
    return "";
  }
  return "";
}

function builtinFor(field, ctx) {
  const label = field.label || "";
  const hint = `${field.placeholder || ""} ${field.hint || ""}`;
  const nameWords = attrWords(field.name);
  const idWords = attrWords(field.id);
  const ac = String(field.autocomplete || "").toLowerCase();
  const all = `${label} ${hint} ${nameWords} ${idWords}`.toLowerCase();
  const p = ctx.profile || {};
  const none = (kind, reason) => ({ kind, value: "", missing: reason });
  const val = (kind, value) => ({ kind, value: String(value || "") });

  // 1. Identity / contact shortcuts from the autocomplete attribute.
  if (ac === "email" || field.type === "email") return p.email ? val("email", p.email) : none("email", "Add your email to your profile");
  if (ac === "tel" || field.type === "tel") return p.phone ? val("phone", p.phone) : none("phone", "Add your phone number to your profile");
  if (ac === "given-name") return p.firstName ? val("firstName", p.firstName) : none("firstName", "Add your name to your profile");
  if (ac === "family-name") return p.lastName ? val("lastName", p.lastName) : none("lastName", "Add your name to your profile");
  if (ac === "name") return p.fullName ? val("fullName", p.fullName) : none("fullName", "Add your name to your profile");
  if (ac === "url") return p.website ? val("website", ensureUrl(p.website)) : none("website", "Add your website/portfolio to your profile");
  if (ac === "address-level2" || ac === "address-level1") return p.location ? val("location", p.location) : none("location", "Add your location to your profile");
  if (ac === "country" || ac === "country-name") return p.country ? val("country", p.country) : none("country", "Add your location to your profile");

  // 2. Never auto-fill voluntary demographic / equal-opportunity questions.
  if (DEMOGRAPHIC_RE.test(label)) return { kind: "demographic", skip: true };

  // 3. Cover letter text.
  if (field.tag === "textarea" && /\bcover\s*letter\b/.test(all)) {
    return ctx.coverLetter ? val("coverLetter", ctx.coverLetter) : none("coverLetter", "No cover letter attached to this application");
  }

  // 4. Standard contact fields by label / name / id.
  const lcLabel = label.toLowerCase();
  if (/linkedin/.test(all)) return p.linkedin ? val("linkedin", ensureUrl(p.linkedin, "https://linkedin.com/in/")) : none("linkedin", "Add your LinkedIn URL to your profile");
  if (/github|gitlab/.test(all)) {
    // Only auto-fill when the field clearly refers to a profile URL (e.g. "GitHub profile URL").
    // "GitHub username" or similar custom fields should not be auto-filled.
    const isUrlField = /profile|url/.test(all) || field.autocomplete === "url";
    if (isUrlField && p.website) return { kind: "website", value: ensureUrl(p.website) };
    if (isUrlField && !p.website) return { kind: "website", missing: "Add your website/portfolio to your profile" };
    // Fall through: treat as a custom field; will be handled by answer bank or left blank
  }
  if (/\b(portfolio|personal (web)?site|website|homepage|blog)\b/.test(all)) return p.website ? val("website", ensureUrl(p.website)) : none("website", "Add your website/portfolio to your profile");

  if (/\b(first|given|fore)\s?name\b/.test(all) || /\bfirst name\b/.test(nameWords)) {
    return p.firstName ? val("firstName", p.firstName) : none("firstName", "Add your name to your profile");
  }
  if (/\b(last|family|sur)\s?name\b/.test(all) || /\blast name\b/.test(nameWords)) {
    return p.lastName ? val("lastName", p.lastName) : none("lastName", "Add your name to your profile");
  }
  if (/\bpreferred (first )?name\b/.test(all)) return p.firstName ? val("firstName", p.firstName) : none("firstName", "Add your name to your profile");
  if (/^\s*full\s*name\b/.test(lcLabel) || /^(full\s*)?name$/.test(nameWords) || /^(full\s*)?name$/.test(idWords) || /\byour\s+name\b/.test(lcLabel)) {
    return p.fullName ? val("fullName", p.fullName) : none("fullName", "Add your name to your profile");
  }

  if (/\be[\s-]?mail\b/.test(all)) return p.email ? val("email", p.email) : none("email", "Add your email to your profile");
  if (/\b(phone|mobile|telephone|contact number|cell)\b/.test(all)) return p.phone ? val("phone", p.phone) : none("phone", "Add your phone number to your profile");

  if (/\byears?\b.*\bexperience\b|\bexperience\b.*\b(years?|yrs?)\b/.test(all)) {
    const yrs = Number(p.yearsExperience || 0);
    return yrs > 0 ? val("yearsExperience", String(yrs)) : none("yearsExperience", "Add your years of experience to your profile");
  }

  if (/\bcountry\b|\bnation\b/.test(all) && !/citizen|authoriz|sponsor|visa/.test(all)) {
    return p.country ? val("country", p.country) : none("country", "Add your location to your profile");
  }
  if (/\b(city|location|town|where are you (based|located)|current location|address)\b/.test(all) && !/relocat|preferred|office|job location|work location|which|applying|country|citizen|authoriz|visa|sponsor|time ?zone/.test(all)) {
    return p.location ? val("location", p.location) : none("location", "Add your location to your profile");
  }
  return null;
}

function pickOption(options, answer) {
  const ans = normalizeQuestion(answer);
  if (!ans) return null;
  const opts = options || [];
  let hit = opts.find((o) => normalizeQuestion(o.label) === ans || normalizeQuestion(o.value) === ans);
  if (hit) return hit;
  const boolAns = bankBoolean(answer);
  if (boolAns !== null) {
    hit = opts.find((o) => bankBoolean(o.label) === boolAns || bankBoolean(o.value) === boolAns);
    if (hit) return hit;
  }
  hit = opts.find((o) => {
    const l = normalizeQuestion(o.label);
    return l && (l.includes(ans) || (ans.length > 3 && ans.includes(l)));
  });
  return hit || null;
}

// Classify one scanned control. Returns a plan:
//   { action: "fill"|"select"|"radio"|"checkbox"|"upload"|"combobox"|"skip"|"unresolved", kind, value?, option?, reason? }
export function classifyField(field, ctx = {}) {
  const bank = ctx.bank || [];
  const p = ctx.profile || {};
  const required = Boolean(field.required);

  // File uploads
  if (field.tag === "input" && field.type === "file" && !field.multiple) {
    const label = field.label || "";
    if (RESUME_RE.test(label)) {
      return ctx.resume ? { action: "upload", kind: "resume", file: "resume" } : { action: "unresolved", kind: "resume", reason: "No resume data to build a PDF from" };
    }
    if (/\bcover\s*letter\b/.test(label)) {
      return ctx.coverLetter ? { action: "upload", kind: "coverLetterFile", file: "coverLetter" } : { action: "unresolved", kind: "coverLetter", reason: "No cover letter attached to this application" };
    }
    return required
      ? { action: "unresolved", kind: "file", reason: `Required upload "${label || "file"}" is not supported automatically` }
      : { action: "skip", kind: "file", reason: "Optional upload left empty" };
  }
  if (field.tag === "input" && field.type === "file" && field.multiple) {
    return { action: "skip", kind: "file", reason: "Optional multi-file upload left empty" };
  }

  // Built-in standard fields first (unambiguous identity/contact data).
  const builtin = builtinFor(field, ctx);
  // A missing profile value is not fatal yet: the user's Answer Bank may have
  // an explicit answer for this exact question (e.g. Country).
  let builtinMissing = null;
  if (builtin) {
    if (builtin.skip) {
      return { action: "skip", kind: "demographic", reason: "Voluntary demographic question left for you to answer" };
    }
    if (!builtin.value) builtinMissing = builtin;
  }
  if (builtin && builtin.value) {
    const value = builtin.value;
    if (field.tag === "select") {
      const opt = pickOption(field.options, value);
      return opt
        ? { action: "select", kind: builtin.kind, value: opt.value, option: opt }
        : { action: "unresolved", kind: builtin.kind, reason: `"${value}" is not an option in the ${field.label || "select"} dropdown` };
    }
    if (builtin.kind === "country" || builtin.kind === "location") {
      if (field.role === "combobox" || field.tag === "select") {
        return { action: "combobox", kind: builtin.kind, value, reason: "" };
      }
    }
    if (field.type === "number") {
      const n = Number(String(value).replace(/[^\d.]/g, ""));
      if (!Number.isFinite(n)) return { action: "unresolved", kind: builtin.kind, reason: "Value is not a number" };
      return { action: "fill", kind: builtin.kind, value: String(n) };
    }
    return { action: "fill", kind: builtin.kind, value };
  }

  // Answer bank lookup (everything else: custom questions, work auth, salary…).
  const questionText = field.kind === "radio" || field.kind === "checkbox-group" ? field.label : field.label || field.placeholder || "";
  const hit = matchBank(questionText, bank);
  if (hit) {
    const answer = hit.entry.answer;
    if (field.kind === "radio") {
      const opt = pickOption(field.options, answer);
      return opt
        ? { action: "radio", kind: "custom", value: answer, option: opt, bankId: hit.entry.id }
        : required
          ? { action: "unresolved", kind: "custom", reason: `Answer "${answer}" does not match any option for "${field.label}"` }
          : { action: "skip", kind: "custom", reason: "Saved answer does not match the options" };
    }
    if (field.tag === "select") {
      const opt = pickOption(field.options, answer);
      return opt
        ? { action: "select", kind: "custom", value: opt.value, option: opt, bankId: hit.entry.id }
        : required
          ? { action: "unresolved", kind: "custom", reason: `Answer "${answer}" does not match any option for "${field.label}"` }
          : { action: "skip", kind: "custom", reason: "Saved answer does not match the options" };
    }
    if (field.kind === "checkbox") {
      const b = bankBoolean(answer);
      if (b === true) return { action: "checkbox", kind: "custom", value: "yes", bankId: hit.entry.id };
      if (b === false) return { action: "skip", kind: "custom", reason: "Your saved answer is No" };
      return { action: "skip", kind: "custom", reason: "Checkbox answer should be Yes/No in your Answer Bank" };
    }
    if (field.role === "combobox") return { action: "combobox", kind: "custom", value: answer, bankId: hit.entry.id };
    return { action: "fill", kind: "custom", value: answer, bankId: hit.entry.id };
  }

  // Attach the tailored cover letter to "why this role" style textareas.
  if (field.tag === "textarea" && ctx.useCoverLetter !== false && ctx.coverLetter) {
    if (/\b(why|motivat|interest|cover|additional|anything else|tell us|note)\b/i.test(field.label || "")) {
      return { action: "fill", kind: "coverLetter", value: ctx.coverLetter };
    }
  }

  // Checkbox groups / radios without an explicit answer are never guessed.
  if (field.kind === "radio") {
    return required
      ? { action: "unresolved", kind: "custom", reason: `Needs your answer: "${field.label}"` }
      : { action: "skip", kind: "custom", reason: "Optional question left blank" };
  }
  if (field.kind === "checkbox") {
    const consent = /\b(agree|consent|acknowledg|terms|privacy|policy|certif|confirm|accurate|true|arbitration|opt.?in|newsletter|marketing)\b/i.test(field.label || "");
    if (required) {
      return { action: "unresolved", kind: "custom", reason: `Needs your confirmation: "${field.label}" (add a Yes/No answer in your Answer Bank to let OpenApply handle it)` };
    }
    return { action: "skip", kind: "custom", reason: consent ? "Optional consent left unchecked" : "Optional checkbox left unchecked" };
  }

  if (builtinMissing) {
    return required
      ? { action: "unresolved", kind: builtinMissing.kind, reason: builtinMissing.missing || "Missing profile data" }
      : { action: "skip", kind: builtinMissing.kind, reason: builtinMissing.missing || "Missing profile data" };
  }

  if (required) {
    return { action: "unresolved", kind: "custom", reason: `No answer in your Answer Bank for: "${field.label || field.placeholder || field.name || "required field"}"` };
  }
  return { action: "skip", kind: "custom", reason: "Optional field left blank" };
}

// ---------- Resume PDF markup ----------

export function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function resumeHtml(data) {
  const c = data?.contact || {};
  const contact = [c.email, c.phone, c.location, c.linkedin, c.website].filter(Boolean).map(escHtml).join(" &nbsp;|&nbsp; ");
  const exp = (data?.experience || [])
    .map(
      (e) => `<div class="item">
        <div class="row"><strong>${escHtml(e.title || "")}</strong><span>${escHtml([e.start, e.current ? "Present" : e.end].filter(Boolean).join(" – "))}</span></div>
        <div class="sub">${escHtml([e.company, e.location].filter(Boolean).join(", "))}</div>
        ${Array.isArray(e.bullets) && e.bullets.length ? `<ul>${e.bullets.filter(Boolean).map((b) => `<li>${escHtml(b)}</li>`).join("")}</ul>` : ""}
      </div>`
    )
    .join("");
  const edu = (data?.education || [])
    .filter((e) => e.school || e.degree)
    .map(
      (e) => `<div class="item">
        <div class="row"><strong>${escHtml([e.degree, e.field].filter(Boolean).join(", "))}</strong><span>${escHtml([e.start, e.end].filter(Boolean).join(" – "))}</span></div>
        <div class="sub">${escHtml(e.school || "")}${e.details ? ` — ${escHtml(e.details)}` : ""}</div>
      </div>`
    )
    .join("");
  const projects = (data?.projects || [])
    .map(
      (p) => `<div class="item"><div class="row"><strong>${escHtml(p.name || "")}</strong>${p.link ? `<span>${escHtml(p.link)}</span>` : ""}</div>${
        p.description ? `<div class="sub">${escHtml(p.description)}</div>` : ""
      }</div>`
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(c.fullName || "Resume")}</title><style>
    @page { size: A4; margin: 14mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif; color: #1a1a1a; font-size: 10.5pt; line-height: 1.35; margin: 0; }
    h1 { font-size: 20pt; margin: 0 0 2pt; letter-spacing: 0.2pt; }
    .headline { font-size: 11.5pt; color: #333; margin: 0 0 5pt; font-weight: 600; }
    .contact { font-size: 9.5pt; color: #333; margin-bottom: 9pt; }
    h2 { font-size: 10.5pt; text-transform: uppercase; letter-spacing: 1pt; border-bottom: 1pt solid #333; padding-bottom: 2pt; margin: 11pt 0 5pt; }
    p { margin: 0 0 4pt; }
    ul { margin: 3pt 0 0 0; padding-left: 14pt; }
    li { margin-bottom: 2pt; }
    .item { margin-bottom: 6pt; }
    .row { display: flex; justify-content: space-between; gap: 10pt; }
    .row span { white-space: nowrap; font-size: 9.5pt; color: #333; }
    .sub { font-size: 10pt; color: #222; }
    .skills { margin: 0; }
  </style></head><body>
    <h1>${escHtml(c.fullName || "")}</h1>
    ${data?.headline ? `<div class="headline">${escHtml(data.headline)}</div>` : ""}
    ${contact ? `<div class="contact">${contact}</div>` : ""}
    ${data?.summary ? `<h2>Summary</h2><p>${escHtml(data.summary)}</p>` : ""}
    ${Array.isArray(data?.skills) && data.skills.length ? `<h2>Skills</h2><p class="skills">${escHtml(data.skills.join(" • "))}</p>` : ""}
    ${exp ? `<h2>Experience</h2>${exp}` : ""}
    ${projects ? `<h2>Projects</h2>${projects}` : ""}
    ${edu ? `<h2>Education</h2>${edu}` : ""}
    ${Array.isArray(data?.certifications) && data.certifications.length ? `<h2>Certifications</h2><p>${escHtml(data.certifications.join(" • "))}</p>` : ""}
    ${Array.isArray(data?.languages) && data.languages.length ? `<h2>Languages</h2><p>${escHtml(data.languages.join(" • "))}</p>` : ""}
  </body></html>`;
}

export function coverLetterHtml(body, name) {
  const paras = String(body || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Cover letter</title><style>
    @page { size: A4; margin: 20mm; }
    body { font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif; color: #1a1a1a; font-size: 11pt; line-height: 1.5; }
    p { margin: 0 0 10pt; }
  </style></head><body>${paras}<p>${escHtml(name || "")}</p></body></html>`;
}
