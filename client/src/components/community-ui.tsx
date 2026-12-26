// Shared building blocks for the community screens (Battle buddies, Train
// With channels, Creator studio). Styled from the skin tokens so they follow
// whichever look the athlete (or their coach's app) uses.
import type { CSSProperties, ReactNode } from "react";
import { C, tint } from "@/lib/volt";

export function Page({ children, testId, wide }: { children: ReactNode; testId?: string; wide?: boolean }) {
  return (
    <div data-testid={testId} style={{ maxWidth: wide ? 960 : 640, margin: "0 auto", padding: "20px 16px 110px", display: "grid", gap: 14 }}>
      {children}
    </div>
  );
}

export function Kicker({ children, color, style }: { children: ReactNode; color?: string; style?: CSSProperties }) {
  return <div style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 10.5, letterSpacing: "0.18em", textTransform: "uppercase", color: color ?? C.t3, ...style }}>{children}</div>;
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <h1 style={{ margin: 0, fontFamily: "var(--font-display, var(--font-sans))", fontWeight: "var(--font-display-weight, 700)" as any, textTransform: "var(--display-case, none)" as any, fontSize: 34, lineHeight: 0.98, letterSpacing: "-0.025em", color: C.t1, textWrap: "balance" as any }}>{children}</h1>
      {sub && <p style={{ margin: 0, fontFamily: "var(--font-serif, inherit)", fontWeight: 400, letterSpacing: 0, fontStyle: "italic", fontSize: 16, lineHeight: 1.5, color: C.t2, maxWidth: 520 }}>{sub}</p>}
    </div>
  );
}

export function Card({ children, style, testId, accent }: { children: ReactNode; style?: CSSProperties; testId?: string; accent?: string }) {
  return (
    <div data-testid={testId} style={{
      background: accent ? `linear-gradient(160deg, ${tint(accent, 10)}, ${C.ink2} 60%)` : C.ink2,
      border: `1px solid ${accent ? tint(accent, 30) : C.seam}`, borderRadius: 20, padding: 18, ...style,
    }}>{children}</div>
  );
}

export function Btn({ children, onClick, primary, disabled, testId, style, small, type = "button" }: {
  children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; testId?: string; style?: CSSProperties; small?: boolean; type?: "button" | "submit";
}) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} style={{
      minHeight: small ? 38 : 52, padding: small ? "0 14px" : "0 22px", borderRadius: small ? 12 : 16, cursor: disabled ? "default" : "pointer",
      border: primary ? "none" : `1px solid ${C.seamB}`, background: primary ? "var(--cta, var(--volt))" : "transparent",
      color: primary ? "var(--on-cta, var(--on-volt))" : C.t1, fontWeight: primary ? 700 : 600, fontSize: small ? 12.5 : 14.5, letterSpacing: primary ? "0.01em" : 0, opacity: disabled ? 0.5 : 1,
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, whiteSpace: "nowrap", ...style,
    }}>{children}</button>
  );
}

export function Pill({ children, color }: { children: ReactNode; color?: string }) {
  const c = color ?? C.t2;
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 9px", borderRadius: 999, fontSize: 11, fontWeight: 600, color: c, background: tint(c, 12), border: `1px solid ${tint(c, 28)}`, whiteSpace: "nowrap" }}>{children}</span>;
}

export function Avatar({ name, src, size = 40, ring }: { name: string; src?: string | null; size?: number; ring?: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return src ? (
    <img src={src} alt="" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: `1px solid ${ring ?? C.seam}`, flexShrink: 0 }} />
  ) : (
    <div aria-hidden="true" style={{ width: size, height: size, borderRadius: "50%", background: C.ink4, border: `1px solid ${ring ?? C.seam}`, display: "grid", placeItems: "center", fontSize: size * 0.34, fontWeight: 700, color: C.t2, flexShrink: 0 }}>{initials || "?"}</div>
  );
}

export function Bar({ pct, color }: { pct: number; color?: string }) {
  return (
    <div style={{ height: 6, borderRadius: 3, background: C.ink4, overflow: "hidden" }} role="presentation">
      <div style={{ height: "100%", width: `${Math.max(0, Math.min(100, pct))}%`, background: color ?? C.volt, borderRadius: 3, transition: "width .8s cubic-bezier(.2,.8,.2,1)" }} />
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; testId?: string }) {
  return (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, cursor: "pointer" }}>
      <span style={{ display: "grid", gap: 3 }}>
        <span style={{ fontSize: 14, color: C.t1, fontWeight: 500 }}>{label}</span>
        {hint && <span style={{ fontSize: 12.5, color: C.t3, lineHeight: 1.4 }}>{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId}
        style={{ width: 44, height: 26, accentColor: "var(--volt)", flexShrink: 0, cursor: "pointer" }} />
    </label>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ fontSize: 12.5, fontWeight: 600, color: C.t2 }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 12, color: C.t3 }}>{hint}</span>}
    </label>
  );
}

export const inputStyle: CSSProperties = {
  width: "100%", minHeight: 44, padding: "10px 12px", borderRadius: 10, border: `1px solid ${C.seamB}`,
  background: C.ink, color: C.t1, fontSize: 14, fontFamily: "inherit",
};

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card style={{ textAlign: "center", padding: "28px 18px" }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.t1 }}>{title}</div>
      <div style={{ fontSize: 13.5, color: C.t2, marginTop: 6, lineHeight: 1.5 }}>{body}</div>
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </Card>
  );
}

export function timeAgo(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/** Training photography for creators who haven't uploaded their own yet. */
const STOCK = ["/img/train/back-squat.jpg", "/img/train/deadlift.jpg"];
export function photoFor(seed: number | string, own?: string | null): string {
  if (own) return own;
  const n = typeof seed === "number" ? seed : [...seed].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return STOCK[Math.abs(n) % STOCK.length];
}

/** Heavy display line used for names and headlines in the Signature look. */
export const displayType = (size: number): CSSProperties => ({
  fontFamily: "var(--font-display, var(--font-sans))", fontWeight: "var(--font-display-weight, 800)" as any,
  textTransform: "var(--display-case, none)" as any, fontSize: size, lineHeight: 0.95, letterSpacing: "-0.025em", color: C.t1, margin: 0,
});
export const serifLine = (size = 16): CSSProperties => ({ fontFamily: "var(--font-serif, inherit)", fontStyle: "italic", fontSize: size, lineHeight: 1.45, color: C.t2, margin: 0 });
