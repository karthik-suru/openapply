import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Briefcase,
  ClipboardList,
  Database,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageLoader } from "../components/Bits";
import { apiGet, errorMessage } from "../lib/api";
import { cx, formatDate } from "../lib/format";

interface Overview {
  users: number;
  applications: number;
  submitted: number;
  jobs: number;
  applyRuns: number;
  submittedRuns: number;
}

interface AdminUser {
  id: number;
  email: string;
  name: string;
  is_admin: boolean | number;
  created_at: string;
}

interface AdminApplication {
  id: number;
  user_id: number;
  user_email?: string;
  user_name?: string;
  job_id: number;
  title: string;
  company: string;
  source: string;
  apply_url?: string;
  status: string;
  created_at: string;
  submitted_at?: string | null;
}

interface AdminAnswer {
  id: number;
  user_id: number;
  user_email?: string;
  question: string;
  answer: string;
  category: string;
  created_at: string;
}

interface UsageRow {
  user_id: number;
  user_email?: string;
  date: string;
  runs: number;
  submitted: number;
}

type Tab = "overview" | "applications" | "users" | "answers" | "usage";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <Activity size={16} /> },
  { id: "applications", label: "Applications", icon: <ClipboardList size={16} /> },
  { id: "users", label: "Users", icon: <Users size={16} /> },
  { id: "answers", label: "Answer bank", icon: <MessageSquareText size={16} /> },
  { id: "usage", label: "Usage", icon: <Database size={16} /> },
];

export function AdminDashboard() {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [applications, setApplications] = useState<AdminApplication[]>([]);
  const [totalApps, setTotalApps] = useState(0);
  const [answers, setAnswers] = useState<AdminAnswer[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [period, setPeriod] = useState<"day" | "week">("day");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [o, u, a, b, g] = await Promise.all([
        apiGet<Overview>("/api/admin/overview"),
        apiGet<{ users: AdminUser[] }>("/api/admin/users?limit=200"),
        apiGet<{ applications: AdminApplication[]; total: number }>("/api/admin/applications?limit=200"),
        apiGet<{ answers: AdminAnswer[] }>("/api/admin/answers?limit=200"),
        apiGet<{ dailyUsage: UsageRow[] }>(`/api/admin/usage?period=${period}`),
      ]);
      setOverview(o);
      setUsers(u.users || []);
      setApplications(a.applications || []);
      setTotalApps(a.total || 0);
      setAnswers(b.answers || []);
      setUsage(g.dailyUsage || []);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="page-title">Admin console</h1>
          <p className="page-sub">
            Instance-wide view of users, applications, answer bank entries and apply activity. Only administrators can see this page.
          </p>
        </div>
        <div className="page-head__actions">
          <button type="button" className="btn btn--outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
      </header>

      {error && <div className="alert alert--error">{error}</div>}

      <div className="pipeline-tabs" role="tablist" aria-label="Admin sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={cx("ptab", tab === t.id && "is-active")}
            onClick={() => setTab(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {loading && !overview ? (
        <PageLoader label="Loading admin data…" />
      ) : (
        <>
          {tab === "overview" && overview && (
            <>
              <section className="stat-grid" aria-label="Instance overview">
                <article className="stat-card">
                  <span className="stat-card__icon tint-indigo"><Users size={19} /></span>
                  <div>
                    <p className="stat-card__label">Users</p>
                    <p className="stat-card__value">{overview.users}</p>
                    <p className="stat-card__sub">registered accounts</p>
                  </div>
                </article>
                <article className="stat-card">
                  <span className="stat-card__icon tint-green"><ClipboardList size={19} /></span>
                  <div>
                    <p className="stat-card__label">Applications</p>
                    <p className="stat-card__value">{overview.applications}</p>
                    <p className="stat-card__sub">{overview.submitted} marked submitted</p>
                  </div>
                </article>
                <article className="stat-card">
                  <span className="stat-card__icon tint-amber"><Briefcase size={19} /></span>
                  <div>
                    <p className="stat-card__label">Live jobs</p>
                    <p className="stat-card__value">{overview.jobs}</p>
                    <p className="stat-card__sub">stored in the job feed</p>
                  </div>
                </article>
                <article className="stat-card">
                  <span className="stat-card__icon tint-indigo"><ShieldCheck size={19} /></span>
                  <div>
                    <p className="stat-card__label">Apply runs</p>
                    <p className="stat-card__value">{overview.applyRuns}</p>
                    <p className="stat-card__sub">{overview.submittedRuns} confirmed submissions</p>
                  </div>
                </article>
              </section>
              <div className="alert alert--info">
                OpenApply never stores card details or LinkedIn/Indeed credentials. Answer bank entries are only visible to their owner and instance administrators.
              </div>
            </>
          )}

          {tab === "applications" && (
            <section className="panel">
              <div className="panel__head">
                <div>
                  <h2 className="panel__title"><ClipboardList size={18} /> Applications</h2>
                  <p className="panel__sub">Showing {applications.length} of {totalApps}</p>
                </div>
              </div>
              {applications.length === 0 ? (
                <p className="panel__sub">No applications have been prepared yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Role</th>
                        <th>Company</th>
                        <th>User</th>
                        <th>Source</th>
                        <th>Status</th>
                        <th>Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.map((a) => (
                        <tr key={a.id}>
                          <td><strong>{a.title}</strong></td>
                          <td>{a.company}</td>
                          <td>{a.user_email || a.user_name || `#${a.user_id}`}</td>
                          <td>{a.source}</td>
                          <td><span className="badge badge--ghost">{a.status}</span></td>
                          <td>{formatDate(a.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === "users" && (
            <section className="panel">
              <div className="panel__head">
                <div>
                  <h2 className="panel__title"><Users size={18} /> Users</h2>
                  <p className="panel__sub">{users.length} account{users.length === 1 ? "" : "s"} (newest first)</p>
                </div>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Joined</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td><strong>{u.name}</strong></td>
                        <td>{u.email}</td>
                        <td>{u.is_admin ? <span className="badge badge--indigo">admin</span> : <span className="badge badge--ghost">member</span>}</td>
                        <td>{formatDate(u.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === "answers" && (
            <section className="panel">
              <div className="panel__head">
                <div>
                  <h2 className="panel__title"><MessageSquareText size={18} /> Answer bank</h2>
                  <p className="panel__sub">{answers.length} saved answer{answers.length === 1 ? "" : "s"} across all users</p>
                </div>
              </div>
              {answers.length === 0 ? (
                <p className="panel__sub">No answer bank entries yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Question</th>
                        <th>Answer</th>
                        <th>Category</th>
                        <th>User</th>
                        <th>Saved</th>
                      </tr>
                    </thead>
                    <tbody>
                      {answers.map((b) => (
                        <tr key={b.id}>
                          <td>{b.question}</td>
                          <td>{b.answer}</td>
                          <td><span className="badge badge--ghost">{b.category}</span></td>
                          <td>{b.user_email || `#${b.user_id}`}</td>
                          <td>{formatDate(b.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === "usage" && (
            <section className="panel">
              <div className="panel__head">
                <div>
                  <h2 className="panel__title"><Database size={18} /> Apply usage</h2>
                  <p className="panel__sub">Apply runs per user, grouped by day</p>
                </div>
                <div className="panel__cta">
                  <div className="pipeline-tabs" role="tablist" aria-label="Usage period">
                    <button type="button" className={cx("ptab", period === "day" && "is-active")} onClick={() => setPeriod("day")}>Today</button>
                    <button type="button" className={cx("ptab", period === "week" && "is-active")} onClick={() => setPeriod("week")}>Last 7 days</button>
                  </div>
                </div>
              </div>
              {usage.length === 0 ? (
                <p className="panel__sub">No apply runs recorded in this period.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>User</th>
                        <th>Runs</th>
                        <th>Submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.map((row, i) => (
                        <tr key={`${row.user_id}-${row.date}-${i}`}>
                          <td>{row.date}</td>
                          <td>{row.user_email || `#${row.user_id}`}</td>
                          <td>{row.runs}</td>
                          <td>{row.submitted}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
