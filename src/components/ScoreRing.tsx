import { cx } from "../lib/format";

interface ScoreRingProps {
  score: number;
  size?: number;
  stroke?: number;
  label?: string;
  sublabel?: string;
  className?: string;
  tone?: "auto" | "primary";
}

export function ScoreRing({ score, size = 92, stroke = 8, label, sublabel, className, tone = "auto" }: ScoreRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  const color =
    tone === "primary" ? "#5b5bd6" : clamped >= 75 ? "#12a150" : clamped >= 55 ? "#d98a12" : "#c62d3b";
  return (
    <div
      className={cx("score-ring", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ? label + ": " : ""}${clamped} out of 100`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(16,19,26,.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset .7s cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <div className="score-ring__inner">
        <span className="score-ring__num" style={{ fontSize: size * 0.3 }}>
          {clamped}
        </span>
        {(label || sublabel) && (
          <span className="score-ring__label" style={{ fontSize: Math.max(9, size * 0.108) }}>
            {label || sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function MiniScore({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score || 0)));
  const tone = clamped >= 80 ? "great" : clamped >= 60 ? "good" : clamped >= 40 ? "fair" : "low";
  return (
    <span className={`mini-score mini-score--${tone}`} title={`Match score ${clamped} / 100`}>
      <span className="mini-score__dot" />
      {clamped}% match
    </span>
  );
}
