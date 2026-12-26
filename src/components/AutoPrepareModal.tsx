import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Sparkles, Wand2 } from "lucide-react";
import { Modal } from "./Modal";
import { Spinner } from "./Bits";
import { apiPost, errorMessage } from "../lib/api";
import type { AutoPrepareResult } from "../lib/types";

interface Props {
  onClose: () => void;
  onDone: () => void;
  initialLimit?: number;
  initialMinScore?: number;
}

export function AutoPrepareModal({ onClose, onDone, initialLimit = 5, initialMinScore = 60 }: Props) {
  const navigate = useNavigate();
  const [limit, setLimit] = useState(initialLimit);
  const [minScore, setMinScore] = useState(initialMinScore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AutoPrepareResult | null>(null);

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<AutoPrepareResult>("/api/applications/auto-prepare", { limit, minScore });
      setResult(res);
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={
        <span className="modal-title-row">
          <Wand2 size={19} /> Auto-prepare top matches
        </span>
      }
      subtitle="Creates a tailored resume, a matching cover letter and a tracked application for each role — you review and submit."
      onClose={onClose}
      size="md"
      footer={
        result ? (
          <>
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                onClose();
                navigate("/app/applications");
              }}
            >
              View applications
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={run} disabled={busy}>
              {busy ? <Spinner size={17} /> : <Sparkles size={17} />}
              {busy ? "Preparing kits…" : `Prepare ${limit} application${limit === 1 ? "" : "s"}`}
            </button>
          </>
        )
      }
    >
      {!result ? (
        <div className="autoprep">
          <div className="autoprep__row">
            <label className="field">
              <span className="field__label">
                Number of applications to prepare: <strong>{limit}</strong>
              </span>
              <input
                type="range"
                min={1}
                max={10}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="range"
              />
            </label>
            <label className="field">
              <span className="field__label">
                Minimum match score: <strong>{minScore}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="range"
              />
            </label>
          </div>
          <div className="autoprep__note">
            <CheckCircle2 size={16} />
            <p>
              <strong>What happens:</strong> we rank open roles by your match score, skip anything you already track, then tailor your
              default resume and write a cover letter for the top {limit} scoring at least {minScore}%. Nothing is sent to employers.
            </p>
          </div>
          {error && <div className="alert alert--error" role="alert">{error}</div>}
        </div>
      ) : (
        <div className="autoprep">
          {result.created.length > 0 ? (
            <>
              <div className="alert alert--success">
                <CheckCircle2 size={17} /> Prepared {result.created.length} application kit{result.created.length === 1 ? "" : "s"}.
                They are waiting for your review in Applications.
              </div>
              <ul className="autoprep__list">
                {result.created.map((c) => (
                  <li key={c.applicationId}>
                    <div>
                      <strong>{c.title}</strong>
                      <span>{c.company}</span>
                    </div>
                    <span className="score-badge">{c.matchScore}% match</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="empty empty--inline">
              <div className="empty__icon">
                <Sparkles size={22} />
              </div>
              <h3 className="empty__title">No new matches to prepare</h3>
              <div className="empty__text">
                {result.matchedCount === 0
                  ? `No open roles score at least ${result.minScore}% right now. Try lowering the minimum score, adding more skills and target roles in Settings, or refreshing the job feed.`
                  : `You already track all ${result.matchedCount} roles scoring ${result.minScore}% or higher. New roles arrive as the feed refreshes.`}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
