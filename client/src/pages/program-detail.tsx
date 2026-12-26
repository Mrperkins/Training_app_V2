/**
 * client/src/pages/program-detail.tsx
 *
 * Page: Program Detail. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation, useParams } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Program, ProgramWorkout, ProgramExercise, Exercise } from "@shared/schema";
import { ArrowLeft, Dumbbell, Clock, Target, Info, Repeat, Calendar, BarChart3, ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useState } from "react";
import { programMetaFor } from "@shared/catalog/programs";
import { EQUIPMENT_INFO } from "@shared/equipment";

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

const PROGRAM_META: Record<string, { level: string; duration: string }> = {
  powerbuilding: { level: "Intermediate", duration: "60-90 min workouts" },
  fundamentals_fullbody: { level: "Beginner to Intermediate", duration: "45-60 min workouts" },
  fundamentals_upper_lower: { level: "Beginner to Intermediate", duration: "50-70 min workouts" },
  fundamentals_bodypart: { level: "Beginner to Intermediate", duration: "45-60 min workouts" },
};

const PHASE_INFO: Record<string, { phases: { name: string; description: string; weeks: [number, number] }[] }> = {
  powerbuilding: {
    phases: [
      { name: "Hypertrophy", description: "High volume training to build muscle size. Focus on controlled reps, moderate weight, and progressive overload through volume.", weeks: [1, 5] },
      { name: "Strength", description: "Shift to heavier loads with lower reps. Build peak strength on the big compound lifts while maintaining muscle.", weeks: [6, 10] },
    ],
  },
  fundamentals_fullbody: {
    phases: [
      { name: "Hypertrophy Base", description: "Build a strong foundation with higher rep ranges. Learn movement patterns while developing muscle and work capacity.", weeks: [1, 4] },
      { name: "Strength Base", description: "Progress to heavier loads as your technique improves. Develop raw strength while keeping the muscle you've built.", weeks: [5, 8] },
    ],
  },
  fundamentals_upper_lower: {
    phases: [
      { name: "Hypertrophy Base", description: "Alternate upper and lower days with moderate to high reps. Build muscle across your entire frame with balanced volume.", weeks: [1, 4] },
      { name: "Strength Base", description: "Increase intensity while keeping the upper/lower structure. Push your compound lifts to new personal records.", weeks: [5, 8] },
    ],
  },
  fundamentals_bodypart: {
    phases: [
      { name: "Hypertrophy Base", description: "Dedicated days per muscle group with higher volume. Each session targets a specific area for maximum growth stimulus.", weeks: [1, 4] },
      { name: "Strength Base", description: "Maintain the body part focus while shifting to heavier compound movements. Build strength in your weakest areas.", weeks: [5, 8] },
    ],
  },
};

export default function ProgramDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const programId = Number(id);
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [showWorkouts, setShowWorkouts] = useState(false);

  const { data: program, isLoading: loadingProgram } = useQuery<Program>({
    queryKey: ["/api/programs", programId],
  });

  const { data: activeProgram } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  const { data: workouts, isLoading: loadingWorkouts } = useQuery<ProgramWorkout[]>({
    queryKey: ["/api/programs", programId, "workouts"],
  });

  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const startProgramMutation = useMutation({
    mutationFn: async (progId: number) => {
      const res = await apiRequest("POST", "/api/user-programs", {
        programId: progId,
        currentWeek: 1,
        currentDay: 1,
        isActive: true,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs"] });
      toast({ title: "Program Started", description: "Your new program is ready. Let's train!" });
      setLocation("/");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const exerciseMap = new Map<number, Exercise>();
  exercises?.forEach(e => exerciseMap.set(e.id, e));

  const availableWeeks = Array.from(new Set(workouts?.map(w => w.weekNumber) || [])).sort((a, b) => a - b);

  const templateWeek = (() => {
    if (availableWeeks.length === 0) return 1;
    let tw = availableWeeks[0];
    for (const aw of availableWeeks) {
      if (aw <= selectedWeek) tw = aw;
    }
    return tw;
  })();

  const weekWorkouts = workouts
    ?.filter(w => w.weekNumber === templateWeek)
    .sort((a, b) => a.dayNumber - b.dayNumber) || [];

  if (loadingProgram || loadingWorkouts) {
    return (
      <div className="max-w-lg mx-auto">
        <Skeleton className="h-72 w-full" />
        <div className="p-4 space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="p-4 text-center">
        <p data-testid="text-not-found">Program not found</p>
        <Button variant="outline" onClick={() => setLocation("/programs")} data-testid="button-back-not-found">Back</Button>
      </div>
    );
  }

  const heroImage = PROGRAM_IMAGES[program.type];
  const catalogMeta = programMetaFor(program.type);
  const meta = PROGRAM_META[program.type]
    || (catalogMeta ? { level: catalogMeta.level, duration: `${catalogMeta.duration} workouts` } : { level: "All Levels", duration: "45-60 min" });
  const phases = PHASE_INFO[program.type]?.phases || catalogMeta?.phases || [];
  const kit = (catalogMeta?.needs ?? []).filter(t => t !== "bodyweight");
  const isActive = activeProgram?.programId === program.id;
  const totalWeeks = program.totalWeeks || 1;

  return (
    <div className="pb-24 max-w-lg mx-auto relative">
      <div className="relative aspect-[4/3]">
        {heroImage ? (
          <img
            src={heroImage}
            alt={program.name}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background: "radial-gradient(120% 110% at 100% 0%, color-mix(in srgb, var(--volt) 30%, transparent) 0%, transparent 55%), repeating-linear-gradient(135deg, color-mix(in srgb, var(--volt) 7%, transparent) 0 1px, transparent 1px 14px), var(--ink-3)",
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/20" />

        <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
          <Button aria-label="Back"
            variant="ghost"
            size="icon"
            className="bg-black/30 backdrop-blur-sm text-white"
            onClick={() => setLocation("/programs")}
            data-testid="button-back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-5">
          {catalogMeta && (
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] mb-1" style={{ color: "var(--volt)" }}>
              {catalogMeta.goal}
            </p>
          )}
          <h1 className="text-3xl font-bold text-white leading-tight" data-testid="text-program-name">
            {program.name}
          </h1>
          {kit.length > 0 || catalogMeta ? (
            <div className="flex flex-wrap gap-1.5 mt-3" data-testid="row-program-equipment">
              {(kit.length ? kit.map(t => EQUIPMENT_INFO[t].label) : ["No equipment needed"]).map(label => (
                <span key={label} className="text-[10px] font-semibold uppercase tracking-wider text-white/80 border border-white/20 bg-black/30 rounded px-2 py-0.5">
                  {label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="p-5 space-y-6">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex items-start gap-3">
            <BarChart3 className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold" data-testid="text-stages">{phases.length} Stages</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Calendar className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold" data-testid="text-weeks">{totalWeeks} Weeks</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Dumbbell className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold" data-testid="text-level">{meta.level}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold" data-testid="text-duration">{meta.duration}</p>
            </div>
          </div>
        </div>

        <div className="border-t border-border" />

        <p className="text-sm text-muted-foreground leading-relaxed" data-testid="text-description">
          {program.description}
        </p>

        <div className="border-t border-border" />

        {phases.length > 0 && (
          <div className="space-y-6">
            {phases.map((phase, i) => (
              <div key={i} className="space-y-2" data-testid={`phase-${i}`}>
                <p className="text-xs text-muted-foreground">Stage {i + 1}</p>
                <h3 className="text-lg font-bold">{phase.name}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{phase.description}</p>
                <p className="text-xs text-muted-foreground">Weeks {phase.weeks[0]}-{phase.weeks[1]}</p>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-border" />

        <div>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setShowWorkouts(!showWorkouts)}
            data-testid="button-toggle-workouts"
          >
            {showWorkouts ? "Hide Workouts" : "View Weekly Workouts"}
          </Button>
        </div>

        {showWorkouts && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <Button aria-label="Previous week"
                variant="outline"
                size="icon"
                onClick={() => setSelectedWeek(Math.max(1, selectedWeek - 1))}
                disabled={selectedWeek <= 1}
                data-testid="button-prev-week"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="text-center">
                <p className="text-sm font-bold" data-testid="text-selected-week">Week {selectedWeek}</p>
              </div>
              <Button aria-label="Next week"
                variant="outline"
                size="icon"
                onClick={() => setSelectedWeek(Math.min(totalWeeks, selectedWeek + 1))}
                disabled={selectedWeek >= totalWeeks}
                data-testid="button-next-week"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex gap-1 justify-center flex-wrap">
              {Array.from({ length: totalWeeks }, (_, i) => i + 1).map(w => (
                <Button
                  key={w}
                  variant={w === selectedWeek ? "default" : "outline"}
                  size="sm"
                  className="tabular-nums"
                  onClick={() => setSelectedWeek(w)}
                  data-testid={`button-week-${w}`}
                >
                  {w}
                </Button>
              ))}
            </div>

            {weekWorkouts.map(workout => (
              <WorkoutCard
                key={workout.id}
                workout={workout}
                exerciseMap={exerciseMap}
              />
            ))}
          </div>
        )}
      </div>

      <div
        className="fixed bottom-16 left-0 right-0 z-40 px-4 pb-4"
        style={{
          // Add iOS home-indicator inset on top of the existing 16px bottom-nav
          // offset + 16px pb-4 padding so Start/Restart Program stays tappable.
          paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="max-w-lg mx-auto">
          <Button
            className="w-full rounded-full"
            size="lg"
            onClick={() => startProgramMutation.mutate(program.id)}
            disabled={startProgramMutation.isPending}
            data-testid="button-start-program"
          >
            {isActive ? "Restart Program" : "Start Program"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function WorkoutCard({ workout, exerciseMap }: {
  workout: ProgramWorkout;
  exerciseMap: Map<number, Exercise>;
}) {
  const { data: programExercises } = useQuery<ProgramExercise[]>({
    queryKey: ["/api/program-workouts", workout.id, "exercises"],
  });

  const sorted = programExercises?.sort((a, b) => a.orderIndex - b.orderIndex) || [];

  return (
    <Card data-testid={`card-workout-day-${workout.dayNumber}`}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Dumbbell className="h-4 w-4 text-primary" />
          <span className="text-sm font-bold">Day {workout.dayNumber}: {workout.dayLabel}</span>
        </div>
        {sorted.map((pe, i) => {
          const exercise = exerciseMap.get(pe.exerciseId);
          return <ExerciseRow key={pe.id} pe={pe} exercise={exercise} index={i} />;
        })}
      </CardContent>
    </Card>
  );
}

function ExerciseRow({ pe, exercise, index }: { pe: ProgramExercise; exercise: Exercise | undefined; index: number }) {
  return (
    <div className="py-2 border-b border-border last:border-0" data-testid={`exercise-row-${pe.id}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <span className="text-xs text-muted-foreground mt-0.5 w-4 shrink-0">{index + 1}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-medium">{exercise?.name || "Unknown"}</span>
              {exercise && <ExerciseInfoDialog exercise={exercise} />}
            </div>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Repeat className="h-3 w-3" />
                {pe.sets}x{pe.reps}
              </span>
              {pe.rpe && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Target className="h-3 w-3" />
                  RPE {pe.rpe}
                </span>
              )}
              {pe.restTime && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {pe.restTime}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExerciseInfoDialog({ exercise }: { exercise: Exercise }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-xs gap-1 shrink-0" data-testid={`button-info-${exercise.id}`}>
          <Info className="h-3 w-3" />
          Guide
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{exercise.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-2 flex-wrap">
            <Badge variant="secondary">{exercise.muscleGroup.replace(/_/g, " ")}</Badge>
            <Badge variant="outline">{exercise.equipment}</Badge>
          </div>
          {exercise.description && (
            <p className="text-sm text-muted-foreground">{exercise.description}</p>
          )}
          {exercise.instructions && (
            <div>
              <p className="text-sm font-medium mb-2">How to Perform</p>
              <div className="space-y-1.5">
                {exercise.instructions.split("\n").map((step, i) => (
                  <p key={i} className="text-sm text-muted-foreground leading-relaxed">{step}</p>
                ))}
              </div>
            </div>
          )}
          {exercise.notes && (
            <p className="text-sm text-muted-foreground">{exercise.notes}</p>
          )}
          {exercise.alternatives && exercise.alternatives.length > 0 && (
            <div>
              <p className="text-sm font-medium mb-2">Alternatives</p>
              <div className="space-y-1">
                {exercise.alternatives.map((alt, i) => (
                  <div key={i} className="flex items-center gap-2 py-1.5 border-b border-border last:border-0">
                    <Dumbbell className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="text-sm">{alt}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
