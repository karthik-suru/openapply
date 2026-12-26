import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  ListChecks,
  MessagesSquare,
  Play,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { ScoreRing } from "../components/ScoreRing";
import { EmptyState, MethodBadge, PageLoader, Spinner } from "../components/Bits";
import { ConfirmDialog } from "../components/Modal";
import { useToast } from "../context/ToastContext";
import { apiDelete, apiGet, apiPost, errorMessage } from "../lib/api";
import { cx, formatDateTime, scoreTone } from "../lib/format";
import type {
  InterviewFeedback,
  InterviewSession,
  InterviewSessionSummary,
  Job,
  JobsResponse,
  Profile,
  StarOutline,
} from "../lib/types";

const DIFFICULTIES = [
  { id: "starter", label: "Starter", desc: "6 questions · core behavioral and role fit" },
  { id: "standard", label: "Standard", desc: "8 questions · behavioral + skills + company" },
  { id: "senior", label: "Senior", desc: "10 questions · adds leadership and strategy" },
];

const DIFF_LABEL: Record<string, string> = { starter: "Starter", standard: "Standard", senior: "Senior" };

const TYPE_LABEL: Record<string, string> = { behavioral: "Behavioral", role: "Role-specific", company: "Company" };

export function InterviewPrep() {
  const toast = useToast();
  const [sessions, setSessions] = useState<InterviewSessionSummary[] | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [active, setActive] = useState<InterviewSession | null>(null);

  const [role, setRole] = useState("");
  const [jobId, setJobId] = useState("");
  const [difficulty, setDifficulty] = useState("standard");
  const [useAI, setUseAI] = useState(true);
  const [starting, setStarting] = useState(false);
  const [setupError, setSetupError] = useState("");

  const [qIndex, setQIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [answerBusy, setAnswerBusy] = useState(false);
  const [answerError, setAnswerError] = useState("");
  const [extra, setExtra] = useState<{ kind: "outline"; data: StarOutline } | { kind: "sample"; data: { text: string; note: string } } | null>(null);
  const [extraBusy, setExtraBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<InterviewSessionSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiGet<{ sessions: InterviewSessionSummary[] }>("/api/interview/sessions");
      setSessions(res.sessions);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
    apiGet<{ profile: Profile }>("/api/profile")
      .then((r) => {
        setProfile(r.profile);
        setRole((prev) => prev || r.profile.target_roles[0] || r.profile.headline || "");
      })
      .catch(() => {});
    apiGet<JobsResponse>("/api/jobs?sort=match&limit=60")
      .then((r) => setJobs(r.jobs || []))
      .catch(() => setJobs([]));
  }, [loadSessions]);

  function openSession(s: InterviewSession) {
    setActive(s);
    const nextDrafts: Record<string, string> = {};
    for (const q of s.questions) nextDrafts[q.id] = s.answers?.[q.id]?.answer || "";
    setDrafts(nextDrafts);
    const firstUnanswered = s.questions.findIndex((q) => !s.answers?.[q.id]);
    setQIndex(firstUnanswered === -1 ? 0 : firstUnanswered);
    setExtra(null);
    setAnswerError("");
  }

  async function startSession() {
    setSetupError("");
    if (!role.trim()) {
      setSetupError("Enter the role you’re preparing for, or pick a job from your feed.");
      return;
    }
    setStarting(true);
    try {
      const res = await apiPost<{ session: InterviewSession; fallbackReason?: string }>("/api/interview/sessions", {
        role: role.trim(),
        jobId: jobId ? Number(jobId) : undefined,
        difficulty,
        useAI,
      });
      if (res.fallbackReason) toast.info(`AI question generation wasn’t available — using the built-in question bank.`);
      openSession(res.session);
      void loadSessions();
    } catch (e) {
      setSetupError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  }

  async function openExisting(id: number) {
    try {
      const res = await apiGet<{ session: InterviewSession }>(`/api/interview/sessions/${id}`);
      openSession(res.session);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function removeSession() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/interview/sessions/${confirmDelete.id}`);
      toast.success("Practice session deleted.");
      setConfirmDelete(null);
      await loadSessions();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  if (active) {
    const question = active.questions[qIndex];
    const feedback: InterviewFeedback | undefined = question ? active.answers?.[question.id] : undefined;
    const draft = question ? drafts[question.id] || "" : "";
    const words = draft.trim() ? draft.trim().split(/\s+/).length : 0;
    const answeredCount = active.questions.filter((q) => active.answers?.[q.id]).length;

    async function submitAnswer() {
      if (!question) return;
      setAnswerError("");
      if (draft.trim().length < 15) {
        setAnswerError("Write a little more — aim for 60–180 words, like you would say it out loud.");
        return;
      }
      setAnswerBusy(true);
      try {
        const res = await apiPost<{ feedback: InterviewFeedback; fallbackReason?: string; session: InterviewSession }>(
          `/api/interview/sessions/${active!.id}/answer`,
          { questionId: question.id, answer: draft, useAI }
        );
        setActive(res.session);
        if (res.fallbackReason) toast.info("AI feedback wasn’t available — showing the built-in STAR analysis.");
        void loadSessions();
      } catch (e) {
        setAnswerError(errorMessage(e));
      } finally {
        setAnswerBusy(false);
      }
    }

    async function fetchExtra(kind: "outline" | "sample") {
      if (!question) return;
      setExtraBusy(true);
      try {
        if (kind === "outline") {
          const res = await apiPost<{ outline: StarOutline }>(`/api/interview/sessions/${active!.id}/outline`, { questionId: question.id });
          setExtra({ kind: "outline", data: res.outline });
        } else {
          const res = await apiPost<{ sample: { text: string; note: string } }>(`/api/interview/sessions/${active!.id}/sample`, { questionId: question.id });
          setExtra({ kind: "sample", data: res.sample });
        }
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        setExtraBusy(false);
      }
    }

    return (
      <div className="page">
        <button type="button" className="back-link" onClick={() => setActive(null)}>
          <ArrowLeft size={15} /> All practice sessions
        </button>

        <header className="iv-head">
          <div>
            <p className="eyebrow">Mock interview</p>
            <h1 className="page-title">{active.role}</h1>
            <div className="iv-head__meta">
              <span className="badge">{DIFF_LABEL[active.difficulty] || active.difficulty}</span>
              <span className="badge badge--ghost">{active.questions.length} questions</span>
              <span className="badge badge--ghost">
                {answeredCount}/{active.questions.length} answered
              </span>
              <span className="muted-small">Started {formatDateTime(active.createdAt)}</span>
            </div>
          </div>
          <div className="iv-head__score">
            {active.averageScore !== null ? (
              <>
                <ScoreRing score={active.averageScore} size={76} stroke={8} />
                <div>
                  <strong>Average score</strong>
                  <span>
                    across {answeredCount} answered question{answeredCount === 1 ? "" : "s"}
                  </span>
                </div>
              </>
            ) : (
              <div className="iv-head__tip">
                <Lightbulb size={17} />
                <span>Answer in STAR format: Situation → Task → Action → Result. Aim for 60–90 seconds and end with a number.</span>
              </div>
            )}
          </div>
        </header>

        <div className="iv-layout">
          <aside className="iv-nav" aria-label="Questions">
            {active.questions.map((q, i) => {
              const fb = active.answers?.[q.id];
              return (
                <button
                  key={q.id}
                  type="button"
                  className={cx("iv-navitem", i === qIndex && "is-active", fb && "is-done")}
                  onClick={() => {
                    setQIndex(i);
                    setExtra(null);
                    setAnswerError("");
                  }}
                >
                  <span className="iv-navitem__num">{fb ? <CheckCircle2 size={16} /> : i + 1}</span>
                  <span className="iv-navitem__body">
                    <em>{TYPE_LABEL[q.type] || q.type}</em>
                    <strong>{q.text}</strong>
                  </span>
                  {fb && <span className={cx("iv-navitem__score", `tone-${scoreTone(fb.overall)}`)}>{fb.overall}</span>}
                </button>
              );
            })}
          </aside>

          {question && (
            <section className="iv-question panel">
              <div className="iv-qhead">
                <span className="badge badge--indigo">
                  Question {qIndex + 1} of {active.questions.length}
                </span>
                <span className="badge badge--ghost">{TYPE_LABEL[question.type] || question.type}</span>
              </div>
              <h2 className="iv-qtext">{question.text}</h2>
              {question.hint && (
                <div className="iv-hint">
                  <Lightbulb size={16} />
                  <p>
                    <strong>How to answer well:</strong> {question.hint}
                  </p>
                </div>
              )}

              <label className="field">
                <span className="field__label">
                  Your answer <em>written as you would say it</em>
                </span>
                <textarea
                  className="textarea iv-answer"
                  rows={8}
                  value={draft}
                  onChange={(e) => setDrafts((d) => ({ ...d, [question.id]: e.target.value }))}
                  placeholder="When I was at… our team needed to… I was responsible for… I did X, then Y… As a result, [number]…"
                />
                <span className="field__hint">
                  {words} words · {words >= 70 && words <= 220 ? "a good spoken length" : "aim for 70–200 words (60–90 seconds)"}
                </span>
              </label>

              {answerError && <div className="alert alert--error">{answerError}</div>}

              <div className="iv-actions">
                <button type="button" className="btn btn--primary" onClick={() => void submitAnswer()} disabled={answerBusy}>
                  {answerBusy ? <Spinner size={16} /> : <Sparkles size={16} />}
                  {answerBusy ? "Scoring your answer…" : feedback ? "Re-score my answer" : "Get feedback"}
                </button>
                <button type="button" className="btn btn--outline" onClick={() => void fetchExtra("outline")} disabled={extraBusy}>
                  {extraBusy ? <Spinner size={15} /> : <ListChecks size={16} />} STAR outline
                </button>
                <button type="button" className="btn btn--outline" onClick={() => void fetchExtra("sample")} disabled={extraBusy}>
                  <Sparkles size={16} /> Sample answer
                </button>
                <span className="modal-foot-spacer" />
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setQIndex((i) => Math.max(0, i - 1))} disabled={qIndex === 0}>
                  <ChevronLeft size={16} /> Prev
                </button>
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => {
                    setQIndex((i) => Math.min(active.questions.length - 1, i + 1));
                    setExtra(null);
                    setAnswerError("");
                  }}
                  disabled={qIndex >= active.questions.length - 1}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>

              {extra && (
                <div className="iv-extra">
                  <div className="iv-extra__head">
                    <strong>{extra.kind === "outline" ? "STAR outline for this question" : "Sample answer structure"}</strong>
                    <button type="button" className="icon-btn" onClick={() => setExtra(null)} aria-label="Close helper">
                      <X size={16} />
                    </button>
                  </div>
                  {extra.kind === "outline" ? (
                    <div className="star-grid">
                      {(["S", "T", "A", "R"] as const).map((k) => (
                        <div className="star-cell" key={k}>
                          <span className={`star-cell__letter star-cell__letter--${k.toLowerCase()}`}>{k}</span>
                          <div>
                            <strong>{k === "S" ? "Situation" : k === "T" ? "Task" : k === "A" ? "Action" : "Result"}</strong>
                            <p>{extra.data[k]}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <p className="iv-sample">{extra.data.text}</p>
                      <p className="field__hint">{extra.data.note}</p>
                    </div>
                  )}
                </div>
              )}

              {feedback && (
                <div className="iv-feedback">
                  <div className="iv-feedback__top">
                    <ScoreRing score={feedback.overall} size={92} stroke={9} />
                    <div>
                      <div className="iv-feedback__grade">
                        <h3 className={`tone-text-${scoreTone(feedback.overall)}`}>{feedback.grade}</h3>
                        <MethodBadge method={feedback.method} model={feedback.model} />
                      </div>
                      <p>{feedback.summary}</p>
                      <div className="star-flags">
                        {(["situation", "task", "action", "result"] as const).map((k) => (
                          <span key={k} className={cx("star-flag", feedback.star?.[k] && "is-hit")}>
                            {feedback.star?.[k] ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                            {k[0].toUpperCase() + k.slice(1)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="iv-criteria">
                    {feedback.criteria.map((c) => (
                      <div className="ats-check" key={c.key}>
                        <div className="ats-check__head">
                          <span>{c.label}</span>
                          <strong>
                            {c.score}/{c.max}
                          </strong>
                        </div>
                        <div className="progress progress--sm">
                          <span className={cx(c.score / c.max >= 0.8 ? "is-good" : c.score / c.max >= 0.55 ? "is-mid" : "is-low")} style={{ width: `${(c.score / c.max) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="iv-notes-grid">
                    <div>
                      <h4>
                        <CheckCircle2 size={15} /> What worked
                      </h4>
                      <ul>
                        {feedback.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4>
                        <Target size={15} /> Make it stronger
                      </h4>
                      <ul>
                        {feedback.improvements.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {confirmDelete && (
          <ConfirmDialog
            title="Delete this practice session?"
            message="Your questions and scored answers for this session will be removed."
            confirmLabel="Delete session"
            busy={deleting}
            onConfirm={() => void removeSession()}
            onCancel={() => setConfirmDelete(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Interview prep</p>
          <h1 className="page-title">Practice until it feels easy</h1>
          <p className="page-sub">Generate a realistic question set for the role you’re targeting, write your answers, and get structured STAR feedback — with an AI key or the built-in coach.</p>
        </div>
      </header>

      <div className="iv-setup-grid">
        <section className="panel iv-setup">
          <h2 className="panel__title">Start a mock interview</h2>
          <div className="grid-2">
            <label className="field">
              <span className="field__label">Role you’re preparing for</span>
              <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Senior Frontend Engineer" maxLength={140} list="role-suggestions" />
              <datalist id="role-suggestions">
                {(profile?.target_roles || []).map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span className="field__label">Base it on a job <em>optional</em></span>
              <select
                className="select"
                value={jobId}
                onChange={(e) => {
                  setJobId(e.target.value);
                  const j = jobs.find((x) => String(x.id) === e.target.value);
                  if (j && !role.trim()) setRole(j.title);
                }}
              >
                <option value="">No specific job — use the role title</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} — {j.company}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="field">
            <span className="field__label">Difficulty</span>
            <div className="diff-grid" role="radiogroup" aria-label="Difficulty">
              {DIFFICULTIES.map((d) => (
                <button key={d.id} type="button" role="radio" aria-checked={difficulty === d.id} className={cx("diff-card", difficulty === d.id && "is-active")} onClick={() => setDifficulty(d.id)}>
                  <strong>{d.label}</strong>
                  <span>{d.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="check">
            <input type="checkbox" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
            <span>Use my AI provider for questions and feedback when configured (falls back to the built-in coach automatically)</span>
          </label>

          {setupError && <div className="alert alert--error">{setupError}</div>}

          <button type="button" className="btn btn--primary btn--lg" onClick={() => void startSession()} disabled={starting}>
            {starting ? <Spinner size={18} /> : <Play size={17} />}
            {starting ? "Building your question set…" : "Start mock interview"}
          </button>
        </section>

        <aside className="panel iv-tips">
          <h2 className="panel__title">
            <Award size={18} /> How to score well
          </h2>
          <ol className="iv-tip-list">
            <li>
              <strong>Use STAR.</strong> A sentence of Situation, a sentence of Task, most of your words on the Action you personally took, and a quantified Result.
            </li>
            <li>
              <strong>Say “I”, not “we”.</strong> Interviewers score your contribution — make it explicit.
            </li>
            <li>
              <strong>End with a number.</strong> “Cut load time by 42%”, “saved 6 hours a week”, “used by 2M+ people”.
            </li>
            <li>
              <strong>Keep it to 60–90 seconds.</strong> Around 90–180 spoken words is the sweet spot.
            </li>
            <li>
              <strong>Rehearse out loud.</strong> Write the answer here, score it, then say it aloud once before the real thing.
            </li>
          </ol>
        </aside>
      </div>

      <section className="panel iv-history">
        <header className="panel__head">
          <div>
            <h2 className="panel__title">Your practice sessions</h2>
            <p className="panel__sub">Pick up where you left off or review your feedback.</p>
          </div>
        </header>
        {!sessions ? (
          <PageLoader label="Loading sessions…" />
        ) : sessions.length === 0 ? (
          <EmptyState icon={<MessagesSquare size={22} />} title="No practice sessions yet">
            Start your first mock interview above — it takes about ten minutes and immediately shows you where your stories land.
          </EmptyState>
        ) : (
          <ul className="iv-history__list">
            {sessions.map((s) => (
              <li key={s.id} className="iv-history__row">
                <span className="iv-history__icon">
                  <MessagesSquare size={18} />
                </span>
                <div className="iv-history__main">
                  <strong>{s.role}</strong>
                  <span>
                    {DIFF_LABEL[s.difficulty] || s.difficulty} · {formatDateTime(s.createdAt)} · {s.answered}/{s.questionCount} answered
                  </span>
                </div>
                {s.averageScore !== null ? (
                  <span className={cx("score-badge", `score-badge--${scoreTone(s.averageScore)}`)}>{s.averageScore} avg</span>
                ) : (
                  <span className="score-badge score-badge--none">Not scored</span>
                )}
                <button type="button" className="btn btn--outline btn--sm" onClick={() => void openExisting(s.id)}>
                  {s.answered < s.questionCount ? "Continue" : "Review"} <ArrowRight size={14} />
                </button>
                <button type="button" className="icon-btn icon-btn--danger" onClick={() => setConfirmDelete(s)} aria-label={`Delete session for ${s.role}`} title="Delete session">
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirmDelete && !active && (
        <ConfirmDialog
          title="Delete this practice session?"
          message={
            <>
              Your questions and scored answers for <strong>{confirmDelete.role}</strong> will be removed.
            </>
          }
          confirmLabel="Delete session"
          busy={deleting}
          onConfirm={() => void removeSession()}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
