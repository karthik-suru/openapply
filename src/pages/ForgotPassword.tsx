import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, KeyRound } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { Spinner } from "../components/Bits";
import { apiPost, apiPut, errorMessage } from "../lib/api";

type Step = "request" | "reset";

export function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tokenDelivered, setTokenDelivered] = useState(false);

  async function onRequest(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; resetToken?: string }>("/api/auth/forgot", { email: email.trim() });
      if (res.resetToken) {
        // This self-hosted instance has no email service connected, so the
        // one-time token is returned directly and pre-filled for convenience.
        setToken(res.resetToken);
        setTokenDelivered(true);
        setNotice("A one-time reset token has been created and pre-filled below. It expires in 1 hour and can be used once.");
      } else {
        setTokenDelivered(false);
        setNotice("If an account exists for that email, a reset token has been created. Paste the token you received to continue.");
      }
      setStep("reset");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onReset(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!token.trim()) {
      setError("Enter the reset token you received.");
      return;
    }
    if (password.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await apiPut("/api/auth/reset", { token: token.trim(), newPassword: password });
      navigate("/login", { replace: true, state: { notice: "Password updated. Sign in with your new password." } });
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

  if (step === "reset") {
    return (
      <AuthLayout
        title="Choose a new password"
        subtitle={
          <>
            Remembered it? <Link to="/login" className="text-link">Back to sign in</Link>
          </>
        }
      >
        <form className="auth-form" onSubmit={onReset} noValidate>
          {error && <div className="alert alert--error" role="alert">{error}</div>}
          {notice && (
            <div className="alert alert--info" role="status">
              <KeyRound size={16} /> {notice}
            </div>
          )}
          <label className="field">
            <span className="field__label">
              Reset token {tokenDelivered && <em>from your request</em>}
            </span>
            <input
              className="input"
              autoComplete="one-time-code"
              required
              placeholder="oa_…"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
            <span className="field__hint">
              No email service is connected to this instance, so the token is shown directly instead of emailed. It expires in 1 hour and works once.
            </span>
          </label>
          <label className="field">
            <span className="field__label">New password</span>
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
            <span className="field__label">Confirm new password</span>
            <input
              className="input"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              required
              placeholder="Re-enter your new password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
            {busy ? <Spinner size={18} /> : null}
            {busy ? "Updating password…" : "Update password"}
            {!busy && <ArrowRight size={17} />}
          </button>
          <button type="button" className="btn btn--ghost btn--block" onClick={() => { setStep("request"); setError(""); setNotice(""); }} disabled={busy}>
            <ArrowLeft size={15} /> Use a different email
          </button>
          <p className="auth-hint auth-hint--center">
            Resetting your password signs out all existing sessions on every device.
          </p>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle={
        <>
          Remembered it? <Link to="/login" className="text-link">Back to sign in</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={onRequest} noValidate>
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
          <span className="field__hint">Enter the email you signed up with and we’ll generate a one-time reset token.</span>
        </label>
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
          {busy ? <Spinner size={18} /> : <KeyRound size={17} />}
          {busy ? "Creating reset token…" : "Continue"}
          {!busy && <ArrowRight size={17} />}
        </button>
        <p className="auth-hint auth-hint--center">
          This instance has no email service configured, so the token is shown on the next step instead of being emailed. Tokens expire after 1 hour.
        </p>
      </form>
    </AuthLayout>
  );
}
