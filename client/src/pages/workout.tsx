import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ProgramWorkout, ProgramExercise, Exercise, SetLog } from "@shared/schema";
import { ArrowLeft, Check, Dumbbell, Play, RotateCcw, Info, ChevronRight, Timer, X, TrendingUp, TrendingDown, Minus, AlertTriangle, Link2, Share2, Video } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface SetEntry {
  setNumber: number;
  weight: string;
  reps: string;
  rpe: string;
  completed: boolean;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function playTimerSound() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const playBeep = (freq: number, startTime: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.3, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + dur);
      osc.start(startTime);
      osc.stop(startTime + dur);
    };
    playBeep(880, ctx.currentTime, 0.15);
    playBeep(880, ctx.currentTime + 0.2, 0.15);
    playBeep(1320, ctx.currentTime + 0.4, 0.3);
  } catch {}
}

function getSmartRestDuration(exercise: Exercise | undefined, pe: ProgramExercise | undefined): number {
  if (pe?.restTime) {
    const match = pe.restTime.match(/(\d+)/);
    if (match) return parseInt(match[1]) * 60;
  }
  if (!exercise) return 120;
  const mg = exercise.muscleGroup.toLowerCase();
  const name = exercise.name.toLowerCase();
  const isCompound = ["squat", "deadlift", "bench press", "overhead press", "barbell row", "pull-up", "chin-up"].some(c => name.includes(c));
  if (isCompound) return 180;
  if (["quads", "back", "chest", "hamstrings", "glutes"].includes(mg)) return 150;
  return 90;
}

function RestTimer({ duration, onComplete, onSkip }: {
  duration: number;
  onComplete: () => void;
  onSkip: () => void;
}) {
  const [remaining, setRemaining] = useState(duration);
  const [totalDuration, setTotalDuration] = useState(duration);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    intervalRef.current = setInterval(() => {
      setRemaining(prev => {
        if (prev <= 1) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          playTimerSound();
          onComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [onComplete]);

  const adjust = (delta: number) => {
    setRemaining(prev => Math.max(0, prev + delta));
    setTotalDuration(prev => Math.max(0, prev + delta));
  };

  const progress = totalDuration > 0 ? (totalDuration - remaining) / totalDuration : 0;
  const circumference = 2 * Math.PI * 72;
  const strokeDashoffset = circumference * (1 - progress);
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;

  return (
    <div className="flex flex-col items-center py-4" data-testid="rest-timer">
      <p className="text-xs text-muted-foreground mb-1 tracking-wider uppercase">Tap to skip</p>
      <p className="text-sm text-muted-foreground mb-2">Rest: {Math.floor(totalDuration / 60)}:{(totalDuration % 60).toString().padStart(2, "0")}min</p>

      <div className="relative cursor-pointer" onClick={onSkip} data-testid="button-skip-timer">
        <svg width="180" height="180" viewBox="0 0 180 180">
          <circle
            cx="90" cy="90" r="72"
            fill="none"
            stroke="hsl(var(--border))"
            strokeWidth="6"
          />
          <circle
            cx="90" cy="90" r="72"
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform="rotate(-90 90 90)"
            className="transition-all duration-1000 ease-linear"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-bold tabular-nums tracking-tight" data-testid="text-timer-display">
            {minutes}:{seconds.toString().padStart(2, "0")}
          </span>
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-8 mt-3">
        <Button
          variant="outline"
          size="icon"
          className="rounded-full"
          onClick={() => adjust(-15)}
          data-testid="button-timer-minus15"
        >
          <span className="text-xs font-bold">-15</span>
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="rounded-full"
          onClick={() => adjust(15)}
          data-testid="button-timer-plus15"
        >
          <span className="text-xs font-bold">+15</span>
        </Button>
      </div>
    </div>
  );
}

export default function Workout() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [workoutLogId, setWorkoutLogId] = useState<number | null>(null);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0);
  const [sets, setSets] = useState<Record<number, SetEntry[]>>({});
  const [startTime] = useState(Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [showRestTimer, setShowRestTimer] = useState(false);
  const [restDuration, setRestDuration] = useState(120);

  useEffect(() => {
    const interval = setInterval(() => {
      setElapsed(Date.now() - startTime);
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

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
      setLocation(`/share/${workoutLogId}`);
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

    const exercise = exerciseMap.get(pe.exerciseId);
    setRestDuration(getSmartRestDuration(exercise, pe));

    const allSets = sets[pe.id] || [];
    const allCompleted = allSets.every((s, i) => i === setIndex ? true : s.completed);
    if (allCompleted) {
      if (currentExerciseIndex < sorted.length - 1) {
        setTimeout(() => setCurrentExerciseIndex(prev => prev + 1), 300);
      }
    } else {
      setShowRestTimer(true);
    }
  };

  const handleRedoSet = (peId: number, setIndex: number) => {
    handleSetUpdate(peId, setIndex, "completed", false);
    handleSetUpdate(peId, setIndex, "weight", "");
  };

  const handleLogAllSets = async (pe: ProgramExercise) => {
    const exerciseSets = sets[pe.id] || [];
    for (let i = 0; i < exerciseSets.length; i++) {
      if (!exerciseSets[i].completed) {
        await handleCompleteSet(pe, i);
      }
    }
  };

  const handleFinish = () => {
    finishWorkoutMutation.mutate();
  };

  const totalVolume = Object.values(sets).flat().filter(s => s.completed).reduce((sum, s) => {
    return sum + (parseFloat(s.weight) || 0) * (parseInt(s.reps) || 0);
  }, 0);

  const totalReps = Object.values(sets).flat().filter(s => s.completed).reduce((sum, s) => {
    return sum + (parseInt(s.reps) || 0);
  }, 0);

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

  const currentPE = sorted[currentExerciseIndex];
  const currentExercise = currentPE ? exerciseMap.get(currentPE.exerciseId) : undefined;
  const currentSets = currentPE ? (sets[currentPE.id] || []) : [];
  const completedSetsCount = currentSets.filter(s => s.completed).length;
  const allCurrentDone = currentSets.length > 0 && currentSets.every(s => s.completed);
  const nextIncompleteSetIndex = currentSets.findIndex(s => !s.completed);

  const allDone = sorted.every(pe => sets[pe.id]?.every(s => s.completed));

  return (
    <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background">
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-3 border-b border-border">
        <Button variant="ghost" size="sm" onClick={() => setLocation("/")} data-testid="button-exit-workout">
          Exit
        </Button>
        <span className="text-xs font-bold tracking-wider uppercase" data-testid="text-exercise-counter">
          Exercise {currentExerciseIndex + 1}/{sorted.length}
        </span>
        <ExerciseListDialog
          sorted={sorted}
          exerciseMap={exerciseMap}
          currentIndex={currentExerciseIndex}
          sets={sets}
          onSelect={setCurrentExerciseIndex}
        />
      </div>

      <div className="grid grid-cols-3 border-b border-border">
        <div className="flex flex-col items-center py-2.5">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Time</span>
          <span className="text-sm font-bold tabular-nums" data-testid="text-elapsed-time">{formatElapsed(elapsed)}</span>
        </div>
        <div className="flex flex-col items-center py-2.5 border-x border-border">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Volume</span>
          <span className="text-sm font-bold tabular-nums" data-testid="text-total-volume">{totalVolume.toLocaleString()} lb</span>
        </div>
        <div className="flex flex-col items-center py-2.5">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Reps</span>
          <span className="text-sm font-bold tabular-nums" data-testid="text-total-reps">{totalReps}</span>
        </div>
      </div>

      {currentPE && currentExercise && (
        <div className="flex-1 overflow-y-auto pb-24">
          <div className="px-4 pt-4 pb-2">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <h2 className="text-lg font-bold truncate" data-testid="text-current-exercise">{currentExercise.name}</h2>
                <Badge variant="secondary" className="mt-1 text-[10px] uppercase tracking-wider">
                  {currentExercise.muscleGroup.replace(/_/g, " ")}
                </Badge>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => setLocation("/video-coach")}
                  data-testid="button-video-coach"
                >
                  <Video className="h-3.5 w-3.5" />
                  Form Check
                </Button>
                <ExerciseGuideDialog exercise={currentExercise} />
              </div>
            </div>

            <PreviousPerformance exerciseId={currentPE.exerciseId} />
          </div>

          {showRestTimer && (
            <div className="px-4">
              <RestTimer
                duration={restDuration}
                onComplete={() => setShowRestTimer(false)}
                onSkip={() => setShowRestTimer(false)}
              />
            </div>
          )}

          <div className="px-4 space-y-2 mt-2">
            {currentSets.map((setEntry, si) => {
              if (setEntry.completed) {
                return (
                  <div
                    key={si}
                    className="flex items-center flex-wrap gap-2 rounded-md bg-primary/90 text-primary-foreground px-3 py-2.5"
                    data-testid={`row-completed-set-${currentPE.id}-${si}`}
                  >
                    <span className="text-sm font-bold flex-1">{setEntry.weight || 0} lb</span>
                    <div className="h-5 w-px bg-primary-foreground/30" />
                    <span className="text-sm font-bold flex-1 text-center">{setEntry.reps} reps</span>
                    <Check className="h-4 w-4 ml-auto shrink-0" />
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-primary-foreground text-xs no-default-hover-elevate no-default-active-elevate"
                      onClick={() => handleRedoSet(currentPE.id, si)}
                      data-testid={`button-redo-set-${currentPE.id}-${si}`}
                    >
                      Redo
                    </Button>
                  </div>
                );
              }

              if (si === nextIncompleteSetIndex) {
                return (
                  <div key={si} className="space-y-2" data-testid={`row-active-set-${currentPE.id}-${si}`}>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 relative">
                        <Input
                          type="number"
                          inputMode="decimal"
                          placeholder="Weight (lb)"
                          value={setEntry.weight}
                          onChange={e => handleSetUpdate(currentPE.id, si, "weight", e.target.value)}
                          className="text-center text-lg font-bold"
                          data-testid={`input-weight-${currentPE.id}-${si}`}
                        />
                      </div>
                      <div className="flex-1 relative">
                        <Input
                          type="number"
                          inputMode="numeric"
                          placeholder={`${currentPE.reps} reps`}
                          value={setEntry.reps}
                          onChange={e => handleSetUpdate(currentPE.id, si, "reps", e.target.value)}
                          className="text-center text-lg font-bold"
                          data-testid={`input-reps-${currentPE.id}-${si}`}
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="flex-1 relative">
                        <Input
                          type="number"
                          inputMode="decimal"
                          placeholder={currentPE.rpe ? `RPE ${currentPE.rpe}` : "RPE"}
                          value={setEntry.rpe}
                          onChange={e => handleSetUpdate(currentPE.id, si, "rpe", e.target.value)}
                          className="text-center"
                          data-testid={`input-rpe-${currentPE.id}-${si}`}
                        />
                      </div>
                      <Button
                        className="flex-1"
                        onClick={() => handleCompleteSet(currentPE, si)}
                        disabled={saveSetMutation.isPending}
                        data-testid={`button-complete-set-${currentPE.id}-${si}`}
                      >
                        <Check className="mr-2 h-4 w-4" />
                        Log Set {si + 1}/{currentSets.length}
                      </Button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={si}
                  className="flex items-center gap-2 rounded-md border border-border px-3 py-2.5 opacity-40"
                  data-testid={`row-pending-set-${currentPE.id}-${si}`}
                >
                  <span className="text-sm text-muted-foreground">Set {si + 1}</span>
                  <span className="text-sm text-muted-foreground ml-auto">{currentPE.reps} reps</span>
                  {currentPE.rpe && <span className="text-xs text-muted-foreground">RPE {currentPE.rpe}</span>}
                </div>
              );
            })}
          </div>

          <SuggestedSection exerciseId={currentPE.exerciseId} targetReps={currentPE.reps} targetRpe={currentPE.rpe} />

          <div className="px-4 mt-4 space-y-3">
            {!allCurrentDone && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => handleLogAllSets(currentPE)}
                disabled={saveSetMutation.isPending}
                data-testid="button-log-all-sets"
              >
                Log All Sets
              </Button>
            )}

            {currentPE.notes && (
              <p className="text-xs text-muted-foreground text-center italic">{currentPE.notes}</p>
            )}
          </div>

          <div className="px-4 mt-4 flex justify-between gap-2 flex-wrap">
            {currentExerciseIndex > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCurrentExerciseIndex(prev => prev - 1)}
                data-testid="button-prev-exercise"
              >
                <ArrowLeft className="mr-1 h-4 w-4" />
                Previous
              </Button>
            )}
            <div className="flex-1" />
            {currentExerciseIndex < sorted.length - 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-primary"
                onClick={() => setCurrentExerciseIndex(prev => prev + 1)}
                data-testid="button-next-exercise"
              >
                Next Exercise
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            )}
          </div>

          {allDone && sorted.length > 0 && (
            <div className="px-4 mt-6">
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface ProgressionData {
  suggestedWeight: number;
  suggestedAction: "increase" | "hold" | "deload" | "new";
  plateauWeeks: number;
  lastSessionSummary: { weight: number; reps: number; rpe: number; date: string | null } | null;
  progressionReason: string;
}

function SuggestedSection({ exerciseId, targetReps, targetRpe }: {
  exerciseId: number;
  targetReps: string;
  targetRpe: number | null;
}) {
  const progressionUrl = (() => {
    const params = new URLSearchParams();
    if (targetRpe !== null) params.set("targetRpe", String(targetRpe));
    if (targetReps) params.set("targetReps", targetReps);
    const qs = params.toString();
    return `/api/exercises/${exerciseId}/progression${qs ? `?${qs}` : ""}`;
  })();

  const { data: progression, isLoading } = useQuery<ProgressionData>({
    queryKey: [progressionUrl],
  });

  if (isLoading) {
    return (
      <div className="px-4 mt-4">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!progression || progression.suggestedAction === "new") {
    return (
      <div className="px-4 mt-4" data-testid="section-suggested">
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground italic" data-testid="text-progression-reason">
              {progression?.progressionReason || "No previous data available."}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const actionConfig = {
    increase: { icon: TrendingUp, color: "text-green-500", label: "Increase", badgeClass: "bg-green-500/10 text-green-600 border-green-500/20" },
    hold: { icon: Minus, color: "text-yellow-500", label: "Hold", badgeClass: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20" },
    deload: { icon: TrendingDown, color: "text-red-500", label: "Deload", badgeClass: "bg-red-500/10 text-red-600 border-red-500/20" },
    new: { icon: Minus, color: "text-muted-foreground", label: "New", badgeClass: "" },
  };

  const config = actionConfig[progression.suggestedAction];
  const ActionIcon = config.icon;

  return (
    <div className="px-4 mt-4" data-testid="section-suggested">
      <Card>
        <CardContent className="p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-muted-foreground italic">Suggested</p>
            <div className="flex items-center flex-wrap gap-1.5">
              {progression.plateauWeeks >= 3 && (
                <Badge variant="outline" className="bg-orange-500/10 text-orange-600 border-orange-500/20 text-[10px]" data-testid="badge-plateau-warning">
                  <AlertTriangle className="h-3 w-3 mr-1" />
                  Plateau ({progression.plateauWeeks} sessions)
                </Badge>
              )}
              <Badge variant="outline" className={`text-[10px] ${config.badgeClass}`} data-testid="badge-suggested-action">
                <ActionIcon className="h-3 w-3 mr-1" />
                {config.label}
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <ActionIcon className={`h-6 w-6 shrink-0 ${config.color}`} data-testid="icon-progression-direction" />
            <div>
              <span className="text-2xl font-bold" data-testid="text-suggested-weight">{progression.suggestedWeight}</span>
              <span className="text-sm text-muted-foreground ml-1">lb</span>
            </div>
          </div>

          <p className="text-xs text-muted-foreground" data-testid="text-progression-reason">
            {progression.progressionReason}
          </p>

          {progression.lastSessionSummary && (
            <div className="pt-1 border-t border-border">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-0.5">Last Session</p>
              <p className="text-xs text-foreground" data-testid="text-last-session-summary">
                {progression.lastSessionSummary.weight} lb x {progression.lastSessionSummary.reps} reps @ RPE {progression.lastSessionSummary.rpe}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function PreviousPerformance({ exerciseId }: { exerciseId: number }) {
  const { data: lastSets } = useQuery<SetLog[]>({
    queryKey: ["/api/exercises", exerciseId, "last-sets"],
  });

  if (!lastSets || lastSets.length === 0) return null;

  const best = lastSets.reduce((max, s) => (s.weight || 0) > (max.weight || 0) ? s : max, lastSets[0]);
  const lastWeight = best.weight || 0;
  const lastReps = best.reps || 0;
  const lastRpe = best.rpe || 0;

  return (
    <div className="mt-2 text-xs text-muted-foreground" data-testid="text-max-weight">
      <p className="font-medium text-foreground text-xs">Last Best Set</p>
      <p data-testid="text-prev-weight">{lastWeight} lb x {lastReps} reps</p>
      {lastRpe > 0 && <p data-testid="text-prev-rpe">RPE {lastRpe}</p>}
    </div>
  );
}

function ExerciseGuideDialog({ exercise }: { exercise: Exercise }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" data-testid={`button-guide-${exercise.id}`}>
          <Info className="h-4 w-4" />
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
                  <div key={i} className="flex items-center flex-wrap gap-2 py-2 border-b border-border last:border-0">
                    <Dumbbell className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm" data-testid={`text-alternative-${i}`}>{alt}</span>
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

function ExerciseListDialog({
  sorted, exerciseMap, currentIndex, sets, onSelect
}: {
  sorted: ProgramExercise[];
  exerciseMap: Map<number, Exercise>;
  currentIndex: number;
  sets: Record<number, SetEntry[]>;
  onSelect: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" data-testid="button-exercise-list">
          Exercises
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Exercises</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          {sorted.map((pe, i) => {
            const exercise = exerciseMap.get(pe.exerciseId);
            const exerciseSets = sets[pe.id] || [];
            const completedCount = exerciseSets.filter(s => s.completed).length;
            const allComplete = completedCount === exerciseSets.length && exerciseSets.length > 0;
            const isCurrent = i === currentIndex;
            const isSuperset = pe.supersetGroup != null;
            const prevSameGroup = i > 0 && sorted[i - 1].supersetGroup === pe.supersetGroup && isSuperset;
            const nextSameGroup = i < sorted.length - 1 && sorted[i + 1].supersetGroup === pe.supersetGroup && isSuperset;
            const isGroupStart = isSuperset && !prevSameGroup;

            return (
              <div key={pe.id}>
                {isGroupStart && (
                  <div className="flex items-center gap-1 px-3 pt-2 pb-1" data-testid={`label-superset-${pe.supersetGroup}`}>
                    <Link2 className="h-3 w-3 text-primary" />
                    <span className="text-[10px] font-semibold text-primary uppercase tracking-wide">Superset</span>
                  </div>
                )}
                <button
                  onClick={() => { onSelect(i); setOpen(false); }}
                  className={`w-full text-left flex items-center flex-wrap gap-3 px-3 py-2.5 rounded-md transition-colors ${
                    isCurrent ? "bg-primary/10 border border-primary/30" : "hover-elevate"
                  } ${isSuperset ? "ml-3 border-l-2 border-primary/30" : ""}`}
                  data-testid={`button-select-exercise-${i}`}
                >
                  <span className="text-xs text-muted-foreground w-5 text-center">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm truncate ${allComplete ? "text-muted-foreground line-through" : ""}`}>
                      {exercise?.name || "Exercise"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{pe.sets}x{pe.reps}</p>
                  </div>
                  {allComplete && <Check className="h-4 w-4 text-primary shrink-0" />}
                  {!allComplete && completedCount > 0 && (
                    <span className="text-[10px] text-muted-foreground">{completedCount}/{pe.sets}</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
