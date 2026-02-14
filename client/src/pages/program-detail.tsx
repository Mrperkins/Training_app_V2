import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation, useParams } from "wouter";
import type { Program, ProgramWorkout, ProgramExercise, Exercise } from "@shared/schema";
import { ArrowLeft, Dumbbell } from "lucide-react";

export default function ProgramDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const programId = Number(id);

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

  const week1Workouts = workouts?.filter(w => w.weekNumber === 1).sort((a, b) => a.dayNumber - b.dayNumber) || [];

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

      <div className="flex gap-2 text-sm text-muted-foreground">
        <Badge variant="secondary">{program.daysPerWeek}x/week</Badge>
        <Badge variant="secondary">{program.totalWeeks} weeks</Badge>
      </div>

      <p className="text-sm text-muted-foreground">{program.description}</p>

      <h2 className="text-lg font-semibold pt-2">Week 1 Preview</h2>

      {week1Workouts.map(workout => (
        <WorkoutCard
          key={workout.id}
          workout={workout}
          exerciseMap={exerciseMap}
        />
      ))}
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
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Dumbbell className="h-4 w-4 text-primary" />
          Day {workout.dayNumber}: {workout.dayLabel}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {sorted.map((pe, i) => {
            const exercise = exerciseMap.get(pe.exerciseId);
            return (
              <div key={pe.id} className="flex items-center justify-between gap-2 py-1 border-b border-border last:border-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-muted-foreground w-4 shrink-0">{i + 1}</span>
                  <span className="text-sm truncate">{exercise?.name || "Unknown"}</span>
                </div>
                <span className="text-xs text-muted-foreground shrink-0">
                  {pe.sets}x{pe.reps} @ RPE {pe.rpe}
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
