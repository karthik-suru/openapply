// Job aggregation from free, keyless public feeds + local search and matching.
// Sources: Remotive, Jobicy, Himalayas, Arbeitnow, RemoteOK, Greenhouse job
// boards and Ashby job boards (all public, no API keys required).
import { extractKeywords, containsTerm } from "./resume.js";
import { escapeLike } from "./util.js";
import { getMeta, setMeta, tx } from "./db.js";

export const SOURCE_LABELS = {
  remotive: "Remotive",
  jobicy: "Jobicy",
  himalayas: "Himalayas",
  arbeitnow: "Arbeitnow",
  remoteok: "RemoteOK",
  greenhouse: "Greenhouse",
  ashby: "Ashby",
  sample: "Sample",
};

// Public Greenhouse job boards. Verified live (keyless boards API) before being
// added here; each entry is one request per refresh.
const GREENHOUSE_BOARDS = [
  { token: "anthropic", name: "Anthropic" },
  { token: "stripe", name: "Stripe" },
  { token: "databricks", name: "Databricks" },
  { token: "cloudflare", name: "Cloudflare" },
  { token: "mongodb", name: "MongoDB" },
  { token: "okx", name: "OKX" },
  { token: "datadog", name: "Datadog" },
  { token: "elastic", name: "Elastic" },
  { token: "samsara", name: "Samsara" },
  { token: "toast", name: "Toast" },
  { token: "brex", name: "Brex" },
  { token: "gitlab", name: "GitLab" },
  { token: "binance", name: "Binance" },
  { token: "flexport", name: "Flexport" },
  { token: "robinhood", name: "Robinhood" },
  { token: "coinbase", name: "Coinbase" },
  { token: "affirm", name: "Affirm" },
  { token: "reddit", name: "Reddit" },
  { token: "lyft", name: "Lyft" },
  { token: "figma", name: "Figma" },
  { token: "pinterest", name: "Pinterest" },
  { token: "asana", name: "Asana" },
  { token: "twilio", name: "Twilio" },
  { token: "gusto", name: "Gusto" },
  { token: "dropbox", name: "Dropbox" },
  { token: "vercel", name: "Vercel" },
  { token: "chime", name: "Chime" },
  { token: "instacart", name: "Instacart" },
  { token: "discord", name: "Discord" },
  { token: "airtable", name: "Airtable" },
];

// Public Ashby job boards (posting API, keyless). Verified live before adding.
const ASHBY_BOARDS = [
  { token: "openai", name: "OpenAI" },
  { token: "harvey", name: "Harvey" },
  { token: "sierra", name: "Sierra" },
  { token: "ramp", name: "Ramp" },
  { token: "notion", name: "Notion" },
  { token: "perplexity", name: "Perplexity" },
  { token: "cohere", name: "Cohere" },
  { token: "langchain", name: "LangChain" },
  { token: "temporal", name: "Temporal" },
  { token: "decagon", name: "Decagon" },
  { token: "supabase", name: "Supabase" },
  { token: "modal", name: "Modal" },
  { token: "lovable", name: "Lovable" },
  { token: "elevenlabs", name: "ElevenLabs" },
  { token: "render", name: "Render" },
  { token: "suno", name: "Suno" },
  { token: "hex", name: "Hex" },
  { token: "vanta", name: "Vanta" },
  { token: "replit", name: "Replit" },
  { token: "linear", name: "Linear" },
  { token: "gamma", name: "Gamma" },
  { token: "railway", name: "Railway" },
  { token: "posthog", name: "PostHog" },
  { token: "prefect", name: "Prefect" },
  { token: "runway", name: "Runway" },
];

const REFRESH_MINUTES = 30;
const state = { inflight: null, lastAttempt: 0 };

function decodeEntities(s) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", bull: "•", copy: "©", reg: "®", trade: "™" };
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch { return " "; }
    })
    .replace(/&#(\d+);/g, (_, d) => {
      try { return String.fromCodePoint(parseInt(d, 10)); } catch { return " "; }
    })
    .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m);
}

export function stripHtml(input) {
  let s = String(input || "");
  for (let pass = 0; pass < 2; pass++) {
    s = s
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, " ");
    s = decodeEntities(s);
  }
  return s
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 9000);
}

function toISO(value) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString();
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

async function fetchJson(url, timeoutMs = 20000) {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "OpenApply/1.0 (self-hosted job aggregator)" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------- Providers (all normalized to one job shape) ----------

async function fetchRemotive() {
  const json = await fetchJson("https://remotive.com/api/remote-jobs?limit=150");
  return (json.jobs || []).map((j) => ({
    source: "remotive",
    external_id: `remotive-${j.id}`,
    title: String(j.title || "").trim(),
    company: String(j.company_name || "").trim(),
    company_logo: j.company_logo || "",
    location: String(j.candidate_required_location || "Remote").trim(),
    remote: 1,
    employment_type: String(j.job_type || "").replace(/_/g, " "),
    salary_min: null,
    salary_max: null,
    currency: "USD",
    tags: Array.isArray(j.tags) ? j.tags.slice(0, 12) : [],
    description: stripHtml(j.description),
    url: j.url || "",
    apply_url: j.url || "",
    posted_at: toISO(j.publication_date),
  }));
}

async function fetchJobicy() {
  const json = await fetchJson("https://jobicy.com/api/v2/remote-jobs?count=100");
  return (json.jobs || []).map((j) => ({
    source: "jobicy",
    external_id: `jobicy-${j.id}`,
    title: String(j.jobTitle || "").trim(),
    company: String(j.companyName || "").trim(),
    company_logo: j.companyLogo || "",
    location: String(j.jobGeo || "Remote").trim(),
    remote: 1,
    employment_type: Array.isArray(j.jobType) ? j.jobType.join(", ") : String(j.jobType || ""),
    salary_min: numOrNull(j.annualSalaryMin),
    salary_max: numOrNull(j.annualSalaryMax),
    currency: j.salaryCurrency || "USD",
    tags: [...(Array.isArray(j.jobIndustry) ? j.jobIndustry : []), j.jobLevel].filter(Boolean).slice(0, 12),
    description: stripHtml(j.jobDescription || j.jobExcerpt || ""),
    url: j.url || "",
    apply_url: j.url || "",
    posted_at: toISO(j.pubDate),
  }));
}

async function fetchHimalayas() {
  const json = await fetchJson("https://himalayas.app/jobs/api?limit=100");
  return (json.jobs || []).map((j) => {
    const guid = String(j.guid || j.applicationLink || j.title || "");
    return {
      source: "himalayas",
      external_id: `himalayas-${guid}`.slice(0, 240),
      title: String(j.title || "").trim(),
      company: String(j.companyName || "").trim(),
      company_logo: j.companyLogo || "",
      location: Array.isArray(j.locationRestrictions) && j.locationRestrictions.length ? j.locationRestrictions.join(", ") : "Remote",
      remote: 1,
      employment_type: String(j.employmentType || ""),
      salary_min: numOrNull(j.minSalary) && numOrNull(j.minSalary) >= 1000 ? numOrNull(j.minSalary) : null,
      salary_max: numOrNull(j.maxSalary) && numOrNull(j.maxSalary) >= 1000 ? numOrNull(j.maxSalary) : null,
      currency: j.currency || "USD",
      tags: [...(Array.isArray(j.categories) ? j.categories : []), ...(Array.isArray(j.seniority) ? j.seniority : [])].slice(0, 12),
      description: stripHtml(j.description || j.excerpt || ""),
      url: guid,
      apply_url: j.applicationLink || guid,
      posted_at: toISO(j.pubDate),
    };
  });
}

async function fetchArbeitnow() {
  const json = await fetchJson("https://www.arbeitnow.com/api/job-board-api");
  return (json.data || []).slice(0, 120).map((j) => ({
    source: "arbeitnow",
    external_id: `arbeitnow-${j.slug}`,
    title: String(j.title || "").trim(),
    company: String(j.company_name || "").trim(),
    company_logo: "",
    location: [j.location, j.remote ? "Remote" : ""].filter(Boolean).join(" · ") || "Unspecified",
    remote: j.remote || /\bremote\b/i.test(String(j.title || "")) ? 1 : 0,
    employment_type: Array.isArray(j.job_types) ? j.job_types.join(", ") : "",
    salary_min: null,
    salary_max: null,
    currency: "EUR",
    tags: Array.isArray(j.tags) ? j.tags.slice(0, 10) : [],
    description: stripHtml(j.description),
    url: j.url || "",
    apply_url: j.url || "",
    posted_at: toISO(j.created_at),
  }));
}

async function fetchRemoteOk() {
  const json = await fetchJson("https://remoteok.com/api");
  return (Array.isArray(json) ? json : [])
    .filter((j) => j && j.id && j.position)
    .slice(0, 100)
    .map((j) => ({
      source: "remoteok",
      external_id: `remoteok-${j.id}`,
      title: String(j.position || "").trim(),
      company: String(j.company || "").trim(),
      company_logo: j.company_logo || j.logo || "",
      location: String(j.location || "Remote").trim() || "Remote",
      remote: 1,
      employment_type: "",
      salary_min: numOrNull(j.salary_min),
      salary_max: numOrNull(j.salary_max),
      currency: "USD",
      tags: Array.isArray(j.tags) ? j.tags.slice(0, 12) : [],
      description: stripHtml(j.description),
      url: j.url || j.apply_url || "",
      apply_url: j.apply_url || j.url || "",
      posted_at: toISO(j.date || j.epoch),
    }));
}

async function fetchGreenhouse() {
  const results = [];
  const settled = await Promise.allSettled(
    GREENHOUSE_BOARDS.map(async (board) => {
      const json = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs?content=true`, 25000);
      return (json.jobs || []).map((j) => {
        const loc = j.location?.name || "Unspecified";
        const isRemote = /\bremote\b/i.test(loc) || /\bremote\b/i.test(String(j.title || ""));
        return {
          source: "greenhouse",
          external_id: `greenhouse-${board.token}-${j.id}`,
          title: String(j.title || "").trim(),
          company: board.name,
          company_logo: "",
          location: loc,
          remote: isRemote ? 1 : 0,
          employment_type: "",
          salary_min: null,
          salary_max: null,
          currency: "USD",
          tags: (j.departments || []).map((d) => d.name).filter(Boolean).slice(0, 6),
          description: stripHtml(decodeEntities(j.content || "")),
          url: j.absolute_url || "",
          apply_url: j.absolute_url || "",
          posted_at: toISO(j.updated_at || j.first_published),
        };
      });
    })
  );
  for (const s of settled) if (s.status === "fulfilled") results.push(...s.value);
  if (!results.length) throw new Error("No Greenhouse boards reachable");
  return results;
}

function ashbySalary(compensation) {
  const out = { min: null, max: null, currency: "USD" };
  const comps = compensation?.summaryComponents || compensation?.compensationTiers?.flatMap((t) => t.components || []) || [];
  for (const c of comps) {
    if (String(c.compensationType || "").toLowerCase() !== "salary") continue;
    const min = numOrNull(c.minValue);
    const max = numOrNull(c.maxValue);
    if (min) out.min = out.min ? Math.min(out.min, min) : min;
    if (max) out.max = out.max ? Math.max(out.max, max) : max;
    if (c.currencyCode) out.currency = String(c.currencyCode);
  }
  return out;
}

async function fetchAshby() {
  const results = [];
  const settled = await Promise.allSettled(
    ASHBY_BOARDS.map(async (board) => {
      const json = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${board.token}?includeCompensation=true`, 25000);
      return (json.jobs || [])
        .filter((j) => j && j.isListed !== false)
        .map((j) => {
          const extra = (j.secondaryLocations || []).map((s) => s.location).filter(Boolean);
          const location = [j.location, ...extra].filter(Boolean).join("; ") || "Unspecified";
          const isRemote = Boolean(j.isRemote) || /remote/i.test(String(j.workplaceType || ""));
          const salary = ashbySalary(j.compensation);
          return {
            source: "ashby",
            external_id: `ashby-${board.token}-${j.id}`,
            title: String(j.title || "").trim(),
            company: board.name,
            company_logo: "",
            location,
            remote: isRemote ? 1 : 0,
            employment_type: String(j.employmentType || "").replace(/([a-z])([A-Z])/g, "$1 $2"),
            salary_min: salary.min,
            salary_max: salary.max,
            currency: salary.currency,
            tags: [j.department, j.team, j.workplaceType].filter(Boolean).slice(0, 6),
            description: stripHtml(String(j.descriptionPlain || j.descriptionHtml || "")),
            url: j.jobUrl || "",
            apply_url: j.applyUrl || j.jobUrl || "",
            posted_at: toISO(j.publishedAt),
          };
        });
    })
  );
  for (const s of settled) if (s.status === "fulfilled") results.push(...s.value);
  if (!results.length) throw new Error("No Ashby boards reachable");
  return results;
}

const PROVIDERS = [
  { id: "remotive", fetch: fetchRemotive },
  { id: "jobicy", fetch: fetchJobicy },
  { id: "himalayas", fetch: fetchHimalayas },
  { id: "arbeitnow", fetch: fetchArbeitnow },
  { id: "remoteok", fetch: fetchRemoteOk },
  { id: "greenhouse", fetch: fetchGreenhouse },
  { id: "ashby", fetch: fetchAshby },
];

// ---------- Sample jobs (offline fallback, clearly labelled) ----------

function daysAgo(days) {
  return new Date(Date.now() - days * 864e5).toISOString();
}

function sampleJobs() {
  return [
    {
      external_id: "sample-frontend-engineer", title: "Senior Frontend Engineer", company: "Northwind Labs", location: "Remote (US, Canada)", remote: 1, employment_type: "full time", salary_min: 125000, salary_max: 165000, tags: ["React", "TypeScript", "Next.js", "Design Systems"], posted_at: daysAgo(1),
      description: "Northwind Labs is hiring a Senior Frontend Engineer to build fast, accessible product experiences for our analytics platform.\n\nWhat you'll do\n• Build and ship features in React, TypeScript and Next.js.\n• Own component quality in our design system and improve Core Web Vitals.\n• Partner with product and design to turn research into polished workflows.\n• Mentor engineers and raise the bar for testing and accessibility.\n\nWhat we're looking for\n• 5+ years of frontend experience with React and TypeScript.\n• Strong understanding of accessibility (WCAG), testing and performance profiling.\n• Experience with Node.js and REST APIs is a plus.",
    },
    {
      external_id: "sample-backend-engineer", title: "Backend Engineer, Payments", company: "Atlas Payments", location: "Remote (Worldwide)", remote: 1, employment_type: "full time", salary_min: 130000, salary_max: 175000, tags: ["Python", "PostgreSQL", "AWS", "Kubernetes"], posted_at: daysAgo(2),
      description: "Atlas Payments powers checkout for thousands of online businesses. We are looking for a Backend Engineer to design reliable payment APIs.\n\nResponsibilities\n• Design and build services in Python and PostgreSQL.\n• Operate services on AWS with Docker and Kubernetes.\n• Improve observability, SLOs and incident response.\n• Partner with risk and compliance teams on secure data handling.\n\nRequirements\n• 4+ years of backend engineering experience.\n• Production experience with Python, SQL, REST APIs and cloud infrastructure.\n• Familiarity with Terraform, CI/CD and distributed systems.",
    },
    {
      external_id: "sample-data-analyst", title: "Data Analyst", company: "Brightpath Analytics", location: "Remote (US)", remote: 1, employment_type: "full time", salary_min: 85000, salary_max: 110000, tags: ["SQL", "Python", "Tableau", "A/B Testing"], posted_at: daysAgo(1),
      description: "Brightpath Analytics helps retailers understand demand. As a Data Analyst you will turn messy data into decisions.\n\nWhat you'll do\n• Write SQL to model funnel, retention and revenue metrics.\n• Build Tableau dashboards used by executive and operations teams.\n• Design and analyse A/B tests with product managers.\n• Automate reporting with Python and dbt.\n\nQualifications\n• 3+ years in analytics with strong SQL and Excel skills.\n• Experience with Tableau or Power BI, statistics and experimentation.\n• Clear written communication and stakeholder management.",
    },
    {
      external_id: "sample-product-manager", title: "Product Manager, Growth", company: "Verve Commerce", location: "Remote (EU, UK)", remote: 1, employment_type: "full time", salary_min: 90000, salary_max: 120000, tags: ["Product Management", "A/B Testing", "Roadmapping", "SQL"], posted_at: daysAgo(3),
      description: "Verve Commerce is looking for a Growth Product Manager to own activation and conversion for our merchant platform.\n\nResponsibilities\n• Define and execute a roadmap for onboarding and activation experiments.\n• Run discovery interviews, usability testing and competitive analysis.\n• Prioritise with SQL and experimentation data; partner closely with engineering and design.\n• Communicate strategy and results to leadership.\n\nRequirements\n• 4+ years in product management, ideally B2B SaaS or e-commerce.\n• Track record of running A/B tests and using product analytics (Amplitude, Mixpanel, SQL).\n• Strong stakeholder management and written communication.",
    },
    {
      external_id: "sample-devops", title: "DevOps Engineer", company: "Cobalt Security", location: "Remote (Worldwide)", remote: 1, employment_type: "full time", salary_min: 115000, salary_max: 150000, tags: ["Kubernetes", "Terraform", "AWS", "CI/CD", "Observability"], posted_at: daysAgo(2),
      description: "Cobalt Security is hiring a DevOps Engineer to make our cloud platform boringly reliable.\n\nWhat you'll do\n• Own Kubernetes clusters, Terraform modules and AWS infrastructure.\n• Build CI/CD pipelines with GitHub Actions and improve deployment safety.\n• Set up Prometheus, Grafana and alerting for critical services.\n• Partner with engineers on cost optimisation and security best practices (IAM, zero trust).\n\nRequirements\n• 4+ years in DevOps, SRE or platform engineering.\n• Strong Linux, Docker, Kubernetes and Terraform skills.\n• Experience with observability and incident response.",
    },
    {
      external_id: "sample-ux-designer", title: "Product Designer", company: "Orbit Studio", location: "Remote (US, EU)", remote: 1, employment_type: "contract", salary_min: 80000, salary_max: 105000, tags: ["Figma", "User Research", "Design Systems", "Prototyping"], posted_at: daysAgo(4),
      description: "Orbit Studio is a remote design studio crafting developer tools. We need a Product Designer to own end-to-end product design.\n\nResponsibilities\n• Lead user research, usability testing and synthesis.\n• Design flows, wireframes and high-fidelity prototypes in Figma.\n• Maintain and evolve our design system with engineering.\n• Present work clearly and incorporate feedback from stakeholders.\n\nRequirements\n• 3+ years designing digital products; portfolio required.\n• Strong interaction design, visual design and accessibility fundamentals.\n• Experience working with engineers in Agile teams.",
    },
    {
      external_id: "sample-marketing-manager", title: "Lifecycle Marketing Manager", company: "Fernweh Travel", location: "Remote (US)", remote: 1, employment_type: "full time", salary_min: 95000, salary_max: 125000, tags: ["Email Marketing", "SEO", "Content Marketing", "Google Analytics"], posted_at: daysAgo(3),
      description: "Fernweh Travel helps people plan meaningful trips. We are looking for a Lifecycle Marketing Manager to grow activation and repeat bookings.\n\nWhat you'll do\n• Own email and lifecycle campaigns from strategy to reporting.\n• Improve SEO and content performance in partnership with writers.\n• Build reporting dashboards in Google Analytics and Looker.\n• Run experiments on onboarding, retention and win-back journeys.\n\nRequirements\n• 4+ years in growth, lifecycle or digital marketing.\n• Experience with email marketing platforms, CRM segmentation and A/B testing.\n• Strong copywriting and analytical skills.",
    },
    {
      external_id: "sample-customer-success", title: "Customer Success Manager", company: "Lumen Health", location: "Hybrid — Austin, TX", remote: 0, employment_type: "full time", salary_min: 75000, salary_max: 95000, tags: ["Customer Success", "Onboarding", "Retention", "Salesforce"], posted_at: daysAgo(5),
      description: "Lumen Health provides scheduling software to clinics. As a Customer Success Manager you will help clinics get measurable value from our platform.\n\nResponsibilities\n• Own onboarding, adoption and renewal for a portfolio of 40+ clinics.\n• Run quarterly business reviews and health checks.\n• Partner with product to relay customer feedback and reduce churn.\n• Track activity and forecasts in Salesforce.\n\nRequirements\n• 3+ years in customer success, account management or consulting.\n• Excellent communication, organisation and problem-solving skills.\n• Experience with Salesforce or HubSpot is a plus.",
    },
    {
      external_id: "sample-ml-engineer", title: "Machine Learning Engineer", company: "Quill AI", location: "Remote (Worldwide)", remote: 1, employment_type: "full time", salary_min: 140000, salary_max: 185000, tags: ["Python", "PyTorch", "LLM", "RAG", "MLOps"], posted_at: daysAgo(1),
      description: "Quill AI builds writing assistants for support teams. We are hiring a Machine Learning Engineer to own retrieval and evaluation.\n\nWhat you'll do\n• Build RAG pipelines and evaluation harnesses for LLM features.\n• Fine-tune and serve models with PyTorch and vLLM on AWS.\n• Improve latency and cost while maintaining quality.\n• Collaborate with product on prompt engineering and guardrails.\n\nRequirements\n• 3+ years building ML systems in production with Python.\n• Experience with LLMs, embeddings, vector search and MLOps.\n• Strong software engineering fundamentals and clear communication.",
    },
    {
      external_id: "sample-financial-analyst", title: "Financial Analyst", company: "Harbor Logistics", location: "New York, NY (On-site)", remote: 0, employment_type: "full time", salary_min: 80000, salary_max: 100000, tags: ["Financial Modeling", "Excel", "Forecasting", "Budgeting"], posted_at: daysAgo(6),
      description: "Harbor Logistics is looking for a Financial Analyst to support planning and decision-making across our freight network.\n\nResponsibilities\n• Build monthly forecasting and budgeting models in Excel.\n• Analyse revenue, cost-to-serve and capital projects.\n• Prepare variance reports and present insights to finance leadership.\n• Partner with operations on process improvement and cost savings.\n\nRequirements\n• 2+ years in FP&A, corporate finance or accounting.\n• Advanced Excel and financial modeling skills; SQL is a plus.\n• Bachelor's degree in Finance, Accounting or Economics.",
    },
  ].map((j) => ({
    source: "sample",
    company_logo: "",
    currency: "USD",
    url: "",
    apply_url: "",
    ...j,
    tags: JSON.stringify(j.tags),
  }));
}

// ---------- Refresh & persistence ----------

// Stored descriptions are capped so the jobs table stays small on disk. The
// matcher only compares a prefix, the detail view returns 600 chars, and LLM
// prompts use 2,600 — more than that is dead weight that bloats WAL on every
// feed refresh.
export const MAX_JOB_DESCRIPTION = 2600;
export function capDescription(text) {
  return String(text || "").slice(0, MAX_JOB_DESCRIPTION);
}

function upsertJobStmt(db) {
  // The WHERE clause keeps unchanged rows from being rewritten. A feed refresh
  // re-sends all ~12k jobs; rewriting every row each time generated ~70 MB of
  // WAL per refresh and filled the database volume. Rows are only rewritten
  // when their content changes, or once per day so last_seen_at stays fresh.
  return db.prepare(`
    INSERT INTO jobs (source, external_id, title, company, company_logo, location, remote, employment_type,
      salary_min, salary_max, currency, tags, description, url, apply_url, posted_at, fetched_at, first_seen_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source, external_id) DO UPDATE SET
      title = excluded.title, company = excluded.company, company_logo = excluded.company_logo,
      location = excluded.location, remote = excluded.remote, employment_type = excluded.employment_type,
      salary_min = excluded.salary_min, salary_max = excluded.salary_max, currency = excluded.currency,
      tags = excluded.tags, description = excluded.description, url = excluded.url,
      apply_url = excluded.apply_url, posted_at = excluded.posted_at, fetched_at = excluded.fetched_at,
      last_seen_at = excluded.last_seen_at
    WHERE jobs.title IS DISTINCT FROM excluded.title
       OR jobs.company IS DISTINCT FROM excluded.company
       OR jobs.company_logo IS DISTINCT FROM excluded.company_logo
       OR jobs.location IS DISTINCT FROM excluded.location
       OR jobs.remote IS DISTINCT FROM excluded.remote
       OR jobs.employment_type IS DISTINCT FROM excluded.employment_type
       OR jobs.salary_min IS DISTINCT FROM excluded.salary_min
       OR jobs.salary_max IS DISTINCT FROM excluded.salary_max
       OR jobs.currency IS DISTINCT FROM excluded.currency
       OR jobs.tags IS DISTINCT FROM excluded.tags
       OR jobs.description IS DISTINCT FROM excluded.description
       OR jobs.url IS DISTINCT FROM excluded.url
       OR jobs.apply_url IS DISTINCT FROM excluded.apply_url
       OR jobs.posted_at IS DISTINCT FROM excluded.posted_at
       OR substr(jobs.last_seen_at, 1, 10) <> substr(excluded.last_seen_at, 1, 10)
  `);
}

export async function ensureSamples(db) {
  const stmt = upsertJobStmt(db);
  const now = new Date().toISOString();
  await tx(db, async () => {
    for (const j of sampleJobs()) {
      await stmt.run(
        "sample", j.external_id, j.title, j.company, j.company_logo || "", j.location, j.remote, j.employment_type,
        j.salary_min, j.salary_max, j.currency, j.tags, j.description, j.url, j.apply_url || "", j.posted_at,
        now, now, now
      );
    }
  });
}

export async function getSourcesStatus(db) {
  let status = [];
  try {
    status = JSON.parse((await getMeta(db, "jobs_sources", "[]")) || "[]");
  } catch {
    status = [];
  }
  const counts = await db.prepare("SELECT source, COUNT(*) AS count FROM jobs GROUP BY source").all();
  const countMap = Object.fromEntries(counts.map((c) => [c.source, Number(c.count)]));
  const hasLive = counts.some((c) => c.source !== "sample" && Number(c.count) > 0);
  return {
    lastRefresh: (await getMeta(db, "jobs_last_refresh", "")) || "",
    hasLive,
    providers: status.map((s) => ({ ...s, label: SOURCE_LABELS[s.id] || s.id, count: countMap[s.id] || 0 })),
    stored: countMap,
  };
}

export async function getUserLastSeenAt(db, userId) {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").get(`last_seen_at_${userId}`);
  return row ? row.value : "";
}

export async function setUserLastSeenAt(db, userId, timestamp) {
  await db.prepare(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(`last_seen_at_${userId}`, timestamp);
}

export async function refreshJobs(db, { force = false } = {}) {
  const last = Date.parse((await getMeta(db, "jobs_last_refresh", "")) || 0) || 0;
  const fresh = Date.now() - last < REFRESH_MINUTES * 60 * 1000;
  if (!force && fresh) return getSourcesStatus(db);
  if (state.inflight) return state.inflight;

  state.inflight = (async () => {
    const offline = process.env.OPENAPPLY_OFFLINE === "1";
    const status = [];
    if (offline) {
      await ensureSamples(db);
      await setMeta(db, "jobs_last_refresh", new Date().toISOString());
      await setMeta(db, "jobs_sources", JSON.stringify([{ id: "sample", ok: true, error: "", offline: true }]));
      return getSourcesStatus(db);
    }
    const settled = await Promise.allSettled(
      PROVIDERS.map(async (p) => {
        const rows = await p.fetch();
        return { id: p.id, rows };
      })
    );
    const stmt = upsertJobStmt(db);
    const now = new Date().toISOString();
    let anyOk = false;
    for (let i = 0; i < settled.length; i++) {
      const s = settled[i];
      const id = PROVIDERS[i].id;
      if (s.status === "fulfilled" && s.value.rows.length) {
        anyOk = true;
        try {
          await tx(db, async () => {
            for (const j of s.value.rows) {
              if (!j.title || !j.company) continue;
              await stmt.run(
                id, String(j.external_id).slice(0, 240), String(j.title).slice(0, 200), String(j.company).slice(0, 160),
                String(j.company_logo || "").slice(0, 500), String(j.location || "").slice(0, 200), j.remote ? 1 : 0,
                String(j.employment_type || "").slice(0, 80), j.salary_min ?? null, j.salary_max ?? null,
                String(j.currency || "USD").slice(0, 8), JSON.stringify(j.tags || []).slice(0, 2000),
                capDescription(j.description), String(j.url || "").slice(0, 600), String(j.apply_url || j.url || "").slice(0, 600),
                j.posted_at || now, now, now, now
              );
            }
          });
        } catch (err) {
          status.push({ id, ok: false, error: `Database error: ${err.message}` });
          continue;
        }
        status.push({ id, ok: true, count: s.value.rows.length, error: "" });
      } else {
        const error = s.status === "rejected" ? String(s.reason?.message || s.reason).slice(0, 160) : "Empty feed";
        status.push({ id, ok: false, error });
      }
    }
    await ensureSamples(db);
    await setMeta(db, "jobs_last_refresh", new Date().toISOString());
    await setMeta(db, "jobs_sources", JSON.stringify(status));
    if (!anyOk) console.warn("[jobs] All live feeds failed; using sample listings.", status.map((s) => `${s.id}: ${s.error}`).join("; "));
    return getSourcesStatus(db);
  })();

  try {
    return await state.inflight;
  } finally {
    state.inflight = null;
  }
}

// ---------- Matching & search ----------

function parseJob(row) {
  if (!row) return null;
  let tags = [];
  try {
    tags = JSON.parse(row.tags || "[]");
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    source: row.source,
    sourceLabel: SOURCE_LABELS[row.source] || row.source,
    title: row.title,
    company: row.company,
    companyLogo: row.company_logo || "",
    location: row.location || "",
    remote: Boolean(row.remote),
    employmentType: row.employment_type || "",
    salaryMin: row.salary_min ?? null,
    salaryMax: row.salary_max ?? null,
    currency: row.currency || "USD",
    tags: Array.isArray(tags) ? tags : [],
    description: row.description || "",
    url: row.url || "",
    applyUrl: row.apply_url || row.url || "",
    postedAt: row.posted_at || "",
    fetchedAt: row.fetched_at || "",
  };
}

export function computeMatch(job, profile = {}) {
  const title = String(job.title || "").toLowerCase();
  const text = `${job.title} ${job.company} ${(job.tags || []).join(" ")} ${job.location} ${job.description || ""}`.toLowerCase();
  const targetRoles = Array.isArray(profile.target_roles) ? profile.target_roles.filter(Boolean) : [];
  const skills = Array.isArray(profile.skills) ? profile.skills.filter(Boolean) : [];
  const targetLocations = Array.isArray(profile.target_locations) ? profile.target_locations.filter(Boolean) : [];

  // Role fit (35)
  let roleScore = 20;
  let roleReason = "No target roles set yet — add them to sharpen matching.";
  if (targetRoles.length) {
    let best = 0;
    let bestRole = "";
    for (const role of targetRoles) {
      const tokens = role.toLowerCase().match(/[a-z][a-z0-9+#.]{1,}/g) || [];
      if (!tokens.length) continue;
      const hits = tokens.filter((t) => containsTerm(title, t) || containsTerm(text.slice(0, 600), t)).length;
      const phrase = containsTerm(title, role.toLowerCase()) ? 1 : 0;
      const score = Math.min(1, (hits / tokens.length) * 0.75 + phrase * 0.35);
      if (score > best) {
        best = score;
        bestRole = role;
      }
    }
    roleScore = Math.round(35 * best);
    roleReason = best >= 0.8 ? `Strong title match for “${bestRole}”.` : best > 0 ? `Partial match for “${bestRole}”.` : "Title does not clearly match your target roles.";
  }

  // Skills fit (35)
  let skillsScore = 18;
  let matchedSkills = [];
  let missingSkills = [];
  if (skills.length) {
    matchedSkills = skills.filter((s) => containsTerm(text, s.toLowerCase()));
    missingSkills = skills.filter((s) => !matchedSkills.includes(s));
    const denom = Math.min(6, skills.length);
    skillsScore = Math.round(35 * Math.min(1, matchedSkills.length / denom));
  }

  // Location fit (15)
  let locationScore = 8;
  let locationReason = "No location preference set.";
  if (job.remote) {
    if (profile.remote_only) {
      locationScore = 15;
      locationReason = "Remote role matches your remote-only preference.";
    } else {
      locationScore = 12;
      locationReason = "Remote role.";
    }
  } else if (profile.remote_only) {
    locationScore = 0;
    locationReason = "On-site role, but you prefer remote only.";
  } else if (targetLocations.length) {
    const loc = String(job.location || "").toLowerCase();
    const hit = targetLocations.some((l) => loc.includes(l.toLowerCase()));
    locationScore = hit ? 15 : 5;
    locationReason = hit ? "Location matches your target locations." : "Location differs from your target locations.";
  } else {
    locationScore = 8;
    locationReason = "On-site/hybrid role.";
  }

  // Salary fit (5)
  let salaryScore = 3;
  const minSalary = Number(profile.min_salary) || 0;
  if (minSalary > 0 && job.salaryMax) {
    if (job.salaryMax >= minSalary) {
      salaryScore = 5;
    } else {
      salaryScore = 0;
    }
  } else if (minSalary > 0 && !job.salaryMax) {
    salaryScore = 3;
  }

  // Recency (10)
  let recencyScore = 4;
  if (job.postedAt) {
    const days = (Date.now() - Date.parse(job.postedAt)) / 864e5;
    if (Number.isFinite(days)) recencyScore = days <= 7 ? 10 : days <= 30 ? 7 : days <= 90 ? 4 : 2;
  }

  const score = Math.max(0, Math.min(100, roleScore + skillsScore + locationScore + salaryScore + recencyScore));
  return {
    score,
    label: score >= 80 ? "Great match" : score >= 60 ? "Good match" : score >= 40 ? "Fair match" : "Low match",
    breakdown: [
      { key: "role", label: "Role fit", score: roleScore, max: 35, note: roleReason },
      { key: "skills", label: "Skills fit", score: skillsScore, max: 35, note: skills.length ? (matchedSkills.length ? `${matchedSkills.length} of your skills appear in the posting.` : "None of your listed skills appear in the posting.") : "Add skills to your profile." },
      { key: "location", label: "Location", score: locationScore, max: 15, note: locationReason },
      { key: "salary", label: "Salary", score: salaryScore, max: 5, note: minSalary > 0 ? (job.salaryMax ? (job.salaryMax >= minSalary ? "Pay range meets your minimum." : "Pay range is below your minimum.") : "Salary not listed.") : "No minimum salary set." },
      { key: "recency", label: "Freshness", score: recencyScore, max: 10, note: job.postedAt ? "Based on posting date." : "Posting date unknown." },
    ],
    matchedSkills,
    missingSkills: missingSkills.slice(0, 8),
  };
}

async function attachUserState(db, jobs, userId) {
  if (!userId || !jobs.length) return jobs;
  const savedRows = await db.prepare("SELECT job_id FROM saved_jobs WHERE user_id = ?").all(userId);
  const savedSet = new Set(savedRows.map((r) => r.job_id));
  const appRows = await db.prepare("SELECT id, job_id, status, cover_letter_id, resume_id FROM applications WHERE user_id = ? ORDER BY id DESC").all(userId);
  const appMap = new Map();
  for (const a of appRows) if (!appMap.has(a.job_id)) appMap.set(a.job_id, { id: a.id, status: a.status });
  return jobs.map((j) => ({
    ...j,
    saved: savedSet.has(j.id),
    application: appMap.get(j.id) || null,
  }));
}

export async function getProfileForMatching(db, userId) {
  const row = await db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(userId);
  const defaults = { target_roles: [], target_locations: [], skills: [], remote_only: 0, min_salary: 0, years_experience: 0 };
  if (!row) return defaults;
  let roles = [], locs = [], skills = [];
  try { roles = JSON.parse(row.target_roles || "[]"); } catch { /* ignore */ }
  try { locs = JSON.parse(row.target_locations || "[]"); } catch { /* ignore */ }
  try { skills = JSON.parse(row.skills || "[]"); } catch { /* ignore */ }
  if (!skills.length) {
    const resume = await db.prepare("SELECT data FROM resumes WHERE user_id = ? ORDER BY is_default DESC, id ASC LIMIT 1").get(userId);
    if (resume) {
      try {
        const data = JSON.parse(resume.data);
        if (Array.isArray(data.skills)) skills = data.skills;
        if (!roles.length && data.experience?.[0]?.title) roles = [data.experience[0].title];
      } catch { /* ignore */ }
    }
  }
  return {
    target_roles: roles,
    target_locations: locs,
    skills,
    remote_only: row.remote_only ? 1 : 0,
    min_salary: row.min_salary || 0,
    years_experience: row.years_experience || 0,
  };
}

export async function listJobs(db, opts = {}, profile = {}) {
  const userId = opts.userId || null;
  const q = String(opts.q || "").trim().toLowerCase();
  const source = String(opts.source || "").trim();
  const remoteRaw = String(opts.remote ?? "").trim().toLowerCase();
  const remote = ["1", "true", "remote", "yes"].includes(remoteRaw)
    ? "remote"
    : ["0", "onsite", "false"].includes(remoteRaw)
      ? "onsite"
      : "";
  const minSalary = Number(opts.minSalary) || 0;
  const sort = ["match", "newest", "salary"].includes(opts.sort) ? opts.sort : "match";
  const limit = Math.min(100, Math.max(1, Number(opts.limit) || 24));
  const offset = Math.max(0, Number(opts.offset) || 0);
  const fresher = String(opts.fresher || "").trim().toLowerCase();
  const india = String(opts.india || "").trim().toLowerCase();

  const hasLive = Number((await db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE source != 'sample'").get()).c) > 0;
  const where = [];
  const params = [];
  if (source) {
    where.push("j.source = ?");
    params.push(source);
  } else if (hasLive) {
    where.push("j.source != 'sample'");
  }
  if (q) {
    const tokens = q.split(/\s+/).filter(Boolean).slice(0, 5);
    for (const t of tokens) {
      const like = `%${escapeLike(t)}%`;
      where.push("(lower(j.title) LIKE ? ESCAPE '\\' OR lower(j.company) LIKE ? ESCAPE '\\' OR lower(j.tags) LIKE ? ESCAPE '\\' OR lower(j.location) LIKE ? ESCAPE '\\' OR lower(substr(j.description, 1, 1600)) LIKE ? ESCAPE '\\')");
      params.push(like, like, like, like, like);
    }
  }
  if (remote === "remote") where.push("j.remote = 1");
  else if (remote === "onsite") where.push("j.remote = 0");
  // Fresher filter (0-2 years) based on job title/description
  if (fresher === "yes") {
    where.push(`(lower(j.title) LIKE '%intern%' OR lower(j.title) LIKE '%graduate%' OR lower(j.title) LIKE '%entry.level%' OR lower(j.title) LIKE '%fresher%' OR lower(j.description) LIKE '%0-2 years%' OR lower(j.description) LIKE '%1-2 years%' OR lower(j.description) LIKE '%no experience required%')`);
  } else if (fresher === "no") {
    where.push(`(lower(j.title) LIKE '%senior%' OR lower(j.title) LIKE '%lead%' OR lower(j.title) LIKE '%3+ years%' OR lower(j.title) LIKE '%5+ years%' OR lower(j.description) LIKE '%3+ years%' OR lower(j.description) LIKE '%5+ years%')`);
  }
  // India filter based on job location
  if (india === "yes") {
    where.push(`(lower(j.location) LIKE '%india%' OR lower(j.location) LIKE '%bengaluru%' OR lower(j.location) LIKE '%mumbai%' OR lower(j.location) LIKE '%delhi%' OR lower(j.location) LIKE '%hyderabad%' OR lower(j.location) LIKE '%chennai%')`);
  } else if (india === "no") {
    // exclude jobs with India in location when user wants non-India
  }
  if (minSalary > 0) {
    where.push("(j.salary_max IS NULL OR j.salary_max >= ?)");
    params.push(minSalary);
  }
  if (opts.saved && userId) {
    where.push("EXISTS (SELECT 1 FROM saved_jobs s WHERE s.job_id = j.id AND s.user_id = ?)");
    params.push(userId);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const rows = await db
    .prepare(
      `SELECT j.id, j.source, j.external_id, j.title, j.company, j.company_logo, j.location, j.remote, j.employment_type,
              j.salary_min, j.salary_max, j.currency, j.tags, substr(j.description, 1, 1600) AS description,
              j.url, j.apply_url, j.posted_at, j.fetched_at
       FROM jobs j ${whereSql} ORDER BY j.posted_at DESC LIMIT 1800`
    )
    .all(...params);

  let jobs = rows.map(parseJob).map((j) => ({ ...j, match: computeMatch(j, profile) }));
  if (sort === "match") {
    jobs.sort((a, b) => b.match.score - a.match.score || Date.parse(b.postedAt || 0) - Date.parse(a.postedAt || 0));
  } else if (sort === "salary") {
    jobs.sort((a, b) => (b.salaryMax || 0) - (a.salaryMax || 0));
  }
  const total = jobs.length;
  const page = jobs.slice(offset, offset + limit);
  const withState = await attachUserState(db, page, userId);
  return {
    jobs: withState.map((j) => ({ ...j, description: (j.description || "").slice(0, 600) })),
    total,
    offset,
    limit,
    hasLive,
    sort,
  };
}

export async function getJobById(db, id, profile = {}, userId = null) {
  const row = await db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!row) return null;
  const job = parseJob(row);
  job.match = computeMatch(job, profile);
  const [withState] = await attachUserState(db, [job], userId);
  return withState;
}

export async function getJobRowForKit(db, id) {
  const row = await db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  return parseJob(row);
}

export function getSuggestions(db, job, limit = 3) {
  const keywords = extractKeywords(`${job.title} ${(job.tags || []).join(" ")} ${job.description || ""}`, 12).map((k) => k.term);
  return keywords.slice(0, limit);
}

// ---------- Fresher & India classification ----------

// Terms that indicate a job is NOT for freshers (reject)
const FRESHER_REJECT_TERMS = [
  /senior/i, /lead/i, /principal/i, /director/i, /vp/i, / vice president/i,
  /\b3\+?\s*years/i, /\b5\+?\s*years/i, /\b4\+?\s*years/i,
  /master\b/, /phd\b/, /mba\b/, /\b\d+\s*years\b/i,
];

// Terms that indicate a job IS for freshers (keep)
const FRESHER_KEEP_TERMS = [
  /intern/i, /graduate/i, /entry.level/i, /fresher/i, /0\+?\s*to\+?\s*2/i,
  /0\-2/i, /1\-2/i, /0-2/i, /1-2/i,
];

// India-related location terms
const INDIA_LOCATION_TERMS = [
  /\bindia\b/i, /\bbangalore\b/i, /\bmumbai\b/i, /\bdelhi\b/i, /\bhyderabad\b/i,
  /\bchennai\b/i, /\bkolkata\b/i, /\bpune\b/i, /\bahmedabad\b/i,
];

/** Classify a job for "Fresher (0-2 years)" eligibility.
 *  Returns { kind: "yes"|"no"|"unknown", matched: phrase }.
 *  Decision is based on the JOB's title, location and description only.
 */
export function classifyFresherJob(job) {
  const title = String(job.title || "").toLowerCase();
  const location = String(job.location || "").toLowerCase();
  const description = (job.description || "").toLowerCase();
  const text = `${title} ${location} ${description}`;

  // Check for keep terms first
  for (const term of FRESHER_KEEP_TERMS) {
    if (term.test(text)) {
      const matched = text.match(term)[0];
      return { kind: "yes", matched: matched.replace(/\s+/g, " ").trim() };
    }
  }

  // Check for reject terms
  for (const term of FRESHER_REJECT_TERMS) {
    if (term.test(text)) {
      const matched = text.match(term)[0];
      return { kind: "no", matched: matched.replace(/\s+/g, " ").trim() };
    }
  }

  // Default: unknown — let the user decide, or apply heuristic
  return { kind: "unknown", matched: "" };
}

/** Classify a job for "India or India-eligible".
 *  Returns { kind: "yes"|"no"|"unknown", matched: phrase }.
 *  Decision is based on the JOB's location field only.
 */
export function classifyIndiaJob(job) {
  const location = String(job.location || "").toLowerCase();
  const title = String(job.title || "").toLowerCase();

  // Check location for India terms
  for (const term of INDIA_LOCATION_TERMS) {
    if (term.test(location)) {
      const matched = location.match(term)[0];
      return { kind: "yes", matched: matched.replace(/\s+/g, " ").trim() };
    }
  }

  // Check job title for Indian company names or indicators
  const indiaCompanyIndicators = ["infosys", "tcs", "wipro", "hcl", "tech mahindra", "mindtree"];
  for (const indicator of indiaCompanyIndicators) {
    if (title.includes(indicator)) {
      return { kind: "yes", matched: indicator };
    }
  }

  // If location contains a known Indian city/state
  const indiaCityTerms = ["bengaluru", "mumbai", "delhi", "hyderabad", "chennai", "bangalore"];
  for (const city of indiaCityTerms) {
    if (location.includes(city)) {
      return { kind: "yes", matched: city };
    }
  }

  // No India indicator found
  return { kind: "no", matched: "" };
}
