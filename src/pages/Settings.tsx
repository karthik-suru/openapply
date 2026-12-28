import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bot,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  Plug,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  UserRound,
  Wand2,
} from "lucide-react";
import { TagsInput } from "../components/TagsInput";
import { Alert, PageLoader, Spinner } from "../components/Bits";
import { ConfirmDialog } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from "../lib/api";
import { cx, formatDate } from "../lib/format";
import type { AISettings, ApiToken, Profile } from "../lib/types";

type Tab = "profile" | "ai" | "account" | "connect";

const SKILL_IDEAS = [
  "React", "TypeScript", "JavaScript", "Node.js", "Python", "SQL", "AWS", "Docker", "Kubernetes",
  "Figma", "Product Strategy", "Project Management", "Data Analysis", "Machine Learning", "Leadership",
];
const ROLE_IDEAS = ["Frontend Engineer", "Full-Stack Engineer", "Backend Engineer", "Product Manager", "Product Designer", "Data Analyst"];
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "SGD", "BRL", "PLN"];

export function Settings() {
  // Tabs are deep-linkable: /app/settings?tab=ai opens the API key & provider screen.
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("tab");
  const tab: Tab = requested === "ai" || requested === "connect" || requested === "account" ? requested : "profile";

  function selectTab(next: Tab) {
    const params = new URLSearchParams(searchParams);
    if (next === "profile") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Settings</p>
          <h1 className="page-title">Make OpenApply yours</h1>
          <p className="page-sub">Your profile powers job matching and every generated document. AI keys are optional — everything works without them.</p>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Settings sections">
        <button type="button" role="tab" aria-selected={tab === "profile"} className={cx("tab", tab === "profile" && "is-active")} onClick={() => selectTab("profile")}>
          <UserRound size={16} /> Profile & matching
        </button>
        <button type="button" role="tab" aria-selected={tab === "ai"} className={cx("tab", tab === "ai" && "is-active")} onClick={() => selectTab("ai")}>
          <Bot size={16} /> AI provider &amp; API keys
        </button>
        <button type="button" role="tab" aria-selected={tab === "connect"} className={cx("tab", tab === "connect" && "is-active")} onClick={() => selectTab("connect")}>
          <Plug size={16} /> Connect, data &amp; MCP
        </button>
        <button type="button" role="tab" aria-selected={tab === "account"} className={cx("tab", tab === "account" && "is-active")} onClick={() => selectTab("account")}>
          <Lock size={16} /> Account &amp; password
        </button>
      </div>

      {tab === "profile" && <ProfileTab />}
      {tab === "ai" && <AiTab />}
      {tab === "account" && <AccountTab />}
      {tab === "connect" && <ConnectTab />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

function ProfileTab() {
  const toast = useToast();
  const { setUser } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    apiGet<{ profile: Profile }>("/api/profile")
      .then((r) => {
        setProfile(r.profile);
        setName(r.profile.name);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  function patch(p: Partial<Profile>) {
    setProfile((prev) => (prev ? { ...prev, ...p } : prev));
  }

  async function save() {
    if (!profile) return;
    setSaving(true);
    setError("");
    try {
      const res = await apiPut<{ profile: Profile }>("/api/profile", {
        headline: profile.headline,
        phone: profile.phone,
        location: profile.location,
        linkedin: profile.linkedin,
        website: profile.website,
        years_experience: profile.years_experience,
        target_roles: profile.target_roles,
        target_locations: profile.target_locations,
        remote_only: profile.remote_only,
        min_salary: profile.min_salary,
        currency: profile.currency,
        skills: profile.skills,
        summary: profile.summary,
      });
      setProfile(res.profile);
      setSavedAt(Date.now());
      toast.success("Profile saved. Match scores will use the new details.");
    } catch (e) {
      setError(errorMessage(e));
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  if (error && !profile) return <div className="alert alert--error">{error}</div>;
  if (!profile) return <PageLoader label="Loading your profile…" />;

  return (
    <div className="settings-grid">
      <div className="settings-main">
        <section className="panel">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">About you</h2>
              <p className="panel__sub">This is what matching, resumes and letters draw from. Keep it honest and specific.</p>
            </div>
          </header>
          <div className="grid-2">
            <label className="field">
              <span className="field__label">Full name</span>
              <input
                className="input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  patch({ name: e.target.value });
                }}
                maxLength={80}
              />
            </label>
            <label className="field">
              <span className="field__label">Email <em>sign-in email</em></span>
              <input className="input" value={profile.email} disabled />
            </label>
            <label className="field grid-span-2">
              <span className="field__label">Professional headline</span>
              <input
                className="input"
                value={profile.headline}
                onChange={(e) => patch({ headline: e.target.value })}
                placeholder="e.g. Senior Frontend Engineer · React & TypeScript"
                maxLength={160}
              />
              <span className="field__hint">Shown at the top of your resume and used as a role signal.</span>
            </label>
            <label className="field">
              <span className="field__label">Location</span>
              <input className="input" value={profile.location} onChange={(e) => patch({ location: e.target.value })} placeholder="Austin, TX (or Remote)" maxLength={120} />
            </label>
            <label className="field">
              <span className="field__label">Years of experience</span>
              <input
                className="input"
                type="number"
                min={0}
                max={60}
                value={profile.years_experience}
                onChange={(e) => patch({ years_experience: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              <span className="field__label">Phone <em>optional</em></span>
              <input className="input" value={profile.phone} onChange={(e) => patch({ phone: e.target.value })} placeholder="+1 (555) 000-0000" maxLength={60} />
            </label>
            <label className="field">
              <span className="field__label">LinkedIn <em>optional</em></span>
              <input className="input" value={profile.linkedin} onChange={(e) => patch({ linkedin: e.target.value })} placeholder="linkedin.com/in/you" maxLength={200} />
            </label>
            <label className="field grid-span-2">
              <span className="field__label">Portfolio / website <em>optional</em></span>
              <input className="input" value={profile.website} onChange={(e) => patch({ website: e.target.value })} placeholder="yoursite.dev" maxLength={200} />
            </label>
            <label className="field grid-span-2">
              <span className="field__label">Professional summary</span>
              <textarea
                className="textarea"
                rows={4}
                value={profile.summary}
                onChange={(e) => patch({ summary: e.target.value })}
                placeholder="3–4 sentences: what you do, your strongest proof, and the kind of role you want next."
                maxLength={1500}
              />
              <span className="field__hint">Used in cover letters and as the starting point for new resumes.</span>
            </label>
          </div>
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">What you’re looking for</h2>
              <p className="panel__sub">These drive your match scores and rank the job feed.</p>
            </div>
          </header>
          <div className="field">
            <span className="field__label">Target roles</span>
            <TagsInput value={profile.target_roles} onChange={(target_roles) => patch({ target_roles })} placeholder="e.g. Senior Frontend Engineer" suggestions={ROLE_IDEAS.filter((r) => !profile.target_roles.includes(r))} max={12} />
            <span className="field__hint">Add a few related titles — matching allows partial overlap.</span>
          </div>
          <div className="field">
            <span className="field__label">Core skills</span>
            <TagsInput value={profile.skills} onChange={(skills) => patch({ skills })} placeholder="Type a skill and press Enter" suggestions={SKILL_IDEAS.filter((s) => !profile.skills.some((x) => x.toLowerCase() === s.toLowerCase()))} max={60} />
            <span className="field__hint">Exact tool and skill names matter for keyword matching.</span>
          </div>
          <div className="field">
            <span className="field__label">Preferred locations <em>optional</em></span>
            <TagsInput value={profile.target_locations} onChange={(target_locations) => patch({ target_locations })} placeholder="e.g. Remote, Austin, London" suggestions={["Remote", "United States", "Europe", "New York, NY", "London, UK", "Berlin, Germany"].filter((x) => !profile.target_locations.includes(x))} max={12} />
            <span className="field__hint">Leave empty to be open to anywhere.</span>
          </div>
          <div className="grid-3">
            <label className="field">
              <span className="field__label">Minimum base salary <em>annual</em></span>
              <input
                className="input"
                type="number"
                min={0}
                max={10000000}
                step={5000}
                value={profile.min_salary}
                onChange={(e) => patch({ min_salary: Number(e.target.value) || 0 })}
              />
              <span className="field__hint">0 = no minimum. Roles below this score lower.</span>
            </label>
            <label className="field">
              <span className="field__label">Currency</span>
              <select className="select" value={profile.currency} onChange={(e) => patch({ currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="field__label">Workplace</span>
              <label className="check check--card">
                <input type="checkbox" checked={profile.remote_only} onChange={(e) => patch({ remote_only: e.target.checked })} />
                <span>
                  <strong>Remote roles only</strong>
                  <em>Hide on-site and hybrid listings from matching</em>
                </span>
              </label>
            </div>
          </div>
          {error && <div className="alert alert--error">{error}</div>}
          <div className="panel__foot">
            {savedAt && Date.now() - savedAt < 60000 && (
              <span className="save-state">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
            <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={saving}>
              {saving ? <Spinner size={16} /> : <Save size={16} />}
              {saving ? "Saving…" : "Save profile"}
            </button>
          </div>
        </section>
      </div>

      <aside className="settings-side">
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><Sparkles size={17} /></span>
          <h3>How matching works</h3>
          <p>Every role in your feed is scored against this profile in five parts:</p>
          <ul className="tip-list tip-list--tight">
            <li><strong>Role title</strong> — overlap with your target roles</li>
            <li><strong>Skills</strong> — how many of the posting’s skills you list</li>
            <li><strong>Location</strong> — remote and preferred locations</li>
            <li><strong>Salary</strong> — posted range vs. your minimum</li>
            <li><strong>Freshness</strong> — newer postings rank higher</li>
          </ul>
          <p className="muted-small">Matching runs locally with plain code — no AI key required.</p>
        </section>
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><Wand2 size={17} /></span>
          <h3>Keep your resume in sync</h3>
          <p>Saving a resume in the editor also updates your headline, skills, summary and contact details here — so the two never drift apart.</p>
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Account & password                                                  */
/* ------------------------------------------------------------------ */

function AccountTab() {
  const toast = useToast();
  const { user } = useAuth();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const checks = [
    { ok: newPassword.length >= 8, label: "8+ characters" },
    { ok: /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword), label: "Letters and numbers (recommended)" },
  ];

  async function changePassword() {
    setError("");
    if (!oldPassword) {
      setError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword === oldPassword) {
      setError("New password must be different from your current password.");
      return;
    }
    if (newPassword !== confirm) {
      setError("The two new passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await apiPut("/api/password-change", { oldPassword, newPassword });
      setOldPassword("");
      setNewPassword("");
      setConfirm("");
      toast.success("Password updated. Other devices have been signed out.");
    } catch (e) {
      setError(errorMessage(e));
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-grid">
      <div className="settings-main">
        <section className="panel">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">Change password</h2>
              <p className="panel__sub">
                Signed in as <strong>{user?.email}</strong>. You’ll stay signed in on this device; every other session is signed out.
              </p>
            </div>
          </header>
          <div className="grid-2">
            <label className="field grid-span-2">
              <span className="field__label">Current password</span>
              <input
                className="input"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="Your current password"
              />
            </label>
            <label className="field">
              <span className="field__label">New password</span>
              <input
                className="input"
                type={show ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
              <span className="password-hints">
                {checks.map((c) => (
                  <span key={c.label} className={c.ok ? "is-ok" : ""}>
                    <CheckCircle2 size={12} /> {c.label}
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
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter your new password"
              />
            </label>
          </div>
          <label className="check" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            <span>Show passwords</span>
          </label>
          {error && <div className="alert alert--error" role="alert" style={{ marginTop: 12 }}>{error}</div>}
          <div className="panel__foot">
            <button type="button" className="btn btn--primary" onClick={() => void changePassword()} disabled={saving}>
              {saving ? <Spinner size={16} /> : <Lock size={16} />}
              {saving ? "Updating…" : "Update password"}
            </button>
          </div>
        </section>
      </div>

      <aside className="settings-side">
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><Lock size={17} /></span>
          <h3>Keeping your account safe</h3>
          <p>Passwords are stored as salted scrypt hashes — nobody (including admins) can read them back.</p>
          <p className="muted-small">Forgot your password? Sign out and use “Forgot password?” on the sign-in screen.</p>
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* AI provider                                                         */
/* ------------------------------------------------------------------ */

interface TestResult {
  ok: boolean;
  provider?: string;
  model?: string;
  latencyMs?: number;
  message?: string;
  error?: string;
}

function AiTab() {
  const toast = useToast();
  const [settings, setSettings] = useState<AISettings | null>(null);
  const [provider, setProvider] = useState("local");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [modelsError, setModelsError] = useState("");

  const apply = useCallback((s: AISettings) => {
    setSettings(s);
    setProvider(s.provider);
    // Show the configuration actually in effect (saved value, server env or provider default).
    setModel(s.model || "");
    setBaseUrl(s.baseUrl || "");
    setApiKey("");
    setTestResult(null);
    setModels([]);
    setModelsError("");
  }, []);

  useEffect(() => {
    apiGet<{ settings: AISettings }>("/api/settings/ai")
      .then((r) => apply(r.settings))
      .catch((e) => setError(errorMessage(e)));
  }, [apply]);

  const info = useMemo(() => settings?.providers.find((p) => p.id === provider), [settings, provider]);

  function chooseProvider(id: string) {
    if (!settings) return;
    setProvider(id);
    setTestResult(null);
    setModels([]);
    setModelsError("");
    const p = settings.providers.find((x) => x.id === id);
    const sameAsSaved = settings.saved.provider === id;
    setModel(sameAsSaved ? settings.saved.model : "");
    setBaseUrl(sameAsSaved ? settings.saved.baseUrl : p?.defaultBase || "");
    setApiKey("");
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError("");
    try {
      const payload: Record<string, unknown> = { provider, model: model.trim(), baseUrl: baseUrl.trim() };
      // Leave apiKey out entirely to keep an already-saved key for the same provider.
      if (apiKey.trim()) payload.apiKey = apiKey.trim();
      const res = await apiPut<{ settings: AISettings }>("/api/settings/ai", payload);
      setSettings(res.settings);
      setApiKey("");
      toast.success(provider === "local" ? "Using built-in templates." : `AI provider saved: ${res.settings.providers.find((p) => p.id === res.settings.provider)?.label || res.settings.provider}.`);
    } catch (e) {
      setError(errorMessage(e));
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function clearKey() {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await apiPut<{ settings: AISettings }>("/api/settings/ai", { provider, model: model.trim(), baseUrl: baseUrl.trim(), apiKey: "__clear__" });
      setSettings(res.settings);
      setApiKey("");
      toast.success("Saved API key removed.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setTesting(true);
    setError("");
    setTestResult(null);
    try {
      const payload: Record<string, unknown> = { provider, model: model.trim(), baseUrl: baseUrl.trim() };
      if (apiKey.trim()) payload.apiKey = apiKey.trim();
      const res = await apiPost<TestResult>("/api/settings/ai/test", payload);
      setTestResult({ ...res, ok: true });
    } catch (e) {
      setTestResult({ ok: false, error: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  }

  async function fetchModels() {
    setModelsBusy(true);
    setModelsError("");
    try {
      const params = new URLSearchParams({ provider });
      if (baseUrl.trim()) params.set("baseUrl", baseUrl.trim());
      if (model.trim()) params.set("model", model.trim());
      const res = await apiGet<{ models: string[] }>(`/api/settings/ai/models?${params.toString()}`);
      setModels(res.models);
      if (res.models.length === 0) setModelsError("The provider returned no models for this configuration.");
      else toast.success(`Found ${res.models.length} model${res.models.length === 1 ? "" : "s"}.`);
    } catch (e) {
      setModelsError(errorMessage(e));
      setModels([]);
    } finally {
      setModelsBusy(false);
    }
  }

  if (error && !settings) return <div className="alert alert--error">{error}</div>;
  if (!settings) return <PageLoader label="Loading AI settings…" />;

  const keyRequired = Boolean(info?.keyRequired);
  const needsKey = keyRequired && provider !== "local";
  const hasUsableKey = settings.hasKey && settings.provider === provider;
  const keySourceLabel =
    settings.keySource === "saved"
      ? "Using your saved key"
      : settings.keySource === "env"
      ? "Using a server environment key"
      : settings.keySource === "override"
      ? "Using the key from this form (unsaved)"
      : "No key stored";

  return (
    <div className="settings-grid">
      <div className="settings-main">
        <section className="panel">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">AI provider <span className="badge badge--ghost">optional</span></h2>
              <p className="panel__sub">
                OpenApply works fully with its built-in engines. Connect a free AI provider for more natural cover letters, tailored resumes, interview feedback and
                tool output. If a call fails, OpenApply falls back to the built-in engine automatically — nothing breaks.
              </p>
            </div>
          </header>

          <div className="provider-grid" role="radiogroup" aria-label="AI provider">
            {settings.providers.map((p) => {
              const active = provider === p.id;
              const usable = p.ready ?? (!p.keyRequired || (settings.hasKey && settings.provider === p.id) || p.id === "ollama");
              const savedKeyForThis = settings.saved.hasKey && settings.saved.provider === p.id;
              const stateLabel = !usable
                ? "Needs a key"
                : p.keyRequired && !savedKeyForThis
                ? "Server key ready"
                : "Ready";
              return (
                <button key={p.id} type="button" role="radio" aria-checked={active} className={cx("provider-card", active && "is-active")} onClick={() => chooseProvider(p.id)}>
                  <span className="provider-card__top">
                    <strong>{p.label.replace(/ \(.*\)$/, "")}</strong>
                    {active && <CheckCircle2 size={17} className="provider-card__check" />}
                  </span>
                  <span className="provider-card__tag">{p.keyRequired ? "Free API key" : "No key"}</span>
                  <span className="provider-card__notes">{p.notes}</span>
                  <span className={cx("provider-card__state", usable ? "is-ready" : "is-off")}>{stateLabel}</span>
                </button>
              );
            })}
          </div>
        </section>

        {provider !== "local" && info && (
          <section className="panel">
            <header className="panel__head">
              <div>
                <h2 className="panel__title">{info.label}</h2>
                {info.signupUrl ? (
                  <p className="panel__sub">
                    Need a free key?{" "}
                    <a href={info.signupUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                      Create one at {info.signupUrl.replace(/^https?:\/\//, "").split("/")[0]} <ExternalLink size={12} />
                    </a>
                  </p>
                ) : (
                  <p className="panel__sub">{info.notes}</p>
                )}
              </div>
            </header>

            <div className="grid-2">
              <label className="field">
                <span className="field__label">API key</span>
                <div className="input-affix">
                  <KeyRound size={15} />
                  <input
                    className="input"
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    autoComplete="off"
                    placeholder={
                      settings.saved.hasKey && settings.saved.provider === provider
                        ? "•••••••••••• saved — leave blank to keep it"
                        : needsKey
                        ? "Paste your free API key"
                        : "Optional for this provider"
                    }
                  />
                </div>
                <span className="field__hint">
                  {hasUsableKey ? `${keySourceLabel}. ` : ""}
                  Keys are stored only in your self-hosted database and never sent anywhere except the provider you choose.
                </span>
              </label>
              <label className="field">
                <span className="field__label">Model</span>
                <input
                  className="input"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={info.defaultModel || "Model ID"}
                  list="ai-model-options"
                />
                <datalist id="ai-model-options">
                  {models.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <span className="field__hint">Leave blank to use the default{info.defaultModel ? ` (${info.defaultModel})` : ""}.</span>
              </label>
              <label className="field grid-span-2">
                <span className="field__label">Base URL <em>only change for proxies or self-hosted endpoints</em></span>
                <input className="input" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={info.defaultBase || "https://…"} />
              </label>
            </div>

            <p className="field__hint">
              Tip: free tiers have rate limits. For heavy use, pick a smaller free model such as an OpenRouter <code>:free</code> model, Gemini Flash Lite, or run Ollama locally for
              unlimited requests.
            </p>

            {error && <div className="alert alert--error">{error}</div>}
            {testResult && (
              <div className={cx("alert", testResult.ok ? "alert--success" : "alert--error")}>
                {testResult.ok ? (
                  <>
                    <CheckCircle2 size={16} /> {testResult.message || "Connection successful."}
                  </>
                ) : (
                  <>Connection failed: {testResult.error || "Unknown error"}</>
                )}
              </div>
            )}
            {modelsError && <div className="alert alert--warn">{modelsError}</div>}
            {models.length > 0 && (
              <div className="model-picker">
                <span className="field__label">Available models — click to use</span>
                <div className="chips">
                  {models.slice(0, 40).map((m) => (
                    <button type="button" key={m} className={cx("chip", "chip--click", model === m && "chip--indigo")} onClick={() => setModel(m)}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {provider === "local" && (
          <section className="panel">
            <div className="alert alert--info">
              <Sparkles size={16} /> You’re using the built-in engine: ATS analysis, keyword matching, resume tailoring, cover letters, interview scoring and all five tools run
              locally with deterministic templates. No keys, no rate limits, no data leaving your server.
            </div>
          </section>
        )}

        <div className="panel__foot panel__foot--card">
          {settings.saved.hasKey && (
            <button type="button" className="btn btn--danger-ghost btn--sm" onClick={() => void clearKey()} disabled={saving} title="Remove the saved API key for your account">
              <Trash2 size={15} /> Remove saved key
            </button>
          )}
          <span className="modal-foot-spacer" />
          {provider !== "local" && (
            <>
              <button type="button" className="btn btn--outline" onClick={() => void fetchModels()} disabled={modelsBusy || (!hasUsableKey && !apiKey && needsKey)}>
                {modelsBusy ? <Spinner size={15} /> : <Settings2 size={15} />} {modelsBusy ? "Listing…" : "List models"}
              </button>
              <button type="button" className="btn btn--outline" onClick={() => void test()} disabled={testing || (needsKey && !hasUsableKey && !apiKey)}>
                {testing ? <Spinner size={15} /> : <Plug size={15} />} {testing ? "Testing…" : "Test connection"}
              </button>
            </>
          )}
          <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={saving}>
            {saving ? <Spinner size={16} /> : <Save size={16} />}
            {saving ? "Saving…" : "Save AI settings"}
          </button>
        </div>
      </div>

      <aside className="settings-side">
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><Bot size={17} /></span>
          <h3>What AI improves</h3>
          <ul className="tip-list tip-list--tight">
            <li>More natural cover letters in four tones</li>
            <li>Smarter resume tailoring &amp; summary rewrites</li>
            <li>Richer interview questions and feedback</li>
            <li>Polished follow-up emails and bullets</li>
          </ul>
          <p className="muted-small">Every AI output is labelled “AI” with the model name. Built-in output is labelled “Built-in”.</p>
        </section>
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><CheckCircle2 size={17} /></span>
          <h3>Free options that work</h3>
          <ul className="tip-list tip-list--tight">
            <li><strong>OpenRouter</strong> — free models ending in <code>:free</code></li>
            <li><strong>Google Gemini</strong> — free tier from AI Studio</li>
            <li><strong>Groq</strong> — generous free tier, very fast</li>
            <li><strong>Ollama</strong> — runs on your own machine, unlimited</li>
          </ul>
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Connect, data & MCP                                                 */
/* ------------------------------------------------------------------ */

function ConnectTab() {
  const toast = useToast();
  const { user } = useAuth();
  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [tokenName, setTokenName] = useState("MCP token");
  const [creating, setCreating] = useState(false);
  const [freshToken, setFreshToken] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<ApiToken | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiGet<{ tokens: ApiToken[] }>("/api/tokens");
      setTokens(res.tokens);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createToken() {
    if (!tokenName.trim()) return;
    setCreating(true);
    setError("");
    try {
      const res = await apiPost<{ token: string; tokenRecord: ApiToken; note: string }>("/api/tokens", { name: tokenName.trim() });
      setFreshToken(res.token);
      setTokenName("MCP token");
      toast.success("API token created. Copy it now — it won’t be shown again.");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCreating(false);
    }
  }

  async function doDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/tokens/${confirmDelete.id}`);
      toast.success("Token revoked.");
      setConfirmDelete(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Couldn’t access the clipboard — select the text and copy manually.");
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8787";
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        openapply: {
          command: "node",
          args: ["C:\\\\path\\\\to\\\\openapply\\\\mcp\\\\server.mjs"],
          env: {
            OPENAPPLY_API_URL: origin,
            OPENAPPLY_API_TOKEN: freshToken || "<your-openapply-token>",
          },
        },
      },
    },
    null,
    2
  );

  const tokenPlaceholder = freshToken || "<your-openapply-token>";
  const curlExample = `curl -H "Authorization: Bearer ${tokenPlaceholder}" "${origin}/api/jobs?limit=3"`;

  return (
    <div className="settings-grid">
      <div className="settings-main">
        <section className="panel">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">Personal API tokens</h2>
              <p className="panel__sub">
                Tokens let scripts, the MCP server or other tools call your OpenApply API as you. They are shown once when created. Use with{" "}
                <code>Authorization: Bearer oa_…</code>.
              </p>
            </div>
          </header>

          <div className="token-create">
            <label className="field">
              <span className="field__label">Token name</span>
              <input className="input" value={tokenName} onChange={(e) => setTokenName(e.target.value)} maxLength={60} placeholder="e.g. Claude Desktop MCP" />
            </label>
            <button type="button" className="btn btn--primary" onClick={() => void createToken()} disabled={creating || !tokenName.trim()}>
              {creating ? <Spinner size={16} /> : <KeyRound size={16} />} Create token
            </button>
          </div>

          {freshToken && (
            <div className="alert alert--success token-fresh">
              <div>
                <strong>Copy your token now — it won’t be shown again.</strong>
                <code className="token-fresh__value">{freshToken}</code>
              </div>
              <button type="button" className="btn btn--outline btn--sm" onClick={() => void copy(freshToken, "Token")}>
                <Copy size={14} /> Copy
              </button>
            </div>
          )}

          {error && <div className="alert alert--error">{error}</div>}

          {!tokens ? (
            <PageLoader label="Loading tokens…" />
          ) : tokens.length === 0 ? (
            <p className="muted">No tokens yet. Create one above to connect the MCP server or call the API from a script.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Token</th>
                    <th>Created</th>
                    <th>Last used</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.name}</strong></td>
                      <td><code>{t.prefix}…</code></td>
                      <td>{formatDate(t.created_at)}</td>
                      <td>{t.last_used_at ? formatDate(t.last_used_at) : <span className="muted">Never</span>}</td>
                      <td className="table__actions">
                        <button type="button" className="icon-btn icon-btn--danger" onClick={() => setConfirmDelete(t)} aria-label={`Revoke ${t.name}`} title="Revoke token">
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">MCP server <span className="badge badge--ghost">Model Context Protocol</span></h2>
              <p className="panel__sub">
                Connect Claude Desktop, Claude Code or any MCP client to your job search. The bundled server at <code>mcp/server.mjs</code> exposes five tools:
                <code>search_jobs</code>, <code>get_profile</code>, <code>list_applications</code>, <code>prepare_application</code> and <code>analyze_resume</code>.
              </p>
            </div>
          </header>

          <div className="mcp-steps">
            <div className="mcp-step">
              <span className="mcp-step__num">1</span>
              <div>
                <strong>Create a token above</strong>
                <p>Copy the <code>oa_…</code> value — the MCP server uses it to authenticate as you.</p>
              </div>
            </div>
            <div className="mcp-step">
              <span className="mcp-step__num">2</span>
              <div>
                <strong>Make sure OpenApply is running</strong>
                <p>
                  The server should be reachable at <code>{origin}</code> (or set <code>OPENAPPLY_API_URL</code> if it lives elsewhere).
                </p>
              </div>
            </div>
            <div className="mcp-step">
              <span className="mcp-step__num">3</span>
              <div>
                <strong>Add this block to your MCP client config</strong>
                <p>
                  For Claude Desktop that’s <code>claude_desktop_config.json</code>. Adjust the path to where you cloned OpenApply.
                </p>
              </div>
            </div>
          </div>

          <div className="code-block">
            <div className="code-block__head">
              <span>mcp config</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => void copy(mcpSnippet, "MCP config")}>
                <Copy size={13} /> Copy
              </button>
            </div>
            <pre>{mcpSnippet}</pre>
          </div>

          <div className="code-block">
            <div className="code-block__head">
              <span>…or call the API directly</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => void copy(curlExample, "Example request")}>
                <Copy size={13} /> Copy
              </button>
            </div>
            <pre>{curlExample}</pre>
          </div>
          <p className="muted-small">
            Running from a checkout? Test the server with <code>npm run mcp</code>. Your token works only against your own account and can be revoked here at any time.
          </p>
        </section>
      </div>

      <aside className="settings-side">
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><Download size={17} /></span>
          <h3>Export your data</h3>
          <p>Download everything you’ve created — profile, resumes, cover letters, applications, saved jobs and interview sessions — as one JSON file.</p>
          <a href="/api/export" className="btn btn--outline btn--block" download="openapply-export.json">
            <Download size={15} /> Download my data
          </a>
          <p className="muted-small">Signed in as {user?.email}. You can also delete your data at any time by removing it from your database (SQLite file or PostgreSQL).</p>
        </section>
        <section className="panel panel--tip">
          <span className="panel__tip-icon"><Sparkles size={17} /></span>
          <h3>Free by design</h3>
          <p>No subscriptions, credits, upsells or usage meters. The only optional cost is an AI provider — and free tiers / local Ollama cover that too.</p>
        </section>
      </aside>

      {confirmDelete && (
        <ConfirmDialog
          title="Revoke this token?"
          message={
            <>
              <strong>{confirmDelete.name}</strong> ({confirmDelete.prefix}…) will stop working immediately. Any MCP client or script using it will need a new token.
            </>
          }
          confirmLabel="Revoke token"
          busy={deleting}
          onConfirm={() => void doDelete()}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
