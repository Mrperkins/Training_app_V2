/**
 * VOLT design system primitives — shared across athlete & coach screens.
 *
 * Source of truth for colors, icon paths, and the small primitive
 * components from `volt-snapshot-v2.jsx`. Other screens import from here
 * to keep the look identical without duplicating SVG/path data.
 *
 * NOTE: Inline-style pattern is preserved deliberately (`style={{ ... }}`
 * with `C.*` tokens). This makes the snapshot logic 1:1 with the Claude
 * mockup and avoids Tailwind class drift.
 */
import { type CSSProperties, type ReactNode } from "react";

// ── Color tokens. These resolve to the CSS custom properties defined in
//    `client/src/index.css`. Using `var(--*)` here keeps a single source of
//    truth — themers can rebrand by editing one file. The hex literals at
//    the bottom of this module document the canonical palette for tooling
//    (Storybook, Figma sync, etc.) but are not consumed at runtime.
//
//    Special case: a handful of computed styles below need numeric channels
//    (e.g. for `${color}22` opacity tints). Those resolve via `RAW`.
export const C = {
  void: "var(--void)",
  ink: "var(--ink)",
  ink2: "var(--ink-2)",
  ink3: "var(--ink-3)",
  ink4: "var(--ink-4)",
  ink5: "var(--ink-5)",
  seam: "var(--seam)",
  seamB: "var(--seam-b)",

  volt: "var(--volt)",
  voltMid: "var(--volt-mid)",
  voltDeep: "var(--volt-deep)",
  voltFog: "var(--volt-fog)",

  t1: "var(--t1)",
  t2: "var(--t2)",
  t3: "var(--t3)",
  t4: "var(--t4)",
  t5: "var(--t5)",

  emerald: "var(--emerald)",
  emeraldD: "var(--emerald-dim)",
  amber: "var(--amber)",
  amberD: "var(--amber-dim)",
  crimson: "var(--crimson)",
  crimsonD: "var(--crimson-dim)",
  sapphire: "var(--sapphire)",
  sapphireD: "var(--sapphire-dim)",
  orchid: "var(--orchid)",
  orchidD: "var(--orchid-dim)",
} as const;

/**
 * Build a translucent tint of a CSS-var color. Works because `color-mix` is
 * well-supported (Safari 16.4+, Chrome 111+, Firefox 113+) — every browser
 * the rest of the app already targets. This replaces the old
 * `${hex}22`-style opacity-suffix trick which only works on raw hex strings.
 *
 * @param color  any CSS color reference (typically `C.volt`, `var(--…)`, etc.)
 * @param pct    alpha percentage (0-100)
 */
export const tint = (color: string, pct: number) =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// ── SVG icon paths (24×24 viewbox, stroke-only) ───────────────────────
export const PATHS: Record<string, string> = {
  bolt: "M13 2L4.5 13H11L9 22L19.5 9H13Z",
  fire: "M12 2C12 2 7 7.5 7 12a5 5 0 0010 0C17 7.5 12 2 12 2zM9.5 15.5c-.3-1.5.5-3 1.5-4 .7 1.2 1.4 2.5 1 4a2 2 0 01-2.5 0z",
  trophy: "M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M12 17v5M6 4h12v9a6 6 0 01-12 0z",
  heart: "M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z",
  moon: "M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z",
  activity: "M22 12h-4l-3 9L9 3l-3 9H2",
  scale: "M12 3a9 9 0 100 18A9 9 0 0012 3zM8 12h8",
  bar: "M18 20V10M12 20V4M6 20v-6",
  trend: "M23 6L13.5 15.5l-5-5L1 18M17 6h6v6",
  cpu: "M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6v6H9z",
  pencil: "M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z",
  check: "M20 6L9 17l-5-5",
  close: "M18 6L6 18M6 6l12 12",
  plus: "M12 5v14M5 12h14",
  chevD: "M6 9l6 6 6-6",
  chevR: "M9 18l6-6-6-6",
  refresh: "M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15",
  arrow: "M5 12h14M12 5l7 7-7 7",
  drop: "M12 2.69l5.66 5.66a8 8 0 11-11.31 0L12 2.69z",
  ruler: "M21 6H3M21 12H3M21 18H3",
  person: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z",
  grip: "M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01",
  menu: "M3 6h18M3 12h18M3 18h18",
  logout: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
};

export type IconName = keyof typeof PATHS | string;

export const Ic = ({
  n, sz = 16, col = C.t4, sx = {},
}: { n: IconName; sz?: number; col?: string; sx?: CSSProperties }) => (
  <svg
    width={sz} height={sz} viewBox="0 0 24 24" fill="none"
    stroke={col} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"
    style={{ display: "block", flexShrink: 0, ...sx }}
  >
    <path d={PATHS[n] || ""} />
  </svg>
);

// ── Primitives ────────────────────────────────────────────────────────
export const Label = ({
  children, color = C.t4, style,
}: { children: ReactNode; color?: string; style?: CSSProperties }) => (
  <div style={{
    color, fontSize: 9, fontWeight: 600, letterSpacing: 2.5,
    textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
    lineHeight: 1, ...style,
  }}>{children}</div>
);

export const Num = ({
  children, size = 32, color = C.t1, unit, unitSize,
}: { children: ReactNode; size?: number; color?: string; unit?: string; unitSize?: number }) => (
  <div style={{ display: "flex", alignItems: "baseline", gap: 4, lineHeight: 1 }}>
    <span style={{ color, fontFamily: "'Rajdhani',sans-serif", fontSize: size, fontWeight: 700, letterSpacing: -0.5 }}>{children}</span>
    {unit && <span style={{ color: C.t4, fontFamily: "'DM Sans',sans-serif", fontSize: unitSize || size * 0.45, fontWeight: 500 }}>{unit}</span>}
  </div>
);

export const Delta = ({
  val, invert = false, size = 11,
}: { val: number; invert?: boolean; size?: number }) => {
  const isPositive = val > 0;
  const good = invert ? !isPositive : isPositive;
  const col = val === 0 ? C.t4 : good ? C.emerald : C.crimson;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
      <div style={{
        width: 12, height: 12, borderRadius: 2,
        background: tint(col, 13),
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <svg width={7} height={7} viewBox="0 0 7 7" fill={col}>
          <path d={good ? "M3.5 1L6.5 6H.5L3.5 1z" : "M3.5 6L.5 1H6.5L3.5 6z"} />
        </svg>
      </div>
      <span style={{ color: col, fontSize: size, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
        {isPositive ? "+" : ""}{typeof val === "number" ? val.toFixed(1) : val}
      </span>
    </div>
  );
};

export const Rule = ({ color = C.seam, my = 0 }: { color?: string; my?: number }) => (
  <div style={{ height: 1, background: color, margin: `${my}px 0`, flexShrink: 0 }} />
);

export const Arc = ({
  pct, size, stroke = 5, color, trackColor = C.seam, glow = false, children,
}: {
  pct: number; size: number; stroke?: number; color: string;
  trackColor?: string; glow?: boolean; children?: ReactNode;
}) => {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ * Math.min(1, Math.max(0, pct));
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}
        style={{ transform: "rotate(-90deg)", position: "absolute", inset: 0 }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ - dash}
          style={{ filter: glow ? `drop-shadow(0 0 6px ${color})` : "none", transition: "stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {children}
      </div>
    </div>
  );
};

export const ThinBar = ({
  pct, color, h = 2, track = C.seam, radius = 1,
}: { pct: number; color: string; h?: number; track?: string; radius?: number }) => (
  <div style={{ height: h, background: track, borderRadius: radius, overflow: "hidden", flexShrink: 0 }}>
    <div style={{
      height: "100%",
      width: `${Math.min(100, Math.max(0, pct * 100))}%`,
      background: color, borderRadius: radius,
      transition: "width 1.2s cubic-bezier(.4,0,.2,1)",
      boxShadow: `0 0 8px ${tint(color, 38)}`,
    }} />
  </div>
);

/** Three-dot loading indicator. Replaces spinners per VOLT system rules. */
export const Dots = ({ color = C.volt, size = 6 }: { color?: string; size?: number }) => (
  <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
    {[0, 1, 2].map(i => (
      <span key={i} style={{
        width: size, height: size, borderRadius: "50%",
        background: color,
        animation: `volt-dot 1.2s ease-in-out ${i * 0.16}s infinite`,
      }} />
    ))}
  </div>
);
