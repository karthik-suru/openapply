import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Check,
  ClipboardCheck,
  Copy,
  Download,
  FilePlus2,
  Mail,
  Plus,
  Save,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { EmptyState, MethodBadge, PageLoader, Spinner } from "../components/Bits";
import { ConfirmDialog, Modal } from "../components/Modal";
import { ScoreRing } from "../components/ScoreRing";
import { useToast } from "../context/ToastContext";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "../lib/api";
import { cx, downloadText, formatDate, safeFilename, scoreTone, TONE_LABELS } from "../lib/format";
import type { CoverLetter, CoverLetterSummary, Job, JobsResponse, LetterCheck, ResumeMeta } from "../lib/types";

export function CoverLetters() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [letters, setLetters] = useState<CoverLetterSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [current, setCurrent] = useState<CoverLetter | null>(null);
  const [loadingLetter, setLoadingLetter] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [check, setCheck] = useState<LetterCheck | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [error, setError] = useState("");
  const checkRef = useRef<HTMLDivElement | null>(null);

  const loadList = useCallback(async (preferId?: number | null) => {
    try {
      const res = await apiGet<{ letters: CoverLetterSummary[] }>("/api/cover-letters");
      setLetters(res.letters);
      setError("");
      const queryId = Number(searchParams.get("letter")) || null;
      const wanted = preferId ?? queryId ?? selectedId;
      if (wanted && res.letters.some((l) => l.id === wanted)) {
        setSelectedId(wanted);
      } else if (res.letters.length) {
        setSelectedId(res.letters[0].id);
      } else {
        setSelectedId(null);
        setCurrent(null);
      }
    } catch (e) {
      setError(errorMessage(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    setLoadingLetter(true);
    setCheck(null);
    apiGet<{ coverLetter: CoverLetter }>(`/api/cover-letters/${selectedId}`)
      .then((res) => {
        if (!alive) return;
        setCurrent(res.coverLetter);
        setTitle(res.coverLetter.title);
        setBody(res.coverLetter.body);
        setDirty(false);
      })
      .catch((e) => {
        if (alive) toast.error(errorMessage(e));
      })
      .finally(() => {
        if (alive) setLoadingLetter(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedId, toast]);

  function selectLetter(id: number) {
    if (id === selectedId) return;
    if (dirty && !window.confirm("You have unsaved changes in this letter. Switch anyway?")) return;
    setSelectedId(id);
    setSearchParams({ letter: String(id) }, { replace: true });
  }

  async function save(notify = true) {
    if (!current) return false;
    setSaving(true);
    try {
      const res = await apiPut<{ coverLetter: CoverLetter }>(`/api/cover-letters/${current.id}`, { title: title.trim() || "Untitled letter", body });
      setCurrent({ ...current, ...res.coverLetter, job: current.job });
      setTitle(res.coverLetter.title);
      setDirty(false);
      setLetters((prev) => (prev ? prev.map((l) => (l.id === current.id ? { ...l, title: res.coverLetter.title, snippet: res.coverLetter.body.slice(0, 180), updated_at: res.coverLetter.updated_at } : l)) : prev));
      if (notify) toast.success("Cover letter saved.");
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!current) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/cover-letters/${current.id}`);
      toast.success("Cover letter deleted.");
      setConfirmDelete(false);
      setCurrent(null);
      setSelectedId(null);
      setSearchParams({}, { replace: true });
      await loadList(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  async function copyBody() {
    try {
      await navigator.clipboard.writeText(body);
      toast.success("Letter copied to clipboard.");
    } catch {
      toast.error("Couldn’t access the clipboard — select the text and copy manually.");
    }
  }

  async function runCheck() {
    if (!current) return;
    if (dirty && !(await save(false))) return;
    setCheckBusy(true);
    try {
      let jobDescription = "";
      if (current.jobId) {
        try {
          const j = await apiGet<{ job: { description: string; title: string; company: string } }>(`/api/jobs/${current.jobId}`);
          jobDescription = j.job.description || "";
        } catch {
          jobDescription = "";
        }
      }
      const res = await apiPost<{ report: LetterCheck }>("/api/cover-letters/check", { text: body, jobDescription });
      setCheck(res.report);
      window.setTimeout(() => checkRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCheckBusy(false);
    }
  }

  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Cover letters</p>
          <h1 className="page-title">Cover letter studio</h1>
          <p className="page-sub">Role-specific letters built only from your real experience. Edit freely, check them before sending, then copy or download as plain text.</p>
        </div>
        <div className="page-head__actions">
          <button type="button" className="btn btn--primary" onClick={() => setModalOpen(true)}>
            <Plus size={17} /> New cover letter
          </button>
        </div>
      </header>

      {error && <div className="alert alert--error">{error}</div>}

      {!letters ? (
        <PageLoader label="Loading cover letters…" />
      ) : letters.length === 0 ? (
        <EmptyState
          icon={<Mail size={24} />}
          title="No cover letters yet"
          action={
            <button type="button" className="btn btn--primary" onClick={() => setModalOpen(true)}>
              <FilePlus2 size={16} /> Write your first cover letter
            </button>
          }
        >
          Pick a role from your job feed and OpenApply will draft a letter that connects your actual achievements to what the role needs.
        </EmptyState>
      ) : (
        <div className="cl-layout">
          <aside className="cl-list" aria-label="Saved cover letters">
            {letters.map((l) => (
              <button
                key={l.id}
                type="button"
                className={cx("cl-item", l.id === selectedId && "is-active")}
                onClick={() => selectLetter(l.id)}
              >
                <span className="cl-item__icon">
                  <Mail size={17} />
                </span>
                <span className="cl-item__body">
                  <strong>{l.title}</strong>
                  <em>
                    {l.job_title && l.job_company ? `${l.job_company} · ` : ""}
                    {TONE_LABELS[l.tone] || l.tone} · {formatDate(l.updated_at)}
                  </em>
                  <span className="cl-item__snippet">{l.snippet}</span>
                </span>
                <span className={cx("method-dot", l.method === "ai" ? "is-ai" : "")} title={l.method === "ai" ? "Written with AI" : "Written by built-in engine"} />
              </button>
            ))}
          </aside>

          <section className="panel cl-editor">
            {loadingLetter || !current ? (
              <PageLoader label="Opening letter…" />
            ) : (
              <>
                <div className="cl-editor__head">
                  <div className="cl-editor__title">
                    <input
                      className="title-input"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setDirty(true);
                      }}
                      maxLength={160}
                      aria-label="Cover letter title"
                    />
                    <div className="cl-editor__meta">
                      <span className="badge">{TONE_LABELS[current.tone] || current.tone} tone</span>
                      <MethodBadge method={current.method} />
                      {current.job && (
                        <span className="cl-editor__job">
                          For <strong>{current.job.title}</strong> at <strong>{current.job.company}</strong>
                        </span>
                      )}
                      {dirty && <span className="save-state save-state--dirty"><i /> Unsaved changes</span>}
                    </div>
                  </div>
                  <div className="cl-editor__actions">
                    <button type="button" className="btn btn--outline btn--sm" onClick={() => void copyBody()}>
                      <Copy size={14} /> Copy
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => downloadText(`${safeFilename(current.title)}.txt`, body)}
                    >
                      <Download size={14} /> .txt
                    </button>
                    <button type="button" className="icon-btn icon-btn--danger" onClick={() => setConfirmDelete(true)} title="Delete letter" aria-label="Delete letter">
                      <Trash2 size={16} />
                    </button>
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => void save()} disabled={saving || !dirty}>
                      {saving ? <Spinner size={14} /> : <Save size={14} />}
                      {saving ? "Saving…" : dirty ? "Save" : "Saved"}
                    </button>
                  </div>
                </div>

                <textarea
                  className="textarea cl-editor__body"
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setDirty(true);
                  }}
                  rows={20}
                  spellCheck
                  aria-label="Cover letter body"
                />
                <div className="cl-editor__foot">
                  <span>
                    {wordCount} words · {body.length} characters ·{" "}
                    {wordCount >= 150 && wordCount <= 350 ? (
                      <em className="ok-text">good length</em>
                    ) : wordCount < 150 ? (
                      <em className="warn-text">aim for 150–350 words</em>
                    ) : (
                      <em className="warn-text">consider trimming to 350 words</em>
                    )}
                  </span>
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => void runCheck()} disabled={checkBusy || wordCount === 0}>
                    {checkBusy ? <Spinner size={14} /> : <ClipboardCheck size={15} />}
                    {checkBusy ? "Checking…" : "Check my letter"}
                  </button>
                </div>

                {check && (
                  <div className="cl-check" ref={checkRef}>
                    <div className="cl-check__head">
                      <ScoreRing score={check.score} size={86} stroke={8} label={check.grade} />
                      <div>
                        <h3>
                          <Target size={17} /> Cover letter check
                        </h3>
                        <p>
                          {check.grade} · {check.wordCount} words
                          {check.hasJobDescription ? ` · ${check.keywordCoverage}% of the job’s keywords echoed` : " · paste a job description when generating to score keyword alignment"}
                        </p>
                      </div>
                    </div>
                    <div className="cl-check__grid">
                      {check.checks.map((c) => {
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
                    {check.tips.length > 0 && (
                      <div className="ats-block">
                        <h3>Make it stronger</h3>
                        <ul className="tip-list">
                          {check.tips.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {check.hasJobDescription && check.keywords.length > 0 && (
                      <div className="ats-block">
                        <h3>Keywords in the posting</h3>
                        <div className="chips">
                          {check.keywords.slice(0, 18).map((k) => {
                            const hit = body.toLowerCase().includes(k.toLowerCase());
                            return (
                              <span className={cx("chip", hit ? "chip--green" : "chip--warn")} key={k}>
                                {hit && <Check size={12} />} {k}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {modalOpen && (
        <NewLetterModal
          onClose={() => setModalOpen(false)}
          onCreated={async (letterId, warning) => {
            setModalOpen(false);
            if (warning) toast.info(warning);
            else toast.success("Cover letter drafted.");
            await loadList(letterId);
            setSelectedId(letterId);
            setSearchParams({ letter: String(letterId) }, { replace: true });
          }}
        />
      )}

      {confirmDelete && current && (
        <ConfirmDialog
          title="Delete this cover letter?"
          message={
            <>
              <strong>{current.title}</strong> will be permanently deleted. Applications that used it keep their record but lose the attached
              letter.
            </>
          }
          confirmLabel="Delete letter"
          busy={deleting}
          onConfirm={() => void remove()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

function NewLetterModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number, warning?: string) => void | Promise<void> }) {
  const [resumes, setResumes] = useState<ResumeMeta[] | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [resumeId, setResumeId] = useState<string>("");
  const [source, setSource] = useState<"job" | "manual">("job");
  const [jobId, setJobId] = useState<string>("");
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [jd, setJd] = useState("");
  const [tone, setTone] = useState("professional");
  const [useAI, setUseAI] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiGet<{ resumes: ResumeMeta[] }>("/api/resumes").catch(() => ({ resumes: [] })),
      apiGet<JobsResponse>("/api/jobs?sort=match&limit=60").catch(() => ({ jobs: [] } as unknown as JobsResponse)),
    ]).then(([r, j]) => {
      if (!alive) return;
      setResumes(r.resumes);
      setJobs(j.jobs || []);
      const def = r.resumes.find((x) => x.is_default) || r.resumes[0];
      if (def) setResumeId(String(def.id));
      if (j.jobs?.length) setJobId(String(j.jobs[0].id));
    });
    return () => {
      alive = false;
    };
  }, []);

  const noJobs = jobs !== null && jobs.length === 0;
  const effectiveSource = noJobs ? "manual" : source;

  async function generate() {
    setError("");
    if (effectiveSource === "job" && !jobId) {
      setError("Choose a role from your feed, or switch to pasting a job description.");
      return;
    }
    if (effectiveSource === "manual" && role.trim().length < 2 && jd.trim().length < 30) {
      setError("Enter a role title, or paste a job description of at least 30 characters.");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        tone,
        useAI,
        resumeId: resumeId ? Number(resumeId) : undefined,
      };
      if (effectiveSource === "job") payload.jobId = Number(jobId);
      else Object.assign(payload, { role, company, jobDescription: jd });
      const res = await apiPost<{ coverLetter: CoverLetter; method: string; fallbackReason?: string }>("/api/cover-letters", payload);
      const warning = res.fallbackReason
        ? `AI generation wasn’t available (${res.fallbackReason}) — a built-in draft was created instead.`
        : undefined;
      await onCreated(res.coverLetter.id, warning);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={
        <span className="modal-title-row">
          <Sparkles size={19} /> New cover letter
        </span>
      }
      subtitle="Built only from your resume facts and the job description. No invented experience."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn--primary" onClick={() => void generate()} disabled={busy}>
            {busy ? <Spinner size={16} /> : <Sparkles size={16} />}
            {busy ? "Writing your letter…" : "Generate cover letter"}
          </button>
        </>
      }
    >
      <div className="letter-form">
        {error && <div className="alert alert--error">{error}</div>}

        <div className="grid-2">
          <label className="field">
            <span className="field__label">Resume to draw from</span>
            <select className="select" value={resumeId} onChange={(e) => setResumeId(e.target.value)} disabled={!resumes}>
              {resumes === null && <option value="">Loading…</option>}
              {resumes !== null && resumes.length === 0 && <option value="">No resumes yet — using your name only</option>}
              {(resumes || []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} {r.is_default ? "(default)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Target role source</span>
            <div className="segmented segmented--full">
              <button type="button" className={cx(effectiveSource === "job" && "is-active")} onClick={() => setSource("job")} disabled={noJobs}>
                From my job feed
              </button>
              <button type="button" className={cx(effectiveSource === "manual" && "is-active")} onClick={() => setSource("manual")}>
                Paste manually
              </button>
            </div>
          </label>
        </div>

        {effectiveSource === "job" ? (
          <label className="field">
            <span className="field__label">Role</span>
            <select className="select" value={jobId} onChange={(e) => setJobId(e.target.value)} disabled={!jobs}>
              {jobs === null && <option value="">Loading roles…</option>}
              {(jobs || []).map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} — {j.company} ({j.match?.score ?? "–"}% match)
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <div className="grid-2">
              <label className="field">
                <span className="field__label">Role title</span>
                <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Manager" />
              </label>
              <label className="field">
                <span className="field__label">Company <em>optional</em></span>
                <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Acme Inc." />
              </label>
            </div>
            <label className="field">
              <span className="field__label">Job description <em>paste for the best keyword alignment</em></span>
              <textarea className="textarea" rows={5} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the full job description here…" />
            </label>
          </>
        )}

        <div className="field">
          <span className="field__label">Tone</span>
          <div className="tone-grid" role="radiogroup" aria-label="Tone">
            {[
              { id: "professional", desc: "Polished and direct — the safe default for most roles." },
              { id: "enthusiastic", desc: "Warm and energetic — good for mission-driven teams." },
              { id: "concise", desc: "Short and scannable — ideal for startups and busy hiring managers." },
              { id: "confident", desc: "Assured and achievement-led — for senior or competitive roles." },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={tone === t.id}
                className={cx("tone-card", tone === t.id && "is-active")}
                onClick={() => setTone(t.id)}
              >
                <strong>{TONE_LABELS[t.id]}</strong>
                <span>{t.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="check">
          <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
          <span>Use my AI provider when configured. Without one (or if it fails), the built-in writer drafts the letter — nothing breaks.</span>
        </label>
        <p className="field__hint">
          The new letter is saved to your library straight away. Need a role first? <Link to="/app/jobs" className="text-link">Browse the job feed</Link>.
        </p>
      </div>
    </Modal>
  );
}
