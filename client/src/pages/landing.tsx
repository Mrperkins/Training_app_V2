import { Dumbbell, Brain, BarChart3, Video, Shield, ArrowRight, ChevronRight, Users, Briefcase } from "lucide-react";
import { C, Ic, Label, tint } from "@/lib/volt";
import heroImage from "@/assets/images/hero-fitness-new.webp";

const ctaPrimary: React.CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "12px 18px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  fontSize: 14,
  border: "none",
  cursor: "pointer",
};

const ctaGhost: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "11px 18px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  fontSize: 14,
  cursor: "pointer",
};

const ctaOnImage: React.CSSProperties = {
  ...ctaGhost,
  background: tint("#FFFFFF", 8),
  borderColor: tint("#FFFFFF", 28),
  color: "#FFFFFF",
  backdropFilter: "blur(8px)",
};

export default function Landing() {
  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif" }}>
      <nav
        style={{
          position: "fixed", top: 0, left: 0, right: 0, zIndex: 50,
          background: tint(C.ink, 88), backdropFilter: "blur(12px)",
          borderBottom: `1px solid ${C.seam}`,
        }}
      >
        <div style={{ maxWidth: 1152, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: C.volt, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Ic n="bolt" sz={16} col={C.ink} />
            </div>
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, letterSpacing: "0.12em", color: C.t1 }}>VOLT</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <a href="/pricing" data-testid="link-pricing-nav" style={{ ...ctaGhost, padding: "8px 14px", fontSize: 12 }}>Pricing</a>
            <a href="/login-choice" data-testid="button-login-nav" style={{ ...ctaGhost, padding: "8px 14px", fontSize: 12 }}>Log In</a>
            <a href="/login-choice" data-testid="button-signup-nav" style={{ ...ctaPrimary, padding: "8px 14px", fontSize: 12 }}>Get Started</a>
          </div>
        </div>
      </nav>

      <section style={{ position: "relative", minHeight: "85vh", display: "flex", alignItems: "center", overflow: "hidden", paddingTop: 64 }}>
        <div style={{ position: "absolute", inset: 0 }}>
          <img src={heroImage} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <div style={{ position: "absolute", inset: 0, background: "rgba(8,8,8,0.62)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "40%", background: C.ink }} />
        </div>
        <div style={{ position: "relative", zIndex: 10, maxWidth: 1152, margin: "0 auto", padding: "64px 16px", width: "100%" }}>
          <div style={{ maxWidth: 560 }}>
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              background: tint("#FFFFFF", 10), backdropFilter: "blur(8px)",
              borderRadius: 999, padding: "6px 14px", marginBottom: 24,
              fontSize: 12, color: tint("#FFFFFF", 80), border: `1px solid ${tint("#FFFFFF", 14)}`,
            }}>
              <Ic n="bolt" sz={12} col={C.volt} />
              <span style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>AI-Powered Fitness</span>
            </div>
            <h1 style={{
              fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
              fontSize: "clamp(40px, 6vw, 68px)", lineHeight: 1.02, letterSpacing: "-0.02em",
              color: "#FFFFFF", marginBottom: 20, textTransform: "uppercase",
            }}>
              Train Smarter.<br />
              <span style={{ color: C.volt }}>Lift Stronger.</span>
            </h1>
            <p style={{ fontSize: 17, color: tint("#FFFFFF", 72), marginBottom: 32, maxWidth: 460, lineHeight: 1.55 }}>
              Real-time AI form coaching, smart progressive overload, body recomposition tracking, and personalized programs that adapt to you.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <a href="/api/login?intent=athlete" data-testid="button-get-started-hero" style={{ ...ctaPrimary, padding: "14px 22px", fontSize: 15 }}>
                <Dumbbell style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
                I'm an Athlete
                <ArrowRight style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
              </a>
              <a href="/api/login?intent=coach" data-testid="button-coach-login-hero" style={{ ...ctaOnImage, padding: "14px 22px", fontSize: 15 }}>
                <Briefcase style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
                I'm a Coach
              </a>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 22, fontSize: 12, color: tint("#FFFFFF", 50) }}>
              <span style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>No credit card</span>
              <span style={{ width: 4, height: 4, borderRadius: "50%", background: tint("#FFFFFF", 30) }} />
              <span style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>Free forever</span>
            </div>
          </div>
        </div>
      </section>

      <section style={{ padding: "80px 16px" }}>
        <div style={{ maxWidth: 1152, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 56 }}>
            <Label color={C.volt} style={{ marginBottom: 14 }}>Capabilities</Label>
            <h2 style={{
              fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
              fontSize: "clamp(28px, 4vw, 40px)", letterSpacing: "-0.01em",
              color: C.t1, marginBottom: 12, textTransform: "uppercase",
            }}>Everything You Need to Level Up</h2>
            <p style={{ color: C.t3, maxWidth: 460, margin: "0 auto", fontSize: 15 }}>
              Built for serious lifters who want data-driven results without the complexity.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
            {[
              { icon: Video, title: "AI Video Coach", description: "Real-time pose detection analyzes your form rep-by-rep. Get instant AI feedback on your technique.", color: C.sapphire },
              { icon: Brain, title: "Smart Progression", description: "Automatic weight recommendations based on RPE, rep performance, and plateau detection.", color: C.orchid },
              { icon: BarChart3, title: "Deep Analytics", description: "Volume tracking, strength curves, muscle group balance, weekly report cards, and personal records.", color: C.amber },
              { icon: Shield, title: "Recovery Guidance", description: "Daily wellness check-ins that compute a readiness score and adjust your training intensity.", color: C.emerald },
              { icon: Dumbbell, title: "AI Program Generator", description: "Answer a quiz, get a complete custom program generated by GPT-4o tailored to your goals.", color: C.volt },
              { icon: Dumbbell, title: "Body Recomp Quest", description: "Gamified body composition tracking with muscle XP, achievement badges, and AI photo analysis.", color: C.crimson },
            ].map((feature) => (
              <div
                key={feature.title}
                style={{
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderRadius: 12, padding: 22,
                }}
                data-testid={`card-feature-${feature.title.toLowerCase().replace(/\s/g, "-")}`}
              >
                <div style={{
                  width: 40, height: 40, borderRadius: 8,
                  background: tint(feature.color, 12),
                  border: `1px solid ${tint(feature.color, 28)}`,
                  display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16,
                }}>
                  <feature.icon style={{ width: 20, height: 20, strokeWidth: 1.6, color: feature.color }} />
                </div>
                <h3 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, color: C.t1, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.01em" }}>{feature.title}</h3>
                <p style={{ fontSize: 14, color: C.t3, lineHeight: 1.55 }}>{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: "64px 16px", borderTop: `1px solid ${C.seam}` }}>
        <div style={{ maxWidth: 1152, margin: "0 auto", textAlign: "center" }}>
          <h2 style={{
            fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
            fontSize: "clamp(24px, 3.5vw, 36px)", letterSpacing: "-0.01em",
            color: C.t1, marginBottom: 12, textTransform: "uppercase",
          }}>Ready to Transform Your Training?</h2>
          <p style={{ color: C.t3, marginBottom: 32, maxWidth: 460, margin: "0 auto 32px", fontSize: 15 }}>
            Join VOLT — whether you're here to train or to coach.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
            <a href="/api/login?intent=athlete" data-testid="button-cta-athlete" style={{ ...ctaPrimary, padding: "14px 22px", fontSize: 15 }}>
              <Dumbbell style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
              Start Training Free
              <ChevronRight style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
            </a>
            <a href="/api/login?intent=coach" data-testid="button-cta-coach" style={{ ...ctaGhost, padding: "14px 22px", fontSize: 15 }}>
              <Users style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
              Coach Platform
              <ChevronRight style={{ width: 16, height: 16, strokeWidth: 1.6 }} />
            </a>
          </div>
        </div>
      </section>

      <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "32px 16px" }}>
        <div style={{ maxWidth: 1152, margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: C.volt, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Ic n="bolt" sz={12} col={C.ink} />
            </div>
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 16, letterSpacing: "0.12em", color: C.t1 }}>VOLT</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 12, color: C.t4 }}>
            <a href="/pricing" style={{ color: C.t4 }}>Pricing</a>
            <a href="/privacy" style={{ color: C.t4 }}>Privacy</a>
            <a href="/terms" style={{ color: C.t4 }}>Terms</a>
          </div>
          <p style={{ fontSize: 12, color: C.t5 }}>
            &copy; {new Date().getFullYear()} VOLT. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
