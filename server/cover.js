// Cover letter generation (local, deterministic) and a deterministic cover-letter checker.
import { analyzeResume, containsTerm, emptyResumeData, extractKeywords, resumeToText, sanitizeResumeData } from "./resume.js";
import { clamp } from "./util.js";

const TONES = {
  professional: {
    opening: (role, company) => `I am writing to express my interest in the ${role} position at ${company}.`,
    closing: (company) => `I would welcome the opportunity to discuss how my background can contribute to ${company}'s goals. Thank you for your time and consideration.`,
    signoff: "Sincerely,",
  },
  enthusiastic: {
    opening: (role, company) => `I was excited to come across the ${role} opening at ${company} — it lines up closely with the work I do best.`,
    closing: (company) => `I would love the chance to talk about how I can help ${company} keep building. Thank you for your consideration.`,
    signoff: "Best regards,",
  },
  concise: {
    opening: (role, company) => `I would like to apply for the ${role} role at ${company}.`,
    closing: () => `I would welcome a short conversation about the role. Thank you for your time.`,
    signoff: "Best regards,",
  },
  confident: {
    opening: (role, company) => `The ${role} role at ${company} calls for exactly the kind of work I do best.`,
    closing: (company) => `I am confident I can make an immediate contribution to ${company}, and I would welcome the chance to discuss the role further.`,
    signoff: "Sincerely,",
  },
};

function firstSentence(text) {
  const m = String(text || "").trim().match(/^(.{20,220}?[.!?])(\s|$)/);
  return m ? m[1] : String(text || "").trim().slice(0, 220);
}

// "A"; "A and B"; "A, B and C" — reads naturally in generated prose.
function listPhrase(items) {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list[0] || "";
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

export function generateCoverLetterLocal({ resumeData, job, tone = "professional" }) {
  const data = sanitizeResumeData(resumeData || emptyResumeData());
  const t = TONES[tone] || TONES.professional;
  const role = (job?.title || "the advertised").trim();
  const company = (job?.company || "your team").trim();
  const jd = [job?.title, job?.tags?.join(" "), job?.description].filter(Boolean).join("\n");
  const resumeText = resumeToText(data);
  const resumeLower = resumeText.toLowerCase();
  const keywords = extractKeywords(jd, 30);
  const matched = keywords.filter((k) => containsTerm(resumeLower, k.term.toLowerCase())).map((k) => k.term);
  const missing = keywords.filter((k) => !containsTerm(resumeLower, k.term.toLowerCase())).map((k) => k.term);

  const name = data.contact.fullName || "Candidate";
  const resumeSkillsLower = new Set(data.skills.map((s) => s.toLowerCase()));
  const topMatched = [
    ...matched.filter((m) => resumeSkillsLower.has(m.toLowerCase())),
    ...matched,
    ...data.skills,
  ]
    .filter((v, i, a) => a.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i)
    .slice(0, 4);

  const current = data.experience.find((e) => e.title || e.company) || null;
  const bestExp =
    data.experience
      .map((e) => ({
        e,
        hits: (e.bullets || []).reduce((n, b) => n + keywords.filter((k) => containsTerm(b.toLowerCase(), k.term.toLowerCase())).length, 0),
      }))
      .sort((a, b) => b.hits - a.hits)[0]?.e || current;
  const bullets = (bestExp?.bullets || []).filter(Boolean);
  const highlight = bullets.find((b) => /\d/.test(b)) || bullets[0] || "";

  const paragraphs = [];
  paragraphs.push(`Dear ${company && company !== "your team" ? `${company} Hiring Team` : "Hiring Manager"},`);

  let opening = t.opening(role, company);
  if (data.summary) {
    const s = firstSentence(data.summary);
    if (s && s.length > 30) opening += ` ${s}`;
  }
  paragraphs.push(opening);

  // Evidence paragraph: built only from real resume content.
  // Strip the bullet's trailing punctuation so we never emit "42%..".
  const highlightText = highlight.replace(/[.!?;:]+$/, "");
  const evidence = [];
  if (bestExp && (bestExp.title || bestExp.company)) {
    evidence.push(`In my role as ${[bestExp.title, bestExp.company].filter(Boolean).join(" at ")}, I ${highlightText ? highlightText.charAt(0).toLowerCase() + highlightText.slice(1) : "focused on delivering measurable results"}.`);
  } else if (highlightText) {
    evidence.push(`I ${highlightText.charAt(0).toLowerCase() + highlightText.slice(1)}.`);
  }
  if (topMatched.length) {
    evidence.push(`My background covers ${listPhrase(topMatched.slice(0, 3))}, which maps directly to what the ${role} role needs.`);
  } else if (data.skills.length) {
    evidence.push(`My core strengths include ${listPhrase(data.skills.slice(0, 3))}, and I am keen to apply them in this role.`);
  }
  if (!evidence.length) {
    evidence.push(`I am keen to bring my experience and work ethic to the ${role} role and to grow with ${company}.`);
  }
  paragraphs.push(evidence.join(" "));

  // Match paragraph using job keywords that appear in the resume.
  if (matched.length) {
    const extra = missing.length ? ` I am also actively strengthening my skills in ${listPhrase(missing.slice(0, 2))}.` : "";
    paragraphs.push(
      `The posting highlights ${listPhrase(matched.slice(0, 3))}. I have applied ${listPhrase(topMatched.slice(0, 3))} in practice and would bring that experience to ${company} from day one.${tone === "concise" ? "" : extra}`
    );
  } else if (keywords.length) {
    paragraphs.push(
      `The role's emphasis on ${listPhrase(keywords.slice(0, 3).map((k) => k.term))} matches the direction I want to grow in, and I would bring a focused, fast-learning approach to ${company}.`
    );
  }

  paragraphs.push(t.closing(company));
  paragraphs.push(`${t.signoff}\n${name}${data.contact.email ? `\n${data.contact.email}` : ""}${data.contact.phone ? `\n${data.contact.phone}` : ""}${data.contact.linkedin ? `\n${data.contact.linkedin}` : ""}`);

  const body = paragraphs.join("\n\n");
  return {
    body,
    title: `${role} — ${company}`,
    tone: TONES[tone] ? tone : "professional",
    method: "local",
    matchedKeywords: matched,
    missingKeywords: missing,
  };
}

export function checkCoverLetter(text, jobDescription = "") {
  const body = String(text || "");
  const lower = body.toLowerCase();
  const words = body.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const jd = String(jobDescription || "");
  const hasGreeting = /^\s*(dear|hello|hi)\b/i.test(body);
  const hasSignoff = /(sincerely|best regards|kind regards|regards|thank you|thanks,)/i.test(body);
  const hasPlaceholder = /\[[^\]]+\]|\{\{[^}]+\}\}|your company name|insert /i.test(body);
  const hasCta = /(discuss|conversation|speak|chat|opportunity to (talk|discuss|contribute)|interview)/i.test(lower);

  const checks = [];
  checks.push({
    id: "structure",
    label: "Greeting, paragraphs & sign-off",
    score: clamp((hasGreeting ? 5 : 0) + (paragraphs.length >= 3 ? 5 : paragraphs.length >= 2 ? 2 : 0) + (hasSignoff ? 5 : 0), 0, 15),
    max: 15,
    tip: "Open with 'Dear Hiring Team,' use 3–5 short paragraphs, and close with a sign-off and your name.",
  });
  let lengthScore = 4;
  if (wordCount >= 150 && wordCount <= 350) lengthScore = 15;
  else if (wordCount >= 100 && wordCount <= 450) lengthScore = 10;
  checks.push({
    id: "length",
    label: "Length",
    score: lengthScore,
    max: 15,
    tip: "Keep the letter between 150 and 350 words — enough to show fit without becoming a second resume.",
  });

  let specificity = 0;
  if (hasPlaceholder) specificity -= 8;
  if (/[A-Z][a-zA-Z0-9&.-]+(?:\s[A-Z][a-zA-Z0-9&.-]+)*/.test(body.replace(/^\s*(Dear|I|My|The|In|Sincerely|Best|Kind|Thank)[^\n]*\n?/gm, ""))) specificity += 8;
  if (/\d/.test(body.replace(/\b(19|20)\d{2}\b/g, ""))) specificity += 6;
  if (/\b(project|launched|led|built|delivered|improved|reduced|increased|grew|saved)\b/i.test(lower)) specificity += 6;
  checks.push({
    id: "specificity",
    label: "Specificity & evidence",
    score: clamp(specificity, 0, 20),
    max: 20,
    tip: "Name the company and role, cite one concrete achievement with a number, and remove any placeholders like [Company].",
  });

  let keywordScore = 20;
  let coverage = 0;
  let keywords = [];
  if (jd.trim()) {
    keywords = extractKeywords(jd, 26);
    const hits = keywords.filter((k) => containsTerm(lower, k.term.toLowerCase())).length;
    coverage = keywords.length ? hits / keywords.length : 0;
    keywordScore = clamp(Math.round(35 * Math.min(1, coverage * 1.35)), 0, 35);
  } else {
    const resumeAnalysisKeywords = extractKeywords(body, 20);
    keywordScore = clamp(18 + Math.min(17, resumeAnalysisKeywords.length), 0, 35);
  }
  checks.push({
    id: "keywords",
    label: jd.trim() ? "Job description alignment" : "Role-relevant language",
    score: keywordScore,
    max: 35,
    tip: jd.trim()
      ? "Echo the role's key requirements and skills in your own words. Aim to cover at least two-thirds of the important keywords."
      : "Paste the job description to check how well the letter mirrors the role's keywords.",
  });

  checks.push({
    id: "closing",
    label: "Call to action & tone",
    score: clamp((hasCta ? 10 : 4) + (/\b(thanks|thank you|appreciate)\b/i.test(lower) ? 5 : 0), 0, 15),
    max: 15,
    tip: "End with a confident call to action ('I'd welcome the chance to discuss…') and a brief thank-you.",
  });

  const score = clamp(checks.reduce((n, c) => n + c.score, 0), 0, 100);
  const grade = score >= 85 ? "Excellent" : score >= 70 ? "Strong" : score >= 50 ? "Fair" : "Needs work";
  const tips = checks.filter((c) => c.score < c.max * 0.85).sort((a, b) => b.max - b.score - (a.max - a.score)).map((c) => c.tip).slice(0, 5);

  return {
    score,
    grade,
    checks,
    tips,
    wordCount,
    keywordCoverage: Math.round(coverage * 100),
    keywords: keywords.map((k) => k.term),
    hasJobDescription: Boolean(jd.trim()),
  };
}

// Used for the free "cover letter checker" tool when the input is a pasted letter.
export function checkResumeText(text, jd = "") {
  return analyzeResume({ resumeText: text, jobDescription: jd });
}
