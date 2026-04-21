import { Dumbbell, Users, ChevronRight, BarChart3, Video, Briefcase, Brain } from "lucide-react";
import { C, Ic, Label, tint } from "@/lib/volt";

export default function LoginChoice() {
  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif", display: "flex", flexDirection: "column" }}>
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${C.seam}` }}>
        <a href="/" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: C.volt, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ic n="bolt" sz={16} col={C.ink} />
          </div>
          <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, letterSpacing: "0.12em", color: C.t1 }}>VOLT</span>
        </a>
        <a href="/" style={{ fontSize: 12, color: C.t3, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>
          Back
        </a>
      </nav>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 16px" }}>
        <div style={{ width: "100%", maxWidth: 520 }}>
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <Label color={C.volt} style={{ marginBottom: 12 }}>Choose your path</Label>
            <h1 style={{
              fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
              fontSize: 32, letterSpacing: "-0.01em", color: C.t1, marginBottom: 8,
              textTransform: "uppercase",
            }}>
              How are you using VOLT?
            </h1>
            <p style={{ color: C.t3, fontSize: 14 }}>
              Choose your experience to get started.
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {[
              {
                href: "/api/login?intent=athlete",
                testid: "link-login-athlete",
                icon: Dumbbell,
                title: "I'm an Athlete",
                description: "Track your workouts, follow training programs, and get AI-powered coaching to hit your goals.",
                accent: C.volt,
                tags: [
                  { icon: Video, label: "AI Form Coach" },
                  { icon: BarChart3, label: "Progress Tracking" },
                  { icon: Brain, label: "Smart Programs" },
                ],
              },
              {
                href: "/api/login?intent=coach",
                testid: "link-login-coach",
                icon: Briefcase,
                title: "I'm a Coach / Trainer",
                description: "Manage your clients, assign programs, and get AI-generated performance insights for everyone you train.",
                accent: C.orchid,
                tags: [
                  { icon: Users, label: "Client Management" },
                  { icon: BarChart3, label: "AI Reports" },
                  { icon: Briefcase, label: "White-Label" },
                ],
              },
            ].map((opt) => (
              <a
                key={opt.testid}
                href={opt.href}
                data-testid={opt.testid}
                style={{
                  display: "block",
                  background: C.ink2,
                  border: `1px solid ${C.seam}`,
                  borderLeft: `3px solid ${opt.accent}`,
                  borderRadius: 12,
                  padding: 22,
                }}
                className="hover-elevate active-elevate-2"
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
                  <div style={{
                    width: 48, height: 48, borderRadius: 10,
                    background: tint(opt.accent, 12),
                    border: `1px solid ${tint(opt.accent, 28)}`,
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    <opt.icon style={{ width: 22, height: 22, strokeWidth: 1.6, color: opt.accent }} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                      <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, color: C.t1, textTransform: "uppercase", letterSpacing: "0.01em" }}>{opt.title}</h2>
                      <ChevronRight style={{ width: 18, height: 18, strokeWidth: 1.6, color: C.t4 }} />
                    </div>
                    <p style={{ fontSize: 13, color: C.t3, lineHeight: 1.55, marginBottom: 14 }}>
                      {opt.description}
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {opt.tags.map(({ icon: Icon, label }) => (
                        <span key={label} style={{
                          display: "inline-flex", alignItems: "center", gap: 6,
                          fontSize: 11, color: C.t3,
                          background: C.ink3, border: `1px solid ${C.seam}`,
                          borderRadius: 6, padding: "4px 10px",
                          letterSpacing: "0.04em",
                        }}>
                          <Icon style={{ width: 11, height: 11, strokeWidth: 1.6 }} />
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </a>
            ))}
          </div>

          <p style={{ textAlign: "center", fontSize: 12, color: C.t4, marginTop: 32 }}>
            Already have an account? Your role is saved — just sign in and you'll land in the right place.
          </p>
        </div>
      </div>

      <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "20px 16px", textAlign: "center" }}>
        <p style={{ fontSize: 12, color: C.t5 }}>
          &copy; {new Date().getFullYear()} VOLT. All rights reserved.{" "}
          <a href="/privacy" style={{ color: C.t4 }}>Privacy</a>
          {" · "}
          <a href="/terms" style={{ color: C.t4 }}>Terms</a>
        </p>
      </footer>
    </div>
  );
}
