/* eslint-disable */
// @ts-nocheck
import { useLocation } from "wouter";
import { AithosWordmark, Icon } from "./runtime";
import { useTabVisible, useTenant } from "@/lib/tenant";
import { Skinned, HomeScreen, RecoveryScreen, TrainScreen, ProgressScreen, NutritionScreen } from "./honest";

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
  const tabVisible = useTabVisible();
  const shown = items.filter(it => tabVisible(it.id));
  return (
    <div style={{ background: T.bg, paddingBottom: "max(16px, env(safe-area-inset-bottom))", paddingTop: 6, borderTop: `1px solid ${T.line}` }}>
      <div style={{ display: 'flex', paddingLeft: "max(0px, calc((100% - 620px) / 2))", paddingRight: "max(0px, calc((100% - 620px) / 2))" }}>
        {shown.map(it => {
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
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: T.bg, overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
        background: T.bg, color: T.t1, fontFamily: emberFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }}>{children}</div>
        <ETabs T={T} active={active}/>
      </div>
    </div>
  );
}

// Shared, truthful screens rendered in this skin's tokens, type and chrome.
const kit = {
  tokens: emberTokens, font: emberFont, radius: 16,
  labelFont: emberFont.body, labelSize: 11, labelLS: '0.18em', numFont: emberFont.display,
  Screen: EScreen, Header: EHeader,
};
const wrap = (Comp) => ({ mode = 'dark' }) => <Skinned kit={kit} mode={mode}><Comp/></Skinned>;
const EmberHome = wrap(HomeScreen), EmberRecovery = wrap(RecoveryScreen), EmberWorkout = wrap(TrainScreen),
  EmberProgress = wrap(ProgressScreen), EmberNutrition = wrap(NutritionScreen);

export { EmberHome, EmberRecovery, EmberWorkout, EmberProgress, EmberNutrition };
