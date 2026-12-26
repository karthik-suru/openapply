import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, FilePlus2, FileText, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { EmptyState, PageLoader, Spinner } from "../components/Bits";
import { ConfirmDialog } from "../components/Modal";
import { useToast } from "../context/ToastContext";
import { apiDelete, apiGet, apiPost, errorMessage } from "../lib/api";
import { cx, formatDate } from "../lib/format";
import type { ResumeMeta } from "../lib/types";

export function Resumes() {
  const navigate = useNavigate();
  const toast = useToast();
  const [resumes, setResumes] = useState<ResumeMeta[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ResumeMeta | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ resumes: ResumeMeta[] }>("/api/resumes");
      setResumes(res.resumes);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createBlank() {
    setCreating(true);
    try {
      const res = await apiPost<{ resume: { id: number } }>("/api/resumes", { title: "New Resume" });
      navigate(`/app/resumes/${res.resume.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setCreating(false);
    }
  }

  async function duplicate(r: ResumeMeta) {
    setBusyId(r.id);
    try {
      const res = await apiPost<{ resume: { id: number; title: string } }>(`/api/resumes/${r.id}/duplicate`, {});
      toast.success(`Created “${res.resume.title}”.`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function makeDefault(r: ResumeMeta) {
    setBusyId(r.id);
    try {
      await apiPost(`/api/resumes/${r.id}/default`, {});
      toast.success(`“${r.title}” is now your default resume.`);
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
      await apiDelete(`/api/resumes/${confirmDelete.id}`);
      toast.success("Resume deleted.");
      setConfirmDelete(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  if (!resumes && !error) return <PageLoader label="Loading resumes…" />;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Resumes</p>
          <h1 className="page-title">Your resume workshop</h1>
          <p className="page-sub">Keep one strong master resume, then create tailored copies for specific roles. Everything is editable, ATS-friendly and exportable to PDF.</p>
        </div>
        <div className="page-head__actions">
          <button type="button" className="btn btn--primary" onClick={() => void createBlank()} disabled={creating}>
            {creating ? <Spinner size={17} /> : <Plus size={17} />}
            {creating ? "Creating…" : "New resume"}
          </button>
        </div>
      </header>

      {error && <div className="alert alert--error">{error}</div>}

      {resumes && resumes.length === 0 ? (
        <EmptyState
          icon={<FileText size={24} />}
          title="No resumes yet"
          action={
            <button type="button" className="btn btn--primary" onClick={() => void createBlank()} disabled={creating}>
              <FilePlus2 size={16} /> Create your first resume
            </button>
          }
        >
          Start with a blank resume — we’ll pre-fill your name and contact details from your profile.
        </EmptyState>
      ) : (
        <div className="resume-grid">
          {(resumes || []).map((r) => (
            <article className={cx("resume-card", r.is_default && "is-default")} key={r.id}>
              <Link to={`/app/resumes/${r.id}`} className="resume-card__preview" aria-label={`Edit ${r.title}`}>
                <div className="resume-card__paper">
                  <span className="paper-line paper-line--name" />
                  <span className="paper-line" style={{ width: "42%" }} />
                  <span className="paper-gap" />
                  <span className="paper-line paper-line--head" />
                  <span className="paper-line" style={{ width: "92%" }} />
                  <span className="paper-line" style={{ width: "84%" }} />
                  <span className="paper-gap" />
                  <span className="paper-line paper-line--head" />
                  <span className="paper-line" style={{ width: "88%" }} />
                  <span className="paper-line" style={{ width: "95%" }} />
                  <span className="paper-line" style={{ width: "64%" }} />
                </div>
                {r.is_default && (
                  <span className="resume-card__default">
                    <Star size={12} /> Default
                  </span>
                )}
              </Link>
              <div className="resume-card__body">
                <h3 className="resume-card__title">{r.title}</h3>
                <p className="resume-card__meta">
                  Updated {formatDate(r.updated_at)}
                  {typeof r.usedInApplications === "number" && r.usedInApplications > 0
                    ? ` · used in ${r.usedInApplications} application${r.usedInApplications === 1 ? "" : "s"}`
                    : " · not used in an application yet"}
                </p>
                <div className="resume-card__actions">
                  <Link to={`/app/resumes/${r.id}`} className="btn btn--primary btn--sm">
                    <Pencil size={14} /> Edit
                  </Link>
                  <button type="button" className="icon-btn" title="Duplicate" aria-label={`Duplicate ${r.title}`} onClick={() => void duplicate(r)} disabled={busyId === r.id}>
                    <Copy size={16} />
                  </button>
                  {!r.is_default && (
                    <button type="button" className="icon-btn" title="Make default" aria-label={`Make ${r.title} default`} onClick={() => void makeDefault(r)} disabled={busyId === r.id}>
                      <Star size={16} />
                    </button>
                  )}
                  <button type="button" className="icon-btn icon-btn--danger" title="Delete" aria-label={`Delete ${r.title}`} onClick={() => setConfirmDelete(r)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this resume?"
          message={
            <>
              <strong>{confirmDelete.title}</strong> will be permanently deleted.
              {confirmDelete.is_default ? " Your next most recently updated resume becomes the default." : ""} Applications that used it keep
              their record but lose the attached resume.
            </>
          }
          confirmLabel="Delete resume"
          busy={deleting}
          onConfirm={() => void doDelete()}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
