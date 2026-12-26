/**
 * client/src/pages/pricing.tsx
 *
 * Public + in-app pricing. Same dark editorial language as the landing page
 * (landing-aithos.tsx): near-black, hairline rules, uppercase grotesque,
 * mono kickers. Prices come from the same numbers the server bills
 * (shared/schema.ts ATHLETE_TIERS / COACH_TIERS, shared/ai-metering.ts).
 */

import { track } from "@/lib/monitor";
import { AI_ALLOWANCES } from "@shared/ai-metering";
import { COACH_TIERS } from "@shared/schema";
import { useState, type CSSProperties, type ReactNode, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription, type AthleteTier } from "@/hooks/use-subscription";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useLocation } from "wouter";

type Interval = "month" | "year";

const C = {
  bg: "#06060A", bg2: "#0A0B0F", surf: "#101117", surf2: "#16171E",
  line: "rgba(255,255,255,0.085)", hair: "rgba(255,255,255,0.18)",
  t1: "#F4F5F7", t2: "#9A9EA7", t3: "#8C8F95", t4: "#86888D",
  green: "#82C79A", amber: "#CFA866",
};
const FF = {
  sans: '"Hanken Grotesk", -apple-system, system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
};

interface TierCard {
  id: AthleteTier;
  name: string;
  monthly: number;
  yearly: number;
  description: string;
  features: string[];
  featured?: boolean;
}

const aiLine = (id: string) => {
  const a = AI_ALLOWANCES[id] ?? AI_ALLOWANCES.free;
  return `AI coaching: ${a.daily} credits a day, ${a.weekly} a week`;
};

const TIERS: TierCard[] = ([
  {
    id: "free", name: "Free", monthly: 0, yearly: 0,
    description: "A clean, fast training log.",
    features: ["Workout logging and rest timers", "Exercise library and 1RM tracking", "Program import (JSON, CSV, PDF)", "10 video form checks a day"],
  },
  {
    id: "starter", name: "Starter", monthly: 7.99, yearly: 59,
    description: "Logging plus nutrition.",
    features: ["Everything in Free", "Nutrition and macro tracking", "Personal records and history", "15 video form checks a day"],
  },
  {
    id: "pro", name: "Pro", monthly: 14.99, yearly: 119, featured: true,
    description: "AI programming and the full reading.",
    features: ["Everything in Starter", "AI-written programs", "Analytics and weekly report cards", "Body Recomp Quest", "30 video form checks a day"],
  },
  {
    id: "elite", name: "Elite", monthly: 29.99, yearly: 239,
    description: "The most AI coaching we offer.",
    features: ["Everything in Pro", "150 video form checks a day", "Detailed movement breakdowns", "Priority analysis", "Extra checks $0.30 each"],
  },
] as TierCard[]).map((t) => ({ ...t, features: [...t.features, aiLine(t.id)] }));

const LIFETIME_PRICE = 249;

function fmt(n: number) {
  return n % 1 === 0 ? `$${n}` : `$${n.toFixed(2)}`;
}

function Kicker({ children, color = C.t3, style }: { children: ReactNode; color?: string; style?: CSSProperties }) {
  return (
    <div style={{ fontFamily: FF.mono, fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase", color, ...style }}>
      {children}
    </div>
  );
}

function Btn({ children, solid, onClick, disabled, testId, style }: {
  children: ReactNode; solid?: boolean; onClick?: () => void; disabled?: boolean; testId?: string; style?: CSSProperties;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      style={{
        width: "100%", padding: "14px 18px", borderRadius: 3, cursor: disabled ? "default" : "pointer",
        fontFamily: FF.sans, fontSize: 13, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase",
        background: solid ? C.t1 : "transparent", color: solid ? C.bg : C.t1,
        border: `1px solid ${solid ? C.t1 : C.hair}`, opacity: disabled ? 0.55 : 1,
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, ...style,
      }}
    >
      {children}
    </button>
  );
}

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.green} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 3 }}>
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}

function IntervalToggle({ value, onChange }: { value: Interval; onChange: (v: Interval) => void }) {
  return (
    <div style={{ display: "inline-flex", border: `1px solid ${C.line}`, borderRadius: 3, padding: 3, background: C.surf }} role="tablist">
      {(["month", "year"] as Interval[]).map((v) => {
        const on = value === v;
        return (
          <button
            key={v}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(v)}
            data-testid={`button-interval-${v}`}
            style={{
              padding: "9px 18px", border: "none", borderRadius: 2, cursor: "pointer",
              background: on ? C.t1 : "transparent", color: on ? C.bg : C.t2,
              fontFamily: FF.mono, fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 600,
            }}
          >
            {v === "month" ? "Monthly" : "Annual · save 17%+"}
          </button>
        );
      })}
    </div>
  );
}

export default function Pricing() {
  const { user } = useAuth();
  const { data: subscription } = useSubscription();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [pendingTier, setPendingTier] = useState<AthleteTier | null>(null);
  const [interval, setInterval] = useState<Interval>("month");
  const [refCode, setRefCode] = useState<string>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get("ref");
      return p || localStorage.getItem("volt_ref") || "";
    } catch { return ""; }
  });
  const [refStatus, setRefStatus] = useState<"idle" | "valid" | "invalid">("idle");

  const checkout = useMutation({
    mutationFn: async ({ tier, interval }: { tier: AthleteTier; interval: Interval }) => {
      const res = await apiRequest("POST", "/api/subscription/checkout", { tier, interval });
      return res.json();
    },
    onSuccess: (data) => {
      if (data.url) { window.location.href = data.url; return; }
      toast({ title: "Billing not yet enabled", description: data.message || "Payments aren't switched on yet.", variant: "destructive" });
      setPendingTier(null);
    },
    onError: (err: Error) => {
      toast({ title: "Couldn't start checkout", description: err.message, variant: "destructive" });
      setPendingTier(null);
    },
  });

  const startTrial = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/subscription/trial", {})).json(),
    onSuccess: () => {
      toast({ title: "14-day Pro trial started", description: "All Pro features unlocked. No card required." });
      navigate("/profile");
    },
    onError: (err: Error) => toast({ title: "Couldn't start trial", description: err.message, variant: "destructive" }),
  });

  useEffect(() => { track("pricing_view"); }, []);

  const choose = (tierId: AthleteTier) => {
    if (!user) {
      // Checkout opens with this plan once she has an account (App.tsx).
      try {
        if (tierId === "free") localStorage.removeItem("volt_pending_checkout");
        else localStorage.setItem("volt_pending_checkout", JSON.stringify({ kind: "athlete", tier: tierId, interval }));
      } catch { /* optional */ }
      window.location.href = "/login-choice";
      return;
    }
    if (tierId === "free") { navigate("/profile"); return; }
    track("checkout_open");
    setPendingTier(tierId);
    checkout.mutate({ tier: tierId, interval });
  };

  const applyRef = async () => {
    const code = refCode.trim();
    if (!code) return;
    try {
      const j = await (await apiRequest("POST", "/api/affiliate/validate", { code })).json();
      if (j.valid) {
        setRefStatus("valid");
        toast({ title: "Code applied", description: `${j.discountPct}% off your first ${j.discountMonths} months.` });
      } else {
        setRefStatus("invalid");
        toast({ title: "Invalid code", description: j.error || "Code not recognized.", variant: "destructive" });
      }
    } catch (e: any) {
      setRefStatus("invalid");
      toast({ title: "Couldn't apply code", description: e.message, variant: "destructive" });
    }
  };

  const trialing = subscription?.status === "trialing";
  const trialAvailable = !!user && !subscription?.trialEndsAt && subscription?.tier === "free";
  const wrap: CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "0 20px" };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.t1, fontFamily: FF.sans }} data-testid="page-pricing">
      <style>{`
        .pr-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
        .pr-grid3 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
        @media (max-width: 1000px) { .pr-grid, .pr-grid3 { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 620px) { .pr-grid, .pr-grid3 { grid-template-columns: 1fr; } .pr-row { flex-direction: column; align-items: stretch !important; } }
      `}</style>

      <header style={{ borderBottom: `1px solid ${C.line}`, position: "sticky", top: 0, zIndex: 20, background: "rgba(6,6,10,0.82)", backdropFilter: "blur(16px)" }}>
        <div style={{ ...wrap, display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <button onClick={() => navigate(user ? "/profile" : "/")} data-testid={user ? "button-back-pricing" : "link-home-pricing"}
            style={{ background: "none", border: "none", color: C.t1, cursor: "pointer", fontFamily: FF.sans, fontWeight: 800, fontSize: 19, letterSpacing: "0.06em", textTransform: "uppercase", padding: 0 }}>
            {user ? <span style={{ fontFamily: FF.mono, fontSize: 11, letterSpacing: "0.18em", color: C.t2, fontWeight: 500 }}>← PROFILE</span> : "Aithōs"}
          </button>
          {!user && (
            <div style={{ display: "flex", gap: 8 }}>
              <a href="/login-choice" data-testid="button-login-pricing" style={{ color: C.t2, fontSize: 13, textDecoration: "none", padding: "9px 14px" }}>Login</a>
              <a href="/login-choice" data-testid="button-signup-pricing" style={{ background: C.t1, color: C.bg, fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", textDecoration: "none", padding: "10px 16px", borderRadius: 3 }}>Get started</a>
            </div>
          )}
        </div>
      </header>

      <section style={{ ...wrap, paddingTop: 72, paddingBottom: 40 }}>
        <Kicker>Pricing · athletes</Kicker>
        <h1 style={{ fontSize: "clamp(40px, 7vw, 84px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.03em", lineHeight: 0.92, margin: "18px 0 0", color: C.t1 }}>
          Train like a pro.<br /><span style={{ color: "transparent", WebkitTextStroke: `1.5px ${C.t1}` }}>Pay what fits.</span>
        </h1>
        <p style={{ fontSize: 18, color: C.t2, maxWidth: 560, lineHeight: 1.55, marginTop: 26 }}>
          Every new athlete account starts with 14 days of Pro, no card required. Keep Free after that, or pick a plan. Cancel or pause any time.
        </p>
        <div className="pr-row" style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 34, flexWrap: "wrap" }}>
          <IntervalToggle value={interval} onChange={setInterval} />
          {trialing && subscription?.trialEndsAt && (
            <Kicker color={C.green}>Pro trial active · ends {new Date(subscription.trialEndsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</Kicker>
          )}
          {trialAvailable && (
            <button onClick={() => startTrial.mutate()} disabled={startTrial.isPending} data-testid="button-start-trial"
              style={{ background: "none", border: `1px solid ${C.hair}`, color: C.t1, borderRadius: 3, padding: "10px 16px", fontFamily: FF.mono, fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", cursor: "pointer" }}>
              {startTrial.isPending ? "Starting…" : "Start 14-day Pro trial"}
            </button>
          )}
        </div>
      </section>

      <section style={{ ...wrap, paddingBottom: 24 }}>
        <div className="pr-grid">
          {TIERS.map((t) => {
            const current = subscription?.tier === t.id && !trialing;
            const price = t.monthly === 0 ? "$0" : interval === "month" ? fmt(t.monthly) : fmt(Math.round((t.yearly / 12) * 100) / 100);
            const busy = checkout.isPending && pendingTier === t.id;
            return (
              <div key={t.id} data-testid={`card-tier-${t.id}`} style={{
                position: "relative", background: t.featured ? C.surf2 : C.surf, border: `1px solid ${t.featured ? C.hair : C.line}`,
                borderRadius: 4, padding: 26, display: "flex", flexDirection: "column",
              }}>
                {t.featured && (
                  <div style={{ position: "absolute", top: 0, right: 0, background: C.t1, color: C.bg, fontFamily: FF.mono, fontSize: 9.5, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 600, padding: "5px 10px", borderRadius: "0 4px 0 4px" }}>
                    Recommended
                  </div>
                )}
                <Kicker>{t.name}</Kicker>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 18 }}>
                  <span style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 0.9 }}>{price}</span>
                  <span style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3 }}>{t.monthly === 0 ? "forever" : "/ mo"}</span>
                </div>
                <div style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3, marginTop: 8, minHeight: 15 }}>
                  {t.monthly > 0 && interval === "year" ? `${fmt(t.yearly)} billed yearly` : t.monthly > 0 ? `or ${fmt(t.yearly)} a year` : ""}
                </div>
                <p style={{ fontSize: 14, color: C.t2, lineHeight: 1.5, margin: "16px 0 0", paddingBottom: 18, borderBottom: `1px solid ${C.line}` }}>{t.description}</p>
                <div style={{ flex: 1, marginTop: 14 }}>
                  {t.features.map((f) => (
                    <div key={f} style={{ display: "flex", gap: 10, padding: "6px 0", fontSize: 13.5, color: C.t2, lineHeight: 1.45 }}>
                      <Check /><span>{f}</span>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 22 }}>
                  {current ? (
                    <Btn disabled testId={`button-current-${t.id}`}>Current plan</Btn>
                  ) : (
                    <Btn solid={t.featured} onClick={() => choose(t.id)} disabled={checkout.isPending} testId={`button-select-${t.id}`}>
                      {busy && <Loader2 size={14} className="animate-spin" />}
                      {t.id === "free" ? (user ? "Stay on Free" : "Start free") : `Choose ${t.name}`}
                    </Btn>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div data-testid="card-tier-lifetime" className="pr-row" style={{
          marginTop: 14, background: C.surf, border: `1px solid ${C.line}`, borderRadius: 4, padding: 26,
          display: "flex", alignItems: "center", gap: 28,
        }}>
          <div style={{ flex: 1 }}>
            <Kicker color={C.amber}>Lifetime</Kicker>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 12 }}>
              <span style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.03em" }}>{fmt(LIFETIME_PRICE)}</span>
              <span style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3 }}>ONE TIME</span>
            </div>
            <p style={{ fontSize: 14, color: C.t2, lineHeight: 1.55, margin: "10px 0 0", maxWidth: 640 }}>
              Pro features for good, no renewals. {aiLine("lifetime")}. Elite's higher form-check allowance needs a monthly or annual plan, because each check has a running cost.
            </p>
          </div>
          <div style={{ minWidth: 220 }}>
            {subscription?.tier === "lifetime" ? (
              <Btn disabled testId="button-current-lifetime">Current plan</Btn>
            ) : (
              <Btn onClick={() => (user ? (setPendingTier("lifetime"), checkout.mutate({ tier: "lifetime", interval: "month" })) : (window.location.href = "/login-choice"))}
                disabled={checkout.isPending} testId="button-select-lifetime">
                {checkout.isPending && pendingTier === "lifetime" && <Loader2 size={14} className="animate-spin" />}
                Get lifetime access
              </Btn>
            )}
          </div>
        </div>

        {user && (
          <div style={{ marginTop: 22, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              data-testid="input-affiliate-code"
              value={refCode}
              onChange={(e) => { setRefCode(e.target.value.toUpperCase()); setRefStatus("idle"); }}
              placeholder="REFERRAL CODE"
              style={{ background: C.surf, border: `1px solid ${C.line}`, borderRadius: 3, padding: "11px 14px", color: C.t1, fontFamily: FF.mono, fontSize: 12, letterSpacing: "0.12em", width: 220 }}
            />
            <button onClick={applyRef} data-testid="button-apply-affiliate"
              style={{ background: "none", border: `1px solid ${C.hair}`, color: C.t1, borderRadius: 3, padding: "11px 16px", fontFamily: FF.mono, fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", cursor: "pointer" }}>
              Apply
            </button>
            {refStatus === "valid" && <span data-testid="text-affiliate-applied" style={{ fontFamily: FF.mono, fontSize: 11, color: C.green }}>20% OFF YOUR FIRST 3 MONTHS</span>}
            {refStatus === "invalid" && <span style={{ fontFamily: FF.mono, fontSize: 11, color: "#D06F66" }}>CODE NOT RECOGNIZED</span>}
          </div>
        )}
      </section>

      <section style={{ borderTop: `1px solid ${C.line}`, background: C.bg2, marginTop: 64 }}>
        <div style={{ ...wrap, paddingTop: 72, paddingBottom: 72 }}>
          <Kicker>Pricing · coaches</Kicker>
          <h2 style={{ fontSize: "clamp(32px, 5vw, 56px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.03em", lineHeight: 0.95, margin: "16px 0 0" }}>
            One flat plan.<br />Not per athlete.
          </h2>
          <p style={{ fontSize: 16, color: C.t2, maxWidth: 560, lineHeight: 1.55, marginTop: 20 }}>
            Pro and Agency include your own white-label app: your name, colors and domain, at prices you set.
          </p>
          <div className="pr-grid3" style={{ marginTop: 34 }}>
            {COACH_TIERS.map((t) => {
              const m = t.monthlyCents / 100;
              const y = t.yearlyCents / 100;
              const wl = t.id === "pro" || t.id === "agency";
              return (
                <div key={t.id} data-testid={`card-coach-tier-${t.id}`} style={{ background: C.surf, border: `1px solid ${C.line}`, borderRadius: 4, padding: 24, display: "flex", flexDirection: "column" }}>
                  <Kicker>{t.name}</Kicker>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 16 }}>
                    <span style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 0.9 }}>
                      {interval === "month" ? fmt(m) : fmt(Math.round(y / 12))}
                    </span>
                    <span style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3 }}>/ mo</span>
                  </div>
                  <div style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3, marginTop: 8 }}>
                    {interval === "year" ? `${fmt(y)} billed yearly` : `or ${fmt(y)} a year`}
                  </div>
                  <div style={{ flex: 1, marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.line}` }}>
                    {[
                      `${t.activeClientCap}${t.id === "agency" ? "+" : ""} active clients`,
                      t.pooledAiCap ? `${t.pooledAiCap.toLocaleString()} pooled AI analyses a month` : "Clients use their own AI allowance",
                      ...(t.extraSeatCents ? [`$${t.extraSeatCents / 100} per extra client`] : []),
                      ...(wl ? ["White-label app"] : []),
                    ].map((f) => (
                      <div key={f} style={{ display: "flex", gap: 10, padding: "6px 0", fontSize: 13.5, color: C.t2 }}><Check /><span>{f}</span></div>
                    ))}
                  </div>
                  <div style={{ marginTop: 18 }}>
                    <Btn onClick={() => (window.location.href = user ? "/coach/billing" : "/login-choice?role=coach")} testId={`button-coach-${t.id}`}>
                      Start coaching
                    </Btn>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section style={{ ...wrap, paddingTop: 72, paddingBottom: 96 }}>
        <Kicker>Reference</Kicker>
        <h2 style={{ fontSize: "clamp(28px, 4vw, 44px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.02em", margin: "14px 0 28px" }}>Questions</h2>
        <div style={{ maxWidth: 860 }}>
          {[
            { q: "How does the 14-day Pro trial work?", a: "It starts automatically when you create an athlete account. No card needed. When it ends you drop to Free unless you've picked a plan, and nothing you logged is lost." },
            { q: "Can I switch plans any time?", a: "Yes. Upgrades apply right away. Downgrades keep your current plan until the period ends. You can also pause for one, two or three months instead of cancelling." },
            { q: "Do video form checks need Elite?", a: "No. Every plan includes video form checks; the plans differ in how many you get per day. Elite has the highest allowance, and extra checks beyond it are $0.30 each." },
            { q: "What does Lifetime include?", a: "All Pro features, for good. Elite's higher daily form-check allowance needs a monthly or annual plan, because each check has a running cost." },
            { q: "I train with a coach. Who pays?", a: "It depends how you joined. In your coach's own branded app, your coach sets what's included and any price. If you use Aithos and join a coach here, you pay for your Aithos plan and your coach's fee separately." },
          ].map((f, i, arr) => (
            <div key={f.q} style={{ borderTop: `1px solid ${C.line}`, borderBottom: i === arr.length - 1 ? `1px solid ${C.line}` : "none", padding: "22px 0" }}>
              <div style={{ fontSize: 18, fontWeight: 600, color: C.t1, letterSpacing: "-0.01em" }}>{f.q}</div>
              <p style={{ fontSize: 15, color: C.t2, lineHeight: 1.6, margin: "10px 0 0" }}>{f.a}</p>
            </div>
          ))}
        </div>
      </section>

      {!user && (
        <footer style={{ borderTop: `1px solid ${C.line}`, padding: "28px 20px" }}>
          <div style={{ ...wrap, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, fontFamily: FF.mono, fontSize: 11, color: C.t4 }}>
            <span>© {new Date().getFullYear()} Aithōs Performance Systems Inc.</span>
            <span style={{ display: "flex", gap: 18 }}>
              <a href="/privacy" style={{ color: C.t3, textDecoration: "none" }}>PRIVACY</a>
              <a href="/terms" style={{ color: C.t3, textDecoration: "none" }}>TERMS</a>
            </span>
          </div>
        </footer>
      )}
    </div>
  );
}
