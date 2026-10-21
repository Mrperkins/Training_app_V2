/* eslint-disable */
// @ts-nocheck
import { useLocation } from "wouter";
import { AithosWordmark, Icon } from "./runtime";
import { useTabVisible, useTenant } from "@/lib/tenant";
import { Skinned, HomeScreen, RecoveryScreen, TrainScreen, ProgressScreen, NutritionScreen } from "./honest";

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
  const tabVisible = useTabVisible();
  const shown = items.filter(it => tabVisible(it.id));
  return (
    <div style={{ background: T.bg, paddingBottom: "max(16px, env(safe-area-inset-bottom))", paddingTop: 4, borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: 'flex', paddingLeft: "max(0px, calc((100% - 620px) / 2))", paddingRight: "max(0px, calc((100% - 620px) / 2))" }}>
        {shown.map(it => {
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
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: T.bg, overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
        background: T.bg, color: T.t1, fontFamily: clinicFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }}>{children}</div>
        <CTabs T={T} active={active}/>
      </div>
    </div>
  );
}

// Shared, truthful screens rendered in this skin's tokens, type and chrome.
const kit = {
  tokens: clinicTokens, font: clinicFont, radius: 8,
  labelFont: clinicFont.mono, labelSize: 10, labelLS: '0.16em', numFont: clinicFont.mono,
  Screen: CScreen, Header: CHeader,
};
const wrap = (Comp) => ({ mode = 'dark' }) => <Skinned kit={kit} mode={mode}><Comp/></Skinned>;
const ClinicHome = wrap(HomeScreen), ClinicRecovery = wrap(RecoveryScreen), ClinicWorkout = wrap(TrainScreen),
  ClinicProgress = wrap(ProgressScreen), ClinicNutrition = wrap(NutritionScreen);

export { ClinicHome, ClinicRecovery, ClinicWorkout, ClinicProgress, ClinicNutrition };
