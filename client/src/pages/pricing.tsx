import { Dumbbell, Check, Zap, Video, Brain, BarChart3, UtensilsCrossed, Sparkles, Crown, ArrowLeft, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription } from "@/hooks/use-subscription";
import { useLocation } from "wouter";

const tiers = [
  {
    id: "free",
    name: "Basic",
    price: "Free",
    period: "forever",
    description: "For casual lifters who want a beautiful, modern tracker.",
    features: [
      "Workout logging & rest timers",
      "Exercise library with instructions",
      "1-rep max tracking",
      "Basic progress tracking",
      "Program import (JSON/CSV)",
    ],
    cta: "Get Started Free",
    highlighted: false,
    gradient: "from-slate-500/10 to-slate-600/10",
    borderColor: "border-border/50",
    icon: Dumbbell,
    iconColor: "text-slate-500",
  },
  {
    id: "pro",
    name: "VOLT Pro",
    price: "$12.99",
    yearlyPrice: "$79.99/yr",
    period: "/month",
    description: "For intermediate lifters who want data-driven results.",
    features: [
      "Everything in Basic",
      "Nutrition logging & macro tracking",
      "Advanced analytics dashboard",
      "AI program generation",
      "Body Recomp Quest (gamified tracking)",
      "Weekly report cards",
      "Personal records tracking",
    ],
    cta: "Upgrade to Pro",
    highlighted: true,
    gradient: "from-blue-500/10 to-cyan-500/10",
    borderColor: "border-blue-500/30",
    icon: Brain,
    iconColor: "text-blue-500",
    badge: "Most Popular",
  },
  {
    id: "elite",
    name: "VOLT Elite",
    price: "$24.99",
    yearlyPrice: "$149.99/yr",
    period: "/month",
    description: "For serious lifters who want AI coaching without the $75/hr trainer.",
    features: [
      "Everything in Pro",
      "AI Video Coach (weekly form check-in)",
      "AI Spotter Mode with real-time cues",
      "Comprehensive biomechanical breakdown",
      "Priority AI analysis",
    ],
    cta: "Go Elite",
    highlighted: false,
    gradient: "from-purple-500/10 to-pink-500/10",
    borderColor: "border-purple-500/30",
    icon: Video,
    iconColor: "text-purple-500",
    badge: "Best Value",
  },
];

const lifetimeOption = {
  id: "lifetime",
  name: "Lifetime Pass",
  price: "$149.99",
  description: "One-time payment for VOLT Pro features. Perfect for users who hate subscriptions.",
  note: "Includes all Pro features. AI Video Coach (Elite) requires a monthly subscription to cover ongoing API costs.",
  icon: Crown,
  iconColor: "text-amber-500",
};

export default function Pricing() {
  const { user } = useAuth();
  const { data: subscription } = useSubscription();
  const [, navigate] = useLocation();

  return (
    <div className="min-h-screen bg-background">
      {!user && (
        <nav className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-background/80 border-b border-border/50">
          <div className="max-w-6xl mx-auto flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => navigate("/")} data-testid="link-home-pricing">
              <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center shadow-sm">
                <Zap className="h-4 w-4 text-primary-foreground" fill="currentColor" />
              </div>
              <span className="font-display text-xl tracking-wider">VOLT</span>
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
          <Button variant="ghost" size="sm" onClick={() => navigate("/")} className="mb-4" data-testid="button-back-pricing">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </div>
      )}

      <div className={`max-w-6xl mx-auto px-4 ${!user ? "pt-24" : ""} pb-24`}>
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-4 text-sm text-primary">
            <Zap className="h-3.5 w-3.5" />
            Choose Your Plan
          </div>
          <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight mb-4">
            Train Like a Pro.{" "}
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500">
              Pay What Fits.
            </span>
          </h1>
          <p className="text-muted-foreground max-w-lg mx-auto text-lg">
            From free workout logging to AI-powered video coaching. Pick the plan that matches your training goals.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 mb-12">
          {tiers.map((tier) => {
            const isCurrentTier = subscription?.tier === tier.id;
            return (
              <Card
                key={tier.id}
                className={`relative overflow-hidden bg-gradient-to-br ${tier.gradient} ${
                  tier.highlighted ? "ring-2 ring-blue-500/50 shadow-lg scale-[1.02]" : ""
                } ${tier.borderColor}`}
                data-testid={`card-tier-${tier.id}`}
              >
                {tier.badge && (
                  <div className="absolute top-4 right-4">
                    <Badge variant="secondary" className="text-xs font-semibold">{tier.badge}</Badge>
                  </div>
                )}
                <CardContent className="p-6">
                  <div className={`w-10 h-10 rounded-lg bg-background/80 flex items-center justify-center mb-4 ${tier.iconColor}`}>
                    <tier.icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-xl font-bold mb-1">{tier.name}</h3>
                  <div className="flex items-baseline gap-1 mb-1">
                    <span className="text-3xl font-extrabold">{tier.price}</span>
                    {tier.period !== "forever" && (
                      <span className="text-sm text-muted-foreground">{tier.period}</span>
                    )}
                  </div>
                  {tier.yearlyPrice && (
                    <p className="text-xs text-muted-foreground mb-3">or {tier.yearlyPrice} (save ~50%)</p>
                  )}
                  {!tier.yearlyPrice && <div className="mb-3" />}
                  <p className="text-sm text-muted-foreground mb-5">{tier.description}</p>
                  <ul className="space-y-2.5 mb-6">
                    {tier.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-sm">
                        <Check className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  {isCurrentTier ? (
                    <Button className="w-full" variant="outline" disabled data-testid={`button-current-${tier.id}`}>
                      <Check className="h-4 w-4 mr-1" /> Current Plan
                    </Button>
                  ) : (
                    <a href={user ? undefined : "/login-choice"}>
                      <Button
                        className={`w-full ${tier.highlighted ? "gradient-primary text-primary-foreground" : ""}`}
                        variant={tier.highlighted ? "default" : "outline"}
                        data-testid={`button-select-${tier.id}`}
                      >
                        {tier.cta}
                      </Button>
                    </a>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="bg-gradient-to-r from-amber-500/10 to-orange-500/10 border-amber-500/30" data-testid="card-tier-lifetime">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row md:items-center gap-6">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <div className={`w-10 h-10 rounded-lg bg-background/80 flex items-center justify-center ${lifetimeOption.iconColor}`}>
                    <lifetimeOption.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold">{lifetimeOption.name}</h3>
                    <span className="text-2xl font-extrabold">{lifetimeOption.price}</span>
                    <span className="text-sm text-muted-foreground ml-1">one-time</span>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground mb-2">{lifetimeOption.description}</p>
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <Shield className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>{lifetimeOption.note}</span>
                </div>
              </div>
              <div className="shrink-0">
                {subscription?.tier === "lifetime" ? (
                  <Button variant="outline" disabled data-testid="button-current-lifetime">
                    <Check className="h-4 w-4 mr-1" /> Current Plan
                  </Button>
                ) : (
                  <a href={user ? undefined : "/login-choice"}>
                    <Button variant="outline" className="border-amber-500/50" data-testid="button-select-lifetime">
                      Get Lifetime Access
                    </Button>
                  </a>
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
                q: "What is the Weekly Form Check-In?",
                a: "Elite members get one AI video analysis per week. Submit your heaviest lift of the week to your AI Coach for a comprehensive biomechanical breakdown. This mirrors the experience of having a real personal trainer review your form weekly.",
              },
              {
                q: "Why is AI Video Coach only on the Elite plan?",
                a: "Each AI video analysis uses advanced GPT-4o vision processing which has real server costs. The Elite subscription ensures we can sustain high-quality analysis for every user without cutting corners.",
              },
              {
                q: "Can I switch plans anytime?",
                a: "Yes! You can upgrade or downgrade your plan at any time. When you upgrade, you get immediate access to new features.",
              },
              {
                q: "Does the Lifetime Pass include AI Video Coach?",
                a: "The Lifetime Pass includes all Pro features permanently. AI Video Coach (Elite) requires a monthly/yearly subscription because each analysis has ongoing API costs that scale with usage.",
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
              <span className="font-display text-base tracking-wider">VOLT</span>
            </div>
            <div className="flex items-center gap-6 text-xs text-muted-foreground">
              <a href="/privacy" className="hover:text-foreground transition-colors">Privacy Policy</a>
              <a href="/terms" className="hover:text-foreground transition-colors">Terms of Service</a>
            </div>
            <p className="text-xs text-muted-foreground">
              &copy; {new Date().getFullYear()} VOLT. All rights reserved.
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}
