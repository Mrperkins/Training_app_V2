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

// CLINIC — Lab Report direction
// Levels / Function Health / Equinox DNA. Light-default with warm bone paper,
// ink black, sage and camel as duo-accents. Instrument Serif display +
// Hanken Grotesk body + IBM Plex Mono data. Editorial wellness magazine.

const clinicTokens = (mode) => {
  if (mode === 'dark') return {
    bg: '#13110E', surface: '#1C1915', surface2: '#252118',
    line: 'rgba(239,231,215,0.10)', line2: 'rgba(239,231,215,0.05)',
    t1: '#EFE7D6', t2: '#A89C84', t3: '#6F6450',
    ink: '#EFE7D6',
    sage: '#A0B58A', camel: '#D4B084', accent: '#A0B58A',
    pos: '#A0B58A', warn: '#D4B084', alert: '#C97B6D',
    chip: 'rgba(239,231,215,0.07)', divRule: 'rgba(239,231,215,0.15)',
  };
  return {
    bg: '#F2EDE3', surface: '#FAF6EC', surface2: '#E9E2D2',
    line: 'rgba(26,22,18,0.10)', line2: 'rgba(26,22,18,0.05)',
    t1: '#1A1612', t2: '#5A4F40', t3: '#8A7E69',
    ink: '#1A1612',
    sage: '#5E7A4F', camel: '#A8855A', accent: '#5E7A4F',
    pos: '#5E7A4F', warn: '#A8855A', alert: '#A8392A',
    chip: 'rgba(26,22,18,0.05)', divRule: 'rgba(26,22,18,0.18)',
  };
};

const clinicFont = {
  body: '"Hanken Grotesk", -apple-system, system-ui, sans-serif',
  display: '"Instrument Serif", "Cormorant Garamond", Georgia, serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
};

// ─── Atoms ─────────────────────────────────────────────────────
function CPanel({ T, d=1, children, style, pad=20, border=true }) {
  return <div style={{
    background: T.surface, borderRadius: 8,
    border: border ? `1px solid ${T.line}` : 'none', padding: pad * d, ...style,
  }}>{children}</div>;
}
function CLabel({ T, children, color }) {
  return <div style={{
    fontFamily: clinicFont.mono, fontSize: 10, letterSpacing: '0.16em',
    color: color || T.t3, textTransform: 'uppercase', fontWeight: 500,
  }}>{children}</div>;
}
function CSerif({ T, children, size=28, italic=false, color, weight=400, style }) {
  return <div style={{
    fontFamily: clinicFont.display, fontSize: size, fontWeight: weight,
    color: color || T.t1, letterSpacing: '-0.005em', lineHeight: 1.05,
    fontStyle: italic ? 'italic' : 'normal', ...style,
  }}>{children}</div>;
}
function CRule({ T, mt=12, mb=12 }) {
  return <div style={{ height: 1, background: T.divRule, marginTop: mt, marginBottom: mb }}/>;
}
function CKV({ T, k, v, unit, note }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
      padding: '10px 0', borderBottom: `1px solid ${T.line2}` }}>
      <div>
        <div style={{ fontFamily: clinicFont.body, fontSize: 13, color: T.t1, fontWeight: 500 }}>{k}</div>
        {note && <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 2 }}>ref · {note}</div>}
      </div>
      <div style={{ fontFamily: clinicFont.mono, fontSize: 14, color: T.t1, fontWeight: 500 }}>
        {v}{unit && <span style={{ color: T.t3, fontSize: 11, marginLeft: 4 }}>{unit}</span>}
      </div>
    </div>
  );
}

// Lab-report sparkline: minimal line on rule with reference band — animated draw
function CSpark({ T, data, h=64, w=320, color, refBand=true, gradId='clinicA' }) {
  const min = Math.min(...data), max = Math.max(...data);
  const pad = (max-min) * 0.2 || 1;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const c = color || T.sage;
  const bandTop = h * 0.3, bandBot = h * 0.7;
  const pathRef = useRef(null);
  const [len, setLen] = useState(0);
  useEffect(() => { if (pathRef.current) setLen(pathRef.current.getTotalLength()); }, [data]);
  const p = useDraw(1700, 300, [data]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block' }}>
      {refBand && <rect x="0" y={bandTop} width={w} height={bandBot - bandTop} fill={c} opacity="0.08"/>}
      <line x1="0" x2={w} y1={h/2} y2={h/2} stroke={T.line} strokeDasharray="2 4"/>
      <path ref={pathRef} d={line} stroke={c} strokeWidth="1.75" fill="none" strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - p)}/>
      {data.map((_, i) => p > i / data.length && (
        <circle key={i} cx={xs[i]} cy={ys[i]} r={i === data.length - 1 ? 3.5 : 1.5} fill={c}/>
      ))}
    </svg>
  );
}

// Grade-style score — animated count up
function CScore({ T, value, max=100, grade='A−', label, big=72 }) {
  const n = useCountUp(value, 1400, 0, [value]);
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontFamily: clinicFont.display, fontSize: big, color: T.t1, lineHeight: 1, letterSpacing: '-0.04em', fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>
        {Math.round(n)}<span style={{ fontSize: big * 0.4, color: T.t3 }}>/{max}</span>
      </div>
      {grade && <div style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.sage, marginTop: 6, letterSpacing: '0.2em', fontWeight: 500 }}>GRADE · {grade}</div>}
      {label && <div style={{ fontFamily: clinicFont.body, fontSize: 12, color: T.t2, marginTop: 4 }}>{label}</div>}
    </div>
  );
}

// ─── Dense additions ──────────────────────────────────────────
function CHeatmap({ T, data = ADHERENCE_30 }) {
  const colors = [T.chip, `${T.sage}33`, `${T.sage}80`, T.sage];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(15, 1fr)', gap: 3 }}>
      {data.map((v, i) => (
        <div key={i} style={{
          aspectRatio: '1/1', borderRadius: 1,
          background: colors[v] || colors[0], opacity: v === 0 ? 0.55 : 1,
          animation: `aithos-fade-up .35s ease-out ${i * 14}ms both`,
        }}/>
      ))}
    </div>
  );
}

function CSleepArch({ T, stages = SLEEP_STAGES }) {
  const segs = [
    { k: 'Deep', v: stages.deep, c: T.t1 },
    { k: 'REM',  v: stages.rem, c: T.sage },
    { k: 'Light',v: stages.light, c: T.camel },
    { k: 'Awake',v: stages.awake, c: T.t3 },
  ];
  const p = useDraw(1300, 100);
  return (
    <div>
      <div style={{ display: 'flex', height: 8, overflow: 'hidden', background: T.chip }}>
        {segs.map(s => (
          <div key={s.k} style={{ flex: `${s.v} 0 0`, background: s.c, transform: `scaleX(${p})`, transformOrigin: 'left' }}/>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 14 }}>
        {segs.map(s => (
          <div key={s.k}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 7, height: 7, background: s.c }}/>
              <span style={{ fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase' }}>{s.k}</span>
            </div>
            <div style={{ fontFamily: clinicFont.display, fontSize: 22, color: T.t1, marginTop: 4, letterSpacing: '-0.02em' }}>
              {Math.floor(s.v)}<span style={{ fontSize: 12, color: T.t3 }}>h</span>{Math.round((s.v % 1) * 60).toString().padStart(2,'0')}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CRestTimer({ T, totalSec = 90 }) {
  const [sec] = useTimer(totalSec, true);
  const pct = 1 - (sec / totalSec);
  const size = 130, stroke = 3, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size/2} cy={size/2} r={r} stroke={T.line} strokeWidth={stroke} fill="none"/>
        <circle cx={size/2} cy={size/2} r={r} stroke={T.sage} strokeWidth={stroke} fill="none"
          strokeDasharray={`${pct * c} ${c}`} strokeLinecap="butt"
          style={{ transition: 'stroke-dasharray .9s linear' }}/>
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.22em', textTransform: 'uppercase' }}>Rest</span>
        <span style={{ fontFamily: clinicFont.display, fontSize: 38, color: T.t1, fontWeight: 400, letterSpacing: '-0.04em', fontVariantNumeric: 'tabular-nums', marginTop: 4, lineHeight: 1 }}>{formatMMSS(sec)}</span>
      </div>
    </div>
  );
}

function CHRLive({ T, data = HR_LIVE }) {
  const w = 280, h = 50;
  const min = Math.min(...data), max = Math.max(...data);
  const pad = 6;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block' }}>
      <path d={line} stroke={T.alert} strokeWidth="1.5" fill="none" strokeLinecap="round" opacity="0.95"/>
      <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="3" fill={T.alert}/>
      <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="7" fill={T.alert} opacity="0.3" className="a-pulse-soft"/>
    </svg>
  );
}

function CLiftMini({ T, data, name, value, delta }) {
  const w = 120, h = 30;
  const min = Math.min(...data), max = Math.max(...data);
  const ys = data.map(v => h - ((v - min) / (max - min || 1)) * h);
  const xs = data.map((_,i) => (i/(data.length-1)) * w);
  const line = data.map((_,i) => `${i===0?'M':'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  return (
    <div style={{ padding: '14px', borderTop: `1px solid ${T.line}`, borderLeft: `1px solid ${T.line}` }}>
      <div style={{ fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase' }}>{name}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 6 }}>
        <span style={{ fontFamily: clinicFont.display, fontSize: 26, color: T.t1, letterSpacing: '-0.02em', lineHeight: 1 }}>{value}</span>
        <span style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.sage, fontWeight: 500 }}>{delta}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block', marginTop: 8, height: 28 }}>
        <path d={line} stroke={T.sage} strokeWidth="1.5" fill="none" strokeLinecap="round"/>
        <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r="2.5" fill={T.sage}/>
      </svg>
    </div>
  );
}

function CHydroBars({ T, data = HYDRATION_DAY }) {
  const max = Math.max(...data.map(d => d.ml), 500);
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', height: 78 }}>
      {data.map((d, i) => (
        <div key={d.h} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
          <span style={{ fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, fontVariantNumeric: 'tabular-nums' }}>{d.ml > 0 ? d.ml : '·'}</span>
          <div style={{ width: '100%', height: (d.ml / max) * 50, background: d.ml > 0 ? T.t1 : T.line,
            animation: `aithos-bar-grow .6s ease-out ${i * 60}ms both` }}/>
          <span style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3 }}>{d.h}</span>
        </div>
      ))}
    </div>
  );
}

function CMicroBar({ T, value, max, label, unit }) {
  const pct = Math.min(value / max, 1);
  const p = useDraw(1500, 100, [value]);
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontFamily: clinicFont.body, fontSize: 12, color: T.t1, fontWeight: 500 }}>{label}</span>
        <span style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.t2 }}>
          <span style={{ color: T.t1 }}>{value}</span> <span style={{ color: T.t3 }}>/ {max} {unit}</span>
        </span>
      </div>
      <div style={{ position: 'relative', height: 1.5, background: T.line, marginTop: 8 }}>
        <div style={{ position: 'absolute', left: 0, top: -3.5, bottom: -3.5, width: `${pct * p * 100}%`, background: pct >= 0.9 ? T.sage : T.camel }}/>
      </div>
    </div>
  );
}

function CHeader({ T, kicker, eyebrow, title, sub }) {
  const [, navigate] = useLocation();
  return (
    <div style={{ padding: '12px 24px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
        <button
          onClick={() => window.dispatchEvent(new Event("volt:open-menu"))}
          aria-label="Open menu"
          style={{ width: 36, height: 36, borderRadius: 18, background: 'transparent', border: `1px solid ${T.line}`, cursor: 'pointer',
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="menu" size={16} color={T.t2}/>
        </button>
        <AithosWordmark family={clinicFont.display} size={20} weight={400} color={T.t1} tracking={-0.005} subtle/>
        <button
          onClick={() => navigate("/profile")}
          aria-label="Profile"
          style={{ width: 36, height: 36, borderRadius: 18, background: 'transparent', border: `1px solid ${T.line}`, cursor: 'pointer',
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="user" size={16} color={T.t2}/>
        </button>
      </div>
      {kicker && <CLabel T={T}>{kicker}</CLabel>}
      {eyebrow && <CLabel T={T} color={T.camel}>{eyebrow}</CLabel>}
      <CSerif T={T} size={42} italic weight={400}>{title}</CSerif>
      {sub && <div style={{ fontFamily: clinicFont.body, fontSize: 14, color: T.t2, marginTop: 10, lineHeight: 1.55, maxWidth: 320 }}>{sub}</div>}
    </div>
  );
}

function CTabs({ T, active='home' }) {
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
    <div style={{ background: T.bg, paddingBottom: "max(16px, env(safe-area-inset-bottom))", paddingTop: 4, borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: 'flex' }}>
        {items.map(it => {
          const on = it.id === active;
          return (
            <div key={it.id} onClick={() => navigate(ROUTES[it.id])} style={{ flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', padding: '10px 0 4px', gap: 4, position: 'relative', cursor: 'pointer' }}>
              {on && <div style={{ position: 'absolute', top: 0, width: 30, height: 1.5, background: T.t1 }}/>}
              <Icon name={it.n} size={19} color={on ? T.t1 : T.t3} stroke={on ? 1.7 : 1.4}/>
              <span style={{ fontFamily: clinicFont.mono, fontSize: 9, color: on ? T.t1 : T.t3, fontWeight: on ? 500 : 400, letterSpacing: '0.1em', textTransform: 'uppercase' }}>{it.l}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CScreen({ T, children, active }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", background: T.bg }}>
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column',
        background: T.bg, color: T.t1, fontFamily: clinicFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, overflow: 'auto', overscrollBehavior: 'contain' }}>{children}</div>
        <CTabs T={T} active={active}/>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────
// HOME
// ───────────────────────────────────────────────────────────────
function ClinicHome({ mode='dark', d=1 }) {
  const T = clinicTokens(mode);
  const D = useAithosData();
  const [, navigate] = useLocation();
  return (
    <CScreen T={T} active="home">
      <CHeader T={T} kicker={`${D.kicker} · Issue 142`} title={<span>{D.greeting}, <em>{D.firstName}</em>.</span>} sub="A primed body. The lower-body programming is asking to be trained today."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Hero — report card */}
        <CPanel T={T} d={d} pad={24}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
            <CLabel T={T}>Today's reading</CLabel>
            <CLabel T={T} color={T.sage}>↑ {D.readinessLabel ?? "—"}</CLabel>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 10 }}>
            <CScore T={T} value={D.readinessPct ?? 0} grade="A−" big={72}/>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <CKV T={T} k="HRV" v={D.hrv ?? "—"} unit="ms" note="ref 58–72"/>
              <CKV T={T} k="Resting HR" v={D.rhr ?? "—"} unit="bpm" note="ref 50–60"/>
              <CKV T={T} k="Sleep" v={D.sleep ?? "—"} note={D.sleepQuality ?? ""}/>
            </div>
          </div>
        </CPanel>

        {/* Today's session */}
        <CPanel T={T} d={d} pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: 180 }}>
            <img src="/redesign-img/back-squat.jpg" alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', filter: mode === 'dark' ? 'brightness(0.7) sepia(0.15)' : 'brightness(0.95) sepia(0.18) saturate(0.9)' }}/>
            <div style={{ position: 'absolute', inset: 0,
              background: mode === 'dark'
                ? 'linear-gradient(180deg, transparent 30%, rgba(19,17,14,0.96) 100%)'
                : 'linear-gradient(180deg, transparent 30%, rgba(250,246,236,0.95) 100%)' }}/>
            <div style={{ position: 'absolute', left: 22, top: 18, padding: '4px 10px', background: T.t1, color: T.bg,
              fontFamily: clinicFont.mono, fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 500 }}>
              Today · 09:30
            </div>
            <div style={{ position: 'absolute', left: 22, bottom: 18, right: 22 }}>
              <CSerif T={T} size={26} italic weight={400}>{D.todayWorkout?.name ?? "—"}</CSerif>
              <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t2, marginTop: 6, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                {D.todayWorkout?.block ?? "—"} · {D.todayWorkout?.exercises?.length ?? 0} lifts · {D.todayWorkout?.duration ?? "—"}m
              </div>
            </div>
          </div>
          <div style={{ padding: '14px 18px' }}>
            <button onClick={() => navigate("/workout")} style={{ width: '100%', padding: '14px 0', background: T.t1, color: T.bg, border: 'none',
              borderRadius: 0, fontFamily: clinicFont.body, fontSize: 13, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              Begin session <Icon name="arrow" size={14} color={T.bg}/>
            </button>
          </div>
        </CPanel>

        {/* Editorial brief — coach AI */}
        <CPanel T={T} d={d} pad={24} style={{ background: T.surface2 }}>
          <CLabel T={T} color={T.camel}>Brief · from your coach</CLabel>
          <CSerif T={T} size={20} italic weight={400} style={{ marginTop: 10 }}>
            {D.aiRead ?? `"Your nervous system woke up confident. The squat programming wants you today. Eat the extra 250 kcal at dinner."`}
          </CSerif>
          <CRule T={T} mt={14} mb={10}/>
          <div onClick={() => navigate("/aithos-coach")} className="a-tappable" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase' }}>
              — synthesized from Whoop · sleep · plan
            </div>
            <Icon name="arrow" size={14} color={T.t2}/>
          </div>
        </CPanel>

        {/* AI Coach + Pathway quick access */}
        <div style={{ display: 'flex', gap: 12 }}>
          <CPanel T={T} d={d} pad={18} style={{ flex: 1 }}>
            <div onClick={() => navigate("/coach-hub")} style={{ cursor: 'pointer' }} data-testid="card-today-coach-team">
              <CLabel T={T} color={T.camel}>Your Coaching Team</CLabel>
              <CSerif T={T} size={20} italic weight={400} style={{ marginTop: 8 }}>Meet the team</CSerif>
              <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 8, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Trainer · nutrition · PT · more</div>
            </div>
          </CPanel>
          <CPanel T={T} d={d} pad={18} style={{ flex: 1 }}>
            <div onClick={() => navigate("/profile?pathway=change")} style={{ cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <CLabel T={T}>Pathway</CLabel>
                <CLabel T={T} color={T.camel}>Change</CLabel>
              </div>
              <CSerif T={T} size={22} italic weight={400} style={{ marginTop: 8 }}>{D.pathwayLabel}</CSerif>
            </div>
          </CPanel>
        </div>

        {/* Quick stats — index style */}
        <CPanel T={T} d={d} pad={20}>
          <CLabel T={T}>Indices · today</CLabel>
          <div style={{ marginTop: 10 }}>
            <CKV T={T} k="Sleep" v="7h 42m" note="92% quality"/>
            <CKV T={T} k="Active calories" v="320" unit="kcal" note="goal 600"/>
            <CKV T={T} k="Hydration" v="0.8" unit="L" note="goal 3 L"/>
            <CKV T={T} k="Steps" v="4,210" note="goal 10k"/>
          </div>
        </CPanel>

        {/* Coach messages */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>Inbox · 1 new</CLabel>
            <div onClick={() => navigate("/inbox")} className="a-tappable"><CLabel T={T} color={T.camel}>Open</CLabel></div>
          </div>
          <div style={{ marginTop: 12 }}>
            {(D.coachMessages ?? []).slice(0,2).map((m, i, arr) => (
              <div key={i} onClick={() => navigate("/inbox")} className="a-tappable" style={{ display: 'flex', gap: 14, padding: '14px 0',
                borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : 'none' }}>
                <div style={{ width: 34, height: 34, background: T.surface2, border: `1px solid ${T.line}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 34px' }}>
                  <Icon name={i === 0 ? 'user' : 'sparkle'} size={14} color={T.t1}/>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: clinicFont.body, fontSize: 12, color: T.t1, fontWeight: 500 }}>{m.from}</span>
                    <span style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3 }}>{m.time}</span>
                  </div>
                  <div style={{ fontFamily: clinicFont.display, fontStyle: 'italic', fontSize: 15, color: T.t2, marginTop: 5, lineHeight: 1.45 }}>"{m.body}"</div>
                </div>
                {m.unread && <div style={{ width: 6, height: 6, borderRadius: 3, background: T.sage, marginTop: 14 }} className="a-pulse-dot"/>}
              </div>
            ))}
          </div>
        </CPanel>

        {/* Body + Streak */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <CPanel T={T} d={d} pad={16}>
            <CLabel T={T}>Body · 12w</CLabel>
            <div style={{ marginTop: 8 }}>
              <CSerif T={T} size={28} weight={400}>−2.7<span style={{ fontSize: 12, color: T.t3, fontFamily: clinicFont.mono }}> %</span></CSerif>
            </div>
            <div style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.sage, marginTop: 6, fontWeight: 500 }}>+1.3 kg lean</div>
          </CPanel>
          <CPanel T={T} d={d} pad={16}>
            <CLabel T={T}>Streak</CLabel>
            <div style={{ marginTop: 8 }}>
              <CSerif T={T} size={28} weight={400}>{D.streak ?? 0} <span style={{ fontSize: 12, color: T.t3, fontFamily: clinicFont.mono }}>days</span></CSerif>
            </div>
            <div style={{ display: 'flex', gap: 2, marginTop: 10 }}>
              {[1,1,1,1,1,1,0].map((v,i) => (
                <div key={i} style={{ flex: 1, height: 4, background: v ? T.t1 : T.line }}/>
              ))}
            </div>
          </CPanel>
        </div>

        {/* Upcoming */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T}>The week ahead</CLabel>
          <div style={{ marginTop: 10 }}>
            {(D.upcoming ?? []).map((u, i, arr) => (
              <div key={u.date} onClick={() => navigate("/schedule")} className="a-tappable" style={{ display: 'flex', alignItems: 'baseline', gap: 14,
                padding: '14px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : 'none' }}>
                <div style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.t3, letterSpacing: '0.12em', width: 60, flex: '0 0 60px' }}>{u.d.toUpperCase()} {u.date.split(' ')[1]}</div>
                <div style={{ flex: 1 }}>
                  <CSerif T={T} size={17} italic weight={400}>{u.name}</CSerif>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 3, letterSpacing: '0.12em' }}>{u.min} MIN</div>
                </div>
                <Icon name="arrow" size={13} color={T.t3}/>
              </div>
            ))}
          </div>
        </CPanel>

        <div style={{ height: 12 }}/>
      </div>
    </CScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// RECOVERY
// ───────────────────────────────────────────────────────────────
function ClinicRecovery({ mode='dark', d=1 }) {
  const T = clinicTokens(mode);
  const D = useAithosData();
  return (
    <CScreen T={T} active="recovery">
      <CHeader T={T} kicker="Recovery report · Tue May 20"
        title={<span>A <em>primed</em> body.</span>}
        sub="HRV elevated. Heart quiet. Clearance: full intensity."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Big report card */}
        <CPanel T={T} d={d} pad={28} style={{ textAlign: 'center' }}>
          <CLabel T={T}>Composite recovery</CLabel>
          <div style={{ marginTop: 14 }}>
            <CScore T={T} value={D.readinessPct ?? 0} grade="A−" big={120}/>
          </div>
          <CRule T={T} mt={18} mb={14}/>
          <div style={{ fontFamily: clinicFont.body, fontSize: 13, color: T.t2, lineHeight: 1.55, maxWidth: 280, margin: '0 auto' }}>
            <em>Higher than 82% of your last 30 days.</em> Your nervous system
            is ready. Cleared for prescribed intensity.
          </div>
        </CPanel>

        {/* Vitals table */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T}>Component metrics</CLabel>
          <div style={{ marginTop: 12 }}>
            <CKV T={T} k="HRV (rMSSD)" v={D.hrv ?? "—"} unit="ms" note="↑ above 28d avg · A"/>
            <CKV T={T} k="Resting heart rate" v={D.rhr ?? "—"} unit="bpm" note="↓ below baseline · A"/>
            <CKV T={T} k="Sleep efficiency" v="92" unit="%" note="↑ above 85% target · A"/>
            <CKV T={T} k="Recovery latency" v="14" unit="min" note="↓ below 22m target · A"/>
            <CKV T={T} k="Training strain" v={D.strain ?? "—"} unit="/21" note="optimal · B+"/>
            <CKV T={T} k="Skin temperature" v="–0.2" unit="°C" note="within range · A"/>
          </div>
        </CPanel>

        {/* HRV chart */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>HRV · 14-day trace</CLabel>
            <span style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.sage, fontWeight: 500 }}>{D.hrvDelta ?? ""}</span>
          </div>
          <CSerif T={T} size={32} weight={400} style={{ marginTop: 8 }}>
            {D.hrv ?? "—"}<span style={{ fontFamily: clinicFont.mono, fontSize: 13, color: T.t3 }}> ms</span>
          </CSerif>
          <div style={{ marginTop: 14 }}>
            <CSpark T={T} data={D.hrvTrend} h={86} w={340}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8,
            fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.12em' }}>
            <span>05.06</span><span>05.13</span><span>05.20</span>
          </div>
        </CPanel>

        {/* Prescription */}
        <CPanel T={T} d={d} pad={22} style={{ background: T.surface2 }}>
          <CLabel T={T} color={T.sage}>Prescription</CLabel>
          <CSerif T={T} size={22} italic weight={400} style={{ marginTop: 8 }}>Train at prescribed intensity.</CSerif>
          <div style={{ fontFamily: clinicFont.body, fontSize: 13, color: T.t2, marginTop: 10, lineHeight: 1.55 }}>
            Add a 10-minute sauna or 2-minute cold exposure after training to
            push HRV higher tomorrow. Skip caffeine after 14:00.
          </div>
        </CPanel>

        {/* Sleep architecture */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>Sleep · last night</CLabel>
            <CSerif T={T} size={28} weight={400}>{D.sleep?.split(':')[0] ?? "—"}<span style={{ fontSize: 14, color: T.t3, fontFamily: clinicFont.mono }}>h</span>{D.sleep?.split(':')[1] ?? ""}</CSerif>
          </div>
          <div style={{ marginTop: 18 }}>
            <CSleepArch T={T} stages={D.sleepStages}/>
          </div>
          <CRule T={T} mt={18} mb={10}/>
          <CSerif T={T} size={15} italic weight={400} style={{ color: T.t2, lineHeight: 1.55 }}>
            Deep sleep <span style={{ color: T.t1 }}>23%</span> — textbook.
            REM elevated. Cognition will be sharp.
          </CSerif>
        </CPanel>

        {/* 30-day heatmap */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>30-day quality</CLabel>
            <CLabel T={T} color={T.sage}>27 of 30 · grade A</CLabel>
          </div>
          <div style={{ marginTop: 18 }}>
            <CHeatmap T={T} data={D.adherence30}/>
          </div>
        </CPanel>

        <div style={{ height: 12 }}/>
      </div>
    </CScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// WORKOUT
// ───────────────────────────────────────────────────────────────
function ClinicWorkout({ mode='dark', d=1 }) {
  const T = clinicTokens(mode);
  const D = useAithosData();
  const [, navigate] = useLocation();
  return (
    <CScreen T={T} active="workout">
      <div style={{ padding: '14px 22px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => navigate("/")} aria-label="Back to home" style={{ width: 34, height: 34, borderRadius: 17, background: 'transparent', border: `1px solid ${T.line}`,
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <Icon name="arrowLeft" size={15} color={T.t2}/>
        </button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase' }}>Exercise 01 / {String(D.todayWorkout?.exercises?.length ?? 0).padStart(2,'0')}</div>
          <CSerif T={T} size={16} italic weight={400} style={{ marginTop: 4 }}>{D.todayWorkout?.block ?? "—"}</CSerif>
        </div>
        <div style={{ fontFamily: clinicFont.mono, fontSize: 13, color: T.t1, padding: '6px 10px', borderRadius: 4, background: T.surface, border: `1px solid ${T.line}` }}>22:14</div>
      </div>

      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Hero with editorial caption */}
        <CPanel T={T} d={d} pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ position: 'relative', height: 220 }}>
            <img src="/redesign-img/back-squat.jpg" alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.85) sepia(0.1)' }}/>
            <div style={{ position: 'absolute', left: 18, top: 18, padding: '5px 10px', background: T.bg, color: T.t1,
              fontFamily: clinicFont.mono, fontSize: 9, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500 }}>
              Movement · 01
            </div>
          </div>
          <div style={{ padding: '20px 22px' }}>
            <CLabel T={T}>Compound · quads, glutes, posterior chain</CLabel>
            <CSerif T={T} size={32} italic weight={400} style={{ marginTop: 8 }}>Back Squat</CSerif>
            <CRule T={T} mt={14} mb={14}/>

            <CLabel T={T}>Set 03 of 04 · target rep range 5</CLabel>
            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              {[
                { l: 'Weight', v: '102', u: 'kg' },
                { l: 'Reps', v: '5' },
                { l: 'RPE', v: '8.0', accent: true },
              ].map(s => (
                <div key={s.l} style={{ flex: 1, padding: '14px 12px', background: T.surface2, border: `1px solid ${T.line}` }}>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500 }}>{s.l}</div>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 28, fontWeight: 500, color: s.accent ? T.sage : T.t1, marginTop: 6, letterSpacing: '-0.03em' }}>
                    {s.v}{s.u && <span style={{ fontSize: 12, color: T.t3, marginLeft: 4 }}>{s.u}</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Sets table */}
            <div style={{ marginTop: 16, border: `1px solid ${T.line}` }}>
              <div style={{ display: 'flex', padding: '8px 14px', borderBottom: `1px solid ${T.line}`,
                fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 500 }}>
                <span style={{ width: 40 }}>Set</span>
                <span style={{ flex: 1 }}>Load</span>
                <span style={{ width: 50, textAlign: 'right' }}>RPE</span>
                <span style={{ width: 30 }}/>
              </div>
              {[
                { i: 1, w: '100 kg × 5', rpe: 7.5, done: true },
                { i: 2, w: '102 kg × 5', rpe: 8.0, done: true },
                { i: 3, w: '102 kg × 5', rpe: 8.0, active: true },
                { i: 4, w: '102 kg × 5', rpe: '—' },
              ].map(s => (
                <div key={s.i} style={{ display: 'flex', padding: '10px 14px', alignItems: 'center',
                  borderTop: `1px solid ${T.line2}`,
                  background: s.active ? T.chip : 'transparent',
                  fontFamily: clinicFont.mono, fontSize: 12 }}>
                  <span style={{ width: 40, color: T.t3, fontWeight: 500 }}>{String(s.i).padStart(2,'0')}</span>
                  <span style={{ flex: 1, color: T.t1 }}>{s.w}</span>
                  <span style={{ width: 50, textAlign: 'right', color: T.t2 }}>{s.rpe}</span>
                  <span style={{ width: 30, textAlign: 'right' }}>
                    {s.done && <Icon name="check" size={13} color={T.sage} stroke={2.2}/>}
                    {s.active && <span style={{ color: T.sage, fontSize: 10 }}>● now</span>}
                  </span>
                </div>
              ))}
            </div>

            <button onClick={() => navigate("/workout")} style={{ width: '100%', marginTop: 18, padding: '14px 0', background: T.t1, color: T.bg, border: 'none', cursor: 'pointer',
              fontFamily: clinicFont.body, fontSize: 12, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase' }}>
              Log set · start 90s rest
            </button>
          </div>
        </CPanel>

        {/* Cue */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T} color={T.camel}>Live cue</CLabel>
          <CSerif T={T} size={17} italic weight={400} style={{ marginTop: 10 }}>
            "Bar over mid-foot through the drive.
            Knees tracking clean.
            Add 2.5kg next session — RPE held at 8."
          </CSerif>
        </CPanel>

        {/* Rest timer + HR */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'center' }}>
            <div>
              <CLabel T={T}>Rest · 90s</CLabel>
              <div style={{ marginTop: 12 }}>
                <CRestTimer T={T} totalSec={90}/>
              </div>
            </div>
            <div>
              <CLabel T={T}>Heart rate · live</CLabel>
              <div style={{ marginTop: 8 }}>
                <CSerif T={T} size={36} weight={400}>128<span style={{ fontSize: 13, color: T.t3, fontFamily: clinicFont.mono }}> bpm</span></CSerif>
              </div>
              <div style={{ marginTop: 12 }}>
                <CHRLive T={T} data={D.hrLive}/>
              </div>
              <div style={{ marginTop: 10, fontFamily: clinicFont.mono, fontSize: 10, color: T.sage, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500 }}>
                Zone 3 · aerobic
              </div>
            </div>
          </div>
        </CPanel>

        {/* Exercise list table */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T}>Session sequence</CLabel>
          <CRule T={T} mt={12} mb={4}/>
          {(D.todayWorkout?.exercises ?? []).map((ex, i, arrEx) => {
            const state = i === 0 ? 'active' : 'next';
            return (
              <div key={ex.name} style={{ display: 'flex', alignItems: 'baseline', gap: 14, padding: '12px 0',
                borderBottom: i < arrEx.length - 1 ? `1px solid ${T.line2}` : 'none',
                background: state === 'active' ? T.chip : 'transparent' }}>
                <span style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.t3, width: 24, flex: '0 0 24px', fontWeight: 500 }}>{String(i+1).padStart(2,'0')}</span>
                <div style={{ flex: 1 }}>
                  <CSerif T={T} size={16} italic={state === 'active'} weight={400}>{ex.name}</CSerif>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 3, letterSpacing: '0.08em' }}>{ex.sets} · {ex.load}</div>
                </div>
                {state === 'active' && (
                  <span style={{ fontFamily: clinicFont.mono, fontSize: 9, color: T.sage, letterSpacing: '0.18em', textTransform: 'uppercase', fontWeight: 500 }}>● now</span>
                )}
              </div>
            );
          })}
        </CPanel>

        <div style={{ height: 12 }}/>
      </div>
    </CScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// PROGRESS
// ───────────────────────────────────────────────────────────────
function ClinicProgress({ mode='dark', d=1 }) {
  const T = clinicTokens(mode);
  const D = useAithosData();
  const [period, setPeriod] = useState('90d');
  return (
    <CScreen T={T} active="progress">
      <CHeader T={T} kicker="Progress · 90-day report"
        title={<span>Quietly, you<br/>got <em>stronger</em>.</span>}
        sub="Volume held. Three lifts broke records. Recovery up 12%."/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Period */}
        <div style={{ display: 'flex', borderBottom: `1px solid ${T.line}` }}>
          {['7d','30d','90d','1y'].map((p) => {
            const on = p === period;
            return (
              <button key={p} onClick={() => setPeriod(p)} style={{ flex: 1, padding: '12px 0', borderBottom: on ? `2px solid ${T.t1}` : '2px solid transparent',
                marginBottom: -1, background: 'transparent', border: 'none', cursor: 'pointer',
                color: on ? T.t1 : T.t3,
                fontFamily: clinicFont.mono, fontSize: 11, fontWeight: 500, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{p}</button>
            );
          })}
        </div>

        {/* Hero metric */}
        <CPanel T={T} d={d} pad={26}>
          <CLabel T={T}>Estimated 1RM index</CLabel>
          <div style={{ marginTop: 10, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <CSerif T={T} size={64} weight={400}>{D.strengthIndex ?? "132.6"}</CSerif>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: clinicFont.mono, fontSize: 13, color: T.sage, fontWeight: 500 }}>+8.4%</div>
              <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 2 }}>vs Feb</div>
            </div>
          </div>
          <div style={{ marginTop: 18 }}>
            <CSpark T={T} data={D.strengthTrajectory} h={140} w={340} refBand={false}/>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10,
            fontFamily: clinicFont.mono, fontSize: 9, color: T.t3, letterSpacing: '0.16em' }}>
            <span>02.20</span><span>03.20</span><span>04.20</span><span>05.20</span>
          </div>
        </CPanel>

        {/* PR list — editorial table */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>Personal records · this block</CLabel>
            <CLabel T={T} color={T.sage}>3 new</CLabel>
          </div>
          <CRule T={T} mt={14} mb={4}/>
          {[
            { lift: 'Back Squat', prev: 142.5, now: 152.5, date: '05.12' },
            { lift: 'Deadlift', prev: 175, now: 185, date: '04.28' },
            { lift: 'Bench Press', prev: 102.5, now: 107.5, date: '04.18' },
          ].map((r, i, arr) => (
            <div key={r.lift} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
              padding: '14px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : 'none' }}>
              <div style={{ flex: 1 }}>
                <CSerif T={T} size={20} italic weight={400}>{r.lift}</CSerif>
                <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 4, letterSpacing: '0.14em' }}>
                  {r.date} · prev {r.prev}kg
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontFamily: clinicFont.mono, fontSize: 22, color: T.t1, fontWeight: 500, letterSpacing: '-0.02em' }}>
                  {r.now}<span style={{ color: T.t3, fontSize: 11 }}> kg</span>
                </div>
                <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.sage, marginTop: 2, fontWeight: 500 }}>+{r.now - r.prev}kg</div>
              </div>
            </div>
          ))}
        </CPanel>

        {/* Volume by muscle */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T}>Weekly volume · sets vs target</CLabel>
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {(D.volumeByMuscle ?? []).map(m => {
              const pct = Math.min(m.sets / (m.target * 1.4), 1);
              const targetPct = m.target / (m.target * 1.4);
              const over = m.sets >= m.target;
              return (
                <div key={m.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                    <span style={{ fontFamily: clinicFont.body, fontSize: 12, color: T.t1, fontWeight: 500 }}>{m.name}</span>
                    <span style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.t2 }}>
                      <span style={{ color: T.t1, fontWeight: 500 }}>{m.sets}</span> / {m.target}
                    </span>
                  </div>
                  <div style={{ position: 'relative', height: 1.5, background: T.line, overflow: 'visible' }}>
                    <div style={{ position: 'absolute', left: 0, top: -3.5, bottom: -3.5, width: `${pct*100}%`,
                      background: over ? T.sage : T.camel }}/>
                    <div style={{ position: 'absolute', left: `${targetPct*100}%`, top: -6, bottom: -6, width: 1.5, background: T.t1 }}/>
                  </div>
                </div>
              );
            })}
          </div>
        </CPanel>

        {/* Lift small-multiples */}
        <CPanel T={T} d={d} pad={0} border={false}>
          <div style={{ padding: '0 22px' }}>
            <CLabel T={T}>Lifts · 90-day trajectory</CLabel>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', marginTop: 14,
            border: `1px solid ${T.line}`, borderRight: 'none', borderBottom: 'none' }}>
            <CLiftMini T={T} data={D.liftSeries.squat} name="Back Squat" value="152.5" delta="+10"/>
            <CLiftMini T={T} data={D.liftSeries.deadlift} name="Deadlift" value="185" delta="+10"/>
            <CLiftMini T={T} data={D.liftSeries.bench} name="Bench" value="107.5" delta="+5"/>
            <CLiftMini T={T} data={D.liftSeries.press} name="OH Press" value="77.5" delta="+2.5"/>
          </div>
        </CPanel>

        {/* Adherence */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>30-day adherence</CLabel>
            <CLabel T={T} color={T.sage}>25 of 27 · 92%</CLabel>
          </div>
          <div style={{ marginTop: 16 }}>
            <CHeatmap T={T} data={D.adherence30}/>
          </div>
        </CPanel>

        <div style={{ height: 12 }}/>
      </div>
    </CScreen>
  );
}

// ───────────────────────────────────────────────────────────────
// NUTRITION
// ───────────────────────────────────────────────────────────────
function ClinicNutrition({ mode='dark', d=1 }) {
  const T = clinicTokens(mode);
  const D = useAithosData();
  const [, navigate] = useLocation();
  const macros = [
    { name: 'Protein', val: D.macros?.p?.v ?? 0, goal: D.macros?.p?.t ?? 0 },
    { name: 'Carbohydrate', val: D.macros?.c?.v ?? 0, goal: D.macros?.c?.t ?? 0 },
    { name: 'Fat', val: D.macros?.f?.v ?? 0, goal: D.macros?.f?.t ?? 0 },
  ];
  return (
    <CScreen T={T} active="nutrition">
      <CHeader T={T} kicker="Today's fuel · May 20"
        title={<span>On <em>pace</em>.</span>}
        sub={`${(D.kcalConsumed ?? 0).toLocaleString()} of ${(D.kcalTarget ?? 2400).toLocaleString()} kcal. You'll close the surplus by 18:00.`}/>
      <div style={{ padding: '0 22px', display: 'flex', flexDirection: 'column', gap: 14 * d }}>
        {/* Macros report */}
        <CPanel T={T} d={d} pad={26}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <CLabel T={T}>Energy intake</CLabel>
            <CLabel T={T} color={T.sage}>73% · on pace</CLabel>
          </div>
          <CSerif T={T} size={64} weight={400} style={{ marginTop: 6 }}>
            {(D.kcalConsumed ?? 0).toLocaleString()}<span style={{ fontSize: 18, color: T.t3 }}> / {(D.kcalTarget ?? 2400).toLocaleString()} kcal</span>
          </CSerif>
          <CRule T={T} mt={18} mb={12}/>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {macros.map(m => (
              <div key={m.name}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
                  <span style={{ fontFamily: clinicFont.body, fontSize: 12, color: T.t1, fontWeight: 500 }}>{m.name}</span>
                  <span style={{ fontFamily: clinicFont.mono, fontSize: 11, color: T.t2 }}>
                    <span style={{ color: T.t1, fontWeight: 500 }}>{m.val}</span><span style={{ color: T.t3 }}> / {m.goal} g</span>
                  </span>
                </div>
                <div style={{ height: 1, background: T.line, position: 'relative' }}>
                  <div style={{ position: 'absolute', left: 0, top: -2, bottom: -2, width: `${(m.val/m.goal)*100}%`, background: T.t1 }}/>
                </div>
              </div>
            ))}
          </div>
        </CPanel>

        {/* Meals as journal */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T}>Meal log</CLabel>
          <div style={{ marginTop: 12 }}>
            {(D.meals ?? []).map((m, i, arrM) => (
              <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'flex-start',
                padding: '14px 0', borderBottom: i < arrM.length - 1 ? `1px solid ${T.line2}` : 'none' }}>
                <div style={{ width: 50, textAlign: 'left', flex: '0 0 50px' }}>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 13, color: T.t1, fontWeight: 500 }}>{m.time}</div>
                </div>
                <div style={{ flex: 1 }}>
                  <CSerif T={T} size={15} italic weight={400}>{m.name}</CSerif>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 4, letterSpacing: '0.06em' }}>
                    P {m.p}g · C {m.c}g · F {m.f}g
                  </div>
                </div>
                <div style={{ fontFamily: clinicFont.mono, fontSize: 14, color: T.t1, fontWeight: 500 }}>{m.kcal}</div>
              </div>
            ))}
          </div>
          <button onClick={() => navigate("/nutrition-classic")} style={{ width: '100%', marginTop: 14, padding: '12px 0', background: 'transparent', border: `1px solid ${T.t1}`,
            fontFamily: clinicFont.body, fontSize: 11, color: T.t1, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Icon name="plus" size={13} color={T.t1}/> Log a meal
          </button>
        </CPanel>

        {/* Supplements */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>Supplement stack</CLabel>
            <CLabel T={T} color={T.camel}>{(D.supplements ?? []).filter(s => s.taken).length} of {(D.supplements ?? []).length} today</CLabel>
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column' }}>
            {(D.supplements ?? []).map((s, i, arr) => (
              <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 12,
                padding: '12px 0', borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : 'none' }}>
                <div onClick={() => !s.taken && D.logSupplement(s.id)} role="checkbox" aria-checked={s.taken}
                  style={{ width: 22, height: 22, borderRadius: 0, cursor: s.taken ? 'default' : 'pointer',
                  background: s.taken ? T.t1 : 'transparent', border: `1.5px solid ${s.taken ? T.t1 : T.line}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {s.taken && <Icon name="check" size={12} color={T.bg} stroke={2.5}/>}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: clinicFont.body, fontSize: 13, color: T.t1, fontWeight: 500 }}>{s.name}</div>
                  <div style={{ fontFamily: clinicFont.mono, fontSize: 10, color: T.t3, marginTop: 2, letterSpacing: '0.06em' }}>{s.dose} · {s.timing}</div>
                </div>
              </div>
            ))}
          </div>
        </CPanel>

        {/* Hydration */}
        <CPanel T={T} d={d} pad={22}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <CLabel T={T}>Hydration · today</CLabel>
            <CSerif T={T} size={26} weight={400}>1.75 <span style={{ fontSize: 12, color: T.t3, fontFamily: clinicFont.mono }}>/ 3.0 L</span></CSerif>
          </div>
          <div style={{ marginTop: 18 }}>
            <CHydroBars T={T} data={D.hydration}/>
          </div>
        </CPanel>

        {/* Micronutrients as lab table */}
        <CPanel T={T} d={d} pad={22}>
          <CLabel T={T}>Micronutrients · today</CLabel>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {(D.micro ?? []).map(m => (
              <CMicroBar key={m.name} T={T} value={m.val} max={m.goal} label={m.name} unit={m.unit}/>
            ))}
          </div>
        </CPanel>

        <div style={{ height: 12 }}/>
      </div>
    </CScreen>
  );
}

export { ClinicHome, ClinicRecovery, ClinicWorkout, ClinicProgress, ClinicNutrition };
