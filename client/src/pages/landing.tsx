/**
 * client/src/pages/landing.tsx
 *
 * Premium AITHOS landing page.
 * Split-screen hero (athlete / coach), analytics dashboard mockup,
 * methodology bento, FAQ, pricing, and footer.
 *
 * Auth routing:
 *  Login / Get Started  → /api/auth/google
 *  Enter Portal         → /api/auth/google?intent=athlete
 *  Partner Access       → /api/auth/google?intent=coach
 */

import { useState } from "react";

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  const goAthlete = () => { window.location.href = "/api/auth/google?intent=athlete"; };
  const goCoach   = () => { window.location.href = "/api/auth/google?intent=coach"; };
  const goLogin   = () => { window.location.href = "/api/auth/google"; };

  return (
    <div className="bg-[#050505] text-[#f0f0f0] font-body-md overflow-x-hidden selection:bg-primary-fixed selection:text-on-primary-fixed">

      {/* ── Mobile Nav Overlay ─────────────────────────────────────────── */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-[#050505] flex flex-col items-center justify-center gap-8 md:hidden">
          <button
            onClick={() => setMenuOpen(false)}
            className="absolute top-5 right-6 text-white/50 hover:text-white"
            aria-label="Close menu"
          >
            <span className="material-symbols-outlined text-[30px]">close</span>
          </button>
          <div className="text-2xl font-stats-number tracking-tighter text-white mb-4">AITHOS</div>
          {[
            { label: "Athletes", href: "#athlete" },
            { label: "Coaches",  href: "#coach" },
            { label: "Intelligence", href: "#dashboard" },
            { label: "Methodology", href: "#methodology" },
          ].map(({ label, href }) => (
            <a
              key={href}
              href={href}
              onClick={() => setMenuOpen(false)}
              className="font-label-md text-lg uppercase tracking-[0.25em] text-white/60 hover:text-primary-fixed transition-colors"
            >
              {label}
            </a>
          ))}
          <div className="flex flex-col gap-3 mt-6 w-52">
            <button
              onClick={() => { setMenuOpen(false); goAthlete(); }}
              className="border border-primary-fixed text-primary-fixed py-4 font-label-md text-sm uppercase tracking-widest hover:bg-primary-fixed hover:text-black transition-all"
            >
              Enter Portal
            </button>
            <button
              onClick={() => { setMenuOpen(false); goCoach(); }}
              className="border border-secondary-fixed-dim text-secondary-fixed-dim py-4 font-label-md text-sm uppercase tracking-widest"
            >
              Partner Access
            </button>
          </div>
        </div>
      )}

      {/* ── TopAppBar ─────────────────────────────────────────────────── */}
      <header className="bg-[#050505]/90 backdrop-blur-xl fixed w-full top-0 z-50 border-b border-white/5">
        <div className="flex justify-between items-center w-full px-5 md:px-12 py-4 md:py-5 max-w-[1280px] mx-auto">
          <div className="text-2xl md:text-3xl font-stats-number tracking-tighter text-white">AITHOS</div>
          <nav className="hidden md:flex gap-10 items-center">
            <a className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors" href="#athlete">Athletes</a>
            <a className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors" href="#coach">Coaches</a>
            <a className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors" href="#dashboard">Intelligence</a>
            <a className="font-label-md text-label-md uppercase text-primary-fixed border-b border-primary-fixed/30 pb-0.5" href="#methodology">Methodology</a>
          </nav>
          <div className="flex gap-3 md:gap-6 items-center">
            <button
              onClick={goLogin}
              className="hidden md:block font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors"
            >
              Login
            </button>
            <button
              onClick={goLogin}
              className="bg-primary-fixed text-on-primary-fixed px-5 py-2 md:px-8 md:py-2.5 font-label-md text-[11px] md:text-label-md uppercase hover:bg-white transition-all"
            >
              Get Started
            </button>
            <button
              onClick={() => setMenuOpen(true)}
              className="md:hidden text-white/60 hover:text-white p-1"
              aria-label="Open menu"
            >
              <span className="material-symbols-outlined text-[26px]">menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Split-Screen Hero ──────────────────────────────────────────── */}
      <section className="relative flex flex-col md:flex-row overflow-hidden border-b border-white/5">
        {/* Vertical divider (desktop only) */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/10 z-10 hidden md:block" />

        {/* Athlete Side */}
        <div
          id="athlete"
          className="relative group cursor-pointer overflow-hidden flex flex-col justify-center items-center px-6 md:px-12 pt-28 pb-14 md:pt-40 md:pb-20 bg-black athlete-glow-panel min-h-[55vh] md:min-h-screen"
          onClick={goAthlete}
        >
          <div className="absolute inset-0 opacity-40 transition-opacity duration-700 group-hover:opacity-60">
            <img
              className="w-full h-full object-cover grayscale brightness-50"
              alt="High-performance athlete"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuDQDyzNge6oibVTwJfIpVhJP8bzCJzNBkYFit8hvGVi8pUDZptIcrW6DDsWGECRe47C3xm2gbjuwZwMPzXkwhSBrkp0cimWoZf8vqOIk4Sa-HtPVTeSwc4BZ_Se9OWqzli6v-F65QN1Gg4OGOuQN3DZPNoIWrX2KQ3t4Ro1tZ-2eBvxXEUy9Oxlmx2cXKnQx7Znr8xVAAbFcTq8PDWYu-aqPT_MEnFBeBF3fOL5bZt0eKq30Gnj5GkykitaR8vBRBNu9DBpurKLkFI"
            />
          </div>
          <div className="relative z-20 text-center space-y-4 md:space-y-6">
            <span className="font-label-md text-[10px] md:text-label-md text-primary-fixed uppercase tracking-[0.3em]">Proprietary Training</span>
            <h1 className="font-display-lg text-[52px] sm:text-[64px] md:text-display-lg text-white leading-none uppercase">TRAIN<br/>SMARTER.</h1>
            <p className="max-w-xs mx-auto font-body-md text-sm md:text-on-surface-variant leading-relaxed opacity-80">
              AI-driven programming for the modern high-performance athlete.
            </p>
            <div className="pt-4 md:pt-6">
              <button
                onClick={(e) => { e.stopPropagation(); goAthlete(); }}
                className="aithos-athlete-glow border border-primary-fixed text-primary-fixed px-8 md:px-12 py-3 md:py-4 font-label-md text-sm md:text-label-md uppercase hover:bg-primary-fixed hover:text-black transition-all duration-500"
              >
                Enter Portal
              </button>
            </div>
          </div>
        </div>

        {/* Coach Side */}
        <div
          id="coach"
          className="relative group cursor-pointer overflow-hidden flex flex-col justify-center items-center px-6 md:px-12 pt-14 pb-14 md:pt-40 md:pb-20 bg-black min-h-[55vh] md:min-h-screen"
          onClick={goCoach}
        >
          <div className="absolute inset-0 opacity-40 transition-opacity duration-700 group-hover:opacity-60">
            <img
              className="w-full h-full object-cover grayscale brightness-50"
              alt="Performance coach"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuAnynUxvoMMeTlNy1fcOHhHFGHt6rOgXL4p_ms16zUO9xXdsQI7hJdOJFargcPIWobxng1yarW7tJhGURfcqxGst0cKMqAYaamgWeTmJBE_1I1ClPUFoosJ5jorCdzIagw1BLDc5Wzddu9PhvZHhA-eXCquKUQglOjRACsh-hGBR386QXcN01hhfaz5Wz_g53sTWDJ6j7rf4JD2sdEQtffrAkHQmFNY8w7xVjanYKAzZgFkrgh5mLVoHb91eVs6qHbO72Zbo0D8DRA"
            />
          </div>
          <div className="relative z-20 text-center space-y-4 md:space-y-6">
            <span className="font-label-md text-[10px] md:text-label-md text-secondary-fixed-dim uppercase tracking-[0.3em]">Roster Intelligence</span>
            <h1 className="font-display-lg text-[52px] sm:text-[64px] md:text-display-lg text-white leading-none uppercase">COACH<br/>BETTER.</h1>
            <p className="max-w-xs mx-auto font-body-md text-sm md:text-on-surface-variant leading-relaxed opacity-80">
              Scalable data architectures for elite coaching organizations.
            </p>
            <div className="pt-4 md:pt-6">
              <button
                onClick={(e) => { e.stopPropagation(); goCoach(); }}
                className="aithos-coach-glow border border-secondary-fixed-dim text-secondary-fixed-dim px-8 md:px-12 py-3 md:py-4 font-label-md text-sm md:text-label-md uppercase hover:bg-secondary-fixed-dim hover:text-black transition-all duration-500"
              >
                Partner Access
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Social Proof ──────────────────────────────────────────────── */}
      <section className="py-10 md:py-16 bg-black overflow-hidden">
        <div className="max-w-[1280px] mx-auto px-5 md:px-12 flex flex-col sm:flex-row flex-wrap justify-between items-center gap-5 md:gap-12">
          <span className="font-label-md text-[10px] md:text-label-md uppercase text-white/30">System Integration Partnerships</span>
          <div className="flex flex-wrap gap-8 md:gap-16 items-center opacity-40">
            <div className="text-lg md:text-2xl font-stats-number tracking-tighter text-white">APEX PERF</div>
            <div className="text-lg md:text-2xl font-stats-number tracking-tighter text-white">IRON LABS</div>
            <div className="text-lg md:text-2xl font-stats-number tracking-tighter text-white">ELITE S&C</div>
            <div className="text-lg md:text-2xl font-stats-number tracking-tighter text-white">PRO TOTAL</div>
          </div>
        </div>
      </section>

      {/* ── Dashboard Analytics Section ───────────────────────────────── */}
      <section id="dashboard" className="py-16 md:py-32 bg-black px-5 md:px-12">
        <div className="max-w-[1280px] mx-auto">
          <div className="grid lg:grid-cols-12 gap-10 md:gap-20 items-center">

            {/* Left copy */}
            <div className="lg:col-span-4 space-y-8 md:space-y-10">
              <div className="space-y-3 md:space-y-4">
                <span className="font-label-md text-[10px] md:text-label-md text-primary-fixed uppercase tracking-widest">Analytics Infrastructure</span>
                <h2 className="font-headline-lg text-[30px] md:text-headline-lg text-white uppercase">QUANTIFY<br/>PRECISION.</h2>
              </div>
              <p className="font-body-lg text-sm md:text-body-lg text-on-surface-variant/80 max-w-sm">
                Aggregating physiological telemetry into actionable intelligence. The single source of truth for human performance.
              </p>
              <div className="space-y-4 md:space-y-6">
                <div className="flex items-center gap-4 md:gap-6 p-4 md:p-6 border border-white/5 bg-surface-container-low/50 hover:bg-white/5 transition-colors">
                  <span className="material-symbols-outlined text-primary-fixed" style={{fontSize: '22px'}}>monitoring</span>
                  <div>
                    <h4 className="font-title-lg text-white text-sm md:text-base">VBT Core</h4>
                    <p className="text-on-surface-variant text-xs md:text-sm mt-0.5">Sub-millisecond velocity tracking.</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 md:gap-6 p-4 md:p-6 border border-white/5 bg-surface-container-low/50 hover:bg-white/5 transition-colors">
                  <span className="material-symbols-outlined text-secondary-fixed-dim" style={{fontSize: '22px'}}>analytics</span>
                  <div>
                    <h4 className="font-title-lg text-white text-sm md:text-base">Bio-Readiness</h4>
                    <p className="text-on-surface-variant text-xs md:text-sm mt-0.5">HRV-based CNS recovery metrics.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Dashboard mockup */}
            <div className="lg:col-span-8">
              <div className="bg-black border border-white/10 p-1 rounded-sm shadow-[0_0_50px_rgba(0,0,0,1)] overflow-hidden">
                <div className="bg-surface-container-high/20 p-4 md:p-8 border border-white/5">
                  {/* Header row */}
                  <div className="flex flex-wrap justify-between items-center mb-6 md:mb-10 border-b border-white/5 pb-4 md:pb-6 gap-3">
                    <div className="flex items-center gap-3 md:gap-5">
                      <div className="w-9 h-9 md:w-12 md:h-12 bg-primary-fixed text-black flex items-center justify-center font-bold text-sm md:text-base flex-shrink-0">AJ</div>
                      <div>
                        <div className="font-title-lg text-white text-sm md:text-lg">Alex Johnson</div>
                        <div className="text-[9px] md:text-xs uppercase tracking-widest text-on-surface-variant mt-0.5">Tier 1 Performance Profile</div>
                      </div>
                    </div>
                    <div className="flex gap-2 md:gap-3 flex-shrink-0">
                      <span className="bg-white/5 px-2.5 md:px-4 py-1 md:py-1.5 font-label-md text-[9px] md:text-[10px] text-white/50 border border-white/5">CYCLE 12</span>
                      <span className="bg-primary-fixed/10 text-primary-fixed px-2.5 md:px-4 py-1 md:py-1.5 font-label-md text-[9px] md:text-[10px] border border-primary-fixed/20">READY</span>
                    </div>
                  </div>

                  {/* Metric cards — 3 columns always (compact on mobile) */}
                  <div className="grid grid-cols-3 gap-2 md:gap-6 mb-4 md:mb-8">
                    <div className="p-3 md:p-5 border border-white/5 bg-black/40 hover:border-primary-fixed/40 transition-all duration-500">
                      <div className="text-white/40 font-label-md text-[7px] md:text-[10px] mb-2 md:mb-4 uppercase">Force (N)</div>
                      <div className="font-stats-number text-xl md:text-4xl text-white">942</div>
                      <div className="mt-2 md:mt-6 h-0.5 w-full bg-white/5">
                        <div className="h-full bg-primary-fixed w-[85%]" />
                      </div>
                      <div className="mt-1 md:mt-3 text-right text-primary-fixed font-label-md text-[7px] md:text-[10px]">+12.4%</div>
                    </div>
                    <div className="p-3 md:p-5 border border-white/5 bg-black/40 hover:border-secondary-fixed-dim/40 transition-all duration-500">
                      <div className="text-white/40 font-label-md text-[7px] md:text-[10px] mb-2 md:mb-4 uppercase">Recovery</div>
                      <div className="font-stats-number text-xl md:text-4xl text-secondary-fixed-dim">88<span className="text-xs md:text-base ml-0.5">%</span></div>
                      <div className="mt-2 md:mt-6 flex gap-0.5 md:gap-1.5">
                        {[1,2,3,4].map(i => <div key={i} className="h-2 md:h-4 flex-1 bg-secondary-fixed-dim" />)}
                        <div className="h-2 md:h-4 flex-1 bg-white/5" />
                      </div>
                    </div>
                    <div className="p-3 md:p-5 border border-white/5 bg-black/40">
                      <div className="text-white/40 font-label-md text-[7px] md:text-[10px] mb-2 md:mb-4 uppercase">Heart Rate</div>
                      <div className="font-stats-number text-xl md:text-4xl text-white">164<span className="text-[10px] md:text-base ml-0.5 font-body-md text-white/30">BPM</span></div>
                      <div className="mt-2 md:mt-6 flex items-end gap-0.5 md:gap-1 h-4 md:h-6">
                        {[30, 60, 40, 90, 70].map((h, i) => (
                          <div key={i} className="bg-primary-fixed w-full" style={{height: `${h}%`, opacity: h < 90 ? 0.5 + (h/200) : 1}} />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Chart */}
                  <div className="p-3 md:p-6 border border-white/5 bg-black/40">
                    <div className="flex justify-between items-center mb-4 md:mb-8">
                      <div className="font-label-md text-[8px] md:text-[10px] text-white/50 tracking-widest uppercase">Training Load</div>
                      <div className="flex gap-3 text-[8px] md:text-[9px] font-label-md uppercase tracking-tighter opacity-60">
                        <span className="flex items-center gap-1"><div className="w-1.5 h-1.5 bg-primary-fixed" /> Load</span>
                        <span className="flex items-center gap-1"><div className="w-1.5 h-1.5 bg-secondary-fixed-dim" /> Cap</span>
                      </div>
                    </div>
                    <div className="h-16 md:h-40 w-full flex items-end justify-between px-1 md:px-2 gap-1.5 md:gap-4">
                      {[25, 45, 35, 75, 55, 65, 80].map((h, i) => (
                        <div key={i} className="flex-1 bg-white/5 border-t border-primary-fixed/40" style={{height: `${h}%`}} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Methodology Bento Grid ────────────────────────────────────── */}
      <section id="methodology" className="py-16 md:py-32 bg-black border-y border-white/5">
        <div className="max-w-[1280px] mx-auto px-5 md:px-12">
          <div className="mb-10 md:mb-20 space-y-3 md:space-y-4">
            <span className="font-label-md text-label-md text-white/30 uppercase tracking-[0.3em]">System Pillars</span>
            <h2 className="font-headline-lg text-[26px] md:text-headline-lg text-white uppercase">TECHNICAL INFRASTRUCTURE.</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 md:gap-6">
            {/* Large feature */}
            <div className="md:col-span-2 md:row-span-2 bg-surface-container border border-white/5 p-6 md:p-12 flex flex-col justify-between group hover:border-white/20 transition-all duration-500">
              <div>
                <span className="material-symbols-outlined text-primary-fixed mb-6 md:mb-10 block" style={{fontSize: '28px'}}>neurology</span>
                <h3 className="font-headline-md text-[18px] md:text-headline-md text-white mb-3 md:mb-6 uppercase">Neural Programming</h3>
                <p className="font-body-lg text-sm md:text-body-lg text-on-surface-variant/70 max-w-md leading-relaxed">
                  Dynamic algorithmic adaptation. Every stimulus is calculated based on instantaneous physiological output and long-term neural fatigue models.
                </p>
              </div>
              <div className="mt-8 md:mt-16 relative overflow-hidden h-40 md:h-56 bg-black/50">
                <img
                  className="absolute inset-0 w-full h-full object-cover grayscale opacity-30 group-hover:opacity-60 group-hover:scale-105 transition-all duration-1000"
                  alt="Watch interface"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuCC-hlhahQdGquj1RX1Ko3ve7NYcbmgEH9chhb_G6RmPBdqGypBncmNHiHZjuKBbXhScdB7an0wFsklidiB9wG8aiPsENVXe9c0WiJuUejKJt8dfw3lsXT0dxyl8d7XKcy2a4UvIeBiFrYwXWh8Jo65Vcprjs23Cx-ur6cF7k0DOfdE3TgATDT547M1PE1AON1UtN1uA24KCCDOKO5E-FCWpK1Q2NdR4yXGx9sNxpI2V35Cpt6CrVdZSK3GWwJxUxDydI8rvBeuRRk"
                />
              </div>
            </div>
            <div className="md:col-span-2 bg-surface-container border border-white/5 p-6 md:p-10 flex flex-col justify-center group hover:border-white/20 transition-all duration-500">
              <span className="material-symbols-outlined text-secondary-fixed-dim mb-4 md:mb-6 block" style={{fontSize: '24px'}}>monitor_heart</span>
              <h3 className="font-title-lg text-white mb-2 md:mb-3 uppercase text-sm md:text-base">Precision Recovery</h3>
              <p className="font-body-md text-xs md:text-on-surface-variant/60 text-on-surface-variant/60">Automated workload modulation based on heart-rate variability and sleep architectures.</p>
            </div>
            <div className="bg-surface-container border border-white/5 p-6 md:p-10 group hover:border-white/20 transition-all duration-500">
              <span className="material-symbols-outlined text-primary-fixed mb-4 md:mb-6 block" style={{fontSize: '22px'}}>speed</span>
              <h3 className="font-title-lg text-white mb-2 uppercase text-sm md:text-base">Velocity Lab</h3>
              <p className="font-body-md text-xs md:text-on-surface-variant/60 text-on-surface-variant/60">Real-time force-velocity profile analysis.</p>
            </div>
            <div className="bg-surface-container border border-white/5 p-6 md:p-10 group hover:border-white/20 transition-all duration-500">
              <span className="material-symbols-outlined text-secondary-fixed-dim mb-4 md:mb-6 block" style={{fontSize: '22px'}}>groups_3</span>
              <h3 className="font-title-lg text-white mb-2 uppercase text-sm md:text-base">Fleet Management</h3>
              <p className="font-body-md text-xs md:text-on-surface-variant/60 text-on-surface-variant/60">Unified telemetry for elite sports organizations.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section className="py-16 md:py-32 bg-[#050505] px-5 md:px-12">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10 md:mb-20 space-y-3 md:space-y-4">
            <span className="font-label-md text-label-md text-white/30 uppercase tracking-[0.3em]">Information Matrix</span>
            <h2 className="font-headline-md text-[22px] md:text-headline-md text-white uppercase">Frequently Asked</h2>
          </div>
          <div className="space-y-1 md:space-y-4">
            {[
              {
                q: "How does VBT tracking work?",
                a: "Aithos utilizes advanced accelerometer data from wearables or machine-mounted sensors to calculate concentric velocity in real-time. This allows the system to adjust intensity mid-session based on your actual power output rather than theoretical maximums.",
              },
              {
                q: "Can I export my data?",
                a: "Full raw telemetry export is available for all Elite tier users. Data is provided in standard JSON or CSV formats, compatible with high-end sports science analysis platforms like R-Studio or Python-based research tools.",
              },
              {
                q: "Is there a mobile app?",
                a: "The Aithos ecosystem includes dedicated iOS and Android applications for real-time gym floor data entry and biometric syncing, ensuring your performance profile is updated even when offline.",
              },
            ].map(({ q, a }) => (
              <details key={q} className="group border-b border-white/5 pb-2 md:pb-6">
                <summary className="flex justify-between items-center cursor-pointer list-none py-4 md:py-4 text-white hover:text-primary-fixed transition-colors">
                  <span className="font-title-lg text-sm md:text-lg uppercase pr-4">{q}</span>
                  <span className="material-symbols-outlined transition-transform group-open:rotate-180 flex-shrink-0 text-[20px] md:text-[24px]">expand_more</span>
                </summary>
                <p className="text-on-surface-variant/80 font-body-md text-sm md:text-[inherit] leading-relaxed pt-1 pb-3 md:pt-2 md:pb-0">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing ───────────────────────────────────────────────────── */}
      <section className="py-16 md:py-32 bg-black border-t border-white/5 px-5 md:px-12">
        <div className="max-w-[1280px] mx-auto">
          <div className="text-center mb-10 md:mb-24 space-y-3 md:space-y-4">
            <span className="font-label-md text-label-md text-primary-fixed uppercase tracking-widest">Investment Architecture</span>
            <h2 className="font-headline-lg text-[26px] md:text-headline-lg text-white uppercase">PRECISION PRICING.</h2>
          </div>
          <div className="grid md:grid-cols-2 gap-5 md:gap-10">
            {/* Athlete plan */}
            <div className="bg-surface-container border border-white/5 p-6 md:p-12 flex flex-col justify-between group hover:border-primary-fixed/30 transition-all duration-700">
              <div>
                <div className="flex flex-wrap justify-between items-start gap-4 mb-8 md:mb-12">
                  <div>
                    <div className="inline-block bg-primary-fixed/10 text-primary-fixed text-[9px] md:text-[10px] font-label-md px-3 md:px-4 py-1 md:py-1.5 rounded-full mb-4 md:mb-6 border border-primary-fixed/20">14-DAY FREE TRIAL</div>
                    <h3 className="font-headline-md text-[20px] md:text-headline-md text-white mb-2 uppercase">Individual</h3>
                    <p className="text-on-surface-variant/60 text-xs md:text-sm">Autonomous performance intelligence.</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="font-stats-number text-4xl md:text-5xl text-primary-fixed">$39<span className="text-xs md:text-sm font-label-md text-white/30 ml-1">/MO</span></div>
                  </div>
                </div>
                <ul className="space-y-4 md:space-y-6 mb-8 md:mb-16">
                  {["AI-Neural Programming Module", "Core VBT Real-time Tracking", "Single-user Bio-telemetry Dashboard"].map(f => (
                    <li key={f} className="flex items-center gap-3 md:gap-4 text-white/60 text-xs md:text-sm">
                      <span className="material-symbols-outlined text-primary-fixed flex-shrink-0" style={{fontSize: '16px'}}>check</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={goAthlete}
                className="aithos-athlete-glow w-full border border-primary-fixed text-primary-fixed py-4 md:py-5 font-label-md text-sm md:text-label-md uppercase hover:bg-primary-fixed hover:text-black transition-all"
              >
                Initiate Trial
              </button>
            </div>

            {/* Coach plan */}
            <div className="bg-surface-container border border-white/5 p-6 md:p-12 flex flex-col justify-between group hover:border-secondary-fixed-dim/30 transition-all duration-700">
              <div>
                <div className="flex flex-wrap justify-between items-start gap-4 mb-8 md:mb-12">
                  <div>
                    <div className="inline-block bg-secondary-fixed-dim/10 text-secondary-fixed-dim text-[9px] md:text-[10px] font-label-md px-3 md:px-4 py-1 md:py-1.5 rounded-full mb-4 md:mb-6 border border-secondary-fixed-dim/20">ENTERPRISE READY</div>
                    <h3 className="font-headline-md text-[20px] md:text-headline-md text-white mb-2 uppercase">Elite Fleet</h3>
                    <p className="text-on-surface-variant/60 text-xs md:text-sm">High-density organizational systems.</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="font-stats-number text-4xl md:text-5xl text-secondary-fixed-dim">$299<span className="text-xs md:text-sm font-label-md text-white/30 ml-1">/MO</span></div>
                  </div>
                </div>
                <ul className="space-y-4 md:space-y-6 mb-8 md:mb-16">
                  {["Roster-wide Analytics & Reporting", "Multi-user Management Protocol", "Dedicated Architecture Support"].map(f => (
                    <li key={f} className="flex items-center gap-3 md:gap-4 text-white/60 text-xs md:text-sm">
                      <span className="material-symbols-outlined text-secondary-fixed-dim flex-shrink-0" style={{fontSize: '16px'}}>check</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={goCoach}
                className="aithos-coach-glow w-full border border-secondary-fixed-dim text-secondary-fixed-dim py-4 md:py-5 font-label-md text-sm md:text-label-md uppercase hover:bg-secondary-fixed-dim hover:text-black transition-all"
              >
                Deploy System
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ────────────────────────────────────────────────────── */}
      <footer className="bg-black border-t border-white/5 py-12 md:py-20">
        <div className="flex flex-col md:flex-row justify-between items-start w-full px-5 md:px-12 max-w-[1280px] mx-auto gap-10 md:gap-12">
          <div className="space-y-4 md:space-y-6">
            <div className="font-headline-lg text-[26px] md:text-headline-lg text-white">AITHOS</div>
            <p className="text-on-surface-variant text-xs tracking-widest max-w-[200px] leading-loose opacity-40">
              © 2025 AITHOS PERFORMANCE SYSTEMS. ENGINEERED IN THE VOID.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-8 md:gap-16 font-label-md text-[10px] uppercase tracking-[0.2em] text-white/40">
            <div className="flex flex-col gap-3 md:gap-4">
              <span className="text-white mb-1 md:mb-2 opacity-100">Intelligence</span>
              <a className="hover:text-primary-fixed transition-colors" href="#dashboard">Platform</a>
              <a className="hover:text-primary-fixed transition-colors" href="#methodology">Science</a>
              <a className="hover:text-primary-fixed transition-colors" href="#dashboard">Hardware</a>
            </div>
            <div className="flex flex-col gap-3 md:gap-4">
              <span className="text-white mb-1 md:mb-2 opacity-100">Legal</span>
              <a className="hover:text-primary-fixed transition-colors" href="/privacy">Privacy</a>
              <a className="hover:text-primary-fixed transition-colors" href="/terms">Terms</a>
              <a className="hover:text-primary-fixed transition-colors" href="/privacy">Compliance</a>
            </div>
            <div className="flex flex-col gap-3 md:gap-4">
              <span className="text-white mb-1 md:mb-2 opacity-100">Connect</span>
              <a className="hover:text-primary-fixed transition-colors" href="/coaches">Support</a>
              <a className="hover:text-primary-fixed transition-colors" href="#dashboard">Terminal</a>
              <a className="hover:text-primary-fixed transition-colors" href="/coaches">Careers</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
