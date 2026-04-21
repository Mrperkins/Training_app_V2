import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Dumbbell, ChevronRight, Zap, Clock, Flame, Pencil, Info,
  Video, Bot, ClipboardList, CheckCircle2, Timer, Sparkles, Pill
} from "lucide-react";
import { WeeklyCheckinCard } from "@/components/weekly-checkin-card";
import { MorningCheckInCard } from "@/components/morning-checkin-card";
import { NsvCelebrationCard } from "@/components/nsv-celebration-card";
import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Exercise } from "@shared/schema";

import imgChest from "@/assets/images/exercise-chest.webp";
import imgBack from "@/assets/images/exercise-back.webp";
import imgShoulders from "@/assets/images/exercise-shoulders.webp";
import imgQuads from "@/assets/images/exercise-quads.webp";
import imgHamstrings from "@/assets/images/exercise-hamstrings.webp";
import imgGlutes from "@/assets/images/exercise-glutes.webp";
import imgBiceps from "@/assets/images/exercise-biceps.webp";
import imgTriceps from "@/assets/images/exercise-triceps.webp";
import imgCore from "@/assets/images/exercise-core.webp";
import imgCalves from "@/assets/images/exercise-calves.webp";
import imgTraps from "@/assets/images/exercise-traps.webp";
import imgDefault from "@/assets/images/exercise-default.webp";

const MUSCLE_IMAGES: Record<string, string> = {
  chest: imgChest,
  back: imgBack,
  shoulders: imgShoulders,
  quads: imgQuads,
  hamstrings: imgHamstrings,
  glutes: imgGlutes,
  biceps: imgBiceps,
  triceps: imgTriceps,
  core: imgCore,
  calves: imgCalves,
  traps: imgTraps,
  full_body: imgDefault,
};

interface DashboardData {
  activeProgram: any;
  program: any;
  totalWorkouts: number;
  recentWorkouts: {
    id: number;
    completedAt: string;
    duration: number | null;
    dayLabel: string;
    volume: number;
    totalReps: number;
    totalSets: number;
  }[];
  todayExercises: {
    id: number;
    name: string;
    muscleGroup: string;
    sets: number;
    reps: string;
  }[];
  latestBody: any;
  bodyEntries: any[];
}

interface AdherenceData {
  completionRate: number;
  exerciseCompletionRate: number;
  currentStreak: number;
  longestStreak: number;
  effortScore: number;
  totalWorkouts: number;
  totalSets: number;
  totalVolume: number;
  badges: any[];
}

const AI_TOOLS = [
  { href: "/video-coach", icon: Video, label: "Video Coach", color: "text-red-500", bg: "bg-red-500/10" },
  { href: "/ai-spotter", icon: Bot, label: "AI Spotter", color: "text-blue-500", bg: "bg-blue-500/10" },
  { href: "/ai-program", icon: Zap, label: "AI Program", color: "text-amber-500", bg: "bg-amber-500/10" },
  { href: "/customize-plan", icon: Pencil, label: "Customize", color: "text-purple-500", bg: "bg-purple-500/10" },
];

function AIToolsSection() {
  const [, setLocation] = useLocation();
  return (
    <div className="px-4 pt-6 animate-fade-in-up">
      <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2.5" data-testid="text-section-ai-coaching">AI Coaching</h2>
      <div className="grid grid-cols-4 gap-2">
        {AI_TOOLS.map((tool) => (
          <button
            key={tool.href}
            onClick={() => setLocation(tool.href)}
            className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-card border border-border/30 transition-colors"
            data-testid={`tool-${tool.label.toLowerCase().replace(/\s+/g, "-")}`}
          >
            <div className={`w-10 h-10 rounded-xl ${tool.bg} flex items-center justify-center`}>
              <tool.icon className={`h-5 w-5 ${tool.color}`} />
            </div>
            <span className="text-[10px] font-semibold text-muted-foreground leading-tight text-center">{tool.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const PHASE_LABELS: Record<string, string> = {
  powerbuilding: "Powerbuilding",
  fundamentals_fullbody: "Full Body",
  fundamentals_upper_lower: "Upper/Lower",
  fundamentals_bodypart: "Body Part Split",
  recomp: "Recomp",
};

function getPhaseLabel(week: number, totalWeeks: number): string {
  const pct = week / totalWeeks;
  if (pct <= 0.25) return "Base";
  if (pct <= 0.5) return "Load";
  if (pct <= 0.75) return "Load+";
  if (pct <= 0.9) return "Pre-Peak";
  return "Peak";
}

function getDayLabel(): string {
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return days[new Date().getDay()];
}

function WeekCalendar() {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const days = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const weekDates = useMemo(() => {
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - dayOfWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      return { day: days[i], date: d.getDate(), isToday: i === dayOfWeek };
    });
  }, []);

  return (
    <div className="flex items-center justify-between px-2 py-3" data-testid="calendar-week-strip">
      {weekDates.map((d, i) => (
        <div key={i} className="flex flex-col items-center gap-1 flex-1">
          <span className="text-[11px] text-muted-foreground font-medium">{d.day}</span>
          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
            d.isToday
              ? "bg-foreground text-background"
              : "text-muted-foreground"
          }`}>
            {d.date}
          </div>
          {d.isToday && <div className="w-1.5 h-1.5 rounded-full bg-destructive" />}
        </div>
      ))}
    </div>
  );
}

function PlanOverviewModal({ open, onClose, program, activeProgram, totalWorkouts }: {
  open: boolean;
  onClose: () => void;
  program: any;
  activeProgram: any;
  totalWorkouts: number;
}) {
  if (!program || !activeProgram) return null;
  const currentWeek = activeProgram.currentWeek;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            PLAN OVERVIEW
            <Info className="h-4 w-4 text-muted-foreground" />
          </DialogTitle>
        </DialogHeader>
        <div className="relative space-y-3 pl-6">
          <div className="absolute left-2.5 top-0 bottom-0 w-0.5 bg-border" />
          {Array.from({ length: program.totalWeeks }, (_, i) => {
            const weekNum = i + 1;
            const isCurrentWeek = weekNum === currentWeek;
            const isPast = weekNum < currentWeek;
            const phase = getPhaseLabel(weekNum, program.totalWeeks);

            return (
              <div key={weekNum} className={`relative rounded-md p-3 ${isCurrentWeek ? "ring-2 ring-destructive bg-card" : "bg-card/50"}`}>
                <div className={`absolute -left-[14px] top-4 w-3 h-3 rounded-full border-2 ${
                  isPast ? "bg-destructive border-destructive" : isCurrentWeek ? "bg-destructive border-destructive" : "bg-muted border-border"
                }`} />
                <p className="text-sm font-bold">
                  <span className="text-destructive">|</span> Week {weekNum} - {phase}
                </p>
                <div className="flex gap-2 mt-2">
                  {Array.from({ length: program.daysPerWeek }, (_, d) => {
                    const dayNum = d + 1;
                    const isCompleted = isPast || (isCurrentWeek && dayNum < activeProgram.currentDay);
                    const isCurrent = isCurrentWeek && dayNum === activeProgram.currentDay;
                    return (
                      <div key={d} className={`px-3 py-1 rounded-md text-xs font-semibold ${
                        isCompleted ? "bg-muted text-primary" : isCurrent ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                      }`}>
                        {isCompleted ? "✓" : `Day ${dayNum}`}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface EnrichedAssignment {
  id: number;
  programId: number | null;
  programName: string | null;
  customWorkoutJson: { exercises: Array<{ name: string; sets: number; reps: string; rpe: number }> } | null;
  note: string | null;
  isActive: boolean;
  seenByClient: boolean;
  coachName: string;
  assignedAt: string | null;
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/me/assignments"] }),
  });

  const active = assignments?.filter(a => a.isActive) ?? [];
  if (!active.length) return null;
  const unseenCount = active.filter(a => !a.seenByClient).length;

  return (
    <div className="px-4 pt-3" data-testid="section-dashboard-coach-assignments">
      <div className="flex items-center gap-2 mb-2">
        <ClipboardList className="h-3.5 w-3.5 text-amber-400" />
        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">From Your Coach</span>
        {unseenCount > 0 && (
          <Badge className="text-[9px] bg-amber-500 text-black border-0 font-bold ml-auto">{unseenCount} New</Badge>
        )}
      </div>
      <div className="space-y-2">
        {active.map(a => (
          <Card key={a.id} className="border-amber-600/30 bg-gradient-to-r from-amber-950/40 to-transparent" data-testid={`card-dashboard-assignment-${a.id}`}>
            <CardContent className="p-3 flex items-center gap-2">
              {a.programId ? (
                <Dumbbell className="h-4 w-4 text-amber-400 shrink-0" />
              ) : (
                <ClipboardList className="h-4 w-4 text-amber-400 shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate" data-testid={`text-dashboard-assignment-name-${a.id}`}>
                  {a.programName || "Custom Workout"}
                </p>
                {a.note && <p className="text-[10px] text-muted-foreground italic truncate">"{a.note}"</p>}
              </div>
              {!a.seenByClient && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-amber-400 shrink-0"
                  onClick={() => seenMutation.mutate(a.id)}
                  data-testid={`button-dashboard-seen-${a.id}`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const [showPlanOverview, setShowPlanOverview] = useState(false);
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard"],
  });
  const { data: adherenceData } = useQuery<AdherenceData>({
    queryKey: ["/api/adherence"],
  });
  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });
  const { data: topInsight } = useQuery<{ insight: { supplementId: number; supplementName: string; text: string } | null }>({
    queryKey: ["/api/supplements/top-insight"],
  });

  const exerciseMap = useMemo(() => {
    const map = new Map<string, Exercise>();
    exercises?.forEach(e => map.set(e.name, e));
    return map;
  }, [exercises]);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <div className="shimmer-loading h-10 w-48 rounded-lg" />
        <div className="shimmer-loading h-16 w-full rounded-xl" />
        <div className="shimmer-loading h-44 w-full rounded-xl" />
        <div className="shimmer-loading h-48 w-full rounded-xl" />
      </div>
    );
  }

  const hasProgram = data?.activeProgram && data?.program;
  const currentWeek = hasProgram ? data.activeProgram.currentWeek : 1;
  const totalWeeks = hasProgram ? data.program.totalWeeks : 1;
  const phaseLabel = getPhaseLabel(currentWeek, totalWeeks);
  const dayName = getDayLabel();
  const workoutType = hasProgram ? (PHASE_LABELS[data.program.type] || data.program.name) : "Training";
  const exerciseCount = data?.todayExercises?.length || 0;

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <WeekCalendar />

      <MorningCheckInCard />

      {topInsight?.insight && (
        <div className="px-4 pt-3" data-testid="section-supplement-insight">
          <Card
            className="border-[hsl(280,90%,70%)]/30 bg-gradient-to-r from-[hsl(280,90%,70%)]/10 to-transparent cursor-pointer hover-elevate"
            onClick={() => setLocation("/nutrition")}
            data-testid="card-supplement-insight"
          >
            <CardContent className="p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[hsl(280,90%,70%)]/15 flex items-center justify-center shrink-0">
                <Pill className="h-4 w-4 text-[hsl(280,90%,70%)]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate" data-testid="text-insight-supplement">{topInsight.insight.supplementName}</div>
                <div className="flex items-center gap-1 text-[11px] text-[hsl(280,90%,70%)]" data-testid="text-insight-text">
                  <Sparkles className="h-3 w-3" />{topInsight.insight.text}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </CardContent>
          </Card>
        </div>
      )}

      <div className="animate-fade-in-up">
        <WeeklyCheckinCard />
      </div>

      <CoachAssignmentBanner />

      <NsvCelebrationCard />

      <div className="px-4 pt-3" data-testid="section-quick-session">
        <Card
          className="border-amber-500/30 bg-gradient-to-r from-amber-950/40 to-transparent cursor-pointer hover-elevate"
          onClick={() => setLocation("/micro")}
          data-testid="card-quick-session"
        >
          <CardContent className="p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <Timer className="h-4 w-4 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold">Got 10 minutes?</p>
              <p className="text-[11px] text-muted-foreground">AI-built micro session — bodyweight or whatever you have.</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </CardContent>
        </Card>
      </div>

      {hasProgram ? (
        <>
          <div className="text-center py-4 space-y-1 animate-fade-in-up" data-testid="section-workout-header">
            <p className="text-xs font-bold text-destructive uppercase tracking-widest">
              Week {currentWeek}/{totalWeeks} - {phaseLabel}
            </p>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-xl font-black uppercase tracking-tight" data-testid="text-dashboard-title">
                {dayName.toUpperCase()}'S WORKOUT
              </h1>
              <button
                onClick={() => setShowPlanOverview(true)}
                className="p-1.5 rounded-full hover:bg-muted/50 transition-colors"
                data-testid="button-edit-plan"
              >
                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground font-medium">{workoutType}</p>
          </div>

          <div className="flex items-center justify-center gap-6 py-2 text-sm animate-fade-in-up stagger-1" data-testid="section-workout-stats">
            <div className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold">{exerciseCount} Exercises</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="font-semibold text-muted-foreground">{Math.max(exerciseCount * 8, 30)} Min</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-orange-500" />
              <span className="font-semibold text-muted-foreground">{Math.max(exerciseCount * 50, 200)} Cal</span>
            </div>
          </div>

          {data.todayExercises.length > 0 && (
            <div className="px-4 space-y-3 animate-fade-in-up stagger-2">
              {data.todayExercises.map((ex, i) => {
                const muscleImg = MUSCLE_IMAGES[ex.muscleGroup] || imgDefault;
                return (
                  <Card
                    key={ex.id}
                    className="overflow-hidden premium-card"
                    data-testid={`card-exercise-preview-${i}`}
                  >
                    <div className="relative">
                      <div className="aspect-[16/9] relative overflow-hidden">
                        <img
                          src={muscleImg}
                          alt={ex.muscleGroup}
                          className="absolute inset-0 w-full h-full object-cover"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />
                        <div className="absolute top-3 left-3 flex items-center gap-2">
                          <Badge className="bg-white/15 text-white border-0 text-[9px] font-bold uppercase tracking-wider backdrop-blur-sm">
                            {ex.muscleGroup.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <div className="absolute bottom-0 left-0 right-0 p-3">
                          <p className="text-base font-black text-white drop-shadow-lg">{ex.name}</p>
                          <p className="text-xs font-medium text-white/70 mt-0.5">
                            {ex.sets} sets x {ex.reps} reps
                          </p>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          <div className="px-4 pt-6 pb-2 animate-fade-in-up stagger-3">
            <Button
              className="w-full h-14 text-base font-black uppercase tracking-wider rounded-2xl shadow-lg"
              size="lg"
              onClick={() => setLocation("/workout")}
              data-testid="button-start-workout"
            >
              START WORKOUT
            </Button>
          </div>

          {adherenceData && adherenceData.totalWorkouts > 0 && (
            <div className="px-4 pt-4 animate-fade-in-up stagger-4">
              <Card data-testid="card-adherence-summary">
                <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-orange-500/10 flex items-center justify-center">
                      <Flame className="h-4.5 w-4.5 text-orange-500" />
                    </div>
                    <div>
                      <span className="text-lg font-extrabold stat-number" data-testid="text-dashboard-streak">{adherenceData.currentStreak}</span>
                      <p className="text-[10px] text-muted-foreground font-medium -mt-0.5">Week Streak</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div>
                      <span className="text-lg font-extrabold stat-number" data-testid="text-dashboard-completion">{adherenceData.completionRate}%</span>
                      <p className="text-[10px] text-muted-foreground font-medium -mt-0.5">Completion</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div>
                      <span className="text-lg font-extrabold stat-number">{data.totalWorkouts}</span>
                      <p className="text-[10px] text-muted-foreground font-medium -mt-0.5">Workouts</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {data.recentWorkouts.length > 0 && (
            <div className="px-4 pt-4 animate-fade-in-up stagger-5">
              <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3" data-testid="text-recent-label">Recent Sessions</h2>
              <div className="space-y-2">
                {data.recentWorkouts.slice(0, 3).map((w) => (
                  <Card key={w.id} className="premium-card" data-testid={`card-recent-workout-${w.id}`}>
                    <CardContent className="p-3.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{w.dayLabel}</p>
                          <p className="text-[10px] text-muted-foreground font-medium">
                            {new Date(w.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          </p>
                        </div>
                        <div className="flex items-center gap-5 flex-wrap">
                          {w.duration && (
                            <div className="text-right">
                              <p className="text-xs font-bold stat-number">{w.duration}m</p>
                              <p className="text-[9px] text-muted-foreground font-medium">Duration</p>
                            </div>
                          )}
                          <div className="text-right">
                            <p className="text-xs font-bold stat-number">{w.volume.toLocaleString()}</p>
                            <p className="text-[9px] text-muted-foreground font-medium">Volume</p>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          <AIToolsSection />

          <PlanOverviewModal
            open={showPlanOverview}
            onClose={() => setShowPlanOverview(false)}
            program={data.program}
            activeProgram={data.activeProgram}
            totalWorkouts={data.totalWorkouts}
          />
        </>
      ) : (
        <div className="px-4 pt-8">
          <Card className="overflow-hidden animate-fade-in-up" data-testid="card-no-program">
            <CardContent className="py-14 text-center space-y-5">
              <div className="mx-auto w-20 h-20 rounded-2xl gradient-primary flex items-center justify-center shadow-lg">
                <Dumbbell className="h-10 w-10 text-primary-foreground" />
              </div>
              <div>
                <p className="font-extrabold text-xl tracking-tight">No Active Program</p>
                <p className="text-sm text-muted-foreground mt-1.5">Choose a program to get started</p>
              </div>
              <Button
                size="lg"
                className="h-14 px-8 rounded-2xl font-black uppercase tracking-wider"
                onClick={() => setLocation("/programs")}
                data-testid="button-choose-program"
              >
                Browse Programs
              </Button>
            </CardContent>
          </Card>
          <AIToolsSection />
        </div>
      )}
    </div>
  );
}
