import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, Sparkles } from "lucide-react";
import { Logo } from "./Logo";

const POINTS = [
  "A live job feed with transparent match scores",
  "ATS resume builder, PDF export and one-click tailoring",
  "Cover letters, application kits and interview practice",
  "Works with zero AI keys — or bring your own free one",
];

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <div className="auth-aside__glow" />
        <Link to="/" className="auth-aside__brand" aria-label="OpenApply home">
          <Logo variant="dark" />
        </Link>
        <div className="auth-aside__body">
          <span className="lp-eyebrow">
            <span className="lp-eyebrow__dot" /> $0 forever · MIT licensed
          </span>
          <h2>
            The whole job hunt.
            <br />
            <span>None of the subscription.</span>
          </h2>
          <p>Everything the paid platforms do — running on your machine, with your data, on your side.</p>
          <ul>
            {POINTS.map((p) => (
              <li key={p}>
                <span><Check size={14} /></span> {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="auth-aside__foot">
          <Sparkles size={15} /> Self-hosted · Open source · No credit card
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card__mobile-brand">
            <Link to="/" aria-label="OpenApply home">
              <Logo />
            </Link>
          </div>
          <h1>{title}</h1>
          <p className="auth-card__sub">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
