/* eslint-disable */
// @ts-nocheck
import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import {
  Icon, WEEK_DAYS, useCountUp, useDraw, useTimer, formatMMSS,
  ADHERENCE_30, SLEEP_STAGES, HR_LIVE, HYDRATION_DAY,
} from "./runtime";
import { useAithosData } from "./data";

// ATLAS — Clinical Data direction
// Whoop / Levels DNA. Midnight obsidian + porcelain + steel blue accent.
// Geist sans + Geist Mono for data. Pulled-back, no neon, tabular numerics.

const atlasTokens = (mode) => {
  if (mode === 'light') return {
    bg: '#F2F4F7', surface: '#FFFFFF', surface2: '#F7F8FA',
    line: 'rgba(11,19,32,0.08)', line2: 'rgba(11,19,32,0.04)',
    t1: '#0B1320', t2: '#5D6776', t3: '#8E96A4',
    accent: '#3C6FA8', accent2: '#7AA0CC',
    pos: '#3F8F69', warn: '#B5862E', alert: '#C45653',
    chip: 'rgba(11,19,32,0.05)',
  };
  return {
    bg: '#0A0E15', surface: '#101620', surface2: '#161D29',
    line: 'rgba(232,236,243,0.07)', line2: 'rgba(232,236,243,0.04)',
    t1: '#E8ECF3', t2: '#94A0B2', t3: '#5C6878',
    accent: '#82A9D6', accent2: '#A6C5E3',
    pos: '#62B894', warn: '#D9B070', alert: '#D87979',
    chip: 'rgba(232,236,243,0.06)',
  };
};

const atlasFont = {
  body: '"Geist", -apple-system, system-ui, sans-serif',
  mono: '"Geist Mono", "JetBrains Mono", ui-monospace, monospace',
};

// ─── Atoms ─────────────────────────────────────────────────────
function CRuleA({ T }) { return <div style={{ height: 1, background: T.line, margin: '14px 0 12px' }}/>; }

function APanel({ T, d=1, children, style, hairline=true, pad=16 }) {
  return <div style={{
    background: T.surface, borderRadius: 14,
    border: hairline ? `1px solid ${T.line}` : 'none',
    padding: pad * d, ...style,
  }}>{children}</div>;
}
function ALabel({ T, children, mt=0 }) {
  return <div style={{
    fontFamily: atlasFont.mono, fontSize: 10, letterSpacing: '0.12em',
    color: T.t3, textTransform: 'uppercase', fontWeight: 500, marginTop: mt,
  }}>{children}</div>;
}
function AMetric({ T, value, unit, label, delta, big=36, family=atlasFont.mono }) {
  return (
    <div>
      <ALabel T={T}>{label}</ALabel>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 6 }}>
        <span style={{ fontFamily: family, fontWeight: 500, fontSize: big, color: T.t1, lineHeight: 1, letterSpacing: '-0.02em' }}>{value}</span>
        {unit && <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t3 }}>{unit}</span>}
        {delta && (
          <span style={{ marginLeft: 'auto', fontFamily: atlasFont.mono, fontSize: 11,
            color: delta.startsWith('+') ? T.pos : delta.startsWith('-') ? T.alert : T.t3 }}>{delta}</span>
        )}
      </div>
    </div>
  );
}

// thin polyline + faint grid, Whoop-style — animated draw-on
function ALine({ T, data, h=72, w=320, fill=true, color, gradId='atlasA' }) {
  const min = Math.min(...data), max = Math.max(...data);
  const pad = (max-min) * 0.15 || 1;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const area = line + ` L${w},${h} L0,${h} Z`;
  const c = color || T.accent;
  const pathRef = useRef(null);
  const [len, setLen] = useState(0);
  useEffect(() => { if (pathRef.current) setLen(pathRef.current.getTotalLength()); }, [data]);
  const p = useDraw(1500, 200, [data]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={c} stopOpacity="0.22"/>
          <stop offset="100%" stopColor={c} stopOpacity="0"/>
        </linearGradient>
        <clipPath id={gradId+'-clip'}>
          <rect x="0" y="0" width={w * p} height={h}/>
        </clipPath>
      </defs>
      {[0.25, 0.5, 0.75].map(pp => (
        <line key={pp} x1="0" x2={w} y1={h*pp} y2={h*pp} stroke={T.line} strokeWidth="1"/>
      ))}
      {fill && <path d={area} fill={`url(#${gradId})`} clipPath={`url(#${gradId}-clip)`}/>}
      <path ref={pathRef} d={line} stroke={c} strokeWidth="1.5" fill="none" strokeLinecap="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - p)}/>
      {p > 0.95 && (
        <>
          <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="3" fill={c}/>
          <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="6" fill={c} opacity="0.25" className="a-pulse-soft"/>
        </>
      )}
    </svg>
  );
}

function ARing({ T, value, max=100, size=120, stroke=6, label, color }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(value / max, 1);
  const col = color || T.accent;
  const p = useDraw(1500, 200, [value]);
  const n = useCountUp(value, 1300, 0, [value]);
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} stroke={T.line} strokeWidth={stroke} fill="none"/>
        <circle cx={size/2} cy={size/2} r={r} stroke={col} strokeWidth={stroke} fill="none"
          strokeDasharray={`${pct * c * p} ${c}`} strokeLinecap="round" style={{ transition: 'opacity .2s' }}/>
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <span style={{ fontFamily: atlasFont.mono, fontSize: size * 0.34, fontWeight: 500, color: T.t1, letterSpacing: '-0.03em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{Math.round(n)}</span>
        {label && <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, textTransform: 'uppercase', letterSpacing: '0.16em', marginTop: 4 }}>{label}</span>}
      </div>
    </div>
  );
}

// ─── Dense additions: heatmap, sleep arch, rest timer, HR live, etc.
function AHeatmap({ T, data = ADHERENCE_30, cellSize = 13, gap = 3 }) {
  const colors = [T.chip, `${T.accent}33`, `${T.accent}80`, T.accent];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(15, 1fr)`, gap }}>
      {data.map((v, i) => (
        <div key={i} style={{
          aspectRatio: '1/1', borderRadius: 3,
          background: colors[v] || colors[0],
          opacity: v === 0 ? 0.55 : 1,
          animation: `aithos-fade-up .35s ease-out ${i * 16}ms both`,
        }}/>
      ))}
    </div>
  );
}

function ASleepArch({ T, stages = SLEEP_STAGES }) {
  const segs = [
    { k: 'Deep', v: stages.deep, c: T.accent },
    { k: 'REM',  v: stages.rem, c: T.accent2 },
    { k: 'Light',v: stages.light, c: T.t2 },
    { k: 'Awake',v: stages.awake, c: T.t3 },
  ];
  const p = useDraw(1200, 100);
  return (
    <div>
      <div style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', background: T.chip }}>
        {segs.map(s => (
          <div key={s.k} style={{ flex: `${s.v} 0 0`, background: s.c, transform: `scaleX(${p})`, transformOrigin: 'left center' }}/>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 12 }}>
        {segs.map(s => (
          <div key={s.k}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 6, height: 6, borderRadius: 3, background: s.c }}/>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{s.k}</span>
            </div>
            <div style={{ fontFamily: atlasFont.mono, fontSize: 13, color: T.t1, marginTop: 4 }}>
              {Math.floor(s.v)}h {Math.round((s.v % 1) * 60).toString().padStart(2,'0')}m
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ARestTimer({ T, totalSec = 90 }) {
  const [sec, reset] = useTimer(totalSec, true);
  const pct = 1 - (sec / totalSec);
  const size = 124, stroke = 4, r = (size - stroke) / 2, c = 2 * Math.PI * r;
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
        <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase' }}>{sec === 0 ? 'Ready' : 'Resting'}</span>
        <span style={{ fontFamily: atlasFont.mono, fontSize: 30, color: T.t1, fontWeight: 500, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', marginTop: 6 }}>{formatMMSS(sec)}</span>
      </div>
    </div>
  );
}

function AHRLive({ T, data = HR_LIVE }) {
  const w = 280, h = 50;
  const min = Math.min(...data), max = Math.max(...data);
  const pad = 6;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block' }}>
      <path d={line} stroke={T.alert} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.92"/>
      <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="3" fill={T.alert}/>
      <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="7" fill={T.alert} opacity="0.35" className="a-pulse-soft"/>
    </svg>
  );
}

function ALiftMini({ T, data, name, value, delta }) {
  const w = 120, h = 30;
  const min = Math.min(...data), max = Math.max(...data);
  const ys = data.map(v => h - ((v - min) / (max - min || 1)) * h);
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  return (
    <div style={{ padding: '12px 12px', background: 'transparent', border: `1px solid ${T.line}`, borderRadius: 10 }}>
      <div style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase' }}>{name}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 6 }}>
        <span style={{ fontFamily: atlasFont.mono, fontSize: 18, color: T.t1, fontWeight: 500, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.pos }}>{delta}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block', marginTop: 6, height: 26 }}>
        <path d={line} stroke={T.accent} strokeWidth="1.5" fill="none" strokeLinecap="round"/>
        <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="2" fill={T.accent}/>
      </svg>
    </div>
  );
}

function AHydroBars({ T, data = HYDRATION_DAY }) {
  const max = Math.max(...data.map(d => d.ml), 500);
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 80 }}>
      {data.map((d, i) => (
        <div key={d.h} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
          <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3 }}>{d.ml > 0 ? d.ml : '·'}</span>
          <div style={{ width: '100%', height: (d.ml / max) * 56, background: d.ml > 0 ? T.accent : T.line, borderRadius: 2,
            animation: `aithos-bar-grow .6s ease-out ${i * 60}ms both` }}/>
          <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3 }}>{d.h}</span>
        </div>
      ))}
    </div>
  );
}

function AMiniRing({ T, value, max, label, unit, color }) {
  const size = 56, stroke = 4, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = Math.min(value / max, 1);
  const p = useDraw(1500, 200, [value]);
  const col = color || T.accent;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size/2} cy={size/2} r={r} stroke={T.line} strokeWidth={stroke} fill="none"/>
          <circle cx={size/2} cy={size/2} r={r} stroke={col} strokeWidth={stroke} fill="none"
            strokeDasharray={`${pct * c * p} ${c}`} strokeLinecap="round"/>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontFamily: atlasFont.mono, fontSize: 12, color: T.t1, fontWeight: 500 }}>{Math.round(pct * 100)}%</span>
        </div>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t1, marginTop: 2 }}>{value}{unit}</div>
      </div>
    </div>
  );
}

// ─── In-app top bar ───────────────────────────────────────────
function AHeader({ T, title, sub, kicker }) {
  return (
    <div style={{ padding: '8px 22px 18px' }}>
      {kicker && <ALabel T={T}>{kicker}</ALabel>}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 4 }}>
        <div>
          <h1 style={{ fontFamily: atlasFont.body, fontSize: 26, fontWeight: 500,
            color: T.t1, margin: 0, letterSpacing: '-0.02em' }}>{title}</h1>
          {sub && <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t2, marginTop: 4 }}>{sub}</div>}
        </div>
        <button
          onClick={() => window.dispatchEvent(new Event("volt:open-menu"))}
          aria-label="Open menu"
          style={{ width: 36, height: 36, borderRadius: 18, border: `1px solid ${T.line}`, cursor: 'pointer',
          background: 'transparent', color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="user" size={16} color={T.t2}/>
        </button>
      </div>
    </div>
  );
}

// ─── Bottom tab nav ───────────────────────────────────────────
function ATabs({ T, active='home' }) {
  const [, navigate] = useLocation();
  const ROUTES = { home: "/", recovery: "/recovery-hub", workout: "/train", progress: "/progress", nutrition: "/nutrition" };
  const items = [
    { id: 'home', n: 'home', l: 'Today' },
    { id: 'recovery', n: 'pulse', l: 'Recovery' },
    { id: 'workout', n: 'dumbbell', l: 'Train' },
    { id: 'progress', n: 'chart', l: 'Progress' },
    { id: 'nutrition', n: 'apple', l: 'Nutrition' },
  ];
  return (
    <div style={{ display: 'flex', borderTop: `1px solid ${T.line}`, background: T.bg, paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
      {items.map(it => {
        const on = it.id === active;
        return (
          <div key={it.id} onClick={() => navigate(ROUTES[it.id])} style={{ flex: 1, display: 'flex', flexDirection: 'column',
            alignItems: 'center', padding: '12px 0 6px', gap: 5, position: 'relative', cursor: 'pointer' }}>
            <Icon name={it.n} size={20} color={on ? T.t1 : T.t3} stroke={on ? 1.8 : 1.5}/>
            <span style={{ fontFamily: atlasFont.body, fontSize: 10, color: on ? T.t1 : T.t3, fontWeight: on ? 500 : 400 }}>{it.l}</span>
            {on && <div style={{ position: 'absolute', top: 0, width: 22, height: 1.5, background: T.accent }}/>}
          </div>
        );
      })}
    </div>
  );
}

// ─── Screen container ─────────────────────────────────────────
function AScreen({ T, children, active, headTime='9:41' }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", background: T.bg }}>
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column',
        background: T.bg, color: T.t1, fontFamily: atlasFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, overflow: 'auto', overscrollBehavior: 'contain', paddingBottom: 8 }}>{children}</div>
        <ATabs T={T} active={active}/>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────
// HOME / TODAY
// ───────────────────────────────────────────────────────────────
function AtlasHome({ mode='dark', d=1 }) {
  const D = useAithosData();
  const T = atlasTokens(mode);
  const [, navigate] = useLocation();
  return (
    <AScreen T={T} active="home">
      <AHeader T={T} kicker={D.kickerShort} title={`${D.greeting}, ${D.firstName}.`} sub="Recovery primed. Lower-body strength on deck."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 12 * d }}>
        {/* Recovery hero */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            <ARing T={T} value={D.readinessPct} size={108} stroke={5} label={D.readinessLabel}/>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <AMetric T={T} value={D.hrv} unit="ms" label="HRV" delta={D.hrvDelta} big={24}/>
              <AMetric T={T} value={D.rhr} unit="bpm" label="Resting HR" delta="" big={24}/>
              <AMetric T={T} value={D.sleep} label="Sleep" delta={D.sleepQuality} big={24}/>
            </div>
          </div>
        </APanel>

        {/* Today's session */}
        <APanel T={T} d={d} pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: 168 }}>
            <img src="/redesign-img/back-squat.jpg" alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', filter: mode === 'dark' ? 'brightness(0.62) saturate(0.85)' : 'brightness(0.85)' }}/>
            <div style={{ position: 'absolute', inset: 0, background: mode === 'dark'
              ? 'linear-gradient(180deg, transparent 30%, rgba(10,14,21,0.95) 100%)'
              : 'linear-gradient(180deg, transparent 30%, rgba(255,255,255,0.92) 100%)' }}/>
            <div style={{ position: 'absolute', left: 18, bottom: 14, right: 18 }}>
              <ALabel T={T}>Today · 09:30</ALabel>
              <div style={{ fontFamily: atlasFont.body, fontSize: 20, fontWeight: 500, color: T.t1, marginTop: 4, letterSpacing: '-0.01em' }}>{D.todayWorkout?.name ?? "—"}</div>
              <div style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2, marginTop: 4 }}>{D.todayWorkout?.block ?? "—"} · {D.todayWorkout?.exercises?.length ?? 0} exercises · {D.todayWorkout?.duration ?? "—"} min</div>
            </div>
          </div>
          <div style={{ display: 'flex', borderTop: `1px solid ${T.line}` }}>
            <button onClick={() => navigate("/train")} style={{ flex: 1, padding: '14px 0', background: 'transparent', border: 'none', color: T.t2, cursor: 'pointer',
              fontFamily: atlasFont.body, fontSize: 13, fontWeight: 500, borderRight: `1px solid ${T.line}` }}>Preview</button>
            <button onClick={() => navigate("/workout")} style={{ flex: 2, padding: '14px 0', background: T.t1, color: T.bg,
              fontFamily: atlasFont.body, fontSize: 13, fontWeight: 500, border: 'none', display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              Begin session <Icon name="arrow" size={14} color={T.bg}/>
            </button>
          </div>
        </APanel>

        {/* AI read */}
        <APanel T={T} d={d} pad={18}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: T.chip, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 28px' }}>
              <Icon name="sparkle" size={14} color={T.accent}/>
            </div>
            <div style={{ flex: 1 }}>
              <ALabel T={T}>Today's read</ALabel>
              <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t1, marginTop: 6, lineHeight: 1.5 }}>
                {D.aiRead ?? "HRV is 9% above your 28-day baseline and sleep was deep. You're cleared for the prescribed loads — consider adding the optional back-off set on RDL."}
              </div>
            </div>
          </div>
        </APanel>

        {/* AI Coach + Pathway quick access */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <APanel T={T} d={d} pad={16}>
            <div onClick={() => navigate("/coach-hub")} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="card-today-coach-team">
              <div style={{ width: 28, height: 28, borderRadius: 8, background: T.chip, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="sparkle" size={14} color={T.accent}/>
              </div>
              <div>
                <div style={{ fontFamily: atlasFont.body, fontSize: 14, color: T.t1, fontWeight: 500 }}>Your Coaching Team</div>
                <div style={{ fontFamily: atlasFont.body, fontSize: 12, color: T.t2, marginTop: 2, lineHeight: 1.4 }}>Trainer, nutritionist, PT &amp; more — one shared brain</div>
              </div>
            </div>
          </APanel>
          <APanel T={T} d={d} pad={16}>
            <div onClick={() => navigate("/profile?pathway=change")} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <ALabel T={T}>Pathway</ALabel>
                <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.accent, letterSpacing: '0.16em', textTransform: 'uppercase' }}>Change</span>
              </div>
              <div style={{ fontFamily: atlasFont.body, fontSize: 15, color: T.t1, fontWeight: 500, marginTop: 'auto' }}>{D.pathwayLabel}</div>
            </div>
          </APanel>
        </div>

        {/* Weekly load */}
        <APanel T={T} d={d} pad={18}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Training load · 7-day</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.pos }}>+12% optimal</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginTop: 16, height: 64 }}>
            {D.recovWeek.map((v, i) => (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <div style={{ width: '100%', height: (v/100)*54, background: i === 6 ? T.accent : T.chip, borderRadius: 2 }}/>
                <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3 }}>{WEEK_DAYS[i][0]}</span>
              </div>
            ))}
          </div>
        </APanel>


        {/* Coach messages */}
        <APanel T={T} d={d} pad={18}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Inbox · 1 new</ALabel>
            <span onClick={() => navigate("/inbox")} className="a-tappable" style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.accent, letterSpacing: '0.16em', textTransform: 'uppercase' }}>Open</span>
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column' }}>
            {D.coachMessages.slice(0,2).map((m, i, arr) => (
              <div key={i} onClick={() => navigate("/inbox")} className="a-tappable" style={{ display: 'flex', gap: 12, padding: '12px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : 'none', alignItems: 'flex-start' }}>
                <div style={{ width: 30, height: 30, borderRadius: 15, background: T.chip, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 30px' }}>
                  <Icon name={i === 0 ? 'user' : 'sparkle'} size={13} color={i === 0 ? T.t1 : T.accent}/>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: atlasFont.body, fontSize: 12, color: T.t1, fontWeight: 500 }}>{m.from}</span>
                    <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3 }}>{m.time}</span>
                  </div>
                  <div style={{ fontFamily: atlasFont.body, fontSize: 12, color: T.t2, marginTop: 4, lineHeight: 1.5 }}>{m.body}</div>
                </div>
                {m.unread && <div style={{ width: 6, height: 6, borderRadius: 3, background: T.accent, marginTop: 12 }} className="a-pulse-dot"/>}
              </div>
            ))}
          </div>
        </APanel>

        {/* Body composition delta + Streak */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <APanel T={T} d={d} pad={16}>
            <ALabel T={T}>Body Composition · 12w</ALabel>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 22, color: T.t1, fontWeight: 500, letterSpacing: '-0.02em' }}>−2.7</span>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t3 }}>% fat</span>
            </div>
            <div style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.pos, marginTop: 6 }}>+1.3 kg lean</div>
          </APanel>
          <APanel T={T} d={d} pad={16}>
            <ALabel T={T}>Streak</ALabel>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 22, color: T.t1, fontWeight: 500, letterSpacing: '-0.02em' }}>{D.streak}</span>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t3 }}>days</span>
            </div>
            <div style={{ display: 'flex', gap: 3, marginTop: 8 }}>
              {[1,1,1,1,1,1,0].map((v,i) => (
                <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: v ? T.accent : T.line }}/>
              ))}
            </div>
          </APanel>
        </div>

        {/* Upcoming */}
        <APanel T={T} d={d} pad={18}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
            <ALabel T={T}>Upcoming sessions</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t2, letterSpacing: '0.14em', textTransform: 'uppercase' }}>Week ahead</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {D.upcoming.map((u, i, arr) => (
              <div key={u.date} onClick={() => navigate("/schedule")} className="a-tappable" style={{ display: 'flex', alignItems: 'center', gap: 14,
                padding: '12px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : 'none' }}>
                <div style={{ width: 36, textAlign: 'center', flex: '0 0 36px' }}>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{u.d}</div>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 14, color: T.t1, marginTop: 2 }}>{u.date.split(' ')[1]}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t1, fontWeight: 500 }}>{u.name}</div>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, marginTop: 3 }}>{u.min} min</div>
                </div>
                <Icon name="arrow" size={13} color={T.t3}/>
              </div>
            ))}
          </div>
        </APanel>

        <div style={{ height: 12 }}/>
      </div>
    </AScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// RECOVERY
// ───────────────────────────────────────────────────────────────
function AtlasRecovery({ mode='dark', d=1 }) {
  const D = useAithosData();
  const T = atlasTokens(mode);
  return (
    <AScreen T={T} active="recovery">
      <AHeader T={T} kicker={`Recovery · ${D.kickerShort}`} title={`${D.readinessLabel}.`} sub="HRV elevated, RHR low. Cleared for full intensity."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 12 * d }}>
        {/* Big score panel */}
        <APanel T={T} d={d} pad={24}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <ARing T={T} value={D.readinessPct} size={132} stroke={6} label=""/>
            <div style={{ flex: 1 }}>
              <ALabel T={T}>State</ALabel>
              <div style={{ fontFamily: atlasFont.body, fontSize: 24, fontWeight: 500, color: T.t1, letterSpacing: '-0.02em', marginTop: 6 }}>{D.readinessLabel}</div>
              <div style={{ fontFamily: atlasFont.body, fontSize: 12, color: T.t2, marginTop: 6, lineHeight: 1.5 }}>
                You scored higher than 82% of your last 30 days.
                Your nervous system is ready.
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 14, marginTop: 22, paddingTop: 18, borderTop: `1px solid ${T.line}` }}>
            <AMetric T={T} value={D.hrv} unit="ms" label="HRV" big={22} delta={D.hrvDelta}/>
            <AMetric T={T} value={D.rhr} unit="bpm" label="RHR" big={22} delta=""/>
            <AMetric T={T} value="92" unit="/100" label="Sleep" big={22}/>
            <AMetric T={T} value={D.strain} unit="" label="Strain" big={22}/>
          </div>
        </APanel>

        {/* HRV trend */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div>
              <ALabel T={T}>HRV · 14-day</ALabel>
              <div style={{ fontFamily: atlasFont.mono, fontSize: 26, fontWeight: 500, color: T.t1, marginTop: 8, letterSpacing: '-0.02em' }}>
                {D.hrv}<span style={{ fontSize: 13, color: T.t3 }}> ms</span>
              </div>
            </div>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.pos }}>{D.hrvDelta}</span>
          </div>
          <div style={{ marginTop: 18 }}>
            <ALine T={T} data={D.hrvTrend} h={84} w={340}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontFamily: atlasFont.mono, fontSize: 10, color: T.t3 }}>
            <span>May 06</span><span>May 13</span><span>May 20</span>
          </div>
        </APanel>

        {/* Recommendation */}
        <APanel T={T} d={d} pad={20}>
          <ALabel T={T}>Today's prescription</ALabel>
          <div style={{ fontFamily: atlasFont.body, fontSize: 17, fontWeight: 500, color: T.t1, marginTop: 8, letterSpacing: '-0.01em' }}>Train at prescribed intensity</div>
          <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t2, marginTop: 6, lineHeight: 1.55 }}>
            Add a 10-min sauna or 2-min cold exposure post-session to push HRV
            higher. Skip caffeine after 14:00.
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            {['Sauna 10m', 'Mobility 8m', 'Hydrate +500ml'].map(c => (
              <div key={c} style={{ padding: '6px 12px', borderRadius: 99, border: `1px solid ${T.line}`,
                fontFamily: atlasFont.mono, fontSize: 10, color: T.t2, textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c}</div>
            ))}
          </div>
        </APanel>

        {/* Sleep architecture */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Sleep architecture · last night</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>7h 42m</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <ASleepArch T={T} stages={D.sleepStages}/>
          </div>
          <CRuleA T={T}/>
          <div style={{ fontFamily: atlasFont.body, fontSize: 12, color: T.t2, lineHeight: 1.5 }}>
            Deep sleep <span style={{ color: T.t1 }}>23%</span> — within target.
            REM was elevated, recovery substrate is in good shape.
          </div>
        </APanel>

        {/* 30-day adherence */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>30-day recovery quality</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.pos }}>27 of 30 · A</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <AHeatmap T={T} data={D.adherence30}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.14em' }}>
            <span>30D AGO</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>LOW</span>
              <div style={{ display: 'flex', gap: 2 }}>
                {[T.chip, `${T.accent}33`, `${T.accent}80`, T.accent].map((c,i) =>
                  <div key={i} style={{ width: 8, height: 8, borderRadius: 1.5, background: c }}/>)}
              </div>
              <span>HIGH</span>
            </div>
            <span>TODAY</span>
          </div>
        </APanel>

        <div style={{ height: 12 }}/>
      </div>
    </AScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// WORKOUT (mid-session)
// ───────────────────────────────────────────────────────────────
function AtlasWorkout({ mode='dark', d=1 }) {
  const D = useAithosData();
  const T = atlasTokens(mode);
  const [, navigate] = useLocation();
  return (
    <AScreen T={T} active="workout">
      <div style={{ padding: '0 22px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => navigate("/")} aria-label="Back to home" style={{ width: 34, height: 34, borderRadius: 17, border: `1px solid ${T.line}`, cursor: 'pointer',
          background: 'transparent', color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="arrowLeft" size={14} color={T.t2}/>
        </button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase' }}>Exercise 1 / 5</div>
          <div style={{ fontFamily: atlasFont.body, fontSize: 14, color: T.t1, marginTop: 3, fontWeight: 500 }}>Lower Body · Strength</div>
        </div>
        <div style={{ fontFamily: atlasFont.mono, fontSize: 13, color: T.t1, padding: '6px 10px', borderRadius: 8, background: T.chip }}>22:14</div>
      </div>

      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 12 * d }}>
        {/* Hero exercise */}
        <APanel T={T} d={d} pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: 200 }}>
            <img src="/redesign-img/back-squat.jpg" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.7)' }}/>
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 40%, rgba(0,0,0,0.7) 100%)' }}/>
            <div style={{ position: 'absolute', left: 18, bottom: 16, right: 18 }}>
              <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: 'rgba(255,255,255,0.6)', letterSpacing: '0.18em', textTransform: 'uppercase' }}>Compound · Quads, Glutes</div>
              <div style={{ fontFamily: atlasFont.body, fontSize: 24, fontWeight: 500, color: '#fff', marginTop: 5, letterSpacing: '-0.02em' }}>Back Squat</div>
            </div>
          </div>
          <div style={{ padding: '18px 18px 0' }}>
            <ALabel T={T}>Set 3 of 4 · target rep range 5</ALabel>
            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              <div style={{ flex: 1, padding: '14px 14px', borderRadius: 10, background: T.surface2, border: `1px solid ${T.line}` }}>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase' }}>Weight</div>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 28, fontWeight: 500, color: T.t1, marginTop: 4, letterSpacing: '-0.02em' }}>102<span style={{ fontSize: 12, color: T.t3, marginLeft: 4 }}>kg</span></div>
              </div>
              <div style={{ flex: 1, padding: '14px 14px', borderRadius: 10, background: T.surface2, border: `1px solid ${T.line}` }}>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase' }}>Reps</div>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 28, fontWeight: 500, color: T.t1, marginTop: 4, letterSpacing: '-0.02em' }}>5</div>
              </div>
              <div style={{ flex: 1, padding: '14px 14px', borderRadius: 10, background: T.surface2, border: `1px solid ${T.line}` }}>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase' }}>RPE</div>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 28, fontWeight: 500, color: T.accent, marginTop: 4, letterSpacing: '-0.02em' }}>8.0</div>
              </div>
            </div>
            {/* Set markers */}
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              {[{w:100,r:5,d:1},{w:102,r:5,d:1},{w:102,r:5,d:0},{w:102,r:5,d:0}].map((s,i) => (
                <div key={i} style={{ flex: 1, padding: '10px 0', borderRadius: 8,
                  background: i === 2 ? T.chip : 'transparent',
                  border: `1px solid ${i === 2 ? T.accent : T.line}`,
                  textAlign: 'center' }}>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, letterSpacing: '0.1em' }}>SET {i+1}</div>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 13, color: s.d ? T.t1 : T.t3, marginTop: 4 }}>{s.d ? `${s.w} × ${s.r}` : '—'}</div>
                </div>
              ))}
            </div>
            <button onClick={() => navigate("/workout")} style={{ width: '100%', marginTop: 16, padding: '14px 0', background: T.t1, color: T.bg, border: 'none', cursor: 'pointer',
              borderRadius: 10, fontFamily: atlasFont.body, fontSize: 14, fontWeight: 500, letterSpacing: '0.02em' }}>
              Log set 3 → start rest
            </button>
            <div style={{ height: 18 }}/>
          </div>
        </APanel>

        {/* Form cue */}
        <APanel T={T} d={d} pad={16}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ width: 6, height: 6, borderRadius: 3, background: T.accent, marginTop: 8 }}/>
            <div style={{ flex: 1 }}>
              <ALabel T={T}>Coach cue · last set</ALabel>
              <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t1, marginTop: 6, lineHeight: 1.5 }}>
                "Keep the bar over mid-foot through the drive. Knees tracked
                well. Add 2.5kg next session if RPE stays ≤ 8."
              </div>
            </div>
          </div>
        </APanel>


        {/* Rest timer + HR live */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, alignItems: 'center' }}>
            <div>
              <ALabel T={T}>Rest · 90s</ALabel>
              <div style={{ marginTop: 12 }}>
                <ARestTimer T={T} totalSec={90}/>
              </div>
            </div>
            <div>
              <ALabel T={T}>HR · live</ALabel>
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontFamily: atlasFont.mono, fontSize: 28, color: T.t1, fontWeight: 500, letterSpacing: '-0.02em' }}>128</span>
                <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t3 }}>bpm</span>
              </div>
              <div style={{ marginTop: 8 }}>
                <AHRLive T={T} data={D.hrLive}/>
              </div>
              <div style={{ marginTop: 8, fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                Z3 · Aerobic
              </div>
            </div>
          </div>
        </APanel>

        {/* Exercise list */}
        <APanel T={T} d={d} pad={18}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Session · {D.todayWorkout?.name ?? "—"}</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>1 / 5</span>
          </div>
          <div style={{ marginTop: 14 }}>
            {(D.todayWorkout?.exercises ?? []).map((ex, i) => {
              const state = i === 0 ? 'active' : i < 1 ? 'done' : 'next';
              return (
                <div key={ex.name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0',
                  borderBottom: i < (D.todayWorkout?.exercises ?? []).length - 1 ? `1px solid ${T.line2}` : 'none' }}>
                  <div style={{ width: 22, height: 22, borderRadius: 11, flex: '0 0 22px',
                    background: state === 'active' ? T.accent : state === 'done' ? T.pos : 'transparent',
                    border: state === 'next' ? `1px solid ${T.line}` : 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {state === 'done' && <Icon name="check" size={11} color={T.bg} stroke={2.2}/>}
                    {state === 'active' && <span style={{ width: 6, height: 6, borderRadius: 3, background: T.bg }}/>}
                    {state === 'next' && <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3 }}>{i+1}</span>}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: state === 'next' ? T.t2 : T.t1, fontWeight: 500 }}>{ex.name}</div>
                    <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, marginTop: 2 }}>{ex.sets} · {ex.load}</div>
                  </div>
                  {state === 'active' && (
                    <span style={{ fontFamily: atlasFont.mono, fontSize: 9, color: T.accent, letterSpacing: '0.14em', textTransform: 'uppercase' }}>● Now</span>
                  )}
                </div>
              );
            })}
          </div>
        </APanel>

        <div style={{ height: 12 }}/>
      </div>
    </AScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// PROGRESS
// ───────────────────────────────────────────────────────────────
function AtlasProgress({ mode='dark', d=1 }) {
  const D = useAithosData();
  const T = atlasTokens(mode);
  const [period, setPeriod] = useState('90d');
  return (
    <AScreen T={T} active="progress">
      <AHeader T={T} kicker="Progress · Last 90 days" title="Strength up 8.4%." sub="Volume holding. Three lift PRs this block."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 12 * d }}>
        {/* Period selector */}
        <div style={{ display: 'flex', gap: 6, padding: 4, background: T.surface, borderRadius: 10, border: `1px solid ${T.line}` }}>
          {['7d','30d','90d','1y'].map((p) => (
            <button key={p} onClick={() => setPeriod(p)} style={{ flex: 1, padding: '8px 0', borderRadius: 7, border: 'none', cursor: 'pointer',
              background: p === period ? T.t1 : 'transparent', color: p === period ? T.bg : T.t2,
              fontFamily: atlasFont.mono, fontSize: 11, fontWeight: 500, letterSpacing: '0.06em' }}>{p.toUpperCase()}</button>
          ))}
        </div>

        {/* Hero chart */}
        <APanel T={T} d={d} pad={20}>
          <ALabel T={T}>Estimated 1RM index</ALabel>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 8 }}>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 36, fontWeight: 500, color: T.t1, letterSpacing: '-0.03em' }}>{D.strengthIndex ?? "132.6"}</span>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.pos }}>+8.4% vs Feb</span>
          </div>
          <div style={{ marginTop: 18 }}>
            <ALine T={T} data={D.strengthTrajectory} h={140} w={340}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontFamily: atlasFont.mono, fontSize: 10, color: T.t3 }}>
            <span>Feb</span><span>Mar</span><span>Apr</span><span>May</span>
          </div>
        </APanel>

        {/* PRs */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Personal records · last 90d</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>3 new</span>
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column' }}>
            {[
              { lift: 'Back Squat', prev: 142.5, now: 152.5, date: 'May 12' },
              { lift: 'Deadlift', prev: 175, now: 185, date: 'Apr 28' },
              { lift: 'Bench Press', prev: 102.5, now: 107.5, date: 'Apr 18' },
            ].map((r, i, arr) => (
              <div key={r.lift} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line}` : 'none' }}>
                <div>
                  <div style={{ fontFamily: atlasFont.body, fontSize: 14, color: T.t1, fontWeight: 500 }}>{r.lift}</div>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, marginTop: 2, letterSpacing: '0.1em' }}>{r.date.toUpperCase()}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 14, color: T.t1 }}>{r.now}<span style={{ color: T.t3, fontSize: 11 }}> kg</span></div>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.pos, marginTop: 2 }}>+{r.now - r.prev} kg</div>
                </div>
              </div>
            ))}
          </div>
        </APanel>

        {/* Volume by muscle */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Weekly volume · sets vs target</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>This week</span>
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {D.volumeByMuscle.map(m => {
              const pct = Math.min(m.sets / (m.target * 1.4), 1);
              const targetPct = m.target / (m.target * 1.4);
              const over = m.sets > m.target;
              return (
                <div key={m.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: atlasFont.mono, fontSize: 11, marginBottom: 6 }}>
                    <span style={{ color: T.t2 }}>{m.name}</span>
                    <span style={{ color: T.t1 }}>{m.sets} <span style={{ color: T.t3 }}>/ {m.target}</span></span>
                  </div>
                  <div style={{ position: 'relative', height: 6, borderRadius: 3, background: T.chip, overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct*100}%`,
                      background: over ? T.pos : T.accent, borderRadius: 3 }}/>
                    <div style={{ position: 'absolute', left: `${targetPct*100}%`, top: -2, bottom: -2, width: 1, background: T.t2, opacity: 0.5 }}/>
                  </div>
                </div>
              );
            })}
          </div>
        </APanel>


        {/* Lift small-multiples */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Main lifts · 90-day trajectory</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>kg</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
            <ALiftMini T={T} data={D.liftSeries.squat} name="Back Squat" value="152.5" delta="+10"/>
            <ALiftMini T={T} data={D.liftSeries.deadlift} name="Deadlift" value="185" delta="+10"/>
            <ALiftMini T={T} data={D.liftSeries.bench} name="Bench Press" value="107.5" delta="+5"/>
            <ALiftMini T={T} data={D.liftSeries.press} name="OH Press" value="77.5" delta="+2.5"/>
          </div>
        </APanel>

        {/* Adherence heatmap */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>30-day training adherence</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.pos }}>92% · 25 of 27</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <AHeatmap T={T} data={D.adherence30}/>
          </div>
        </APanel>

        {/* Body comp dual */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Body composition · 12 weeks</ALabel>
            <div style={{ display: 'flex', gap: 12 }}>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.accent }}>● Lean +1.3</span>
              <span style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t2 }}>● Fat −2.7%</span>
            </div>
          </div>
          <div style={{ position: 'relative', marginTop: 16, height: 90 }}>
            <ALine T={T} data={D.bodyComp.leanMass} h={90} w={340} color={T.accent} fill={false} gradId="atlasLean"/>
            <div style={{ position: 'absolute', inset: 0 }}>
              <ALine T={T} data={D.bodyComp.bodyFat.map(v => v + 50)} h={90} w={340} color={T.t2} fill={false} gradId="atlasFat"/>
            </div>
          </div>
        </APanel>

        <div style={{ height: 12 }}/>
      </div>
    </AScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// NUTRITION
// ───────────────────────────────────────────────────────────────
function AtlasNutrition({ mode='dark', d=1 }) {
  const D = useAithosData();
  const T = atlasTokens(mode);
  const [, navigate] = useLocation();
  const macros = [
    { name: 'Protein', val: D.macros.p.v, goal: D.macros.p.t, unit: 'g' },
    { name: 'Carbs', val: D.macros.c.v, goal: D.macros.c.t, unit: 'g' },
    { name: 'Fat', val: D.macros.f.v, goal: D.macros.f.t, unit: 'g' },
  ];
  return (
    <AScreen T={T} active="nutrition">
      <AHeader T={T} kicker={`Nutrition · ${D.kickerShort}`} title={`${D.kcalConsumed} kcal`} sub={`Of ${D.kcalTarget} target · on pace for surplus by 18:00`}/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 12 * d }}>
        {/* Hero kcal */}
        <APanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <ARing T={T} value={D.kcalTarget ? Math.round((D.kcalConsumed / D.kcalTarget) * 100) : 0} max={100} size={108} stroke={5} label="of target"/>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {macros.map(m => (
                <div key={m.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: atlasFont.mono, fontSize: 11, marginBottom: 5 }}>
                    <span style={{ color: T.t2 }}>{m.name}</span>
                    <span style={{ color: T.t1 }}>{m.val}<span style={{ color: T.t3 }}> / {m.goal}{m.unit}</span></span>
                  </div>
                  <div style={{ height: 4, borderRadius: 2, background: T.chip, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${(m.val/m.goal)*100}%`, background: T.accent }}/>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </APanel>

        {/* Meals */}
        <APanel T={T} d={d} pad={20}>
          <ALabel T={T}>Today's meals</ALabel>
          <div style={{ marginTop: 12 }}>
            {D.meals.map((m, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 0', borderBottom: i < D.meals.length - 1 ? `1px solid ${T.line}` : 'none' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, letterSpacing: '0.1em' }}>{m.time}</div>
                  <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t1, marginTop: 3 }}>{m.name}</div>
                  <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, marginTop: 4 }}>
                    P {m.p} · C {m.c} · F {m.f}
                  </div>
                </div>
                <div style={{ fontFamily: atlasFont.mono, fontSize: 14, color: T.t1, marginLeft: 12 }}>{m.kcal}<span style={{ color: T.t3, fontSize: 10 }}> kcal</span></div>
              </div>
            ))}
          </div>
          <button onClick={() => navigate("/nutrition-classic")} style={{ width: '100%', marginTop: 14, padding: '12px 0', background: 'transparent', border: `1px solid ${T.line}`,
            borderRadius: 10, fontFamily: atlasFont.body, fontSize: 13, color: T.t1, fontWeight: 500, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Icon name="plus" size={14} color={T.t1}/> Log a meal
          </button>
        </APanel>

        {/* Supplements row */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Supplements · {D.supplements.filter(s => s.taken).length} of {D.supplements.length}</ALabel>
            <span onClick={() => navigate("/nutrition-classic?tab=supplements")} className="a-tappable" style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>Edit stack</span>
          </div>
          <div style={{ marginTop: 12 }}>
            {D.supplements.map((s, i) => (
              <div key={s.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 0', borderBottom: i < D.supplements.length - 1 ? `1px solid ${T.line}` : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div onClick={() => !s.taken && D.logSupplement(s.id)} role="checkbox" aria-checked={s.taken}
                    style={{ width: 22, height: 22, borderRadius: 11, cursor: s.taken ? 'default' : 'pointer',
                    background: s.taken ? T.accent : 'transparent', border: `1px solid ${s.taken ? T.accent : T.line}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {s.taken && <Icon name="check" size={12} color={T.bg} stroke={2.2}/>}
                  </div>
                  <div>
                    <div style={{ fontFamily: atlasFont.body, fontSize: 13, color: T.t1 }}>{s.name}</div>
                    <div style={{ fontFamily: atlasFont.mono, fontSize: 10, color: T.t3, marginTop: 2 }}>{s.dose} · {s.timing}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </APanel>


        {/* Hydration timeline */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Hydration · today</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>1.75 / 3.0 L</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <AHydroBars T={T} data={D.hydration}/>
          </div>
        </APanel>

        {/* Micronutrients */}
        <APanel T={T} d={d} pad={20}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <ALabel T={T}>Micronutrients · today</ALabel>
            <span style={{ fontFamily: atlasFont.mono, fontSize: 11, color: T.t2 }}>4 tracked</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 18 }}>
            {D.micro.map((m, i) => (
              <AMiniRing key={m.name} T={T} value={m.val} max={m.goal} label={m.name} unit={m.unit}
                color={i === 0 ? T.alert : i === 1 ? T.accent : i === 2 ? T.warn : T.pos}/>
            ))}
          </div>
        </APanel>

        <div style={{ height: 12 }}/>
      </div>
    </AScreen>
  );
}

export { AtlasHome, AtlasRecovery, AtlasWorkout, AtlasProgress, AtlasNutrition };
