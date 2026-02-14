import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ProgramWorkout, ProgramExercise, Exercise, SetLog } from "@shared/schema";
import { ArrowLeft, Check, ChevronDown, ChevronUp, Dumbbell, TrendingUp, Info } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface SetEntry {
  setNumber: number;
  weight: string;
  reps: string;
  rpe: string;
  completed: boolean;
}

export default function Workout() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [workoutLogId, setWorkoutLogId] = useState<number | null>(null);
  const [expandedExercise, setExpandedExercise] = useState<number | null>(null);
  const [sets, setSets] = useState<Record<number, SetEntry[]>>({});
  const [startTime] = useState(Date.now());

  const { data: activeProgram, isLoading: loadingActive } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const exerciseMap = new Map<number, Exercise>();
  exercises?.forEach(e => exerciseMap.set(e.id, e));

  const programId = activeProgram?.programId;
  const currentWeek = activeProgram?.currentWeek || 1;
  const currentDay = activeProgram?.currentDay || 1;

  const { data: workouts } = useQuery<ProgramWorkout[]>({
    queryKey: ["/api/programs", programId, "workouts"],
    enabled: !!programId,
  });

  const todayWorkout = (() => {
    if (!workouts) return undefined;
    const exact = workouts.find(w => w.weekNumber === currentWeek && w.dayNumber === currentDay);
    if (exact) return exact;
    const availableWeeks = Array.from(new Set(workouts.map(w => w.weekNumber))).sort((a, b) => a - b);
    let templateWeek = availableWeeks[0];
    for (const aw of availableWeeks) {
      if (aw <= currentWeek) templateWeek = aw;
    }
    return workouts.find(w => w.weekNumber === templateWeek && w.dayNumber === currentDay);
  })();

  const { data: programExercises } = useQuery<ProgramExercise[]>({
    queryKey: ["/api/program-workouts", todayWorkout?.id, "exercises"],
    enabled: !!todayWorkout?.id,
  });

  const sorted = programExercises?.sort((a, b) => a.orderIndex - b.orderIndex) || [];

  useEffect(() => {
    if (sorted.length > 0 && Object.keys(sets).length === 0) {
      const initial: Record<number, SetEntry[]> = {};
      sorted.forEach(pe => {
        initial[pe.id] = Array.from({ length: pe.sets }, (_, i) => ({
          setNumber: i + 1,
          weight: "",
          reps: pe.reps,
          rpe: pe.rpe?.toString() || "",
          completed: false,
        }));
      });
      setSets(initial);
      if (expandedExercise === null && sorted.length > 0) {
        setExpandedExercise(sorted[0].id);
      }
    }
  }, [sorted]);

  const createWorkoutLogMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/workout-logs", {
        userProgramId: activeProgram.id,
        programWorkoutId: todayWorkout!.id,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      setWorkoutLogId(data.id);
    },
  });

  const saveSetMutation = useMutation({
    mutationFn: async (data: {
      workoutLogId: number;
      programExerciseId: number;
      exerciseId: number;
      setNumber: number;
      weight: number;
      reps: number;
      rpe: number;
      completed: boolean;
    }) => {
      const res = await apiRequest("POST", "/api/set-logs", data);
      return res.json();
    },
  });

  const finishWorkoutMutation = useMutation({
    mutationFn: async () => {
      const duration = Math.round((Date.now() - startTime) / 60000);
      await apiRequest("PATCH", `/api/workout-logs/${workoutLogId}`, { duration });
      const program = await (await fetch(`/api/programs/${programId}`)).json();
      let nextDay = currentDay + 1;
      let nextWeek = currentWeek;
      if (nextDay > program.daysPerWeek) {
        nextDay = 1;
        nextWeek = currentWeek + 1;
        if (nextWeek > program.totalWeeks) {
          nextWeek = program.totalWeeks;
        }
      }
      await apiRequest("PATCH", `/api/user-programs/${activeProgram.id}`, {
        currentWeek: nextWeek,
        currentDay: nextDay,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Workout Complete!", description: "Great session! Keep pushing." });
      setLocation("/");
    },
  });

  useEffect(() => {
    if (activeProgram && todayWorkout && !workoutLogId) {
      createWorkoutLogMutation.mutate();
    }
  }, [activeProgram, todayWorkout]);

  const handleSetUpdate = (peId: number, setIndex: number, field: keyof SetEntry, value: string | boolean) => {
    setSets(prev => {
      const updated = { ...prev };
      updated[peId] = [...(updated[peId] || [])];
      updated[peId][setIndex] = { ...updated[peId][setIndex], [field]: value };
      return updated;
    });
  };

  const handleCompleteSet = async (pe: ProgramExercise, setIndex: number) => {
    const setEntry = sets[pe.id]?.[setIndex];
    if (!setEntry || !workoutLogId) return;

    handleSetUpdate(pe.id, setIndex, "completed", true);

    await saveSetMutation.mutateAsync({
      workoutLogId,
      programExerciseId: pe.id,
      exerciseId: pe.exerciseId,
      setNumber: setEntry.setNumber,
      weight: parseFloat(setEntry.weight) || 0,
      reps: parseInt(setEntry.reps) || 0,
      rpe: parseFloat(setEntry.rpe) || 0,
      completed: true,
    });

    const allSets = sets[pe.id] || [];
    const allCompleted = allSets.every((s, i) =>
      i === setIndex ? true : s.completed
    );
    if (allCompleted) {
      const currentIndex = sorted.findIndex(s => s.id === pe.id);
      if (currentIndex < sorted.length - 1) {
        setExpandedExercise(sorted[currentIndex + 1].id);
      }
    }
  };

  const handleFinish = () => {
    finishWorkoutMutation.mutate();
  };

  if (loadingActive) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!activeProgram) {
    return (
      <div className="p-4 pb-24 text-center space-y-4 max-w-lg mx-auto">
        <Dumbbell className="h-12 w-12 mx-auto text-muted-foreground" />
        <p className="font-semibold">No Active Program</p>
        <p className="text-sm text-muted-foreground">Select a program first</p>
        <Button onClick={() => setLocation("/programs")} data-testid="button-go-programs">Choose Program</Button>
      </div>
    );
  }

  if (!todayWorkout) {
    return (
      <div className="p-4 pb-24 text-center space-y-4 max-w-lg mx-auto">
        <Check className="h-12 w-12 mx-auto text-primary" />
        <p className="font-semibold">Program Complete!</p>
        <p className="text-sm text-muted-foreground">You've finished all scheduled workouts</p>
        <Button onClick={() => setLocation("/programs")} data-testid="button-new-program">Start New Program</Button>
      </div>
    );
  }

  const allDone = sorted.every(pe =>
    sets[pe.id]?.every(s => s.completed)
  );

  return (
    <div className="p-4 pb-24 space-y-3 max-w-lg mx-auto">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back-workout">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-lg font-bold" data-testid="text-workout-title">{todayWorkout.dayLabel}</h1>
          <p className="text-xs text-muted-foreground">Week {currentWeek} - Day {currentDay}</p>
        </div>
      </div>

      {sorted.map((pe, peIndex) => {
        const exercise = exerciseMap.get(pe.exerciseId);
        const isExpanded = expandedExercise === pe.id;
        const exerciseSets = sets[pe.id] || [];
        const completedCount = exerciseSets.filter(s => s.completed).length;
        const allSetsComplete = completedCount === exerciseSets.length;

        return (
          <Card key={pe.id} data-testid={`card-exercise-${pe.id}`}>
            <CardHeader
              className="pb-2 cursor-pointer"
              onClick={() => setExpandedExercise(isExpanded ? null : pe.id)}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm text-muted-foreground">{peIndex + 1}</span>
                  <CardTitle className="text-base truncate">{exercise?.name || "Exercise"}</CardTitle>
                  {allSetsComplete && <Check className="h-4 w-4 text-primary shrink-0" />}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-muted-foreground">{completedCount}/{pe.sets}</span>
                  {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </div>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Badge variant="secondary">{pe.sets}x{pe.reps}</Badge>
                {pe.rpe && <Badge variant="secondary">RPE {pe.rpe}</Badge>}
                {pe.restTime && <Badge variant="secondary">{pe.restTime}</Badge>}
              </div>
            </CardHeader>
            {isExpanded && (
              <CardContent className="space-y-3">
                {exercise && (
                  <div className="flex gap-2 flex-wrap">
                    <Badge variant="outline" className="text-xs">{exercise.muscleGroup.replace(/_/g, " ")}</Badge>
                    <Badge variant="outline" className="text-xs">{exercise.equipment}</Badge>
                  </div>
                )}
                {pe.notes && (
                  <p className="text-xs text-muted-foreground">{pe.notes}</p>
                )}
                {exercise && (
                  <ExerciseAlternatives exercise={exercise} />
                )}
                <PreviousPerformance exerciseId={pe.exerciseId} targetReps={pe.reps} targetRpe={pe.rpe} />
                <div className="space-y-2">
                  <div className="grid grid-cols-[2rem_1fr_1fr_1fr_2.5rem] gap-2 text-xs text-muted-foreground font-medium">
                    <span>Set</span>
                    <span>Weight</span>
                    <span>Reps</span>
                    <span>RPE</span>
                    <span></span>
                  </div>
                  {exerciseSets.map((setEntry, si) => (
                    <div key={si} className="grid grid-cols-[2rem_1fr_1fr_1fr_2.5rem] gap-2 items-center">
                      <span className="text-sm font-medium text-center">{si + 1}</span>
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder="lbs"
                        value={setEntry.weight}
                        onChange={e => handleSetUpdate(pe.id, si, "weight", e.target.value)}
                        disabled={setEntry.completed}
                        className="text-center"
                        data-testid={`input-weight-${pe.id}-${si}`}
                      />
                      <Input
                        type="number"
                        inputMode="numeric"
                        placeholder={pe.reps}
                        value={setEntry.reps}
                        onChange={e => handleSetUpdate(pe.id, si, "reps", e.target.value)}
                        disabled={setEntry.completed}
                        className="text-center"
                        data-testid={`input-reps-${pe.id}-${si}`}
                      />
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder={pe.rpe?.toString() || ""}
                        value={setEntry.rpe}
                        onChange={e => handleSetUpdate(pe.id, si, "rpe", e.target.value)}
                        disabled={setEntry.completed}
                        className="text-center"
                        data-testid={`input-rpe-${pe.id}-${si}`}
                      />
                      <Button
                        size="icon"
                        variant={setEntry.completed ? "default" : "outline"}
                        onClick={() => handleCompleteSet(pe, si)}
                        disabled={setEntry.completed || saveSetMutation.isPending}
                        data-testid={`button-complete-set-${pe.id}-${si}`}
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            )}
          </Card>
        );
      })}

      {allDone && sorted.length > 0 && (
        <Button
          className="w-full"
          size="lg"
          onClick={handleFinish}
          disabled={finishWorkoutMutation.isPending}
          data-testid="button-finish-workout"
        >
          <Check className="mr-2 h-5 w-5" />
          Finish Workout
        </Button>
      )}
    </div>
  );
}

function PreviousPerformance({ exerciseId, targetReps, targetRpe }: { exerciseId: number; targetReps: string; targetRpe: number | null }) {
  const { data: lastSets } = useQuery<SetLog[]>({
    queryKey: ["/api/exercises", exerciseId, "last-sets"],
  });

  if (!lastSets || lastSets.length === 0) return null;

  const best = lastSets.reduce((max, s) => (s.weight || 0) > (max.weight || 0) ? s : max, lastSets[0]);
  const lastWeight = best.weight || 0;
  const lastReps = best.reps || 0;
  const lastRpe = best.rpe || 10;
  const target = parseInt(targetReps) || lastReps;

  let suggestion = "";
  if (lastWeight > 0) {
    if (lastRpe < (targetRpe || 8) && lastReps >= target) {
      const increase = lastWeight < 100 ? 5 : 10;
      suggestion = `Add ${increase}lbs (${lastWeight + increase}lbs)`;
    } else if (lastReps < target) {
      suggestion = `Same weight, aim for ${target} reps`;
    } else {
      suggestion = `Maintain ${lastWeight}lbs, focus on form`;
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <TrendingUp className="h-3 w-3" />
        <span>Last: {lastWeight}lbs x {lastReps} @ RPE {lastRpe}</span>
      </div>
      {suggestion && (
        <div className="text-xs text-primary font-medium pl-5">{suggestion}</div>
      )}
    </div>
  );
}

function ExerciseAlternatives({ exercise }: { exercise: Exercise }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-xs gap-1" data-testid={`button-alternatives-${exercise.id}`}>
          <Info className="h-3 w-3" />
          Guide & Alternatives
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{exercise.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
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
          {exercise.alternatives && exercise.alternatives.length > 0 && (
            <div>
              <p className="text-sm font-medium mb-2">Alternatives</p>
              <div className="space-y-1">
                {exercise.alternatives.map((alt, i) => (
                  <div key={i} className="flex items-center gap-2 py-2 border-b border-border last:border-0">
                    <Dumbbell className="h-4 w-4 text-muted-foreground shrink-0" />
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
