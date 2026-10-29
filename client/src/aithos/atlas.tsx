/* eslint-disable */
// @ts-nocheck
import { useLocation } from "wouter";
import { Icon } from "./runtime";
import { useTabVisible } from "@/lib/tenant";
import { Skinned, HomeScreen, RecoveryScreen, TrainScreen, ProgressScreen, NutritionScreen } from "./honest";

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
function ALabel({ T, children, mt=0 }) {
  return <div style={{
    fontFamily: atlasFont.mono, fontSize: 10, letterSpacing: '0.12em',
    color: T.t3, textTransform: 'uppercase', fontWeight: 500, marginTop: mt,
  }}>{children}</div>;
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
  const tabVisible = useTabVisible();
  const shown = items.filter(it => tabVisible(it.id));
  return (
    <div style={{ display: 'flex', borderTop: `1px solid ${T.line}`, background: T.bg, paddingBottom: "max(16px, env(safe-area-inset-bottom))", paddingLeft: "max(0px, calc((100% - 620px) / 2))", paddingRight: "max(0px, calc((100% - 620px) / 2))" }}>
      {shown.map(it => {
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
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: T.bg, overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
        background: T.bg, color: T.t1, fontFamily: atlasFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', paddingBottom: 8 }}>{children}</div>
        <ATabs T={T} active={active}/>
      </div>
    </div>
  );
}

// Shared, truthful screens rendered in this skin's tokens, type and chrome.
const kit = {
  tokens: atlasTokens, font: atlasFont, radius: 14,
  labelFont: atlasFont.mono, labelSize: 10, labelLS: '0.12em', numFont: atlasFont.mono,
  Screen: AScreen, Header: AHeader,
};
const wrap = (Comp) => ({ mode = 'dark' }) => <Skinned kit={kit} mode={mode}><Comp/></Skinned>;
const AtlasHome = wrap(HomeScreen), AtlasRecovery = wrap(RecoveryScreen), AtlasWorkout = wrap(TrainScreen),
  AtlasProgress = wrap(ProgressScreen), AtlasNutrition = wrap(NutritionScreen);

export { AtlasHome, AtlasRecovery, AtlasWorkout, AtlasProgress, AtlasNutrition };
