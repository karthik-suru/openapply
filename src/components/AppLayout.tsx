import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bookmark,
  Bot,
  Briefcase,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessagesSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { Logo } from "./Logo";
import { useAuth } from "../context/AuthContext";
import { apiGet } from "../lib/api";
import { cx, initials } from "../lib/format";
import type { AISettings } from "../lib/types";

const NAV: { to: string; label: string; icon: ReactNode; end?: boolean }[] = [
  { to: "/app", label: "Dashboard", icon: <LayoutDashboard size={18} />, end: true },
  { to: "/app/jobs", label: "Job feed", icon: <Briefcase size={18} /> },
  { to: "/app/resumes", label: "Resumes", icon: <FileText size={18} /> },
  { to: "/app/cover-letters", label: "Cover letters", icon: <Mail size={18} /> },
  { to: "/app/applications", label: "Applications", icon: <ClipboardList size={18} /> },
  { to: "/app/interview", label: "Interview prep", icon: <MessagesSquare size={18} /> },
  { to: "/app/tools", label: "Free tools", icon: <Wrench size={18} /> },
  { to: "/app/settings", label: "Settings", icon: <Settings size={18} /> },
];

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [ai, setAi] = useState<AISettings | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let alive = true;
    apiGet<{ settings: AISettings }>("/api/settings/ai")
      .then((r) => {
        if (alive) setAi(r.settings);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [location.pathname]);

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  const aiLabel = !ai ? "Checking AI…" : ai.provider === "local" || !ai.hasKey && ai.providers.find((p) => p.id === ai.provider)?.keyRequired
    ? "Built-in templates"
    : `${ai.providers.find((p) => p.id === ai.provider)?.label.split(" (")[0] || ai.provider} · ${ai.model || "default"}`;

  return (
    <div className="app-shell">
      <aside className={cx("sidebar", open && "is-open")}>
        <div className="sidebar__brand">
          <NavLink to="/" aria-label="OpenApply home">
            <Logo variant="dark" />
          </NavLink>
          <button type="button" className="icon-btn sidebar__close" onClick={() => setOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Main navigation">
          <p className="sidebar__label">Workspace</p>
          {NAV.filter((n) => !["Interview prep", "Free tools", "Settings"].includes(n.label)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx("navlink", isActive && "is-active")}>
              {n.icon}
              <span>{n.label}</span>
            </NavLink>
          ))}
          <p className="sidebar__label sidebar__label--gap">Land the offer</p>
          {NAV.filter((n) => ["Interview prep", "Free tools", "Settings"].includes(n.label)).map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => cx("navlink", isActive && "is-active")}>
              {n.icon}
              <span>{n.label}</span>
            </NavLink>
          ))}
          {user?.is_admin && (
            <>
              <p className="sidebar__label sidebar__label--gap">Instance</p>
              <NavLink to="/app/admin" className={({ isActive }) => cx("navlink", isActive && "is-active")}>
                <ShieldCheck size={18} />
                <span>Admin console</span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="sidebar__bottom">
          <NavLink to="/app/settings?tab=ai" className="sidebar__ai" title="Change AI provider & API keys">
            <Bot size={15} />
            <div>
              <span className="sidebar__ai-label">AI engine · change</span>
              <span className="sidebar__ai-value">{aiLabel}</span>
            </div>
          </NavLink>
          <div className="sidebar__promo">
            <Sparkles size={16} />
            <p>
              <strong>$0 / forever.</strong> Self-hosted, open source, no credits or paywalls.
            </p>
          </div>
          {user && (
            <div className="sidebar__user">
              <span className="avatar">{initials(user.name)}</span>
              <div className="sidebar__user-info">
                <span className="sidebar__user-name">{user.name}</span>
                <span className="sidebar__user-email">{user.email}</span>
              </div>
              <button type="button" className="icon-btn icon-btn--dark" onClick={handleLogout} title="Sign out" aria-label="Sign out">
                <LogOut size={17} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}

      <div className="app-main">
        <header className="mobile-bar">
          <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <Logo compact />
          <NavLink to="/app/jobs" className="icon-btn" aria-label="Job feed">
            <Bookmark size={18} />
          </NavLink>
        </header>
        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
