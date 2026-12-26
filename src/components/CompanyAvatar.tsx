import { useState } from "react";
import { initials } from "../lib/format";

const PALETTE = [
  ["#e8e9fb", "#3f3fb8"],
  ["#e3f5ef", "#0f7a5a"],
  ["#fdf0df", "#a45a08"],
  ["#e6f1fc", "#1a5fb0"],
  ["#fbe8ef", "#a82a5c"],
  ["#eef2e0", "#5a6d18"],
  ["#efe9fb", "#5f37b0"],
  ["#e4f3f7", "#0f6d83"],
];

function colorFor(name: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length] as [string, string];
}

export function CompanyAvatar({ name, logo, size = 44 }: { name: string; logo?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const [bg, fg] = colorFor(name || "OpenApply");
  if (logo && !broken) {
    return (
      <span className="co-avatar co-avatar--img" style={{ width: size, height: size }}>
        <img src={logo} alt="" loading="lazy" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span className="co-avatar" style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.36 }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
