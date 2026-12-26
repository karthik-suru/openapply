// Deterministic resume intelligence: text rendering, keyword extraction,
// ATS scoring and local (no-LLM) tailoring. Powers the app when no AI key is set.
import { clamp } from "./util.js";

export const SKILL_LEXICON = [
  // Languages
  "JavaScript", "TypeScript", "Python", "Java", "Go", "Rust", "C", "C++", "C#", "Ruby", "PHP", "Swift", "Kotlin", "Scala", "R", "Dart", "Elixir", "Perl", "Bash", "SQL", "HTML", "CSS", "Sass", "GraphQL", "Solidity",
  // Web & mobile
  "React", "React Native", "Next.js", "Vue", "Nuxt", "Angular", "Svelte", "Node.js", "Express", "NestJS", "Django", "Flask", "FastAPI", "Spring Boot", "Rails", "Laravel", ".NET", "Flutter", "Android", "iOS", "SwiftUI", "Jetpack Compose", "Redux", "Tailwind CSS", "Webpack", "Vite", "REST API", "Microservices", "WebSockets", "Accessibility", "Responsive Design", "Figma", "Storybook",
  // Data & AI
  "Machine Learning", "Deep Learning", "NLP", "Computer Vision", "LLM", "RAG", "Prompt Engineering", "LangChain", "PyTorch", "TensorFlow", "scikit-learn", "Pandas", "NumPy", "Spark", "Hadoop", "Kafka", "Airflow", "dbt", "Snowflake", "Databricks", "BigQuery", "Redshift", "PostgreSQL", "MySQL", "MongoDB", "Redis", "DynamoDB", "Elasticsearch", "SQLite", "Data Modeling", "Data Warehousing", "ETL", "Data Visualization", "Tableau", "Power BI", "Looker", "Excel", "Statistics", "A/B Testing", "Experimentation", "MLOps", "Feature Engineering",
  // Cloud, infra, security
  "AWS", "Azure", "Google Cloud", "GCP", "Docker", "Kubernetes", "Terraform", "Ansible", "DevOps", "SRE", "Platform Engineering", "CI/CD", "Jenkins", "GitHub Actions", "GitLab CI", "Linux", "Unix", "Nginx", "Serverless", "Lambda", "Observability", "Prometheus", "Grafana", "Datadog", "Splunk", "Incident Response", "Site Reliability", "Networking", "TCP/IP", "DNS", "VPN", "Firewalls", "Penetration Testing", "OWASP", "SIEM", "SOC 2", "ISO 27001", "IAM", "Zero Trust", "Cryptography", "Threat Modeling", "Cloud Security", "Kubernetes Security",
  // Product, design, business
  "Product Management", "Product Strategy", "Roadmapping", "User Research", "Usability Testing", "Wireframing", "Prototyping", "Design Systems", "Interaction Design", "Visual Design", "Information Architecture", "Agile", "Scrum", "Kanban", "Jira", "Confluence", "Stakeholder Management", "Project Management", "Program Management", "PMP", "Budgeting", "Forecasting", "Financial Modeling", "Accounting", "GAAP", "QuickBooks", "Salesforce", "HubSpot", "CRM", "B2B Sales", "B2C", "Account Management", "Negotiation", "Lead Generation", "Cold Calling", "Consultative Selling", "Customer Success", "Onboarding", "Retention", "Churn", "Upselling", "Digital Marketing", "SEO", "SEM", "Google Analytics", "Google Ads", "Meta Ads", "Content Marketing", "Email Marketing", "Social Media", "Copywriting", "Brand Strategy", "Marketing Analytics", "CRO", "Go-to-Market", "Market Research", "Competitive Analysis", "Pricing", "Operations Management", "Supply Chain", "Logistics", "Inventory Management", "Process Improvement", "Lean", "Six Sigma", "Vendor Management", "Recruiting", "Talent Acquisition", "Sourcing", "HRIS", "Workday", "Payroll", "Employee Relations", "Compensation", "Benefits Administration", "Compliance", "GDPR", "HIPAA", "Clinical Research", "Patient Care", "Medical Coding", "EMR", "EHR", "Telehealth", "Teaching", "Curriculum Design", "Classroom Management", "Technical Writing", "Documentation", "Editing", "Proofreading", "Translation", "Public Speaking", "Leadership", "Mentoring", "Coaching", "Hiring", "Cross-functional Collaboration", "Communication", "Problem Solving", "Critical Thinking", "Time Management", "Data Analysis", "Customer Service", "Training", "Change Management", "Risk Management", "Vendor Negotiation", "Contract Negotiation", "Business Development", "Partnerships", "Fundraising", "Grant Writing",
];

const SKILL_LOOKUP = new Map(SKILL_LEXICON.map((s) => [s.toLowerCase(), s]));

// Extra aliases mapped to canonical display names.
const ALIASES = new Map([
  ["js", "JavaScript"],
  ["ts", "TypeScript"],
  ["node", "Node.js"],
  ["nodejs", "Node.js"],
  ["postgres", "PostgreSQL"],
  ["k8s", "Kubernetes"],
  ["golang", "Go"],
  ["reactjs", "React"],
  ["react.js", "React"],
  ["nextjs", "Next.js"],
  ["vue.js", "Vue"],
  ["vuejs", "Vue"],
  ["gcp", "Google Cloud"],
  ["google cloud platform", "Google Cloud"],
  ["amazon web services", "AWS"],
  ["ml", "Machine Learning"],
  ["ai", "Artificial Intelligence"],
  ["genai", "Generative AI"],
  ["generative ai", "Generative AI"],
  ["artificial intelligence", "Artificial Intelligence"],
  ["ci cd", "CI/CD"],
  ["cicd", "CI/CD"],
  ["rest", "REST API"],
  ["restful", "REST API"],
  ["ux", "UX Design"],
  ["ui", "UI Design"],
  ["ui/ux", "UI/UX Design"],
  ["ux design", "UX Design"],
  ["ui design", "UI Design"],
  ["qa", "Quality Assurance"],
  ["customer support", "Customer Service"],
  ["business intelligence", "Power BI"],
  ["powerbi", "Power BI"],
  ["ms excel", "Excel"],
  ["microsoft excel", "Excel"],
  ["office 365", "Microsoft 365"],
  ["microsoft 365", "Microsoft 365"],
  ["google workspace", "Google Workspace"],
  ["meta", "Meta Ads"],
  ["facebook ads", "Meta Ads"],
  ["search engine optimization", "SEO"],
  ["search engine marketing", "SEM"],
  ["conversion rate optimization", "CRO"],
  ["account executive", "B2B Sales"],
  ["saas sales", "B2B Sales"],
  ["enterprise sales", "B2B Sales"],
  ["human resources", "HRIS"],
  ["project coordinator", "Project Management"],
  ["scrum master", "Scrum"],
]);

const EXTRA_TERMS = [
  "Artificial Intelligence", "Generative AI", "UX Design", "UI Design", "UI/UX Design", "Quality Assurance",
  "Microsoft 365", "Google Workspace", "Microsoft Excel", "Microsoft Word", "PowerPoint", "Outlook",
  "Agile Methodologies", "Customer Relationship Management", "Software Development Life Cycle", "SDLC",
  "Test Automation", "Unit Testing", "Integration Testing", "Selenium", "Cypress", "Playwright", "Jest",
  "Manual Testing", "API Testing", "Postman", "SoapUI", "Load Testing", "Performance Testing",
  "Technical Support", "Troubleshooting", "Ticketing Systems", "Zendesk", "ServiceNow", "Freshdesk",
  "SAP", "Oracle", "NetSuite", "Workday", "ADP", "Xero", "Financial Analysis", "Accounts Payable", "Accounts Receivable", "Reconciliation", "Auditing", "Tax Preparation",
  "Paid Media", "Content Strategy", "Social Media Marketing", "Influencer Marketing", "Affiliate Marketing", "Product Analytics", "Mixpanel", "Amplitude", "Segment",
  "Salesforce CRM", "Pipeline Management", "Territory Management", "Quota", "Upsell", "Cross-sell",
  "Data Engineering", "Data Science", "Data Analytics", "Business Analysis", "Requirements Gathering", "User Stories", "Wireframes", "Usability", "Design Thinking", "Adobe Creative Suite", "Photoshop", "Illustrator", "After Effects", "Premiere Pro", "Sketch", "InVision", "Framer",
  "Technical Recruiting", "Full-cycle Recruiting", "Employee Onboarding", "Performance Management", "Benefits", "FMLA", "OSHA", "Employment Law",
  "Registered Nurse", "BLS", "ACLS", "Electronic Health Records", "Care Coordination", "Case Management", "Medical Terminology", "ICD-10", "CPT Coding",
  "Lesson Planning", "Differentiated Instruction", "Student Assessment", "Google Classroom", "LMS", "Canvas", "Blackboard",
  "Logistics Coordination", "Warehouse Management", "Forklift", "CDL", "Fleet Management", "Procurement", "Supplier Management", "ERP", "Demand Planning",
];
for (const term of EXTRA_TERMS) {
  if (!SKILL_LOOKUP.has(term.toLowerCase())) SKILL_LOOKUP.set(term.toLowerCase(), term);
}
const MATCH_TERMS = [...SKILL_LOOKUP.keys()].sort((a, b) => b.length - a.length);

export const ACTION_VERBS = new Set([
  "achieved", "accelerated", "analyzed", "architected", "automated", "built", "boosted", "campaign", "collaborated", "conceptualized", "conducted", "configured", "consolidated", "coordinated", "created", "cut", "decreased", "delivered", "deployed", "designed", "developed", "diagnosed", "directed", "doubled", "drove", "earned", "eliminated", "enabled", "engineered", "enhanced", "established", "evaluated", "executed", "expanded", "facilitated", "forecasted", "generated", "grew", "guided", "identified", "implemented", "improved", "increased", "influenced", "initiated", "innovated", "instituted", "integrated", "introduced", "launched", "led", "leveraged", "maintained", "managed", "maximized", "mentored", "migrated", "minimized", "modernized", "monitored", "negotiated", "onboarded", "optimized", "orchestrated", "organized", "overhauled", "partnered", "performed", "pioneered", "planned", "presented", "prioritized", "produced", "programmed", "projected", "promoted", "proposed", "prototyped", "provided", "published", "rebuilt", "recommended", "reconciled", "recruited", "reduced", "refactored", "reengineered", "resolved", "restructured", "revamped", "scaled", "secured", "shipped", "simplified", "solved", "spearheaded", "standardized", "streamlined", "strengthened", "supervised", "supported", "surpassed", "synthesized", "tested", "tracked", "trained", "transformed", "translated", "tripled", "unified", "upgraded", "validated", "won",
]);

const WEAK_REWRITES = [
  [/^(was\s+)?responsible for\s+/i, "Owned "],
  [/^(was\s+)?in charge of\s+/i, "Led "],
  [/^(worked|working)\s+(on|with)\s+/i, "Delivered "],
  [/^(helped|helping)(\s+(to|with))?\s+/i, "Supported "],
  [/^(assisted|assisting)(\s+(in|with))?\s+/i, "Supported "],
  [/^(participated|participating)\s+in\s+/i, "Contributed to "],
  [/^(duties included|duties include)\s+/i, "Managed "],
  [/^(tasked with)\s+/i, "Owned "],
  [/^(handled|handling)\s+/i, "Managed "],
  [/^(did|do)\s+/i, "Executed "],
  [/^(made|make)\s+/i, "Built "],
  [/^(used|using)\s+/i, "Leveraged "],
];

const STOPWORDS = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both but by can cannot could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves able across among around become becomes becoming come comes coming create creates creating day days etc even every get gets getting give given go goes going good great help helps high highly ideal including inclusive job jobs keep know like look looking make makes making many may might much must need needs new next one ones opportunity opportunities other others part per plus preferred prefer prefers previous prior put role roles see seek seeking seeking set skill skills strong strongly succeed successful successfully take takes taking team teams thing things think time times today two use used uses using want wants way ways well within work works working year years youll youre weve were were also etc via using use used us upon may might per within without among along already also although always another anyone anything anywhere around asked asking based best better big both business candidate candidates company companies culture day days different during each early else end enough especially etc every everyone everything experience experienced experiences feel first fit focus focused following full get getting give go going great grow growth hands help high hire hiring however impact including including individual individuals join just keep know large last least less let level like likely long look looking lot love make many may mean might more most must need new next nice often one only opportunity others over own part passion people perfect perform position positions possible prefer preferred previous prior provide provided role roles requirements requires required right roles run see seek seeking sense set should similar since skills some someone something strong success successful team teams than that their them then there these they thing things this those though time today top two under until upon use used using value very want way well what when where which while who will with within without work working world would year years you your`
    .split(/\s+/)
    .filter(Boolean)
);

// Role-title and job-ad filler words that are not real skills. Kept out of
// non-skill keyword extraction so lists stay about craft, not "Engineer".
const ROLE_NOISE = new Set(
  `engineer engineers engineering developer developers manager managers designer designers analyst analysts specialist specialists senior junior staff principal lead leader director remote hybrid onsite full part time contract hire hiring looking join team role position candidate candidates company opportunity responsibilities requirements qualifications preferred required experience strong excellent ability knowledge degree bachelor master plus benefits salary apply application years`.split(/\s+/)
);

export function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Boundary-aware substring check that handles terms like C++, C#, .NET, Node.js.
export function containsTerm(textLower, termLower) {
  if (!termLower) return false;
  let from = 0;
  while (true) {
    const idx = textLower.indexOf(termLower, from);
    if (idx === -1) return false;
    const before = idx > 0 ? textLower[idx - 1] : "";
    const after = textLower[idx + termLower.length] || "";
    const badBefore = before && /[a-z0-9]/.test(before) && /^[a-z0-9]/.test(termLower);
    const badAfter = after && /[a-z0-9]/.test(after) && /[a-z0-9]$/.test(termLower);
    if (!badBefore && !badAfter) return true;
    from = idx + 1;
  }
}

export function findSkills(text, limit = 40) {
  const lower = String(text || "").toLowerCase();
  const found = [];
  for (const term of MATCH_TERMS) {
    if (containsTerm(lower, term)) {
      const canonical = SKILL_LOOKUP.get(term) || term;
      if (!found.includes(canonical)) found.push(canonical);
      if (found.length >= limit) break;
    }
  }
  return found;
}

function canonicalSkill(termLower) {
  return SKILL_LOOKUP.get(termLower) || ALIASES.get(termLower) || null;
}

// Keywords from a job description or resume: known skills first, then frequent terms/phrases.
export function extractKeywords(text, limit = 24) {
  const raw = String(text || "");
  const lower = raw.toLowerCase();
  const counts = new Map();
  for (const term of MATCH_TERMS) {
    if (!containsTerm(lower, term)) continue;
    const canonical = canonicalSkill(term);
    if (!canonical) continue;
    const prev = counts.get(canonical) || { term: canonical, count: 0, skill: true };
    prev.count += 1;
    counts.set(canonical, prev);
  }

  const words = lower.match(/[a-z][a-z0-9+#.-]{2,}/g) || [];
  const isNoise = (w) => STOPWORDS.has(w) || ROLE_NOISE.has(w);
  const freq = new Map();
  for (const w of words) {
    if (isNoise(w) || /^\d+$/.test(w) || w.length < 3) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  // Bigrams of meaningful words (for phrases like "event planning", "customer success").
  const meaningful = words.filter((w) => !isNoise(w) && w.length >= 3);
  for (let i = 0; i < meaningful.length - 1; i++) {
    const phrase = `${meaningful[i]} ${meaningful[i + 1]}`;
    if (phrase.length > 34) continue;
    freq.set(phrase, (freq.get(phrase) || 0) + 1);
  }
  const existingLower = new Set([...counts.keys()].map((k) => k.toLowerCase()));
  for (const [term, count] of freq) {
    if (count < 2) continue;
    if (term.includes(" ")) {
      // Skip bigram if both words are already represented.
      const [a, b] = term.split(" ");
      if (existingLower.has(a) || existingLower.has(b)) continue;
    }
    if (existingLower.has(term)) continue;
    if ([...existingLower].some((e) => e.includes(term) || term.includes(e))) continue;
    counts.set(term, { term: term.replace(/\b\w/g, (c) => c.toUpperCase()), count, skill: false });
    existingLower.add(term);
  }
  return [...counts.values()]
    .sort((a, b) => Number(b.skill) - Number(a.skill) || b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, limit);
}

export function emptyResumeData(overrides = {}) {
  return {
    contact: {
      fullName: overrides.name || "",
      email: overrides.email || "",
      phone: overrides.phone || "",
      location: overrides.location || "",
      linkedin: overrides.linkedin || "",
      website: overrides.website || "",
      ...(overrides.contact || {}),
    },
    headline: overrides.headline || "",
    summary: overrides.summary || "",
    skills: Array.isArray(overrides.skills) ? overrides.skills : [],
    experience: [
      {
        id: "exp-1",
        title: "",
        company: "",
        location: "",
        start: "",
        end: "",
        current: false,
        bullets: [""],
      },
    ],
    education: [{ id: "edu-1", school: "", degree: "", field: "", start: "", end: "", details: "" }],
    projects: [],
    certifications: [],
    languages: [],
  };
}

function cleanText(v, max = 2000) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

// Coerces arbitrary client input into the strict resume shape.
export function sanitizeResumeData(input) {
  const src = input && typeof input === "object" ? input : {};
  const c = src.contact && typeof src.contact === "object" ? src.contact : {};
  const arr = (v) => (Array.isArray(v) ? v : []);
  const cleanId = (v, prefix, i) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : `${prefix}-${i + 1}`);
  return {
    contact: {
      fullName: cleanText(c.fullName, 100),
      email: cleanText(c.email, 160),
      phone: cleanText(c.phone, 60),
      location: cleanText(c.location, 120),
      linkedin: cleanText(c.linkedin, 200),
      website: cleanText(c.website, 200),
    },
    headline: cleanText(src.headline, 160),
    summary: cleanText(src.summary, 1200),
    skills: arr(src.skills).map((s) => cleanText(s, 60)).filter(Boolean).slice(0, 60),
    experience: arr(src.experience)
      .slice(0, 15)
      .map((e, i) => ({
        id: cleanId(e?.id, "exp", i),
        title: cleanText(e?.title, 120),
        company: cleanText(e?.company, 120),
        location: cleanText(e?.location, 120),
        start: cleanText(e?.start, 40),
        end: cleanText(e?.end, 40),
        current: Boolean(e?.current),
        bullets: arr(e?.bullets).map((b) => cleanText(b, 500)).filter(Boolean).slice(0, 10),
      }))
      .filter((e) => e.title || e.company || e.bullets.length),
    education: arr(src.education)
      .slice(0, 8)
      .map((e, i) => ({
        id: cleanId(e?.id, "edu", i),
        school: cleanText(e?.school, 140),
        degree: cleanText(e?.degree, 120),
        field: cleanText(e?.field, 120),
        start: cleanText(e?.start, 40),
        end: cleanText(e?.end, 40),
        details: cleanText(e?.details, 500),
      }))
      .filter((e) => e.school || e.degree),
    projects: arr(src.projects)
      .slice(0, 10)
      .map((p, i) => ({
        id: cleanId(p?.id, "proj", i),
        name: cleanText(p?.name, 120),
        description: cleanText(p?.description, 500),
        link: cleanText(p?.link, 200),
      }))
      .filter((p) => p.name || p.description),
    certifications: arr(src.certifications)
      .slice(0, 15)
      .map((x) => cleanText(typeof x === "string" ? x : x?.name, 160))
      .filter(Boolean),
    languages: arr(src.languages).map((x) => cleanText(typeof x === "string" ? x : x?.name, 60)).filter(Boolean).slice(0, 10),
  };
}

export function deriveHeadline(data) {
  const current = data.experience?.[0];
  return data.headline || (current?.title ? current.title : "") || "Professional";
}

export function resumeToText(data) {
  const d = data || {};
  const c = d.contact || {};
  const lines = [];
  if (c.fullName) lines.push(c.fullName);
  if (d.headline) lines.push(d.headline);
  const contactLine = [c.email, c.phone, c.location, c.linkedin, c.website].filter(Boolean).join(" | ");
  if (contactLine) lines.push(contactLine);
  if (d.summary) lines.push("", "SUMMARY", d.summary);
  if (d.skills?.length) lines.push("", "SKILLS", d.skills.join(", "));
  if (d.experience?.length) {
    lines.push("", "EXPERIENCE");
    for (const e of d.experience) {
      const head = [e.title, e.company].filter(Boolean).join(" at ");
      const dates = [e.start, e.current ? "Present" : e.end].filter(Boolean).join(" – ");
      if (head || dates) lines.push(`${head}${e.location ? `, ${e.location}` : ""}${dates ? ` (${dates})` : ""}`);
      for (const b of e.bullets || []) lines.push(`• ${b}`);
      lines.push("");
    }
  }
  if (d.education?.length) {
    lines.push("EDUCATION");
    for (const e of d.education) {
      const deg = [e.degree, e.field].filter(Boolean).join(", ");
      const dates = [e.start, e.end].filter(Boolean).join(" – ");
      lines.push(`${[deg, e.school].filter(Boolean).join(" — ")}${dates ? ` (${dates})` : ""}`);
      if (e.details) lines.push(e.details);
    }
    lines.push("");
  }
  if (d.projects?.length) {
    lines.push("PROJECTS");
    for (const p of d.projects) lines.push(`${p.name}${p.link ? ` — ${p.link}` : ""}${p.description ? `: ${p.description}` : ""}`);
    lines.push("");
  }
  if (d.certifications?.length) lines.push("CERTIFICATIONS", d.certifications.join(", "), "");
  if (d.languages?.length) lines.push("LANGUAGES", d.languages.join(", "));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function cleanBullet(b) {
  return String(b || "")
    .replace(/^[\s•\-*–—]+/, "")
    .trim();
}

function gradeFor(score) {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Strong";
  if (score >= 50) return "Fair";
  return "Needs work";
}

export function analyzeResume({ resumeText = "", resumeData = null, jobDescription = "" }) {
  const data = resumeData || null;
  const text = data ? resumeToText(data) : String(resumeText || "");
  const lower = text.toLowerCase();

  let bullets = [];
  if (data) {
    bullets = (data.experience || []).flatMap((e) => (e.bullets || []).map(cleanBullet)).filter(Boolean);
  } else {
    bullets = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^[•\-*–—]\s+/.test(line))
      .map(cleanBullet);
    if (!bullets.length) {
      // Fall back to sentence-like lines longer than 40 chars as pseudo-bullets.
      bullets = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 45 && !l.startsWith("SKILLS"));
    }
  }

  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const hasEmail = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text);
  const hasPhone = /(\+?\d[\d\s().-]{7,}\d)/.test(text);
  const hasLink = /(linkedin\.com|github\.com|https?:\/\/|www\.)/i.test(text);

  const hasSummary = data ? Boolean(data.summary && data.summary.trim().length > 20) : /\b(summary|profile|objective)\b/i.test(text) && wordCount > 60;
  const hasExperience = data ? (data.experience || []).some((e) => e.title || e.company || (e.bullets || []).length) : /\b(experience|employment|work history)\b/i.test(text);
  const hasSkills = data ? (data.skills || []).length > 0 : /\bskills\b/i.test(text);
  const hasEducation = data ? (data.education || []).some((e) => e.school || e.degree) : /\b(education|degree|bachelor|master|b\.?s\.?|m\.?s\.?|mba|ph\.?d)\b/i.test(text);

  const checks = [];
  checks.push({
    id: "contact",
    label: "Contact details",
    score: (hasEmail ? 4 : 0) + (hasPhone ? 3 : 0) + (hasLink ? 3 : 0),
    max: 10,
    tip: "Add your email, phone number and a LinkedIn or portfolio link so recruiters can reach you.",
  });
  checks.push({
    id: "sections",
    label: "Core sections",
    score: (hasExperience ? 3 : 0) + (hasSkills ? 3 : 0) + (hasEducation ? 2 : 0) + (hasSummary ? 2 : 0),
    max: 10,
    tip: "Include clearly labelled Summary, Experience, Skills and Education sections.",
  });

  const quantified = bullets.filter((b) => /\d/.test(b)).length;
  const quantRatio = bullets.length ? quantified / bullets.length : 0;
  checks.push({
    id: "impact",
    label: "Quantified impact",
    score: bullets.length ? clamp(Math.round((15 * quantRatio) / 0.5), 0, 15) : 0,
    max: 15,
    tip: "Add numbers to at least half of your bullets (%, $, time saved, users, volume) to show impact.",
  });

  const strongBullets = bullets.filter((b) => ACTION_VERBS.has((b.match(/^[A-Za-z-]+/) || [""])[0].toLowerCase())).length;
  const verbRatio = bullets.length ? strongBullets / bullets.length : 0;
  checks.push({
    id: "verbs",
    label: "Strong action verbs",
    score: bullets.length ? clamp(Math.round((10 * verbRatio) / 0.7), 0, 10) : 0,
    max: 10,
    tip: "Start each bullet with a strong action verb (Led, Built, Delivered, Reduced, Grew) instead of 'Responsible for'.",
  });

  let lengthScore = 2;
  if (wordCount >= 350 && wordCount <= 900) lengthScore = 10;
  else if (wordCount >= 250 && wordCount <= 1100) lengthScore = 7;
  else if (wordCount >= 150 && wordCount <= 1300) lengthScore = 4;
  checks.push({
    id: "length",
    label: "Right length",
    score: lengthScore,
    max: 10,
    tip: "Aim for 350–900 words (roughly one page per 10 years of experience). Expand thin roles or trim older details.",
  });

  // Keyword match
  const target = String(jobDescription || "").trim();
  let keywords = [];
  let matchedKeywords = [];
  let missingKeywords = [];
  let keywordScore = 22;
  if (target) {
    keywords = extractKeywords(target, 26);
    matchedKeywords = keywords.filter((k) => containsTerm(lower, k.term.toLowerCase())).map((k) => k.term);
    missingKeywords = keywords.filter((k) => !containsTerm(lower, k.term.toLowerCase())).map((k) => k.term);
    const coverage = keywords.length ? matchedKeywords.length / keywords.length : 0;
    // Title overlap bonus (first line of the JD is usually the title).
    const titleLine = target.split(/\r?\n/)[0] || target.slice(0, 80);
    const titleTokens = (titleLine.toLowerCase().match(/[a-z][a-z0-9+#.]{2,}/g) || []).filter((w) => !STOPWORDS.has(w));
    const titleHits = titleTokens.filter((t) => containsTerm(lower, t)).length;
    const titleCov = titleTokens.length ? titleHits / Math.min(titleTokens.length, 4) : 0;
    keywordScore = clamp(Math.round(35 * (0.8 * Math.min(1, coverage * 1.15) + 0.2 * Math.min(1, titleCov))), 0, 35);
  } else {
    const resumeSkills = findSkills(text, 60);
    matchedKeywords = resumeSkills;
    keywordScore = clamp(20 + Math.min(15, Math.round(resumeSkills.length * 1.1)), 0, 35);
  }
  checks.push({
    id: "keywords",
    label: target ? "Job description match" : "Skills coverage",
    score: keywordScore,
    max: 35,
    tip: target
      ? "Work the missing keywords from the job description into your skills list or bullets — but only where they truly reflect your experience."
      : "Paste a job description when analysing to score exact keyword match against the role.",
  });

  // Formatting & clarity
  let formatScore = 10;
  if (bullets.length < 3) formatScore -= 3;
  const avgBulletWords = bullets.length ? bullets.reduce((n, b) => n + b.split(/\s+/).length, 0) / bullets.length : 0;
  if (bullets.length && (avgBulletWords < 6 || avgBulletWords > 32)) formatScore -= 3;
  if (/\b(lorem ipsum|tbd|todo|xxx)\b/i.test(text)) formatScore -= 2;
  const firstPerson = (text.match(/\b(I|me|my)\b/g) || []).length;
  if (firstPerson > 4) formatScore -= 2;
  if (wordCount < 80) formatScore -= 2;
  formatScore = clamp(formatScore, 0, 10);
  checks.push({
    id: "format",
    label: "Formatting & clarity",
    score: formatScore,
    max: 10,
    tip: "Use short, single-line bullets (8–28 words), avoid tables/graphics, and drop first-person pronouns.",
  });

  const total = clamp(checks.reduce((n, c) => n + c.score, 0), 0, 100);
  const advice = checks
    .filter((c) => c.score < c.max * 0.85)
    .sort((a, b) => b.max - b.score - (a.max - a.score))
    .map((c) => c.tip)
    .slice(0, 5);

  return {
    score: total,
    grade: gradeFor(total),
    checks,
    advice,
    wordCount,
    bulletCount: bullets.length,
    keywords: keywords.map((k) => k.term),
    matchedKeywords,
    missingKeywords: missingKeywords.slice(0, 18),
    hasJobDescription: Boolean(target),
    stats: {
      bulletCount: bullets.length,
      quantifiedBullets: quantified,
      strongVerbBullets: strongBullets,
      skillsCount: data ? (data.skills || []).length : findSkills(text, 60).length,
    },
  };
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function titleCaseJobTitle(title) {
  const t = String(title || "").trim();
  return t || "the role";
}

// Local tailoring: only reorders and rephrases existing facts; never invents experience.
export function tailorLocally(resumeData, job) {
  const data = clone(sanitizeResumeData(resumeData));
  const jd = [job?.title, job?.company, (job?.tags || []).join(" "), job?.description].filter(Boolean).join("\n");
  const keywords = extractKeywords(jd, 28);
  const beforeText = resumeToText(data).toLowerCase();
  const matched = keywords.filter((k) => containsTerm(beforeText, k.term.toLowerCase())).map((k) => k.term);
  const missing = keywords.filter((k) => !containsTerm(beforeText, k.term.toLowerCase())).map((k) => k.term);
  const changes = [];

  // 1) Reorder skills so the ones mentioned in the job come first.
  if (data.skills.length) {
    const jdLower = jd.toLowerCase();
    const relevant = data.skills.filter((s) => containsTerm(jdLower, s.toLowerCase()));
    const rest = data.skills.filter((s) => !relevant.includes(s));
    if (relevant.length && relevant.join("|") !== data.skills.join("|")) {
      data.skills = [...relevant, ...rest];
      changes.push(`Moved ${relevant.length} job-relevant skill${relevant.length === 1 ? "" : "s"} to the front of your skills list.`);
    }
  }

  // 2) Strengthen weak bullet openings without changing facts.
  let reworded = 0;
  for (const exp of data.experience) {
    exp.bullets = exp.bullets.map((bullet) => {
      let out = cleanBullet(bullet);
      for (const [pattern, replacement] of WEAK_REWRITES) {
        if (pattern.test(out)) {
          out = out.replace(pattern, replacement);
          reworded += 1;
          break;
        }
      }
      return out.charAt(0).toUpperCase() + out.slice(1);
    });
    // Bring the most job-relevant bullets to the top (stable).
    if (exp.bullets.length > 1) {
      const scored = exp.bullets.map((b, i) => {
        const lb = b.toLowerCase();
        const hits = keywords.filter((k) => containsTerm(lb, k.term.toLowerCase())).length;
        return { b, i, hits };
      });
      const reordered = [...scored].sort((a, b) => b.hits - a.hits || a.i - b.i).map((s) => s.b);
      if (reordered.join("|") !== exp.bullets.join("|") && scored.some((s) => s.hits > 0)) {
        exp.bullets = reordered;
        changes.push(`Prioritised bullets mentioning job keywords for ${[exp.title, exp.company].filter(Boolean).join(" at ") || "your experience"}.`);
      }
    }
  }
  if (reworded) changes.push(`Rewrote ${reworded} bullet opening${reworded === 1 ? "" : "s"} with stronger action verbs.`);

  // 3) Tailor the summary using only existing facts.
  const role = titleCaseJobTitle(job?.title);
  const topSkills = [
    ...matched.filter((m) => data.skills.some((s) => s.toLowerCase() === m.toLowerCase())),
    ...data.skills,
  ].filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
  const existing = (data.summary || "").trim();
  let summary;
  if (existing) {
    summary = existing;
    if (role !== "the role" && !existing.toLowerCase().includes(role.toLowerCase())) {
      summary = `${existing.replace(/\s+$/, "")} Now targeting ${role} roles${topSkills.length ? ` where ${topSkills.join(", ")} drive results` : ""}.`;
    }
  } else {
    summary = `Professional targeting ${role} roles${topSkills.length ? `, with hands-on experience in ${topSkills.join(", ")}` : ""}.`;
  }
  summary = summary.slice(0, 900);
  if (summary !== data.summary) {
    data.summary = summary;
    changes.push("Updated your professional summary to align with the target role.");
  }

  if (data.headline && role !== "the role" && !data.headline.toLowerCase().includes(role.toLowerCase())) {
    // Keep the real headline; don't overwrite someone's actual job title.
  }

  return {
    data,
    changes,
    matchedKeywords: matched,
    missingKeywords: missing.slice(0, 14),
    method: "local",
  };
}

// Builds the prompt context for AI calls (kept short to save free-tier tokens).
export function resumeForPrompt(data) {
  const d = data || {};
  return {
    headline: d.headline || "",
    summary: d.summary || "",
    skills: d.skills || [],
    experience: (d.experience || []).map((e) => ({
      id: e.id,
      title: e.title,
      company: e.company,
      start: e.start,
      end: e.current ? "Present" : e.end,
      bullets: e.bullets || [],
    })),
    education: (d.education || []).map((e) => [e.degree, e.field, e.school].filter(Boolean).join(", ")).filter(Boolean),
  };
}

export function jobForPrompt(job) {
  return {
    title: job?.title || "",
    company: job?.company || "",
    location: job?.location || "",
    tags: job?.tags || [],
    description: String(job?.description || "").slice(0, 2600),
  };
}

export { STOPWORDS, WEAK_REWRITES };
