import { cx } from "../lib/format";

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
      <rect width="64" height="64" rx="17" fill="#5b5bd6" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="16.5" fill="none" stroke="rgba(255,255,255,.18)" />
      <path d="M18 33.5l9.5 9.5L46 21" fill="none" stroke="#c8f169" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ variant = "light", compact = false }: { variant?: "light" | "dark"; compact?: boolean }) {
  return (
    <span className={cx("logo", variant === "dark" && "logo--ondark")}>
      <LogoMark size={compact ? 28 : 32} />
      {!compact && (
        <span className="logo__word">
          Open<span>Apply</span>
        </span>
      )}
    </span>
  );
}
