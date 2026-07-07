/**
 * client/src/pages/coach-hub.tsx
 *
 * Page: Coach Hub — "your coaching team in your pocket".
 *
 * The app already runs ONE unified AI coach (see shared/coach-agent.ts) that
 * draws on the expertise of a strength & conditioning coach, sports dietitian,
 * physical therapist, recovery/longevity coach, and performance scientist —
 * all sharing the same memory (server/coaching-memory-service.ts) and a single
 * daily synthesis (server/daily-synthesis-service.ts). That team was never
 * *shown* to the athlete. This screen surfaces it: each specialist links to its
 * existing surface, and the shared-context story is made explicit.
 */

import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dumbbell, Apple, HeartPulse, Sparkles, Stethoscope, Video,
  MessageCircle, Brain, ArrowRight, Link2, type LucideIcon,
} from "lucide-react";

interface TeamMember {
  name: string;
  specialty: string;
  blurb: string;
  href: string;
  icon: LucideIcon;
  accent: string; // tailwind text/border color class root, e.g. "text-emerald-500"
  testid: string;
}

const TEAM: TeamMember[] = [
  {
    name: "Head Coach",
    specialty: "Strength & conditioning",
    blurb: "Programs your training, adjusts load, and answers anything — the front door to your whole team.",
    href: "/aithos-coach",
    icon: Dumbbell,
    accent: "text-primary",
    testid: "card-coach-trainer",
  },
  {
    name: "Nutritionist",
    specialty: "Sports dietitian",
    blurb: "Macros, fuelling, and food logging tuned to your training and recovery.",
    href: "/nutrition",
    icon: Apple,
    accent: "text-emerald-500",
    testid: "card-coach-nutrition",
  },
  {
    name: "Recovery Coach",
    specialty: "Readiness & sleep",
    blurb: "Reads your HRV, sleep, and soreness to tell you when to push and when to back off.",
    href: "/recovery-coach",
    icon: HeartPulse,
    accent: "text-sky-500",
    testid: "card-coach-recovery",
  },
  {
    name: "Longevity Coach",
    specialty: "Healthspan",
    blurb: "Tracks the biomarkers that matter for the long game — VO₂max, ApoB, strength, and more.",
    href: "/healthspan",
    icon: Sparkles,
    accent: "text-amber-500",
    testid: "card-coach-longevity",
  },
  {
    name: "Physical Therapist",
    specialty: "Pain & rehab",
    blurb: "Triages aches, builds rehab protocols, and keeps you training around injuries.",
    href: "/rehab-intake",
    icon: Stethoscope,
    accent: "text-rose-500",
    testid: "card-coach-pt",
  },
  {
    name: "Form Coach",
    specialty: "Technique review",
    blurb: "Films your lifts and gives real-time cues on your form and tempo.",
    href: "/video-coach",
    icon: Video,
    accent: "text-violet-500",
    testid: "card-coach-form",
  },
];

export default function CoachHubPage() {
  const [, setLocation] = useLocation();

  return (
    <div className="pb-24 max-w-lg mx-auto px-4 pt-4 space-y-4">
      <div>
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-page-title">
          Your Coaching Team
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          A full performance team in your pocket — trainer, nutritionist, PT, and more.
        </p>
      </div>

      {/* Shared-context explainer — the differentiator. */}
      <Card className="border-primary/30 bg-gradient-to-br from-primary/10 to-transparent" data-testid="card-shared-context">
        <CardContent className="p-4">
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-primary shrink-0" />
            <h2 className="font-black uppercase tracking-wide text-sm">One brain. Every specialist.</h2>
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            Your coaches aren't separate apps. They share the same memory and a single daily
            read on your body — so your nutritionist knows what your PT flagged, and your
            recovery coach knows what you trained. Advice never contradicts itself.
          </p>
          <div className="flex items-center gap-1.5 mt-3 text-[11px] font-semibold text-primary">
            <Link2 className="h-3.5 w-3.5" />
            Shared context across every coach
          </div>
        </CardContent>
      </Card>

      {/* Primary CTA: the unified chat. */}
      <Button
        className="w-full h-12 font-black uppercase tracking-wider"
        onClick={() => setLocation("/aithos-coach")}
        data-testid="button-open-chat"
      >
        <MessageCircle className="h-4 w-4 mr-2" />
        Talk to your coach
      </Button>

      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground pt-1">
        Meet the team
      </p>

      <div className="space-y-3">
        {TEAM.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.href}
              type="button"
              onClick={() => setLocation(m.href)}
              className="w-full text-left"
              data-testid={m.testid}
            >
              <Card className="hover:border-primary/40 transition-colors">
                <CardContent className="p-4 flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl bg-card border border-border/60 flex items-center justify-center shrink-0 ${m.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold truncate">{m.name}</h3>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                        {m.specialty}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{m.blurb}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0 mt-1" />
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>
    </div>
  );
}
