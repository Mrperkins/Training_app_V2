/* eslint-disable */
// @ts-nocheck
import { useLocation, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "./runtime";
import { useTabVisible } from "@/lib/tenant";
import { Skinned, HomeScreen, RecoveryScreen, TrainScreen, ProgressScreen, NutritionScreen } from "./honest";

// SIGNATURE — the approved Aithōs direction (Noir home, Atelier workout).
// Obsidian, champagne gold, bone. Heavy grotesk headlines, Bodoni for
// editorial moments, Plex Mono for small data.

const sigTokens = (mode) => {
  if (mode === 'light') return {
    bg: '#F3F1EC', surface: '#FBFAF7', surface2: '#ECE9E2',
    line: 'rgba(7,7,10,0.09)', line2: 'rgba(7,7,10,0.05)',
    t1: '#07070A', t2: '#55525B', t3: '#85818B',
    accent: '#8C6F38', accent2: '#B0915A',
    pos: '#3D8A5C', warn: '#A87A2E', alert: '#B5493D',
    chip: 'rgba(7,7,10,0.05)',
  };
  return {
    bg: '#07070A', surface: '#0E0E12', surface2: '#16161B',
    line: 'rgba(243,241,236,0.085)', line2: 'rgba(243,241,236,0.05)',
    t1: '#F3F1EC', t2: '#A6A3AB', t3: '#6E6B74',
    accent: '#CDB27C', accent2: '#E2CDA0',
    pos: '#8BD3A4', warn: '#D8AE66', alert: '#DB7A6E',
    chip: 'rgba(243,241,236,0.06)',
  };
};

const sigFont = {
  body: '"Hanken Grotesk", -apple-system, system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  serif: '"Bodoni Moda", "Didot", Georgia, serif',
};

// Inbox bell, same data as the secondary-page header so every screen has it.
function SBell({ T }) {
  const { data } = useQuery({ queryKey: ["/api/inbox/unread-count"], refetchInterval: 30_000, staleTime: 15_000 });
  const count = data?.count ?? 0;
  return (
    <Link href="/inbox">
      <div data-testid="link-inbox-bell" aria-label={count ? `Inbox, ${count} unread` : "Inbox"}
        style={{ position: 'relative', width: 40, height: 40, borderRadius: 20, border: `1px solid ${T.line}`,
        background: T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="bell" size={16} color={T.t2}/>
        {count > 0 && <span data-testid="badge-inbox-unread" style={{ position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16,
          padding: '0 4px', borderRadius: 8, background: T.accent, color: '#07070A', fontSize: 10, fontWeight: 800,
          display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1.5px solid ${T.bg}`, fontFamily: sigFont.body }}>{count > 9 ? '9+' : count}</span>}
      </div>
    </Link>
  );
}

function SHeader({ T, title, sub, kicker }) {
  return (
    <div style={{ padding: '6px 22px 22px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <span style={{ fontFamily: sigFont.body, fontWeight: 700, fontSize: 15, letterSpacing: '0.22em', color: T.t1 }}>AITHŌS</span>
        <div style={{ display: 'flex', gap: 10 }}>
        <SBell T={T}/>
        <button
          onClick={() => window.dispatchEvent(new Event("volt:open-menu"))}
          aria-label="Open menu"
          style={{ width: 40, height: 40, borderRadius: 20, border: `1px solid ${T.line}`, cursor: 'pointer',
          background: T.surface, color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="user" size={16} color={T.t2}/>
        </button>
        </div>
      </div>
      <div style={{ height: 1, background: T.line, margin: '10px 0 22px' }}/>
      {kicker && <div style={{ fontFamily: sigFont.mono, fontSize: 11, letterSpacing: '0.16em', color: T.t3, textTransform: 'uppercase' }}>{kicker}</div>}
      <h1 style={{ fontFamily: sigFont.body, fontSize: 40, fontWeight: 800,
        color: T.t1, margin: '10px 0 0', letterSpacing: '-0.025em', lineHeight: 0.95, textWrap: 'balance' }}>{title}</h1>
      {sub && <div style={{ fontFamily: sigFont.serif, fontStyle: 'italic', fontSize: 17, color: T.t2, marginTop: 10, lineHeight: 1.45 }}>{sub}</div>}
    </div>
  );
}

function STabs({ T, active='home' }) {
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
    <div style={{ display: 'flex', borderTop: `1px solid ${T.line}`, background: T.bg, paddingBottom: "max(14px, env(safe-area-inset-bottom))", paddingLeft: "max(0px, calc((100% - 620px) / 2))", paddingRight: "max(0px, calc((100% - 620px) / 2))" }}>
      {shown.map(it => {
        const on = it.id === active;
        return (
          <button key={it.id} onClick={() => navigate(ROUTES[it.id])} aria-current={on ? 'page' : undefined} style={{ flex: 1, display: 'flex', flexDirection: 'column',
            alignItems: 'center', padding: '12px 0 4px', gap: 5, cursor: 'pointer', background: 'none', border: 'none' }}>
            <Icon name={it.n} size={21} color={on ? T.accent : T.t3} stroke={on ? 1.8 : 1.5}/>
            <span style={{ fontFamily: sigFont.body, fontSize: 11, color: on ? T.t1 : T.t3, fontWeight: on ? 600 : 500 }}>{it.l}</span>
            <span style={{ width: 4, height: 4, borderRadius: 2, background: on ? T.accent : 'transparent' }}/>
          </button>
        );
      })}
    </div>
  );
}

function SScreen({ T, children, active }) {
  return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", background: T.bg, overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: T.bg, color: T.t1, fontFamily: sigFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', paddingBottom: 8 }}>{children}</div>
        <STabs T={T} active={active}/>
      </div>
    </div>
  );
}

const kit = {
  tokens: sigTokens, font: sigFont, radius: 20,
  titleStyle: { fontSize: 28, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '-0.02em', lineHeight: 0.98, marginTop: 10 },
  labelFont: sigFont.mono, labelSize: 10.5, labelLS: '0.16em', numFont: sigFont.body,
  Screen: SScreen, Header: SHeader,
};
const wrap = (Comp) => ({ mode = 'dark' }) => <Skinned kit={kit} mode={mode}><Comp/></Skinned>;
export const SignatureHome = wrap(HomeScreen), SignatureRecovery = wrap(RecoveryScreen), SignatureWorkout = wrap(TrainScreen),
  SignatureProgress = wrap(ProgressScreen), SignatureNutrition = wrap(NutritionScreen);
