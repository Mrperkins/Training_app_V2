// Aithos design-system atoms — from the claude.ai/design handoff
// (project/redesign shared.jsx + per-direction atom sets). Every atom is
// styled exclusively through the direction CSS vars set by applySkin(),
// so all three directions (and both modes) flow through this one kit.
import type { CSSProperties, ReactNode } from "react";

const V = {
  bg: "var(--ink)",
  surface: "var(--ink-2)",
  surface2: "var(--ink-3)",
  line: "var(--seam)",
  chip: "var(--chip, var(--ink-4))",
  t1: "var(--t1)",
  t2: "var(--t2)",
  t3: "var(--t3)",
  accent: "var(--volt)",
  onAccent: "var(--on-volt, #fff)",
  pos: "var(--emerald)",
  warn: "var(--amber)",
  alert: "var(--crimson)",
  body: "var(--font-sans)",
  display: "var(--font-display)",
  data: "var(--font-data, ui-monospace, monospace)",
};
export { V as AV };

export function APanel({ pad = 16, style, children, testId }: {
  pad?: number; style?: CSSProperties; children: ReactNode; testId?: string;
}) {
  return (
    <div data-testid={testId} style={{
      background: V.surface, borderRadius: 14,
      border: `1px solid ${V.line}`, padding: pad, ...style,
    }}>{children}</div>
  );
}

export function ALabel({ children, mt = 0, style }: { children: ReactNode; mt?: number; style?: CSSProperties }) {
  return (
    <div style={{
      fontFamily: V.data, fontSize: 10, letterSpacing: "0.12em",
      color: V.t3, textTransform: "uppercase", fontWeight: 500, marginTop: mt, ...style,
    }}>{children}</div>
  );
}

export function AMetric({ value, unit, label, delta, big = 24, testId }: {
  value: string | number; unit?: string; label: string; delta?: string | null; big?: number; testId?: string;
}) {
  const d = delta ?? "";
  const deltaColor = d.startsWith("+") ? V.pos : d.startsWith("-") || d.startsWith("−") ? V.alert : V.t3;
  return (
    <div data-testid={testId}>
      <ALabel>{label}</ALabel>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginTop: 6 }}>
        <span style={{ fontFamily: V.data, fontWeight: 500, fontSize: big, color: V.t1, lineHeight: 1, letterSpacing: "-0.02em" }}>{value}</span>
        {unit && <span style={{ fontFamily: V.data, fontSize: 11, color: V.t3 }}>{unit}</span>}
        {d && <span style={{ marginLeft: "auto", fontFamily: V.data, fontSize: 11, color: deltaColor }}>{d}</span>}
      </div>
    </div>
  );
}

export function ARing({ value, size = 108, stroke = 5, label, testId }: {
  value: number | null; size?: number; stroke?: number; label?: string | null; testId?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div data-testid={testId} style={{ position: "relative", width: size, height: size, flex: `0 0 ${size}px` }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={V.chip} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={V.accent} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.4,0,0.2,1)" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontFamily: V.data, fontSize: size * 0.28, fontWeight: 500, color: V.t1, lineHeight: 1, letterSpacing: "-0.02em" }}>
          {value == null ? "—" : Math.round(value)}
        </span>
        {label && <span style={{ fontFamily: V.data, fontSize: 10, color: V.t3, letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 4 }}>{label}</span>}
      </div>
    </div>
  );
}

/** Page header: kicker line, display-font title, sub copy. */
export function AHeader({ kicker, title, sub }: { kicker: string; title: ReactNode; sub?: string | null }) {
  return (
    <div style={{ padding: "18px 22px 16px" }}>
      <ALabel>{kicker}</ALabel>
      <h1 style={{
        fontFamily: V.display,
        fontStyle: "var(--font-display-style, normal)" as CSSProperties["fontStyle"],
        fontWeight: "var(--font-display-weight, 500)" as CSSProperties["fontWeight"],
        fontSize: 26, color: V.t1, margin: "8px 0 0", letterSpacing: "-0.01em", lineHeight: 1.15,
      }}>{title}</h1>
      {sub && <p style={{ fontFamily: V.body, fontSize: 13, color: V.t2, margin: "6px 0 0", lineHeight: 1.5 }}>{sub}</p>}
    </div>
  );
}

/** 7-cell bar row (weekly load / recovery trend). */
export function AWeekBars({ values, labels, height = 54 }: { values: (number | null)[]; labels: string[]; height?: number }) {
  const max = Math.max(1, ...values.map(v => v ?? 0));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: height + 18 }}>
      {values.map((v, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}>
          <div style={{
            width: "100%", height: Math.max(3, ((v ?? 0) / max) * height),
            background: i === values.length - 1 ? V.accent : V.chip, borderRadius: 2,
          }} />
          <span style={{ fontFamily: V.data, fontSize: 9, color: V.t3 }}>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** Tab-bar icons from the handoff shared.jsx set. */
export function AIcon({ name, size = 18, color = "currentColor", stroke = 1.5 }: {
  name: "home" | "pulse" | "dumbbell" | "chart" | "plate" | "sparkle" | "arrow" | "user" | "bell" | "check" | "plus" | "timer" | "clipboard";
  size?: number; color?: string; stroke?: number;
}) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: stroke, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "home": return <svg {...p}><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-7h-6v7H4a1 1 0 01-1-1v-9z"/></svg>;
    case "pulse": return <svg {...p}><path d="M3 12h4l2-6 4 12 2-6h6"/></svg>;
    case "dumbbell": return <svg {...p}><path d="M3 10v4M21 10v4M6 7v10M18 7v10M6 12h12"/></svg>;
    case "chart": return <svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>;
    case "plate": return <svg {...p}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/></svg>;
    case "sparkle": return <svg {...p}><path d="M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3z"/></svg>;
    case "arrow": return <svg {...p}><path d="M5 12h14M13 6l6 6-6 6"/></svg>;
    case "user": return <svg {...p}><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>;
    case "bell": return <svg {...p}><path d="M6 16V10a6 6 0 0112 0v6l2 2H4l2-2z"/><path d="M10 21h4"/></svg>;
    case "check": return <svg {...p}><path d="M4 12l5 5L20 6"/></svg>;
    case "plus": return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
    case "timer": return <svg {...p}><circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6"/></svg>;
    case "clipboard": return <svg {...p}><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/></svg>;
    default: return null;
  }
}

/** Primary/secondary action row used at the foot of a media panel. */
export function ASplitActions({ secondaryLabel, onSecondary, primaryLabel, onPrimary, primaryTestId }: {
  secondaryLabel?: string; onSecondary?: () => void; primaryLabel: string; onPrimary: () => void; primaryTestId?: string;
}) {
  return (
    <div style={{ display: "flex", borderTop: `1px solid ${V.line}` }}>
      {secondaryLabel && (
        <button onClick={onSecondary} style={{
          flex: 1, padding: "14px 0", background: "transparent", border: "none", cursor: "pointer",
          color: V.t2, fontFamily: V.body, fontSize: 13, fontWeight: 500, borderRight: `1px solid ${V.line}`,
        }}>{secondaryLabel}</button>
      )}
      <button data-testid={primaryTestId} onClick={onPrimary} style={{
        flex: 2, padding: "14px 0", background: V.t1, color: V.bg, cursor: "pointer",
        fontFamily: V.body, fontSize: 13, fontWeight: 500, border: "none",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
      }}>
        {primaryLabel} <AIcon name="arrow" size={14} color={V.bg} />
      </button>
    </div>
  );
}
