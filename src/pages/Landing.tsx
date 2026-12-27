import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bot,
  Briefcase,
  Check,
  ClipboardCheck,
  Database,
  FileText,
  Gauge,
  Mail,
  MessagesSquare,
  Search,
  ShieldCheck,
  Sparkles,
  Wand2,
  Wrench,
  X,
} from "lucide-react";
import { Logo } from "../components/Logo";
import { Spinner } from "../components/Bits";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../lib/api";
import { scoreTone } from "../lib/format";

const SOURCES = ["Remotive", "Jobicy", "Himalayas", "Arbeitnow", "RemoteOK", "Greenhouse"];

const FEATURES = [
  {
    icon: <Search size={20} />,
    tint: "indigo",
    title: "A live job feed, aggregated",
    text: "Open roles pulled from six public, keyless job APIs and refreshed automatically — with search, filters, save-for-later and match scores.",
  },
  {
    icon: <Gauge size={20} />,
    tint: "lime",
    title: "Match scores you can inspect",
    text: "Every role is scored 0–100 against your target titles, skills, location, salary floor and freshness, with a breakdown of why.",
  },
  {
    icon: <FileText size={20} />,
    tint: "blue",
    title: "ATS-ready resume builder",
    text: "A clean, single-column resume editor with live preview, PDF export, and an ATS score that checks keywords, impact and formatting.",
  },
  {
    icon: <Wand2 size={20} />,
    tint: "amber",
    title: "Tailored resumes in one click",
    text: "Reorders your real skills and bullets around a job description. With an AI key it rewrites; without one, the built-in engine still does the work — and it never invents experience.",
  },
  {
    icon: <Mail size={20} />,
    tint: "pink",
    title: "Cover letter studio",
    text: "Generate a role-specific letter in four tones, edit it, run a cover-letter check, then copy or download it as plain text.",
  },
  {
    icon: <ClipboardCheck size={20} />,
    tint: "green",
    title: "Application kits, prepared",
    text: "One click (or “auto-prepare top matches”) creates a tailored resume, a matching cover letter and a tracked application record for each role.",
  },
  {
    icon: <MessagesSquare size={20} />,
    tint: "violet",
    title: "Interview practice with feedback",
    text: "Role-specific question sets, STAR outlines, sample answers, and structured feedback on your own written answers.",
  },
  {
    icon: <Bot size={20} />,
    tint: "slate",
    title: "Bring your own AI — or none",
    text: "Plug in a free OpenRouter model, Google Gemini, Groq, or local Ollama. With no key, deterministic templates keep every feature working.",
  },
];

const STEPS = [
  { n: "01", title: "Import who you are", text: "Fill in your profile and build a master resume in the editor. Or click “Try the live demo” and explore with a fully loaded sample account." },
  { n: "02", title: "Scan matched roles", text: "The feed refreshes from six public job APIs. Sort by match, filter remote or salary, save the ones worth a closer look." },
  { n: "03", title: "Prepare your kit", text: "Generate a tailored resume, cover letter and application record for a role — or let auto-prepare build kits for your top matches." },
  { n: "04", title: "Review, send, track", text: "Read everything, download your PDFs, apply on the original posting, then mark it submitted and track interviews through to offer." },
];

const COMPARE: { label: string; them: string; us: string }[] = [
  { label: "Cost", them: "Paid subscription and/or application credits", us: "$0 — MIT-licensed, every feature unlocked" },
  { label: "Hosting", them: "Vendor-hosted SaaS", us: "Self-hosted: your machine, a home server, or a free-tier host" },
  { label: "AI", them: "Built-in AI included with the plan", us: "Bring your own free key (OpenRouter, Gemini, Groq, Ollama) — or use built-in templates with no key" },
  { label: "Job data", them: "Internal job board", us: "Six public, keyless job feeds + Greenhouse boards, normalised locally" },
  { label: "“Auto-apply”", them: "Automated applications using credits", us: "Assisted: auto-prepares kits for top matches; you review and submit on the original posting" },
  { label: "Your data", them: "Stored on the vendor's servers", us: "Stored in one SQLite file you own; one-click JSON export" },
  { label: "Automation / MCP", them: "Hosted MCP server with OAuth", us: "Local MCP server using a personal API token" },
  { label: "Open source", them: "Proprietary", us: "MIT — read it, audit it, change it, share it" },
];

const FAQS = [
  {
    q: "Is OpenApply really free?",
    a: "Yes. The code is MIT-licensed and every feature is unlocked. There is no billing code, no credit counter and no paywall. Your only possible costs are optional: an AI provider (free tiers from OpenRouter, Google Gemini and Groq work fine, or run Ollama locally for free) and hosting if you put it on the public internet.",
  },
  {
    q: "Do I need an AI API key?",
    a: "No. OpenApply ships with a deterministic engine for tailoring resumes, writing cover letters, scoring ATS compatibility, evaluating interview answers and powering the tools. Add a free key in Settings only when you want AI-rewritten copy — and if the AI provider fails or hits a rate limit, the app automatically falls back to the built-in engine.",
  },
  {
    q: "What does “auto-apply” actually do?",
    a: "It does the preparation work automatically, not the submission. OpenApply finds your strongest matches and creates a tailored resume, a matching cover letter and an application record for each one. You review the kit, download the PDFs, open the original posting, submit it yourself, and then mark the application as submitted. It does not log into job boards or send applications on your behalf — that would violate most job-board terms and could misrepresent you to employers.",
  },
  {
    q: "Where do the jobs come from?",
    a: "From public, keyless feeds: Remotive, Jobicy, Himalayas, Arbeitnow, RemoteOK and Greenhouse company job boards. Listings link back to the original posting where you apply. If every feed is unreachable (for example offline), the app falls back to clearly labelled sample listings so you can still explore every feature.",
  },
  {
    q: "Is my data private?",
    a: "Your profile, resumes, letters and applications live in your own SQLite file or PostgreSQL database on the machine that runs OpenApply. Nothing is sent anywhere except the AI provider you configure and the public job feeds. Passwords are hashed with scrypt; API keys are never returned to the browser after saving.",
  },
  {
    q: "Can I deploy it for friends or a team?",
    a: "Yes. It is a standard Node.js app with a single SQLite file. Put it behind HTTPS (for example a free-tier host or a reverse proxy) and set NODE_ENV=production so session cookies are marked Secure.",
  },
];

export function Landing() {
  const { user, demo } = useAuth();
  const navigate = useNavigate();
  const [demoBusy, setDemoBusy] = useState(false);
  const [err, setErr] = useState("");

  async function openDemo() {
    setErr("");
    setDemoBusy(true);
    try {
      await demo();
      navigate("/app");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="landing">
      <nav className="lp-nav" aria-label="Primary">
        <div className="lp-wrap lp-nav__inner">
          <Link to="/" className="lp-nav__brand" aria-label="OpenApply home">
            <Logo variant="dark" />
          </Link>
          <div className="lp-nav__links">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#compare">Why free</a>
            <a href="#faq">FAQ</a>
          </div>
          <div className="lp-nav__cta">
            {user ? (
              <Link to="/app" className="btn btn--lime btn--sm">
                Open app <ArrowRight size={15} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="lp-nav__signin">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn--lime btn--sm">
                  Start free
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      <header className="lp-hero">
        <div className="lp-hero__glow lp-hero__glow--a" />
        <div className="lp-hero__glow lp-hero__glow--b" />
        <div className="lp-hero__grid-bg" />
        <div className="lp-wrap lp-hero__inner">
          <div className="lp-hero__copy">
            <span className="lp-eyebrow">
              <span className="lp-eyebrow__dot" /> Open source · Self-hosted · $0 forever
            </span>
            <h1>
              Your job search, on autopilot.
              <span className="lp-hero__accent">Without the subscription.</span>
            </h1>
            <p className="lp-hero__lead">
              OpenApply is a free, self-hosted career copilot: a live job feed with match scores, an ATS resume builder, one-click
              application kits, cover letters, interview practice and a free career toolbox. Bring your own AI — or none at all.
            </p>
            <div className="lp-hero__actions">
              <button type="button" className="btn btn--lime btn--lg" onClick={openDemo} disabled={demoBusy}>
                {demoBusy ? <Spinner size={18} /> : <Sparkles size={18} />}
                {demoBusy ? "Loading the demo…" : "Try the live demo"}
              </button>
              <Link to="/signup" className="btn btn--ghost-dark btn--lg">
                Create free account <ArrowRight size={17} />
              </Link>
            </div>
            {err && <p className="lp-hero__error">{err}</p>}
            <ul className="lp-hero__points">
              <li><Check size={15} /> No credit card</li>
              <li><Check size={15} /> No AI key required</li>
              <li><Check size={15} /> Data stays in your SQLite file</li>
            </ul>
          </div>

          <div className="lp-hero__visual" aria-hidden="true">
            <div className="mock-window">
              <div className="mock-window__bar">
                <span className="mock-dot mock-dot--r" />
                <span className="mock-dot mock-dot--y" />
                <span className="mock-dot mock-dot--g" />
                <span className="mock-window__url">localhost:8787/app</span>
              </div>
              <div className="mock-app">
                <aside className="mock-side">
                  <div className="mock-side__brand">
                    <span className="mock-logo" />
                    OpenApply
                  </div>
                  {["Dashboard", "Job feed", "Resumes", "Cover letters", "Applications", "Interview prep"].map((l, i) => (
                    <div key={l} className={`mock-navitem ${i === 0 ? "is-active" : ""}`}>
                      <span className="mock-navitem__dot" />
                      {l}
                    </div>
                  ))}
                </aside>
                <div className="mock-content">
                  <div className="mock-greet">
                    <div>
                      <p className="mock-greet__hi">Good morning, Alex</p>
                      <p className="mock-greet__sub">3 strong matches are waiting for you</p>
                    </div>
                    <span className="mock-pill">
                      <Sparkles size={11} /> $0 · unlimited
                    </span>
                  </div>
                  <div className="mock-stats">
                    <div className="mock-stat">
                      <span>Top match</span>
                      <strong>100%</strong>
                      <i style={{ background: "#12a150" }}>Frontend Engineer</i>
                    </div>
                    <div className="mock-stat">
                      <span>Applications</span>
                      <strong>4</strong>
                      <i style={{ background: "#5b5bd6" }}>1 submitted this week</i>
                    </div>
                    <div className="mock-stat">
                      <span>CV ATS score</span>
                      <strong>91</strong>
                      <i style={{ background: "#1d6fd6" }}>Excellent</i>
                    </div>
                  </div>
                  <div className="mock-list">
                    <div className="mock-job">
                      <span className="mock-job__logo" style={{ background: "#e8e9fb", color: "#3f3fb8" }}>NL</span>
                      <div className="mock-job__info">
                        <strong>Senior Frontend Engineer</strong>
                        <span>Northwind Labs · Remote · $125k – $165k</span>
                        <div className="mock-job__tags">
                          <em>React</em><em>TypeScript</em><em>Next.js</em>
                        </div>
                      </div>
                      <span className="mock-match" style={{ background: "#e7f7ee", color: "#0c7a3c" }}>100%</span>
                    </div>
                    <div className="mock-job">
                      <span className="mock-job__logo" style={{ background: "#e3f5ef", color: "#0f7a5a" }}>AP</span>
                      <div className="mock-job__info">
                        <strong>Frontend Platform Engineer</strong>
                        <span>Atlas Payments · Remote · $130k – $175k</span>
                        <div className="mock-job__tags">
                          <em>Design Systems</em><em>Accessibility</em><em>Testing</em>
                        </div>
                      </div>
                      <span className="mock-match" style={{ background: "#eef0fb", color: "#4646c6" }}>86%</span>
                    </div>
                    <div className="mock-job">
                      <span className="mock-job__logo" style={{ background: "#fdf0df", color: "#a45a08" }}>OS</span>
                      <div className="mock-job__info">
                        <strong>Product Engineer</strong>
                        <span>Orbit Studio · Remote (EU) · $95k – $120k</span>
                        <div className="mock-job__tags">
                          <em>React</em><em>Figma</em><em>Prototyping</em>
                        </div>
                      </div>
                      <span className="mock-match" style={{ background: "#eef0fb", color: "#4646c6" }}>74%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mock-float mock-float--kit">
              <span className="mock-float__icon mock-float__icon--green"><Check size={14} /></span>
              <div>
                <strong>Application kit ready</strong>
                <span>Tailored resume · Cover letter · Tracker</span>
              </div>
            </div>
            <div className="mock-float mock-float--ai">
              <span className="mock-float__icon mock-float__icon--indigo"><Bot size={14} /></span>
              <div>
                <strong>Built-in engine active</strong>
                <span>No API key needed</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="lp-sources" aria-label="Job sources">
        <div className="lp-wrap lp-sources__inner">
          <span className="lp-sources__label">Live roles pulled from public feeds</span>
          <div className="lp-sources__list">
            {SOURCES.map((s) => (
              <span key={s} className="lp-source">{s}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="features">
        <div className="lp-wrap">
          <div className="lp-head">
            <span className="lp-kicker">The whole job hunt, one workspace</span>
            <h2>Everything from “what should I apply to?” to “when is my interview?”</h2>
            <p>Eight tools that paid platforms charge monthly for — working together, running on your own machine.</p>
          </div>
          <div className="lp-features">
            {FEATURES.map((f) => (
              <article className="lp-feature" key={f.title}>
                <span className={`lp-feature__icon tint-${f.tint}`}>{f.icon}</span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section lp-section--soft" id="how">
        <div className="lp-wrap">
          <div className="lp-head">
            <span className="lp-kicker">How it works</span>
            <h2>From blank profile to tracked applications in four steps</h2>
          </div>
          <div className="lp-steps">
            {STEPS.map((s) => (
              <article className="lp-step" key={s.n}>
                <span className="lp-step__num">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
          <div className="lp-honest">
            <ShieldCheck size={22} />
            <div>
              <strong>Honest by design: assisted, not spam.</strong>
              <p>
                OpenApply never logs into job boards or fires off applications for you. “Auto-apply” here means auto-<em>preparing</em>{" "}
                tailored application kits for your best matches, so sending a thoughtful application takes one minute instead of thirty.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="compare">
        <div className="lp-wrap">
          <div className="lp-head">
            <span className="lp-kicker">Why it’s free</span>
            <h2>A paid-platform feature set, built on free and open parts</h2>
            <p>
              A factual comparison with AIApply based on its public pages (December 2026). OpenApply is an independent project and is
              not affiliated with AIApply.
            </p>
          </div>
          <div className="lp-compare">
            <div className="lp-compare__head">
              <span />
              <span className="lp-compare__them">AIApply</span>
              <span className="lp-compare__us">
                <Logo compact /> OpenApply
              </span>
            </div>
            {COMPARE.map((row) => (
              <div className="lp-compare__row" key={row.label}>
                <span className="lp-compare__label">{row.label}</span>
                <span className="lp-compare__cell lp-compare__cell--them">
                  <X size={15} /> {row.them}
                </span>
                <span className="lp-compare__cell lp-compare__cell--us">
                  <Check size={15} /> {row.us}
                </span>
              </div>
            ))}
          </div>
          <p className="lp-footnote">Comparison reflects publicly visible information and may change. AIApply is a trademark of its owner.</p>
        </div>
      </section>

      <section className="lp-section lp-section--soft" id="faq">
        <div className="lp-wrap lp-faq-wrap">
          <div className="lp-head lp-head--left">
            <span className="lp-kicker">Questions, answered straight</span>
            <h2>Before you click “Try the demo”</h2>
          </div>
          <div className="lp-faq">
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>
                  {f.q}
                  <span className="lp-faq__plus" />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-cta">
        <div className="lp-wrap">
          <div className="lp-cta__card">
            <div className="lp-cta__glow" />
            <span className="lp-eyebrow">
              <span className="lp-eyebrow__dot" /> Free forever · MIT licensed
            </span>
            <h2>Stop renting your job search.</h2>
            <p>Explore the fully loaded demo in one click, or create your own account and make it yours. No card, no trial countdown.</p>
            <div className="lp-cta__actions">
              <button type="button" className="btn btn--lime btn--lg" onClick={openDemo} disabled={demoBusy}>
                {demoBusy ? <Spinner size={18} /> : <Sparkles size={18} />}
                {demoBusy ? "Loading the demo…" : "Open the live demo"}
              </button>
              <Link to="/signup" className="btn btn--ghost-dark btn--lg">
                Create free account
              </Link>
            </div>
            <div className="lp-cta__meta">
              <span><Database size={14} /> SQLite storage you own</span>
              <span><Bot size={14} /> Works with zero AI keys</span>
              <span><Briefcase size={14} /> 6 live job feeds</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer__inner">
          <div className="lp-footer__brand">
            <Logo variant="dark" />
            <p>A free, open-source, self-hosted career copilot. Built with Node.js, React and SQLite.</p>
          </div>
          <div className="lp-footer__cols">
            <div>
              <h4>Product</h4>
              <a href="#features">Features</a>
              <a href="#how">How it works</a>
              <a href="#compare">Why free</a>
              <Link to="/login">Sign in</Link>
            </div>
            <div>
              <h4>Free stack</h4>
              <span>React + Vite</span>
              <span>Express + node:sqlite</span>
              <span>OpenRouter / Gemini / Groq / Ollama</span>
              <span>Public job feeds</span>
            </div>
          </div>
        </div>
        <div className="lp-wrap lp-footer__legal">
          <span>© {new Date().getFullYear()} OpenApply · MIT License</span>
          <span>Independent open-source project. Not affiliated with AIApply or any job board. Scores and feedback are guidance, not guarantees.</span>
        </div>
      </footer>
    </div>
  );
}
