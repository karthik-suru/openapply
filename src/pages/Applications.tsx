import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  FileText,
  Mail,
  MapPin,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { CompanyAvatar } from "../components/CompanyAvatar";
import { ResumePreview } from "../components/ResumePreview";
import { EmptyState, PageLoader, Spinner } from "../components/Bits";
import { ConfirmDialog, Modal } from "../components/Modal";
import { AutoPrepareModal } from "../components/AutoPrepareModal";
import { useToast } from "../context/ToastContext";
import { apiDelete, apiGet, apiPatch, errorMessage } from "../lib/api";
import { cx, formatDate, formatDateTime, formatSalary, STATUS_META, STATUS_ORDER, timeAgo } from "../lib/format";
import type { ApplicationDetail, ApplicationListItem, ApplicationStatus } from "../lib/types";

interface ListResponse {
  applications: ApplicationListItem[];
  counts: Record<string, number>;
  statuses: ApplicationStatus[];
}

export function Applications() {
  const toast = useToast();
  const location = useLocation();
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | ApplicationStatus>("all");
  const [openId, setOpenId] = useState<number | null>((location.state as { openId?: number } | null)?.openId ?? null);
  const [autoOpen, setAutoOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ApplicationListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<ListResponse>("/api/applications");
      setData(res);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const apps = useMemo(() => {
    const list = data?.applications || [];
    return filter === "all" ? list : list.filter((a) => a.status === filter);
  }, [data, filter]);

  async function changeStatus(app: ApplicationListItem, status: ApplicationStatus) {
    if (status === app.status) return;
    setBusyId(app.id);
    try {
      await apiPatch(`/api/applications/${app.id}`, { status });
      toast.success(status === "submitted" ? "Marked as submitted. Good luck!" : `Status updated to “${STATUS_META[status].label}”.`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function doDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/applications/${confirmDelete.id}`);
      toast.success("Application removed from your tracker.");
      setConfirmDelete(null);
      if (openId === confirmDelete.id) setOpenId(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  const total = data?.applications.length || 0;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Applications</p>
          <h1 className="page-title">Your application tracker</h1>
          <p className="page-sub">Every kit you’ve prepared and every role you’ve applied to, in one pipeline — from ready-to-send to offer. You stay in control of every submission.</p>
        </div>
        <div className="page-head__actions">
          <Link to="/app/jobs" className="btn btn--outline">
            <Briefcase size={16} /> Find roles
          </Link>
          <button type="button" className="btn btn--primary" onClick={() => setAutoOpen(true)}>
            <Wand2 size={17} /> Auto-prepare top matches
          </button>
        </div>
      </header>

      {error && <div className="alert alert--error">{error}</div>}

      {!data ? (
        <PageLoader label="Loading applications…" />
      ) : total === 0 ? (
        <EmptyState
          icon={<ClipboardList size={24} />}
          title="No application kits yet"
          action={
            <div className="empty__actions">
              <button type="button" className="btn btn--primary" onClick={() => setAutoOpen(true)}>
                <Wand2 size={16} /> Auto-prepare top matches
              </button>
              <Link to="/app/jobs" className="btn btn--outline">
                Browse the job feed
              </Link>
            </div>
          }
        >
          When you find a role worth pursuing, click “Prepare application kit” and OpenApply creates a tailored resume, a matching cover
          letter and a tracker entry — or let auto-prepare build kits for your best matches right now.
        </EmptyState>
      ) : (
        <>
          <div className="pipeline-tabs" role="tablist" aria-label="Filter by status">
            <button type="button" role="tab" aria-selected={filter === "all"} className={cx("ptab", filter === "all" && "is-active")} onClick={() => setFilter("all")}>
              All <em>{total}</em>
            </button>
            {STATUS_ORDER.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={filter === s}
                className={cx("ptab", filter === s && "is-active")}
                onClick={() => setFilter(s)}
              >
                <i style={{ background: STATUS_META[s].dot }} /> {STATUS_META[s].label} <em>{data.counts[s] || 0}</em>
              </button>
            ))}
          </div>

          {apps.length === 0 ? (
            <div className="panel">
              <EmptyState
                icon={<ClipboardList size={22} />}
                title={`Nothing in “${filter === "all" ? "All" : STATUS_META[filter].label}” yet`}
                action={
                  <button type="button" className="btn btn--outline btn--sm" onClick={() => setFilter("all")}>
                    Show all applications
                  </button>
                }
              >
                Applications move between stages as you update their status.
              </EmptyState>
            </div>
          ) : (
            <div className="app-cards">
              {apps.map((a) => {
                const meta = STATUS_META[a.status];
                const salary = formatSalary(a.job.salaryMin, a.job.salaryMax, a.job.currency);
                const canOpen = Boolean(a.job.applyUrl) && a.job.source !== "sample";
                return (
                  <article className="panel app-card" key={a.id}>
                    <div className="app-card__main">
                      <CompanyAvatar name={a.job.company} logo={a.job.companyLogo} size={48} />
                      <div className="app-card__info">
                        <Link to={`/app/jobs/${a.job.id}`} className="app-card__title">
                          {a.job.title}
                        </Link>
                        <p className="app-card__sub">
                          {a.job.company}
                          {a.job.location ? (
                            <>
                              {" · "}
                              <MapPin size={13} /> {a.job.location}
                            </>
                          ) : null}
                          {a.job.remote ? " · Remote" : ""}
                          {salary ? ` · ${salary}` : ""}
                        </p>
                        <div className="app-card__assets">
                          {a.resume ? (
                            <span className="asset-chip">
                              <FileText size={13} /> {a.resume.title}
                            </span>
                          ) : (
                            <span className="asset-chip asset-chip--missing">No resume attached</span>
                          )}
                          {a.coverLetter ? (
                            <span className="asset-chip">
                              <Mail size={13} /> {a.coverLetter.title}
                            </span>
                          ) : (
                            <span className="asset-chip asset-chip--missing">No cover letter</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="app-card__side">
                      <label className="status-select-wrap">
                        <span className={cx("status-dot")} style={{ background: meta.dot }} />
                        <select
                          className="select select--status"
                          value={a.status}
                          disabled={busyId === a.id}
                          onChange={(e) => void changeStatus(a, e.target.value as ApplicationStatus)}
                          aria-label={`Status for ${a.job.title}`}
                        >
                          {STATUS_ORDER.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_META[s].label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="app-card__dates">
                        {a.submittedAt ? `Submitted ${formatDate(a.submittedAt)}` : `Prepared ${formatDate(a.createdAt)}`} · updated {timeAgo(a.updatedAt)}
                      </div>
                      <div className="app-card__actions">
                        <button type="button" className="btn btn--primary btn--sm" onClick={() => setOpenId(a.id)}>
                          Open kit
                        </button>
                        {canOpen ? (
                          <a href={a.job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn btn--outline btn--sm">
                            Original posting <ExternalLink size={13} />
                          </a>
                        ) : (
                          <span className="sample-note">Sample listing</span>
                        )}
                        <button type="button" className="icon-btn icon-btn--danger" onClick={() => setConfirmDelete(a)} aria-label={`Delete application for ${a.job.title}`} title="Remove from tracker">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {autoOpen && (
        <AutoPrepareModal
          onClose={() => setAutoOpen(false)}
          onDone={() => {
            void load();
          }}
        />
      )}

      {openId !== null && (
        <ApplicationKitModal
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={() => {
            void load();
          }}
          onDeleted={async (id) => {
            setOpenId(null);
            await load();
            toast.success("Application removed from your tracker.");
            return id;
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Remove this application?"
          message={
            <>
              The tracker entry for <strong>{confirmDelete.job.title}</strong> at {confirmDelete.job.company} will be deleted. The tailored resume
              and cover letter stay in your library.
            </>
          }
          confirmLabel="Remove application"
          busy={deleting}
          onConfirm={() => void doDelete()}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}

function ApplicationKitModal({
  id,
  onClose,
  onChanged,
  onDeleted,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (id: number) => Promise<unknown>;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ application: ApplicationDetail }>(`/api/applications/${id}`);
      setDetail(res.application);
      setNote(res.application.note || "");
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(body: Record<string, unknown>) {
    const res = await apiPatch<{ application: ApplicationDetail }>(`/api/applications/${id}`, body);
    setDetail(res.application);
    setNote(res.application.note || "");
    onChanged();
    return res.application;
  }

  async function saveNote() {
    setSavingNote(true);
    try {
      await patch({ note });
      toast.success("Note saved.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingNote(false);
    }
  }

  async function setStatus(status: ApplicationStatus, message?: string) {
    setStatusBusy(true);
    try {
      await patch({ status, ...(note !== (detail?.note || "") ? { note } : {}) });
      toast.success(message || (status === "submitted" ? "Marked as submitted. Good luck!" : `Status updated to “${STATUS_META[status].label}”.`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setStatusBusy(false);
    }
  }

  async function copyLetter() {
    if (!detail?.coverLetter) return;
    try {
      await navigator.clipboard.writeText(detail.coverLetter.body);
      toast.success("Cover letter copied.");
    } catch {
      toast.error("Couldn’t access the clipboard.");
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await apiDelete(`/api/applications/${id}`);
      await onDeleted(id);
    } catch (e) {
      toast.error(errorMessage(e));
      setDeleting(false);
    }
  }

  const job = detail?.job;
  const canOpen = Boolean(job?.applyUrl) && job?.source !== "sample";
  const meta = detail ? STATUS_META[detail.status] : null;

  return (
    <>
      <Modal
        title={job ? `${job.title} · ${job.company}` : "Application kit"}
        subtitle="Review your tailored resume and cover letter, then submit on the original posting and update the status here."
        onClose={onClose}
        size="xl"
        footer={
          <>
            <button type="button" className="btn btn--danger-ghost" onClick={() => setConfirmDelete(true)} disabled={!detail}>
              <Trash2 size={15} /> Remove
            </button>
            <span className="modal-foot-spacer" />
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Close
            </button>
            {detail && detail.status === "ready" && (
              <button type="button" className="btn btn--primary" onClick={() => void setStatus("submitted", "Marked as submitted. Good luck!")} disabled={statusBusy}>
                {statusBusy ? <Spinner size={15} /> : <CheckCircle2 size={16} />} Mark as submitted
              </button>
            )}
          </>
        }
      >
        {error && <div className="alert alert--error">{error}</div>}
        {!detail && !error ? (
          <PageLoader label="Opening your kit…" />
        ) : detail ? (
          <div className="kit-layout">
            <div className="kit-col">
              <div className="kit-col__head">
                <h3>
                  <FileText size={16} /> Tailored resume
                </h3>
                {detail.resume && (
                  <button type="button" className="text-link" onClick={() => navigate(`/app/resumes/${detail.resume!.id}`)}>
                    Open in editor <ArrowRight size={13} />
                  </button>
                )}
              </div>
              {detail.resume ? (
                <>
                  <p className="kit-col__sub">{detail.resume.title}</p>
                  <div className="kit-preview">
                    <ResumePreview data={detail.resume.data} />
                  </div>
                </>
              ) : (
                <div className="kit-missing">
                  <p>The tailored resume for this kit was deleted or never attached.</p>
                  <Link to="/app/resumes" className="btn btn--outline btn--sm">
                    Open my resumes
                  </Link>
                </div>
              )}
            </div>

            <div className="kit-col">
              <div className="kit-col__head">
                <h3>
                  <Mail size={16} /> Cover letter
                </h3>
                {detail.coverLetter && (
                  <div className="kit-col__head-actions">
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => void copyLetter()}>
                      <Copy size={13} /> Copy
                    </button>
                    <Link to={`/app/cover-letters?letter=${detail.coverLetter.id}`} className="btn btn--ghost btn--sm">
                      Edit
                    </Link>
                  </div>
                )}
              </div>
              {detail.coverLetter ? (
                <>
                  <p className="kit-col__sub">
                    {detail.coverLetter.title} · {detail.coverLetter.method === "ai" ? "AI-written" : "Built-in writer"}
                  </p>
                  <div className="kit-letter">{detail.coverLetter.body}</div>
                </>
              ) : (
                <div className="kit-missing">
                  <p>No cover letter is attached to this application.</p>
                  <Link to="/app/cover-letters" className="btn btn--outline btn--sm">
                    Write one
                  </Link>
                </div>
              )}

              <div className="kit-track">
                <h3>
                  <ClipboardList size={16} /> Track this application
                </h3>
                <div className="grid-2">
                  <label className="field">
                    <span className="field__label">Status</span>
                    <select
                      className="select"
                      value={detail.status}
                      disabled={statusBusy}
                      onChange={(e) => void setStatus(e.target.value as ApplicationStatus)}
                    >
                      {STATUS_ORDER.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="field">
                    <span className="field__label">Timeline</span>
                    <div className="kit-timeline">
                      <span>Prepared {formatDate(detail.createdAt)}</span>
                      {detail.submittedAt && <span>Submitted {formatDateTime(detail.submittedAt)}</span>}
                      {meta && (
                        <span className="status-inline">
                          <i style={{ background: meta.dot }} /> {meta.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <label className="field">
                  <span className="field__label">Private notes</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Recruiter name, referral, follow-up date, interview notes…"
                    maxLength={2000}
                  />
                </label>
                <div className="kit-track__actions">
                  <button type="button" className="btn btn--outline btn--sm" onClick={() => void saveNote()} disabled={savingNote || note === (detail.note || "")}>
                    {savingNote ? <Spinner size={14} /> : <Save size={14} />} Save note
                  </button>
                  {canOpen && job && (
                    <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn btn--primary btn--sm">
                      <ExternalLink size={14} /> Open original posting
                    </a>
                  )}
                </div>
                {!canOpen && <p className="field__hint">This is a sample listing or has no external URL, so there is no posting to open — the kit workflow works the same.</p>}
                {canOpen && detail.status === "ready" && (
                  <p className="field__hint field__hint--tip">
                    <Sparkles size={13} /> Apply on the original posting in the new tab, then come back and mark this application as submitted.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {confirmDelete && (
        <ConfirmDialog
          title="Remove this application?"
          message="The tracker entry will be deleted. The tailored resume and cover letter stay in your library."
          confirmLabel="Remove application"
          busy={deleting}
          onConfirm={() => void remove()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
