/**
 * client/src/pages/landing.tsx
 *
 * Page: Landing. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import iphoneMockupSrc from "@assets/iphone_mockup.png";

const useScrollY = () => {
  const [y, setY] = useState(0);
  useEffect(() => {
    const fn = () => setY(window.scrollY);
    window.addEventListener("scroll", fn, { passive: true });
    return () => window.removeEventListener("scroll", fn);
  }, []);
  return y;
};

const useInView = (threshold = 0.1) => {
  const ref = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) setVis(true); }, { threshold });
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, vis] as const;
};

const Reveal = ({ children, delay = 0, sx = {} }: { children: React.ReactNode; delay?: number; sx?: React.CSSProperties }) => {
  const [ref, vis] = useInView();
  return (
    <div ref={ref} style={{
      opacity: vis ? 1 : 0,
      transform: vis ? "translateY(0)" : "translateY(24px)",
      transition: `opacity .75s ${delay}s cubic-bezier(.4,0,.2,1), transform .75s ${delay}s cubic-bezier(.4,0,.2,1)`,
      ...sx,
    }}>{children}</div>
  );
};

const Ic = ({ d, w = 16, h = 16, col = "#fff", sw = 1.6, fill = "none" }: { d: string; w?: number; h?: number; col?: string; sw?: number; fill?: string }) => (
  <svg width={w} height={h} viewBox="0 0 24 24" fill={fill} stroke={col}
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round"
    style={{ display: "block", flexShrink: 0 }}>
    <path d={d} />
  </svg>
);

const BOLT  = "M13 2L4.5 13H11L9 22L19.5 9H13Z";
const CHK   = "M20 6L9 17l-5-5";
const CHEVD = "M6 9l6 6 6-6";
const CHEVR = "M9 18l6-6-6-6";
const CHEVL = "M15 18l-6-6 6-6";

// Build a responsive `srcSet` for an Unsplash URL by swapping `w=` (and `h=`
// proportionally if present) for each provided width. Returns undefined when
// the URL does not contain a `w=` parameter so callers can fall back safely.
const unsplashSrcSet = (url: string, widths: number[]) => {
  const wMatch = url.match(/[?&]w=(\d+)/);
  if (!wMatch) return undefined;
  const baseW = parseInt(wMatch[1], 10);
  const hMatch = url.match(/[?&]h=(\d+)/);
  const baseH = hMatch ? parseInt(hMatch[1], 10) : 0;
  return widths
    .map(w => {
      let u = url.replace(/([?&])w=\d+/, `$1w=${w}`);
      if (baseH) {
        const h = Math.round((w / baseW) * baseH);
        u = u.replace(/([?&])h=\d+/, `$1h=${h}`);
      }
      return `${u} ${w}w`;
    })
    .join(", ");
};

// Replace just the width in an Unsplash URL (and scale height proportionally)
// to produce a smaller default `src` for responsive images.
const unsplashAtWidth = (url: string, width: number) => {
  const wMatch = url.match(/[?&]w=(\d+)/);
  if (!wMatch) return url;
  const baseW = parseInt(wMatch[1], 10);
  const hMatch = url.match(/[?&]h=(\d+)/);
  let u = url.replace(/([?&])w=\d+/, `$1w=${width}`);
  if (hMatch) {
    const baseH = parseInt(hMatch[1], 10);
    const h = Math.round((width / baseW) * baseH);
    u = u.replace(/([?&])h=\d+/, `$1h=${h}`);
  }
  return u;
};

// Phone dimensions match the iPhone mockup PNG aspect ratio (768 x 1408 source)
const PHONE_W = 240;
const PHONE_H = Math.round((PHONE_W * 1408) / 768); // 440

// Screen rectangle, measured from the source PNG, expressed as % of container.
// A small safety margin is baked in so the content rect sits cleanly inside the
// physical bezel curve. Since the content is wrapped in `overflow:hidden` with a
// matching border-radius, no content corner can ever poke past the screen.
const SCREEN_INSET_L = 16.6;  // measured 16.02
const SCREEN_INSET_R = 17.6;  // measured 17.06
const SCREEN_INSET_T = 11.2;  // measured 10.72
const SCREEN_INSET_B = 8.6;   // measured 8.03
const SCREEN_RADIUS  = 14;    // px in 240-wide phone (~6% of width)

const Phone = ({ children, style: sx = {} }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <div style={{ width: PHONE_W, height: PHONE_H, flexShrink: 0, position: "relative", ...sx }}>
    {/* Layer 1: photorealistic iPhone chrome (bezel + body), transparent outside the device */}
    <img
      src={iphoneMockupSrc}
      alt=""
      draggable={false}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        display: "block",
        pointerEvents: "none",
        userSelect: "none",
        zIndex: 1,
      }}
    />
    {/* Layer 2: screen content, clipped to the rounded screen shape */}
    <div
      style={{
        position: "absolute",
        left:   `${SCREEN_INSET_L}%`,
        right:  `${SCREEN_INSET_R}%`,
        top:    `${SCREEN_INSET_T}%`,
        bottom: `${SCREEN_INSET_B}%`,
        borderRadius: SCREEN_RADIUS,
        overflow: "hidden",
        background: "#080808",
        zIndex: 2,
      }}
    >
      {/* Status bar overlay */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 30, zIndex: 30, display: "flex", alignItems: "flex-end", justifyContent: "space-between", padding: "0 14px 5px", background: "linear-gradient(to bottom, rgba(8,8,8,0.97) 55%, transparent)" }}>
        <span style={{ color: "#fff", fontSize: 10, fontWeight: 700, fontFamily: "-apple-system,sans-serif" }}>9:41</span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <svg width={13} height={9} viewBox="0 0 14 10">
            {[0, 1, 2, 3].map(i => <rect key={i} x={i * 3.6} y={10 - (i + 1) * 2.2} width={2.8} height={(i + 1) * 2.2} rx={0.7} fill={i < 3 ? "#fff" : "#555"} />)}
          </svg>
          <svg width={11} height={8} viewBox="0 0 12 9" fill="none">
            <path d="M6 7.5l.9-.9" stroke="#fff" strokeWidth={1.3} strokeLinecap="round" />
            <path d="M3.9 5.5a3 3 0 014.2 0" stroke="#fff" strokeWidth={1.3} strokeLinecap="round" opacity={.7} />
            <path d="M2 3.5A5.4 5.4 0 0110 3.5" stroke="#fff" strokeWidth={1.3} strokeLinecap="round" opacity={.4} />
          </svg>
          <div style={{ width: 16, height: 8, borderRadius: 2, border: "1.5px solid rgba(255,255,255,0.26)", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", left: 1, top: 1, bottom: 1, width: "70%", background: "#C8FF00", borderRadius: 1 }} />
          </div>
        </div>
      </div>
      {/* Dashboard content fills the screen */}
      <div style={{ position: "absolute", inset: 0 }}>{children}</div>
    </div>
    {/* Layer 3: dynamic island drawn on top of everything for the modern look.
        Sits *inside* the screen area, just below the screen top edge. */}
    <div
      style={{
        position: "absolute",
        top: "13%",
        left: "50%",
        transform: "translateX(-50%)",
        width: 64,
        height: 18,
        background: "#000",
        borderRadius: 9,
        zIndex: 40,
        boxShadow: "inset 0 0 0 0.5px rgba(35,35,38,0.9), 0 1px 1px rgba(0,0,0,0.6)",
      }}
    >
      <div style={{ position: "absolute", top: "50%", right: 6, transform: "translateY(-50%)", width: 5, height: 5, borderRadius: "50%", background: "radial-gradient(circle at 35% 30%, #1a1a1d 0%, #050506 70%)" }} />
    </div>
  </div>
);

const BotNav = ({ items, active }: { items: { id: string; icon: string; label: string }[]; active: string }) => (
  <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, background: "rgba(6,6,6,0.97)", backdropFilter: "blur(10px)", borderTop: "1px solid #191919", display: "flex", padding: "5px 0 7px", zIndex: 20 }}>
    {items.map(({ id, icon, label }) => (
      <div key={id} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 1.5, padding: "0 1px", overflow: "hidden" }}>
        <svg viewBox="0 0 24 24" width={17} height={17} fill="none" stroke={active === id ? "#C8FF00" : "#3a3a3a"} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
        <span style={{ fontSize: 4.8, letterSpacing: .15, lineHeight: 1, color: active === id ? "#C8FF00" : "#3a3a3a", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase", fontWeight: active === id ? 700 : 500, whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden", textOverflow: "clip" }}>{label}</span>
      </div>
    ))}
  </div>
);

const HOME_NAV = [
  { id: "home",  icon: "M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2zM9 22V12h6v10", label: "HOME" },
  { id: "ex",   icon: "M6.5 6.5h11M6.5 17.5h11M12 2v3M12 19v3M3 12h3M18 12h3",      label: "EXERCISES" },
  { id: "lib",  icon: "M4 19.5A2.5 2.5 0 016.5 17H20M4 19.5A2.5 2.5 0 014 17V5a2 2 0 012-2h14v14H6.5", label: "LIBRARY" },
  { id: "prog", icon: "M18 20V10M12 20V4M6 20v-6",                                   label: "PROGRESS" },
  { id: "prof", icon: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z", label: "PROFILE" },
];
const TRAINER_NAV = [
  { id: "center", icon: "M13 2L4.5 13H11L9 22L19.5 9H13Z",                            label: "CENTER" },
  { id: "roster", icon: "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 7a4 4 0 100 8 4 4 0 000-8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75", label: "ROSTER" },
  { id: "triage", icon: "M22 17H2a3 3 0 003-3V9a7 7 0 0114 0v5a3 3 0 003 3z",         label: "TRIAGE" },
  { id: "cast",   icon: "M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M14 12H3", label: "CAST" },
  { id: "form",   icon: "M18 20V10M12 20V4M6 20v-6",                                   label: "FORM" },
];

// ── Mockup primitives ────────────────────────────────────────────────
// Compact phone-screen header used by the athlete shells. Matches the
// hamburger-icon + VOLT wordmark + right-side action row in dashboard.tsx.
const PhoneTopBar = ({ rightVoltDot = true }: { rightVoltDot?: boolean }) => (
  <div style={{ padding: "6px 14px 4px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
      <div style={{ width: 24, height: 24, borderRadius: 5, border: "1.5px solid rgba(255,255,255,0.14)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth={1.8} strokeLinecap="round"><path d="M3 12h18M3 6h18M3 18h18" /></svg>
      </div>
      <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 3, color: "#fff" }}>VOLT</span>
    </div>
    <div style={{ display: "flex", gap: 5 }}>
      {["M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0020.5 15", "M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"].map((d, i) => (
        <div key={i} style={{ width: 24, height: 24, borderRadius: "50%", border: "1.5px solid rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={1.6} strokeLinecap="round"><path d={d} /></svg>
        </div>
      ))}
      {rightVoltDot && (
        <div style={{ width: 24, height: 24, borderRadius: "50%", border: "1.5px solid rgba(200,255,0,0.4)", background: "rgba(200,255,0,0.07)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="#C8FF00" strokeWidth={1.6} strokeLinecap="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z" /></svg>
        </div>
      )}
    </div>
  </div>
);

// ─────────────────────────────────────────────────────────────────────
// ATHLETE — HOME / DASHBOARD
// Mirrors dashboard.tsx: hamburger header, greeting + first-name display
// with volt underscore, recovery readiness chip, VOLT AI daily-read brief,
// "Up next" program card, and a stack of vital-stat rows.
// ─────────────────────────────────────────────────────────────────────
const ScHome = () => (
  <div style={{ height: "100%", background: "#080808", fontFamily: "'DM Sans',sans-serif", paddingTop: 44, position: "relative" }}>
    <PhoneTopBar />
    <div style={{ padding: "2px 14px 6px", display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
      <div>
        <div style={{ color: "#404040", fontSize: 7, letterSpacing: 2.5, textTransform: "uppercase" }}>MORNING · WED, APR 22</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, letterSpacing: -0.5, color: "#fff", lineHeight: 1, marginTop: 1 }}>
          Alex<span style={{ color: "#C8FF00" }}>_</span>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 4, background: "rgba(0,232,122,0.08)", border: "1px solid rgba(0,232,122,0.28)", borderRadius: 22, padding: "3px 8px" }}>
        <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#00E87A" }} />
        <span style={{ color: "#00E87A", fontSize: 7.5, fontWeight: 700, letterSpacing: 0.5 }}>READY · 84</span>
      </div>
    </div>
    <div style={{ margin: "0 12px 5px", background: "#0F0F0F", borderRadius: 9, border: "1px solid rgba(200,255,0,0.18)", padding: "8px 10px", position: "relative", overflow: "hidden" }}>
      <div style={{ height: 1.5, background: "linear-gradient(90deg,transparent,#C8FF00,transparent)", position: "absolute", top: 0, left: 0, right: 0 }} />
      <div style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
        <div style={{ width: 22, height: 22, borderRadius: 5, background: "rgba(200,255,0,0.09)", border: "1px solid rgba(200,255,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="#C8FF00" strokeWidth={1.6} strokeLinecap="round"><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6v6H9z" /></svg>
        </div>
        <div>
          <div style={{ color: "#C8FF00", fontSize: 6.5, letterSpacing: 2, textTransform: "uppercase", marginBottom: 3 }}>VOLT AI · DAILY READ</div>
          <div style={{ color: "#A0A0A0", fontSize: 9, lineHeight: 1.5 }}>Alex, HRV at 68ms — 10ms above baseline. Volume up 22%. Pull Day B is the right call today.</div>
          <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#C8FF00", marginTop: 4 }} />
        </div>
      </div>
    </div>
    <div style={{ margin: "0 12px 5px", background: "#0F0F0F", border: "1px solid #1E1E1E", borderRadius: 9, padding: "7px 10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
        <div style={{ width: 24, height: 24, borderRadius: 6, background: "rgba(200,255,0,0.09)", border: "1px solid rgba(200,255,0,0.18)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg viewBox="0 0 24 24" width={11} height={11} fill="#C8FF00"><path d="M13 2L4.5 13H11L9 22L19.5 9H13Z" /></svg>
        </div>
        <div>
          <div style={{ color: "#404040", fontSize: 6.5, letterSpacing: 2, textTransform: "uppercase" }}>UP NEXT · POWERBUILDING WK 3</div>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, color: "#fff" }}>Pull Day B</div>
        </div>
      </div>
      <div style={{ background: "#C8FF00", borderRadius: 6, padding: "5px 10px" }}>
        <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 10, fontWeight: 700, color: "#000", letterSpacing: 1 }}>START</span>
      </div>
    </div>
    {[
      { col: "#C8FF00", icon: "M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M12 17v5M6 4h12v9a6 6 0 01-12 0z", l: "VOLUME & PRS", v: "28.4K", u: "lbs" },
      { col: "#E83333", icon: "M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z", l: "BIOMETRICS", v: "68", u: "ms" },
      { col: "#3388FF", icon: "M3 12h18M3 6h18M3 18h18", l: "BODY", v: "182.0", u: "lbs" },
      { col: "#E8A000", icon: "M12 2.69l5.66 5.66a8 8 0 11-11.31 0L12 2.69z", l: "STREAK", v: "14", u: "d" },
    ].map((m, i, a) => (
      <div key={i} style={{ margin: `0 12px ${i < a.length - 1 ? 2 : 0}px`, background: "#0A0A0A", border: "1px solid #181818", borderRadius: i === 0 ? "7px 7px 3px 3px" : i === a.length - 1 ? "3px 3px 7px 7px" : "3px", padding: "7px 10px", display: "flex", alignItems: "center", gap: 7 }}>
        <div style={{ width: 2.5, height: 14, borderRadius: 2, background: m.col, flexShrink: 0 }} />
        <div style={{ width: 20, height: 20, borderRadius: 5, background: `${m.col}10`, border: `1px solid ${m.col}18`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke={m.col} strokeWidth={1.6} strokeLinecap="round"><path d={m.icon} /></svg>
        </div>
        <span style={{ flex: 1, color: "#404040", fontSize: 7, letterSpacing: 2, textTransform: "uppercase" }}>{m.l}</span>
        <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, color: m.col }}>{m.v}</span>
        <span style={{ color: "#282828", fontSize: 8 }}>{m.u}</span>
        <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="#222" strokeWidth={1.6} strokeLinecap="round"><path d={CHEVD} /></svg>
      </div>
    ))}
    <BotNav active="home" items={HOME_NAV} />
  </div>
);

// ─────────────────────────────────────────────────────────────────────
// ATHLETE — PROGRESS PAGE
// Mirrors analytics.tsx: hero with "YOUR / PROGRESS" stack, 4-up KPI
// strip, BODY COMP card with mini weight-trend chart, then a side-by-
// side Report Card + Streak duo.
// ─────────────────────────────────────────────────────────────────────
const ScProgress = () => (
  <div style={{ height: "100%", background: "#080808", fontFamily: "'DM Sans',sans-serif", paddingTop: 44, position: "relative" }}>
    <PhoneTopBar />
    <div style={{ padding: "2px 14px 6px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
      <div>
        <div style={{ color: "#404040", fontSize: 7, letterSpacing: 2.5, textTransform: "uppercase" }}>WED · APR 22 · WK 3</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#fff", lineHeight: 0.92, marginTop: 2 }}>YOUR</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#C8FF00", lineHeight: 0.92 }}>PROGRESS</div>
      </div>
      <div style={{ background: "rgba(200,255,0,0.06)", border: "1px solid rgba(200,255,0,0.22)", borderRadius: 22, padding: "3px 8px", marginTop: 6 }}>
        <span style={{ color: "#C8FF00", fontSize: 7.5, fontWeight: 700, letterSpacing: 0.5 }}>30 DAYS</span>
      </div>
    </div>
    <div style={{ margin: "0 12px 5px", background: "rgba(15,15,15,0.7)", border: "1px solid #1A1A1A", borderRadius: 9, overflow: "hidden", display: "flex" }}>
      {[
        { v: "12", s: "Sessions", c: "#C8FF00" },
        { v: "3.2K", s: "Volume",   c: "#00E87A" },
        { v: "+4",  s: "PRs",       c: "#3388FF" },
        { v: "94%", s: "Adherence", c: "#E8A000" },
      ].map((k, i, a) => (
        <div key={i} style={{ flex: 1, padding: "6px 4px", textAlign: "center", borderRight: i < a.length - 1 ? "1px solid #161616" : "none" }}>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, color: k.c, lineHeight: 1 }}>{k.v}</div>
          <div style={{ color: "#383838", fontSize: 6, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>{k.s}</div>
        </div>
      ))}
    </div>
    <div style={{ padding: "0 14px 3px" }}>
      <span style={{ color: "#2E2E2E", fontSize: 6.5, letterSpacing: 1.8, textTransform: "uppercase" }}>BODY COMPOSITION</span>
    </div>
    <div style={{ margin: "0 12px 4px", background: "#0A0A0A", border: "1px solid rgba(51,136,255,0.22)", borderRadius: 9, overflow: "hidden" }}>
      <div style={{ height: 1.5, background: "linear-gradient(90deg,transparent,#3388FF,transparent)" }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", padding: "8px 10px 6px" }}>
        {[
          { l: "WEIGHT",   v: "182.0", u: "lbs", d: "-2.4", col: "#3388FF" },
          { l: "BODY FAT", v: "14.2",  u: "%",   d: "-0.8", col: "#AA66FF" },
          { l: "LEAN",     v: "156.1", u: "lbs", d: "+1.2", col: "#00E87A" },
        ].map((m, i, a) => (
          <div key={i} style={{ paddingRight: i < a.length - 1 ? 8 : 0, borderRight: i < a.length - 1 ? "1px solid #181818" : "none", paddingLeft: i > 0 ? 8 : 0 }}>
            <div style={{ color: "#303030", fontSize: 6.5, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 3 }}>{m.l}</div>
            <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 16, fontWeight: 700, color: m.col, lineHeight: 1 }}>{m.v}</div>
            <div style={{ color: "#282828", fontSize: 7, marginTop: 1 }}>{m.u}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 2, marginTop: 3 }}>
              <svg viewBox="0 0 8 8" width={6} height={6}><path d="M4 1L7 7H1Z" fill="#00E87A" /></svg>
              <span style={{ color: "#00E87A", fontSize: 7, fontWeight: 700 }}>{m.d}</span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ padding: "0 10px 8px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <span style={{ color: "#282828", fontSize: 6.5, letterSpacing: 1.5, textTransform: "uppercase" }}>WEIGHT TREND · 7 WK</span>
          <span style={{ color: "#00E87A", fontSize: 7.5, fontWeight: 700 }}>↓ 5.4 lbs</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 22 }}>
          {[0.85, 0.91, 0.80, 0.95, 0.72, 0.62, 0.55].map((v, i) => (
            <div key={i} style={{ flex: 1, height: `${v * 100}%`, borderRadius: 1.5, background: i === 6 ? "#3388FF" : `rgba(51,136,255,${0.18 + v * 0.28})` }} />
          ))}
        </div>
      </div>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, margin: "0 12px" }}>
      <div style={{ background: "#0A0A0A", border: "1px solid rgba(200,255,0,0.18)", borderRadius: 7, padding: "8px 8px 7px" }}>
        <div style={{ color: "#404040", fontSize: 6, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 4 }}>REPORT CARD</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <svg width={32} height={32} viewBox="0 0 32 32" style={{ transform: "rotate(-90deg)" }}>
            <circle cx={16} cy={16} r={13} fill="none" stroke="#181818" strokeWidth={3} />
            <circle cx={16} cy={16} r={13} fill="none" stroke="#C8FF00" strokeWidth={3} strokeLinecap="round" strokeDasharray={81.68} strokeDashoffset={81.68 * 0.08} />
          </svg>
          <div>
            <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, color: "#C8FF00", lineHeight: 1 }}>A−</div>
            <div style={{ color: "#404040", fontSize: 6.5, letterSpacing: 0.6 }}>92 / 100</div>
          </div>
        </div>
      </div>
      <div style={{ background: "#0A0A0A", border: "1px solid rgba(232,160,0,0.22)", borderRadius: 7, padding: "8px 8px 7px" }}>
        <div style={{ color: "#404040", fontSize: 6, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 4 }}>STREAK</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <svg width={32} height={32} viewBox="0 0 32 32" style={{ transform: "rotate(-90deg)" }}>
            <circle cx={16} cy={16} r={13} fill="none" stroke="#181818" strokeWidth={3} />
            <circle cx={16} cy={16} r={13} fill="none" stroke="#E8A000" strokeWidth={3} strokeLinecap="round" strokeDasharray={81.68} strokeDashoffset={81.68 * 0.3} />
          </svg>
          <div>
            <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, color: "#E8A000", lineHeight: 1 }}>14<span style={{ color: "#383838", fontSize: 9, marginLeft: 2 }}>d</span></div>
            <div style={{ color: "#404040", fontSize: 6.5, letterSpacing: 0.6 }}>Best · 21d</div>
          </div>
        </div>
      </div>
    </div>
    <BotNav active="prog" items={HOME_NAV} />
  </div>
);

// ─────────────────────────────────────────────────────────────────────
// ATHLETE — LIBRARY / PROGRAMS
// Mirrors programs.tsx: hero with "YOUR / LIBRARY", 4-up KPI strip,
// Active Program card with hero-image and progress bar, two Quick-Start
// tiles (AI Builder + Rehab), and a templates list row.
// ─────────────────────────────────────────────────────────────────────
const ScLibrary = () => (
  <div style={{ height: "100%", background: "#080808", fontFamily: "'DM Sans',sans-serif", paddingTop: 44, position: "relative" }}>
    <PhoneTopBar />
    <div style={{ padding: "2px 14px 5px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
      <div>
        <div style={{ color: "#404040", fontSize: 7, letterSpacing: 2.5, textTransform: "uppercase" }}>WED · APR 22 · WK 3</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#fff", lineHeight: 0.92, marginTop: 2 }}>YOUR</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#C8FF00", lineHeight: 0.92 }}>LIBRARY</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-end", marginTop: 4 }}>
        <div style={{ background: "rgba(200,255,0,0.06)", border: "1px solid rgba(200,255,0,0.22)", borderRadius: 22, padding: "2.5px 8px" }}>
          <span style={{ color: "#C8FF00", fontSize: 7, fontWeight: 700, letterSpacing: 0.4 }}>POWERBUILDING</span>
        </div>
        <div style={{ background: "rgba(0,232,122,0.06)", border: "1px solid rgba(0,232,122,0.22)", borderRadius: 22, padding: "2.5px 8px" }}>
          <span style={{ color: "#00E87A", fontSize: 7, fontWeight: 700, letterSpacing: 0.4 }}>D2 · WK 3</span>
        </div>
      </div>
    </div>
    <div style={{ margin: "0 12px 5px", background: "rgba(15,15,15,0.7)", border: "1px solid #1A1A1A", borderRadius: 9, overflow: "hidden", display: "flex" }}>
      {[
        { v: "5",  s: "Wks left",  c: "#C8FF00" },
        { v: "12", s: "Sessions",  c: "#00E87A" },
        { v: "4×", s: "per week",  c: "#3388FF" },
        { v: "8",  s: "Total wks", c: "#E8A000" },
      ].map((k, i, a) => (
        <div key={i} style={{ flex: 1, padding: "6px 4px", textAlign: "center", borderRight: i < a.length - 1 ? "1px solid #161616" : "none" }}>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, color: k.c, lineHeight: 1 }}>{k.v}</div>
          <div style={{ color: "#383838", fontSize: 6, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>{k.s}</div>
        </div>
      ))}
    </div>
    <div style={{ padding: "0 14px 3px" }}>
      <span style={{ color: "#2E2E2E", fontSize: 6.5, letterSpacing: 1.8, textTransform: "uppercase" }}>ACTIVE NOW</span>
    </div>
    <div style={{ margin: "0 12px 5px", background: "#0A0A0A", border: "1px solid rgba(200,255,0,0.28)", borderLeft: "2.5px solid #C8FF00", borderRadius: "0 8px 8px 0", overflow: "hidden" }}>
      <div style={{ position: "relative", height: 50, overflow: "hidden" }}>
        {(() => {
          const lib = "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=240&h=80&fit=crop";
          return (
            <img
              src={lib}
              srcSet={unsplashSrcSet(lib, [240, 360, 480])}
              sizes="240px"
              loading="lazy"
              decoding="async"
              alt=""
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
            />
          );
        })()}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,.95) 0%, rgba(0,0,0,.4) 60%, rgba(0,0,0,.05) 100%)" }} />
        <div style={{ position: "absolute", top: 5, left: 5, background: "#C8FF00", color: "#000", fontSize: 6, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", padding: "1.5px 5px", borderRadius: 2 }}>Active</div>
        <div style={{ position: "absolute", left: 7, right: 7, bottom: 4 }}>
          <div style={{ color: "rgba(200,255,0,0.85)", fontSize: 5.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>BUILD STRENGTH + SIZE</div>
          <div style={{ color: "#fff", fontFamily: "'Rajdhani',sans-serif", fontSize: 12, fontWeight: 700, lineHeight: 1.05 }}>Powerbuilding 4×/wk</div>
        </div>
      </div>
      <div style={{ padding: "5px 8px 7px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
          <span style={{ color: "#404040", fontSize: 6, letterSpacing: 1.2, textTransform: "uppercase" }}>Progress</span>
          <span style={{ color: "#A0A0A0", fontSize: 7 }}>Wk 3 / 8</span>
        </div>
        <div style={{ height: 4, background: "#181818", borderRadius: 2, overflow: "hidden", marginBottom: 6 }}>
          <div style={{ height: "100%", width: "37%", background: "#C8FF00", boxShadow: "0 0 6px rgba(200,255,0,0.5)" }} />
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <div style={{ flex: 1, background: "#C8FF00", borderRadius: 5, padding: "4px 0", textAlign: "center" }}>
            <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 7.5, fontWeight: 800, color: "#000", letterSpacing: 0.6, textTransform: "uppercase" }}>Start next workout</span>
          </div>
          <div style={{ flex: 1, background: "transparent", border: "1px solid rgba(200,255,0,0.3)", borderRadius: 5, padding: "3px 0", textAlign: "center" }}>
            <span style={{ fontSize: 7.5, fontWeight: 700, color: "#C8FF00", letterSpacing: 0.6, textTransform: "uppercase" }}>Open program</span>
          </div>
        </div>
      </div>
    </div>
    <div style={{ padding: "0 14px 3px" }}>
      <span style={{ color: "#2E2E2E", fontSize: 6.5, letterSpacing: 1.8, textTransform: "uppercase" }}>QUICK START</span>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, margin: "0 12px 4px" }}>
      {[
        { col: "#C8FF00", tag: "VOLT AI · CUSTOM",  title: "Program Builder", icon: "M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6v6H9z" },
        { col: "#E83333", tag: "REHAB · CLINICAL",  title: "Rehab Intake",   icon: "M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" },
      ].map(t => (
        <div key={t.title} style={{ background: "#0A0A0A", border: `1px solid ${t.col}28`, borderLeft: `2px solid ${t.col}`, borderRadius: "0 6px 6px 0", padding: "6px 7px" }}>
          <div style={{ width: 18, height: 18, borderRadius: 4, background: `${t.col}10`, border: `1px solid ${t.col}20`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 4 }}>
            <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke={t.col} strokeWidth={1.6} strokeLinecap="round"><path d={t.icon} /></svg>
          </div>
          <div style={{ color: t.col, fontSize: 5.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", marginBottom: 1 }}>{t.tag}</div>
          <div style={{ color: "#E0E0E0", fontFamily: "'Rajdhani',sans-serif", fontSize: 11, fontWeight: 700, lineHeight: 1 }}>{t.title}</div>
        </div>
      ))}
    </div>
    <div style={{ padding: "0 14px 3px", display: "flex", justifyContent: "space-between" }}>
      <span style={{ color: "#2E2E2E", fontSize: 6.5, letterSpacing: 1.8, textTransform: "uppercase" }}>CHOOSE A TEMPLATE</span>
      <span style={{ color: "#2E2E2E", fontSize: 6.5, letterSpacing: 1, textTransform: "uppercase" }}>12 PROGRAMS</span>
    </div>
    <div style={{ margin: "0 12px", background: "#0A0A0A", border: "1px solid #181818", borderLeft: "2px solid #3388FF", borderRadius: "0 6px 6px 0", padding: 0, overflow: "hidden", display: "flex" }}>
      <div style={{ width: 44, height: 36, position: "relative", flexShrink: 0, overflow: "hidden" }}>
        <img src="https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=200&h=200&fit=crop" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to right, rgba(0,0,0,0.4), rgba(10,10,10,0.9))" }} />
      </div>
      <div style={{ flex: 1, padding: "5px 7px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ color: "#3388FF", fontSize: 5.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>FAT LOSS · CUT</div>
          <div style={{ color: "#E0E0E0", fontFamily: "'Rajdhani',sans-serif", fontSize: 10.5, fontWeight: 700, lineHeight: 1 }}>Lean Cut 6-Week</div>
        </div>
        <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="#3388FF" strokeWidth={1.8} strokeLinecap="round"><path d={CHEVR} /></svg>
      </div>
    </div>
    <BotNav active="lib" items={HOME_NAV} />
  </div>
);

// ─────────────────────────────────────────────────────────────────────
// COACH — COMMAND CENTER
// Mirrors coach-command-center.tsx: COMMAND/CENTER hero, four business
// stats (Trained Today, Sessions Left, Retention, MRR), VOLT AI morning
// briefing, an at-risk client alert, and an auto-progression proposal.
// ─────────────────────────────────────────────────────────────────────
const ScCommand = () => (
  <div style={{ height: "100%", background: "#080808", fontFamily: "'DM Sans',sans-serif", paddingTop: 44, position: "relative" }}>
    <div style={{ padding: "6px 12px 5px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
      <div>
        <div style={{ color: "#353535", fontSize: 6.5, letterSpacing: 2, textTransform: "uppercase" }}>WED · APR 22 · 60 CLIENTS</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#fff", lineHeight: 0.92, marginTop: 2 }}>COMMAND</div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#C8FF00", lineHeight: 0.92 }}>CENTER</div>
      </div>
      <div style={{ background: "rgba(232,51,51,0.06)", border: "1px solid rgba(232,51,51,0.28)", borderRadius: 22, padding: "3px 8px", marginTop: 6 }}>
        <span style={{ color: "#E83333", fontSize: 7, fontWeight: 700, letterSpacing: 0.4 }}>3 ALERTS</span>
      </div>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 3, margin: "0 12px 5px" }}>
      {[
        { l: "TRAINED", v: "23", col: "#C8FF00" },
        { l: "REMAIN",  v: "12", col: "#E0E0E0" },
        { l: "30D RET", v: "78%", col: "#00E87A" },
        { l: "MRR",     v: "$14K", col: "#E0E0E0" },
      ].map(s => (
        <div key={s.l} style={{ background: "#0F0F0F", border: "1px solid #1E1E1E", borderRadius: 6, padding: "6px 4px", textAlign: "center" }}>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, color: s.col, lineHeight: 1 }}>{s.v}</div>
          <div style={{ color: "#353535", fontSize: 5.5, letterSpacing: 0.8, textTransform: "uppercase", marginTop: 2, lineHeight: 1.2 }}>{s.l}</div>
        </div>
      ))}
    </div>
    <div style={{ margin: "0 12px 4px", background: "#0F0F0F", border: "1px solid rgba(200,255,0,0.18)", borderRadius: 9, overflow: "hidden" }}>
      <div style={{ height: 1.5, background: "linear-gradient(90deg,transparent,#C8FF00,transparent)" }} />
      <div style={{ padding: "7px 9px" }}>
        <div style={{ display: "flex", gap: 5, alignItems: "center", marginBottom: 5 }}>
          <svg viewBox="0 0 24 24" width={9} height={9} fill="#C8FF00"><path d="M13 2L4.5 13H11L9 22L19.5 9H13Z" /></svg>
          <span style={{ color: "#C8FF00", fontSize: 6.5, letterSpacing: 1.8, textTransform: "uppercase" }}>VOLT AI MORNING BRIEFING</span>
        </div>
        <div style={{ color: "#555", fontSize: 7, letterSpacing: 1, textTransform: "uppercase", marginBottom: 2 }}>PRIORITY CLIENT:</div>
        <div style={{ color: "#B0B0B0", fontSize: 8.5, lineHeight: 1.5, marginBottom: 5 }}>Devon Richards: HRV down 24%, deload ready. Emily Scott: 27 days inactive — re-engagement drafted.</div>
        <div style={{ color: "#555", fontSize: 7, letterSpacing: 1, textTransform: "uppercase", marginBottom: 2 }}>TODAY'S ACTIONS:</div>
        <div style={{ color: "#707070", fontSize: 8.5, lineHeight: 1.5 }}>1) Approve Devon deload · 2) Review 3 progression proposals · 3) Push check-ins to 31 at-risk clients</div>
      </div>
    </div>
    <div style={{ margin: "4px 12px", background: "rgba(232,51,51,0.04)", border: "1px solid rgba(232,51,51,0.18)", borderLeft: "2.5px solid #E83333", borderRadius: "0 7px 7px 0", padding: "7px 9px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
        <span style={{ color: "#E0E0E0", fontSize: 9.5, fontWeight: 600 }}>Devon Richards</span>
        <span style={{ background: "rgba(232,51,51,0.1)", border: "1px solid rgba(232,51,51,0.22)", borderRadius: 3, padding: "1px 4px", color: "#E83333", fontSize: 6.5, letterSpacing: 1 }}>HRV ALERT</span>
      </div>
      <div style={{ color: "#E83333", fontSize: 8.5, marginBottom: 5 }}>HRV down 24% — deload week recommended</div>
      <div style={{ display: "flex", gap: 4 }}>
        {["Approve Deload", "Dismiss"].map((l, i) => (
          <div key={l} style={{ background: i === 0 ? "rgba(232,51,51,0.1)" : "none", border: `1px solid ${i === 0 ? "rgba(232,51,51,0.22)" : "#252525"}`, borderRadius: 4, padding: "2.5px 6px", color: i === 0 ? "#E83333" : "#383838", fontSize: 7.5, fontWeight: i === 0 ? 700 : 400 }}>{l}</div>
        ))}
      </div>
    </div>
    <div style={{ margin: "4px 12px", background: "#0A0A0A", border: "1px solid #1A1A1A", borderRadius: 7, padding: "7px 9px" }}>
      <div style={{ color: "#353535", fontSize: 6.5, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 2 }}>AUTO-PROGRESSION · 92% CONFIDENCE</div>
      <div style={{ color: "#C8FF00", fontSize: 9.5, fontWeight: 700, marginBottom: 1.5 }}>Marcus J. · Bench 185 → 210 lbs</div>
      <div style={{ color: "#404040", fontSize: 8, marginBottom: 5 }}>RPE avg 7.4 · All reps completed last 3 sessions</div>
      <div style={{ display: "flex", gap: 4 }}>
        <div style={{ flex: 1, background: "rgba(200,255,0,0.08)", border: "1px solid rgba(200,255,0,0.2)", borderRadius: 4, padding: "3px 0", textAlign: "center", color: "#C8FF00", fontSize: 7.5, fontWeight: 700 }}>Approve & Push</div>
        <div style={{ background: "none", border: "1px solid #222", borderRadius: 4, padding: "3px 7px", color: "#383838", fontSize: 7.5 }}>Edit</div>
      </div>
    </div>
    <BotNav active="center" items={TRAINER_NAV} />
  </div>
);

// ─────────────────────────────────────────────────────────────────────
// COACH — CLIENT ROSTER
// Mirrors coach-dashboard.tsx: Rajdhani business-name title + "60 clients
// on roster" sub-label, KPI strip (Trained today / Active / At-risk /
// 30D ret), volt-accent "Add a client" invite card with one-tap link
// generator, search input, color-coded filter chips (All / Active /
// Elite / At-Risk), and risk-banded client cards.
// ─────────────────────────────────────────────────────────────────────
const ScRoster = () => (
  <div style={{ height: "100%", background: "#080808", fontFamily: "'DM Sans',sans-serif", paddingTop: 44, position: "relative" }}>
    <div style={{ padding: "6px 12px 4px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        <div style={{ width: 22, height: 22, borderRadius: 5, border: "1.5px solid rgba(255,255,255,0.14)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth={1.8} strokeLinecap="round"><path d="M3 12h18M3 6h18M3 18h18" /></svg>
        </div>
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, letterSpacing: 1.2, color: "#fff", textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>VOLT DEMO COACHING</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 4, border: "1px solid #1E1E1E", borderRadius: 6, padding: "3px 6px", flexShrink: 0 }}>
        <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="#A0A0A0" strokeWidth={1.6} strokeLinecap="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z" /></svg>
        <span style={{ color: "#A0A0A0", fontSize: 7, fontWeight: 600 }}>Profile</span>
      </div>
    </div>
    <div style={{ padding: "0 12px 5px" }}>
      <span style={{ color: "#404040", fontSize: 6.5, letterSpacing: 2.5, textTransform: "uppercase" }}>60 CLIENTS ON ROSTER</span>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 3, margin: "0 12px 5px" }}>
      {[
        { l: "TRAINED", v: "23", c: "#C8FF00" },
        { l: "ACTIVE",  v: "29", c: "#00E87A" },
        { l: "AT-RISK", v: "31", c: "#E83333" },
        { l: "30D RET", v: "78%", c: "#3388FF" },
      ].map(s => (
        <div key={s.l} style={{ background: "#0F0F0F", border: "1px solid #1E1E1E", borderRadius: 6, padding: "5px 4px", textAlign: "center" }}>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, color: s.c, lineHeight: 1 }}>{s.v}</div>
          <div style={{ color: "#353535", fontSize: 5.5, letterSpacing: 0.8, textTransform: "uppercase", marginTop: 2 }}>{s.l}</div>
        </div>
      ))}
    </div>
    <div style={{ margin: "0 12px 4px", background: "#0F0F0F", border: "1px solid #1E1E1E", borderRadius: 9, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1.5, background: "#C8FF00" }} />
      <div style={{ padding: "7px 9px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 5 }}>
          <svg viewBox="0 0 24 24" width={10} height={10} fill="none" stroke="#C8FF00" strokeWidth={2} strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          <span style={{ color: "#A0A0A0", fontSize: 6.5, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>Add a Client</span>
        </div>
        <div style={{ background: "#C8FF00", borderRadius: 5, padding: "5px 0", textAlign: "center" }}>
          <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 9, fontWeight: 700, color: "#000", letterSpacing: 1.2, textTransform: "uppercase" }}>Generate Invite Link</span>
        </div>
      </div>
    </div>
    <div style={{ margin: "0 12px 4px", background: "#0F0F0F", border: "1px solid #1A1A1A", borderRadius: 6, padding: "5px 8px", display: "flex", gap: 5, alignItems: "center" }}>
      <svg viewBox="0 0 24 24" width={9} height={9} fill="none" stroke="#303030" strokeWidth={1.6} strokeLinecap="round"><circle cx={11} cy={11} r={7} /><path d="M21 21l-5.2-5.2" /></svg>
      <span style={{ color: "#303030", fontSize: 8 }}>Search clients...</span>
    </div>
    <div style={{ padding: "0 12px 5px", display: "flex", gap: 3 }}>
      {[
        { l: "All",     col: "#C8FF00", active: true },
        { l: "Active",  col: "#00E87A", active: false },
        { l: "Elite",   col: "#3388FF", active: false },
        { l: "At-Risk", col: "#E83333", active: false },
      ].map(f => (
        <div key={f.l} style={{ background: f.active ? `${f.col}13` : "transparent", border: `1px solid ${f.active ? f.col : "#1E1E1E"}`, borderRadius: 6, padding: "2px 6px" }}>
          <span style={{ color: f.active ? f.col : "#2E2E2E", fontSize: 6, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase" }}>{f.l}</span>
        </div>
      ))}
    </div>
    <div style={{ padding: "0 12px 3px" }}>
      <span style={{ color: "#282828", fontSize: 6.5, letterSpacing: 1.5, textTransform: "uppercase" }}>YOUR CLIENTS</span>
    </div>
    {[
      { name: "Ethan Anderson", status: "AT-RISK", sc: "#E83333", bc: "#E83333", sessions: 0,  last: "Never",  pathway: null,                       init: "EA" },
      { name: "Liam Johnson",   status: "ACTIVE",  sc: "#00E87A", bc: "#00E87A", sessions: 5,  last: "4d ago", pathway: "POWERBUILDING 4X/WEEK",     init: "LJ" },
    ].map((c, i) => (
      <div key={i} style={{ margin: `0 12px ${i === 0 ? 2 : 0}px`, background: "#0A0A0A", border: `1px solid #1A1A1A`, borderLeft: `2.5px solid ${c.bc}`, borderRadius: "0 7px 7px 0", padding: "7px 8px" }}>
        <div style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", background: `${c.bc}14`, border: `1.5px solid ${c.bc}28`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <span style={{ color: c.bc, fontSize: 7.5, fontWeight: 700 }}>{c.init}</span>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 5, alignItems: "center", marginBottom: 1.5 }}>
              <span style={{ color: "#E0E0E0", fontSize: 9, fontWeight: 700 }}>{c.name}</span>
              <div style={{ background: `${c.sc}12`, border: `1px solid ${c.sc}28`, borderRadius: 3, padding: "0.5px 4px" }}>
                <span style={{ color: c.sc, fontSize: 6.5, fontWeight: 700, letterSpacing: .8 }}>{c.status}</span>
              </div>
            </div>
            {c.pathway && <div style={{ color: "#383838", fontSize: 6.5, letterSpacing: 1, textTransform: "uppercase", marginBottom: 1.5 }}>{c.pathway}</div>}
            <div style={{ color: "#2E2E2E", fontSize: 7.5, display: "flex", gap: 3, alignItems: "center" }}>
              <svg viewBox="0 0 24 24" width={7} height={7} fill="none" stroke="#2E2E2E" strokeWidth={1.6} strokeLinecap="round"><circle cx={12} cy={12} r={10} /><path d="M12 6v6l4 2" /></svg>
              Last workout · {c.last}
            </div>
            {c.sessions > 0 && <div style={{ marginTop: 4, height: 1.5, background: "#181818", borderRadius: 1, width: "65%" }}>
              <div style={{ height: "100%", width: `${Math.min(100, (c.sessions / 10) * 100)}%`, background: c.bc, borderRadius: 1 }} />
            </div>}
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, color: c.sessions > 0 ? c.bc : "#1E1E1E" }}>{c.sessions}</div>
            <div style={{ color: "#2E2E2E", fontSize: 6.5, letterSpacing: 1, textTransform: "uppercase" }}>SESSIONS</div>
          </div>
        </div>
      </div>
    ))}
    <BotNav active="roster" items={TRAINER_NAV} />
  </div>
);

const PhoneShow = ({ screens }: { screens: { label: string; el: React.ReactNode }[] }) => {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = screens.length;
  const prev = (idx - 1 + n) % n;
  const next = (idx + 1) % n;
  const startX = useRef<number | null>(null);
  const go = (d: number) => setIdx(i => (i + d + n) % n);

  useEffect(() => {
    if (paused) return;
    if (typeof window === "undefined") return;
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) return;
    const id = window.setInterval(() => setIdx(i => (i + 1) % n), 5000);
    return () => window.clearInterval(id);
  }, [paused, idx, n]);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, width: "100%", maxWidth: 860, margin: "0 auto" }}>
      <div
        style={{ display: "flex", alignItems: "flex-start", justifyContent: "center", gap: 0, width: "100%", overflow: "hidden", padding: "10px 0 0" }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        onTouchStart={e => { startX.current = e.touches[0].clientX; setPaused(true); }}
        onTouchEnd={e => {
          if (startX.current === null) { setPaused(false); return; }
          const dx = startX.current - e.changedTouches[0].clientX;
          if (Math.abs(dx) > 36) go(dx > 0 ? 1 : -1);
          startX.current = null;
          setPaused(false);
        }}
        onTouchCancel={() => { startX.current = null; setPaused(false); }}
      >
        <div onClick={() => go(-1)} style={{ cursor: "pointer", marginRight: -42, transformOrigin: "top right", transform: "scale(0.74) rotate(-4deg)", opacity: 0.55, filter: "drop-shadow(0 24px 38px rgba(0,0,0,0.7)) drop-shadow(0 8px 14px rgba(0,0,0,0.45)) blur(0.4px)", transition: "all .4s cubic-bezier(.4,0,.2,1)", zIndex: 1 }}>
          <Phone><div style={{ position: "absolute", inset: 0 }}>{screens[prev].el}</div></Phone>
        </div>
        <div style={{ zIndex: 5, filter: "drop-shadow(0 32px 60px rgba(0,0,0,0.85)) drop-shadow(0 0 32px rgba(200,255,0,0.07))", transition: "filter .4s" }}>
          <Phone>
            <div style={{ position: "absolute", inset: 0, transition: "opacity .3s" }}>{screens[idx].el}</div>
          </Phone>
        </div>
        <div onClick={() => go(1)} style={{ cursor: "pointer", marginLeft: -42, transformOrigin: "top left", transform: "scale(0.74) rotate(4deg)", opacity: 0.55, filter: "drop-shadow(0 24px 38px rgba(0,0,0,0.7)) drop-shadow(0 8px 14px rgba(0,0,0,0.45)) blur(0.4px)", transition: "all .4s cubic-bezier(.4,0,.2,1)", zIndex: 1 }}>
          <Phone><div style={{ position: "absolute", inset: 0 }}>{screens[next].el}</div></Phone>
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {screens.map((_, i) => (
          <button key={i} onClick={() => setIdx(i)} style={{ background: "none", border: "none", padding: "4px 2px", cursor: "pointer" }}>
            <div style={{ width: i === idx ? 20 : 6, height: 6, borderRadius: 3, background: i === idx ? "#C8FF00" : "rgba(255,255,255,0.18)", transition: "all .3s" }} />
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button onClick={() => go(-1)} style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <Ic d={CHEVL} w={14} h={14} col="rgba(255,255,255,0.4)" sw={1.8} />
        </button>
        <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 12 }}>{idx + 1} / {n}</span>
        <button onClick={() => go(1)} style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <Ic d={CHEVR} w={14} h={14} col="rgba(255,255,255,0.4)" sw={1.8} />
        </button>
      </div>
      <div style={{ textAlign: "center" }}>
        <div style={{ color: "rgba(255,255,255,0.35)", fontSize: 13, fontWeight: 500 }}>{screens[idx].label}</div>
      </div>
    </div>
  );
};

const FText = ({ f }: { f: { col: string; tag: string; title: string; body: string; checks: string[] } }) => (
  <div>
    <div style={{ color: f.col, fontSize: 10, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase", marginBottom: 14 }}>{f.tag}</div>
    <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(26px,4.5vw,50px)", fontWeight: 700, letterSpacing: -0.5, color: "#fff", lineHeight: 0.95, marginBottom: 16, whiteSpace: "pre-line" }}>{f.title}</h2>
    <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 15, lineHeight: 1.7, marginBottom: 22 }}>{f.body}</p>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {f.checks.map(c => (
        <div key={c} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <div style={{ width: 13, height: 13, borderRadius: 3, flexShrink: 0, marginTop: 2.5, background: `${f.col}10`, border: `1px solid ${f.col}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ic d={CHK} w={7} h={7} col={f.col} sw={2.5} />
          </div>
          <span style={{ color: "rgba(255,255,255,0.48)", fontSize: 13, lineHeight: 1.5 }}>{c}</span>
        </div>
      ))}
    </div>
  </div>
);

export default function Landing() {
  const scrollY = useScrollY();
  const navOpaque = scrollY > 50;
  const [activeTab, setActiveTab] = useState("athlete");
  const [emailCTA, setEmailCTA]   = useState("");
  const [emailDone, setEmailDone] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [, setLocation] = useLocation();
  const goAuth = () => setLocation("/login-choice");

  // Hide affiliate-program promotion (header link, teaser section, footer
  // link) until the launch flag flips on. Fail-closed while loading so we
  // never flash the link before the flag resolves.
  const { data: affFlag, isSuccess: affFlagLoaded } = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/affiliate/feature-flag"],
    staleTime: 60 * 1000,
  });
  const affiliateVisible = affFlagLoaded && affFlag?.enabled === true;

  const handleJoin = async () => {
    const trimmed = emailCTA.trim();
    if (!trimmed) { setEmailError("Please enter your email."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) { setEmailError("Please enter a valid email address."); return; }
    setEmailError("");
    setEmailLoading(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed, source: "landing_cta" }),
      });
      if (res.status === 429) {
        setEmailError("Too many attempts — please try again in a moment.");
        return;
      }
      if (!res.ok) {
        setEmailError("Something went wrong. Please try again.");
        return;
      }
      setEmailDone(true);
      setTimeout(goAuth, 1800);
    } catch (_) {
      setEmailError("Unable to connect. Please check your connection and try again.");
    } finally {
      setEmailLoading(false);
    }
  };

  useEffect(() => {
    document.title = "VOLT — Train With Intelligence.";
  }, []);

  const ALL_SCREENS = [
    { label: "Athlete Home",       el: <ScHome /> },
    { label: "Progress Tracking",  el: <ScProgress /> },
    { label: "Program Library",    el: <ScLibrary /> },
    { label: "Coach Command",      el: <ScCommand /> },
    { label: "Client Roster",      el: <ScRoster /> },
  ];

  const pathways = [
    { label: "Fat Loss",       sub: "Sustainable deficit, AI macro precision",              col: "#3388FF" },
    { label: "Hypertrophy",    sub: "Progressive overload, RPE logging, volume tracking",   col: "#C8FF00" },
    { label: "Body Recomp",    sub: "Simultaneous fat loss and lean mass gain",             col: "#AA66FF" },
    { label: "Rehabilitation", sub: "Clinical guardrails, pain-flag termination",           col: "#00C4B4" },
    { label: "Wedding Prep",   sub: "Event countdown, carb buffer, posture tracking",       col: "#E83377" },
    { label: "Postpartum",     sub: "Diastasis recti and pelvic floor recovery protocols",  col: "#E8A000" },
  ];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=DM+Sans:wght@300;400;500;600;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        html{scroll-behavior:smooth;overflow-x:hidden}
        body{background:#000;color:#fff;font-family:'DM Sans',sans-serif;overflow-x:hidden;max-width:100vw}
        ::-webkit-scrollbar{width:0;height:0}
        a{text-decoration:none;color:inherit}
        button{cursor:pointer;font-family:'DM Sans',sans-serif;transition:opacity .12s}
        button:active{opacity:.7}
        input,textarea{font-family:'DM Sans',sans-serif;box-sizing:border-box}
        input::placeholder,textarea::placeholder{color:#222}
        .vt{background:linear-gradient(135deg,#C8FF00 0%,#A0D000 50%,#C8FF00 100%);background-size:200%;-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;animation:gs 5s ease infinite}
        @keyframes gs{0%,100%{background-position:0%}50%{background-position:100%}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}
        @keyframes pulse{0%,100%{opacity:.4;transform:scale(1)}50%{opacity:1;transform:scale(1.1)}}
        @keyframes glow{0%,100%{box-shadow:0 0 14px rgba(200,255,0,.1)}50%{box-shadow:0 0 28px rgba(200,255,0,.24)}}
        .vb{animation:glow 3s ease-in-out infinite}
        .vb:hover{opacity:.88;transform:translateY(-1px);transition:all .2s}
        .gb:hover{background:rgba(255,255,255,.07)!important;transition:background .2s}
        .na:hover{color:rgba(255,255,255,.8)!important;transition:color .2s}
        .ch:hover{border-color:rgba(255,255,255,.1)!important;transition:border-color .2s}
        .ph:hover{transform:translateY(-4px);transition:transform .3s cubic-bezier(.4,0,.2,1)}

        /* ── MOBILE RESPONSIVE ── */
        @media (max-width: 768px) {
          .nav-links { display: none !important; }
          .feat-grid { grid-template-columns: 1fr !important; gap: 28px !important; padding: 48px 20px !important; }
          .feat-phone { order: -1; }
          .path-grid  { grid-template-columns: repeat(2,1fr) !important; }
          .price-grid { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 640px) {
          .mode-grid  { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 480px) {
          .price-grid { max-width: 340px; margin-left: auto; margin-right: auto; }
        }
      `}</style>

      {/* NAV */}
      <nav style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 1000, height: 56, background: navOpaque ? "rgba(0,0,0,0.92)" : "transparent", backdropFilter: navOpaque ? "blur(24px) saturate(180%)" : "none", borderBottom: navOpaque ? "1px solid rgba(255,255,255,0.05)" : "none", transition: "all .4s cubic-bezier(.4,0,.2,1)" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 28px", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <div style={{ width: 28, height: 28, borderRadius: 6, background: "#C8FF00", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Ic d={BOLT} w={14} h={14} col="#000" fill="#000" sw={0} />
            </div>
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 17, fontWeight: 700, letterSpacing: 4 }}>VOLT</span>
            <span style={{ color: "#282828", fontSize: 11, letterSpacing: 1 }}>AI</span>
          </div>
          <div className="nav-links" style={{ display: "flex", gap: 26, alignItems: "center" }}>
            {["Features", "Pathways", "Pricing"].map(l => (
              <a key={l} href={`#${l.toLowerCase()}`} className="na" style={{ color: "#444", fontSize: 13, fontWeight: 500 }}>{l}</a>
            ))}
            {affiliateVisible && (
              <a href="/affiliate-program" className="na" style={{ color: "#444", fontSize: 13, fontWeight: 500 }}>Affiliate</a>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button data-testid="button-nav-login" onClick={goAuth} className="gb" style={{ background: "none", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 7, padding: "7px 14px", color: "#666", fontSize: 13, fontWeight: 500 }}>Log in</button>
            <button data-testid="button-nav-start-free" onClick={goAuth} className="vb" style={{ background: "#C8FF00", border: "none", borderRadius: 7, padding: "7px 16px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 1 }}>START FREE</button>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <section style={{ position: "relative", minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", paddingTop: 96, paddingBottom: 60, overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, zIndex: 0 }}>
          <img src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1800&h=1000&fit=crop&crop=center" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 30%", opacity: 0.12 }} />
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(0,0,0,0.6) 0%,rgba(0,0,0,0.7) 50%,#000 90%)" }} />
        </div>
        <div style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none" }}>
          <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.02 }}>
            <defs><pattern id="g0" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M 56 0 L 0 0 0 56" fill="none" stroke="#C8FF00" strokeWidth="0.5" /></pattern></defs>
            <rect width="100%" height="100%" fill="url(#g0)" />
          </svg>
          <div style={{ position: "absolute", top: "28%", left: "50%", transform: "translateX(-50%)", width: 600, height: 240, background: "radial-gradient(ellipse,rgba(200,255,0,0.06),transparent 70%)" }} />
        </div>
        <div style={{ position: "relative", zIndex: 1, textAlign: "center", maxWidth: 780, padding: "0 24px", marginBottom: 44, animation: "fadeUp .7s cubic-bezier(.4,0,.2,1)" }}>
          <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(46px,9vw,96px)", fontWeight: 700, letterSpacing: -2, lineHeight: 0.88, color: "#fff", marginBottom: 20 }}>
            TRAIN WITH<br /><span className="vt">INTELLIGENCE.</span>
          </h1>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: "clamp(14px,2vw,17px)", lineHeight: 1.65, maxWidth: 480, margin: "0 auto 30px" }}>
            A $100/month platform that adapts to how you actually feel. Built for elite athletes and the coaches who train them.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button data-testid="button-hero-start-free-trial" onClick={goAuth} className="vb" style={{ background: "#C8FF00", border: "none", borderRadius: 8, padding: "13px 26px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, letterSpacing: 1.5, display: "flex", alignItems: "center", gap: 8 }}>
              <Ic d={BOLT} w={13} h={13} col="#000" fill="#000" sw={0} />START FREE TRIAL
            </button>
          </div>
        </div>
        <div style={{ position: "relative", zIndex: 1, width: "100%", padding: "0 16px 40px" }}>
          <PhoneShow screens={ALL_SCREENS} />
        </div>
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 60, background: "linear-gradient(transparent,#000)", pointerEvents: "none", zIndex: 2 }} />
      </section>

      {/* METRICS STRIP */}
      <section style={{ borderTop: "1px solid rgba(255,255,255,0.05)", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ maxWidth: 900, margin: "0 auto", display: "flex", flexWrap: "wrap" }}>
          {[["$14,540", "Demo Coach MRR"], ["60", "Clients on Roster"], ["31", "At-Risk Flags Auto-Detected"], ["30%", "Affiliate Commission"]].map(([n, l], i) => (
            <div key={l} style={{ flex: "1 1 180px", padding: "24px 16px", textAlign: "center", borderRight: i < 3 ? "1px solid rgba(255,255,255,0.05)" : "none" }}>
              <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 34, fontWeight: 700, color: "#C8FF00", lineHeight: 1 }}>{n}</div>
              <div style={{ color: "rgba(255,255,255,0.26)", fontSize: 12, marginTop: 4 }}>{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features">
        {[
          { tag: "Progress",          col: "#C8FF00", side: "right", screen: <ScProgress />, img: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=900&h=700&fit=crop&crop=center", title: "Every number\nthat actually moved.",         body: "Sessions, volume, PRs, adherence — the four numbers that tell you whether the last 30 days actually worked. Underneath, body composition with a live weight-trend mini-chart, plus a Report Card grade and a streak ring you'd be ashamed to break. No vanity metrics. Just signal.",                                                                                                            checks: ["Four-up KPI strip — sessions, volume, PRs, adherence at a glance",       "Body Composition card with weight-trend chart and 7-week delta",  "Report Card letter grade + streak ring keep momentum honest"] },
          { tag: "Program Library",   col: "#00E87A", side: "left",  screen: <ScLibrary />,  img: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=900&h=700&fit=crop&crop=center", title: "Your training plan,\nor the AI builds one.",      body: "Pick a proven template, follow your active block week-by-week, or have VOLT AI design a fully personalized program in seconds. Each program tracks the weeks left, sessions completed, and next workout — all from one screen.",                                                                       checks: ["Active program with progress bar and one-tap session start",       "VOLT AI program builder — custom plan in under a minute",          "Twelve clinical templates: powerbuilding, hypertrophy, rehab, cut"] },
          { tag: "Command Center",    col: "#3388FF", side: "right", screen: <ScCommand />,  img: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?w=900&h=700&fit=crop&crop=top",    title: "60 clients.\nOne morning briefing.",               body: "VOLT scans your entire roster every 15 minutes. By the time you open the app, it's already named the priority client, drafted three recommended actions, and queued auto-progression proposals. You approve. You push. Done.",                                                                                                checks: ["Live business stats — trained today, retention, MRR, sessions remaining", "AI morning briefing names specific clients and data points",       "Progressive overload proposals with confidence scores — one tap to push"] },
          { tag: "Client Roster",     col: "#E83333", side: "left",  screen: <ScRoster />,   img: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?w=900&h=700&fit=crop&crop=center", title: "Know who needs you\nbefore they ask.",              body: "Every client card surfaces what matters: last workout, adherence bar, status badge, border color-coded by risk. AT-RISK clients glow red. ACTIVE clients glow green. Problems find you — you don't hunt for them.",                                                                                  checks: ["Magic link onboarding — no password for new clients",                "Bulk import with AI column mapping from any CSV",                  "Filter by ALL, ACTIVE, ELITE, or AT-RISK instantly"] },
        ].map((f, i) => {
          const isRight = f.side === "right";
          return (
            <div key={i} style={{ position: "relative", overflow: "hidden", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
              <div style={{ position: "absolute", inset: 0, zIndex: 0 }}>
                <img
                  src={unsplashAtWidth(f.img, 768)}
                  srcSet={unsplashSrcSet(f.img, [480, 768, 1200])}
                  sizes="100vw"
                  loading="lazy"
                  decoding="async"
                  alt=""
                  style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: i === 1 ? "center top" : "center", opacity: 0.07 }}
                />
                <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${isRight ? "90deg" : "270deg"},#000 42%,rgba(0,0,0,0.55) 100%)` }} />
              </div>
              <div className="feat-grid" style={{ maxWidth: 1100, margin: "0 auto", padding: "80px 28px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 52, alignItems: "center", position: "relative", zIndex: 1 }}>
                {isRight ? <>
                  <div className="feat-text"><Reveal><FText f={f} /></Reveal></div>
                  <div className="feat-phone"><Reveal delay={0.1} sx={{ display: "flex", justifyContent: "center" }}>
                    <div style={{ filter: `drop-shadow(0 32px 64px rgba(0,0,0,0.85)) drop-shadow(0 0 28px ${f.col}0A)` }}>
                      <Phone>{f.screen}</Phone>
                    </div>
                  </Reveal></div>
                </> : <>
                  <div className="feat-phone"><Reveal delay={0.05} sx={{ display: "flex", justifyContent: "center" }}>
                    <div style={{ filter: `drop-shadow(0 32px 64px rgba(0,0,0,0.85)) drop-shadow(0 0 28px ${f.col}0A)` }}>
                      <Phone>{f.screen}</Phone>
                    </div>
                  </Reveal></div>
                  <div className="feat-text"><Reveal delay={0.1}><FText f={f} /></Reveal></div>
                </>}
              </div>
            </div>
          );
        })}
      </section>

      {/* PATHWAYS */}
      <section id="pathways" style={{ padding: "80px 28px", borderTop: "1px solid rgba(255,255,255,0.05)", background: "linear-gradient(180deg,#000,#050400)" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 48 }}>
              <div style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>Six Training Pathways</div>
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(32px,6vw,60px)", fontWeight: 700, letterSpacing: -1, lineHeight: 0.92 }}>
                One platform.<br /><span className="vt">Six disciplines.</span>
              </h2>
            </div>
          </Reveal>
          <div className="path-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 2 }}>
            {pathways.map((pw, i) => (
              <Reveal key={pw.label} delay={i * 0.055}>
                <div className="ch" style={{ background: "#070707", border: "1px solid rgba(255,255,255,0.055)", borderRadius: i === 0 ? "12px 3px 3px 3px" : i === 2 ? "3px 12px 3px 3px" : i === 3 ? "3px 3px 3px 12px" : i === 5 ? "3px 3px 12px 3px" : "3px", padding: "24px 20px", position: "relative", overflow: "hidden", height: "100%" }}>
                  <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1.5, background: `linear-gradient(90deg,transparent,${pw.col}45,transparent)` }} />
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: pw.col, boxShadow: `0 0 8px ${pw.col}70`, marginBottom: 12 }} />
                  <div style={{ color: "#fff", fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{pw.label}</div>
                  <div style={{ color: "rgba(255,255,255,0.28)", fontSize: 12, lineHeight: 1.5 }}>{pw.sub}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* DUAL MODE */}
      <section style={{ padding: "80px 28px", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 32 }}>
              <div style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>Two Sides. One Platform.</div>
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(32px,6vw,60px)", fontWeight: 700, letterSpacing: -1, lineHeight: 0.92 }}>
                Athlete or coach?<br /><span className="vt">VOLT serves both.</span>
              </h2>
            </div>
          </Reveal>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 28 }}>
            <div style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 9, padding: 3, display: "flex" }}>
              {["athlete", "trainer"].map(t => (
                <button key={t} onClick={() => setActiveTab(t)} style={{ background: activeTab === t ? "#C8FF00" : "transparent", border: "none", borderRadius: 7, padding: "8px 24px", color: activeTab === t ? "#000" : "rgba(255,255,255,0.35)", fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", transition: "all .2s" }}>{t}</button>
              ))}
            </div>
          </div>
          <div className="mode-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 2 }}>
            {(activeTab === "athlete" ? [
              { d: "M22 12h-4l-3 9L9 3l-3 9H2", col: "#C8FF00", t: "Morning Check-In", b: "Log sleep, energy, and pain. VOLT adapts the session before you touch the app. Your streak survives even on a hard day." },
              { d: "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z", col: "#00E87A", t: "In-Session AI", b: "Chat bar knows your current set, your last weight, and your trainer's guardrails. Ask anything. Get a real answer." },
              { d: "M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2zM12 17a4 4 0 100-8 4 4 0 000 8z", col: "#3388FF", t: "Photo Nutrition", b: "Snap your plate. Claude AI estimates macros instantly. No barcode scanning. No manual entry. Just eat and log." },
              { d: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z", col: "#AA66FF", t: "NSV Engine", b: "Non-Scale Victories tracked automatically. HRV improvements, lift PRs, and consistency milestones celebrated the right way." },
            ] : [
              { d: "M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0zM12 9v4M12 17h.01", col: "#C8FF00", t: "Auto-Regulation Alerts", b: "HRV drops, missed sessions, protein deficits — pre-analyzed and surfaced with a recommended action before you have to ask." },
              { d: "M22 11.08V12a10 10 0 11-5.93-9.14M22 4L12 14.01l-3-3", col: "#00E87A", t: "One-Tap Approvals", b: "AI proposes. Confidence score attached. Review the reasoning and push the change to the client in one tap." },
              { d: "M23 7l-7 5 7 5V7zM1 5h15a2 2 0 012 2v10a2 2 0 01-2 2H1a2 2 0 01-2-2V7a2 2 0 012-2z", col: "#AA66FF", t: "AI Form Audit", b: "Client uploads a lift. VOLT generates the pre-report: bar path, tempo, depth, joint angles. You add the human layer." },
              { d: "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z", col: "#3388FF", t: "AI Triage Inbox", b: "Routine questions answered by AI on your behalf. Only complex or emotional conversations escalate to you." },
            ]).map((c, i) => (
              <Reveal key={c.t} delay={i * 0.06}>
                <div className="ch" style={{ background: "#070707", border: "1px solid rgba(255,255,255,0.055)", borderRadius: i === 0 ? "12px 3px 3px 3px" : i === 1 ? "3px 12px 3px 3px" : i === 2 ? "3px 3px 3px 12px" : "3px 3px 12px 3px", padding: "24px 20px", height: "100%" }}>
                  <div style={{ width: 34, height: 34, borderRadius: 8, background: `${c.col}10`, border: `1px solid ${c.col}16`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                    <Ic d={c.d} w={16} h={16} col={c.col} sw={1.6} />
                  </div>
                  <div style={{ color: "#fff", fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{c.t}</div>
                  <div style={{ color: "rgba(255,255,255,0.34)", fontSize: 13, lineHeight: 1.65 }}>{c.b}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* PHOTO BANNER */}
      <section style={{ position: "relative", height: 280, overflow: "hidden", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
        <img src="https://images.unsplash.com/photo-1526506118085-60ce8714f8c5?w=1600&h=600&fit=crop&crop=center" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 40%" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(0,0,0,0.72) 0%,rgba(0,0,0,0.85) 100%)" }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Reveal>
            <div style={{ textAlign: "center", padding: "0 24px" }}>
              <h3 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(22px,4.5vw,46px)", fontWeight: 700, letterSpacing: -0.5, color: "#fff", lineHeight: 1, marginBottom: 10 }}>
                Built by a flight paramedic.<br /><span className="vt">Engineered for the serious.</span>
              </h3>
              <p style={{ color: "rgba(255,255,255,0.42)", fontSize: 15, maxWidth: 480, margin: "0 auto" }}>
                Six validated clinical pathways, HIPAA-grade infrastructure, and a product that earns its price every session.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" style={{ padding: "80px 28px", borderTop: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 48 }}>
              <div style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>Trainer Pricing</div>
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(32px,6vw,60px)", fontWeight: 700, letterSpacing: -1, lineHeight: 0.92, marginBottom: 10 }}>
                Scale your practice.<br /><span className="vt">Not your overhead.</span>
              </h2>
              <p style={{ color: "rgba(255,255,255,0.28)", fontSize: 14 }}>Client app is always free for managed athletes.</p>
            </div>
          </Reveal>
          <div className="price-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
            {[
              { name: "Starter",      price: 49,  clients: "Up to 10 clients",  h: false, cta: "Get Started",    features: ["AI morning briefings", "Plan manager", "Triage inbox", "Auto-progression engine", "Basic analytics"] },
              { name: "Professional", price: 99,  clients: "Up to 30 clients",  h: true,  cta: "Start Free Trial",features: ["Everything in Starter", "AI Form Audit", "Broadcast channel", "Biometric dashboard", "Revenue analytics + Stripe", "Priority support"] },
              { name: "Elite",        price: 199, clients: "Unlimited clients", h: false, cta: "Get Started",    features: ["Everything in Pro", "White-label app", "API access", "Multi-trainer studio", "Custom integrations", "Dedicated onboarding"] },
            ].map((t, i) => (
              <Reveal key={t.name} delay={i * 0.07}>
                <div className="ph" style={{ background: t.h ? "linear-gradient(180deg,#0B0B00,#080808)" : "#080808", border: t.h ? "1px solid rgba(200,255,0,0.2)" : "1px solid rgba(255,255,255,0.06)", borderRadius: 13, overflow: "hidden", height: "100%", position: "relative" }}>
                  {t.h && <div style={{ height: 2, background: "linear-gradient(90deg,transparent,#C8FF00,transparent)" }} />}
                  {t.h && <div style={{ position: "absolute", top: 12, right: 12, background: "#C8FF00", borderRadius: 3, padding: "2px 6px" }}>
                    <span style={{ color: "#000", fontSize: 8, fontWeight: 800, letterSpacing: 1.5 }}>MOST POPULAR</span>
                  </div>}
                  <div style={{ padding: "20px 18px 18px" }}>
                    <div style={{ color: t.h ? "#C8FF00" : "rgba(255,255,255,0.3)", fontSize: 9.5, fontWeight: 600, letterSpacing: 2.5, textTransform: "uppercase", marginBottom: 11 }}>{t.name}</div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 3, marginBottom: 3 }}>
                      <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 44, fontWeight: 700, color: t.h ? "#C8FF00" : "#fff", lineHeight: 1 }}>${t.price}</span>
                      <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 13 }}>/mo</span>
                    </div>
                    <div style={{ color: "rgba(255,255,255,0.26)", fontSize: 12, marginBottom: 16 }}>{t.clients}</div>
                    <div style={{ height: 1, background: "rgba(255,255,255,0.05)", marginBottom: 14 }} />
                    <div style={{ display: "flex", flexDirection: "column", gap: 7, marginBottom: 18 }}>
                      {t.features.map(f => (
                        <div key={f} style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
                          <div style={{ width: 13, height: 13, borderRadius: 3, flexShrink: 0, marginTop: 1.5, background: t.h ? "rgba(200,255,0,0.09)" : "rgba(255,255,255,0.04)", border: `1px solid ${t.h ? "rgba(200,255,0,0.2)" : "rgba(255,255,255,0.07)"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Ic d={CHK} w={7} h={7} col={t.h ? "#C8FF00" : "rgba(255,255,255,0.35)"} sw={2.5} />
                          </div>
                          <span style={{ color: "rgba(255,255,255,0.44)", fontSize: 12, lineHeight: 1.4 }}>{f}</span>
                        </div>
                      ))}
                    </div>
                    <button data-testid={`button-pricing-${t.name.toLowerCase()}`} onClick={goAuth} style={{ width: "100%", background: t.h ? "#C8FF00" : "rgba(255,255,255,0.05)", border: t.h ? "none" : "1px solid rgba(255,255,255,0.08)", borderRadius: 7, padding: "10px 0", color: t.h ? "#000" : "rgba(255,255,255,0.42)", fontFamily: "'Rajdhani',sans-serif", fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>{t.cta.toUpperCase()}</button>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <div style={{ textAlign: "center", marginTop: 16 }}>
            <span style={{ color: "rgba(255,255,255,0.24)", fontSize: 14 }}>
              Training solo? Self-directed access from <span style={{ color: "#C8FF00", fontWeight: 600 }}>$14.99/month.</span>
            </span>
          </div>
        </div>
      </section>

      {/* AFFILIATE TEASER — gated by AFFILIATE_PROGRAM_ENABLED */}
      {affiliateVisible && (
        <section style={{ padding: "80px 28px", borderTop: "1px solid rgba(255,255,255,0.05)", background: "linear-gradient(180deg,#000,#040300)" }}>
          <div style={{ maxWidth: 1100, margin: "0 auto" }}>
            <Reveal>
              <div style={{ textAlign: "center" }}>
                <div style={{ color: "rgba(200,255,0,0.45)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>Affiliate Program</div>
                <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(36px,7vw,72px)", fontWeight: 700, letterSpacing: -1.5, lineHeight: 0.88, marginBottom: 14 }}>
                  REFER ONCE.<br /><span className="vt">EARN FOREVER.</span>
                </h2>
                <p style={{ color: "rgba(255,255,255,0.34)", fontSize: 16, maxWidth: 440, margin: "0 auto 28px", lineHeight: 1.65 }}>
                  30% recurring commission on every subscription — for the life of their account. No minimums. No caps. Free to join.
                </p>
                <a href="/affiliate-program" className="vb" style={{ display: "inline-flex", alignItems: "center", gap: 9, background: "#C8FF00", border: "none", borderRadius: 8, padding: "13px 26px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, letterSpacing: 1.5, textDecoration: "none" }}>
                  <Ic d={BOLT} w={13} h={13} col="#000" fill="#000" sw={0} />
                  SEE COMMISSION TIERS &amp; APPLY
                </a>
              </div>
            </Reveal>
          </div>
        </section>
      )}

      {/* FINAL CTA */}
      <section style={{ position: "relative", padding: "100px 28px", textAlign: "center", borderTop: "1px solid rgba(255,255,255,0.05)", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, zIndex: 0 }}>
          <img src="https://images.unsplash.com/photo-1576678927484-cc907957088c?w=1600&h=800&fit=crop&crop=center" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.07 }} />
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,#000 0%,rgba(0,0,0,0.88) 50%,#000 100%)" }} />
          <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 560, height: 260, background: "radial-gradient(ellipse,rgba(200,255,0,0.05),transparent 70%)" }} />
        </div>
        <Reveal sx={{ position: "relative", zIndex: 1 }}>
          <div style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 16 }}>The Standard</div>
          <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(48px,9vw,92px)", fontWeight: 700, letterSpacing: -2, lineHeight: 0.86, color: "#fff", marginBottom: 22 }}>
            BUILT FOR<br /><span className="vt">THE 1%</span><br /><span style={{ color: "rgba(255,255,255,0.12)" }}>OF ATHLETES.</span>
          </h2>
          <p style={{ color: "rgba(255,255,255,0.32)", fontSize: 16, maxWidth: 360, margin: "0 auto 28px", lineHeight: 1.65 }}>
            14 days free. No credit card. No commitment.
          </p>
          {emailDone ? (
            <div style={{ background: "rgba(0,232,122,0.06)", border: "1px solid rgba(0,232,122,0.18)", borderRadius: 9, padding: "12px 20px", display: "inline-flex", gap: 9, alignItems: "center" }}>
              <Ic d={CHK} w={14} h={14} col="#00E87A" sw={2.5} /><span style={{ color: "#00E87A", fontWeight: 600 }}>You're on the list.</span>
            </div>
          ) : (
            <div style={{ maxWidth: 360, margin: "0 auto" }}>
              <div style={{ display: "flex", gap: 7 }}>
                <input
                  data-testid="input-cta-email"
                  value={emailCTA}
                  onChange={e => { setEmailCTA(e.target.value); if (emailError) setEmailError(""); }}
                  onKeyDown={e => { if (e.key === "Enter") handleJoin(); }}
                  placeholder="Enter your email"
                  style={{ flex: 1, background: "rgba(255,255,255,0.05)", border: `1px solid ${emailError ? "rgba(255,80,80,0.5)" : "rgba(255,255,255,0.08)"}`, borderRadius: 7, padding: "12px 13px", color: "#fff", fontSize: 13, outline: "none" }}
                />
                <button
                  data-testid="button-cta-join"
                  className="vb"
                  onClick={handleJoin}
                  disabled={emailLoading}
                  style={{ background: "#C8FF00", border: "none", borderRadius: 7, padding: "12px 16px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 12, fontWeight: 700, letterSpacing: 1, flexShrink: 0, opacity: emailLoading ? 0.7 : 1 }}
                >
                  {emailLoading ? "…" : "JOIN"}
                </button>
              </div>
              {emailError && (
                <div data-testid="text-cta-email-error" style={{ color: "rgba(255,100,100,0.85)", fontSize: 12, marginTop: 7, textAlign: "left" }}>{emailError}</div>
              )}
            </div>
          )}
        </Reveal>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: "1px solid rgba(255,255,255,0.05)", padding: "26px 28px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 22, height: 22, borderRadius: 5, background: "#C8FF00", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Ic d={BOLT} w={11} h={11} col="#000" fill="#000" sw={0} />
            </div>
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 3 }}>VOLT AI</span>
          </div>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            {["Privacy", "Terms", "Support"].map(l => (
              <a key={l} href="#" className="na" style={{ color: "rgba(255,255,255,0.2)", fontSize: 13 }}>{l}</a>
            ))}
            {affiliateVisible && (
              <a href="/affiliate-program" className="na" style={{ color: "rgba(255,255,255,0.2)", fontSize: 13 }}>Affiliate Program</a>
            )}
          </div>
          <div style={{ color: "rgba(255,255,255,0.14)", fontSize: 12 }}>© 2026 VOLT AI. All rights reserved.</div>
        </div>
      </footer>
    </>
  );
}
