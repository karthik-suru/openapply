import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, Briefcase, Clock, MapPin, Wallet, Wifi } from "lucide-react";
import type { Job } from "../lib/types";
import { cx, formatSalary, STATUS_META, timeAgo } from "../lib/format";
import { MiniScore } from "./ScoreRing";
import { CompanyAvatar } from "./CompanyAvatar";

interface JobCardProps {
  job: Job;
  onToggleSave?: (job: Job) => void;
  saving?: boolean;
  compact?: boolean;
}

export function JobCard({ job, onToggleSave, saving, compact }: JobCardProps) {
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency);
  const appStatus = job.application?.status ? STATUS_META[job.application.status] : null;
  return (
    <article className={cx("job-card", compact && "job-card--compact")}>
      <Link to={`/app/jobs/${job.id}`} className="job-card__body">
        <div className="job-card__top">
          <CompanyAvatar name={job.company} logo={job.companyLogo} size={46} />
          <div className="job-card__heading">
            <h3 className="job-card__title">{job.title}</h3>
            <p className="job-card__company">
              {job.company}
              {job.remote && <span className="remote-dot" title="Remote">Remote</span>}
            </p>
          </div>
          {job.match && <MiniScore score={job.match.score} />}
        </div>

        <div className="job-card__meta">
          {job.location && (
            <span>
              <MapPin size={14} /> {job.location}
            </span>
          )}
          {job.employmentType && (
            <span>
              <Briefcase size={14} /> {job.employmentType.replace(/\b\w/g, (c) => c.toUpperCase())}
            </span>
          )}
          {salary && (
            <span className="job-card__salary">
              <Wallet size={14} /> {salary}
            </span>
          )}
          {job.postedAt && (
            <span>
              <Clock size={14} /> {timeAgo(job.postedAt)}
            </span>
          )}
        </div>

        {!compact && job.description && <p className="job-card__snippet">{job.description.slice(0, 210).replace(/\s+\S*$/, "")}…</p>}

        <div className="job-card__tags">
          {job.tags.slice(0, compact ? 3 : 5).map((t) => (
            <span className="tag" key={t}>
              {t}
            </span>
          ))}
          {job.tags.length > (compact ? 3 : 5) && <span className="tag tag--more">+{job.tags.length - (compact ? 3 : 5)}</span>}
        </div>
      </Link>

      <div className="job-card__foot">
        <span className={cx("source-chip", job.source === "sample" && "source-chip--sample")}>
          {job.source === "sample" ? "Sample listing" : job.sourceLabel}
        </span>
        <div className="job-card__foot-right">
          {appStatus && (
            <span className={cx("status-pill", `tone-${appStatus.tone}`)}>
              <i style={{ background: appStatus.dot }} /> {appStatus.label}
            </span>
          )}
          {onToggleSave && (
            <button
              type="button"
              className={cx("icon-btn icon-btn--save", job.saved && "is-saved")}
              onClick={() => onToggleSave(job)}
              disabled={saving}
              aria-label={job.saved ? "Remove from saved" : "Save job"}
              title={job.saved ? "Saved" : "Save job"}
            >
              {job.saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
            </button>
          )}
          <Link to={`/app/jobs/${job.id}`} className="job-card__link">
            View role →
          </Link>
        </div>
      </div>
    </article>
  );
}

export function RemoteBadge({ remote }: { remote: boolean }) {
  return remote ? (
    <span className="chip chip--green">
      <Wifi size={13} /> Remote
    </span>
  ) : (
    <span className="chip">On-site / hybrid</span>
  );
}
