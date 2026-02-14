import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation, useParams } from "wouter";
import type { Program, ProgramWorkout, ProgramExercise, Exercise } from "@shared/schema";
import { ArrowLeft, Dumbbell, ChevronLeft, ChevronRight, Clock, Target, Info, Repeat } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const PHASE_INFO: Record<string, { phases: { name: string; weeks: [number, number] }[] }> = {
  powerbuilding: {
    phases: [
      { name: "Hypertrophy", weeks: [1, 5] },
      { name: "Strength", weeks: [6, 10] },
    ],
  },
  fundamentals_fullbody: {
    phases: [
      { name: "Hypertrophy Base", weeks: [1, 4] },
      { name: "Strength Base", weeks: [5, 8] },
    ],
  },
  fundamentals_upper_lower: {
    phases: [
      { name: "Hypertrophy Base", weeks: [1, 4] },
      { name: "Strength Base", weeks: [5, 8] },
    ],
  },
  fundamentals_bodypart: {
    phases: [
      { name: "Hypertrophy Base", weeks: [1, 4] },
      { name: "Strength Base", weeks: [5, 8] },
    ],
  },
};

function getPhaseForWeek(type: string, week: number): string | null {
  const info = PHASE_INFO[type];
  if (!info) return null;
  for (const phase of info.phases) {
    if (week >= phase.weeks[0] && week <= phase.weeks[1]) return phase.name;
  }
  return null;
}

export default function ProgramDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const programId = Number(id);
  const [selectedWeek, setSelectedWeek] = useState(1);

  const { data: program, isLoading: loadingProgram } = useQuery<Program>({
    queryKey: ["/api/programs", programId],
  });

  const { data: workouts, isLoading: loadingWorkouts } = useQuery<ProgramWorkout[]>({
    queryKey: ["/api/programs", programId, "workouts"],
  });

  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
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

  const totalWeeks = program?.totalWeeks || 1;
  const currentPhase = program ? getPhaseForWeek(program.type, selectedWeek) : null;
  const phases = program ? PHASE_INFO[program.type]?.phases || [] : [];

  if (loadingProgram || loadingWorkouts) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!program) {
    return (
      <div className="p-4 text-center">
        <p>Program not found</p>
        <Button variant="outline" onClick={() => setLocation("/programs")}>Back</Button>
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 space-y-4 max-w-lg mx-auto">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/programs")} data-testid="button-back">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="text-xl font-bold" data-testid="text-program-name">{program.name}</h1>
      </div>

      <p className="text-sm text-muted-foreground">{program.description}</p>

      <div className="flex gap-2 flex-wrap">
        <Badge variant="secondary">{program.daysPerWeek}x/week</Badge>
        <Badge variant="secondary">{program.totalWeeks} weeks</Badge>
      </div>

      {phases.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Program Phases</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {phases.map((phase, i) => (
              <div
                key={i}
                className={`flex items-center justify-between p-2 rounded-md ${
                  selectedWeek >= phase.weeks[0] && selectedWeek <= phase.weeks[1]
                    ? "bg-primary/10 border border-primary/30"
                    : "bg-muted/50"
                }`}
                data-testid={`phase-${i}`}
              >
                <span className="text-sm font-medium">{phase.name}</span>
                <Badge variant="secondary">Weeks {phase.weeks[0]}-{phase.weeks[1]}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between gap-4">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setSelectedWeek(Math.max(1, selectedWeek - 1))}
          disabled={selectedWeek <= 1}
          data-testid="button-prev-week"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-center">
          <div className="text-lg font-bold" data-testid="text-week-number">Week {selectedWeek}</div>
          {currentPhase && (
            <div className="text-xs text-primary font-medium" data-testid="text-phase-name">{currentPhase}</div>
          )}
        </div>
        <Button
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
            className="min-w-[2.5rem]"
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
          displayWeek={selectedWeek}
        />
      ))}
    </div>
  );
}

function WorkoutCard({ workout, exerciseMap, displayWeek }: {
  workout: ProgramWorkout;
  exerciseMap: Map<number, Exercise>;
  displayWeek: number;
}) {
  const { data: programExercises } = useQuery<ProgramExercise[]>({
    queryKey: ["/api/program-workouts", workout.id, "exercises"],
  });

  const sorted = programExercises?.sort((a, b) => a.orderIndex - b.orderIndex) || [];

  return (
    <Card data-testid={`card-workout-day-${workout.dayNumber}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Dumbbell className="h-4 w-4 text-primary" />
          Day {workout.dayNumber}: {workout.dayLabel}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {sorted.map((pe, i) => {
          const exercise = exerciseMap.get(pe.exerciseId);
          return (
            <ExerciseRow key={pe.id} pe={pe} exercise={exercise} index={i} />
          );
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
              {exercise && (
                <ExerciseInfoDialog exercise={exercise} />
              )}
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
