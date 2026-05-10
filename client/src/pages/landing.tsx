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

export default function Landing() {
  const goAthlete = () => { window.location.href = "/api/auth/google?intent=athlete"; };
  const goCoach   = () => { window.location.href = "/api/auth/google?intent=coach"; };
  const goLogin   = () => { window.location.href = "/api/auth/google"; };

  return (
    <div className="bg-[#050505] text-[#f0f0f0] font-body-md overflow-x-hidden selection:bg-primary-fixed selection:text-on-primary-fixed">

      {/* ── TopAppBar ─────────────────────────────────────────────────── */}
      <header className="bg-[#050505]/90 backdrop-blur-xl fixed w-full top-0 z-50 border-b border-white/5">
        <div className="flex justify-between items-center w-full px-6 md:px-12 py-5 max-w-[1280px] mx-auto">
          <div className="text-3xl font-stats-number tracking-tighter text-white">AITHOS</div>
          <nav className="hidden md:flex gap-10 items-center">
            <a className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors" href="#athlete">Athletes</a>
            <a className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors" href="#coach">Coaches</a>
            <a className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors" href="#dashboard">Intelligence</a>
            <a className="font-label-md text-label-md uppercase text-primary-fixed border-b border-primary-fixed/30 pb-0.5" href="#methodology">Methodology</a>
          </nav>
          <div className="flex gap-6 items-center">
            <button
              onClick={goLogin}
              className="font-label-md text-label-md uppercase text-on-surface-variant hover:text-white transition-colors"
            >
              Login
            </button>
            <button
              onClick={goLogin}
              className="bg-primary-fixed text-on-primary-fixed px-8 py-2.5 font-label-md text-label-md uppercase hover:bg-white transition-all"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* ── Split-Screen Hero ──────────────────────────────────────────── */}
      <section className="relative min-h-screen flex flex-col md:flex-row overflow-hidden border-b border-white/5">
        {/* Vertical divider (desktop only) */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/10 z-10 hidden md:block" />

        {/* Athlete Side */}
        <div
          id="athlete"
          className="relative flex-1 group cursor-pointer overflow-hidden flex flex-col justify-center items-center px-12 pt-32 pb-16 bg-black athlete-glow-panel"
          onClick={goAthlete}
        >
          <div className="absolute inset-0 opacity-40 transition-opacity duration-700 group-hover:opacity-60">
            <img
              className="w-full h-full object-cover grayscale brightness-50"
              alt="High-performance athlete"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuDQDyzNge6oibVTwJfIpVhJP8bzCJzNBkYFit8hvGVi8pUDZptIcrW6DDsWGECRe47C3xm2gbjuwZwMPzXkwhSBrkp0cimWoZf8vqOIk4Sa-HtPVTeSwc4BZ_Se9OWqzli6v-F65QN1Gg4OGOuQN3DZPNoIWrX2KQ3t4Ro1tZ-2eBvxXEUy9Oxlmx2cXKnQx7Znr8xVAAbFcTq8PDWYu-aqPT_MEnFBeBF3fOL5bZt0eKq30Gnj5GkykitaR8vBRBNu9DBpurKLkFI"
            />
          </div>
          <div className="relative z-20 text-center space-y-6">
            <span className="font-label-md text-label-md text-primary-fixed uppercase tracking-[0.3em]">Proprietary Training</span>
            <h1 className="font-display-lg text-display-lg text-white leading-none uppercase">TRAIN<br/>SMARTER.</h1>
            <p className="max-w-xs mx-auto font-body-md text-on-surface-variant leading-relaxed opacity-80">
              AI-driven programming for the modern high-performance athlete.
            </p>
            <div className="pt-6">
              <button
                onClick={(e) => { e.stopPropagation(); goAthlete(); }}
                className="aithos-athlete-glow border border-primary-fixed text-primary-fixed px-12 py-4 font-label-md text-label-md uppercase hover:bg-primary-fixed hover:text-black transition-all duration-500"
              >
                Enter Portal
              </button>
            </div>
          </div>
        </div>

        {/* Coach Side */}
        <div
          id="coach"
          className="relative flex-1 group cursor-pointer overflow-hidden flex flex-col justify-center items-center px-12 pt-32 pb-16 bg-black"
          onClick={goCoach}
        >
          <div className="absolute inset-0 opacity-40 transition-opacity duration-700 group-hover:opacity-60">
            <img
              className="w-full h-full object-cover grayscale brightness-50"
              alt="Performance coach"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuAnynUxvoMMeTlNy1fcOHhHFGHt6rOgXL4p_ms16zUO9xXdsQI7hJdOJFargcPIWobxng1yarW7tJhGURfcqxGst0cKMqAYaamgWeTmJBE_1I1ClPUFoosJ5jorCdzIagw1BLDc5Wzddu9PhvZHhA-eXCquKUQglOjRACsh-hGBR386QXcN01hhfaz5Wz_g53sTWDJ6j7rf4JD2sdEQtffrAkHQmFNY8w7xVjanYKAzZgFkrgh5mLVoHb91eVs6qHbO72Zbo0D8DRA"
            />
          </div>
          <div className="relative z-20 text-center space-y-6">
            <span className="font-label-md text-label-md text-secondary-fixed-dim uppercase tracking-[0.3em]">Roster Intelligence</span>
            <h1 className="font-display-lg text-display-lg text-white leading-none uppercase">COACH<br/>BETTER.</h1>
            <p className="max-w-xs mx-auto font-body-md text-on-surface-variant leading-relaxed opacity-80">
              Scalable data architectures for elite coaching organizations.
            </p>
            <div className="pt-6">
              <button
                onClick={(e) => { e.stopPropagation(); goCoach(); }}
                className="aithos-coach-glow border border-secondary-fixed-dim text-secondary-fixed-dim px-12 py-4 font-label-md text-label-md uppercase hover:bg-secondary-fixed-dim hover:text-black transition-all duration-500"
              >
                Partner Access
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Social Proof ──────────────────────────────────────────────── */}
      <section className="py-16 bg-black overflow-hidden">
        <div className="max-w-[1280px] mx-auto px-6 md:px-12 flex flex-wrap justify-between items-center gap-12">
          <span className="font-label-md text-label-md uppercase text-white/30">System Integration Partnerships</span>
          <div className="flex flex-wrap gap-16 items-center opacity-40">
            <div className="text-2xl font-stats-number tracking-tighter text-white">APEX PERF</div>
            <div className="text-2xl font-stats-number tracking-tighter text-white">IRON LABS</div>
            <div className="text-2xl font-stats-number tracking-tighter text-white">ELITE S&amp;C</div>
            <div className="text-2xl font-stats-number tracking-tighter text-white">PRO TOTAL</div>
          </div>
        </div>
      </section>

      {/* ── Dashboard Analytics Section ───────────────────────────────── */}
      <section id="dashboard" className="py-32 bg-black px-6 md:px-12">
        <div className="max-w-[1280px] mx-auto">
          <div className="grid lg:grid-cols-12 gap-20 items-center">

            {/* Left copy */}
            <div className="lg:col-span-4 space-y-10">
              <div className="space-y-4">
                <span className="font-label-md text-label-md text-primary-fixed uppercase tracking-widest">Analytics Infrastructure</span>
                <h2 className="font-headline-lg text-headline-lg text-white">QUANTIFY<br/>PRECISION.</h2>
              </div>
              <p className="font-body-lg text-body-lg text-on-surface-variant/80 max-w-sm">
                Aggregating physiological telemetry into actionable intelligence. The single source of truth for human performance.
              </p>
              <div className="space-y-6">
                <div className="flex items-center gap-6 p-6 border border-white/5 bg-surface-container-low/50 hover:bg-white/5 transition-colors">
                  <span className="material-symbols-outlined text-primary-fixed" style={{fontSize: '24px'}}>monitoring</span>
                  <div>
                    <h4 className="font-title-lg text-white text-base">VBT Core</h4>
                    <p className="text-on-surface-variant text-sm mt-1">Sub-millisecond velocity tracking.</p>
                  </div>
                </div>
                <div className="flex items-center gap-6 p-6 border border-white/5 bg-surface-container-low/50 hover:bg-white/5 transition-colors">
                  <span className="material-symbols-outlined text-secondary-fixed-dim" style={{fontSize: '24px'}}>analytics</span>
                  <div>
                    <h4 className="font-title-lg text-white text-base">Bio-Readiness</h4>
                    <p className="text-on-surface-variant text-sm mt-1">HRV-based CNS recovery metrics.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Dashboard mockup */}
            <div className="lg:col-span-8">
              <div className="bg-black border border-white/10 p-1 rounded-sm shadow-[0_0_50px_rgba(0,0,0,1)]">
                <div className="bg-surface-container-high/20 p-8 border border-white/5">
                  {/* Header row */}
                  <div className="flex justify-between items-center mb-10 border-b border-white/5 pb-6">
                    <div className="flex items-center gap-5">
                      <div className="w-12 h-12 bg-primary-fixed text-black flex items-center justify-center font-bold">AJ</div>
                      <div>
                        <div className="font-title-lg text-white text-lg">Alex Johnson</div>
                        <div className="text-xs uppercase tracking-widest text-on-surface-variant mt-0.5">Tier 1 Performance Profile</div>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <span className="bg-white/5 px-4 py-1.5 font-label-md text-[10px] text-white/50 border border-white/5">CYCLE 12</span>
                      <span className="bg-primary-fixed/10 text-primary-fixed px-4 py-1.5 font-label-md text-[10px] border border-primary-fixed/20">READY</span>
                    </div>
                  </div>

                  {/* Metric cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                    <div className="p-5 border border-white/5 bg-black/40 hover:border-primary-fixed/40 transition-all duration-500">
                      <div className="text-white/40 font-label-md text-[10px] mb-4">FORCE OUTPUT (N)</div>
                      <div className="font-stats-number text-4xl text-white">942</div>
                      <div className="mt-6 h-0.5 w-full bg-white/5">
                        <div className="h-full bg-primary-fixed w-[85%]" />
                      </div>
                      <div className="mt-3 text-right text-primary-fixed font-label-md text-[10px]">+12.4% PEAK</div>
                    </div>
                    <div className="p-5 border border-white/5 bg-black/40 hover:border-secondary-fixed-dim/40 transition-all duration-500">
                      <div className="text-white/40 font-label-md text-[10px] mb-4">RECOVERY INDEX</div>
                      <div className="font-stats-number text-4xl text-secondary-fixed-dim">88<span className="text-base ml-1">%</span></div>
                      <div className="mt-6 flex gap-1.5">
                        {[1,2,3,4].map(i => <div key={i} className="h-4 flex-1 bg-secondary-fixed-dim" />)}
                        <div className="h-4 flex-1 bg-white/5" />
                      </div>
                    </div>
                    <div className="p-5 border border-white/5 bg-black/40">
                      <div className="text-white/40 font-label-md text-[10px] mb-4">LIVE HEART RATE</div>
                      <div className="font-stats-number text-4xl text-white">164<span className="text-base ml-1 font-body-md text-white/30">BPM</span></div>
                      <div className="mt-6 flex items-end gap-1 h-6">
                        {[30, 60, 40, 90, 70].map((h, i) => (
                          <div key={i} className="bg-primary-fixed w-full" style={{height: `${h}%`, opacity: h < 90 ? 0.5 + (h/200) : 1}} />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Chart */}
                  <div className="p-6 border border-white/5 bg-black/40">
                    <div className="flex justify-between items-center mb-8">
                      <div className="font-label-md text-[10px] text-white/50 tracking-widest uppercase">Cumulative Training Load</div>
                      <div className="flex gap-4 text-[9px] font-label-md uppercase tracking-tighter opacity-60">
                        <span className="flex items-center gap-1.5"><div className="w-1.5 h-1.5 bg-primary-fixed" /> Load</span>
                        <span className="flex items-center gap-1.5"><div className="w-1.5 h-1.5 bg-secondary-fixed-dim" /> Capacity</span>
                      </div>
                    </div>
                    <div className="h-40 w-full flex items-end justify-between px-2 gap-4">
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
      <section id="methodology" className="py-32 bg-black border-y border-white/5">
        <div className="max-w-[1280px] mx-auto px-6 md:px-12">
          <div className="mb-20 space-y-4">
            <span className="font-label-md text-label-md text-white/30 uppercase tracking-[0.3em]">System Pillars</span>
            <h2 className="font-headline-lg text-headline-lg text-white">TECHNICAL INFRASTRUCTURE.</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {/* Large feature */}
            <div className="md:col-span-2 md:row-span-2 bg-surface-container border border-white/5 p-12 flex flex-col justify-between group hover:border-white/20 transition-all duration-500">
              <div>
                <span className="material-symbols-outlined text-primary-fixed mb-10 block" style={{fontSize: '36px'}}>neurology</span>
                <h3 className="font-headline-md text-headline-md text-white mb-6 uppercase">Neural Programming</h3>
                <p className="font-body-lg text-on-surface-variant/70 max-w-md leading-relaxed">
                  Dynamic algorithmic adaptation. Every stimulus is calculated based on instantaneous physiological output and long-term neural fatigue models.
                </p>
              </div>
              <div className="mt-16 relative overflow-hidden h-56 bg-black/50">
                <img
                  className="absolute inset-0 w-full h-full object-cover grayscale opacity-30 group-hover:opacity-60 group-hover:scale-105 transition-all duration-1000"
                  alt="Watch interface"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuCC-hlhahQdGquj1RX1Ko3ve7NYcbmgEH9chhb_G6RmPBdqGypBncmNHiHZjuKBbXhScdB7an0wFsklidiB9wG8aiPsENVXe9c0WiJuUejKJt8dfw3lsXT0dxyl8d7XKcy2a4UvIeBiFrYwXWh8Jo65Vcprjs23Cx-ur6cF7k0DOfdE3TgATDT547M1PE1AON1UtN1uA24KCCDOKO5E-FCWpK1Q2NdR4yXGx9sNxpI2V35Cpt6CrVdZSK3GWwJxUxDydI8rvBeuRRk"
                />
              </div>
            </div>
            <div className="md:col-span-2 bg-surface-container border border-white/5 p-10 flex flex-col justify-center group hover:border-white/20 transition-all duration-500">
              <span className="material-symbols-outlined text-secondary-fixed-dim mb-6 block" style={{fontSize: '28px'}}>monitor_heart</span>
              <h3 className="font-title-lg text-white mb-3 uppercase text-base">Precision Recovery</h3>
              <p className="font-body-md text-on-surface-variant/60">Automated workload modulation based on heart-rate variability and sleep architectures.</p>
            </div>
            <div className="bg-surface-container border border-white/5 p-10 group hover:border-white/20 transition-all duration-500">
              <span className="material-symbols-outlined text-primary-fixed mb-6 block" style={{fontSize: '24px'}}>speed</span>
              <h3 className="font-title-lg text-white mb-2 uppercase text-base">Velocity Lab</h3>
              <p className="font-body-md text-on-surface-variant/60">Real-time force-velocity profile analysis.</p>
            </div>
            <div className="bg-surface-container border border-white/5 p-10 group hover:border-white/20 transition-all duration-500">
              <span className="material-symbols-outlined text-secondary-fixed-dim mb-6 block" style={{fontSize: '24px'}}>groups_3</span>
              <h3 className="font-title-lg text-white mb-2 uppercase text-base">Fleet Management</h3>
              <p className="font-body-md text-on-surface-variant/60">Unified telemetry for elite sports organizations.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section className="py-32 bg-[#050505] px-6 md:px-12">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-20 space-y-4">
            <span className="font-label-md text-label-md text-white/30 uppercase tracking-[0.3em]">Information Matrix</span>
            <h2 className="font-headline-md text-headline-md text-white uppercase">Frequently Asked</h2>
          </div>
          <div className="space-y-4">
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
              <details key={q} className="group border-b border-white/5 pb-6">
                <summary className="flex justify-between items-center cursor-pointer list-none py-4 text-white hover:text-primary-fixed transition-colors">
                  <span className="font-title-lg text-lg uppercase">{q}</span>
                  <span className="material-symbols-outlined transition-transform group-open:rotate-180">expand_more</span>
                </summary>
                <p className="text-on-surface-variant/80 font-body-md leading-relaxed pt-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing ───────────────────────────────────────────────────── */}
      <section className="py-32 bg-black border-t border-white/5 px-6 md:px-12">
        <div className="max-w-[1280px] mx-auto">
          <div className="text-center mb-24 space-y-4">
            <span className="font-label-md text-label-md text-primary-fixed uppercase tracking-widest">Investment Architecture</span>
            <h2 className="font-headline-lg text-headline-lg text-white uppercase">PRECISION PRICING.</h2>
          </div>
          <div className="grid md:grid-cols-2 gap-10">
            {/* Athlete plan */}
            <div className="bg-surface-container border border-white/5 p-12 flex flex-col justify-between group hover:border-primary-fixed/30 transition-all duration-700">
              <div>
                <div className="flex justify-between items-start mb-12">
                  <div>
                    <div className="inline-block bg-primary-fixed/10 text-primary-fixed text-[10px] font-label-md px-4 py-1.5 rounded-full mb-6 border border-primary-fixed/20">14-DAY FREE TRIAL</div>
                    <h3 className="font-headline-md text-headline-md text-white mb-2 uppercase">Individual</h3>
                    <p className="text-on-surface-variant/60 text-sm">Autonomous performance intelligence.</p>
                  </div>
                  <div className="text-right">
                    <div className="font-stats-number text-5xl text-primary-fixed">$39<span className="text-sm font-label-md text-white/30 ml-1">/MO</span></div>
                  </div>
                </div>
                <ul className="space-y-6 mb-16">
                  {["AI-Neural Programming Module", "Core VBT Real-time Tracking", "Single-user Bio-telemetry Dashboard"].map(f => (
                    <li key={f} className="flex items-center gap-4 text-white/60 text-sm">
                      <span className="material-symbols-outlined text-primary-fixed" style={{fontSize: '18px'}}>check</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={goAthlete}
                className="aithos-athlete-glow w-full border border-primary-fixed text-primary-fixed py-5 font-label-md text-label-md uppercase hover:bg-primary-fixed hover:text-black transition-all"
              >
                Initiate Trial
              </button>
            </div>

            {/* Coach plan */}
            <div className="bg-surface-container border border-white/5 p-12 flex flex-col justify-between group hover:border-secondary-fixed-dim/30 transition-all duration-700">
              <div>
                <div className="flex justify-between items-start mb-12">
                  <div>
                    <div className="inline-block bg-secondary-fixed-dim/10 text-secondary-fixed-dim text-[10px] font-label-md px-4 py-1.5 rounded-full mb-6 border border-secondary-fixed-dim/20">ENTERPRISE READY</div>
                    <h3 className="font-headline-md text-headline-md text-white mb-2 uppercase">Elite Fleet</h3>
                    <p className="text-on-surface-variant/60 text-sm">High-density organizational systems.</p>
                  </div>
                  <div className="text-right">
                    <div className="font-stats-number text-5xl text-secondary-fixed-dim">$299<span className="text-sm font-label-md text-white/30 ml-1">/MO</span></div>
                  </div>
                </div>
                <ul className="space-y-6 mb-16">
                  {["Roster-wide Analytics & Reporting", "Multi-user Management Protocol", "Dedicated Architecture Support"].map(f => (
                    <li key={f} className="flex items-center gap-4 text-white/60 text-sm">
                      <span className="material-symbols-outlined text-secondary-fixed-dim" style={{fontSize: '18px'}}>check</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={goCoach}
                className="aithos-coach-glow w-full border border-secondary-fixed-dim text-secondary-fixed-dim py-5 font-label-md text-label-md uppercase hover:bg-secondary-fixed-dim hover:text-black transition-all"
              >
                Deploy System
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ────────────────────────────────────────────────────── */}
      <footer className="bg-black border-t border-white/5 py-20">
        <div className="flex flex-col md:flex-row justify-between items-start w-full px-6 md:px-12 max-w-[1280px] mx-auto gap-12">
          <div className="space-y-6">
            <div className="font-headline-lg text-headline-lg text-white">AITHOS</div>
            <p className="text-on-surface-variant text-xs tracking-widest max-w-[200px] leading-loose opacity-40">
              © 2025 AITHOS PERFORMANCE SYSTEMS. ENGINEERED IN THE VOID.
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-16 font-label-md text-[10px] uppercase tracking-[0.2em] text-white/40">
            <div className="flex flex-col gap-4">
              <span className="text-white mb-2 opacity-100">Intelligence</span>
              <a className="hover:text-primary-fixed transition-colors" href="#dashboard">Platform</a>
              <a className="hover:text-primary-fixed transition-colors" href="#methodology">Science</a>
              <a className="hover:text-primary-fixed transition-colors" href="#">Hardware</a>
            </div>
            <div className="flex flex-col gap-4">
              <span className="text-white mb-2 opacity-100">Legal</span>
              <a className="hover:text-primary-fixed transition-colors" href="#">Privacy</a>
              <a className="hover:text-primary-fixed transition-colors" href="#">Terms</a>
              <a className="hover:text-primary-fixed transition-colors" href="#">Compliance</a>
            </div>
            <div className="flex flex-col gap-4">
              <span className="text-white mb-2 opacity-100">Connect</span>
              <a className="hover:text-primary-fixed transition-colors" href="#">Support</a>
              <a className="hover:text-primary-fixed transition-colors" href="#">Terminal</a>
              <a className="hover:text-primary-fixed transition-colors" href="#">Careers</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
