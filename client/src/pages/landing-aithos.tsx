/* eslint-disable */
// @ts-nocheck
import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";

// AITHŌS — Landing, dark cinematic enterprise.
// Monochrome (near-black → porcelain), heavy uppercase grotesque, full-bleed
// black-and-white athletic photography, hairline rules, generous spacing.
// Self-contained: tokens, hooks, icons, atoms, charts, sections, root.

// ─── Tokens ─────────────────────────────────────────────────────
const C = {
  bg:    '#06060A',
  bg2:   '#0A0B0F',
  surf:  '#101117',
  surf2: '#16171E',
  surf3: '#1D1F27',
  line:  'rgba(255,255,255,0.085)',
  line2: 'rgba(255,255,255,0.045)',
  hair:  'rgba(255,255,255,0.15)',
  t1:    '#F4F5F7',
  t2:    '#9A9EA7',
  t3:    '#62656E',
  t4:    '#42454D',
  white: '#FFFFFF',
  steel: '#86A9CE',
  green: '#82C79A',
  amber: '#CFA866',
  red:   '#D06F66',
};

const FF = {
  sans: '"Hanken Grotesk", -apple-system, system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
};

// Photography (swappable; bundles via window.__resources)
const IMG = {
  hero:    '/redesign-img/deadlift.jpg',
  athlete: '/redesign-img/back-squat.jpg',
  cta:     '/redesign-img/deadlift.jpg',
};
function imgSrc(id) {
  return (window.__resources && window.__resources[id]) || IMG[id];
}

// ─── Hooks ──────────────────────────────────────────────────────
function useCountUp(target, duration = 1400, start = 0, deps = []) {
  const [v, setV] = useState(start);
  useEffect(() => {
    let raf, t0;
    const tick = (t) => {
      if (!t0) t0 = t;
      const p = Math.min((t - t0) / duration, 1);
      const e = 1 - Math.pow(1 - p, 3);
      setV(start + (target - start) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, deps);
  return v;
}
function useDraw(duration = 1600, delay = 200, deps = []) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf, t0;
    const tick = (t) => {
      if (!t0) t0 = t + delay;
      const el = Math.max(0, t - t0);
      const np = Math.min(el / duration, 1);
      setP(1 - Math.pow(1 - np, 2));
      if (np < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, deps);
  return p;
}
function useInView(once = true) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const ob = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); if (once) ob.disconnect(); }
      else if (!once) setSeen(false);
    }, { threshold: 0.18 });
    ob.observe(ref.current);
    return () => ob.disconnect();
  }, []);
  return [ref, seen];
}

// ─── Icons ──────────────────────────────────────────────────────
function Icon({ name, size = 18, color = 'currentColor', stroke = 1.5 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: color, strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const M = {
    arrow:   <svg {...p}><path d="M5 12h14M13 6l6 6-6 6"/></svg>,
    arrowUR: <svg {...p}><path d="M7 17L17 7M9 7h8v8"/></svg>,
    plus:    <svg {...p}><path d="M12 5v14M5 12h14"/></svg>,
    check:   <svg {...p}><path d="M4 12l5 5L20 6"/></svg>,
    play:    <svg {...p}><path d="M7 5l12 7-12 7V5z"/></svg>,
    menu:    <svg {...p}><path d="M3 6h18M3 12h18M3 18h18"/></svg>,
    user:    <svg {...p}><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>,
    pulse:   <svg {...p}><path d="M2 12h4l2-6 4 12 2-6h6"/></svg>,
    chart:   <svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>,
    bolt:    <svg {...p}><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>,
    shield:  <svg {...p}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/></svg>,
    layers:  <svg {...p}><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/></svg>,
    eye:     <svg {...p}><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>,
    target:  <svg {...p}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.6" fill={color}/></svg>,
    grid:    <svg {...p}><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>,
    cpu:     <svg {...p}><rect x="6" y="6" width="12" height="12" rx="1"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/></svg>,
    waveform:<svg {...p}><path d="M3 12h2l2-5 3 11 3-14 3 9 2-1h3"/></svg>,
  };
  return M[name] || null;
}

// ─── Atoms ──────────────────────────────────────────────────────
function Kicker({ children, color = C.t3, style }) {
  return <div style={{
    fontFamily: FF.mono, fontSize: 11, letterSpacing: '0.34em',
    textTransform: 'uppercase', color, fontWeight: 500, ...style,
  }}>{children}</div>;
}
function Display({ children, size = 80, color = C.t1, weight = 800, lh = 0.96, style }) {
  return <h2 style={{
    fontFamily: FF.sans, fontSize: size, fontWeight: weight, color,
    textTransform: 'uppercase', letterSpacing: '-0.022em', lineHeight: lh, margin: 0, ...style,
  }}>{children}</h2>;
}
function Body({ children, color = C.t2, size = 17, max = 540, style }) {
  return <p style={{
    fontFamily: FF.sans, fontSize: size, color, lineHeight: 1.6, margin: 0, maxWidth: max,
    fontWeight: 400, ...style,
  }}>{children}</p>;
}
function Mono({ children, color = C.t2, size = 12, style }) {
  return <span style={{ fontFamily: FF.mono, fontSize: size, color,
    letterSpacing: '0.04em', ...style }}>{children}</span>;
}
function Rule({ color = C.line, my = 0 }) {
  return <div style={{ height: 1, background: color, marginTop: my, marginBottom: my }}/>;
}

function Wordmark({ size = 22, color = C.t1, sub }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 10 }}>
      <span style={{ fontFamily: FF.sans, fontWeight: 800, fontSize: size, color,
        letterSpacing: '0.14em', textTransform: 'uppercase' }}>AITHŌS</span>
      {sub && <span style={{ fontFamily: FF.mono, fontSize: size * 0.34, color: C.t3,
        letterSpacing: '0.28em', textTransform: 'uppercase' }}>{sub}</span>}
    </span>
  );
}

function Button({ children, variant = 'solid', size = 'md', onClick, icon = 'arrow', full }) {
  const py = size === 'lg' ? 19 : size === 'sm' ? 11 : 16;
  const px = size === 'lg' ? 34 : size === 'sm' ? 18 : 26;
  const fs = size === 'lg' ? 13 : 12;
  const base = {
    fontFamily: FF.sans, fontSize: fs, fontWeight: 600, letterSpacing: '0.16em',
    textTransform: 'uppercase', padding: `${py}px ${px}px`, cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 12,
    border: '1px solid', transition: 'all .2s ease', width: full ? '100%' : 'auto',
    whiteSpace: 'nowrap',
  };
  const styles = {
    solid:   { background: C.t1, color: C.bg, borderColor: C.t1 },
    ghost:   { background: 'transparent', color: C.t1, borderColor: C.hair },
    quiet:   { background: 'transparent', color: C.t2, borderColor: 'transparent' },
  };
  return (
    <button onClick={onClick} style={{ ...base, ...styles[variant] }}
      onMouseEnter={(e) => {
        if (variant === 'solid') e.currentTarget.style.background = C.white;
        else e.currentTarget.style.borderColor = C.t1;
        if (variant === 'ghost') e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
      }}
      onMouseLeave={(e) => {
        if (variant === 'solid') e.currentTarget.style.background = C.t1;
        else { e.currentTarget.style.borderColor = variant === 'ghost' ? C.hair : 'transparent'; e.currentTarget.style.background = 'transparent'; }
      }}>
      {children}
      {icon && <Icon name={icon} size={fs + 2} color={variant === 'solid' ? C.bg : C.t1}/>}
    </button>
  );
}

// Cinematic B&W photo with overlays
function Photo({ id, style, overlay = 0.55, grad, filter, children, pos = 'center' }) {
  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: C.bg2, ...style }}>
      <img src={imgSrc(id)} alt="" style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover',
        objectPosition: pos, filter: filter || 'grayscale(1) contrast(1.06) brightness(0.78)',
      }}/>
      <div style={{ position: 'absolute', inset: 0, background:
        grad || `linear-gradient(180deg, rgba(6,6,10,0.35) 0%, rgba(6,6,10,${overlay}) 60%, rgba(6,6,10,0.92) 100%)` }}/>
      {children && <div style={{ position: 'relative', height: '100%' }}>{children}</div>}
    </div>
  );
}

// ─── Charts ─────────────────────────────────────────────────────
function Spark({ data, w = 320, h = 80, color = C.steel, lw = 1.6, dot = true, fill = false }) {
  const min = Math.min(...data), max = Math.max(...data);
  const pad = (max - min) * 0.2 || 1;
  const ymin = min - pad, ymax = max + pad;
  const xs = data.map((_, i) => (i / (data.length - 1)) * w);
  const ys = data.map(v => h - ((v - ymin) / (ymax - ymin)) * h);
  const d = data.map((_, i) => `${i === 0 ? 'M' : 'L'}${xs[i].toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const ref = useRef(null);
  const [len, setLen] = useState(600);
  useEffect(() => { if (ref.current) setLen(ref.current.getTotalLength()); }, [data]);
  const p = useDraw(1700, 250, [data]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block', overflow: 'visible' }} preserveAspectRatio="none">
      {fill && <path d={`${d} L${w},${h} L0,${h} Z`} fill={color} opacity={0.06}/>}
      <path ref={ref} d={d} stroke={color} strokeWidth={lw} fill="none" strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - p)}/>
      {dot && p > 0.9 && <circle cx={xs[xs.length-1]} cy={ys[ys.length-1]} r={3} fill={color}/>}
    </svg>
  );
}
function Bars({ data, w = 320, h = 70, color = C.t2, hot = C.steel, hotFrom = 5 }) {
  const max = Math.max(...data);
  const p = useDraw(1200, 150, [data]);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: h, width: '100%' }}>
      {data.map((v, i) => (
        <div key={i} style={{ flex: 1, height: `${(v / max) * 100 * p}%`,
          background: i >= hotFrom ? hot : color, opacity: i >= hotFrom ? 0.9 : 0.4,
          transition: 'height .1s' }}/>
      ))}
    </div>
  );
}

// Data
const HRV = [54, 58, 61, 55, 67, 71, 68, 70, 66, 72, 75, 71, 74, 78];
const TRAJ = Array.from({ length: 24 }, (_, i) => 100 + i * 1.1 + Math.sin(i * 0.5) * 3.5 + (i > 13 ? (i - 13) * 0.7 : 0));
const VBT = [0.84, 0.83, 0.82, 0.82, 0.81, 0.80, 0.78, 0.76];

// ─── Section shell ──────────────────────────────────────────────
function Section({ id, children, pad = '150px 0', bg = C.bg, top = true }) {
  return (
    <section id={id} style={{ background: bg, borderTop: top ? `1px solid ${C.line2}` : 'none' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: pad, paddingLeft: 48, paddingRight: 48 }}>
        {children}
      </div>
    </section>
  );
}
function SecHead({ no, label, title, intro, action }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.6fr', gap: 64, alignItems: 'end', marginBottom: 88 }}>
      <div>
        <Mono color={C.t3} size={11} style={{ letterSpacing: '0.3em' }}>{no}</Mono>
        <div style={{ marginTop: 14 }}><Kicker>{label}</Kicker></div>
      </div>
      <div>
        <Display size={62} lh={0.98}>{title}</Display>
        {intro && <Body size={18} max={620} style={{ marginTop: 26 }}>{intro}</Body>}
        {action}
      </div>
    </div>
  );
}

// AITHŌS — Landing sections (dark cinematic enterprise).
// Depends on the foundation above (tokens C, FF, atoms, charts, hooks, Icon).

// ─── NAV ────────────────────────────────────────────────────────
function Nav({ onGetStarted, onLogin }) {
  const [s, setS] = useState(false);
  useEffect(() => {
    const f = () => setS(window.scrollY > 24);
    window.addEventListener('scroll', f); return () => window.removeEventListener('scroll', f);
  }, []);
  return (
    <header style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      background: s ? 'rgba(6,6,10,0.78)' : 'transparent',
      backdropFilter: s ? 'blur(18px) saturate(150%)' : 'none',
      WebkitBackdropFilter: s ? 'blur(18px) saturate(150%)' : 'none',
      borderBottom: `1px solid ${s ? C.line : 'transparent'}`, transition: 'all .3s ease',
    }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '20px 48px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Wordmark size={21}/>
        <nav className="al-nav-links" style={{ display: 'flex', gap: 34, alignItems: 'center' }}>
          {[['Platform', '#platform'], ['For Coaches', '#coaches'], ['Evidence', '#evidence'], ['Pricing', '#pricing']].map(([l, h]) => (
            <a key={l} href={h} style={{ fontFamily: FF.sans, fontSize: 13, color: C.t2,
              textDecoration: 'none', fontWeight: 500, letterSpacing: '0.02em', transition: 'color .2s' }}
              onMouseEnter={e => e.currentTarget.style.color = C.t1}
              onMouseLeave={e => e.currentTarget.style.color = C.t2}>{l}</a>
          ))}
        </nav>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Button variant="quiet" size="sm" icon={null} onClick={onLogin}>Login</Button>
          <Button variant="solid" size="sm" icon="arrow" onClick={onGetStarted}>Get Started</Button>
        </div>
      </div>
    </header>
  );
}

// ─── HERO (faithful to live, elevated) ──────────────────────────
function Hero({ onGetStarted }) {
  const score = useCountUp(78, 1800, 0, []);
  return (
    <section style={{ position: 'relative', minHeight: '100vh', display: 'flex', flexDirection: 'column',
      overflow: 'hidden', background: C.bg }}>
      {/* Full-bleed cinematic photo */}
      <div style={{ position: 'absolute', inset: 0 }}>
        <Photo id="hero" style={{ width: '100%', height: '100%' }} pos="center 28%"
          filter="grayscale(1) contrast(1.05) brightness(0.92)"
          grad="linear-gradient(95deg, rgba(6,6,10,0.97) 0%, rgba(6,6,10,0.9) 30%, rgba(6,6,10,0.5) 62%, rgba(6,6,10,0.32) 100%)"/>
      </div>
      {/* grain/vignette */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none',
        background: 'linear-gradient(180deg, rgba(6,6,10,0.55) 0%, transparent 26%, transparent 58%, rgba(6,6,10,0.96) 100%)' }}/>

      <div style={{ position: 'relative', flex: 1, maxWidth: 1280, width: '100%', margin: '0 auto',
        padding: '0 48px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ maxWidth: 940, marginTop: 70 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 34 }}>
            <span style={{ width: 7, height: 7, borderRadius: 7, background: C.green, boxShadow: `0 0 12px ${C.green}` }}/>
            <Kicker color={C.t2}>AI Performance Infrastructure · for elite sport</Kicker>
          </div>
          <Display size="clamp(46px, 8.2vw, 104px)" lh={0.92} style={{ letterSpacing: '-0.03em' }}>
            Train smarter.
          </Display>
          <Display size="clamp(46px, 8.2vw, 104px)" lh={0.92} style={{ letterSpacing: '-0.03em', color: 'rgba(255,255,255,0.05)', WebkitTextStroke: `2px ${C.t1}`, marginTop: 6 }}>
            Coach sharper.
          </Display>
          <Body size={20} max={560} style={{ marginTop: 38, color: C.t2 }}>
            One platform that reads how an athlete actually feels — recovery,
            velocity, adherence — and writes the next session against it.
            Built for the practices that train champions.
          </Body>
          <div className="al-cta-row" style={{ display: 'flex', gap: 14, marginTop: 48, alignItems: 'center' }}>
            <Button variant="solid" size="lg" icon="arrow" onClick={onGetStarted}>Get Started</Button>
            <Button variant="ghost" size="lg" icon="play" onClick={onGetStarted}>Enter Portal</Button>
          </div>
        </div>
      </div>

      {/* Bottom telemetry strip */}
      <div style={{ position: 'relative', borderTop: `1px solid ${C.line}`,
        background: 'rgba(6,6,10,0.5)', backdropFilter: 'blur(8px)' }}>
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '26px 48px',
          display: 'grid', gridTemplateColumns: 'repeat(4, 1fr) auto', gap: 40, alignItems: 'center' }}>
          {[
            ['Composite recovery reading', '6-in-1'],
            ['Velocity-based loading', 'Per rep'],
            ['Authored, then approved', 'AI + Coach'],
            ['Wearables & labs connected', '10+'],
          ].map(([l, v]) => (
            <div key={l}>
              <div style={{ fontFamily: FF.mono, fontSize: 22, color: C.t1, fontWeight: 500, letterSpacing: '-0.01em' }}>{v}</div>
              <div style={{ fontFamily: FF.sans, fontSize: 11.5, color: C.t3, marginTop: 6,
                textTransform: 'uppercase', letterSpacing: '0.1em' }}>{l}</div>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingLeft: 40, borderLeft: `1px solid ${C.line}` }}>
            <div>
              <div style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3, letterSpacing: '0.2em' }}>LIVE HRV</div>
              <div style={{ width: 96, marginTop: 4 }}><Spark data={HRV} w={96} h={26} color={C.steel} dot={false}/></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── MARQUEE (integrations) ─────────────────────────────────────
function Marquee() {
  const items = ['WHOOP', 'OURA', 'GARMIN', 'POLAR H10', 'APPLE HEALTH', 'TINDEQ', 'DEXA', 'LEVELS CGM', 'FORCE DECKS', 'CATAPULT'];
  const row = [...items, ...items];
  return (
    <div style={{ background: C.bg, borderTop: `1px solid ${C.line2}`, borderBottom: `1px solid ${C.line2}`,
      padding: '30px 0', overflow: 'hidden', position: 'relative' }}>
      <div style={{ display: 'flex', gap: 64, width: 'max-content', animation: 'aithos-marquee 38s linear infinite' }}>
        {row.map((n, i) => (
          <span key={i} style={{ fontFamily: FF.mono, fontSize: 14, color: C.t3,
            letterSpacing: '0.22em', whiteSpace: 'nowrap' }}>{n}</span>
        ))}
      </div>
      <style>{`@keyframes aithos-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }`}</style>
    </div>
  );
}

// ─── ATHLETE BAND — TRAIN SMARTER ───────────────────────────────
function AthleteBand() {
  return (
    <Section id="platform" pad="150px 0" top={false}>
      <SecHead no="01 / Athlete"
        label="Proprietary training"
        title={<>The morning<br/>reading.</>}
        intro="Every morning, the athlete receives one reading — a composite of recovery, sleep, and training residue — and a session written against it. Not a dashboard. A verdict, and the work that follows from it."/>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, alignItems: 'stretch' }}>
        {/* Big photo card */}
        <Photo id="athlete" style={{ borderRadius: 4, minHeight: 520, border: `1px solid ${C.line}` }} pos="center 32%"
          filter="grayscale(1) contrast(1.08) brightness(0.95)"
          grad="linear-gradient(180deg, rgba(6,6,10,0.12) 0%, rgba(6,6,10,0.45) 55%, rgba(6,6,10,0.96) 100%)">
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 40 }}>
            <Kicker color={C.t2}>Today's reading · primed</Kicker>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, marginTop: 18 }}>
              <div style={{ fontFamily: FF.sans, fontSize: 96, fontWeight: 800, color: C.t1, lineHeight: 0.85, letterSpacing: '-0.04em' }}>
                78<span style={{ fontSize: 30, color: C.t3 }}>/100</span>
              </div>
              <div style={{ flex: 1, paddingBottom: 8 }}>
                <Spark data={HRV} w={220} h={48} color={C.green}/>
                <Mono color={C.green} size={11} style={{ letterSpacing: '0.18em' }}>HRV +9% · 14D</Mono>
              </div>
            </div>
          </div>
        </Photo>

        {/* Feature stack */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[
            { ic: 'cpu', t: 'AI-authored programming', d: 'The next session is composed from yesterday’s residue, this week’s volume, and a 12-week trajectory — then reviewed by your coach before it ships.' },
            { ic: 'waveform', t: 'Velocity-based training', d: 'Concentric velocity captured per rep. Loads adapt mid-session against real power output, not a stale 1RM. Auto-deload when bar speed drops 8%.' },
            { ic: 'pulse', t: 'Composite recovery', d: 'HRV, resting HR, sleep efficiency and skin-temp roll into one index — each with its own grade against your personal reference range.' },
            { ic: 'eye', t: 'Form analysis', d: 'Submit a 30-second clip. Aithōs flags bar path, tempo and joint angles; your coach annotates and returns a verdict.' },
          ].map((f, i, arr) => (
            <div key={f.t} style={{ display: 'grid', gridTemplateColumns: '48px 1fr', gap: 22,
              padding: '30px 0', borderBottom: i < arr.length - 1 ? `1px solid ${C.line}` : 'none', flex: 1 }}>
              <div style={{ width: 44, height: 44, border: `1px solid ${C.line}`, borderRadius: 3,
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={f.ic} size={20} color={C.t1}/>
              </div>
              <div>
                <div style={{ fontFamily: FF.sans, fontSize: 19, fontWeight: 600, color: C.t1, letterSpacing: '-0.01em' }}>{f.t}</div>
                <Body size={15} max={460} style={{ marginTop: 9 }}>{f.d}</Body>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

// ─── COACH BAND — COACH SHARPER ─────────────────────────────────
function CoachBand({ onGetStarted }) {
  return (
    <Section id="coaches" pad="150px 0" bg={C.bg2}>
      <SecHead no="02 / Coach"
        label="Roster intelligence"
        title={<>Read the<br/>whole roster.</>}
        intro="The Command Center reads your whole roster at a glance — recovery, adherence, flags — and surfaces the three athletes who need you today. Triage in five minutes. Bill in two clicks."/>
      <CommandCenter onGetStarted={onGetStarted}/>
    </Section>
  );
}

function CommandCenter({ onGetStarted }) {
  const rows = [
    { n: 'Alex Johnson', hrv: 74, sc: 78, st: 'primed', gr: 'A−', wk: 'Lower · Strength' },
    { n: 'Marcus Cole', hrv: 51, sc: 62, st: 'fatigued', gr: 'C+', wk: 'Modified · light' },
    { n: 'Priya Raman', hrv: 81, sc: 84, st: 'primed', gr: 'A', wk: 'Upper · Power' },
    { n: 'Dakota Reynolds', hrv: 42, sc: 48, st: 'flagged', gr: 'D', wk: 'Rest · review' },
    { n: 'Yuki Tanaka', hrv: 65, sc: 71, st: 'ready', gr: 'B+', wk: 'Z2 · Cardio' },
    { n: 'Sam Levin', hrv: 76, sc: 80, st: 'primed', gr: 'A−', wk: 'Pull · Hypertrophy' },
  ];
  const col = s => s === 'primed' ? C.green : s === 'fatigued' ? C.amber : s === 'flagged' ? C.red : C.steel;
  return (
    <div style={{ background: C.surf, border: `1px solid ${C.line}`, borderRadius: 6, overflow: 'hidden',
      boxShadow: '0 60px 120px -50px rgba(0,0,0,0.8)' }}>
      {/* window chrome */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '16px 22px', borderBottom: `1px solid ${C.line}`, background: C.surf2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', gap: 7 }}>
            {[C.t4, C.t4, C.t4].map((c, i) => <span key={i} style={{ width: 11, height: 11, borderRadius: 11, background: c }}/>)}
          </div>
          <Mono color={C.t2} size={12}>Command Center — Apex Performance</Mono>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {[['21', 'primed', C.green], ['4', 'watch', C.amber], ['3', 'flagged', C.red]].map(([n, l, c]) => (
            <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 11px',
              border: `1px solid ${c}40`, borderRadius: 3, fontFamily: FF.mono, fontSize: 10.5,
              color: c, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
              <span style={{ width: 5, height: 5, borderRadius: 5, background: c }}/>{n} {l}
            </span>
          ))}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr' }}>
        {/* Roster table */}
        <div style={{ borderRight: `1px solid ${C.line}` }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.7fr 0.7fr 0.7fr 1.2fr 0.8fr', padding: '13px 22px',
            borderBottom: `1px solid ${C.line}`, fontFamily: FF.mono, fontSize: 10, color: C.t3,
            letterSpacing: '0.18em', textTransform: 'uppercase' }}>
            <span>Athlete</span><span>Score</span><span>HRV</span><span>Assignment</span><span style={{ textAlign: 'right' }}>State</span>
          </div>
          {rows.map((r, i) => (
            <div key={r.n} style={{ display: 'grid', gridTemplateColumns: '1.7fr 0.7fr 0.7fr 1.2fr 0.8fr',
              padding: '16px 22px', alignItems: 'center',
              borderBottom: i < rows.length - 1 ? `1px solid ${C.line2}` : 'none',
              background: r.st === 'flagged' ? `${C.red}0E` : 'transparent' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 30, height: 30, borderRadius: 30, background: C.surf3, border: `1px solid ${C.line}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontFamily: FF.mono, fontSize: 10, color: C.t2 }}>{r.n.split(' ').map(x => x[0]).join('')}</div>
                <span style={{ fontFamily: FF.sans, fontSize: 14, color: C.t1, fontWeight: 500 }}>{r.n}</span>
              </div>
              <span style={{ fontFamily: FF.mono, fontSize: 14, color: C.t1, fontWeight: 500 }}>{r.sc}</span>
              <span style={{ fontFamily: FF.mono, fontSize: 13, color: C.t2 }}>{r.hrv}<span style={{ color: C.t3 }}>ms</span></span>
              <span style={{ fontFamily: FF.sans, fontSize: 12.5, color: C.t2 }}>{r.wk}</span>
              <span style={{ fontFamily: FF.mono, fontSize: 10, color: col(r.st), letterSpacing: '0.16em',
                textTransform: 'uppercase', textAlign: 'right', fontWeight: 500 }}>● {r.st}</span>
            </div>
          ))}
        </div>
        {/* side detail */}
        <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <Kicker color={C.t3}>Flagged · needs review</Kicker>
            <div style={{ marginTop: 12, padding: 16, background: C.surf2, border: `1px solid ${C.red}30`, borderRadius: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontFamily: FF.sans, fontSize: 15, color: C.t1, fontWeight: 600 }}>Dakota Reynolds</span>
                <Mono color={C.red} size={11}>HRV −38%</Mono>
              </div>
              <Body size={13} max={300} style={{ marginTop: 10, color: C.t2 }}>
                Three nights of poor sleep and elevated strain. Aithōs auto-proposed a rest day; awaiting your sign-off.
              </Body>
              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                <Button variant="solid" size="sm" icon={null} onClick={onGetStarted}>Approve rest</Button>
                <Button variant="ghost" size="sm" icon={null} onClick={onGetStarted}>Open</Button>
              </div>
            </div>
          </div>
          <div>
            <Kicker color={C.t3}>Roster recovery · 7d</Kicker>
            <div style={{ marginTop: 14 }}><Bars data={[62, 68, 71, 59, 74, 79, 76]} w={260} h={56} hotFrom={4} hot={C.green} color={C.t4}/></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <Mono color={C.t3} size={10}>MON</Mono><Mono color={C.t3} size={10}>SUN</Mono>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── SYSTEMS BENTO ──────────────────────────────────────────────
function Systems() {
  return (
    <Section pad="150px 0">
      <SecHead no="03 / Platform" label="The methodology"
        title={<>Measured like<br/>a research lab.</>}
        intro="Five interlocking systems. Every metric has a defined method and a citable reference — never proprietary opacity."/>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gridAutoRows: '230px', gap: 20 }}>
        <Bento span={3} rows={1} kicker="System 01" title="Composite recovery">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, marginTop: 'auto' }}>
            <div style={{ fontFamily: FF.sans, fontSize: 64, fontWeight: 800, color: C.t1, lineHeight: 0.8, letterSpacing: '-0.03em' }}>78</div>
            <div style={{ flex: 1, paddingBottom: 6 }}><Spark data={HRV} w={240} h={46} color={C.steel}/></div>
          </div>
        </Bento>
        <Bento span={3} rows={1} kicker="System 02" title="Velocity-based training">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, marginTop: 'auto' }}>
            <div>
              <div style={{ fontFamily: FF.sans, fontSize: 52, fontWeight: 800, color: C.t1, lineHeight: 0.85, letterSpacing: '-0.03em' }}>0.82<span style={{ fontSize: 16, color: C.t3, fontFamily: FF.mono }}> m/s</span></div>
              <Mono color={C.green} size={11} style={{ letterSpacing: '0.16em' }}>WITHIN STRENGTH ZONE</Mono>
            </div>
            <div style={{ flex: 1, paddingBottom: 4 }}><Bars data={VBT.map(v => v * 100)} w={200} h={50} hotFrom={5} hot={C.amber} color={C.steel}/></div>
          </div>
        </Bento>
        <Bento span={2} rows={1} kicker="System 03" title="AI authoring">
          <div style={{ marginTop: 14, fontFamily: FF.mono, fontSize: 11, color: C.t2, lineHeight: 1.85 }}>
            <div>{'reading      78 · A−'}</div>
            <div>{'block        4 · wk 2'}</div>
            <div>{'intensity    85% 1RM'}</div>
            <div style={{ color: C.green }}>{'author       ai · v4.2'}</div>
          </div>
        </Bento>
        <Bento span={2} rows={1} kicker="System 04" title="Coach review" dark>
          <Body size={13} max={260} style={{ marginTop: 12 }}>Every AI decision is editable by a human coach. The diff is signed, dated, and permanent.</Body>
          <Mono color={C.green} size={10} style={{ marginTop: 'auto', letterSpacing: '0.16em' }}>↳ APPROVED 06:42 · BLK 4</Mono>
        </Bento>
        <Bento span={2} rows={1} kicker="System 05" title="Lab integrations">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            {['WHOOP', 'OURA', 'GARMIN', 'POLAR', 'DEXA', 'LEVELS'].map(t => (
              <span key={t} style={{ fontFamily: FF.mono, fontSize: 10, color: C.t2, letterSpacing: '0.12em',
                padding: '5px 9px', border: `1px solid ${C.line}`, borderRadius: 3 }}>{t}</span>
            ))}
          </div>
        </Bento>
      </div>
    </Section>
  );
}
function Bento({ span, rows = 1, kicker, title, children, dark }) {
  return (
    <div style={{ gridColumn: `span ${span}`, gridRow: `span ${rows}`,
      background: dark ? C.surf2 : C.surf, border: `1px solid ${C.line}`, borderRadius: 6,
      padding: 28, display: 'flex', flexDirection: 'column' }}>
      <Kicker color={C.t3}>{kicker}</Kicker>
      <div style={{ fontFamily: FF.sans, fontSize: 22, fontWeight: 600, color: C.t1, marginTop: 10,
        letterSpacing: '-0.01em' }}>{title}</div>
      {children}
    </div>
  );
}

// ─── EVIDENCE ───────────────────────────────────────────────────
function Evidence() {
  const rows = [
    { k: 'Median HRV (rMSSD)', a: '58 ms', b: '67 ms', d: '+12%' },
    { k: 'Resting heart rate', a: '63 bpm', b: '56 bpm', d: '−11%' },
    { k: 'Sleep efficiency', a: '82%', b: '91%', d: '+9 pts' },
    { k: '1RM index · big-3', a: '100', b: '108.4', d: '+8.4%' },
    { k: 'Programmed sessions hit', a: '74%', b: '92%', d: '+18 pts' },
  ];
  return (
    <Section id="evidence" pad="150px 0" bg={C.bg2}>
      <SecHead no="04 / Evidence" label="The outcomes"
        title={<>After twelve<br/>weeks.</>}
        intro="Representative twelve-week outcomes drawn from platform telemetry, not self-report — measured against each athlete's own baseline."/>
      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 64, alignItems: 'start' }}>
        <div>
          {rows.map((r, i) => (
            <div key={r.k} className="al-evi-row" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 20,
              alignItems: 'baseline', padding: '26px 0', borderTop: `1px solid ${C.line}`,
              borderBottom: i === rows.length - 1 ? `1px solid ${C.line}` : 'none' }}>
              <span className="al-evi-name" style={{ fontFamily: FF.sans, fontSize: 17, color: C.t1, fontWeight: 500 }}>{r.k}</span>
              <div className="al-evi-cell" style={{ textAlign: 'right' }}><Mono color={C.t3} size={10} style={{ letterSpacing: '0.14em' }}>BASE</Mono>
                <div style={{ fontFamily: FF.mono, fontSize: 16, color: C.t2, marginTop: 4 }}>{r.a}</div></div>
              <div className="al-evi-cell" style={{ textAlign: 'right' }}><Mono color={C.t3} size={10} style={{ letterSpacing: '0.14em' }}>WK 12</Mono>
                <div style={{ fontFamily: FF.mono, fontSize: 16, color: C.t1, marginTop: 4, fontWeight: 500 }}>{r.b}</div></div>
              <div className="al-evi-cell" style={{ textAlign: 'right' }}><Mono color={C.t3} size={10}>Δ</Mono>
                <div style={{ fontFamily: FF.mono, fontSize: 19, color: C.green, marginTop: 4, fontWeight: 500 }}>{r.d}</div></div>
            </div>
          ))}
        </div>
        <div style={{ position: 'sticky', top: 110, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ padding: 30, background: C.surf, border: `1px solid ${C.line}`, borderRadius: 6 }}>
            <Kicker color={C.t3}>The verdict</Kicker>
            <div style={{ fontFamily: FF.sans, fontSize: 24, color: C.t1, lineHeight: 1.35, marginTop: 16, fontWeight: 500, letterSpacing: '-0.01em' }}>
              "The only platform that produces an audit trail my insurance carrier will accept."
            </div>
            <Rule color={C.line} my={20}/>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 38, height: 38, borderRadius: 38, background: C.surf3, border: `1px solid ${C.line}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="user" size={17} color={C.t2}/></div>
              <div>
                <div style={{ fontFamily: FF.sans, fontSize: 13, color: C.t1, fontWeight: 600 }}>Dr. Karena Park</div>
                <Mono color={C.t3} size={10} style={{ letterSpacing: '0.1em' }}>PT · APEX PERFORMANCE · NYC</Mono>
              </div>
            </div>
          </div>
          <div style={{ padding: 28, background: C.surf, border: `1px solid ${C.line}`, borderRadius: 6 }}>
            <Kicker color={C.t3}>1RM index · 12-week trajectory</Kicker>
            <div style={{ fontFamily: FF.sans, fontSize: 40, fontWeight: 800, color: C.t1, marginTop: 12, letterSpacing: '-0.03em' }}>108.4
              <span style={{ fontFamily: FF.mono, fontSize: 13, color: C.green, marginLeft: 10, fontWeight: 400 }}>+8.4%</span></div>
            <div style={{ marginTop: 14 }}><Spark data={TRAJ} w={300} h={80} color={C.t1} fill/></div>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ─── PRICING ────────────────────────────────────────────────────
function Pricing({ onGetStarted }) {
  const tiers = [
    { k: 'Athlete', name: 'The Reading', price: '$39', per: '/ month', sub: 'For the autonomous athlete. Daily reading, AI programming, full performance archive.',
      f: ['AI-authored programming · weekly', 'Composite recovery + velocity', 'Wearable + DEXA + CGM integrations', 'Performance archive · CSV/JSON'], cta: 'Initiate trial' },
    { k: 'Practice', name: 'The Command Center', price: '$24', per: '/ athlete · mo', feat: true,
      sub: 'For coaching practices and clinics. Audit-trail and Stripe billing on by default.',
      f: ['Everything in The Reading, per athlete', 'Roster triage + outlier flagging', 'Audit trail · HIPAA-compatible', 'Stripe-backed billing', 'White-glove migration', 'Priority support · 4h'], cta: 'Request demo' },
    { k: 'Institution', name: 'Federation', price: 'Custom', per: '', sub: 'For federations, leagues and research practices with bespoke needs.',
      f: ['Multi-practice tenancy + SSO', 'Private model deployment', 'On-prem telemetry residency', 'Co-designed research protocols'], cta: 'Talk to founders' },
  ];
  return (
    <Section id="pricing" pad="150px 0">
      <SecHead no="05 / Pricing" label="The terms"
        title={<>Two ways to read<br/>a body.</>}
        intro="Per-athlete for individuals. Per-seat for practices, with the audit trail turned on. Annual contracts reduce 12%."/>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20, alignItems: 'stretch' }}>
        {tiers.map(t => (
          <div key={t.k} style={{ background: t.feat ? C.surf2 : C.surf, border: `1px solid ${t.feat ? C.hair : C.line}`,
            borderRadius: 6, padding: 36, display: 'flex', flexDirection: 'column', position: 'relative' }}>
            {t.feat && <div style={{ position: 'absolute', top: 0, right: 0, padding: '6px 12px', background: C.t1, color: C.bg,
              fontFamily: FF.mono, fontSize: 9.5, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 600, borderRadius: '0 6px 0 6px', whiteSpace: 'nowrap' }}>Most adopted</div>}
            <Kicker color={C.t3}>{t.k}</Kicker>
            <div style={{ fontFamily: FF.sans, fontSize: 28, fontWeight: 700, color: C.t1, marginTop: 14, letterSpacing: '-0.01em' }}>{t.name}</div>
            <Body size={14} max={320} style={{ marginTop: 12, minHeight: 64 }}>{t.sub}</Body>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 22, paddingTop: 22, borderTop: `1px solid ${C.line}` }}>
              <span style={{ fontFamily: FF.sans, fontSize: 56, fontWeight: 800, color: C.t1, letterSpacing: '-0.03em', lineHeight: 0.9 }}>{t.price}</span>
              <Mono color={C.t3} size={12}>{t.per}</Mono>
            </div>
            <div style={{ flex: 1, marginTop: 22 }}>
              {t.f.map(x => (
                <div key={x} style={{ display: 'flex', gap: 12, padding: '10px 0', alignItems: 'flex-start' }}>
                  <Icon name="check" size={15} color={C.green} stroke={2}/>
                  <span style={{ fontFamily: FF.sans, fontSize: 14, color: C.t2, lineHeight: 1.5 }}>{x}</span>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 28 }}>
              <Button variant={t.feat ? 'solid' : 'ghost'} full icon="arrow" onClick={onGetStarted}>{t.cta}</Button>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ─── FAQ ────────────────────────────────────────────────────────
function FAQ() {
  const [open, setOpen] = useState(0);
  const items = [
    { q: 'How is the recovery score computed?', a: 'A weighted composite of six vitals — HRV (rMSSD), resting heart rate, sleep efficiency, skin-temperature delta, 7-day strain, and an optional check-in. Weights personalize to your reference range, not population norms.' },
    { q: 'Which wearables and labs do you support?', a: 'Whoop, Oura, Apple Health, Polar H10, Garmin, Tindeq Progressor, and CGM via Levels out of the box. DEXA, blood panels and InBody import as PDF or CSV.' },
    { q: 'Can coaches keep authoring blocks their own way?', a: 'Yes. The block editor imports from TrainHeroic and TrueCoach, plus a flat Google Sheet. The AI personalizes per athlete; the structure stays yours.' },
    { q: 'Is there an audit trail for insurance and compliance?', a: 'Every revision, sign-off and outcome is timestamped and signed. Export is HIPAA-compatible PDF or JSON. Practices have used it for negotiated reimbursement.' },
    { q: 'What does migration look like?', a: 'A dedicated engineer pulls athletes off TrainHeroic / TrueCoach / Bridge, archives history, and onboards them in one billing cycle. Median migration: 7 days.' },
  ];
  return (
    <Section pad="140px 0" bg={C.bg2}>
      <SecHead no="06 / Reference" label="Frequently asked" title={<>Questions,<br/>answered.</>}/>
      <div style={{ maxWidth: 920 }}>
        {items.map((it, i) => {
          const o = open === i;
          return (
            <div key={it.q} style={{ borderTop: `1px solid ${C.line}`, borderBottom: i === items.length - 1 ? `1px solid ${C.line}` : 'none' }}>
              <button onClick={() => setOpen(o ? -1 : i)} style={{ width: '100%', background: 'transparent', border: 'none',
                padding: '28px 0', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24, textAlign: 'left' }}>
                <span style={{ fontFamily: FF.sans, fontSize: 21, color: C.t1, fontWeight: 600, letterSpacing: '-0.01em' }}>{it.q}</span>
                <span style={{ fontFamily: FF.mono, fontSize: 18, color: C.t3, transform: o ? 'rotate(45deg)' : 'none', transition: 'transform .25s', flexShrink: 0 }}>+</span>
              </button>
              <div style={{ maxHeight: o ? 240 : 0, overflow: 'hidden', transition: 'max-height .35s ease' }}>
                <Body size={16} max={760} style={{ paddingBottom: 30 }}>{it.a}</Body>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ─── FINAL CTA ──────────────────────────────────────────────────
function FinalCTA({ onGetStarted }) {
  return (
    <section style={{ position: 'relative', minHeight: 620, display: 'flex', alignItems: 'center', overflow: 'hidden', borderTop: `1px solid ${C.line}` }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        <Photo id="cta" style={{ width: '100%', height: '100%' }} pos="center 62%"
          filter="grayscale(1) contrast(1.05) brightness(0.85)"
          grad="linear-gradient(180deg, rgba(6,6,10,0.86) 0%, rgba(6,6,10,0.6) 45%, rgba(6,6,10,0.94) 100%)"/>
      </div>
      <div style={{ position: 'relative', maxWidth: 1280, margin: '0 auto', padding: '0 48px', width: '100%', textAlign: 'center' }}>
        <Kicker color={C.t2} style={{ textAlign: 'center' }}>The next cohort opens June 3</Kicker>
        <Display size="clamp(40px, 7vw, 88px)" lh={0.94} style={{ marginTop: 26 }}>Train smarter.<br/>Coach sharper.</Display>
        <Body size={19} max={520} style={{ margin: '30px auto 0', textAlign: 'center' }}>
          14-day trial for athletes. White-glove migration for practices. Either side, you'll be reading by Friday.
        </Body>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 44 }}>
          <Button variant="solid" size="lg" icon="arrow" onClick={onGetStarted}>Get Started</Button>
          <Button variant="ghost" size="lg" icon={null} onClick={onGetStarted}>Book a demo</Button>
        </div>
      </div>
    </section>
  );
}

// ─── FOOTER ─────────────────────────────────────────────────────
// Footer link map — every entry resolves to a real destination: an app
// route (leading "/") gets SPA navigation; an in-page section ("#…")
// scrolls to that section of the landing page.
const FOOTER_COLS: [string, [string, string][]][] = [
  ['Platform', [
    ['Reading', '#platform'], ['Programming', '#platform'], ['Velocity', '#platform'],
    ['Recovery', '#platform'], ['Form analysis', '#platform'],
  ]],
  ['Coaches', [
    ['Command Center', '/coach'], ['Roster triage', '/coach/triage'],
    ['Migration', '/coach/migration'], ['Billing', '/coach/billing'], ['Pricing', '#pricing'],
  ]],
  ['Company', [
    ['About', '#platform'], ['Evidence', '#evidence'], ['Research', '#evidence'],
    ['Careers', '#coaches'], ['Press', '#evidence'],
  ]],
  ['Legal', [
    ['Privacy', '/privacy'], ['Terms', '/terms'], ['HIPAA', '/privacy'],
    ['Security', '/privacy'], ['Status', '#platform'],
  ]],
];

function Footer() {
  const [, navigate] = useLocation();
  const onLink = (href: string) => (e: any) => {
    if (href.startsWith('/')) { e.preventDefault(); navigate(href); }
    // "#…" hrefs fall through to native in-page anchor scrolling.
  };
  return (
    <footer style={{ background: C.bg, borderTop: `1px solid ${C.line}`, padding: '80px 0 48px' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '0 48px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.7fr 1fr 1fr 1fr 1fr', gap: 48 }}>
          <div>
            <Wordmark size={26}/>
            <Body size={14} max={300} style={{ marginTop: 20, color: C.t3 }}>
              AI performance infrastructure for elite athletes and the practices that train them.
            </Body>
            <Mono color={C.t4} size={10} style={{ display: 'block', marginTop: 24, letterSpacing: '0.16em' }}>TRAIN SMARTER · COACH SHARPER</Mono>
          </div>
          {FOOTER_COLS.map(([h, items]) => (
            <div key={h}>
              <Kicker color={C.t3}>{h}</Kicker>
              <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {items.map(([label, href]) => (
                  <a key={label} href={href} onClick={onLink(href)}
                    style={{ fontFamily: FF.sans, fontSize: 14, color: C.t2, textDecoration: 'none', cursor: 'pointer' }}>{label}</a>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 72, paddingTop: 28, borderTop: `1px solid ${C.line}`,
          display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <Mono color={C.t4} size={11}>© 2026 Aithōs Performance Systems Inc.</Mono>
          <Mono color={C.t4} size={11}>HIPAA-ready · SOC 2 Type II (under audit)</Mono>
        </div>
      </div>
    </footer>
  );
}

// ─── ROOT ───────────────────────────────────────────────────────
function AithosDarkLanding() {
  const [, navigate] = useLocation();
  const onGetStarted = () => navigate("/login-choice");
  const onLogin = () => navigate("/login-choice");
  return (
    <div className="aithos-landing" style={{ background: C.bg, minHeight: '100vh' }}>
      <style>{AITHOS_LANDING_RESPONSIVE_CSS}</style>
      <Nav onGetStarted={onGetStarted} onLogin={onLogin}/>
      <Hero onGetStarted={onGetStarted}/>
      <Marquee/>
      <AthleteBand/>
      <CoachBand onGetStarted={onGetStarted}/>
      <Systems/>
      <Evidence/>
      <Pricing onGetStarted={onGetStarted}/>
      <FAQ/>
      <FinalCTA onGetStarted={onGetStarted}/>
      <Footer/>
    </div>
  );
}

// Responsive layer for the desktop-designed landing. Overrides specific
// inline styles below the given breakpoints (inline styles need !important
// to lose to a stylesheet). Desktop pixels are untouched.
const AITHOS_LANDING_RESPONSIVE_CSS = `
@media (max-width: 900px) {
  .aithos-landing [style*="grid-template-columns"] { grid-template-columns: 1fr !important; grid-auto-rows: auto !important; }
  .aithos-landing [style*="px 48px"] { padding-left: 20px !important; padding-right: 20px !important; }
  .aithos-landing [style*="padding-left: 48px"] { padding-left: 20px !important; }
  .aithos-landing [style*="padding-right: 48px"] { padding-right: 20px !important; }
  .aithos-landing [style*="position: sticky"] { position: static !important; }
}
@media (max-width: 760px) {
  .aithos-landing header nav { display: none !important; }
  .aithos-landing .al-cta-row { flex-direction: column !important; align-items: stretch !important; }
  .aithos-landing .al-cta-row > * { width: 100% !important; justify-content: center !important; }
}
/* Evidence rows: keep BASE / WK 12 / Δ in one compact 3-across line on mobile
   instead of collapsing to a full-width stack (must follow the generic
   grid-template-columns override above to win on source order). */
@media (max-width: 900px) {
  .aithos-landing .al-evi-row {
    grid-template-columns: 1fr 1fr 1fr !important;
    column-gap: 12px !important; row-gap: 6px !important;
    padding: 18px 0 !important;
  }
  .aithos-landing .al-evi-name { grid-column: 1 / -1 !important; }
  .aithos-landing .al-evi-cell { text-align: left !important; }
}
`;

export default function LandingAithos() {
  return <AithosDarkLanding/>;
}
