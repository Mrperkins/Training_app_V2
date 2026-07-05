// Aithos redesign runtime — verbatim port of the design handoff's
// shared.jsx + motion.jsx (claude.ai/design export). Mock data constants
// are the DEFAULTS the screens render until real data is threaded in.
/* eslint-disable */
// @ts-nocheck
import { useState, useEffect, useRef } from "react";

// Shared atoms for the three directions: brand mark, icons, mock data,
// charts, density helper. Each direction imports these and styles them
// via tokens — the atoms never reference colors themselves.

// ─── Brand mark: "Aithōs.Fit" with macron over the o ────────────
// Rendered as text so each direction can swap the font.
function AithosWordmark({ size = 22, color = 'currentColor', tracking = 0.02, family, weight = 600, subtle }) {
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

// ─── Mock data ─────────────────────────────────────────────────
const HRV_TREND = [54, 58, 61, 55, 67, 71, 68, 70, 66, 72, 75, 71, 74, 78];
const RECOV_WEEK = [62, 71, 58, 84, 67, 79, 88];
const WEEK_DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const STRENGTH_TRAJECTORY = Array.from({length: 26}, (_, i) =>
  100 + i * 1.2 + Math.sin(i * 0.4) * 4 + (i > 14 ? (i - 14) * 0.6 : 0)
);
const VOLUME_BY_MUSCLE = [
  { name: 'Chest', sets: 18, target: 16, color: 0 },
  { name: 'Back', sets: 22, target: 20, color: 0 },
  { name: 'Legs', sets: 24, target: 22, color: 0 },
  { name: 'Shoulders', sets: 12, target: 14, color: 1 },
  { name: 'Arms', sets: 14, target: 12, color: 0 },
  { name: 'Core', sets: 9, target: 10, color: 1 },
];

const TODAY_WORKOUT = {
  name: 'Lower Body · Strength',
  block: 'Block 4 · Week 2',
  duration: 62,
  exercises: [
    { name: 'Back Squat', sets: '4 × 5', load: '102 kg', img: '/redesign-img/back-squat.jpg' },
    { name: 'Romanian Deadlift', sets: '3 × 8', load: '88 kg', img: '/redesign-img/romanian-deadlift.jpg' },
    { name: 'Bulgarian Split Squat', sets: '3 × 10', load: '24 kg', img: '/redesign-img/back-squat.jpg' },
    { name: 'Hip Thrust', sets: '3 × 12', load: '110 kg', img: '/redesign-img/back-squat.jpg' },
    { name: 'Standing Calf Raise', sets: '4 × 12', load: '60 kg', img: '/redesign-img/back-squat.jpg' },
  ],
};

const MEALS = [
  { time: '7:42', name: 'Greek yogurt, berries, walnuts', kcal: 380, p: 28, c: 32, f: 16 },
  { time: '12:15', name: 'Grilled chicken, quinoa, kale', kcal: 540, p: 48, c: 52, f: 14 },
  { time: '15:30', name: 'Apple, almond butter', kcal: 220, p: 6, c: 26, f: 12 },
  { time: '19:10', name: 'Salmon, sweet potato, broccoli', kcal: 620, p: 44, c: 58, f: 22 },
];

const SUPPLEMENTS = [
  { name: 'Creatine Monohydrate', dose: '5 g', timing: 'AM', taken: true },
  { name: 'Vitamin D3 + K2', dose: '4000 IU', timing: 'AM w/ fat', taken: true },
  { name: 'Omega-3 (EPA/DHA)', dose: '2 g', timing: 'PM', taken: false },
  { name: 'Magnesium Glycinate', dose: '400 mg', timing: 'Pre-bed', taken: false },
];


// Motion + interactivity helpers shared by all three directions.
// Exposes hooks: useCountUp, useDraw, useInView, useNow, useTimer, useTicker,
// plus a global keyframes stylesheet.

if (typeof document !== 'undefined' && !document.getElementById('aithos-motion-css')) {
  const s = document.createElement('style');
  s.id = 'aithos-motion-css';
  s.textContent = `
    @keyframes aithos-pulse-soft { 0%,100%{opacity:.42; transform:scale(1)} 50%{opacity:1; transform:scale(1.18)} }
    @keyframes aithos-pulse-dot { 0%,100%{opacity:.95; transform:scale(1)} 50%{opacity:.6; transform:scale(1.5)} }
    @keyframes aithos-heartbeat { 0%,100%{transform:scale(1)} 14%{transform:scale(1.18)} 28%{transform:scale(1)} 42%{transform:scale(1.13)} 70%{transform:scale(1)} }
    @keyframes aithos-fade-up { 0%{opacity:0; transform:translateY(8px)} 100%{opacity:1; transform:translateY(0)} }
    @keyframes aithos-shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
    @keyframes aithos-rotate { 0%{transform:rotate(0)} 100%{transform:rotate(360deg)} }
    @keyframes aithos-bar-grow { 0%{transform:scaleY(0); transform-origin:bottom} 100%{transform:scaleY(1)} }
    @keyframes aithos-wave-pulse { 0%,100%{opacity:.4} 50%{opacity:1} }
    @keyframes aithos-blink { 0%,49%{opacity:1} 50%,100%{opacity:0} }
    .a-pulse-dot { animation: aithos-pulse-dot 1.8s ease-in-out infinite; }
    .a-pulse-soft { animation: aithos-pulse-soft 2.4s ease-in-out infinite; }
    .a-heartbeat { animation: aithos-heartbeat 1.4s ease-in-out infinite; }
    .a-spin { animation: aithos-rotate 8s linear infinite; }
    .a-blink { animation: aithos-blink 1.1s steps(2,end) infinite; }
    .a-tappable { transition: transform .15s, opacity .15s; cursor: pointer; }
    .a-tappable:hover { opacity: .85; }
    .a-tappable:active { transform: scale(.97); }
  `;
  document.head.appendChild(s);
}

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
const ADHERENCE_30 = (() => {
  // 30 days; 0=none, 1=light, 2=on plan, 3=overshoot
  const seed = [2,3,2,1,0,2,3,2,2,3,2,0,1,2,3,3,2,1,2,3,2,3,3,2,1,0,2,3,3,2];
  return seed;
})();

const SLEEP_STAGES = {
  deep: 1.8, rem: 1.6, light: 3.9, awake: 0.4, // total 7.7h
};

const HR_LIVE = [62,64,68,72,76,82,89,95,98,102,106,108,112,115,118,122,128,134,141,148,152,158,162,166,168,165,162,158,154,150,146,142,138,135,131,128,125];

const LIFT_SERIES = {
  squat: [110, 112, 110, 115, 118, 117, 120, 122, 125, 128, 130, 132, 135, 138, 142, 145, 147, 150, 152, 152.5],
  bench: [82, 84, 85, 85, 87, 88, 90, 92, 92, 95, 97, 98, 100, 102, 103, 105, 105, 107, 107, 107.5],
  deadlift: [150, 155, 158, 160, 162, 165, 168, 170, 172, 175, 178, 180, 182, 182, 183, 185, 184, 185, 185, 185],
  press: [55, 57, 58, 60, 62, 62, 64, 65, 67, 68, 70, 71, 72, 73, 75, 75, 76, 77, 77, 77.5],
};

const BODY_COMP = {
  weight: [76.2, 76.0, 75.9, 75.7, 75.6, 75.4, 75.5, 75.3, 75.2, 75.0, 74.9, 74.8],
  leanMass: [62.8, 62.9, 63.0, 63.1, 63.2, 63.4, 63.5, 63.6, 63.7, 63.8, 63.9, 64.1],
  bodyFat: [17.6, 17.2, 16.9, 16.7, 16.6, 16.3, 16.0, 15.9, 15.6, 15.4, 15.1, 14.9],
};

const HYDRATION_DAY = [
  { h: '6a', ml: 250 }, { h: '8a', ml: 400 }, { h: '10a', ml: 0 },
  { h: '12p', ml: 350 }, { h: '2p', ml: 250 }, { h: '4p', ml: 0 },
  { h: '6p', ml: 300 }, { h: '8p', ml: 200 },
];

const MICRO = [
  { name: 'Iron',   val: 14.8, goal: 18, unit: 'mg' },
  { name: 'Fiber',  val: 28,   goal: 35, unit: 'g' },
  { name: 'Sodium', val: 2.1,  goal: 2.3, unit: 'g' },
  { name: 'Omega-3',val: 1.8,  goal: 2.5, unit: 'g' },
];

const COACH_MESSAGES = [
  { from: 'Dr. K · Coach', body: "Loved your last squat session — bar path was textbook. Push 105 next time.", time: '8:14a', unread: true },
  { from: 'Aithōs AI',     body: "Sleep latency is creeping up. Try cutting caffeine after 13:00 this week.", time: '7:02a' },
];

const UPCOMING = [
  { d: 'Wed', date: 'May 21', name: 'Upper Body · Hypertrophy', min: 58, kind: 'push' },
  { d: 'Thu', date: 'May 22', name: 'Zone 2 · Cardio', min: 45, kind: 'cardio' },
  { d: 'Fri', date: 'May 23', name: 'Lower Body · Power', min: 65, kind: 'pull' },
];



export {
  AithosWordmark, Icon,
  HRV_TREND, RECOV_WEEK, WEEK_DAYS, STRENGTH_TRAJECTORY, VOLUME_BY_MUSCLE,
  TODAY_WORKOUT, MEALS, SUPPLEMENTS,
  useCountUp, useDraw, useTimer, useNow, formatMMSS,
  ADHERENCE_30, SLEEP_STAGES, HR_LIVE, LIFT_SERIES, BODY_COMP, HYDRATION_DAY, MICRO,
  COACH_MESSAGES, UPCOMING,
};
