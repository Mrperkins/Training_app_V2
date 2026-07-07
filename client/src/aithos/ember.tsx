/* eslint-disable */
// @ts-nocheck
import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import {
  AithosWordmark, Icon,
  useCountUp, useDraw, useTimer, formatMMSS,
  ADHERENCE_30, SLEEP_STAGES, HR_LIVE, HYDRATION_DAY,
} from "./runtime";
import { useAithosData } from "./data";

// EMBER — Hardware Luxury direction
// Eight Sleep / Tonal DNA. Obsidian + bone + ember orange + brass.
// Hanken Grotesk + Newsreader serif accent. Warm, tactile, premium.

const emberTokens = (mode) => {
  if (mode === 'light') return {
    bg: '#F6F1E8', surface: '#FFFCF6', surface2: '#F0E9DC',
    line: 'rgba(26,20,16,0.10)', line2: 'rgba(26,20,16,0.05)',
    t1: '#1A1410', t2: '#5A4E40', t3: '#8C7E6C',
    accent: '#C24A1F', accent2: '#E07A4F', gold: '#9B7A3F',
    pos: '#5E7A4F', warn: '#B5862E', alert: '#A8392A',
    chip: 'rgba(26,20,16,0.06)',
  };
  return {
    bg: '#0B0907', surface: '#15110C', surface2: '#1E1813',
    line: 'rgba(240,228,206,0.08)', line2: 'rgba(240,228,206,0.04)',
    t1: '#F0E4CE', t2: '#B5A78F', t3: '#6E6353',
    accent: '#E55A2B', accent2: '#F08B5C', gold: '#C9A96E',
    pos: '#94B07A', warn: '#D9B070', alert: '#D87063',
    chip: 'rgba(240,228,206,0.06)',
  };
};

const emberFont = {
  body: '"Hanken Grotesk", -apple-system, system-ui, sans-serif',
  display: '"Newsreader", "Source Serif Pro", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

// ─── Atoms ─────────────────────────────────────────────────────
function EPanel({ T, d=1, children, style, pad=18 }) {
  return <div style={{
    background: T.surface, borderRadius: 16,
    border: `1px solid ${T.line}`, padding: pad * d, ...style,
  }}>{children}</div>;
}
function ELabel({ T, children }) {
  return <div style={{
    fontFamily: emberFont.body, fontSize: 11, letterSpacing: '0.18em',
    color: T.t3, textTransform: 'uppercase', fontWeight: 500,
  }}>{children}</div>;
}
function EDisplay({ T, children, size=28, color, italic=false, weight=400, style }) {
  return <div style={{
    fontFamily: emberFont.display, fontSize: size, fontWeight: weight,
    color: color || T.t1, letterSpacing: '-0.01em', lineHeight: 1.05,
    fontStyle: italic ? 'italic' : 'normal', ...style,
  }}>{children}</div>;
}

// area chart with warm gradient — animated stroke draw
function EArea({ T, data, h=80, w=320, color, gradId='emberA' }) {
  const min = Math.min(...data), max = Math.max(...data);
  const pad = (max-min) * 0.2 || 1;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const area = line + ` L${w},${h} L0,${h} Z`;
  const c = color || T.accent;
  const pathRef = useRef(null);
  const [len, setLen] = useState(0);
  useEffect(() => { if (pathRef.current) setLen(pathRef.current.getTotalLength()); }, [data]);
  const p = useDraw(1600, 250, [data]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={c} stopOpacity="0.32"/>
          <stop offset="100%" stopColor={c} stopOpacity="0"/>
        </linearGradient>
        <clipPath id={gradId+'-clip'}>
          <rect x="0" y="0" width={w * p} height={h}/>
        </clipPath>
      </defs>
      <path d={area} fill={`url(#${gradId})`} clipPath={`url(#${gradId}-clip)`}/>
      <path ref={pathRef} d={line} stroke={c} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - p)}/>
      {p > 0.95 && (
        <>
          <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="4" fill={c}/>
          <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="9" fill={c} opacity="0.3" className="a-pulse-soft"/>
        </>
      )}
    </svg>
  );
}

function ERing({ T, value, max=100, size=140, stroke=8, label, color, font, suffix }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(value / max, 1);
  const col = color || T.accent;
  const p = useDraw(1600, 250, [value]);
  const n = useCountUp(value, 1400, 0, [value]);
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} stroke={T.line} strokeWidth={stroke} fill="none"/>
        <circle cx={size/2} cy={size/2} r={r} stroke={col} strokeWidth={stroke} fill="none"
          strokeDasharray={`${pct * c * p} ${c}`} strokeLinecap="round"/>
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <span style={{ fontFamily: font || emberFont.display, fontSize: size * 0.34, fontWeight: 400, color: T.t1, letterSpacing: '-0.03em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{Math.round(n)}{suffix}</span>
        {label && <span style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, textTransform: 'uppercase', letterSpacing: '0.2em', marginTop: 6, fontWeight: 500 }}>{label}</span>}
      </div>
    </div>
  );
}

// ─── Dense additions ──────────────────────────────────────────
function EHeatmap({ T, data = ADHERENCE_30 }) {
  const colors = [T.chip, `${T.accent}33`, `${T.accent}80`, T.accent];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(15, 1fr)', gap: 4 }}>
      {data.map((v, i) => (
        <div key={i} style={{
          aspectRatio: '1/1', borderRadius: 4,
          background: colors[v] || colors[0], opacity: v === 0 ? 0.55 : 1,
          animation: `aithos-fade-up .4s ease-out ${i * 15}ms both`,
        }}/>
      ))}
    </div>
  );
}

function ESleepArch({ T, stages = SLEEP_STAGES }) {
  const segs = [
    { k: 'Deep', v: stages.deep, c: T.accent },
    { k: 'REM',  v: stages.rem, c: T.accent2 },
    { k: 'Light',v: stages.light, c: T.gold },
    { k: 'Awake',v: stages.awake, c: T.t3 },
  ];
  const p = useDraw(1300, 100);
  return (
    <div>
      <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', background: T.chip }}>
        {segs.map(s => (
          <div key={s.k} style={{ flex: `${s.v} 0 0`, background: s.c, transform: `scaleX(${p})`, transformOrigin: 'left' }}/>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 14 }}>
        {segs.map(s => (
          <div key={s.k}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 7, height: 7, borderRadius: 3.5, background: s.c }}/>
              <span style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 500 }}>{s.k}</span>
            </div>
            <div style={{ fontFamily: emberFont.display, fontSize: 18, color: T.t1, marginTop: 4, letterSpacing: '-0.01em' }}>
              {Math.floor(s.v)}h{Math.round((s.v % 1) * 60).toString().padStart(2,'0')}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ERestTimer({ T, totalSec = 90 }) {
  const [sec] = useTimer(totalSec, true);
  const pct = 1 - (sec / totalSec);
  const size = 140, stroke = 6, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} stroke={T.line} strokeWidth={stroke} fill="none"/>
        <circle cx={size/2} cy={size/2} r={r} stroke={T.accent} strokeWidth={stroke} fill="none"
          strokeDasharray={`${pct * c} ${c}`} strokeLinecap="round"
          style={{ transition: 'stroke-dasharray .9s linear' }}/>
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, letterSpacing: '0.22em', textTransform: 'uppercase', fontWeight: 500 }}>Resting</span>
        <span style={{ fontFamily: emberFont.display, fontSize: 36, color: T.t1, fontWeight: 400, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>{formatMMSS(sec)}</span>
        <span style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t2, marginTop: 6 }}>of {Math.floor(totalSec / 60)}:{(totalSec % 60).toString().padStart(2,'0')}</span>
      </div>
    </div>
  );
}

function EHRLive({ T, data = HR_LIVE }) {
  const w = 280, h = 56;
  const min = Math.min(...data), max = Math.max(...data);
  const pad = 6;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block' }}>
      <path d={line} stroke={T.accent} strokeWidth="1.75" fill="none" strokeLinecap="round"/>
      <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="3.5" fill={T.accent}/>
      <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="9" fill={T.accent} opacity="0.32" className="a-pulse-soft"/>
    </svg>
  );
}

function ELiftMini({ T, data, name, value, delta }) {
  const w = 120, h = 30;
  const min = Math.min(...data), max = Math.max(...data);
  const ys = data.map(v => h - ((v - min) / (max - min || 1)) * h);
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  return (
    <div style={{ padding: '14px', background: 'transparent', border: `1px solid ${T.line}`, borderRadius: 12 }}>
      <div style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500 }}>{name}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 6 }}>
        <span style={{ fontFamily: emberFont.display, fontSize: 22, color: T.t1, letterSpacing: '-0.02em', lineHeight: 1 }}>{value}</span>
        <span style={{ fontFamily: emberFont.body, fontSize: 10, color: T.pos, fontWeight: 600 }}>{delta}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block', marginTop: 8, height: 28 }}>
        <path d={line} stroke={T.accent} strokeWidth="1.75" fill="none" strokeLinecap="round"/>
        <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="2.5" fill={T.accent}/>
      </svg>
    </div>
  );
}

function EHydroBars({ T, data = HYDRATION_DAY }) {
  const max = Math.max(...data.map(d => d.ml), 500);
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', height: 84 }}>
      {data.map((d, i) => (
        <div key={d.h} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
          <span style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, fontVariantNumeric: 'tabular-nums' }}>{d.ml > 0 ? d.ml : '·'}</span>
          <div style={{ width: '100%', height: (d.ml / max) * 56, background: d.ml > 0 ? T.accent : T.line, borderRadius: 3,
            animation: `aithos-bar-grow .6s ease-out ${i * 60}ms both` }}/>
          <span style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3 }}>{d.h}</span>
        </div>
      ))}
    </div>
  );
}

function EMicroRing({ T, value, max, label, unit, color }) {
  const size = 60, stroke = 4, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = Math.min(value / max, 1);
  const p = useDraw(1500, 200, [value]);
  const col = color || T.accent;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size/2} cy={size/2} r={r} stroke={T.line} strokeWidth={stroke} fill="none"/>
          <circle cx={size/2} cy={size/2} r={r} stroke={col} strokeWidth={stroke} fill="none"
            strokeDasharray={`${pct * c * p} ${c}`} strokeLinecap="round"/>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontFamily: emberFont.display, fontSize: 14, color: T.t1, letterSpacing: '-0.02em' }}>{Math.round(pct * 100)}%</span>
        </div>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: 500 }}>{label}</div>
        <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t1, marginTop: 2 }}>{value}{unit}</div>
      </div>
    </div>
  );
}

function EHeader({ T, kicker, title, sub, italic=true }) {
  const [, navigate] = useLocation();
  return (
    <div style={{ padding: '14px 24px 22px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <button
          onClick={() => window.dispatchEvent(new Event("volt:open-menu"))}
          aria-label="Open menu"
          style={{ width: 36, height: 36, borderRadius: 18, background: T.surface, border: `1px solid ${T.line}`, cursor: 'pointer',
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="menu" size={16} color={T.t2}/>
        </button>
        <AithosWordmark family={emberFont.body} size={14} weight={600} color={T.t2} tracking={0.18} subtle/>
        <button
          onClick={() => navigate("/inbox")}
          aria-label="Inbox"
          style={{ width: 36, height: 36, borderRadius: 18, background: T.surface, border: `1px solid ${T.line}`, cursor: 'pointer',
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="bell" size={16} color={T.t2}/>
        </button>
      </div>
      {kicker && <ELabel T={T}>{kicker}</ELabel>}
      <EDisplay T={T} size={32} italic={italic} weight={400}>{title}</EDisplay>
      {sub && <div style={{ fontFamily: emberFont.body, fontSize: 13, color: T.t2, marginTop: 8, lineHeight: 1.5 }}>{sub}</div>}
    </div>
  );
}

const ROUTES = { home: "/", recovery: "/recovery-hub", workout: "/train", progress: "/progress", nutrition: "/nutrition" };

function ETabs({ T, active='home' }) {
  const [, navigate] = useLocation();
  const items = [
    { id: 'home', n: 'home', l: 'Today' },
    { id: 'recovery', n: 'pulse', l: 'Recovery' },
    { id: 'workout', n: 'dumbbell', l: 'Train' },
    { id: 'progress', n: 'chart', l: 'Progress' },
    { id: 'nutrition', n: 'apple', l: 'Nutrition' },
  ];
  return (
    <div style={{ background: T.bg, paddingBottom: "max(16px, env(safe-area-inset-bottom))", paddingTop: 6, borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: 'flex' }}>
        {items.map(it => {
          const on = it.id === active;
          return (
            <div key={it.id} onClick={() => navigate(ROUTES[it.id])} style={{ flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', padding: '12px 0 6px', gap: 5, cursor: 'pointer' }}>
              <div style={{ width: 30, height: 30, borderRadius: 15, background: on ? T.accent : 'transparent',
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={it.n} size={18} color={on ? '#fff' : T.t3} stroke={1.6}/>
              </div>
              <span style={{ fontFamily: emberFont.body, fontSize: 10, color: on ? T.t1 : T.t3, fontWeight: on ? 600 : 400, letterSpacing: '0.04em' }}>{it.l}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EScreen({ T, children, active }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", background: T.bg }}>
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column',
        background: T.bg, color: T.t1, fontFamily: emberFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, overflow: 'auto', overscrollBehavior: 'contain' }}>{children}</div>
        <ETabs T={T} active={active}/>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────
// HOME
// ───────────────────────────────────────────────────────────────
function EmberHome({ mode='dark', d=1 }) {
  const T = emberTokens(mode);
  const D = useAithosData();
  const [, navigate] = useLocation();
  return (
    <EScreen T={T} active="home">
      <EHeader T={T} kicker={D.kickerShort} title={`${D.greeting}, ${D.firstName}.`} sub="Primed for strength. Your body is asking for it."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Hero — recovery ring + reading */}
        <EPanel T={T} d={d} pad={24} style={{ background: T.surface, position: 'relative', overflow: 'hidden' }}>
          {/* glow */}
          <div style={{ position: 'absolute', top: -60, right: -60, width: 220, height: 220, borderRadius: '50%',
            background: `radial-gradient(circle, ${T.accent}26, transparent 70%)` }}/>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 22 }}>
            <ERing T={T} value={D.readinessPct} size={130} stroke={7}/>
            <div style={{ flex: 1 }}>
              <ELabel T={T}>Recovery</ELabel>
              <EDisplay T={T} size={26} italic weight={400} color={T.t1}>{D.readinessLabel}.</EDisplay>
              <div style={{ fontFamily: emberFont.body, fontSize: 12, color: T.t2, marginTop: 6, lineHeight: 1.5 }}>
                Higher than 82% of your last month.
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                <div style={{ padding: '4px 9px', borderRadius: 99, background: T.chip,
                  fontFamily: emberFont.body, fontSize: 10, color: T.t1, fontWeight: 500 }}>HRV {D.hrv}ms</div>
                <div style={{ padding: '4px 9px', borderRadius: 99, background: T.chip,
                  fontFamily: emberFont.body, fontSize: 10, color: T.t1, fontWeight: 500 }}>RHR {D.rhr}</div>
              </div>
            </div>
          </div>
        </EPanel>

        {/* Today's session */}
        <EPanel T={T} d={d} pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: 180 }}>
            <img src="/redesign-img/deadlift.jpg" alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.6) saturate(1.1)' }}/>
            <div style={{ position: 'absolute', inset: 0,
              background: `linear-gradient(180deg, transparent 30%, ${mode === 'dark' ? 'rgba(21,17,12,0.96)' : 'rgba(255,252,246,0.95)'} 100%)` }}/>
            <div style={{ position: 'absolute', left: 20, top: 16 }}>
              <span style={{ display: 'inline-block', padding: '5px 11px', borderRadius: 99,
                background: T.accent, color: '#fff', fontFamily: emberFont.body, fontSize: 10,
                fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase' }}>Today · 09:30</span>
            </div>
            <div style={{ position: 'absolute', left: 20, bottom: 16, right: 20 }}>
              <EDisplay T={T} size={22} italic weight={400}>{D.todayWorkout?.name ?? "—"}</EDisplay>
              <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2, marginTop: 5, letterSpacing: '0.06em' }}>
                {D.todayWorkout?.block ?? "—"} · {D.todayWorkout?.exercises?.length ?? 0} exercises · {D.todayWorkout?.duration ?? "—"} min
              </div>
            </div>
          </div>
          <div style={{ padding: '16px 18px' }}>
            <button onClick={() => navigate("/workout")} style={{ width: '100%', padding: '14px 0', background: T.accent, color: '#fff', border: 'none',
              borderRadius: 12, fontFamily: emberFont.body, fontSize: 14, fontWeight: 600, letterSpacing: '0.02em',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <Icon name="bolt" size={15} color="#fff" stroke={2}/>
              Begin session
            </button>
          </div>
        </EPanel>

        {/* AI read */}
        <EPanel T={T} d={d} pad={20} style={{ borderLeft: `2px solid ${T.gold}` }}>
          <ELabel T={T}>Your read · this morning</ELabel>
          <div style={{ fontFamily: emberFont.display, fontSize: 18, color: T.t1, marginTop: 8, lineHeight: 1.45, fontStyle: 'italic' }}>
            {D.aiRead ?? `"Your nervous system woke up calm and confident. The squat
            programming wants you today. Push the working sets — eat the
            extra 250 kcal."`}
          </div>
          <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, marginTop: 12, letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 500 }}>
            — Coach AI · informed by Whoop, sleep, plan
          </div>
        </EPanel>

        {/* AI Coach + Pathway quick access */}
        <div style={{ display: 'flex', gap: 10 }}>
          <EPanel T={T} d={d} pad={16} style={{ flex: 1 }}>
            <div onClick={() => navigate("/coach-hub")} style={{ cursor: 'pointer' }} data-testid="card-today-coach-team">
              <Icon name="sparkle" size={16} color={T.accent}/>
              <div style={{ fontFamily: emberFont.display, fontSize: 18, color: T.t1, marginTop: 8, fontStyle: 'italic' }}>Your Coaching Team</div>
              <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2, marginTop: 4, lineHeight: 1.4 }}>Trainer, nutritionist, PT &amp; more — one shared brain</div>
            </div>
          </EPanel>
          <EPanel T={T} d={d} pad={16} style={{ flex: 1 }}>
            <div onClick={() => navigate("/profile?pathway=change")} style={{ cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <ELabel T={T}>Pathway</ELabel>
                <span style={{ fontFamily: emberFont.body, fontSize: 10, color: T.accent, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 600 }}>Change</span>
              </div>
              <div style={{ fontFamily: emberFont.display, fontSize: 20, color: T.t1, marginTop: 8, letterSpacing: '-0.01em' }}>{D.pathwayLabel}</div>
            </div>
          </EPanel>
        </div>

        {/* Trio */}
        <div style={{ display: 'flex', gap: 10 }}>
          {[
            { l: 'Sleep', v: '7h 42m', x: '92%', n: 'moon' },
            { l: 'Steps', v: '4,210', x: 'of 10k', n: 'pulse' },
            { l: 'Hydration', v: '0.8L', x: 'of 3L', n: 'droplet' },
          ].map(s => (
            <EPanel key={s.l} T={T} d={d} pad={14} style={{ flex: 1 }}>
              <Icon name={s.n} size={16} color={T.gold}/>
              <div style={{ fontFamily: emberFont.display, fontSize: 20, color: T.t1, marginTop: 8, letterSpacing: '-0.01em' }}>{s.v}</div>
              <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, marginTop: 4, letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 500 }}>{s.l} · {s.x}</div>
            </EPanel>
          ))}
        </div>

        {/* Coach messages */}
        <EPanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>Inbox · 1 new</ELabel>
            <span onClick={() => navigate("/inbox")} className="a-tappable" style={{ fontFamily: emberFont.body, fontSize: 11, color: T.accent, fontWeight: 600 }}>Open</span>
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column' }}>
            {D.coachMessages.slice(0,2).map((m, i, arr) => (
              <div key={i} onClick={() => navigate("/inbox")} className="a-tappable" style={{ display: 'flex', gap: 12, padding: '14px 0',
                borderBottom: i < arr.length - 1 ? `1px solid ${T.line}` : 'none', alignItems: 'flex-start' }}>
                <div style={{ width: 34, height: 34, borderRadius: 17, background: i === 0 ? T.accent : T.chip,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 34px' }}>
                  <Icon name={i === 0 ? 'user' : 'sparkle'} size={14} color={i === 0 ? '#fff' : T.gold}/>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: emberFont.body, fontSize: 12, color: T.t1, fontWeight: 600 }}>{m.from}</span>
                    <span style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3 }}>{m.time}</span>
                  </div>
                  <div style={{ fontFamily: emberFont.display, fontStyle: 'italic', fontSize: 14, color: T.t2, marginTop: 5, lineHeight: 1.45 }}>{m.body}</div>
                </div>
                {m.unread && <div style={{ width: 7, height: 7, borderRadius: 4, background: T.accent, marginTop: 14 }} className="a-pulse-dot"/>}
              </div>
            ))}
          </div>
        </EPanel>

        {/* Body comp + Streak */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <EPanel T={T} d={d} pad={16}>
            <ELabel T={T}>Body · 12w</ELabel>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
              <span style={{ fontFamily: emberFont.display, fontSize: 26, color: T.t1, letterSpacing: '-0.02em' }}>−2.7</span>
              <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3 }}>% fat</span>
            </div>
            <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.pos, marginTop: 6, fontWeight: 600 }}>+1.3 kg lean</div>
          </EPanel>
          <EPanel T={T} d={d} pad={16}>
            <ELabel T={T}>Streak</ELabel>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
              <span style={{ fontFamily: emberFont.display, fontSize: 26, color: T.t1, letterSpacing: '-0.02em' }}>{D.streak}</span>
              <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3 }}>days</span>
            </div>
            <div style={{ display: 'flex', gap: 3, marginTop: 10 }}>
              {[1,1,1,1,1,1,0].map((v,i) => (
                <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: v ? T.accent : T.line }}/>
              ))}
            </div>
          </EPanel>
        </div>

        {/* Upcoming */}
        <EPanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
            <ELabel T={T}>The week ahead</ELabel>
            <span onClick={() => navigate("/schedule")} className="a-tappable" style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2, fontWeight: 600 }}>Schedule</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {D.upcoming.map((u, i, arr) => (
              <div key={u.date} onClick={() => navigate("/schedule")} className="a-tappable" style={{ display: 'flex', alignItems: 'center', gap: 14,
                padding: '14px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line}` : 'none' }}>
                <div style={{ width: 42, textAlign: 'center', flex: '0 0 42px' }}>
                  <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 500 }}>{u.d}</div>
                  <div style={{ fontFamily: emberFont.display, fontSize: 18, color: T.t1, marginTop: 4, letterSpacing: '-0.02em' }}>{u.date.split(' ')[1]}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: emberFont.display, fontStyle: 'italic', fontSize: 16, color: T.t1 }}>{u.name}</div>
                  <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3, marginTop: 3 }}>{u.min} min</div>
                </div>
                <Icon name="arrow" size={14} color={T.t3}/>
              </div>
            ))}
          </div>
        </EPanel>

        <div style={{ height: 12 }}/>
      </div>
    </EScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// RECOVERY
// ───────────────────────────────────────────────────────────────
function EmberRecovery({ mode='dark', d=1 }) {
  const T = emberTokens(mode);
  const D = useAithosData();
  return (
    <EScreen T={T} active="recovery">
      <EHeader T={T} kicker="Recovery hub" title="A primed body." sub="Higher HRV. Quieter heart. Train without holding back."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Big ring */}
        <EPanel T={T} d={d} pad={26} style={{ position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: -80, left: -40, width: 280, height: 280, borderRadius: '50%',
            background: `radial-gradient(circle, ${T.accent}22, transparent 65%)` }}/>
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10 }}>
            <ERing T={T} value={D.readinessPct} size={170} stroke={9}/>
            <EDisplay T={T} size={26} italic weight={400}>{D.readinessLabel}</EDisplay>
            <div style={{ fontFamily: emberFont.body, fontSize: 12, color: T.t2, maxWidth: 260, lineHeight: 1.5 }}>
              You scored higher than 82% of your last 30 days.
              Eat well, train hard, sleep early.
            </div>
          </div>
        </EPanel>

        {/* Vitals row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[
            { l: 'HRV', v: D.hrv, u: 'ms', d: D.hrvDelta, n: 'pulse', c: T.accent },
            { l: 'Resting HR', v: D.rhr, u: 'bpm', d: '', n: 'pulse', c: T.gold },
            { l: 'Sleep', v: D.sleep, u: '', d: D.sleepQuality, n: 'moon', c: T.gold },
            { l: 'Strain', v: D.strain, u: '/21', d: 'optimal zone', n: 'flame', c: T.accent },
          ].map(s => (
            <EPanel key={s.l} T={T} d={d} pad={16}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <ELabel T={T}>{s.l}</ELabel>
                <Icon name={s.n} size={14} color={s.c}/>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 10 }}>
                <span style={{ fontFamily: emberFont.display, fontSize: 32, color: T.t1, letterSpacing: '-0.02em' }}>{s.v}</span>
                {s.u && <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3 }}>{s.u}</span>}
              </div>
              <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, marginTop: 4 }}>{s.d}</div>
            </EPanel>
          ))}
        </div>

        {/* HRV detail */}
        <EPanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>HRV · two-week pulse</ELabel>
            <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.pos, fontWeight: 600 }}>+9%</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <EArea T={T} data={D.hrvTrend} h={100} w={340}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8,
            fontFamily: emberFont.body, fontSize: 10, color: T.t3, letterSpacing: '0.1em' }}>
            <span>MAY 06</span><span>MAY 13</span><span>TODAY</span>
          </div>
        </EPanel>

        {/* Prescription */}
        <EPanel T={T} d={d} pad={20} style={{ background: mode === 'dark' ? T.surface2 : T.surface }}>
          <ELabel T={T}>Today's prescription</ELabel>
          <EDisplay T={T} size={20} italic weight={400} style={{ marginTop: 8 }}>Train at prescribed intensity.</EDisplay>
          <div style={{ fontFamily: emberFont.body, fontSize: 13, color: T.t2, marginTop: 8, lineHeight: 1.5 }}>
            Add sauna or 2-min cold exposure post-session. Skip caffeine after 14:00.
          </div>
        </EPanel>

        {/* Sleep architecture */}
        <EPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>Sleep · last night</ELabel>
            <span style={{ fontFamily: emberFont.display, fontSize: 22, color: T.t1, letterSpacing: '-0.02em' }}>7h42</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <ESleepArch T={T} stages={D.sleepStages}/>
          </div>
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.line}`,
            fontFamily: emberFont.display, fontStyle: 'italic', fontSize: 15, color: T.t2, lineHeight: 1.5 }}>
            "Deep sleep <span style={{ color: T.t1 }}>23%</span> — textbook. REM was high; cognition will be sharp today."
          </div>
        </EPanel>

        {/* 30-day heatmap */}
        <EPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>30-day quality</ELabel>
            <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.pos, fontWeight: 600 }}>27 of 30 · primed</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <EHeatmap T={T} data={D.adherence30}/>
          </div>
        </EPanel>

        <div style={{ height: 12 }}/>
      </div>
    </EScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// WORKOUT
// ───────────────────────────────────────────────────────────────
function EmberWorkout({ mode='dark', d=1 }) {
  const T = emberTokens(mode);
  const D = useAithosData();
  const [, navigate] = useLocation();
  return (
    <EScreen T={T} active="workout">
      <div style={{ padding: '14px 22px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => navigate("/")} aria-label="Back to home" style={{ width: 36, height: 36, borderRadius: 18, background: T.surface, border: `1px solid ${T.line}`,
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <Icon name="arrowLeft" size={16} color={T.t2}/>
        </button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 500 }}>Exercise 1 / 5</div>
          <div style={{ fontFamily: emberFont.body, fontSize: 13, color: T.t1, marginTop: 4, fontWeight: 600 }}>Lower Body · Strength</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 99,
          background: T.surface, border: `1px solid ${T.line}` }}>
          <Icon name="timer" size={13} color={T.accent}/>
          <span style={{ fontFamily: emberFont.body, fontSize: 12, color: T.t1, fontWeight: 600 }}>22:14</span>
        </div>
      </div>

      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Hero exercise */}
        <EPanel T={T} d={d} pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: 220 }}>
            <img src="/redesign-img/back-squat.jpg" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.7) saturate(1.1)' }}/>
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 30%, rgba(0,0,0,0.85) 100%)' }}/>
            <div style={{ position: 'absolute', left: 22, bottom: 18, right: 22 }}>
              <div style={{ display: 'inline-block', padding: '4px 10px', borderRadius: 99, background: 'rgba(229,90,43,0.3)',
                color: T.accent2, fontFamily: emberFont.body, fontSize: 10, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase' }}>Compound · Quads · Glutes</div>
              <EDisplay T={T} size={32} italic weight={400} color="#FFF">Back Squat</EDisplay>
            </div>
          </div>

          <div style={{ padding: '20px' }}>
            <ELabel T={T}>Set 3 of 4 · target 5 reps</ELabel>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              {[
                { l: 'Weight', v: '102', u: 'kg' },
                { l: 'Reps', v: '5', u: '' },
                { l: 'RPE', v: '8.0', u: '', accent: true },
              ].map(s => (
                <div key={s.l} style={{ flex: 1, padding: '16px 12px', borderRadius: 12, background: T.surface2,
                  border: `1px solid ${T.line}` }}>
                  <div style={{ fontFamily: emberFont.body, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500 }}>{s.l}</div>
                  <div style={{ fontFamily: emberFont.display, fontSize: 30, fontWeight: 400, color: s.accent ? T.accent : T.t1, marginTop: 6, letterSpacing: '-0.02em' }}>
                    {s.v}{s.u && <span style={{ fontSize: 12, color: T.t3, marginLeft: 4, fontFamily: emberFont.body }}>{s.u}</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Set rows */}
            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                { i: 1, w: 100, r: 5, rpe: 7.5, done: true },
                { i: 2, w: 102, r: 5, rpe: 8.0, done: true },
                { i: 3, w: 102, r: 5, rpe: 8.0, done: false, active: true },
                { i: 4, w: 102, r: 5, rpe: null, done: false },
              ].map(s => (
                <div key={s.i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                  borderRadius: 10,
                  background: s.active ? T.chip : 'transparent',
                  border: `1px solid ${s.active ? T.accent : T.line}` }}>
                  <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3, letterSpacing: '0.12em', width: 36, fontWeight: 600 }}>SET {s.i}</span>
                  <span style={{ flex: 1, fontFamily: emberFont.body, fontSize: 13, color: T.t1, fontWeight: 500 }}>
                    {s.w} kg × {s.r}
                  </span>
                  {s.rpe && <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2 }}>RPE {s.rpe}</span>}
                  {s.done && <div style={{ width: 18, height: 18, borderRadius: 9, background: T.pos, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="check" size={11} color="#fff" stroke={2.5}/>
                  </div>}
                  {s.active && <div style={{ width: 8, height: 8, borderRadius: 4, background: T.accent }}/>}
                  {!s.done && !s.active && <div style={{ width: 18, height: 18, borderRadius: 9, border: `1px solid ${T.line}` }}/>}
                </div>
              ))}
            </div>

            <button onClick={() => navigate("/workout")} style={{ width: '100%', marginTop: 18, padding: '15px 0', background: T.accent, color: '#fff', border: 'none',
              borderRadius: 12, fontFamily: emberFont.body, fontSize: 14, fontWeight: 600, letterSpacing: '0.02em', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              Complete set · start 90s rest
            </button>
          </div>
        </EPanel>

        {/* Cue */}
        <EPanel T={T} d={d} pad={18}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ width: 34, height: 34, borderRadius: 17, background: T.chip, flex: '0 0 34px',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="sparkle" size={15} color={T.gold}/>
            </div>
            <div style={{ flex: 1 }}>
              <ELabel T={T}>Live form cue</ELabel>
              <div style={{ fontFamily: emberFont.display, fontSize: 15, color: T.t1, marginTop: 6, lineHeight: 1.5, fontStyle: 'italic' }}>
                "Keep the bar over mid-foot through the drive. Knees tracked
                clean. Add 2.5kg next week."
              </div>
            </div>
          </div>
        </EPanel>

        {/* Rest timer + HR */}
        <EPanel T={T} d={d} pad={22}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, alignItems: 'center' }}>
            <div>
              <ELabel T={T}>Rest · 90 sec</ELabel>
              <div style={{ marginTop: 14 }}>
                <ERestTimer T={T} totalSec={90}/>
              </div>
            </div>
            <div>
              <ELabel T={T}>Heart rate</ELabel>
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontFamily: emberFont.display, fontSize: 36, color: T.t1, letterSpacing: '-0.02em', lineHeight: 1 }}>128</span>
                <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3 }}>bpm</span>
              </div>
              <div style={{ marginTop: 10 }}>
                <EHRLive T={T} data={D.hrLive}/>
              </div>
              <div style={{ marginTop: 10, fontFamily: emberFont.body, fontSize: 10, color: T.accent, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 600 }}>
                Zone 3 · aerobic
              </div>
            </div>
          </div>
        </EPanel>

        {/* Exercise list */}
        <EPanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>Today's session</ELabel>
            <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2, fontWeight: 600 }}>1 of 5</span>
          </div>
          <div style={{ marginTop: 14 }}>
            {(D.todayWorkout?.exercises ?? []).map((ex, i, arr) => {
              const state = i === 0 ? 'active' : 'next';
              return (
                <div key={ex.name} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0',
                  borderBottom: i < arr.length - 1 ? `1px solid ${T.line}` : 'none' }}>
                  <div style={{ width: 30, height: 30, borderRadius: 15, flex: '0 0 30px',
                    background: state === 'active' ? T.accent : T.chip,
                    display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontFamily: emberFont.body, fontSize: 11, color: state === 'active' ? '#fff' : T.t2, fontWeight: 700 }}>{i+1}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: emberFont.display, fontSize: 16, color: T.t1, letterSpacing: '-0.01em' }}>{ex.name}</div>
                    <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3, marginTop: 3 }}>{ex.sets} · {ex.load}</div>
                  </div>
                  {state === 'active' && (
                    <span style={{ fontFamily: emberFont.body, fontSize: 9, color: T.accent, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 700 }}>● Now</span>
                  )}
                </div>
              );
            })}
          </div>
        </EPanel>

        <div style={{ height: 12 }}/>
      </div>
    </EScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// PROGRESS
// ───────────────────────────────────────────────────────────────
function EmberProgress({ mode='dark', d=1 }) {
  const T = emberTokens(mode);
  const D = useAithosData();
  const [period, setPeriod] = useState('90d');
  return (
    <EScreen T={T} active="progress">
      <EHeader T={T} kicker="Progress · last 90 days" title="Quietly, you got stronger." sub="Volume held. Three lifts broke personal records."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Period */}
        <div style={{ display: 'flex', gap: 6, padding: 4, background: T.surface, borderRadius: 12, border: `1px solid ${T.line}` }}>
          {['7d','30d','90d','1y'].map((p) => (
            <button key={p} onClick={() => setPeriod(p)} style={{ flex: 1, padding: '8px 0', borderRadius: 9, border: 'none', cursor: 'pointer',
              background: p === period ? T.accent : 'transparent', color: p === period ? '#fff' : T.t2,
              fontFamily: emberFont.body, fontSize: 11, fontWeight: 600, letterSpacing: '0.1em' }}>{p.toUpperCase()}</button>
          ))}
        </div>

        {/* Hero chart */}
        <EPanel T={T} d={d} pad={22}>
          <ELabel T={T}>Estimated 1RM index</ELabel>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 8 }}>
            <span style={{ fontFamily: emberFont.display, fontSize: 48, fontWeight: 400, color: T.t1, letterSpacing: '-0.03em', lineHeight: 1 }}>{D.strengthIndex ?? "132.6"}</span>
            <span style={{ fontFamily: emberFont.body, fontSize: 12, color: T.pos, fontWeight: 600 }}>+8.4%</span>
          </div>
          <div style={{ marginTop: 18 }}>
            <EArea T={T} data={D.strengthTrajectory} h={150} w={340}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10,
            fontFamily: emberFont.body, fontSize: 10, color: T.t3, letterSpacing: '0.1em' }}>
            <span>FEB</span><span>MAR</span><span>APR</span><span>MAY</span>
          </div>
        </EPanel>

        {/* PRs as editorial cards */}
        <EPanel T={T} d={d} pad={22}>
          <ELabel T={T}>Personal records · last 90d</ELabel>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {[
              { lift: 'Back Squat', prev: 142.5, now: 152.5, date: 'May 12', img: '/redesign-img/back-squat.jpg' },
              { lift: 'Deadlift', prev: 175, now: 185, date: 'Apr 28', img: '/redesign-img/deadlift.jpg' },
              { lift: 'Bench Press', prev: 102.5, now: 107.5, date: 'Apr 18', img: '/redesign-img/barbell-bench-press.jpg' },
            ].map(r => (
              <div key={r.lift} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 56, height: 56, borderRadius: 10, overflow: 'hidden', flex: '0 0 56px' }}>
                  <img src={r.img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.8) saturate(1.1)' }}/>
                </div>
                <div style={{ flex: 1 }}>
                  <EDisplay T={T} size={18} italic weight={400}>{r.lift}</EDisplay>
                  <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, marginTop: 4, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 500 }}>{r.date}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontFamily: emberFont.display, fontSize: 22, color: T.accent, letterSpacing: '-0.02em' }}>{r.now}<span style={{ color: T.t3, fontSize: 11, fontFamily: emberFont.body }}> kg</span></div>
                  <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.pos, marginTop: 2, fontWeight: 600 }}>+{r.now - r.prev} kg</div>
                </div>
              </div>
            ))}
          </div>
        </EPanel>

        {/* Volume by muscle */}
        <EPanel T={T} d={d} pad={20}>
          <ELabel T={T}>Weekly volume · sets vs target</ELabel>
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {D.volumeByMuscle.map(m => {
              const pct = Math.min(m.sets / (m.target * 1.4), 1);
              const targetPct = m.target / (m.target * 1.4);
              const over = m.sets >= m.target;
              return (
                <div key={m.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                    <span style={{ fontFamily: emberFont.body, fontSize: 12, color: T.t1, fontWeight: 500 }}>{m.name}</span>
                    <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2 }}>
                      <span style={{ color: T.t1, fontWeight: 600 }}>{m.sets}</span> / {m.target}
                    </span>
                  </div>
                  <div style={{ position: 'relative', height: 8, borderRadius: 4, background: T.chip, overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct*100}%`,
                      background: over ? T.gold : T.accent }}/>
                    <div style={{ position: 'absolute', left: `${targetPct*100}%`, top: -1, bottom: -1, width: 2, background: T.t1, opacity: 0.4 }}/>
                  </div>
                </div>
              );
            })}
          </div>
        </EPanel>

        {/* Lift small-multiples */}
        <EPanel T={T} d={d} pad={22}>
          <ELabel T={T}>Lifts · 90-day trajectory</ELabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
            <ELiftMini T={T} data={D.liftSeries.squat} name="Back Squat" value="152.5" delta="+10"/>
            <ELiftMini T={T} data={D.liftSeries.deadlift} name="Deadlift" value="185" delta="+10"/>
            <ELiftMini T={T} data={D.liftSeries.bench} name="Bench Press" value="107.5" delta="+5"/>
            <ELiftMini T={T} data={D.liftSeries.press} name="OH Press" value="77.5" delta="+2.5"/>
          </div>
        </EPanel>

        {/* Adherence */}
        <EPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>30-day adherence</ELabel>
            <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.pos, fontWeight: 600 }}>92% · 25 of 27</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <EHeatmap T={T} data={D.adherence30}/>
          </div>
        </EPanel>

        <div style={{ height: 12 }}/>
      </div>
    </EScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// NUTRITION
// ───────────────────────────────────────────────────────────────
function EmberNutrition({ mode='dark', d=1 }) {
  const T = emberTokens(mode);
  const D = useAithosData();
  const [, navigate] = useLocation();
  const macros = [
    { name: 'Protein', val: D.macros.p.v, goal: D.macros.p.t, c: T.accent },
    { name: 'Carbs', val: D.macros.c.v, goal: D.macros.c.t, c: T.gold },
    { name: 'Fat', val: D.macros.f.v, goal: D.macros.f.t, c: T.t2 },
  ];
  return (
    <EScreen T={T} active="nutrition">
      <EHeader T={T} kicker="Today's fuel" title={`${D.kcalConsumed.toLocaleString()} kcal so far.`} sub={`Of ${D.kcalTarget.toLocaleString()}. You're on pace by 18:00.`}/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Big kcal panel */}
        <EPanel T={T} d={d} pad={24} style={{ position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: -60, right: -60, width: 220, height: 220, borderRadius: '50%',
            background: `radial-gradient(circle, ${T.accent}22, transparent 70%)` }}/>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 22 }}>
            <ERing T={T} value={D.kcalConsumed} max={D.kcalTarget} size={140} stroke={8} label={`of ${D.kcalTarget.toLocaleString()} kcal`}/>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {macros.map(m => (
                <div key={m.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
                    <span style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t2, letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 500 }}>{m.name}</span>
                    <span style={{ fontFamily: emberFont.display, fontSize: 14, color: T.t1 }}>{m.val}<span style={{ color: T.t3, fontFamily: emberFont.body, fontSize: 10 }}> / {m.goal}g</span></span>
                  </div>
                  <div style={{ height: 5, borderRadius: 3, background: T.chip, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${(m.val/m.goal)*100}%`, background: m.c }}/>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </EPanel>

        {/* Meals */}
        <EPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>Today's meals</ELabel>
            <span onClick={() => navigate("/nutrition-classic")} className="a-tappable" style={{ fontFamily: emberFont.body, fontSize: 11, color: T.accent, fontWeight: 600 }}>+ Add meal</span>
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column' }}>
            {D.meals.map((m, i, arr) => (
              <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'flex-start',
                padding: '14px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line}` : 'none' }}>
                <div style={{ width: 40, textAlign: 'center', flex: '0 0 40px' }}>
                  <div style={{ fontFamily: emberFont.display, fontSize: 14, color: T.gold }}>{m.time.split(':')[0]}</div>
                  <div style={{ fontFamily: emberFont.body, fontSize: 10, color: T.t3, letterSpacing: '0.08em' }}>:{m.time.split(':')[1]}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: emberFont.body, fontSize: 13, color: T.t1, fontWeight: 500, lineHeight: 1.4 }}>{m.name}</div>
                  <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3, marginTop: 4 }}>
                    P {m.p}g · C {m.c}g · F {m.f}g
                  </div>
                </div>
                <div style={{ fontFamily: emberFont.display, fontSize: 18, color: T.t1 }}>{m.kcal}</div>
              </div>
            ))}
          </div>
        </EPanel>

        {/* Supplements */}
        <EPanel T={T} d={d} pad={20}>
          <ELabel T={T}>Supplement stack</ELabel>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {D.supplements.map(s => (
              <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button onClick={() => !s.taken && D.logSupplement(s.id)} role="checkbox" aria-checked={s.taken}
                  style={{ width: 26, height: 26, borderRadius: 13,
                  background: s.taken ? T.accent : 'transparent',
                  border: `1.5px solid ${s.taken ? T.accent : T.line}`,
                  cursor: s.taken ? 'default' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {s.taken && <Icon name="check" size={14} color="#fff" stroke={2.5}/>}
                </button>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: emberFont.body, fontSize: 13, color: T.t1, fontWeight: 500 }}>{s.name}</div>
                  <div style={{ fontFamily: emberFont.body, fontSize: 11, color: T.t3, marginTop: 2 }}>{s.dose} · {s.timing}</div>
                </div>
              </div>
            ))}
          </div>
        </EPanel>

        {/* Hydration */}
        <EPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ELabel T={T}>Hydration · today</ELabel>
            <span style={{ fontFamily: emberFont.display, fontSize: 22, color: T.t1, letterSpacing: '-0.02em' }}>1.75 <span style={{ fontSize: 13, color: T.t3, fontFamily: emberFont.body }}>/ 3.0 L</span></span>
          </div>
          <div style={{ marginTop: 18 }}>
            <EHydroBars T={T} data={D.hydration}/>
          </div>
        </EPanel>

        {/* Micronutrients */}
        <EPanel T={T} d={d} pad={22}>
          <ELabel T={T}>Micronutrients</ELabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 18 }}>
            {D.micro.map((m, i) => (
              <EMicroRing key={m.name} T={T} value={m.val} max={m.goal} label={m.name} unit={m.unit}
                color={i === 0 ? T.alert : i === 1 ? T.accent : i === 2 ? T.gold : T.pos}/>
            ))}
          </div>
        </EPanel>

        <div style={{ height: 12 }}/>
      </div>
    </EScreen>
  );
}

export { EmberHome, EmberRecovery, EmberWorkout, EmberProgress, EmberNutrition };
