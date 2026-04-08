import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Program } from "@shared/schema";
import { ChevronRight, Brain, Sparkles, Clock, Calendar, Dumbbell, ClipboardList, CheckCircle2 } from "lucide-react";

import programPowerbuilding from "../assets/images/program-powerbuilding.webp";
import programFullbody from "../assets/images/program-fullbody.webp";
import programUpperlower from "../assets/images/program-upperlower.webp";
import programBodypart from "../assets/images/program-bodypart.webp";

const PROGRAM_IMAGES: Record<string, string> = {
  powerbuilding: programPowerbuilding,
  fundamentals_fullbody: programFullbody,
  fundamentals_upper_lower: programUpperlower,
  fundamentals_bodypart: programBodypart,
};

const PROGRAM_GOAL: Record<string, string> = {
  powerbuilding: "BUILD STRENGTH",
  fundamentals_fullbody: "GET FIT",
  fundamentals_upper_lower: "BUILD MUSCLE",
  fundamentals_bodypart: "GET LEAN",
};

const PROGRAM_SUBTITLE: Record<string, string> = {
  powerbuilding: "Strength meets size",
  fundamentals_fullbody: "Train every muscle, every session",
  fundamentals_upper_lower: "Classic push-pull-legs balance",
  fundamentals_bodypart: "Maximum volume per muscle",
};

interface EnrichedAssignment {
  id: number;
  programId: number | null;
  programName: string | null;
  customWorkoutJson: { exercises: Array<{ name: string; sets: number; reps: string; rpe: number }> } | null;
  note: string | null;
  isActive: boolean;
  seenByClient: boolean;
  assignedAt: string | null;
  coachName: string;
}

function CoachAssignmentBanner() {
  const { data: assignments } = useQuery<EnrichedAssignment[]>({
    queryKey: ["/api/me/assignments"],
  });

  const seenMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/me/assignments/${id}/seen`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/me/assignments"] });
    },
  });

  const active = assignments?.filter(a => a.isActive) ?? [];
  if (!active.length) return null;

  return (
    <div className="px-4 mb-4 space-y-3" data-testid="section-coach-assignments">
      <div className="flex items-center gap-2">
        <ClipboardList className="h-4 w-4 text-amber-400" />
        <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">From Your Coach</h2>
      </div>
      {active.map(a => (
        <Card key={a.id} className="border-amber-600/30 bg-gradient-to-br from-amber-950/40 to-orange-950/20" data-testid={`card-coach-assignment-${a.id}`}>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-1">
                  {a.programId ? (
                    <Dumbbell className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <ClipboardList className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  )}
                  <p className="text-sm font-bold truncate" data-testid={`text-coach-assignment-name-${a.id}`}>
                    {a.programName || "Custom Workout"}
                  </p>
                  {!a.seenByClient && (
                    <Badge className="ml-1 text-[9px] bg-amber-500 text-black border-0 uppercase font-bold shrink-0">New</Badge>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground">From {a.coachName}</p>
                {a.note && (
                  <p className="text-[11px] text-amber-200/80 italic mt-1">"{a.note}"</p>
                )}
              </div>
              {!a.seenByClient && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-amber-400 shrink-0"
                  onClick={() => seenMutation.mutate(a.id)}
                  data-testid={`button-mark-seen-${a.id}`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            {a.customWorkoutJson?.exercises && a.customWorkoutJson.exercises.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-amber-800/30">
                {a.customWorkoutJson.exercises.map((ex, i) => (
                  <div key={i} className="flex items-center justify-between text-[11px]" data-testid={`row-exercise-${a.id}-${i}`}>
                    <span className="font-medium">{ex.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {ex.sets} × {ex.reps} reps · RPE {ex.rpe}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function Programs() {
  const [, setLocation] = useLocation();

  const { data: programs, isLoading } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: activeProgram } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-56 w-full rounded-xl" />)}
      </div>
    );
  }

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="px-4 pt-4 pb-3">
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-programs-title">Library</h1>
        <p className="text-sm text-muted-foreground mt-0.5" data-testid="text-programs-subtitle">Evidence-based training programs</p>
      </div>

      <CoachAssignmentBanner />

      <div className="space-y-4 px-4 pt-2">
        <button
          className="relative rounded-2xl overflow-hidden cursor-pointer group w-full text-left"
          onClick={() => setLocation("/ai-program")}
          data-testid="card-ai-program-builder"
        >
          <div className="aspect-[5/2] relative bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-950">
            <div className="absolute inset-0 opacity-30">
              <div className="absolute top-6 right-8 w-28 h-28 rounded-full bg-purple-500/40 blur-3xl" />
              <div className="absolute bottom-4 left-8 w-20 h-20 rounded-full bg-cyan-500/30 blur-2xl" />
            </div>
            <div className="absolute inset-0 flex items-center p-6">
              <div className="flex items-center gap-4 w-full">
                <div className="bg-purple-500/20 rounded-2xl p-4">
                  <Brain className="h-8 w-8 text-purple-400" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Sparkles className="h-3 w-3 text-amber-400" />
                    <span className="text-[9px] font-bold uppercase tracking-widest text-amber-400">AI Powered</span>
                  </div>
                  <h3 className="text-lg font-black text-white">Custom Program Builder</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">Answer a few questions, get a personalized plan</p>
                </div>
                <ChevronRight className="h-5 w-5 text-slate-500" />
              </div>
            </div>
          </div>
        </button>

        {programs?.map((program) => {
          const isActive = activeProgram?.programId === program.id;
          const heroImage = PROGRAM_IMAGES[program.type];
          const goal = PROGRAM_GOAL[program.type] || "TRAIN HARD";
          const subtitle = PROGRAM_SUBTITLE[program.type] || program.description || "";

          return (
            <button
              key={program.id}
              className="relative rounded-2xl overflow-hidden cursor-pointer group w-full text-left"
              onClick={() => setLocation(`/programs/${program.id}`)}
              data-testid={`card-program-${program.id}`}
            >
              <div className="aspect-[3/2] relative">
                {heroImage && (
                  <img
                    src={heroImage}
                    alt={program.name}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                {!heroImage && (
                  <div className="absolute inset-0 bg-gradient-to-br from-muted to-muted/50 flex items-center justify-center">
                    <Dumbbell className="h-16 w-16 text-muted-foreground/20" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/5" />

                <div className="absolute top-3 left-3 flex items-center gap-2">
                  {isActive && (
                    <Badge className="bg-primary text-primary-foreground text-[10px] uppercase tracking-wider font-bold border-0">Active</Badge>
                  )}
                </div>

                <div className="absolute top-3 right-3" data-testid={`button-view-program-${program.id}`}>
                  <div className="w-8 h-8 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center">
                    <ChevronRight className="h-4 w-4 text-white" />
                  </div>
                </div>

                <div className="absolute bottom-0 left-0 right-0 p-4 space-y-1.5">
                  <Badge className="bg-white/20 text-white border-0 text-[10px] font-black uppercase tracking-widest backdrop-blur-sm">
                    {goal}
                  </Badge>
                  <h2 className="text-xl font-black text-white leading-tight" data-testid={`text-program-name-${program.id}`}>
                    {program.name}
                  </h2>
                  <p className="text-sm text-white/70 font-medium" data-testid={`text-program-subtitle-${program.id}`}>{subtitle}</p>
                  <div className="flex items-center gap-3 pt-1">
                    <div className="flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-white/50" />
                      <span className="text-[11px] text-white/50 font-medium">{program.totalWeeks} weeks</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Clock className="h-3 w-3 text-white/50" />
                      <span className="text-[11px] text-white/50 font-medium">{program.daysPerWeek}x / week</span>
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
