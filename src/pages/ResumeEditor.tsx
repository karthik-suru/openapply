import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Briefcase,
  CheckCircle2,
  Download,
  FileText,
  FolderKanban,
  GraduationCap,
  GripVertical,
  Languages,
  Plus,
  Save,
  Sparkles,
  Star,
  Target,
  Trash2,
  UserRound,
  Wand2,
} from "lucide-react";
import { ResumePreview } from "../components/ResumePreview";
import { TagsInput } from "../components/TagsInput";
import { ScoreRing } from "../components/ScoreRing";
import { Alert, MethodBadge, PageLoader, Spinner } from "../components/Bits";
import { useToast } from "../context/ToastContext";
import { apiGet, apiPost, apiPut, errorMessage } from "../lib/api";
import { cx, scoreTone } from "../lib/format";
import type { AtsReport, EducationItem, ExperienceItem, Job, JobsResponse, ProjectItem, Resume, ResumeData, TailorResult } from "../lib/types";

const SKILL_SUGGESTIONS = [
  "React", "TypeScript", "JavaScript", "Node.js", "Python", "SQL", "AWS", "Docker", "Kubernetes",
  "Figma", "Project Management", "Communication", "Leadership", "Excel", "Tableau", "Machine Learning",
];
const ROLE_SUGGESTIONS = ["Remote", "Hybrid", "New York, NY", "London, UK", "Berlin, Germany", "Austin, TX"];

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function Section({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="panel editor-section">
      <header className="editor-section__head">
        <span className="editor-section__icon">{icon}</span>
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
      </header>
      <div className="editor-section__body">{children}</div>
    </section>
  );
}

export function ResumeEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [resume, setResume] = useState<Resume | null>(null);
  const [title, setTitle] = useState("");
  const [data, setData] = useState<ResumeData | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"preview" | "ats" | "tailor">("preview");
  const dirtyRef = useRef(false);
  const titleRef = useRef("");
  const dataRef = useRef<ResumeData | null>(null);

  useEffect(() => {
    dirtyRef.current = dirty;
    titleRef.current = title;
    dataRef.current = data;
  }, [dirty, title, data]);

  const load = useCallback(async () => {
    setLoadError("");
    setResume(null);
    setData(null);
    try {
      const res = await apiGet<{ resume: Resume }>(`/api/resumes/${id}`);
      setResume(res.resume);
      setTitle(res.resume.title);
      setData(res.resume.data);
      setDirty(false);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const save = useCallback(
    async (notify = true): Promise<boolean> => {
      if (!dataRef.current) return false;
      setSaving(true);
      try {
        const res = await apiPut<{ resume: Resume }>(`/api/resumes/${id}`, {
          title: titleRef.current.trim() || "Untitled resume",
          data: dataRef.current,
        });
        setResume((prev) => (prev ? { ...prev, ...res.resume } : res.resume));
        setTitle(res.resume.title);
        setData(res.resume.data);
        setDirty(false);
        dirtyRef.current = false;
        if (notify) toast.success("Resume saved.");
        return true;
      } catch (e) {
        toast.error(errorMessage(e));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [id, toast]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirtyRef.current) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  function mutate(fn: (draft: ResumeData) => ResumeData) {
    setData((prev) => (prev ? fn(prev) : prev));
    setDirty(true);
  }

  function setContact(field: keyof ResumeData["contact"], value: string) {
    mutate((d) => ({ ...d, contact: { ...d.contact, [field]: value } }));
  }

  function updateExp(expId: string, patch: Partial<ExperienceItem>) {
    mutate((d) => ({ ...d, experience: d.experience.map((e) => (e.id === expId ? { ...e, ...patch } : e)) }));
  }

  function updateEdu(eduId: string, patch: Partial<EducationItem>) {
    mutate((d) => ({ ...d, education: d.education.map((e) => (e.id === eduId ? { ...e, ...patch } : e)) }));
  }

  function updateProject(projId: string, patch: Partial<ProjectItem>) {
    mutate((d) => ({ ...d, projects: d.projects.map((p) => (p.id === projId ? { ...p, ...patch } : p)) }));
  }

  async function makeDefault() {
    if (!resume) return;
    if (dirty && !(await save(false))) return;
    try {
      await apiPost(`/api/resumes/${resume.id}/default`, {});
      setResume({ ...resume, is_default: true });
      toast.success("This is now your default resume.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  if (loadError) {
    return (
      <div className="page">
        <Link to="/app/resumes" className="back-link">
          <ArrowLeft size={15} /> All resumes
        </Link>
        <div className="alert alert--error">{loadError}</div>
      </div>
    );
  }
  if (!resume || !data) return <PageLoader label="Opening your resume…" />;

  return (
    <div className="page editor-page">
      <div className="editor-top">
        <div className="editor-top__left">
          <Link to="/app/resumes" className="back-link">
            <ArrowLeft size={15} /> All resumes
          </Link>
          <div className="editor-top__title">
            <input
              className="title-input"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              maxLength={140}
              aria-label="Resume title"
            />
            {resume.is_default && (
              <span className="badge badge--indigo">
                <Star size={12} /> Default
              </span>
            )}
            {dirty ? (
              <span className="save-state save-state--dirty">
                <i /> Unsaved changes
              </span>
            ) : (
              <span className="save-state">
                <CheckCircle2 size={13} /> All changes saved
              </span>
            )}
          </div>
        </div>
        <div className="editor-top__actions">
          {!resume.is_default && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void makeDefault()}>
              <Star size={15} /> Make default
            </button>
          )}
          <button type="button" className="btn btn--outline btn--sm" onClick={() => window.print()}>
            <Download size={15} /> Download PDF
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => void save()} disabled={saving || !dirty}>
            {saving ? <Spinner size={15} /> : <Save size={15} />}
            {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </button>
        </div>
      </div>

      <div className="editor-grid">
        <div className="editor-form">
          <Section icon={<UserRound size={18} />} title="Basics" sub="How recruiters and ATS parsers see you first.">
            <div className="grid-2">
              <label className="field">
                <span className="field__label">Full name</span>
                <input className="input" value={data.contact.fullName} onChange={(e) => setContact("fullName", e.target.value)} placeholder="Alex Morgan" />
              </label>
              <label className="field">
                <span className="field__label">Headline / target title</span>
                <input className="input" value={data.headline} onChange={(e) => mutate((d) => ({ ...d, headline: e.target.value }))} placeholder="Senior Frontend Engineer" />
              </label>
              <label className="field">
                <span className="field__label">Email</span>
                <input className="input" type="email" value={data.contact.email} onChange={(e) => setContact("email", e.target.value)} placeholder="you@example.com" />
              </label>
              <label className="field">
                <span className="field__label">Phone</span>
                <input className="input" value={data.contact.phone} onChange={(e) => setContact("phone", e.target.value)} placeholder="+1 (555) 000-0000" />
              </label>
              <label className="field">
                <span className="field__label">Location</span>
                <input className="input" value={data.contact.location} onChange={(e) => setContact("location", e.target.value)} placeholder="Austin, TX" />
              </label>
              <label className="field">
                <span className="field__label">LinkedIn</span>
                <input className="input" value={data.contact.linkedin} onChange={(e) => setContact("linkedin", e.target.value)} placeholder="linkedin.com/in/you" />
              </label>
              <label className="field grid-span-2">
                <span className="field__label">Portfolio / website</span>
                <input className="input" value={data.contact.website} onChange={(e) => setContact("website", e.target.value)} placeholder="yoursite.dev" />
              </label>
            </div>
          </Section>

          <Section icon={<FileText size={18} />} title="Professional summary" sub="Three or four lines: who you are, your strongest proof, what you’re targeting.">
            <label className="field">
              <span className="field__label sr-only">Summary</span>
              <textarea
                className="textarea"
                rows={4}
                maxLength={1200}
                value={data.summary}
                onChange={(e) => mutate((d) => ({ ...d, summary: e.target.value }))}
                placeholder="Senior frontend engineer with 7 years building fast, accessible web apps in React and TypeScript…"
              />
              <span className="field__hint">{data.summary.length}/1200 characters · aim for 35–70 words.</span>
            </label>
          </Section>

          <Section icon={<Sparkles size={18} />} title="Skills" sub="Exact keywords matter for ATS filters. Add only what you can defend in an interview.">
            <TagsInput
              id="skills-input"
              value={data.skills}
              onChange={(skills) => mutate((d) => ({ ...d, skills }))}
              placeholder="Type a skill and press Enter (e.g. React)"
              suggestions={SKILL_SUGGESTIONS.filter((s) => !data.skills.some((x) => x.toLowerCase() === s.toLowerCase()))}
            />
          </Section>

          <Section icon={<Briefcase size={18} />} title="Experience" sub="Most recent first. Start each bullet with an action verb and add a number wherever you can.">
            {data.experience.map((exp, idx) => (
              <div className="entry-card" key={exp.id}>
                <div className="entry-card__head">
                  <span className="entry-card__num">
                    <GripVertical size={15} /> Role {idx + 1}
                  </span>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    aria-label="Remove this role"
                    title="Remove role"
                    onClick={() => {
                      mutate((d) => ({ ...d, experience: d.experience.filter((e) => e.id !== exp.id) }));
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid-2">
                  <label className="field">
                    <span className="field__label">Job title</span>
                    <input className="input" value={exp.title} onChange={(e) => updateExp(exp.id, { title: e.target.value })} placeholder="Senior Frontend Engineer" />
                  </label>
                  <label className="field">
                    <span className="field__label">Company</span>
                    <input className="input" value={exp.company} onChange={(e) => updateExp(exp.id, { company: e.target.value })} placeholder="Acme Corp" />
                  </label>
                  <label className="field">
                    <span className="field__label">Location</span>
                    <input className="input" value={exp.location} onChange={(e) => updateExp(exp.id, { location: e.target.value })} placeholder="Remote / Austin, TX" />
                  </label>
                  <div className="grid-2 grid-2--tight">
                    <label className="field">
                      <span className="field__label">Start</span>
                      <input className="input" value={exp.start} onChange={(e) => updateExp(exp.id, { start: e.target.value })} placeholder="2022" />
                    </label>
                    <label className="field">
                      <span className="field__label">End</span>
                      <input className="input" value={exp.end} disabled={exp.current} onChange={(e) => updateExp(exp.id, { end: e.target.value })} placeholder="2024" />
                    </label>
                  </div>
                </div>
                <label className="check">
                  <input type="checkbox" checked={exp.current} onChange={(e) => updateExp(exp.id, { current: e.target.checked, ...(e.target.checked ? { end: "" } : {}) })} />
                  <span>I currently work here</span>
                </label>
                <div className="bullets-field">
                  <span className="field__label">Achievements & responsibilities</span>
                  {exp.bullets.length === 0 && <p className="field__hint">No bullets yet — add one below.</p>}
                  {exp.bullets.map((b, bi) => (
                    <div className="bullet-row" key={bi}>
                      <span className="bullet-row__dot" />
                      <textarea
                        className="textarea textarea--bullet"
                        rows={2}
                        value={b}
                        placeholder="Led … resulting in …"
                        onChange={(e) => {
                          const bullets = [...exp.bullets];
                          bullets[bi] = e.target.value;
                          updateExp(exp.id, { bullets });
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger"
                        aria-label="Remove bullet"
                        onClick={() => updateExp(exp.id, { bullets: exp.bullets.filter((_, i) => i !== bi) })}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => updateExp(exp.id, { bullets: [...exp.bullets, ""] })}>
                    <Plus size={14} /> Add bullet
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() =>
                mutate((d) => ({
                  ...d,
                  experience: [
                    ...d.experience,
                    { id: newId("exp"), title: "", company: "", location: "", start: "", end: "", current: false, bullets: [""] },
                  ],
                }))
              }
            >
              <Plus size={15} /> Add another role
            </button>
          </Section>

          <Section icon={<GraduationCap size={18} />} title="Education" sub="Degree, school and years — keep it to one line each where you can.">
            {data.education.map((edu) => (
              <div className="entry-card" key={edu.id}>
                <div className="entry-card__head">
                  <span className="entry-card__num">
                    <GripVertical size={15} /> Education
                  </span>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    aria-label="Remove education entry"
                    onClick={() => mutate((d) => ({ ...d, education: d.education.filter((e) => e.id !== edu.id) }))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid-2">
                  <label className="field">
                    <span className="field__label">School</span>
                    <input className="input" value={edu.school} onChange={(e) => updateEdu(edu.id, { school: e.target.value })} placeholder="University of Texas at Austin" />
                  </label>
                  <label className="field">
                    <span className="field__label">Degree</span>
                    <input className="input" value={edu.degree} onChange={(e) => updateEdu(edu.id, { degree: e.target.value })} placeholder="B.S." />
                  </label>
                  <label className="field">
                    <span className="field__label">Field of study</span>
                    <input className="input" value={edu.field} onChange={(e) => updateEdu(edu.id, { field: e.target.value })} placeholder="Computer Science" />
                  </label>
                  <div className="grid-2 grid-2--tight">
                    <label className="field">
                      <span className="field__label">Start</span>
                      <input className="input" value={edu.start} onChange={(e) => updateEdu(edu.id, { start: e.target.value })} placeholder="2013" />
                    </label>
                    <label className="field">
                      <span className="field__label">End</span>
                      <input className="input" value={edu.end} onChange={(e) => updateEdu(edu.id, { end: e.target.value })} placeholder="2017" />
                    </label>
                  </div>
                  <label className="field grid-span-2">
                    <span className="field__label">Details <em>optional</em></span>
                    <input className="input" value={edu.details} onChange={(e) => updateEdu(edu.id, { details: e.target.value })} placeholder="GPA, honours, relevant coursework" />
                  </label>
                </div>
              </div>
            ))}
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => mutate((d) => ({ ...d, education: [...d.education, { id: newId("edu"), school: "", degree: "", field: "", start: "", end: "", details: "" }] }))}
            >
              <Plus size={15} /> Add education
            </button>
          </Section>

          <Section icon={<FolderKanban size={18} />} title="Projects" sub="Side projects, open source or portfolio pieces that prove your skills.">
            {data.projects.length === 0 && <p className="editor-empty">No projects yet. Optional, but valuable early in a career or when switching fields.</p>}
            {data.projects.map((p) => (
              <div className="entry-card" key={p.id}>
                <div className="entry-card__head">
                  <span className="entry-card__num">
                    <GripVertical size={15} /> Project
                  </span>
                  <button type="button" className="icon-btn icon-btn--danger" aria-label="Remove project" onClick={() => mutate((d) => ({ ...d, projects: d.projects.filter((x) => x.id !== p.id) }))}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid-2">
                  <label className="field">
                    <span className="field__label">Name</span>
                    <input className="input" value={p.name} onChange={(e) => updateProject(p.id, { name: e.target.value })} placeholder="A11y Lighthouse" />
                  </label>
                  <label className="field">
                    <span className="field__label">Link</span>
                    <input className="input" value={p.link} onChange={(e) => updateProject(p.id, { link: e.target.value })} placeholder="github.com/you/project" />
                  </label>
                  <label className="field grid-span-2">
                    <span className="field__label">Description</span>
                    <textarea className="textarea" rows={2} value={p.description} onChange={(e) => updateProject(p.id, { description: e.target.value })} placeholder="What it does and the result (e.g. used by 300 developers)." />
                  </label>
                </div>
              </div>
            ))}
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => mutate((d) => ({ ...d, projects: [...d.projects, { id: newId("proj"), name: "", description: "", link: "" }] }))}
            >
              <Plus size={15} /> Add project
            </button>
          </Section>

          <Section icon={<Award size={18} />} title="Certifications & languages" sub="Optional extras that pass ATS keyword filters and signal breadth.">
            <div className="field">
              <span className="field__label">
                <Award size={13} /> Certifications
              </span>
              <TagsInput value={data.certifications} onChange={(certifications) => mutate((d) => ({ ...d, certifications }))} placeholder="e.g. AWS Certified Cloud Practitioner" suggestions={["AWS Certified Cloud Practitioner", "Google Analytics Certification", "PMP", "Scrum Master", "CompTIA Security+"]} />
            </div>
            <div className="field">
              <span className="field__label">
                <Languages size={13} /> Languages
              </span>
              <TagsInput value={data.languages} onChange={(languages) => mutate((d) => ({ ...d, languages }))} placeholder="e.g. English" suggestions={["English", "Spanish", "French", "German", "Mandarin", "Hindi", "Arabic", "Portuguese"]} />
            </div>
          </Section>
        </div>

        <aside className="editor-side">
          <div className="editor-side__tabs" role="tablist" aria-label="Resume tools">
            <button type="button" role="tab" aria-selected={tab === "preview"} className={cx(tab === "preview" && "is-active")} onClick={() => setTab("preview")}>
              <FileText size={15} /> Preview
            </button>
            <button type="button" role="tab" aria-selected={tab === "ats"} className={cx(tab === "ats" && "is-active")} onClick={() => setTab("ats")}>
              <Target size={15} /> ATS check
            </button>
            <button type="button" role="tab" aria-selected={tab === "tailor"} className={cx(tab === "tailor" && "is-active")} onClick={() => setTab("tailor")}>
              <Wand2 size={15} /> Tailor to job
            </button>
          </div>

          <div className="editor-side__panel">
            {tab === "preview" && <PreviewTab data={data} onPrint={() => window.print()} />}
            {tab === "ats" && <AtsTab resumeId={resume.id} dirty={dirty} save={save} />}
            {tab === "tailor" && <TailorTab resumeId={resume.id} dirty={dirty} save={save} />}
          </div>
        </aside>
      </div>

      {createPortal(
        <div id="resume-print-root">
          <ResumePreview data={data} />
        </div>,
        document.body
      )}
    </div>
  );
}

function PreviewTab({ data, onPrint }: { data: ResumeData; onPrint: () => void }) {
  return (
    <div className="side-tab">
      <div className="side-tab__bar">
        <p className="side-tab__hint">Live preview — this is exactly what prints to PDF.</p>
        <button type="button" className="btn btn--primary btn--sm" onClick={onPrint}>
          <Download size={14} /> PDF
        </button>
      </div>
      <div className="preview-scroll">
        <div className="preview-scale">
          <ResumePreview data={data} />
        </div>
      </div>
      <p className="side-tab__foot">Tip: in the print dialog choose “Save as PDF”, A4 or Letter, margins “Default”, and turn off headers & footers.</p>
    </div>
  );
}

function AtsTab({ resumeId, dirty, save }: { resumeId: number; dirty: boolean; save: (notify?: boolean) => Promise<boolean> }) {
  const toast = useToast();
  const [jd, setJd] = useState("");
  const [report, setReport] = useState<AtsReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function analyze() {
    setBusy(true);
    setError("");
    try {
      if (dirty) {
        const ok = await save(false);
        if (!ok) return;
      }
      const res = await apiPost<{ report: AtsReport }>("/api/ats", { resumeId, jobDescription: jd.trim() });
      setReport(res.report);
      toast.success("ATS analysis complete.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="side-tab">
      <div className="side-tab__block">
        <label className="field">
          <span className="field__label">Compare against a job description <em>optional</em></span>
          <textarea
            className="textarea"
            rows={4}
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            placeholder="Paste the job description here for a keyword-match score…"
          />
        </label>
        <button type="button" className="btn btn--primary btn--block" onClick={() => void analyze()} disabled={busy}>
          {busy ? <Spinner size={16} /> : <Target size={16} />}
          {busy ? "Analysing…" : report ? "Re-run ATS analysis" : "Analyse my resume"}
        </button>
        <p className="side-tab__foot side-tab__foot--tight">We save your latest edits first, then score: contact details, sections, quantified impact, action verbs, length, keywords and formatting.</p>
        {error && <div className="alert alert--error">{error}</div>}
      </div>

      {report && (
        <div className="ats-result">
          <div className="ats-summary">
            <ScoreRing score={report.score} size={96} stroke={9} label={report.grade} />
            <div>
              <strong className={`ats-grade tone-text-${scoreTone(report.score)}`}>{report.grade}</strong>
              <span>
                {report.wordCount} words · {report.bulletCount} bullets · {report.stats.quantifiedBullets} with numbers
              </span>
            </div>
          </div>

          <div className="ats-checks">
            {report.checks.map((c) => {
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

          {report.advice.length > 0 && (
            <div className="ats-block">
              <h3><AlertTriangle size={15} /> Top improvements</h3>
              <ul className="tip-list">
                {report.advice.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          {report.hasJobDescription && (
            <div className="ats-block">
              <h3>Keyword match</h3>
              {report.matchedKeywords.length > 0 && (
                <>
                  <p className="ats-sub">Found in your resume ({report.matchedKeywords.length})</p>
                  <div className="chips">
                    {report.matchedKeywords.slice(0, 16).map((k) => (
                      <span className="chip chip--green" key={k}>
                        <CheckCircle2 size={12} /> {k}
                      </span>
                    ))}
                  </div>
                </>
              )}
              {report.missingKeywords.length > 0 && (
                <>
                  <p className="ats-sub">In the job description, not in your resume ({report.missingKeywords.length})</p>
                  <div className="chips">
                    {report.missingKeywords.map((k) => (
                      <span className="chip chip--warn" key={k}>
                        {k}
                      </span>
                    ))}
                  </div>
                  <p className="side-tab__foot side-tab__foot--tight">Add only the ones you genuinely have — then use “Tailor to job” to create a focused copy.</p>
                </>
              )}
            </div>
          )}

          {!report.hasJobDescription && report.matchedKeywords.length > 0 && (
            <div className="ats-block">
              <h3>Skills detected on your resume</h3>
              <div className="chips">
                {report.matchedKeywords.slice(0, 24).map((k) => (
                  <span className="chip" key={k}>
                    {k}
                  </span>
                ))}
              </div>
              <p className="side-tab__foot side-tab__foot--tight">Paste a job description above to score exact keyword coverage for a specific role.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TailorTab({ resumeId, dirty, save }: { resumeId: number; dirty: boolean; save: (notify?: boolean) => Promise<boolean> }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [jobId, setJobId] = useState("");
  const [useAI, setUseAI] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TailorResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    apiGet<JobsResponse>("/api/jobs?sort=match&limit=60")
      .then((res) => {
        if (alive) setJobs(res.jobs);
      })
      .catch(() => {
        if (alive) setJobs([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const grouped = useMemo(() => jobs || [], [jobs]);

  async function run() {
    if (!jobId) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      if (dirty) {
        const ok = await save(false);
        if (!ok) return;
      }
      const res = await apiPost<TailorResult>(`/api/resumes/${resumeId}/tailor`, { jobId: Number(jobId), useAI });
      setResult(res);
      toast.success(res.method === "ai" ? "Tailored copy created with AI." : "Tailored copy created.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="side-tab">
      <div className="side-tab__block">
        <p className="side-tab__lead">
          Create a <strong>new copy</strong> of this resume tuned to one role. OpenApply reorders your real skills and bullets, strengthens
          weak openings and aligns your summary — it never invents experience. Your original resume stays untouched.
        </p>
        <label className="field">
          <span className="field__label">Target role</span>
          <select className="select" value={jobId} onChange={(e) => setJobId(e.target.value)} disabled={!jobs}>
            <option value="">{jobs ? (grouped.length ? "Choose a role from your feed…" : "No roles loaded yet") : "Loading roles…"}</option>
            {grouped.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} — {j.company} ({j.match?.score ?? "–"}% match)
              </option>
            ))}
          </select>
          {jobs && jobs.length === 0 && (
            <span className="field__hint">
              No roles available. <Link to="/app/jobs" className="text-link">Refresh the job feed</Link>.
            </span>
          )}
        </label>
        <label className="check">
          <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
          <span>Use my AI provider when configured (falls back to the built-in engine automatically)</span>
        </label>
        <button type="button" className="btn btn--primary btn--block" onClick={() => void run()} disabled={busy || !jobId}>
          {busy ? <Spinner size={16} /> : <Wand2 size={16} />}
          {busy ? "Tailoring your resume…" : "Create tailored copy"}
        </button>
        {error && <div className="alert alert--error">{error}</div>}
      </div>

      {result && (
        <div className="tailor-result">
          <div className="tailor-result__head">
            <div>
              <strong>Tailored copy created</strong>
              <span>
                {result.job.title} · {result.job.company}
              </span>
            </div>
            <MethodBadge method={result.method} model={result.model} />
          </div>
          {result.aiNote && <Alert tone="warn">AI tailoring wasn’t available ({result.aiNote}). The built-in tailoring engine was used instead.</Alert>}
          {result.changes.length > 0 ? (
            <ul className="change-list">
              {result.changes.map((c, i) => (
                <li key={i}>
                  <CheckCircle2 size={15} /> {c}
                </li>
              ))}
            </ul>
          ) : (
            <p className="side-tab__hint">Your resume was already well aligned — the copy keeps your wording and facts.</p>
          )}
          {result.matchedKeywords.length > 0 && (
            <div className="ats-block">
              <h3>Covered keywords</h3>
              <div className="chips">
                {result.matchedKeywords.slice(0, 12).map((k) => (
                  <span className="chip chip--green" key={k}>
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
          {result.missingKeywords.length > 0 && (
            <div className="ats-block">
              <h3>Still missing <span className="ats-h3-note">(add only if true)</span></h3>
              <div className="chips">
                {result.missingKeywords.map((k) => (
                  <span className="chip chip--warn" key={k}>
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="tailor-result__actions">
            <button type="button" className="btn btn--primary" onClick={() => navigate(`/app/resumes/${result.resume.id}`)}>
              Open tailored copy <ArrowLeft size={15} className="flip-x" />
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setResult(null)}>
              Tailor another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
