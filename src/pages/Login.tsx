import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Sparkles } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { Spinner } from "../components/Bits";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../lib/api";

export function Login() {
  const { user, loading, login, demo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { from?: string; notice?: string } | null;
  const from = locationState?.from || "/app";
  const notice = locationState?.notice || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<"" | "login" | "demo">("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading && user) navigate(from, { replace: true });
  }, [user, loading, from, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy("login");
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  async function onDemo() {
    setError("");
    setBusy("demo");
    try {
      await demo();
      navigate("/app", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy("");
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle={
        <>
          New to OpenApply? <Link to="/signup" className="text-link">Create a free account</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {notice && <div className="alert alert--success" role="status">{notice}</div>}
        {error && <div className="alert alert--error" role="alert">{error}</div>}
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
          <span className="field__label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            Password
            <Link to="/forgot-password" className="text-link" style={{ fontWeight: 600 }}>
              Forgot password?
            </Link>
          </span>
          <div className="input-wrap">
            <input
              className="input"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              placeholder="Your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="button" className="input-wrap__btn" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy !== ""}>
          {busy === "login" ? <Spinner size={18} /> : null}
          {busy === "login" ? "Signing in…" : "Sign in"}
          {busy !== "login" && <ArrowRight size={17} />}
        </button>
      </form>

      <div className="auth-divider">
        <span>or explore first</span>
      </div>

      <button type="button" className="btn btn--outline btn--lg btn--block" onClick={onDemo} disabled={busy !== ""}>
        {busy === "demo" ? <Spinner size={18} /> : <Sparkles size={17} />}
        {busy === "demo" ? "Preparing the demo…" : "Try the live demo account"}
      </button>
      <p className="auth-hint">
        One click signs you into a fully loaded sample account (Alex Morgan, senior frontend engineer) — no signup needed.
      </p>
    </AuthLayout>
  );
}
