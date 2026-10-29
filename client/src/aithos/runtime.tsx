// Aithos redesign runtime — verbatim port of the design handoff's
// shared.jsx + motion.jsx (claude.ai/design export). Mock data constants
// are the DEFAULTS the screens render until real data is threaded in.
/* eslint-disable */
// @ts-nocheck
import { useState, useEffect, useRef } from "react";
import { useTenant } from "@/lib/tenant";

// Shared atoms for the three directions: brand mark, icons, mock data,
// charts, density helper. Each direction imports these and styles them
// via tokens — the atoms never reference colors themselves.

// ─── Brand mark: "Aithōs.Fit" with macron over the o ────────────
// Rendered as text so each direction can swap the font.
function AithosWordmark({ size = 22, color = 'currentColor', tracking = 0.02, family, weight = 600, subtle }) {
  // In a coach's white-label app the mark is their app's name (and logo).
  const { tenant } = useTenant();
  if (tenant) {
    return (
      <span data-testid="text-brand-mark" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4em',
        fontFamily: family, fontWeight: weight, color, fontSize: size, letterSpacing: `${Math.min(tracking, 0.04)}em`, lineHeight: 1 }}>
        {tenant.logoUrl && <img src={tenant.logoUrl} alt="" style={{ height: '1.3em', width: 'auto', borderRadius: 4 }}/>}
        <span>{tenant.appName}</span>
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 0,
      fontFamily: family, fontWeight: weight, color,
      fontSize: size, letterSpacing: `${tracking}em`, lineHeight: 1 }}>
      <span>Aith</span>
      <span style={{ position: 'relative', display: 'inline-block' }}>
        ō
      </span>
      <span>s</span>
      {!subtle && <span style={{ opacity: 0.42, marginLeft: '0.18em', fontWeight: weight - 100 }}>.Fit</span>}
    </span>
  );
}

// ─── Icons — single line, 1.5 stroke, sober geometric ──────────
function Icon({ name, size = 18, color = 'currentColor', stroke = 1.5 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: color, strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const M = {
    home: <svg {...p}><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-7h-6v7H4a1 1 0 01-1-1v-9z"/></svg>,
    pulse: <svg {...p}><path d="M3 12h4l2-6 4 12 2-6h6"/></svg>,
    chart: <svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>,
    plate: <svg {...p}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/></svg>,
    user: <svg {...p}><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>,
    bell: <svg {...p}><path d="M6 16V10a6 6 0 0112 0v6l2 2H4l2-2z"/><path d="M10 21h4"/></svg>,
    moon: <svg {...p}><path d="M21 13a8 8 0 11-10-10 7 7 0 0010 10z"/></svg>,
    flame: <svg {...p}><path d="M12 3c1 4 5 5 5 10a5 5 0 11-10 0c0-2 1-3 2-4-1 4 3 3 3 6 0-3 1-7 0-12z"/></svg>,
    bolt: <svg {...p}><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>,
    timer: <svg {...p}><circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6"/></svg>,
    arrow: <svg {...p}><path d="M5 12h14M13 6l6 6-6 6"/></svg>,
    arrowUp: <svg {...p}><path d="M7 14l5-5 5 5"/></svg>,
    arrowDn: <svg {...p}><path d="M7 10l5 5 5-5"/></svg>,
    arrowLeft: <svg {...p}><path d="M19 12H5M11 18l-6-6 6-6"/></svg>,
    menu: <svg {...p}><path d="M4 7h16M4 12h16M4 17h16"/></svg>,
    plus: <svg {...p}><path d="M12 5v14M5 12h14"/></svg>,
    minus: <svg {...p}><path d="M5 12h14"/></svg>,
    check: <svg {...p}><path d="M4 12l5 5L20 6"/></svg>,
    droplet: <svg {...p}><path d="M12 3l-5 7a6 6 0 1010 0l-5-7z"/></svg>,
    leaf: <svg {...p}><path d="M4 20c0-9 7-16 16-16-1 9-7 16-16 16z"/><path d="M4 20c4-4 8-8 12-12"/></svg>,
    dumbbell: <svg {...p}><path d="M3 10v4M21 10v4M6 7v10M18 7v10M6 12h12"/></svg>,
    breath: <svg {...p}><path d="M3 12c3 0 4-4 9-4s6 4 9 4-4 4-9 4-6-4-9-4z"/></svg>,
    eye: <svg {...p}><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>,
    settings: <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.4 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.4 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1A1.7 1.7 0 008.1 19a1.7 1.7 0 00-1.9.4l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.4-1.9 1.7 1.7 0 00-1.5-1H2a2 2 0 110-4h.1a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.4-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.4H8a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.4l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.4 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>,
    apple: <svg {...p}><path d="M12 8c0-3 2-5 5-5-1 3-2 5-5 5z"/><path d="M17 11c-2-2-5-2-5 1-1-3-4-3-5-1-2 3 0 9 3 10 1 0 2-1 2-1s1 1 2 1c3-1 5-7 3-10z"/></svg>,
    sparkle: <svg {...p}><path d="M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3z"/></svg>,
    clipboard: <svg {...p}><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/></svg>,
  };
  return M[name] || null;
}

// ─── Animation hooks ───────────────────────────────────────────
function useCountUp(target, duration = 1200, start = 0, deps = []) {
  const [v, setV] = useState(start);
  useEffect(() => {
    let raf, t0;
    const step = (t) => {
      if (!t0) t0 = t;
      const p = Math.min((t - t0) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(start + (target - start) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration, ...deps]);
  return v;
}

function useDraw(duration = 1400, delay = 200, deps = []) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf, t0, startMs = performance.now() + delay;
    const step = (t) => {
      if (t < startMs) { raf = requestAnimationFrame(step); return; }
      if (!t0) t0 = t;
      const x = Math.min((t - t0) / duration, 1);
      setP(1 - Math.pow(1 - x, 3));
      if (x < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return p;
}

// Live ticking timer ("now"); useful for rest countdowns and clocks.
function useTimer(initialSec, running = true, onZero) {
  const [sec, setSec] = useState(initialSec);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSec((s) => {
        if (s <= 0) { onZero && onZero(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);
  const reset = (n) => setSec(n);
  return [sec, reset];
}

function useNow(intervalMs = 1000) {
  const [t, setT] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return t;
}

function formatMMSS(totalSec) {
  const m = Math.floor(totalSec / 60), s = totalSec % 60;
  return `${m}:${String(s).padStart(2,'0')}`;
}

// ─── Extended mock data — adherence heatmap, sleep stages, weekly bars

export {
  AithosWordmark, Icon,
  useCountUp, useDraw, useTimer, useNow, formatMMSS,
};
