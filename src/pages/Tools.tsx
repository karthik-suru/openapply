import { useState } from "react";
import {
  ClipboardCheck,
  Copy,
  FileSearch,
  Hash,
  Mail,
  PenLine,
  Sparkles,
  Target,
  Wand2,
} from "lucide-react";
import { TagsInput } from "../components/TagsInput";
import { ScoreRing } from "../components/ScoreRing";
import { MethodBadge, Spinner } from "../components/Bits";
import { useToast } from "../context/ToastContext";
import { apiPost, errorMessage } from "../lib/api";
import { cx, downloadText, scoreTone } from "../lib/format";
import type { AtsCheck, AtsReport, BulletResult, FollowUpResult, HeadlineResult, LetterCheck } from "../lib/types";

type ToolId = "followup" | "headline" | "bullet" | "letter" | "scan";

const TOOLS: { id: ToolId; label: string; desc: string; icon: React.ReactNode }[] = [
  { id: "followup", label: "Follow-up emails", desc: "Thank-yous, nudges and networking intros", icon: <Mail size={18} /> },
  { id: "headline", label: "LinkedIn headlines", desc: "Recruiter-searchable profile lines", icon: <Hash size={18} /> },
  { id: "bullet", label: "Bullet booster", desc: "Turn weak bullets into impact statements", icon: <PenLine size={18} /> },
  { id: "letter", label: "Cover letter check", desc: "Score length, structure, evidence, fit", icon: <ClipboardCheck size={18} /> },
  { id: "scan", label: "Resume quick scan", desc: "Paste any resume text for an ATS check", icon: <FileSearch size={18} /> },
];

export function Tools() {
  const [tool, setTool] = useState<ToolId>("followup");
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Free tools</p>
          <h1 className="page-title">Small tools, real leverage</h1>
          <p className="page-sub">Five job-search chores, handled in seconds. Every tool works with the built-in engine — add a free AI key in Settings for AI-written drafts.</p>
        </div>
      </header>

      <div className="tools-layout">
        <nav className="tool-nav" aria-label="Tools">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" className={cx("tool-navitem", tool === t.id && "is-active")} onClick={() => setTool(t.id)}>
              <span className="tool-navitem__icon">{t.icon}</span>
              <span>
                <strong>{t.label}</strong>
                <em>{t.desc}</em>
              </span>
            </button>
          ))}
        </nav>
        <div className="tool-body">
          {tool === "followup" && <FollowUpTool />}
          {tool === "headline" && <HeadlineTool />}
          {tool === "bullet" && <BulletTool />}
          {tool === "letter" && <LetterCheckTool />}
          {tool === "scan" && <ResumeScanTool />}
        </div>
      </div>
    </div>
  );
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn--outline btn--sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          toast.success("Copied to clipboard.");
          window.setTimeout(() => setDone(false), 1600);
        } catch {
          toast.error("Couldn’t access the clipboard.");
        }
      }}
    >
      <Copy size={14} /> {done ? "Copied!" : label}
    </button>
  );
}

function ResultMeta({ method, model, fallbackReason }: { method?: string; model?: string; fallbackReason?: string }) {
  return (
    <>
      <div className="tool-result__meta">
        <MethodBadge method={method} model={model} />
      </div>
      {fallbackReason && (
        <div className="alert alert--warn">
          AI wasn’t available ({fallbackReason}) — showing the built-in result instead.
        </div>
      )}
    </>
  );
}

/* ---------------- Follow-up email ---------------- */

function FollowUpTool() {
  const toast = useToast();
  const [type, setType] = useState("post_interview");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [interviewer, setInterviewer] = useState("");
  const [notes, setNotes] = useState("");
  const [useAI, setUseAI] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<FollowUpResult | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<FollowUpResult>("/api/tools/follow-up", { type, company, role, interviewer, notes, useAI });
      setResult(res);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tool-panel">
      <div className="tool-panel__head">
        <span className="tool-panel__icon tint-indigo"><Mail size={20} /></span>
        <div>
          <h2>Follow-up email writer</h2>
          <p>Thank-you notes, application nudges and networking intros — short, polite and specific. Placeholders in [brackets] are yours to fill.</p>
        </div>
      </div>

      <div className="tool-form">
        <div className="grid-2">
          <label className="field">
            <span className="field__label">Email type</span>
            <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="post_interview">Post-interview thank-you</option>
              <option value="post_apply">Following up after applying</option>
              <option value="networking">Networking / intro request</option>
            </select>
          </label>
          <label className="field">
            <span className="field__label">Company</span>
            <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Northwind Labs" />
          </label>
          <label className="field">
            <span className="field__label">Role</span>
            <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Senior Frontend Engineer" />
          </label>
          <label className="field">
            <span className="field__label">Interviewer / contact name <em>optional</em></span>
            <input className="input" value={interviewer} onChange={(e) => setInterviewer(e.target.value)} placeholder="e.g. Priya Shah" />
          </label>
          <label className="field grid-span-2">
            <span className="field__label">What did you discuss / want to mention? <em>optional</em></span>
            <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. the design-system migration and how the team measures accessibility" maxLength={600} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
          <span>Polish with my AI provider when configured</span>
        </label>
        {error && <div className="alert alert--error">{error}</div>}
        <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={busy}>
          {busy ? <Spinner size={16} /> : <Sparkles size={16} />}
          {busy ? "Writing your email…" : result ? "Regenerate email" : "Generate email"}
        </button>
      </div>

      {result && (
        <div className="tool-result">
          <ResultMeta method={result.method} model={result.model} fallbackReason={result.fallbackReason} />
          <div className="email-card">
            <div className="email-card__row">
              <span>Subject</span>
              <strong>{result.subject}</strong>
              <CopyButton text={result.subject} />
            </div>
            <pre className="email-card__body">{result.body}</pre>
            <div className="email-card__actions">
              <CopyButton text={`Subject: ${result.subject}\n\n${result.body}`} label="Copy email" />
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => downloadText("follow-up-email.txt", `Subject: ${result.subject}\n\n${result.body}`)}>
                Download .txt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- LinkedIn headline ---------------- */

function HeadlineTool() {
  const [role, setRole] = useState("Frontend Engineer");
  const [skills, setSkills] = useState<string[]>(["React", "TypeScript"]);
  const [years, setYears] = useState("5");
  const [useAI, setUseAI] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<HeadlineResult | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<HeadlineResult>("/api/tools/headline", { role, skills, years: Number(years) || 0, useAI });
      setResult(res);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tool-panel">
      <div className="tool-panel__head">
        <span className="tool-panel__icon tint-lime"><Hash size={20} /></span>
        <div>
          <h2>LinkedIn headline generator</h2>
          <p>Your headline is recruiter-search fuel. Get a few options built from your real role, skills and years of experience — no invented credentials.</p>
        </div>
      </div>

      <div className="tool-form">
        <div className="grid-3">
          <label className="field">
            <span className="field__label">Role</span>
            <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" />
          </label>
          <label className="field">
            <span className="field__label">Years of experience</span>
            <input className="input" type="number" min={0} max={60} value={years} onChange={(e) => setYears(e.target.value)} />
          </label>
          <div className="field">
            <span className="field__label">Skills</span>
            <TagsInput value={skills} onChange={setSkills} placeholder="Add a skill…" suggestions={["React", "TypeScript", "Node.js", "Python", "SQL", "Figma", "AWS", "Leadership", "Product Strategy", "Data Analysis"]} max={12} />
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
          <span>Write with my AI provider when configured</span>
        </label>
        {error && <div className="alert alert--error">{error}</div>}
        <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={busy || !role.trim()}>
          {busy ? <Spinner size={16} /> : <Sparkles size={16} />}
          {busy ? "Writing headlines…" : result ? "Regenerate headlines" : "Generate headlines"}
        </button>
      </div>

      {result && (
        <div className="tool-result">
          <ResultMeta method={result.method} model={result.model} fallbackReason={result.fallbackReason} />
          <ul className="headline-list">
            {result.headlines.map((h, i) => (
              <li key={i}>
                <p>{h}</p>
                <CopyButton text={h} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- Bullet booster ---------------- */

function BulletTool() {
  const [bullet, setBullet] = useState("");
  const [useAI, setUseAI] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BulletResult | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<BulletResult>("/api/tools/bullet", { bullet, useAI });
      setResult(res);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tool-panel">
      <div className="tool-panel__head">
        <span className="tool-panel__icon tint-amber"><PenLine size={20} /></span>
        <div>
          <h2>Resume bullet booster</h2>
          <p>Paste one bullet. Get a stronger version that opens with an action verb and follows Action + Context + Result — with notes on what’s still missing.</p>
        </div>
      </div>

      <div className="tool-form">
        <label className="field">
          <span className="field__label">Your current bullet</span>
          <textarea
            className="textarea"
            rows={3}
            value={bullet}
            onChange={(e) => setBullet(e.target.value)}
            maxLength={600}
            placeholder="e.g. Responsible for fixing bugs in the checkout page and helping with releases"
          />
          <span className="field__hint">Tip: paste the weakest bullet on your resume first. {bullet.length}/600</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
          <span>Rewrite with my AI provider when configured (uses [X%] placeholders instead of inventing numbers)</span>
        </label>
        {error && <div className="alert alert--error">{error}</div>}
        <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={busy || bullet.trim().length < 8}>
          {busy ? <Spinner size={16} /> : <Wand2 size={16} />}
          {busy ? "Sharpening your bullet…" : result ? "Boost again" : "Boost my bullet"}
        </button>
      </div>

      {result && (
        <div className="tool-result">
          <ResultMeta method={result.method} model={result.model} fallbackReason={result.fallbackReason} />
          <div className="bullet-result">
            <div className="bullet-result__improved">
              <div className="bullet-result__head">
                <span className="badge badge--green">Improved bullet</span>
                <CopyButton text={result.improved} />
              </div>
              <p>{result.improved}</p>
            </div>
            {result.notes.length > 0 && (
              <div className="bullet-result__notes">
                <h3>Coach notes</h3>
                <ul className="tip-list">
                  {result.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.variants.length > 0 && (
              <div className="bullet-result__variants">
                <h3>Variations to try</h3>
                {result.variants.map((v, i) => (
                  <div className="variant-row" key={i}>
                    <p>{v}</p>
                    <CopyButton text={v} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Report view shared by checkers ---------------- */

function ReportView({ score, grade, checks, tips, summaryLine, keywords }: { score: number; grade: string; checks: AtsCheck[]; tips: string[]; summaryLine: string; keywords?: { label: string; items: string[]; hit?: (k: string) => boolean }[] }) {
  return (
    <div className="tool-result">
      <div className="report-head">
        <ScoreRing score={score} size={104} stroke={10} />
        <div>
          <strong className={`report-grade tone-text-${scoreTone(score)}`}>{grade}</strong>
          <p>{summaryLine}</p>
        </div>
      </div>
      <div className="report-checks">
        {checks.map((c) => {
          const pct = Math.round((c.score / c.max) * 100);
          return (
            <div className="ats-check" key={c.id}>
              <div className="ats-check__head">
                <span>{c.label}</span>
                <strong>
                  {c.score}/{c.max}
                </strong>
              </div>
              <div className="progress progress--sm">
                <span className={pct >= 85 ? "is-good" : pct >= 60 ? "is-mid" : "is-low"} style={{ width: `${pct}%` }} />
              </div>
              {pct < 85 && <p className="ats-check__tip">{c.tip}</p>}
            </div>
          );
        })}
      </div>
      {tips.length > 0 && (
        <div className="ats-block">
          <h3><Target size={15} /> Top improvements</h3>
          <ul className="tip-list">
            {tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {keywords?.map(
        (group) =>
          group.items.length > 0 && (
            <div className="ats-block" key={group.label}>
              <h3>{group.label}</h3>
              <div className="chips">
                {group.items.slice(0, 18).map((k) => (
                  <span key={k} className={cx("chip", group.hit ? (group.hit(k) ? "chip--green" : "chip--warn") : "")}>
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )
      )}
    </div>
  );
}

function LetterCheckTool() {
  const [text, setText] = useState("");
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<LetterCheck | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<{ report: LetterCheck }>("/api/cover-letters/check", { text, jobDescription: jd });
      setReport(res.report);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tool-panel">
      <div className="tool-panel__head">
        <span className="tool-panel__icon tint-pink"><ClipboardCheck size={20} /></span>
        <div>
          <h2>Cover letter check</h2>
          <p>Paste any cover letter — yours or one you’re reviewing — for a 0–100 score on structure, length, specificity, keyword alignment and call to action.</p>
        </div>
      </div>
      <div className="tool-form">
        <label className="field">
          <span className="field__label">Cover letter text</span>
          <textarea className="textarea" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Dear Hiring Team, …" maxLength={15000} />
          <span className="field__hint">{text.trim() ? `${text.trim().split(/\s+/).length} words` : "At least 40 characters"} · {text.length}/15000</span>
        </label>
        <label className="field">
          <span className="field__label">Job description <em>optional — scores keyword alignment when provided</em></span>
          <textarea className="textarea" rows={4} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the job description…" maxLength={20000} />
        </label>
        {error && <div className="alert alert--error">{error}</div>}
        <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={busy || text.trim().length < 40}>
          {busy ? <Spinner size={16} /> : <ClipboardCheck size={16} />}
          {busy ? "Checking your letter…" : report ? "Re-check letter" : "Check my letter"}
        </button>
      </div>
      {report && (
        <ReportView
          score={report.score}
          grade={report.grade}
          checks={report.checks}
          tips={report.tips}
          summaryLine={`${report.wordCount} words${report.hasJobDescription ? ` · ${report.keywordCoverage}% of the posting’s keywords echoed` : " · paste a job description to score keyword alignment"}`}
          keywords={
            report.hasJobDescription
              ? [
                  {
                    label: "Keywords in the posting",
                    items: report.keywords,
                    hit: (k) => text.toLowerCase().includes(k.toLowerCase()),
                  },
                ]
              : []
          }
        />
      )}
    </div>
  );
}

function ResumeScanTool() {
  const [text, setText] = useState("");
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<AtsReport | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<{ report: AtsReport }>("/api/ats", { resumeText: text, jobDescription: jd });
      setReport(res.report);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tool-panel">
      <div className="tool-panel__head">
        <span className="tool-panel__icon tint-blue"><FileSearch size={20} /></span>
        <div>
          <h2>Resume quick scan</h2>
          <p>Paste the plain text of any resume (copy it from Word, Google Docs or a PDF) to see how an ATS-style screen would score it — 100% locally, nothing leaves your server.</p>
        </div>
      </div>
      <div className="tool-form">
        <label className="field">
          <span className="field__label">Resume text</span>
          <textarea className="textarea" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your full resume text here — include contact details, skills and experience bullets…" maxLength={30000} />
          <span className="field__hint">{text.trim() ? `${text.trim().split(/\s+/).length} words` : "At least 20 characters"} · {text.length}/30000</span>
        </label>
        <label className="field">
          <span className="field__label">Job description <em>optional — unlocks exact keyword matching</em></span>
          <textarea className="textarea" rows={4} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste a job description to score against…" maxLength={20000} />
        </label>
        {error && <div className="alert alert--error">{error}</div>}
        <button type="button" className="btn btn--primary" onClick={() => void run()} disabled={busy || text.trim().length < 20}>
          {busy ? <Spinner size={16} /> : <FileSearch size={16} />}
          {busy ? "Scanning…" : report ? "Scan again" : "Scan my resume"}
        </button>
      </div>
      {report && (
        <ReportView
          score={report.score}
          grade={report.grade}
          checks={report.checks}
          tips={report.advice}
          summaryLine={`${report.wordCount} words · ${report.bulletCount} bullets · ${report.stats.quantifiedBullets} quantified · ${report.stats.strongVerbBullets} start with strong verbs`}
          keywords={
            report.hasJobDescription
              ? [
                  { label: "Found in your resume", items: report.matchedKeywords },
                  { label: "In the job description, missing from your resume", items: report.missingKeywords },
                ]
              : [{ label: "Skills detected in your resume", items: report.matchedKeywords }]
          }
        />
      )}
    </div>
  );
}
