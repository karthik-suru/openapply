import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Bot,
  Briefcase,
  CheckCircle2,
  Circle,
  ClipboardList,
  FileText,
  Mail,
  MessagesSquare,
  RefreshCw,
  Sparkles,
  Wand2,
} from "lucide-react";
import { JobCard } from "../components/JobCard";
import { CompanyAvatar } from "../components/CompanyAvatar";
import { PageLoader, Spinner } from "../components/Bits";
import { AutoPrepareModal } from "../components/AutoPrepareModal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { apiGet, apiPost, errorMessage } from "../lib/api";
import { cx, firstName, STATUS_META, STATUS_ORDER, timeAgo, todayLong } from "../lib/format";
import type { DashboardData, Job } from "../lib/types";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [autoOpen, setAutoOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<DashboardData>("/api/dashboard");
      setData(res);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSave(job: Job) {
    try {
      const res = await apiPost<{ saved: boolean }>(`/api/jobs/${job.id}/save`, {});
      setData((prev) =>
        prev
          ? {
              ...prev,
              stats: { ...prev.stats, saved: Math.max(0, prev.stats.saved + (res.saved ? 1 : -1)) },
              recommended: prev.recommended.map((j) => (j.id === job.id ? { ...j, saved: res.saved } : j)),
            }
          : prev
      );
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function refreshFeed() {
    setRefreshing(true);
    try {
      await apiPost("/api/jobs/refresh", {});
      await load();
      toast.success("Job feed refreshed.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }

  if (!data && !error) return <PageLoader label="Loading your dashboard…" />;
  if (error && !data) {
    return (
      <div className="page">
        <div className="alert alert--error">{error}</div>
        <button type="button" className="btn btn--primary" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }
  if (!data || !user) return null;

  const { stats, profile, completeness, counts, ai } = data;
  const maxCount = Math.max(1, ...STATUS_ORDER.map((s) => counts[s] || 0));
  const checks = [
    { ok: Boolean(profile.headline), label: "Add a professional headline", to: "/app/settings" },
    { ok: profile.target_roles.length > 0, label: "Choose target roles", to: "/app/settings" },
    { ok: profile.skills.length >= 3, label: "List at least 3 skills", to: "/app/settings" },
    { ok: stats.resumes > 0 && completeness > 30, label: "Build your resume", to: "/app/resumes" },
    { ok: Boolean(profile.summary), label: "Write a short summary", to: "/app/resumes" },
    { ok: Boolean(profile.phone || profile.linkedin), label: "Add contact details", to: "/app/settings" },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">{todayLong()}</p>
          <h1 className="page-title">{greeting()}, {firstName(user.name)}</h1>
          <p className="page-sub">Here’s where your search stands — and the fastest ways to move it forward today.</p>
        </div>
        <div className="page-head__actions">
          <button type="button" className="btn btn--outline" onClick={() => void refreshFeed()} disabled={refreshing}>
            {refreshing ? <Spinner size={16} /> : <RefreshCw size={16} />}
            {refreshing ? "Refreshing…" : "Refresh feed"}
          </button>
          <Link to="/app/jobs" className="btn btn--primary">
            Browse jobs <ArrowRight size={16} />
          </Link>
        </div>
      </header>

      {completeness < 70 && (
        <section className="onboard">
          <div className="onboard__text">
            <span className="onboard__icon"><Sparkles size={19} /></span>
            <div>
              <strong>Finish setting up your profile to sharpen match scores</strong>
              <p>
                You’re {completeness}% of the way there. A complete profile makes the feed rank roles you can actually win.
              </p>
              <div className="progress progress--onboard">
                <span style={{ width: `${completeness}%` }} />
              </div>
            </div>
          </div>
          <div className="onboard__actions">
            <Link to="/app/settings?tab=profile" className="btn btn--primary btn--sm">
              Complete profile
            </Link>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAutoOpen(true)}>
              <Wand2 size={15} /> Auto-prepare anyway
            </button>
          </div>
        </section>
      )}

      <section className="stat-grid" aria-label="Your job search at a glance">
        <article className="stat-card">
          <span className="stat-card__icon tint-indigo"><Sparkles size={19} /></span>
          <div>
            <p className="stat-card__label">Strong matches</p>
            <p className="stat-card__value">{stats.recommended}</p>
            <p className="stat-card__sub">out of {stats.totalJobs} open role{stats.totalJobs === 1 ? "" : "s"} in your feed</p>
          </div>
        </article>
        <article className="stat-card">
          <span className="stat-card__icon tint-lime"><ClipboardList size={19} /></span>
          <div>
            <p className="stat-card__label">Active applications</p>
            <p className="stat-card__value">{stats.activeApplications}</p>
            <p className="stat-card__sub">{counts.ready} ready · {counts.submitted} submitted</p>
          </div>
        </article>
        <article className="stat-card">
          <span className="stat-card__icon tint-blue"><MessagesSquare size={19} /></span>
          <div>
            <p className="stat-card__label">Interviews & offers</p>
            <p className="stat-card__value">{stats.interviews}</p>
            <p className="stat-card__sub">{stats.offers} offer{stats.offers === 1 ? "" : "s"} · {stats.interviewSessions} practice session{stats.interviewSessions === 1 ? "" : "s"}</p>
          </div>
        </article>
        <article className="stat-card">
          <span className="stat-card__icon tint-amber"><Bookmark size={19} /></span>
          <div>
            <p className="stat-card__label">Saved roles</p>
            <p className="stat-card__value">{stats.saved}</p>
            <p className="stat-card__sub">{stats.resumes} resume{stats.resumes === 1 ? "" : "s"} · {stats.coverLetters} cover letter{stats.coverLetters === 1 ? "" : "s"}</p>
          </div>
        </article>
      </section>

      <div className="dash-grid">
        <div className="dash-main">
          <section className="panel">
            <header className="panel__head">
              <div>
                <h2 className="panel__title">Top matches for you</h2>
                <p className="panel__sub">Ranked by role, skills, location, salary and freshness.</p>
              </div>
              <Link to="/app/jobs" className="text-link">
                See all roles <ArrowRight size={14} />
              </Link>
            </header>
            {data.recommended.length === 0 ? (
              <div className="empty empty--inline">
                <div className="empty__icon"><Briefcase size={22} /></div>
                <h3 className="empty__title">Your feed is warming up</h3>
                <div className="empty__text">Roles are being fetched and scored. If this message stays, refresh the feed or widen your target roles.</div>
                <div className="empty__action">
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => void refreshFeed()} disabled={refreshing}>
                    {refreshing ? <Spinner size={15} /> : <RefreshCw size={15} />} Refresh feed
                  </button>
                </div>
              </div>
            ) : (
              <div className="job-list">
                {data.recommended.map((job) => (
                  <JobCard key={job.id} job={job} onToggleSave={toggleSave} />
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <header className="panel__head">
              <div>
                <h2 className="panel__title">Recent applications</h2>
                <p className="panel__sub">Everything you’ve prepared or sent, newest first.</p>
              </div>
              <Link to="/app/applications" className="text-link">
                Open pipeline <ArrowRight size={14} />
              </Link>
            </header>
            {data.recentApplications.length === 0 ? (
              <div className="empty empty--inline">
                <div className="empty__icon"><ClipboardList size={22} /></div>
                <h3 className="empty__title">No applications yet</h3>
                <div className="empty__text">Open a role that fits and create an application kit — or let auto-prepare build your first few.</div>
                <div className="empty__action">
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setAutoOpen(true)}>
                    <Wand2 size={15} /> Auto-prepare top matches
                  </button>
                </div>
              </div>
            ) : (
              <ul className="app-rows">
                {data.recentApplications.map((a) => {
                  const meta = STATUS_META[a.status];
                  return (
                    <li key={a.id} className="app-row">
                      <CompanyAvatar name={a.job.company} logo={a.job.companyLogo} size={40} />
                      <div className="app-row__main">
                        <strong>{a.job.title}</strong>
                        <span>{a.job.company} · Updated {timeAgo(a.updatedAt)}</span>
                      </div>
                      <span className={cx("status-pill", `tone-${meta.tone}`)}>
                        <i style={{ background: meta.dot }} /> {meta.label}
                      </span>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate("/app/applications", { state: { openId: a.id } })}>
                        Open kit
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="dash-side">
          <section className="panel panel--quick">
            <h2 className="panel__title">Quick actions</h2>
            <button type="button" className="quick-action quick-action--primary" onClick={() => setAutoOpen(true)}>
              <span className="quick-action__icon"><Wand2 size={18} /></span>
              <span>
                <strong>Auto-prepare top matches</strong>
                <em>Tailored resume + cover letter + tracker entry for each</em>
              </span>
            </button>
            <Link to="/app/resumes" className="quick-action">
              <span className="quick-action__icon"><FileText size={18} /></span>
              <span>
                <strong>Build or tailor a resume</strong>
                <em>Live preview, ATS score, PDF export</em>
              </span>
            </Link>
            <Link to="/app/cover-letters" className="quick-action">
              <span className="quick-action__icon"><Mail size={18} /></span>
              <span>
                <strong>Write a cover letter</strong>
                <em>Four tones, checked before you send</em>
              </span>
            </Link>
            <Link to="/app/interview" className="quick-action">
              <span className="quick-action__icon"><MessagesSquare size={18} /></span>
              <span>
                <strong>Practice an interview</strong>
                <em>Questions, STAR outlines, scored feedback</em>
              </span>
            </Link>
          </section>

          <section className="panel">
            <h2 className="panel__title">Application pipeline</h2>
            <div className="pipeline">
              {STATUS_ORDER.map((s) => {
                const meta = STATUS_META[s];
                const c = counts[s] || 0;
                return (
                  <div className="pipeline__row" key={s}>
                    <span className="pipeline__label">
                      <i style={{ background: meta.dot }} /> {meta.label}
                    </span>
                    <div className="pipeline__bar">
                      <span style={{ width: `${Math.max(c ? 6 : 0, (c / maxCount) * 100)}%`, background: meta.dot }} />
                    </div>
                    <strong className="pipeline__count">{c}</strong>
                  </div>
                );
              })}
            </div>
            <Link to="/app/applications" className="btn btn--outline btn--sm btn--block panel__cta">
              Open application tracker
            </Link>
          </section>

          <section className="panel">
            <h2 className="panel__title">Profile readiness</h2>
            <div className="readiness">
              <div>
                <strong>{completeness}%</strong>
                <span>complete</span>
              </div>
              <div className="progress">
                <span style={{ width: `${completeness}%` }} />
              </div>
            </div>
            <ul className="checklist">
              {checks.map((c) => (
                <li key={c.label} className={c.ok ? "is-done" : ""}>
                  {c.ok ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                  <Link to={c.to}>{c.label}</Link>
                </li>
              ))}
            </ul>
          </section>

          <section className={cx("panel ai-card", ai.configured ? "ai-card--on" : "")}>
            <span className="ai-card__icon"><Bot size={19} /></span>
            <div>
              <h2 className="panel__title">AI engine</h2>
              <p className="ai-card__name">{ai.configured ? `${ai.label}` : "Built-in templates"}</p>
              <p className="panel__sub">
                {ai.configured
                  ? `Model: ${ai.model || "default"}. Fallback to built-in templates is always on.`
                  : "Every feature works with zero keys. Add a free OpenRouter, Gemini or Groq key for AI-written copy."}
              </p>
              <Link to="/app/settings?tab=ai" className="text-link">
                {ai.configured ? "Change provider" : "Add a free AI key"} <ArrowUpRight size={14} />
              </Link>
            </div>
          </section>
        </aside>
      </div>

      {autoOpen && (
        <AutoPrepareModal
          onClose={() => setAutoOpen(false)}
          onDone={() => {
            void load();
          }}
        />
      )}
    </div>
  );
}
