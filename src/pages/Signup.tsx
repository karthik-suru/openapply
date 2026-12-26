import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { Spinner } from "../components/Bits";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../lib/api";

export function Signup() {
  const { user, loading, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const presetRole = (location.state as { role?: string } | null)?.role || "";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(presetRole);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && user) navigate("/app", { replace: true });
  }, [user, loading, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      await signup({ name, email, password, role });
      navigate("/app", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const checks = [
    { ok: password.length >= 8, label: "8+ characters" },
    { ok: /[A-Za-z]/.test(password) && /\d/.test(password), label: "Letters and numbers (recommended)" },
  ];

  return (
    <AuthLayout
      title="Create your free account"
      subtitle={
        <>
          Already have one? <Link to="/login" className="text-link">Sign in</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        <label className="field">
          <span className="field__label">Full name</span>
          <input
            className="input"
            autoComplete="name"
            required
            maxLength={80}
            placeholder="Jordan Lee"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Email</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Password</span>
          <div className="input-wrap">
            <input
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="button" className="input-wrap__btn" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <span className="password-hints">
            {checks.map((c) => (
              <span key={c.label} className={c.ok ? "is-ok" : ""}>
                <Check size={12} /> {c.label}
              </span>
            ))}
          </span>
        </label>
        <label className="field">
          <span className="field__label">
            Target role <em>optional — helps us personalise your feed</em>
          </span>
          <input
            className="input"
            placeholder="e.g. Frontend Engineer, Data Analyst, Product Manager"
            maxLength={100}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
          {busy ? <Spinner size={18} /> : null}
          {busy ? "Creating your workspace…" : "Create free account"}
          {!busy && <ArrowRight size={17} />}
        </button>
        <p className="auth-hint auth-hint--center">
          Free forever. No credit card. Your data stays in your own SQLite database.
        </p>
      </form>
    </AuthLayout>
  );
}
