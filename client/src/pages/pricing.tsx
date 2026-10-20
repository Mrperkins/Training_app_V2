/**
 * client/src/pages/pricing.tsx
 *
 * Page: Pricing. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { AI_ALLOWANCES } from "@shared/ai-metering";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Dumbbell, Check, Zap, Video, Brain, Crown, ArrowLeft, Shield, Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription, type AthleteTier } from "@/hooks/use-subscription";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useLocation } from "wouter";

type Interval = "month" | "year";

interface TierCard {
  id: AthleteTier;
  name: string;
  monthly: number; // dollars
  yearly: number;  // dollars
  description: string;
  features: string[];
  cta: string;
  highlighted?: boolean;
  badge?: string;
  icon: typeof Dumbbell;
  iconClass: string;
  borderClass: string;
}

const TIERS_BASE: TierCard[] = [
  {
    id: "free",
    name: "Free",
    monthly: 0,
    yearly: 0,
    description: "For casual lifters who want a clean, modern tracker.",
    features: [
      "Workout logging & rest timers",
      "Exercise library + 1RM tracking",
      "Basic progress tracking",
      "Program import (JSON/CSV/PDF)",
      "10 AI form checks per day",
    ],
    cta: "Get Started Free",
    icon: Dumbbell,
    iconClass: "text-muted-foreground",
    borderClass: "border-border/50",
  },
  {
    id: "starter",
    name: "Starter",
    monthly: 7.99,
    yearly: 59,
    description: "Smarter logging + nutrition for casual lifters.",
    features: [
      "Everything in Free",
      "Nutrition logging & macro tracking",
      "Personal records tracking",
      "Workout history insights",
      "15 AI form checks per day",
    ],
    cta: "Start Starter",
    icon: Zap,
    iconClass: "text-emerald-500",
    borderClass: "border-emerald-500/30",
  },
  {
    id: "pro",
    name: "Pro",
    monthly: 14.99,
    yearly: 119,
    description: "AI-driven programming + analytics for serious lifters.",
    features: [
      "Everything in Starter",
      "AI program generation",
      "Advanced analytics dashboard",
      "Body Recomp Quest (gamified)",
      "Weekly report cards",
      "30 AI form checks per day",
    ],
    cta: "Go Pro",
    highlighted: true,
    badge: "Most Popular",
    icon: Brain,
    iconClass: "text-blue-500",
    borderClass: "border-blue-500/40",
  },
  {
    id: "elite",
    name: "Elite",
    monthly: 29.99,
    yearly: 239,
    description: "Personal AI coaching — replace the $75/hr trainer.",
    features: [
      "Everything in Pro",
      "AI Video Coach (unlimited weekly)",
      "AI Spotter Mode (real-time cues)",
      "Comprehensive biomechanical breakdowns",
      "Priority AI analysis",
      "150 form checks/day · $0.30 overage",
    ],
    cta: "Go Elite",
    badge: "Best Value",
    icon: Video,
    iconClass: "text-purple-500",
    borderClass: "border-purple-500/40",
  },
];

// Every plan lists its AI coaching allowance (shared/ai-metering.ts) so the
// meter never surprises anyone; extra credits are sold à la carte.
const aiLine = (id: string) => {
  const a = AI_ALLOWANCES[id] ?? AI_ALLOWANCES.free;
  return `AI coaching team: ${a.daily} credits/day, ${a.weekly}/week`;
};
const TIERS: TierCard[] = TIERS_BASE.map((t) => ({ ...t, features: [...t.features, aiLine(t.id)] }));

const LIFETIME = {
  id: "lifetime" as const,
  name: "Lifetime Pass",
  price: 249,
  description: "One-time payment for Aithōs Pro features. No subscription, no surprise renewals.",
  note: `${aiLine("lifetime")}. Extra credits available any time. Includes all Pro features permanently. Elite features (AI Video Coach + Spotter) require an active monthly/yearly plan to cover ongoing API costs.`,
};

function fmt(n: number) {
  return n % 1 === 0 ? `$${n}` : `$${n.toFixed(2)}`;
}

export default function Pricing() {
  const { user } = useAuth();
  const { data: subscription } = useSubscription();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [pendingTier, setPendingTier] = useState<AthleteTier | null>(null);
  const [interval, setInterval] = useState<Interval>("month");
  // Affiliate referral code: pre-fill from `?ref=` (set by /r/:code redirect)
  // or from localStorage (set by AppLayout on first landing). Validated
  // server-side; on success we attribute the user immediately so the
  // checkout session picks up the 20%-off-3-months coupon automatically.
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
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      toast({
        title: "Billing not yet enabled",
        description: data.message || "Stripe is not configured for this environment.",
        variant: "destructive",
      });
      setPendingTier(null);
    },
    onError: (err: Error) => {
      toast({ title: "Couldn't start checkout", description: err.message, variant: "destructive" });
      setPendingTier(null);
    },
  });

  const startTrial = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/subscription/trial", {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "14-day Pro trial started", description: "All Pro features unlocked. No card required." });
      navigate("/profile");
    },
    onError: (err: Error) => {
      toast({ title: "Couldn't start trial", description: err.message, variant: "destructive" });
    },
  });

  const handleSelect = (tierId: AthleteTier) => {
    if (!user) {
      window.location.href = "/login-choice";
      return;
    }
    if (tierId === "free") {
      navigate("/profile");
      return;
    }
    setPendingTier(tierId);
  };

  const confirmCheckout = (tierId: AthleteTier) => {
    checkout.mutate({ tier: tierId, interval });
  };

  const trialUsed = !!subscription?.trialEndsAt;

  return (
    <div className="min-h-screen bg-background">
      {!user && (
        <nav className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-background/80 border-b border-border/50 safe-area-top">
          <div className="max-w-6xl mx-auto flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => navigate("/")} data-testid="link-home-pricing">
              <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center shadow-sm">
                <Zap className="h-4 w-4 text-primary-foreground" fill="currentColor" />
              </div>
              <span className="font-display text-xl tracking-wider">Aithōs</span>
            </div>
            <div className="flex items-center gap-3">
              <a href="/login-choice" data-testid="button-login-pricing">
                <Button variant="ghost" size="sm">Log In</Button>
              </a>
              <a href="/login-choice" data-testid="button-signup-pricing">
                <Button size="sm" className="gradient-primary text-primary-foreground shadow-sm">
                  Get Started
                </Button>
              </a>
            </div>
          </div>
        </nav>
      )}

      {user && (
        <div className="max-w-lg mx-auto px-4 pt-4">
          <Button variant="ghost" size="sm" onClick={() => navigate("/profile")} className="mb-4" data-testid="button-back-pricing">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back to Profile
          </Button>
        </div>
      )}

      <div className={`max-w-6xl mx-auto px-4 ${!user ? "pt-24" : ""} pb-24`}>
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-4 text-sm text-primary">
            <Zap className="h-3.5 w-3.5" />
            Choose Your Plan
          </div>
          <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight mb-4">
            Train Like a Pro.{" "}
            <span className="bg-clip-text text-transparent bg-[var(--ink-2)]">
              Pay What Fits.
            </span>
          </h1>
          <p className="text-muted-foreground max-w-lg mx-auto text-lg">
            From free workout logging to AI-powered video coaching. Cancel any time. Pause for up to 3 months instead.
          </p>
          {user && !trialUsed && subscription?.tier === "free" && (
            <div className="mt-6">
              <Button
                size="lg"
                variant="outline"
                onClick={() => startTrial.mutate()}
                disabled={startTrial.isPending}
                data-testid="button-start-trial"
              >
                <Sparkles className="h-4 w-4 mr-2 text-amber-500" />
                {startTrial.isPending ? "Starting..." : "Start 14-day Pro trial — no card required"}
              </Button>
            </div>
          )}
          {user && (
            <div className="mt-6 max-w-md mx-auto">
              <div className="flex items-center gap-2">
                <input
                  data-testid="input-affiliate-code"
                  value={refCode}
                  onChange={e => { setRefCode(e.target.value.toUpperCase()); setRefStatus("idle"); }}
                  placeholder="Affiliate code (optional)"
                  className="flex-1 px-3 py-2 rounded-md border border-border/50 bg-background text-sm font-mono"
                />
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="button-apply-affiliate"
                  onClick={async () => {
                    const code = refCode.trim();
                    if (!code) return;
                    try {
                      const res = await apiRequest("POST", "/api/affiliate/validate", { code });
                      const j = await res.json();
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
                  }}
                >
                  Apply
                </Button>
              </div>
              {refStatus === "valid" && (
                <p className="text-xs text-emerald-500 mt-2" data-testid="text-affiliate-applied">✓ 20% off your first 3 months</p>
              )}
              {refStatus === "invalid" && (
                <p className="text-xs text-destructive mt-2">Code not recognized</p>
              )}
            </div>
          )}
        </div>

        <div className="grid md:grid-cols-4 gap-4 mb-12">
          {TIERS.map((tier) => {
            const isCurrentTier = subscription?.tier === tier.id;
            const Icon = tier.icon;
            const monthlyDisplay = tier.monthly === 0 ? "Free" : fmt(tier.monthly);
            return (
              <Card
                key={tier.id}
                className={`relative bg-card ${tier.highlighted ? "ring-2 ring-blue-500/50 shadow-lg" : ""} ${tier.borderClass}`}
                data-testid={`card-tier-${tier.id}`}
              >
                {tier.badge && (
                  <div className="absolute top-3 right-3">
                    <Badge variant="secondary" className="text-[10px] font-semibold">{tier.badge}</Badge>
                  </div>
                )}
                <CardContent className="p-5">
                  <div className={`w-9 h-9 rounded-lg bg-background flex items-center justify-center mb-3 ${tier.iconClass}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-lg font-bold mb-1">{tier.name}</h3>
                  <div className="flex items-baseline gap-1 mb-1">
                    <span className="text-2xl font-extrabold">{monthlyDisplay}</span>
                    {tier.monthly > 0 && <span className="text-sm text-muted-foreground">/mo</span>}
                  </div>
                  <p className="text-xs text-muted-foreground min-h-[36px] mb-3">{tier.description}</p>
                  <ul className="space-y-2 mb-5">
                    {tier.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-xs">
                        <Check className="h-3.5 w-3.5 text-green-500 mt-0.5 shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  {isCurrentTier ? (
                    <Button className="w-full" variant="outline" disabled data-testid={`button-current-${tier.id}`}>
                      <Check className="h-4 w-4 mr-1" /> Current Plan
                    </Button>
                  ) : (
                    <Button
                      className={`w-full ${tier.highlighted ? "gradient-primary text-primary-foreground" : ""}`}
                      variant={tier.highlighted ? "default" : "outline"}
                      onClick={() => handleSelect(tier.id)}
                      data-testid={`button-select-${tier.id}`}
                    >
                      {tier.cta}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Checkout step 2 — only shown after a paid tier is selected. The
            annual toggle lives here (not on the tier cards) so the headline
            monthly price preserves the anchoring effect. */}
        {pendingTier && pendingTier !== "free" && pendingTier !== "lifetime" && (() => {
          const tier = TIERS.find(t => t.id === pendingTier)!;
          const yearlyMonthlyEquiv = tier.yearly / 12;
          const savings = Math.round(((tier.monthly * 12 - tier.yearly) / (tier.monthly * 12)) * 100);
          return (
            <Card className="mb-8 border-blue-500/40" data-testid="card-checkout-confirm">
              <CardContent className="p-6">
                <h3 className="text-xl font-bold mb-1">Confirm your {tier.name} plan</h3>
                <p className="text-sm text-muted-foreground mb-5">Billed by Stripe. Cancel any time from your profile.</p>
                <div className="grid grid-cols-2 gap-3 mb-5">
                  <button
                    onClick={() => setInterval("month")}
                    className={`text-left p-4 rounded-lg border-2 transition-all ${interval === "month" ? "border-blue-500 bg-blue-500/5" : "border-border/50"}`}
                    data-testid="button-interval-month"
                  >
                    <div className="text-xs uppercase font-semibold tracking-wider text-muted-foreground mb-1">Monthly</div>
                    <div className="text-2xl font-extrabold">{fmt(tier.monthly)}<span className="text-sm font-normal text-muted-foreground">/mo</span></div>
                    <div className="text-xs text-muted-foreground mt-1">Billed monthly. Pause or cancel anytime.</div>
                  </button>
                  <button
                    onClick={() => setInterval("year")}
                    className={`text-left p-4 rounded-lg border-2 transition-all relative ${interval === "year" ? "border-blue-500 bg-blue-500/5" : "border-border/50"}`}
                    data-testid="button-interval-year"
                  >
                    <Badge className="absolute top-3 right-3 text-[10px]" variant="secondary">Save {savings}%</Badge>
                    <div className="text-xs uppercase font-semibold tracking-wider text-muted-foreground mb-1">Annual</div>
                    <div className="text-2xl font-extrabold">{fmt(yearlyMonthlyEquiv)}<span className="text-sm font-normal text-muted-foreground">/mo</span></div>
                    <div className="text-xs text-muted-foreground mt-1">{fmt(tier.yearly)} billed yearly.</div>
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    className="flex-1 gradient-primary text-primary-foreground"
                    onClick={() => confirmCheckout(pendingTier)}
                    disabled={checkout.isPending}
                    data-testid="button-confirm-checkout"
                  >
                    {checkout.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Redirecting...</> : `Continue to checkout`}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setPendingTier(null)}
                    disabled={checkout.isPending}
                    data-testid="button-cancel-checkout"
                  >
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })()}

        <Card className="bg-[var(--ink-2)] border-amber-500/30" data-testid="card-tier-lifetime">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row md:items-center gap-6">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 rounded-lg bg-background flex items-center justify-center text-amber-500">
                    <Crown className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold">{LIFETIME.name}</h3>
                    <span className="text-2xl font-extrabold">{fmt(LIFETIME.price)}</span>
                    <span className="text-sm text-muted-foreground ml-1">one-time</span>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground mb-2">{LIFETIME.description}</p>
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <Shield className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>{LIFETIME.note}</span>
                </div>
              </div>
              <div className="shrink-0">
                {subscription?.tier === "lifetime" ? (
                  <Button variant="outline" disabled data-testid="button-current-lifetime">
                    <Check className="h-4 w-4 mr-1" /> Current Plan
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    className="border-amber-500/50"
                    onClick={() => user ? checkout.mutate({ tier: "lifetime", interval: "month" }) : (window.location.href = "/login-choice")}
                    disabled={checkout.isPending}
                    data-testid="button-select-lifetime"
                  >
                    {checkout.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                    Get Lifetime Access
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="mt-16 text-center">
          <h2 className="text-xl font-bold mb-6">Frequently Asked Questions</h2>
          <div className="max-w-2xl mx-auto space-y-4 text-left">
            {[
              {
                q: "Can I switch plans anytime?",
                a: "Yes. Upgrade and you get instant access. Downgrade and you keep the higher tier until the period ends. Pause for 1, 2, or 3 months instead of canceling.",
              },
              {
                q: "What's the 14-day Pro trial?",
                a: "Click the trial button on this page (signed-in only). You get full Pro access for 14 days with no card required. We auto-downgrade to Free if you don't subscribe.",
              },
              {
                q: "Why is AI Video Coach only on Elite?",
                a: "Each AI video analysis uses GPT-4o vision processing which has real per-call costs. Elite covers 150 checks/day; additional checks are billed at $0.30 each so power users never get blocked.",
              },
              {
                q: "Does Lifetime include AI Video Coach?",
                a: "Lifetime includes all Pro features permanently. AI Video Coach (Elite) requires a monthly/yearly subscription because each analysis has ongoing API costs that scale with usage.",
              },
            ].map((faq) => (
              <Card key={faq.q} className="border-border/50">
                <CardContent className="p-4">
                  <h3 className="font-semibold text-sm mb-1">{faq.q}</h3>
                  <p className="text-sm text-muted-foreground">{faq.a}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>

      {!user && (
        <footer className="border-t border-border/50 py-8 px-4">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md gradient-primary flex items-center justify-center">
                <Zap className="h-3 w-3 text-primary-foreground" fill="currentColor" />
              </div>
              <span className="font-display text-base tracking-wider">Aithōs</span>
            </div>
            <div className="flex items-center gap-6 text-xs text-muted-foreground">
              <a href="/privacy" className="hover:text-foreground transition-colors">Privacy Policy</a>
              <a href="/terms" className="hover:text-foreground transition-colors">Terms of Service</a>
            </div>
            <p className="text-xs text-muted-foreground">
              &copy; {new Date().getFullYear()} Aithōs. All rights reserved.
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}
