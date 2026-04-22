import { useState, type CSSProperties } from "react";
import { Link, useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Dumbbell, Heart, Activity, Target, Flame, Users, Mail, ArrowRight, Check, Menu, X } from "lucide-react";
import { C, Ic, tint } from "@/lib/volt";
import { ATHLETE_TIERS, COACH_TIERS, type AthleteTierId, type CoachTierId } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PhoneCarousel } from "./PhoneCarousel";
import { ProgressScreen, WorkoutScreen, TrainerScreen } from "./PhoneScreens";
import { PhoneFrame } from "./PhoneFrame";

const display: CSSProperties = {
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "-0.01em",
};

const ctaPrimaryStyle: CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "12px 20px",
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

const ctaGhostStyle: CSSProperties = {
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

const sectionStyle: CSSProperties = { padding: "80px 16px" };
const containerStyle: CSSProperties = { maxWidth: 1152, margin: "0 auto" };

export const PENDING_PLAN_KEY = "volt_pending_checkout";

// ── NAV ──────────────────────────────────────────────────────────────
export function LandingNav() {
  const [open, setOpen] = useState(false);
  const navLinks: Array<{ href: string; label: string; testId: string }> = [
    { href: "#features", label: "Features", testId: "link-nav-features" },
    { href: "#pathways", label: "Pathways", testId: "link-nav-pathways" },
    { href: "#pricing", label: "Pricing", testId: "link-nav-pricing" },
    { href: "#affiliate", label: "Affiliate", testId: "link-nav-affiliate" },
  ];
  return (
    <nav
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 50,
        background: tint(C.ink, 88),
        backdropFilter: "blur(12px)",
        borderBottom: `1px solid ${C.seam}`,
      }}
    >
      <div
        style={{
          ...containerStyle,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 16px",
          gap: 12,
        }}
      >
        <Link href="/" data-testid="link-nav-home">
          <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: C.volt,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ic n="bolt" sz={16} col={C.ink} />
            </div>
            <span style={{ ...display, fontSize: 20, letterSpacing: "0.12em", color: C.t1 }}>VOLT</span>
          </div>
        </Link>

        {/* Desktop nav */}
        <div className="hidden md:flex" style={{ alignItems: "center", gap: 18 }}>
          {navLinks.map((l) => (
            <a
              key={l.testId}
              href={l.href}
              data-testid={l.testId}
              style={{ fontSize: 12, color: C.t2, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}
            >
              {l.label}
            </a>
          ))}
        </div>

        <div className="hidden md:flex" style={{ alignItems: "center", gap: 8 }}>
          <Link href="/login-choice" data-testid="button-login-nav">
            <button style={{ ...ctaGhostStyle, padding: "8px 14px", fontSize: 12 }}>Log In</button>
          </Link>
          <Link href="/login-choice" data-testid="button-signup-nav">
            <button style={{ ...ctaPrimaryStyle, padding: "8px 14px", fontSize: 12 }}>
              Start Free
              <ArrowRight style={{ width: 12, height: 12 }} />
            </button>
          </Link>
        </div>

        <button
          className="md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu"
          data-testid="button-nav-menu"
          style={{
            background: "transparent",
            border: `1px solid ${C.seam}`,
            color: C.t1,
            borderRadius: 8,
            padding: 8,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {open ? <X style={{ width: 18, height: 18 }} /> : <Menu style={{ width: 18, height: 18 }} />}
        </button>
      </div>
      {open && (
        <div
          className="md:hidden"
          style={{
            borderTop: `1px solid ${C.seam}`,
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            background: C.ink,
          }}
        >
          {navLinks.map((l) => (
            <a
              key={l.testId}
              href={l.href}
              onClick={() => setOpen(false)}
              data-testid={`${l.testId}-mobile`}
              style={{ fontSize: 14, color: C.t2, fontWeight: 600, padding: "8px 0" }}
            >
              {l.label}
            </a>
          ))}
          <Link href="/login-choice" data-testid="button-login-nav-mobile">
            <button style={{ ...ctaGhostStyle, width: "100%", justifyContent: "center" }} onClick={() => setOpen(false)}>
              Log In
            </button>
          </Link>
          <Link href="/login-choice" data-testid="button-signup-nav-mobile">
            <button
              style={{ ...ctaPrimaryStyle, width: "100%", justifyContent: "center" }}
              onClick={() => setOpen(false)}
            >
              Start Free
            </button>
          </Link>
        </div>
      )}
    </nav>
  );
}

// ── HERO ─────────────────────────────────────────────────────────────
export function HeroSection() {
  const scrollToFeatures = () => {
    document.getElementById("features")?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <section
      style={{
        position: "relative",
        paddingTop: 120,
        paddingBottom: 64,
        background: `radial-gradient(ellipse at 80% -20%, ${tint(C.volt, 12)} 0%, transparent 55%), ${C.ink}`,
      }}
    >
      <div
        style={{
          ...containerStyle,
          display: "grid",
          gap: 48,
          padding: "0 16px",
          gridTemplateColumns: "minmax(0, 1fr)",
        }}
        className="md:grid-cols-2 md:items-center"
      >
        <div style={{ maxWidth: 560 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              background: tint(C.volt, 10),
              borderRadius: 999,
              padding: "6px 14px",
              marginBottom: 20,
              fontSize: 11,
              border: `1px solid ${tint(C.volt, 24)}`,
            }}
            data-testid="badge-hero"
          >
            <Ic n="bolt" sz={12} col={C.volt} />
            <span style={{ color: C.volt, letterSpacing: "0.12em", textTransform: "uppercase", fontWeight: 700 }}>
              AI-Powered Training
            </span>
          </div>
          <h1
            style={{
              ...display,
              fontSize: "clamp(40px, 7vw, 72px)",
              lineHeight: 1.0,
              color: C.t1,
              marginBottom: 18,
            }}
            data-testid="text-hero-title"
          >
            Train with
            <br />
            <span style={{ color: C.volt }}>Intelligence.</span>
          </h1>
          <p
            style={{ fontSize: "clamp(15px, 1.8vw, 18px)", color: C.t3, marginBottom: 28, lineHeight: 1.55 }}
            data-testid="text-hero-subtitle"
          >
            Adaptive workouts, real-time form analysis, and a coach command center built around your roster — for athletes
            and trainers who want results, not guesswork.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <Link href="/login-choice" data-testid="button-hero-start">
              <button style={{ ...ctaPrimaryStyle, padding: "14px 22px", fontSize: 15 }}>
                Start free trial
                <ArrowRight style={{ width: 16, height: 16 }} />
              </button>
            </Link>
            <button
              style={{ ...ctaGhostStyle, padding: "14px 22px", fontSize: 15 }}
              onClick={scrollToFeatures}
              data-testid="button-hero-watch-demo"
            >
              Watch demo
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 22, fontSize: 11, color: C.t4 }}>
            <span style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 700 }}>No credit card</span>
            <span style={{ width: 4, height: 4, borderRadius: "50%", background: C.t5 }} />
            <span style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 700 }}>14-day trial</span>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <PhoneCarousel />
        </div>
      </div>
    </section>
  );
}

// ── METRICS ──────────────────────────────────────────────────────────
export function MetricsStrip() {
  const items = [
    { num: "240+", label: "Exercises" },
    { num: "6", label: "Pathways" },
    { num: "AI", label: "Form Coach" },
    { num: "14d", label: "Free Trial" },
  ];
  return (
    <section style={{ padding: "32px 16px", borderTop: `1px solid ${C.seam}`, borderBottom: `1px solid ${C.seam}` }}>
      <div
        style={{
          ...containerStyle,
          display: "grid",
          gridTemplateColumns: "repeat(2, 1fr)",
          gap: 18,
        }}
        className="sm:grid-cols-4"
        data-testid="metrics-strip"
      >
        {items.map((it) => (
          <div key={it.label} style={{ textAlign: "center" }}>
            <div style={{ ...display, fontSize: "clamp(24px, 4vw, 36px)", color: C.volt }}>{it.num}</div>
            <div style={{ fontSize: 10, letterSpacing: "0.16em", textTransform: "uppercase", color: C.t4, fontWeight: 700, marginTop: 4 }}>
              {it.label}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── FEATURES ─────────────────────────────────────────────────────────
function FeatureBlock({
  testId,
  eyebrow,
  title,
  body,
  bullets,
  Screen,
  reverse,
  accent,
}: {
  testId: string;
  eyebrow: string;
  title: string;
  body: string;
  bullets: string[];
  Screen: () => JSX.Element;
  reverse?: boolean;
  accent: string;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: 36,
        alignItems: "center",
      }}
      className="md:grid-cols-2"
      data-testid={testId}
    >
      <div style={{ display: "flex", justifyContent: "center", order: reverse ? 2 : 1 }} className={reverse ? "md:order-2" : "md:order-1"}>
        <PhoneFrame label={title}>
          <Screen />
        </PhoneFrame>
      </div>
      <div style={{ order: reverse ? 1 : 2 }} className={reverse ? "md:order-1" : "md:order-2"}>
        <div
          style={{
            display: "inline-block",
            fontSize: 10,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            color: accent,
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          {eyebrow}
        </div>
        <h3 style={{ ...display, fontSize: "clamp(26px, 3.6vw, 36px)", color: C.t1, marginBottom: 12 }}>{title}</h3>
        <p style={{ color: C.t3, fontSize: 15, lineHeight: 1.6, marginBottom: 16 }}>{body}</p>
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {bullets.map((b) => (
            <li key={b} style={{ display: "flex", alignItems: "flex-start", gap: 10, color: C.t2, fontSize: 14 }}>
              <Check style={{ width: 16, height: 16, color: accent, flexShrink: 0, marginTop: 2 }} />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function FeaturesSection() {
  return (
    <section id="features" style={sectionStyle}>
      <div style={containerStyle}>
        <div style={{ textAlign: "center", marginBottom: 56 }}>
          <div style={{ fontSize: 10, letterSpacing: "0.18em", textTransform: "uppercase", color: C.volt, fontWeight: 700, marginBottom: 12 }}>
            Capabilities
          </div>
          <h2 style={{ ...display, fontSize: "clamp(28px, 4vw, 44px)", color: C.t1, marginBottom: 12 }}>
            Everything to level up
          </h2>
          <p style={{ color: C.t3, fontSize: 15, maxWidth: 560, margin: "0 auto" }}>
            Built for serious lifters and the trainers who guide them.
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 96 }}>
          <FeatureBlock
            testId="feature-progress"
            eyebrow="Track"
            title="Deep Analytics"
            body="Volume, strength curves, weekly grades and personal records — every set you log compounds into a sharper picture of your progress."
            bullets={["Auto e1RM tracking", "Muscle-group balance", "Streaks and PR alerts"]}
            Screen={ProgressScreen}
            accent={C.volt}
          />
          <FeatureBlock
            testId="feature-workout"
            eyebrow="Lift"
            title="Smart Progressive Overload"
            body="Set targets adapt to your last session and reported RPE. Plateaus get flagged, deloads get suggested, rest timers run themselves."
            bullets={["RPE-driven weight suggestions", "Adaptive deloads", "Hands-free rest timer"]}
            Screen={WorkoutScreen}
            reverse
            accent={C.amber}
          />
          <FeatureBlock
            testId="feature-trainer"
            eyebrow="Coach"
            title="A Command Center for Trainers"
            body="See every client's week at a glance — alerts for adherence drops, AI-generated reports, broadcast messaging, and a real revenue dashboard."
            bullets={["Roster heatmap & risk alerts", "AI-generated weekly reports", "Stripe billing for your roster"]}
            Screen={TrainerScreen}
            accent={C.orchid}
          />
        </div>
      </div>
    </section>
  );
}

// ── PATHWAYS ─────────────────────────────────────────────────────────
export function PathwaysSection() {
  const items = [
    { icon: Dumbbell, name: "Hypertrophy", body: "Add lean mass with RPE-driven volume.", color: C.volt },
    { icon: Flame, name: "Fat Loss", body: "Cut calories, keep strength.", color: C.amber },
    { icon: Target, name: "Powerlifting", body: "Squat, bench, deadlift — peaked.", color: C.crimson },
    { icon: Heart, name: "Postpartum", body: "Pelvic floor & gradual return-to-lift.", color: C.orchid },
    { icon: Activity, name: "Rehab", body: "Joint-friendly programming with pathway swaps.", color: C.sapphire },
    { icon: Users, name: "Wedding", body: "Sharp, time-boxed cuts with mood support.", color: C.emerald },
  ];
  return (
    <section id="pathways" style={{ ...sectionStyle, borderTop: `1px solid ${C.seam}` }}>
      <div style={containerStyle}>
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <div style={{ fontSize: 10, letterSpacing: "0.18em", textTransform: "uppercase", color: C.volt, fontWeight: 700, marginBottom: 12 }}>
            Pathways
          </div>
          <h2 style={{ ...display, fontSize: "clamp(28px, 4vw, 44px)", color: C.t1, marginBottom: 12 }}>
            Pick your path
          </h2>
          <p style={{ color: C.t3, fontSize: 15, maxWidth: 560, margin: "0 auto" }}>
            Every pathway adapts the program, nutrition targets, and supplement protocol — modifiable by you or your trainer.
          </p>
        </div>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          style={{ gap: 14 }}
          data-testid="pathways-grid"
        >
          {items.map((p) => (
            <div
              key={p.name}
              data-testid={`card-pathway-${p.name.toLowerCase().replace(/\s/g, "-")}`}
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderRadius: 12,
                padding: 20,
                borderLeft: `3px solid ${p.color}`,
              }}
              className="hover-elevate"
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: tint(p.color, 12),
                  border: `1px solid ${tint(p.color, 28)}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 12,
                }}
              >
                <p.icon style={{ width: 18, height: 18, color: p.color }} />
              </div>
              <h3 style={{ ...display, fontSize: 18, color: C.t1, marginBottom: 6 }}>{p.name}</h3>
              <p style={{ fontSize: 13, color: C.t3, lineHeight: 1.55 }}>{p.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── QUOTE ────────────────────────────────────────────────────────────
export function QuoteBanner() {
  return (
    <section
      style={{
        padding: "64px 16px",
        background: tint(C.volt, 6),
        borderTop: `1px solid ${C.seam}`,
        borderBottom: `1px solid ${C.seam}`,
      }}
    >
      <div style={{ ...containerStyle, textAlign: "center" }}>
        <p
          style={{
            ...display,
            fontSize: "clamp(20px, 3vw, 28px)",
            color: C.t1,
            lineHeight: 1.35,
            maxWidth: 760,
            margin: "0 auto",
          }}
          data-testid="text-quote"
        >
          “VOLT replaced four spreadsheets, three apps, and an entire group text — my roster has never been tighter.”
        </p>
        <div style={{ marginTop: 18, fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: C.t4, fontWeight: 700 }}>
          Marcus J. — Head Coach, Iron Studio
        </div>
      </div>
    </section>
  );
}

// ── PRICING ──────────────────────────────────────────────────────────
function isPopular(t: object): boolean {
  return "popular" in t && (t as { popular?: boolean }).popular === true;
}

function priceLabel(cents: number | null | undefined, suffix: string): string {
  if (cents == null) return "—";
  if (cents === 0) return "Free";
  const dollars = cents / 100;
  return `$${dollars % 1 === 0 ? dollars.toFixed(0) : dollars.toFixed(2)}${suffix}`;
}

export function PricingSection() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [busy, setBusy] = useState<string | null>(null);

  const startAthlete = async (tier: AthleteTierId) => {
    if (!user) {
      try {
        localStorage.setItem(
          PENDING_PLAN_KEY,
          JSON.stringify({ kind: "athlete", tier, interval }),
        );
      } catch {}
      navigate(`/login-choice?plan=athlete&tier=${tier}&interval=${interval}`);
      return;
    }
    if (tier === "free") {
      navigate("/");
      return;
    }
    setBusy(`a-${tier}`);
    try {
      const res = await apiRequest("POST", "/api/subscription/checkout", { tier, interval });
      const data = await res.json();
      if (data?.url) window.location.href = data.url;
      else throw new Error(data?.message || "Checkout unavailable");
    } catch (e: any) {
      toast({ title: "Couldn't start checkout", description: e?.message ?? "Try again", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const startCoach = async (tierId: CoachTierId) => {
    if (!user) {
      try {
        localStorage.setItem(
          PENDING_PLAN_KEY,
          JSON.stringify({ kind: "coach", tierId, interval }),
        );
      } catch {}
      navigate(`/login-choice?plan=coach&tier=${tierId}&interval=${interval}`);
      return;
    }
    setBusy(`c-${tierId}`);
    try {
      const res = await apiRequest("POST", "/api/coach/billing/checkout", { tierId, interval });
      const data = await res.json();
      if (data?.url) window.location.href = data.url;
      else throw new Error(data?.message || "Checkout unavailable");
    } catch (e: any) {
      toast({ title: "Couldn't start checkout", description: e?.message ?? "Try again", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section id="pricing" style={sectionStyle}>
      <div style={containerStyle}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div style={{ fontSize: 10, letterSpacing: "0.18em", textTransform: "uppercase", color: C.volt, fontWeight: 700, marginBottom: 12 }}>
            Pricing
          </div>
          <h2 style={{ ...display, fontSize: "clamp(28px, 4vw, 44px)", color: C.t1 }}>Simple, honest pricing</h2>
          <p style={{ color: C.t3, fontSize: 15, marginTop: 10 }}>Switch any time. Cancel any time.</p>
        </div>

        <Tabs defaultValue="athlete" className="w-full">
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
            <TabsList data-testid="tabs-pricing-role">
              <TabsTrigger value="athlete" data-testid="tab-pricing-athlete">For Athletes</TabsTrigger>
              <TabsTrigger value="trainer" data-testid="tab-pricing-trainer">For Trainers</TabsTrigger>
            </TabsList>
          </div>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 28 }}>
            <div style={{ display: "inline-flex", border: `1px solid ${C.seam}`, borderRadius: 999, padding: 4, gap: 4 }}>
              {(["month", "year"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setInterval(v)}
                  data-testid={`button-billing-${v}`}
                  style={{
                    background: interval === v ? C.volt : "transparent",
                    color: interval === v ? C.ink : C.t3,
                    border: "none",
                    padding: "6px 14px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    cursor: "pointer",
                  }}
                >
                  {v === "month" ? "Monthly" : "Yearly · save"}
                </button>
              ))}
            </div>
          </div>

          <TabsContent value="athlete">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5" style={{ gap: 14 }}>
              {ATHLETE_TIERS.map((t) => {
                const cents = t.id === "lifetime" ? t.lifetimeCents : interval === "month" ? t.monthlyCents : t.yearlyCents;
                const suffix = t.id === "lifetime" ? "" : interval === "month" ? "/mo" : "/yr";
                const popular = isPopular(t);
                return (
                  <PricingCard
                    key={t.id}
                    name={t.name}
                    blurb={t.blurb}
                    price={priceLabel(cents, suffix)}
                    popular={!!popular}
                    onClick={() => startAthlete(t.id)}
                    loading={busy === `a-${t.id}`}
                    cta={t.id === "free" ? "Start free" : t.id === "lifetime" ? "Buy lifetime" : "Start trial"}
                    testId={`button-checkout-athlete-${t.id}`}
                  />
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="trainer">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" style={{ gap: 14 }}>
              {COACH_TIERS.map((t) => {
                const cents = interval === "month" ? t.monthlyCents : t.yearlyCents;
                const suffix = interval === "month" ? "/mo" : "/yr";
                const popular = isPopular(t);
                return (
                  <PricingCard
                    key={t.id}
                    name={t.name}
                    blurb={t.blurb}
                    price={priceLabel(cents, suffix)}
                    popular={!!popular}
                    onClick={() => startCoach(t.id)}
                    loading={busy === `c-${t.id}`}
                    cta="Start trial"
                    testId={`button-checkout-coach-${t.id}`}
                  />
                );
              })}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </section>
  );
}

function PricingCard({
  name,
  blurb,
  price,
  popular,
  onClick,
  loading,
  cta,
  testId,
}: {
  name: string;
  blurb: string;
  price: string;
  popular: boolean;
  onClick: () => void;
  loading: boolean;
  cta: string;
  testId: string;
}) {
  return (
    <div
      style={{
        background: C.ink2,
        border: `1px solid ${popular ? tint(C.volt, 50) : C.seam}`,
        borderRadius: 12,
        padding: 22,
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
      data-testid={`card-pricing-${name.toLowerCase()}`}
    >
      {popular && (
        <div
          style={{
            position: "absolute",
            top: -10,
            right: 14,
            background: C.volt,
            color: C.ink,
            fontSize: 9,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            fontWeight: 700,
            padding: "3px 8px",
            borderRadius: 999,
          }}
        >
          Popular
        </div>
      )}
      <div>
        <div style={{ ...display, fontSize: 18, color: C.t1 }}>{name}</div>
        <div style={{ ...display, fontSize: 28, color: C.volt, marginTop: 6 }}>{price}</div>
      </div>
      <p style={{ fontSize: 13, color: C.t3, lineHeight: 1.55, flex: 1 }}>{blurb}</p>
      <Button onClick={onClick} disabled={loading} data-testid={testId} className="w-full">
        {loading ? "Working…" : cta}
      </Button>
    </div>
  );
}

// ── AFFILIATE ────────────────────────────────────────────────────────
const PENDING_AFFILIATE_KEY = "volt_pending_affiliate";

type AffiliateApplication = { name: string; email: string; pitch: string };

export function AffiliateSection() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pitch, setPitch] = useState("");
  const [submitted, setSubmitted] = useState<"connected" | "saved" | null>(null);

  // Logged-in flow → Task #65 affiliate signup (Stripe Connect onboarding).
  const connectMut = useMutation<{ url?: string; error?: string }, Error, AffiliateApplication>({
    mutationFn: async (app) => {
      // Capture lightweight application metadata (name + pitch) alongside the
      // affiliate enrollment so the team has context on who applied.
      try {
        await apiRequest("POST", "/api/leads", {
          email: app.email,
          source: "affiliate",
          meta: { name: app.name, pitch: app.pitch },
        });
      } catch {
        // Non-fatal: enrollment is the primary action.
      }
      const res = await apiRequest("POST", "/api/affiliate/connect", {});
      return res.json();
    },
    onSuccess: (data) => {
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      setSubmitted("connected");
    },
    onError: (e) => {
      toast({ title: "Couldn't enroll", description: e.message, variant: "destructive" });
    },
  });

  // Logged-out flow → save lead and route to login; resumes after sign-in.
  const leadMut = useMutation<{ ok?: boolean }, Error, AffiliateApplication>({
    mutationFn: async (app) => {
      const res = await apiRequest("POST", "/api/leads", {
        email: app.email,
        source: "affiliate",
        meta: { name: app.name, pitch: app.pitch },
      });
      return res.json();
    },
    onSuccess: (_d, app) => {
      try {
        localStorage.setItem(PENDING_AFFILIATE_KEY, JSON.stringify(app));
      } catch {}
      setSubmitted("saved");
    },
    onError: (e) => {
      toast({ title: "Couldn't submit", description: e.message, variant: "destructive" });
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes("@") || name.trim().length < 2) {
      toast({ title: "Add your name and a valid email", variant: "destructive" });
      return;
    }
    const app: AffiliateApplication = { name: name.trim(), email: email.trim(), pitch: pitch.trim() };
    if (user) connectMut.mutate(app);
    else leadMut.mutate(app);
  };

  const isPending = connectMut.isPending || leadMut.isPending;

  return (
    <section id="affiliate" style={{ ...sectionStyle, borderTop: `1px solid ${C.seam}` }}>
      <div
        style={{
          ...containerStyle,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          gap: 36,
          alignItems: "center",
        }}
        className="md:grid-cols-2"
      >
        <div>
          <div style={{ fontSize: 10, letterSpacing: "0.18em", textTransform: "uppercase", color: C.volt, fontWeight: 700, marginBottom: 12 }}>
            Affiliate Program
          </div>
          <h2 style={{ ...display, fontSize: "clamp(26px, 3.6vw, 38px)", color: C.t1, marginBottom: 14 }}>
            Earn for every lifter you bring on
          </h2>
          <p style={{ color: C.t3, fontSize: 15, lineHeight: 1.6, marginBottom: 16 }}>
            Recurring revenue on every paid subscriber you refer. Tiered commissions. Real-time dashboard. 60-day cookie.
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {[
              "Recurring commission for the lifetime of the subscription",
              "Tiered rates that grow with your roster",
              "Live dashboard, transparent attribution, monthly payouts",
            ].map((b) => (
              <li key={b} style={{ display: "flex", alignItems: "flex-start", gap: 10, color: C.t2, fontSize: 14 }}>
                <Check style={{ width: 16, height: 16, color: C.volt, flexShrink: 0, marginTop: 2 }} />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
        <div
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 14,
            padding: 24,
          }}
        >
          {submitted ? (
            <div style={{ textAlign: "center", padding: "16px 0" }} data-testid="affiliate-success">
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  background: tint(C.emerald, 14),
                  border: `1px solid ${tint(C.emerald, 28)}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                }}
              >
                <Check style={{ width: 22, height: 22, color: C.emerald }} />
              </div>
              <h3 style={{ ...display, fontSize: 20, color: C.t1, marginBottom: 6 }}>
                {submitted === "connected" ? "You're enrolled" : "Application received"}
              </h3>
              <p style={{ fontSize: 13, color: C.t3 }}>
                {submitted === "connected"
                  ? "Head to the Affiliate dashboard to grab your link."
                  : "Sign in or create an account to finish enrolling — we'll resume your application."}
              </p>
              {submitted === "connected" ? (
                <Button
                  onClick={() => navigate("/affiliate")}
                  data-testid="button-affiliate-dashboard"
                  className="mt-4"
                >
                  Open dashboard
                </Button>
              ) : (
                <Button
                  onClick={() => navigate("/login-choice?intent=affiliate")}
                  data-testid="button-affiliate-login"
                  className="mt-4"
                >
                  Sign in to finish
                </Button>
              )}
            </div>
          ) : (
            <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="form-affiliate">
              <div>
                <label style={{ fontSize: 11, color: C.t4, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  Name
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  data-testid="input-affiliate-name"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: C.t4, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  Email
                </label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  data-testid="input-affiliate-email"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: C.t4, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  How you'd promote VOLT
                </label>
                <textarea
                  value={pitch}
                  onChange={(e) => setPitch(e.target.value)}
                  placeholder="Audience, channel, content style…"
                  rows={3}
                  data-testid="input-affiliate-pitch"
                  style={{
                    width: "100%",
                    background: C.ink3,
                    color: C.t1,
                    border: `1px solid ${C.seam}`,
                    borderRadius: 8,
                    padding: 10,
                    fontSize: 14,
                    fontFamily: "'DM Sans',sans-serif",
                    resize: "vertical",
                  }}
                />
              </div>
              <Button type="submit" disabled={isPending} data-testid="button-affiliate-submit">
                {isPending ? "Submitting…" : user ? "Enroll as an affiliate" : "Apply to be an affiliate"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

// ── EMAIL CAPTURE ────────────────────────────────────────────────────
export function EmailCaptureSection() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<"new" | "dup" | null>(null);

  const mut = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/leads", { email, source: "landing" });
      return res.json();
    },
    onSuccess: (data: any) => {
      setDone(data?.duplicate ? "dup" : "new");
    },
    onError: (e: Error) => {
      toast({ title: "Couldn't subscribe", description: e.message, variant: "destructive" });
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes("@")) return toast({ title: "Enter a valid email", variant: "destructive" });
    mut.mutate();
  };

  return (
    <section style={{ ...sectionStyle, borderTop: `1px solid ${C.seam}` }}>
      <div style={{ ...containerStyle, textAlign: "center" }}>
        <Mail style={{ width: 32, height: 32, color: C.volt, margin: "0 auto 14px" }} />
        <h2 style={{ ...display, fontSize: "clamp(24px, 3.4vw, 34px)", color: C.t1, marginBottom: 8 }}>
          Get launches & training drops
        </h2>
        <p style={{ color: C.t3, fontSize: 15, marginBottom: 24 }}>One email a month, no spam.</p>
        {done ? (
          <div style={{ color: C.emerald, fontWeight: 700, fontSize: 14 }} data-testid="email-capture-success">
            {done === "dup" ? "You're already on the list." : "Subscribed. Check your inbox."}
          </div>
        ) : (
          <form
            onSubmit={submit}
            style={{ display: "flex", gap: 8, maxWidth: 460, margin: "0 auto", flexWrap: "wrap", justifyContent: "center" }}
            data-testid="form-email-capture"
          >
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              data-testid="input-email-capture"
              required
              style={{ flex: 1, minWidth: 220 }}
            />
            <Button type="submit" disabled={mut.isPending} data-testid="button-email-capture-submit">
              {mut.isPending ? "…" : "Notify me"}
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}

// ── FOOTER ───────────────────────────────────────────────────────────
export function LandingFooter() {
  return (
    <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "32px 16px" }}>
      <div
        style={{
          ...containerStyle,
          display: "flex",
          flexDirection: "column",
          gap: 18,
          alignItems: "center",
        }}
        className="sm:flex-row sm:justify-between"
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: C.volt,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ic n="bolt" sz={12} col={C.ink} />
          </div>
          <span style={{ ...display, fontSize: 16, letterSpacing: "0.12em", color: C.t1 }}>VOLT</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 12, color: C.t4 }}>
          <a href="#pricing" style={{ color: C.t4 }} data-testid="link-footer-pricing">Pricing</a>
          <Link href="/privacy" data-testid="link-footer-privacy"><span style={{ color: C.t4 }}>Privacy</span></Link>
          <Link href="/terms" data-testid="link-footer-terms"><span style={{ color: C.t4 }}>Terms</span></Link>
          <Link href="/login-choice" data-testid="link-footer-login"><span style={{ color: C.t4 }}>Log in</span></Link>
        </div>
        <p style={{ fontSize: 12, color: C.t5 }}>&copy; {new Date().getFullYear()} VOLT</p>
      </div>
    </footer>
  );
}
