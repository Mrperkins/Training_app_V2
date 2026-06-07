/**
 * client/src/pages/affiliate-program.tsx
 *
 * Page: Affiliate Program. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";

const useInView = (threshold = 0.1) => {
  const ref = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) setVis(true); }, { threshold });
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return [ref, vis] as const;
};

const Reveal = ({ children, delay = 0, sx = {} }: { children: React.ReactNode; delay?: number; sx?: React.CSSProperties }) => {
  const [ref, vis] = useInView();
  return (
    <div ref={ref} style={{
      opacity: vis ? 1 : 0,
      transform: vis ? "translateY(0)" : "translateY(24px)",
      transition: `opacity .75s ${delay}s cubic-bezier(.4,0,.2,1), transform .75s ${delay}s cubic-bezier(.4,0,.2,1)`,
      ...sx,
    }}>{children}</div>
  );
};

const Ic = ({ d, w = 16, h = 16, col = "#fff", sw = 1.6, fill = "none" }: { d: string; w?: number; h?: number; col?: string; sw?: number; fill?: string }) => (
  <svg width={w} height={h} viewBox="0 0 24 24" fill={fill} stroke={col}
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round"
    style={{ display: "block", flexShrink: 0 }}>
    <path d={d} />
  </svg>
);

const BOLT = "M13 2L4.5 13H11L9 22L19.5 9H13Z";
const CHK  = "M20 6L9 17l-5-5";
const CHEVL = "M15 18l-6-6 6-6";

export default function AffiliateProgramPage() {
  const [, setLocation] = useLocation();
  const [affName, setAffName]       = useState("");
  const [affEmail, setAffEmail]     = useState("");
  const [affPassword, setAffPassword] = useState("");
  const [affHow, setAffHow]         = useState("");
  const [affDone, setAffDone]       = useState(false);
  const [affBusy, setAffBusy]       = useState(false);
  const [affError, setAffError]     = useState<string | null>(null);

  const submitAffiliateSignup = async () => {
    setAffError(null);
    if (!affName.trim()) { setAffError("Please enter your name."); return; }
    if (!affEmail.trim()) { setAffError("Please enter your email."); return; }
    if (affPassword.length < 8) { setAffError("Password must be at least 8 characters."); return; }
    setAffBusy(true);
    try {
      const res = await fetch("/api/affiliate/signup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: affName.trim(),
          email: affEmail.trim(),
          password: affPassword,
          pitch: affHow.trim(),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setAffError(body?.error || "Sign-up failed. Please try again.");
        setAffBusy(false);
        return;
      }
      setAffDone(true);
      // Use a full-page navigation rather than SPA-level wouter routing so
      // the freshly-issued session cookie is attached on the next request
      // and `useAuth` re-fetches `/api/auth/user` from scratch. SPA-level
      // navigation could leave the cached `user=null` value in place,
      // which would bounce the new affiliate back to the landing page.
      setTimeout(() => { window.location.href = "/affiliate"; }, 700);
    } catch (e: any) {
      setAffError(e?.message || "Sign-up failed. Please try again.");
      setAffBusy(false);
    }
  };

  useEffect(() => {
    document.title = "Affiliate Program — Aithos AI";
    window.scrollTo(0, 0);
  }, []);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=DM+Sans:wght@300;400;500;600;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        html{scroll-behavior:smooth;overflow-x:hidden}
        body{background:#000;color:#fff;font-family:'DM Sans',sans-serif;overflow-x:hidden}
        ::-webkit-scrollbar{width:0;height:0}
        a{text-decoration:none;color:inherit}
        button{cursor:pointer;font-family:'DM Sans',sans-serif;transition:opacity .12s}
        button:active{opacity:.7}
        input,textarea{font-family:'DM Sans',sans-serif;box-sizing:border-box}
        input::placeholder,textarea::placeholder{color:#222}
        .avt{background:linear-gradient(135deg,#C8FF00 0%,#A0D000 50%,#C8FF00 100%);background-size:200%;-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;animation:ags 5s ease infinite}
        @keyframes ags{0%,100%{background-position:0%}50%{background-position:100%}}
        @keyframes afadeUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}
        @keyframes aglow{0%,100%{box-shadow:0 0 14px rgba(200,255,0,.1)}50%{box-shadow:0 0 28px rgba(200,255,0,.24)}}
        .avb{animation:aglow 3s ease-in-out infinite}
        .avb:hover{opacity:.88;transform:translateY(-1px);transition:all .2s}
        .ach:hover{border-color:rgba(255,255,255,.12)!important;transition:border-color .2s}

        /* Mobile responsive */
        @media (max-width: 640px) {
          .aff-steps-grid { grid-template-columns: 1fr !important; }
          .aff-earn-grid  { grid-template-columns: 1fr !important; }
          .aff-stats-strip { flex-direction: column !important; }
          .aff-stats-strip > div { border-right: none !important; border-bottom: 1px solid rgba(200,255,0,0.08) !important; }
          .aff-stats-strip > div:last-child { border-bottom: none !important; }
        }
      `}</style>

      {/* NAV */}
      <nav style={{ position: "sticky", top: 0, zIndex: 100, height: 56, background: "rgba(0,0,0,0.94)", backdropFilter: "blur(24px) saturate(180%)", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 24px", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <button
              onClick={() => setLocation("/")}
              style={{ background: "none", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 7, padding: "6px 12px", color: "rgba(255,255,255,0.44)", fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}
            >
              <Ic d={CHEVL} w={12} h={12} col="rgba(255,255,255,0.44)" sw={1.8} />
              Back
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 26, height: 26, borderRadius: 5, background: "#C8FF00", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Ic d={BOLT} w={13} h={13} col="#000" fill="#000" sw={0} />
              </div>
              <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 15, fontWeight: 700, letterSpacing: 3 }}>Aithos.Fit</span>
              <span style={{ color: "#282828", fontSize: 11, letterSpacing: 1 }}>AFFILIATE</span>
            </div>
          </div>
          <button
            onClick={() => document.getElementById("aff-apply")?.scrollIntoView({ behavior: "smooth" })}
            className="avb"
            style={{ background: "#C8FF00", border: "none", borderRadius: 7, padding: "7px 16px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 1 }}
          >
            APPLY FREE
          </button>
        </div>
      </nav>

      {/* HERO */}
      <section style={{ position: "relative", padding: "100px 28px 80px", textAlign: "center", overflow: "hidden", background: "linear-gradient(180deg,#000,#030200)" }}>
        <div style={{ position: "absolute", top: "40%", left: "50%", transform: "translateX(-50%)", width: 700, height: 300, background: "radial-gradient(ellipse,rgba(200,255,0,0.06),transparent 70%)", pointerEvents: "none" }} />
        <div style={{ position: "relative", zIndex: 1, maxWidth: 680, margin: "0 auto", animation: "afadeUp .7s cubic-bezier(.4,0,.2,1)" }}>
          <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(48px,10vw,88px)", fontWeight: 700, letterSpacing: -2, lineHeight: 0.88, color: "#fff", marginBottom: 18 }}>
            REFER ONCE.<br /><span className="avt">EARN FOREVER.</span>
          </h1>
          <p style={{ color: "rgba(255,255,255,0.38)", fontSize: "clamp(14px,2vw,17px)", lineHeight: 1.7, maxWidth: 480, margin: "0 auto 30px" }}>
            30% recurring commission on every subscription — for the full life of their account. No minimums. No caps. Free to join.
          </p>
          <button
            onClick={() => document.getElementById("aff-apply")?.scrollIntoView({ behavior: "smooth" })}
            className="avb"
            style={{ background: "#C8FF00", border: "none", borderRadius: 8, padding: "13px 30px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700, letterSpacing: 1.5, display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            <Ic d={BOLT} w={13} h={13} col="#000" fill="#000" sw={0} />
            START EARNING — IT'S FREE
          </button>
        </div>
      </section>

      {/* STATS STRIP */}
      <section style={{ borderTop: "1px solid rgba(255,255,255,0.05)", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div className="aff-stats-strip" style={{ maxWidth: 800, margin: "0 auto", display: "flex" }}>
          {[["30%", "Starting commission"], ["40%", "Elite tier rate"], ["$0", "To join"], ["1st", "Monthly payout day"]].map(([v, l], i) => (
            <div key={l} style={{ flex: 1, textAlign: "center", padding: "26px 16px", borderRight: i < 3 ? "1px solid rgba(200,255,0,0.08)" : "none" }}>
              <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 36, fontWeight: 700, color: "#C8FF00", lineHeight: 1 }}>{v}</div>
              <div style={{ color: "rgba(255,255,255,0.26)", fontSize: 12, marginTop: 5, lineHeight: 1.35 }}>{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section style={{ padding: "80px 28px", borderBottom: "1px solid rgba(255,255,255,0.05)", background: "linear-gradient(180deg,#000,#040200)" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 48 }}>
              <div style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>How It Works</div>
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(28px,5vw,52px)", fontWeight: 700, letterSpacing: -1, lineHeight: 0.92 }}>
                Four steps from application<br /><span className="avt">to payout.</span>
              </h2>
            </div>
          </Reveal>
          <div className="aff-steps-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 6 }}>
            {[
              { n: "01", col: "#C8FF00", title: "Sign up in 2 minutes", sub: "Free. No follower minimum. No prior requirements.", points: ["Fill out the short form with your name, email, and a password. Takes 2 minutes.", "Auto-approved on submit — fitness professionals, coaches, content creators, and gym owners are all welcome.", "Your unique affiliate link and dashboard are live the moment you submit. No waiting period."] },
              { n: "02", col: "#00E87A", title: "Get your unique link", sub: "Tracked at the account level, for life.", points: ["Your link is voltai.app/ref/YOUR-CODE. Every click, signup, and subscription through that link is permanently attributed to you.", "Attribution window is 90 days. Click today, subscribe in three months — you still earn. No exceptions.", "The link covers all plans: Starter, Professional, Elite, and self-directed athlete subscriptions."] },
              { n: "03", col: "#3388FF", title: "Share on any platform", sub: "Your audience, your way.", points: ["Instagram bio, YouTube description, podcast show notes, email lists, LinkedIn — wherever your audience lives.", "We provide pre-made social assets, product screenshots, and a copy kit in your dashboard. You're not starting from blank.", "Aithos.Fit converts well with personal trainers, gym owners, fitness influencers, EMS professionals, and serious recreational athletes."] },
              { n: "04", col: "#AA66FF", title: "Get paid on the 1st", sub: "Recurring. Automatic. No threshold.", points: ["Commissions are calculated on the 1st of each month and paid via Stripe within 3 business days. Zero minimum payout threshold.", "You earn as long as the subscriber stays active. A Professional trainer at $99/month earns you $29.70 every month — forever.", "Tier upgrades apply retroactively. Hit Gold (20 active) and your rate jumps to 35% across every existing subscriber instantly."] },
            ].map((s, i) => (
              <Reveal key={i} delay={i * 0.06}>
                <div className="ach" style={{ background: "#080808", border: "1px solid rgba(255,255,255,0.055)", borderRadius: i === 0 ? "12px 3px 3px 3px" : i === 1 ? "3px 12px 3px 3px" : i === 2 ? "3px 3px 3px 12px" : "3px 3px 12px 3px", padding: "26px 24px", height: "100%", position: "relative", overflow: "hidden" }}>
                  <div style={{ position: "absolute", top: 10, right: 14, fontFamily: "'Rajdhani',sans-serif", fontSize: 52, fontWeight: 700, color: "rgba(255,255,255,0.022)", lineHeight: 1 }}>{s.n}</div>
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: s.col, boxShadow: `0 0 9px ${s.col}`, marginBottom: 12 }} />
                  <div style={{ color: "#fff", fontSize: 17, fontWeight: 700, marginBottom: 4 }}>{s.title}</div>
                  <div style={{ color: s.col, fontSize: 12, fontWeight: 600, marginBottom: 14 }}>{s.sub}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                    {s.points.map((p, pi) => (
                      <div key={pi} style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
                        <div style={{ width: 4, height: 4, borderRadius: "50%", background: s.col, flexShrink: 0, marginTop: 6, opacity: .65 }} />
                        <p style={{ color: "rgba(255,255,255,0.36)", fontSize: 13, lineHeight: 1.6, margin: 0 }}>{p}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* COMMISSION TIERS */}
      <section style={{ padding: "80px 28px", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ maxWidth: 740, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 36 }}>
              <div style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", marginBottom: 12 }}>Commission Tiers</div>
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(28px,5vw,48px)", fontWeight: 700, letterSpacing: -0.5, lineHeight: 0.95 }}>
                The more you refer,<br /><span className="avt">the more you earn.</span>
              </h2>
            </div>
          </Reveal>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {[
              { tier: "Bronze", threshold: "Starting point",       rate: "25%", col: "#CD7F32", desc: "All new affiliates start here. Earn immediately on your first referral." },
              { tier: "Silver", threshold: "5+ active referrals",  rate: "30%", col: "#B8B8B8", desc: "Five active subscribers after first billing cycle. Upgrade is automatic." },
              { tier: "Gold",   threshold: "20+ active referrals", rate: "35%", col: "#FFD700", desc: "Twenty active subscribers. A Professional trainer earns you $34.65/month forever." },
              { tier: "Elite",  threshold: "50+ active referrals", rate: "40%", col: "#C8FF00", desc: "Tier upgrades apply retroactively across all existing subscribers instantly." },
            ].map((t, i, a) => (
              <Reveal key={t.tier} delay={i * 0.07}>
                <div style={{ display: "flex", gap: 16, alignItems: "center", background: "#080808", border: "1px solid rgba(255,255,255,0.055)", borderRadius: i === 0 ? "8px 8px 3px 3px" : i === a.length - 1 ? "3px 3px 8px 8px" : "3px", padding: "18px 20px" }}>
                  <div style={{ width: 2.5, height: 34, borderRadius: 2, background: t.col, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 3 }}>
                      <span style={{ color: "#fff", fontSize: 15, fontWeight: 700 }}>{t.tier}</span>
                      <span style={{ color: "rgba(255,255,255,0.26)", fontSize: 12 }}>{t.threshold}</span>
                    </div>
                    <div style={{ color: "rgba(255,255,255,0.32)", fontSize: 13, lineHeight: 1.45 }}>{t.desc}</div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, color: t.col, lineHeight: 1 }}>{t.rate}</div>
                    <div style={{ color: "rgba(255,255,255,0.18)", fontSize: 10, marginTop: 1 }}>recurring</div>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* EARNINGS EXAMPLE */}
      <section style={{ padding: "80px 28px", borderBottom: "1px solid rgba(255,255,255,0.05)", background: "linear-gradient(180deg,#000,#030200)" }}>
        <div style={{ maxWidth: 740, margin: "0 auto" }}>
          <Reveal>
            <div style={{ background: "rgba(200,255,0,0.03)", border: "1px solid rgba(200,255,0,0.09)", borderRadius: 13, overflow: "hidden" }}>
              <div style={{ height: 1.5, background: "linear-gradient(90deg,transparent,#C8FF00,transparent)" }} />
              <div style={{ padding: "28px" }}>
                <div style={{ color: "#C8FF00", fontSize: 9.5, fontWeight: 700, letterSpacing: 2.5, textTransform: "uppercase", marginBottom: 8 }}>Earnings Example</div>
                <h3 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(20px,3.5vw,28px)", fontWeight: 700, color: "#fff", marginBottom: 18, lineHeight: 1 }}>What does 20 referrals look like?</h3>
                <div className="aff-earn-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 14 }}>
                  {[
                    { label: "10 Starter trainers", calc: "10 × $49 × 30%",  mo: "$147",    yr: "$1,764" },
                    { label: "8 Pro trainers",       calc: "8 × $99 × 30%",   mo: "$237.60", yr: "$2,851" },
                    { label: "2 Elite trainers",     calc: "2 × $199 × 30%",  mo: "$119.40", yr: "$1,433" },
                  ].map(e => (
                    <div key={e.label} style={{ background: "#0A0A0A", border: "1px solid #181818", borderRadius: 7, padding: "14px 12px" }}>
                      <div style={{ color: "rgba(255,255,255,0.28)", fontSize: 10, marginBottom: 4, lineHeight: 1.3 }}>{e.label}</div>
                      <div style={{ color: "rgba(255,255,255,0.14)", fontSize: 9, marginBottom: 6, fontFamily: "'Courier New',monospace" }}>{e.calc}</div>
                      <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700, color: "#C8FF00", lineHeight: 1 }}>{e.mo}<span style={{ color: "rgba(255,255,255,0.18)", fontSize: 10 }}>/mo</span></div>
                      <div style={{ color: "rgba(255,255,255,0.25)", fontSize: 10, marginTop: 3 }}>{e.yr}/yr</div>
                    </div>
                  ))}
                </div>
                <div style={{ padding: "14px 16px", background: "rgba(200,255,0,0.05)", border: "1px solid rgba(200,255,0,0.1)", borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ color: "rgba(255,255,255,0.36)", fontSize: 13, marginBottom: 1 }}>Combined at Silver tier (30%)</div>
                    <div style={{ color: "rgba(255,255,255,0.2)", fontSize: 11 }}>Upgrade to Gold and earn 5% more — retroactively</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 32, fontWeight: 700, color: "#C8FF00", lineHeight: 1 }}>$504</div>
                    <div style={{ color: "rgba(255,255,255,0.28)", fontSize: 11 }}>per month</div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* APPLICATION FORM */}
      <section id="aff-apply" style={{ padding: "80px 28px 100px", background: "linear-gradient(180deg,#000,#030200)" }}>
        <div style={{ maxWidth: 560, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 36 }}>
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: "clamp(30px,5vw,52px)", fontWeight: 700, letterSpacing: -0.5, lineHeight: 0.95, marginBottom: 10 }}>
                Join the program.<br /><span className="avt">Start earning today.</span>
              </h2>
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>Free to join. Stripe payouts on the 1st. Zero minimums.</p>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div style={{ background: "rgba(200,255,0,0.03)", border: "1px solid rgba(200,255,0,0.12)", borderRadius: 13, overflow: "hidden" }}>
              <div style={{ height: 1.5, background: "linear-gradient(90deg,transparent,#C8FF00,transparent)" }} />
              <div style={{ padding: "30px 26px" }}>
                {!affDone ? (
                  <>
                    <div style={{ color: "#C8FF00", fontSize: 9.5, fontWeight: 700, letterSpacing: 2.5, textTransform: "uppercase", marginBottom: 5 }}>Create your affiliate account</div>
                    <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#fff", lineHeight: 1, marginBottom: 5 }}>Free to join. Paid monthly.</div>
                    <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, marginBottom: 20 }}>Your dashboard, share link, and payout setup are ready the moment you submit.</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
                      <input
                        data-testid="input-aff-name"
                        placeholder="Full name"
                        value={affName}
                        onChange={e => setAffName(e.target.value)}
                        style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 7, padding: "12px 14px", color: "#fff", fontSize: 13, outline: "none" }}
                      />
                      <input
                        data-testid="input-aff-email"
                        type="email"
                        placeholder="Email address"
                        value={affEmail}
                        onChange={e => setAffEmail(e.target.value)}
                        autoComplete="email"
                        style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 7, padding: "12px 14px", color: "#fff", fontSize: 13, outline: "none" }}
                      />
                      <input
                        data-testid="input-aff-password"
                        type="password"
                        placeholder="Choose a password (8+ characters)"
                        value={affPassword}
                        onChange={e => setAffPassword(e.target.value)}
                        autoComplete="new-password"
                        style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 7, padding: "12px 14px", color: "#fff", fontSize: 13, outline: "none" }}
                      />
                      <textarea
                        data-testid="input-aff-how"
                        placeholder="How will you promote Aithos.Fit? Social media, podcast, personal training clients, email list... (optional)"
                        rows={4}
                        value={affHow}
                        onChange={e => setAffHow(e.target.value)}
                        style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 7, padding: "12px 14px", color: "#fff", fontSize: 13, outline: "none", resize: "none" }}
                      />
                    </div>
                    {affError && (
                      <div
                        data-testid="text-aff-error"
                        style={{
                          background: "rgba(255,77,77,0.08)",
                          border: "1px solid rgba(255,77,77,0.28)",
                          borderRadius: 7,
                          padding: "10px 12px",
                          color: "#FF8A8A",
                          fontSize: 12.5,
                          marginBottom: 12,
                        }}
                      >
                        {affError}
                      </div>
                    )}
                    <button
                      data-testid="button-aff-submit"
                      className="avb"
                      disabled={affBusy}
                      onClick={submitAffiliateSignup}
                      style={{
                        width: "100%",
                        background: affBusy ? "rgba(200,255,0,0.5)" : "#C8FF00",
                        border: "none",
                        borderRadius: 7,
                        padding: "13px 0",
                        color: "#000",
                        fontFamily: "'Rajdhani',sans-serif",
                        fontSize: 13,
                        fontWeight: 700,
                        letterSpacing: 1.5,
                        marginBottom: 10,
                        cursor: affBusy ? "not-allowed" : "pointer",
                      }}
                    >
                      {affBusy ? "CREATING ACCOUNT…" : "CREATE AFFILIATE ACCOUNT"}
                    </button>
                    <div style={{ color: "rgba(255,255,255,0.32)", fontSize: 11, textAlign: "center" }}>
                      Already have an account?{" "}
                      <span
                        data-testid="link-aff-existing-login"
                        onClick={() => setLocation("/login-choice")}
                        style={{ color: "#C8FF00", cursor: "pointer", textDecoration: "underline" }}
                      >
                        Sign in
                      </span>{" "}
                      — the affiliate dashboard is open to every member.
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: "center", padding: "16px 0" }} data-testid="card-aff-success">
                    <div style={{ width: 52, height: 52, borderRadius: "50%", background: "rgba(0,232,122,0.09)", border: "2px solid rgba(0,232,122,0.22)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                      <Ic d={CHK} w={22} h={22} col="#00E87A" sw={2.5} />
                    </div>
                    <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, color: "#fff", marginBottom: 8 }}>You're in.</div>
                    <div style={{ color: "rgba(255,255,255,0.36)", fontSize: 14, lineHeight: 1.6, marginBottom: 20 }}>
                      Opening your dashboard for <strong style={{ color: "#fff" }}>{affEmail}</strong>…
                    </div>
                    <button
                      data-testid="button-aff-go-to-dashboard"
                      className="avb"
                      onClick={() => { window.location.href = "/affiliate"; }}
                      style={{ background: "#C8FF00", border: "none", borderRadius: 7, padding: "12px 24px", color: "#000", fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 1.5 }}
                    >
                      OPEN DASHBOARD
                    </button>
                  </div>
                )}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: "1px solid rgba(255,255,255,0.05)", padding: "24px 28px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 20, height: 20, borderRadius: 4, background: "#C8FF00", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Ic d={BOLT} w={10} h={10} col="#000" fill="#000" sw={0} />
            </div>
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 12, fontWeight: 700, letterSpacing: 3 }}>Aithos AI</span>
          </div>
          <div style={{ color: "rgba(255,255,255,0.14)", fontSize: 12 }}>© 2026 Aithos AI. All rights reserved.</div>
        </div>
      </footer>
    </>
  );
}
