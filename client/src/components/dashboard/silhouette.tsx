import type { ReactNode } from "react";

export type SilType = "bench" | "row" | "squat" | "pullup" | "ohp";

const PALETTE = {
  volt: "var(--volt)",
  green: "#30D158",
  blue: "#0A84FF",
  orange: "#FF9F0A",
};

export function muscleToSilhouette(muscleGroup: string): { type: SilType; accent: string } {
  const m = (muscleGroup || "").toLowerCase();
  if (/(chest|pec|tricep|push)/.test(m)) return { type: "bench", accent: PALETTE.volt };
  if (/(back|lat|trap|pull|rear)/.test(m)) return /pull|lat/.test(m)
    ? { type: "pullup", accent: PALETTE.green }
    : { type: "row", accent: PALETTE.blue };
  if (/(quad|leg|glute|hamstring|calf|squat)/.test(m)) return { type: "squat", accent: "#BF5AF2" };
  if (/(shoulder|delt|press|overhead)/.test(m)) return { type: "ohp", accent: PALETTE.orange };
  if (/(bicep|curl|forearm|arm)/.test(m)) return { type: "row", accent: PALETTE.blue };
  if (/(core|ab)/.test(m)) return { type: "pullup", accent: PALETTE.green };
  return { type: "bench", accent: PALETTE.volt };
}

const CONFIGS: Record<SilType, { grad: [string, string, string]; accent: string; svg: ReactNode }> = {
  bench: {
    grad: ["#1a1500", "#2a2000", "#0d0d00"],
    accent: PALETTE.volt,
    svg: (
      <g fill="none" stroke="color-mix(in srgb, var(--volt) 18%, transparent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="30" y="115" width="140" height="10" rx="4" fill="color-mix(in srgb, var(--volt) 8%, transparent)" stroke="color-mix(in srgb, var(--volt) 15%, transparent)" />
        <rect x="35" y="125" width="6" height="25" rx="3" fill="color-mix(in srgb, var(--volt) 8%, transparent)" />
        <rect x="159" y="125" width="6" height="25" rx="3" fill="color-mix(in srgb, var(--volt) 8%, transparent)" />
        <ellipse cx="100" cy="110" rx="12" ry="12" fill="color-mix(in srgb, var(--volt) 12%, transparent)" stroke="color-mix(in srgb, var(--volt) 25%, transparent)" />
        <line x1="100" y1="122" x2="100" y2="158" strokeWidth="3" />
        <line x1="100" y1="135" x2="68" y2="90" strokeWidth="3" />
        <line x1="100" y1="135" x2="132" y2="90" strokeWidth="3" />
        <line x1="50" y1="88" x2="150" y2="88" strokeWidth="4" stroke="color-mix(in srgb, var(--volt) 30%, transparent)" />
        <rect x="48" y="80" width="8" height="16" rx="2" fill="color-mix(in srgb, var(--volt) 20%, transparent)" />
        <rect x="144" y="80" width="8" height="16" rx="2" fill="color-mix(in srgb, var(--volt) 20%, transparent)" />
        <line x1="100" y1="158" x2="82" y2="175" strokeWidth="3" />
        <line x1="100" y1="158" x2="118" y2="175" strokeWidth="3" />
        <line x1="82" y1="175" x2="78" y2="195" strokeWidth="2.5" />
        <line x1="118" y1="175" x2="122" y2="195" strokeWidth="2.5" />
      </g>
    ),
  },
  row: {
    grad: ["#001018", "#001a28", "#000d12"],
    accent: PALETTE.blue,
    svg: (
      <g fill="none" stroke="rgba(10,132,255,0.2)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="115" cy="85" rx="11" ry="11" fill="rgba(10,132,255,0.1)" stroke="rgba(10,132,255,0.3)" />
        <line x1="115" y1="96" x2="85" y2="130" strokeWidth="3.5" />
        <line x1="92" y1="112" x2="72" y2="100" strokeWidth="3" />
        <line x1="92" y1="112" x2="140" y2="145" strokeWidth="3" />
        <line x1="42" y1="98" x2="80" y2="115" strokeWidth="4" stroke="rgba(10,132,255,0.3)" />
        <rect x="36" y="92" width="10" height="12" rx="2" fill="rgba(10,132,255,0.2)" transform="rotate(-25 36 92)" />
        <line x1="85" y1="130" x2="78" y2="170" strokeWidth="3" />
        <line x1="85" y1="130" x2="100" y2="165" strokeWidth="3" />
        <line x1="78" y1="170" x2="72" y2="195" strokeWidth="2.5" />
        <line x1="100" y1="165" x2="105" y2="195" strokeWidth="2.5" />
        <line x1="40" y1="197" x2="160" y2="197" strokeWidth="1.5" stroke="rgba(10,132,255,0.12)" />
      </g>
    ),
  },
  squat: {
    grad: ["#160018", "#1e0022", "#0d000f"],
    accent: "#BF5AF2",
    svg: (
      <g fill="none" stroke="rgba(191,90,242,0.2)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="100" cy="68" rx="11" ry="11" fill="rgba(191,90,242,0.1)" stroke="rgba(191,90,242,0.3)" />
        <line x1="52" y1="88" x2="148" y2="88" strokeWidth="4" stroke="rgba(191,90,242,0.3)" />
        <rect x="46" y="80" width="9" height="16" rx="2" fill="rgba(191,90,242,0.2)" />
        <rect x="145" y="80" width="9" height="16" rx="2" fill="rgba(191,90,242,0.2)" />
        <line x1="100" y1="79" x2="100" y2="128" strokeWidth="3.5" />
        <line x1="100" y1="100" x2="70" y2="90" strokeWidth="2.5" />
        <line x1="100" y1="100" x2="130" y2="90" strokeWidth="2.5" />
        <line x1="100" y1="128" x2="68" y2="155" strokeWidth="3.5" />
        <line x1="100" y1="128" x2="132" y2="155" strokeWidth="3.5" />
        <line x1="68" y1="155" x2="62" y2="195" strokeWidth="3" />
        <line x1="132" y1="155" x2="138" y2="195" strokeWidth="3" />
        <line x1="55" y1="195" x2="72" y2="195" strokeWidth="2.5" />
        <line x1="128" y1="195" x2="145" y2="195" strokeWidth="2.5" />
        <line x1="40" y1="198" x2="160" y2="198" strokeWidth="1.5" stroke="rgba(191,90,242,0.12)" />
      </g>
    ),
  },
  pullup: {
    grad: ["#001a08", "#002810", "#000d04"],
    accent: PALETTE.green,
    svg: (
      <g fill="none" stroke="rgba(48,209,88,0.18)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <line x1="45" y1="50" x2="155" y2="50" strokeWidth="5" stroke="rgba(48,209,88,0.3)" />
        <line x1="45" y1="40" x2="45" y2="60" strokeWidth="3" stroke="rgba(48,209,88,0.2)" />
        <line x1="155" y1="40" x2="155" y2="60" strokeWidth="3" stroke="rgba(48,209,88,0.2)" />
        <ellipse cx="100" cy="72" rx="11" ry="11" fill="rgba(48,209,88,0.1)" stroke="rgba(48,209,88,0.3)" />
        <line x1="100" y1="61" x2="74" y2="51" strokeWidth="2.5" />
        <line x1="100" y1="61" x2="126" y2="51" strokeWidth="2.5" />
        <line x1="100" y1="83" x2="100" y2="138" strokeWidth="3.5" />
        <line x1="100" y1="138" x2="88" y2="168" strokeWidth="3" />
        <line x1="100" y1="138" x2="112" y2="168" strokeWidth="3" />
        <line x1="88" y1="168" x2="84" y2="195" strokeWidth="2.5" />
        <line x1="112" y1="168" x2="116" y2="195" strokeWidth="2.5" />
      </g>
    ),
  },
  ohp: {
    grad: ["#150a00", "#1e1000", "#0d0700"],
    accent: PALETTE.orange,
    svg: (
      <g fill="none" stroke="rgba(255,159,10,0.18)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="100" cy="68" rx="11" ry="11" fill="rgba(255,159,10,0.1)" stroke="rgba(255,159,10,0.3)" />
        <line x1="100" y1="79" x2="72" y2="55" strokeWidth="3" />
        <line x1="100" y1="79" x2="128" y2="55" strokeWidth="3" />
        <line x1="52" y1="52" x2="148" y2="52" strokeWidth="4" stroke="rgba(255,159,10,0.3)" />
        <rect x="46" y="44" width="9" height="16" rx="2" fill="rgba(255,159,10,0.2)" />
        <rect x="145" y="44" width="9" height="16" rx="2" fill="rgba(255,159,10,0.2)" />
        <line x1="100" y1="79" x2="100" y2="145" strokeWidth="3.5" />
        <line x1="100" y1="145" x2="85" y2="195" strokeWidth="3" />
        <line x1="100" y1="145" x2="115" y2="195" strokeWidth="3" />
        <line x1="78" y1="195" x2="92" y2="195" strokeWidth="2.5" />
        <line x1="108" y1="195" x2="122" y2="195" strokeWidth="2.5" />
        <line x1="40" y1="198" x2="160" y2="198" strokeWidth="1.5" stroke="rgba(255,159,10,0.12)" />
      </g>
    ),
  },
};

export function Silhouette({ type }: { type: SilType }) {
  const cfg = CONFIGS[type] || CONFIGS.bench;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div style={{
        position: "absolute", inset: 0,
        background: `radial-gradient(ellipse at 60% 40%, ${cfg.grad[1]} 0%, ${cfg.grad[0]} 50%, ${cfg.grad[2]} 100%)`,
      }} />
      <svg style={{ position: "absolute", inset: 0, opacity: 0.06 }} width="100%" height="100%">
        <defs>
          <pattern id={`g-${type}`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0L0 0 0 20" fill="none" stroke={cfg.accent} strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#g-${type})`} />
      </svg>
      <svg style={{ position: "absolute", inset: 0 }} width="100%" height="100%" viewBox="0 0 200 220" preserveAspectRatio="xMidYMid meet">
        {cfg.svg}
      </svg>
      <div style={{
        position: "absolute", inset: 0,
        background: "linear-gradient(180deg, transparent 30%, rgba(9,9,9,0.85) 100%)",
      }} />
    </div>
  );
}
