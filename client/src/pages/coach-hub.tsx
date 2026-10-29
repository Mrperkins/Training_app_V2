/**
 * client/src/pages/coach-hub.tsx
 *
 * Page: Your Coaching Team. Introduces each specialist, lets the athlete ask
 * one directly (opens the shared team chat with that specialist leading), and
 * links to their tools. The "how the team works" claims are implemented in
 * server/team-brain.ts — keep them in sync.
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
  focus: string;           // team-chat focus key (who leads the reply)
  tools: { label: string; href: string }[];
  icon: LucideIcon;
  accent: string;
  testid: string;
}

const TEAM: TeamMember[] = [
  {
    name: "Head Coach", specialty: "Strength & conditioning", focus: "trainer",
    blurb: "Runs your program and pulls the whole team's input into one plan for each day.",
    tools: [{ label: "Programs", href: "/programs" }, { label: "Build with AI", href: "/ai-program" }],
    icon: Dumbbell, accent: "text-primary", testid: "card-coach-trainer",
  },
  {
    name: "Nutritionist", specialty: "Performance nutrition", focus: "nutrition",
    blurb: "Fuelling, macros, meal plans and shopping lists, matched to today's training and recovery.",
    tools: [{ label: "Meal plan", href: "/nutrition/tools?tab=plan" }, { label: "Food log", href: "/nutrition" }],
    icon: Apple, accent: "text-emerald-500", testid: "card-coach-nutrition",
  },
  {
    name: "Recovery Coach", specialty: "Readiness & sleep", focus: "recovery",
    blurb: "Reads your sleep, HRV and soreness and tells the team when to push and when to back off.",
    tools: [{ label: "Routines", href: "/recovery/tools" }, { label: "Check-in", href: "/recovery" }],
    icon: HeartPulse, accent: "text-sky-500", testid: "card-coach-recovery",
  },
  {
    name: "Physical Therapist", specialty: "Pain & rehab", focus: "pt",
    blurb: "Triages aches and builds rehab paths. Pain you report changes what the Head Coach programs.",
    tools: [{ label: "Report pain", href: "/pain-report" }, { label: "Rehab paths", href: "/recovery-coach" }],
    icon: Stethoscope, accent: "text-rose-500", testid: "card-coach-pt",
  },
  {
    name: "Form Coach", specialty: "Technique", focus: "form",
    blurb: "Reviews your lifts on video and gives cues on form and tempo.",
    tools: [{ label: "Film a set", href: "/video-coach" }, { label: "Form audit", href: "/form-audit" }],
    icon: Video, accent: "text-violet-500", testid: "card-coach-form",
  },
  {
    name: "Longevity Coach", specialty: "Healthspan", focus: "longevity",
    blurb: "Tracks the long-game markers: VO₂max, biomarkers and strength durability.",
    tools: [{ label: "Healthspan", href: "/healthspan" }, { label: "Lab uploads", href: "/lab-uploads" }],
    icon: Sparkles, accent: "text-amber-500", testid: "card-coach-longevity",
  },
];

export default function CoachHubPage() {
  const [, setLocation] = useLocation();

  return (
    <div className="pb-24 max-w-lg mx-auto px-4 pt-4 space-y-4">
      <div>
        <h1 className="text-2xl font-medium tracking-tight" data-testid="text-page-title">
          Your Coaching Team
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Six specialists, one shared plan, one conversation.
        </p>
      </div>

      {/* How the team works — every claim here is backed by server/team-brain.ts. */}
      <Card className="border-primary/30 bg-gradient-to-br from-primary/10 to-transparent" data-testid="card-shared-context">
        <CardContent className="p-4">
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-primary shrink-0" />
            <h2 className="font-black uppercase tracking-wide text-sm">One team. One plan.</h2>
          </div>
          <ul className="text-sm text-muted-foreground mt-2 space-y-1.5">
            <li>Every specialist reads the same brief on you: goals, injuries, training, sleep, food and supplements.</li>
            <li>They all work from the same plan for today, so your training, food and recovery advice line up.</li>
            <li>They see what you told the others, so you never repeat yourself. After each workout the team posts a joint debrief.</li>
          </ul>
          <div className="flex items-center gap-1.5 mt-3 text-[11px] font-semibold text-primary">
            <Link2 className="h-3.5 w-3.5" />
            AI coaches, not licensed clinicians
          </div>
        </CardContent>
      </Card>

      <Button
        className="w-full h-12 font-black uppercase tracking-wider"
        onClick={() => setLocation("/aithos-coach")}
        data-testid="button-open-chat"
      >
        <MessageCircle className="h-4 w-4 mr-2" />
        Talk to your team
      </Button>

      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground pt-1">
        Meet the team
      </p>

      <div className="space-y-3">
        {TEAM.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.name} data-testid={m.testid}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl bg-card border border-border/60 flex items-center justify-center shrink-0 ${m.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold truncate">{m.name}</h3>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">{m.specialty}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{m.blurb}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Button size="sm" onClick={() => setLocation(`/aithos-coach?focus=${m.focus}`)} data-testid={`button-ask-${m.focus}`}>
                    Ask <ArrowRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                  {m.tools.map((t) => (
                    <Button key={t.href} size="sm" variant="outline" onClick={() => setLocation(t.href)}>{t.label}</Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
