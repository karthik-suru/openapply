import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Mail,
  MapPin,
  Sparkles,
  Wallet,
  Wand2,
  Wifi,
} from "lucide-react";
import { CompanyAvatar } from "../components/CompanyAvatar";
import { ScoreRing } from "../components/ScoreRing";
import { Alert, PageLoader, Spinner } from "../components/Bits";
import { Modal } from "../components/Modal";
import { useToast } from "../context/ToastContext";
import { apiGet, apiPost, errorMessage } from "../lib/api";
import { cx, formatSalary, STATUS_META, timeAgo } from "../lib/format";
import type { JobDetailResponse, KitResult } from "../lib/types";

export function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState<JobDetailResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [kitBusy, setKitBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [kit, setKit] = useState<KitResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<JobDetailResponse>(`/api/jobs/${id}`);
      setData(res);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSave() {
    if (!data) return;
    setSaveBusy(true);
    try {
      const res = await apiPost<{ saved: boolean }>(`/api/jobs/${data.job.id}/save`, {});
      setData({ ...data, job: { ...data.job, saved: res.saved } });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaveBusy(false);
    }
  }

  async function prepareKit() {
    if (!data) return;
    setKitBusy(true);
    try {
      const res = await apiPost<KitResult>("/api/applications/kit", { jobId: data.job.id });
      setKit(res);
      setData({
        ...data,
        job: { ...data.job, application: { id: res.application.id, status: res.application.status } },
      });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setKitBusy(false);
    }
  }

  if (loading && !data) return <PageLoader label="Loading role…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Link to="/app/jobs" className="back-link">
          <ArrowLeft size={15} /> Back to job feed
        </Link>
        <div className="alert alert--error">{error || "Job not found"}</div>
      </div>
    );
  }

  const { job, suggestions } = data;
  const match = job.match;
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency);
  const appMeta = job.application ? STATUS_META[job.application.status] : null;
  const isSample = job.source === "sample";

  return (
    <div className="page page--detail">
      <Link to="/app/jobs" className="back-link">
        <ArrowLeft size={15} /> Back to job feed
      </Link>

      <div className="job-detail-grid">
        <div className="job-detail-main">
          <section className="panel job-hero">
            <div className="job-hero__top">
              <CompanyAvatar name={job.company} logo={job.companyLogo} size={62} />
              <div className="job-hero__title-wrap">
                <h1 className="job-hero__title">{job.title}</h1>
                <p className="job-hero__company">
                  {job.company} <span className="dot-sep">·</span>{" "}
                  <span className={cx("source-chip", isSample && "source-chip--sample")}>{isSample ? "Sample listing" : job.sourceLabel}</span>
                </p>
              </div>
            </div>

            <div className="job-hero__meta">
              {job.location && (
                <span>
                  <MapPin size={15} /> {job.location}
                </span>
              )}
              {job.remote && (
                <span className="meta-ok">
                  <Wifi size={15} /> Remote
                </span>
              )}
              {job.employmentType && (
                <span>
                  <Briefcase size={15} /> {job.employmentType.replace(/\b\w/g, (c) => c.toUpperCase())}
                </span>
              )}
              {salary && (
                <span className="meta-salary">
                  <Wallet size={15} /> {salary}
                </span>
              )}
              {job.postedAt && (
                <span>
                  <Clock size={15} /> Posted {timeAgo(job.postedAt)}
                </span>
              )}
            </div>

            {job.tags.length > 0 && (
              <div className="job-hero__tags">
                {job.tags.map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
            )}

            {appMeta && job.application && (
              <div className="job-hero__applied">
                <CheckCircle2 size={17} />
                <span>
                  You already prepared an application kit for this role —{" "}
                  <strong className={`tone-text-${appMeta.tone}`}>{appMeta.label}</strong>.
                </span>
              </div>
            )}

            <div className="job-hero__actions">
              <button type="button" className="btn btn--primary btn--lg" onClick={() => void prepareKit()} disabled={kitBusy}>
                {kitBusy ? <Spinner size={18} /> : <Wand2 size={18} />}
                {kitBusy ? "Tailoring your resume and letter…" : job.application ? "Open a fresh kit" : "Prepare application kit"}
              </button>
              {job.application && (
                <button
                  type="button"
                  className="btn btn--outline btn--lg"
                  onClick={() => navigate("/app/applications", { state: { openId: job.application!.id } })}
                >
                  Open my application
                </button>
              )}
              <button type="button" className={cx("btn btn--outline btn--lg", job.saved && "is-saved")} onClick={() => void toggleSave()} disabled={saveBusy}>
                {job.saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
                {job.saved ? "Saved" : "Save role"}
              </button>
              {job.applyUrl && !isSample && (
                <a className="btn btn--ghost btn--lg" href={job.applyUrl} target="_blank" rel="noopener noreferrer">
                  Original posting <ExternalLink size={16} />
                </a>
              )}
            </div>
            <p className="job-hero__hint">
              A kit includes a tailored copy of your default resume, a matching cover letter and a tracked application. Nothing is submitted
              for you — you review everything and apply on the original posting.
            </p>
          </section>

          <section className="panel">
            <h2 className="panel__title">Role description</h2>
            {isSample && (
              <Alert tone="info">
                This is a sample listing bundled with OpenApply so every feature works offline. There is no external posting — use it to try
                the tailoring and application-kit workflow.
              </Alert>
            )}
            <div className="job-desc">{job.description || "No description provided by the source."}</div>
            {job.applyUrl && !isSample && (
              <div className="job-desc__foot">
                <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn btn--outline">
                  Read on {job.sourceLabel} & apply <ExternalLink size={15} />
                </a>
              </div>
            )}
          </section>
        </div>

        <aside className="job-detail-side">
          {match && (
            <section className="panel match-card">
              <h2 className="panel__title">Your match</h2>
              <div className="match-card__top">
                <ScoreRing score={match.score} size={108} stroke={10} label="match" />
                <div>
                  <strong className="match-card__label">{match.label}</strong>
                  <span>Scored against your target roles, skills, location, salary floor and posting freshness.</span>
                </div>
              </div>
              <div className="match-breakdown">
                {match.breakdown.map((b) => (
                  <div className="mb-row" key={b.key}>
                    <div className="mb-row__head">
                      <span>{b.label}</span>
                      <strong>
                        {b.score}/{b.max}
                      </strong>
                    </div>
                    <div className="progress progress--sm">
                      <span style={{ width: `${Math.round((b.score / b.max) * 100)}%` }} />
                    </div>
                    <p className="mb-row__note">{b.note}</p>
                  </div>
                ))}
              </div>

              {match.matchedSkills.length > 0 && (
                <div className="match-skills">
                  <h3>Skills you have that this role wants</h3>
                  <div className="chips">
                    {match.matchedSkills.slice(0, 12).map((s) => (
                      <span className="chip chip--green" key={s}>
                        <CheckCircle2 size={12} /> {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {match.missingSkills.length > 0 && (
                <div className="match-skills">
                  <h3>Skills from the posting you haven’t listed</h3>
                  <div className="chips">
                    {match.missingSkills.map((s) => (
                      <span className="chip chip--warn" key={s}>
                        {s}
                      </span>
                    ))}
                  </div>
                  <p className="muted-small">Only add these if you genuinely have them — update your resume and profile in Settings.</p>
                </div>
              )}
              <Link to="/app/settings" className="btn btn--outline btn--sm btn--block">
                Adjust matching preferences
              </Link>
            </section>
          )}

          {suggestions.length > 0 && (
            <section className="panel">
              <h2 className="panel__title">Keywords to echo</h2>
              <p className="panel__sub">These show up often in the posting. Use the ones that truthfully describe your experience.</p>
              <div className="chips chips--top">
                {suggestions.map((s) => (
                  <span className="chip chip--indigo" key={s}>
                    {s}
                  </span>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {kit && (
        <Modal
          title={
            <span className="modal-title-row">
              <Sparkles size={19} /> {kit.existing ? "Your application kit is ready" : "Application kit created"}
            </span>
          }
          subtitle={`${kit.application.job?.title} at ${kit.application.job?.company}`}
          onClose={() => setKit(null)}
          size="lg"
          footer={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setKit(null)}>
                Keep browsing
              </button>
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => navigate(`/app/resumes/${kit.application.resumeId}`)}
              >
                <FileText size={16} /> Review tailored resume
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => navigate("/app/applications", { state: { openId: kit.application.id } })}
              >
                Open application kit
              </button>
            </>
          }
        >
          <div className="kit-result">
            {kit.existing ? (
              <Alert tone="info">You had already prepared a kit for this role, so here is the existing one — nothing was duplicated.</Alert>
            ) : (
              <Alert tone="success">
                <CheckCircle2 size={17} /> A tailored resume and cover letter were created from your real experience — nothing was invented.
              </Alert>
            )}
            <div className="kit-parts">
              <div className="kit-part">
                <span className="kit-part__icon tint-indigo"><FileText size={19} /></span>
                <div>
                  <strong>Tailored resume</strong>
                  <p>{kit.application.resume?.title || "Tailored copy"}</p>
                  {kit.application.resume && (
                    <button type="button" className="text-link" onClick={() => navigate(`/app/resumes/${kit.application.resumeId}`)}>
                      Open resume
                    </button>
                  )}
                </div>
              </div>
              <div className="kit-part">
                <span className="kit-part__icon tint-pink"><Mail size={19} /></span>
                <div>
                  <strong>Cover letter</strong>
                  <p>{kit.application.coverLetter?.title || "Cover letter"}</p>
                  <button type="button" className="text-link" onClick={() => navigate(`/app/cover-letters?letter=${kit.application.coverLetterId}`)}>
                    Open & edit
                  </button>
                </div>
              </div>
            </div>

            {kit.changes && kit.changes.length > 0 && (
              <div className="kit-changes">
                <h3>What changed in your resume</h3>
                <ul>
                  {kit.changes.map((c, i) => (
                    <li key={i}>
                      <CheckCircle2 size={15} /> {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {kit.matchedKeywords && kit.matchedKeywords.length > 0 && (
              <div className="kit-keywords">
                <h3>Keywords your resume already covers</h3>
                <div className="chips">
                  {kit.matchedKeywords.slice(0, 10).map((k) => (
                    <span className="chip chip--green" key={k}>
                      {k}
                    </span>
                  ))}
                </div>
                {kit.missingKeywords && kit.missingKeywords.length > 0 && (
                  <>
                    <h3>Worth adding only if true</h3>
                    <div className="chips">
                      {kit.missingKeywords.slice(0, 10).map((k) => (
                        <span className="chip chip--warn" key={k}>
                          {k}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {kit.application.job?.applyUrl && !isSample && (
              <a className="btn btn--primary btn--block" href={kit.application.job.applyUrl} target="_blank" rel="noopener noreferrer">
                Open the original posting to apply <ExternalLink size={16} />
              </a>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
