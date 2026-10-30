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

// Glass material (see index.css, "Signature glass"): panes blur, insets tint.
const glassPane = { background: 'var(--glass-pane)', backdropFilter: 'var(--glass-blur)', WebkitBackdropFilter: 'var(--glass-blur)',
  border: '1px solid var(--glass-edge)', boxShadow: 'var(--glass-shadow)' };
const glassCircle = { ...glassPane, boxShadow: 'inset 0 1px 0 0 var(--glass-spec)' };

// Inbox bell, same data as the secondary-page header so every screen has it.
function SBell({ T }) {
  const { data } = useQuery({ queryKey: ["/api/inbox/unread-count"], refetchInterval: 30_000, staleTime: 15_000 });
  const count = data?.count ?? 0;
  return (
    <Link href="/inbox">
      <div data-testid="link-inbox-bell" aria-label={count ? `Inbox, ${count} unread` : "Inbox"}
        style={{ position: 'relative', width: 42, height: 42, borderRadius: 21, ...glassCircle,
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
          style={{ width: 42, height: 42, borderRadius: 21, ...glassCircle, cursor: 'pointer',
          color: T.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="user" size={16} color={T.t2}/>
        </button>
        </div>
      </div>
      <div style={{ height: 18 }}/>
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
  // A floating glass dock; the active tab sits in its own lit lozenge.
  return (
    <nav aria-label="Main" data-testid="sig-dock" style={{ position: 'absolute', left: 12, right: 12, bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
      maxWidth: 560, margin: '0 auto', display: 'flex', gap: 2, padding: 6, borderRadius: 28, zIndex: 20,
      background: 'var(--glass-chrome)', backdropFilter: 'var(--glass-blur-chrome)', WebkitBackdropFilter: 'var(--glass-blur-chrome)',
      border: '1px solid var(--glass-edge-strong)', boxShadow: 'var(--glass-shadow-chrome)' }}>
      {shown.map(it => {
        const on = it.id === active;
        return (
          <button key={it.id} onClick={() => navigate(ROUTES[it.id])} aria-current={on ? 'page' : undefined} style={{ flex: 1, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', minHeight: 52, gap: 4, cursor: 'pointer', borderRadius: 22,
            background: on ? 'linear-gradient(180deg, rgba(205,178,124,0.20), rgba(205,178,124,0.08))' : 'none',
            border: on ? '1px solid rgba(205,178,124,0.35)' : '1px solid transparent',
            boxShadow: on ? 'inset 0 1px 0 0 rgba(255,255,255,0.10)' : 'none', transition: 'background 200ms ease, border-color 200ms ease' }}>
            <Icon name={it.n} size={20} color={on ? T.accent : T.t2} stroke={on ? 1.8 : 1.5}/>
            <span style={{ fontFamily: sigFont.body, fontSize: 10.5, letterSpacing: '0.01em', color: on ? T.t1 : T.t3, fontWeight: on ? 600 : 500 }}>{it.l}</span>
          </button>
        );
      })}
    </nav>
  );
}

function SScreen({ T, children, active }) {
  return (
    <div style={{ position: 'relative', height: "100dvh", display: "flex", flexDirection: "column", background: 'transparent', overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', color: T.t1, fontFamily: sigFont.body }}>
        <div style={{ height: "env(safe-area-inset-top, 12px)", flex: "0 0 auto" }}/>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', paddingBottom: 'calc(96px + env(safe-area-inset-bottom, 0px))' }}>{children}</div>
        <STabs T={T} active={active}/>
      </div>
    </div>
  );
}

const kit = {
  tokens: sigTokens, font: sigFont, radius: 22,
  panel: glassPane,
  btnPrimary: { background: 'var(--gold-sheen)', color: 'var(--gold-ink)', fontWeight: 600,
    boxShadow: 'inset 0 1px 0 0 rgba(255,255,255,0.45), 0 10px 24px -12px rgba(205,178,124,0.55)' },
  btnSecondary: { background: 'var(--glass-inset)', border: '1px solid var(--glass-edge-strong)', boxShadow: 'inset 0 1px 0 0 var(--glass-spec)' },
  sheet: { background: 'var(--glass-sheet)', backdropFilter: 'var(--glass-blur-chrome)', WebkitBackdropFilter: 'var(--glass-blur-chrome)',
    borderTop: '1px solid var(--glass-edge-strong)', boxShadow: 'var(--glass-shadow-chrome)' },
  scrim: { background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' },
  field: { background: 'var(--glass-inset)', border: '1px solid var(--glass-edge-strong)' },
  titleStyle: { fontSize: 28, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '-0.02em', lineHeight: 0.98, marginTop: 10 },
  labelFont: sigFont.mono, labelSize: 10.5, labelLS: '0.16em', numFont: sigFont.body,
  Screen: SScreen, Header: SHeader,
};
const wrap = (Comp) => ({ mode = 'dark' }) => <Skinned kit={kit} mode={mode}><Comp/></Skinned>;
export const SignatureHome = wrap(HomeScreen), SignatureRecovery = wrap(RecoveryScreen), SignatureWorkout = wrap(TrainScreen),
  SignatureProgress = wrap(ProgressScreen), SignatureNutrition = wrap(NutritionScreen);
