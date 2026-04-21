import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ProgramWorkout, ProgramExercise, Exercise, SetLog, ExerciseSwap } from "@shared/schema";
import { ArrowLeft, Check, Dumbbell, Play, RotateCcw, Info, ChevronRight, ChevronUp, ChevronDown, Timer, X, TrendingUp, TrendingDown, Minus, AlertTriangle, Link2, Share2, Video, Repeat, MessageSquare, Volume2, Flame, Copy, Sparkles, Cpu, Send, Mic, Trophy, Activity, Heart, Star, Zap } from "lucide-react";
import { ADAPTED_SESSION_LABELS, type AdaptedSessionType } from "@shared/pathways";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface TodayCheckInResponse {
  id: number;
  recordedAt: string | null;
  adaptedSessionType: AdaptedSessionType | null;
  adaptationReason: string | null;
}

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
  chest: imgChest, back: imgBack, shoulders: imgShoulders,
  quads: imgQuads, hamstrings: imgHamstrings, glutes: imgGlutes,
  biceps: imgBiceps, triceps: imgTriceps, core: imgCore,
  calves: imgCalves, traps: imgTraps, full_body: imgDefault,
};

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

function ConfettiEffect() {
  const colors = ["#ff6b6b", "#feca57", "#48dbfb", "#ff9ff3", "#54a0ff", "#5f27cd", "#01a3a4", "#f368e0"];
  const particles = Array.from({ length: 50 }, (_, i) => ({
    id: i,
    left: Math.random() * 100,
    color: colors[Math.floor(Math.random() * colors.length)],
    delay: Math.random() * 2,
    size: Math.random() * 6 + 4,
    drift: (Math.random() - 0.5) * 60,
  }));

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden"
      style={{ zIndex: 9999 }}
      data-testid="confetti-effect"
    >
      <style>{`
        @keyframes confetti-fall {
          0% { transform: translateY(-10px) translateX(0) rotate(0deg); opacity: 1; }
          100% { transform: translateY(100vh) translateX(var(--drift)) rotate(720deg); opacity: 0; }
        }
      `}</style>
      {particles.map(p => (
        <div
          key={p.id}
          style={{
            position: "absolute",
            left: `${p.left}%`,
            top: "-10px",
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: p.color,
            borderRadius: p.size > 7 ? "50%" : "2px",
            animation: `confetti-fall 3s ease-in ${p.delay}s forwards`,
            ["--drift" as any]: `${p.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

function ExerciseSwapDialog({ currentExercise, exercises, onSwap, isSwapped, onReset }: {
  currentExercise: Exercise;
  exercises: Exercise[];
  onSwap: (newExerciseId: number, reason?: string) => void;
  isSwapped?: boolean;
  onReset?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const recommendedNames = currentExercise.alternatives || [];
  const recommended = exercises.filter(
    e => recommendedNames.some(alt => alt.toLowerCase() === e.name.toLowerCase()) && e.id !== currentExercise.id
  );
  const otherAlternatives = exercises.filter(
    e => e.muscleGroup === currentExercise.muscleGroup && e.id !== currentExercise.id && !recommended.some(r => r.id === e.id)
  );

  const filteredRecommended = searchQuery
    ? recommended.filter(e => e.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : recommended;
  const filteredOther = searchQuery
    ? otherAlternatives.filter(e => e.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : otherAlternatives;

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSearchQuery(""); }}>
      <div className="flex gap-1">
        <DialogTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={`h-8 text-xs gap-1.5 ${isSwapped ? "border-blue-500/50 text-blue-400" : ""}`}
            data-testid="button-swap-exercise"
          >
            <Repeat className="h-3.5 w-3.5" />
            {isSwapped ? "Swapped" : "Swap"}
          </Button>
        </DialogTrigger>
        {isSwapped && onReset && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs gap-1 text-muted-foreground hover:text-foreground"
            onClick={onReset}
            data-testid="button-reset-swap"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </Button>
        )}
      </div>
      <DialogContent className="max-h-[80vh] overflow-y-auto" data-testid="dialog-swap-exercise">
        <DialogHeader>
          <DialogTitle>Swap Exercise</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Replace <span className="font-medium text-foreground">{currentExercise.name}</span>
        </p>
        <Input
          placeholder="Search exercises..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="mt-2"
          data-testid="input-swap-search"
        />
        {filteredRecommended.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">
              Recommended Substitutions
            </p>
            <div className="space-y-2">
              {filteredRecommended.map(alt => (
                <div
                  key={alt.id}
                  className="flex items-center justify-between gap-2 flex-wrap rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{alt.name}</p>
                    <p className="text-xs text-muted-foreground">{alt.equipment} · Similar movement pattern</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-emerald-500/50 hover:bg-emerald-500/10"
                    onClick={() => {
                      onSwap(alt.id, "Recommended substitution");
                      setOpen(false);
                      setSearchQuery("");
                    }}
                    data-testid={`button-select-swap-recommended-${alt.id}`}
                  >
                    Select
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        {filteredOther.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              Other {currentExercise.muscleGroup.replace(/_/g, " ")} exercises
            </p>
            <div className="space-y-2">
              {filteredOther.map(alt => (
                <div
                  key={alt.id}
                  className="flex items-center justify-between gap-2 flex-wrap rounded-md border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{alt.name}</p>
                    {alt.equipment && (
                      <p className="text-xs text-muted-foreground">{alt.equipment}</p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      onSwap(alt.id, "User preference");
                      setOpen(false);
                      setSearchQuery("");
                    }}
                    data-testid={`button-select-swap-${alt.id}`}
                  >
                    Select
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        {filteredRecommended.length === 0 && filteredOther.length === 0 && (
          <p className="text-sm text-muted-foreground italic mt-2">No alternatives found.</p>
        )}
      </DialogContent>
    </Dialog>
  );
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

function getWarmupExercises(muscleGroups: string[]): string[] {
  const exercises: string[] = ["5 min light cardio (bike/walk)", "Arm circles - 15 each direction"];
  const groups = new Set(muscleGroups.map(g => g.toLowerCase()));
  if (groups.has("chest") || groups.has("shoulders")) {
    exercises.push("Band pull-aparts - 15 reps", "Shoulder dislocates - 10 reps");
  }
  if (groups.has("back")) {
    exercises.push("Cat-cow stretch - 10 reps", "Band pull-aparts - 15 reps");
  }
  if (groups.has("quads") || groups.has("hamstrings") || groups.has("glutes")) {
    exercises.push("Bodyweight squats - 15 reps", "Hip circles - 10 each side", "Leg swings - 10 each side");
  }
  if (groups.has("biceps") || groups.has("triceps")) {
    exercises.push("Wrist circles - 10 each", "Light band curls - 15 reps");
  }
  return Array.from(new Set(exercises));
}

function getCooldownExercises(muscleGroups: string[]): string[] {
  const exercises: string[] = ["5 min light walk/bike cool-down", "Deep breathing - 1 min"];
  const groups = new Set(muscleGroups.map(g => g.toLowerCase()));
  if (groups.has("chest")) {
    exercises.push("Doorway chest stretch - 30s each side");
  }
  if (groups.has("back")) {
    exercises.push("Child's pose - 45s", "Cat-cow - 10 reps");
  }
  if (groups.has("quads") || groups.has("hamstrings") || groups.has("glutes")) {
    exercises.push("Standing quad stretch - 30s each", "Seated hamstring stretch - 30s each");
  }
  if (groups.has("shoulders")) {
    exercises.push("Cross-body shoulder stretch - 30s each");
  }
  return Array.from(new Set(exercises));
}

function WarmupCooldown({ type, muscleGroups, onSkip }: {
  type: "warmup" | "cooldown";
  muscleGroups: string[];
  onSkip: () => void;
}) {
  const items = type === "warmup" ? getWarmupExercises(muscleGroups) : getCooldownExercises(muscleGroups);
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  return (
    <Card className="mx-4 mt-4" data-testid={`card-${type}`}>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-orange-500" />
            <h3 className="text-sm font-bold">{type === "warmup" ? "Warm-up" : "Cool-down"}</h3>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onSkip}
            data-testid={`button-skip-${type}`}
          >
            Skip
          </Button>
        </div>
        <div className="space-y-2">
          {items.map((item, i) => (
            <div key={i} className="flex items-center gap-2">
              <Checkbox
                checked={checked[i] || false}
                onCheckedChange={(v) => setChecked(prev => ({ ...prev, [i]: !!v }))}
                data-testid={`checkbox-${type}-${i}`}
              />
              <span className={`text-sm ${checked[i] ? "line-through text-muted-foreground" : ""}`}>
                {item}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function speak(text: string) {
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utterance);
  } catch {}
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
  const [exerciseNotes, setExerciseNotes] = useState<Record<number, string>>({});
  const [showNotes, setShowNotes] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(false);
  const [showWarmup, setShowWarmup] = useState(true);
  const [showCooldown, setShowCooldown] = useState(false);
  const [showShareCard, setShowShareCard] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const voiceCoachRef = useRef(false);

  useEffect(() => {
    voiceCoachRef.current = voiceCoachEnabled;
  }, [voiceCoachEnabled]);

  useEffect(() => {
    const interval = setInterval(() => {
      setElapsed(Date.now() - startTime);
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

  const prevExerciseIndexRef = useRef(currentExerciseIndex);
  useEffect(() => {
    if (prevExerciseIndexRef.current !== currentExerciseIndex && voiceCoachRef.current) {
      const pe = sorted[currentExerciseIndex];
      if (pe) {
        const ex = exerciseMap.get(exerciseSwaps[pe.id] ?? pe.exerciseId);
        if (ex) speak(ex.name);
      }
    }
    prevExerciseIndexRef.current = currentExerciseIndex;
  }, [currentExerciseIndex]);

  const { data: activeProgram, isLoading: loadingActive } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const exerciseMap = new Map<number, Exercise>();
  exercises?.forEach(e => exerciseMap.set(e.id, e));

  const programId = activeProgram?.programId;
  const userProgramId = activeProgram?.id;
  const currentWeek = activeProgram?.currentWeek || 1;
  const currentDay = activeProgram?.currentDay || 1;

  const { data: persistedSwaps } = useQuery<ExerciseSwap[]>({
    queryKey: ["/api/user-programs", userProgramId, "swaps"],
    enabled: !!userProgramId,
  });

  const exerciseSwaps = useMemo(() => {
    const map: Record<number, number> = {};
    persistedSwaps?.forEach(s => { map[s.programExerciseId] = s.replacementExerciseId; });
    return map;
  }, [persistedSwaps]);

  const swapMutation = useMutation({
    mutationFn: async ({ programExerciseId, originalExerciseId, replacementExerciseId, reason }: { programExerciseId: number; originalExerciseId: number; replacementExerciseId: number; reason?: string }) => {
      return apiRequest("POST", `/api/user-programs/${userProgramId}/swaps`, { programExerciseId, originalExerciseId, replacementExerciseId, reason });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
    },
  });

  const resetSwapMutation = useMutation({
    mutationFn: async (programExerciseId: number) => {
      return apiRequest("DELETE", `/api/user-programs/${userProgramId}/swaps/${programExerciseId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
    },
  });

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

  const { data: todayCheckIn, isLoading: loadingCheckIn, isFetched: checkInFetched } = useQuery<TodayCheckInResponse | null>({
    queryKey: ["/api/check-in/today"],
  });
  const adaptation = todayCheckIn?.adaptedSessionType && todayCheckIn.adaptedSessionType !== "proceed"
    ? { type: todayCheckIn.adaptedSessionType, reason: todayCheckIn.adaptationReason }
    : null;

  const sortedRaw = programExercises?.sort((a, b) => a.orderIndex - b.orderIndex) || [];
  const sorted = useMemo(() => {
    if (!adaptation) return sortedRaw;
    if (adaptation.type === "rest" || adaptation.type === "mobility") {
      // For rest/mobility we suppress the strength session entirely; the
      // banner/CTA below handles routing the athlete to a recovery flow.
      return [];
    }
    if (adaptation.type === "lighter") {
      // Drop one work set per exercise (min 1) to lighten today's load.
      return sortedRaw.map(pe => ({ ...pe, sets: Math.max(1, pe.sets - 1) }));
    }
    if (adaptation.type === "reduce_volume") {
      // Halve the working sets (min 1) — used by clinical pathways when
      // recovery markers are borderline but training is still safe.
      return sortedRaw.map(pe => ({ ...pe, sets: Math.max(1, Math.ceil(pe.sets / 2)) }));
    }
    return sortedRaw;
  }, [sortedRaw, adaptation]);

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
        adaptedSessionType: adaptation?.type ?? null,
        adaptationReason: adaptation?.reason ?? null,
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
      const notesArray = Object.entries(exerciseNotes)
        .filter(([, note]) => note.trim())
        .map(([peId, note]) => `Exercise ${peId}: ${note.trim()}`);
      const notesString = notesArray.length > 0 ? notesArray.join("\n") : undefined;
      await apiRequest("PATCH", `/api/workout-logs/${workoutLogId}`, { duration, notes: notesString });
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
      setShowConfetti(true);
      setShowShareCard(true);
      setTimeout(() => setShowConfetti(false), 3000);
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Workout Complete!", description: "Great session! Keep pushing." });
    },
  });

  useEffect(() => {
    // Wait until /api/check-in/today has resolved so the created workout
    // log is deterministically tagged with the correct adaptation (or null).
    // Even rest/mobility days create a tagged log row so streak/analytics
    // have a canonical completion record for the adapted session.
    if (activeProgram && todayWorkout && !workoutLogId && checkInFetched && !loadingCheckIn) {
      createWorkoutLogMutation.mutate();
    }
  }, [activeProgram, todayWorkout, checkInFetched, loadingCheckIn]);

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

    if (voiceCoachRef.current) {
      const w = parseFloat(setEntry.weight) || 0;
      const r = parseInt(setEntry.reps) || 0;
      speak(`Set complete. ${w} pounds, ${r} reps`);
    }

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
    setShowRating(true);
  };

  const handleRatingComplete = () => {
    setShowRating(false);
    finishWorkoutMutation.mutate();
  };

  const totalVolume = Object.values(sets).flat().filter(s => s.completed).reduce((sum, s) => {
    return sum + (parseFloat(s.weight) || 0) * (parseInt(s.reps) || 0);
  }, 0);

  const totalReps = Object.values(sets).flat().filter(s => s.completed).reduce((sum, s) => {
    return sum + (parseInt(s.reps) || 0);
  }, 0);

  const workoutMuscleGroups = useMemo(() => {
    const groups = new Set<string>();
    sorted.forEach(pe => {
      const ex = exerciseMap.get(exerciseSwaps[pe.id] ?? pe.exerciseId);
      if (ex) groups.add(ex.muscleGroup);
    });
    return Array.from(groups);
  }, [sorted, exerciseMap, exerciseSwaps]);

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

  if (adaptation && (adaptation.type === "rest" || adaptation.type === "mobility")) {
    const isRest = adaptation.type === "rest";
    return (
      <div className="p-4 pb-24 max-w-lg mx-auto space-y-4" data-testid="screen-adaptation-rest">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-400" />
            <p className="font-display text-lg tracking-wider uppercase text-amber-200" data-testid="text-adaptation-label">
              {ADAPTED_SESSION_LABELS[adaptation.type] ?? adaptation.type}
            </p>
          </div>
          {adaptation.reason && (
            <p className="text-sm text-amber-100/90" data-testid="text-adaptation-reason">{adaptation.reason}</p>
          )}
          <p className="text-xs text-amber-100/70">
            Today's strength session is {isRest ? "fully off the table" : "swapped for a recovery flow"}. Your streak is preserved.
          </p>
        </div>
        <Button
          variant="outline"
          className="w-full"
          onClick={() => setLocation("/")}
          data-testid="button-back-to-dashboard"
        >
          Back to Dashboard
        </Button>
      </div>
    );
  }

  const currentPE = sorted[currentExerciseIndex];
  const currentExercise = currentPE ? exerciseMap.get(exerciseSwaps[currentPE.id] ?? currentPE.exerciseId) : undefined;
  const currentSets = currentPE ? (sets[currentPE.id] || []) : [];
  const completedSetsCount = currentSets.filter(s => s.completed).length;
  const allCurrentDone = currentSets.length > 0 && currentSets.every(s => s.completed);
  const nextIncompleteSetIndex = currentSets.findIndex(s => !s.completed);

  const allDone = sorted.every(pe => sets[pe.id]?.every(s => s.completed));

  const durationMin = Math.round(elapsed / 60000);

  if (showRating && workoutLogId) {
    return (
      <PostWorkoutRating
        workoutLogId={workoutLogId}
        sessionStats={{
          setsCompleted: Object.values(sets).flat().filter(s => s.completed).length,
          elapsed: formatElapsed(elapsed),
          volumeTotal: totalVolume,
          prs: 0,
          sessionLabel: todayWorkout?.dayLabel,
          pathway: activeProgram?.pathway || undefined,
        }}
        onComplete={handleRatingComplete}
      />
    );
  }

  if (showShareCard && finishWorkoutMutation.isSuccess) {
    const handleShareSummary = async () => {
      const text = `Just crushed my workout! ${durationMin} min | ${totalVolume.toLocaleString()} lbs | ${totalReps} reps #VOLT`;
      try {
        await navigator.clipboard.writeText(text);
        toast({ title: "Workout summary copied to clipboard!" });
      } catch {
        toast({ title: "Could not copy to clipboard", variant: "destructive" });
      }
    };

    return (
      <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background">
        {showConfetti && <ConfettiEffect />}
        <div className="flex-1 flex items-center justify-center p-4">
          <Card className="w-full" data-testid="card-share-workout">
            <CardContent className="p-6 space-y-4 text-center">
              <h2 className="text-xl font-bold">Great workout!</h2>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <p className="text-2xl font-bold tabular-nums">{durationMin}</p>
                  <p className="text-xs text-muted-foreground">min</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums">{totalVolume.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">lbs</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums">{totalReps}</p>
                  <p className="text-xs text-muted-foreground">reps</p>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <Button onClick={handleShareSummary} data-testid="button-share-summary">
                  <Copy className="mr-2 h-4 w-4" />
                  Share Summary
                </Button>
                <Button variant="outline" onClick={() => setLocation("/")} data-testid="button-done-workout">
                  Done
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background">
      {showConfetti && <ConfettiEffect />}
      {adaptation && (adaptation.type === "lighter" || adaptation.type === "reduce_volume") && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 flex items-start gap-2" data-testid={`banner-adaptation-${adaptation.type}`}>
          <Sparkles className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
          <div className="text-xs">
            <p className="font-semibold text-amber-200" data-testid="text-adaptation-label">
              {adaptation.type === "lighter"
                ? "Lighter session — one set dropped per exercise."
                : "Volume reduced — working sets cut roughly in half."}
            </p>
            {adaptation.reason && (
              <p className="text-amber-100/80 mt-0.5" data-testid="text-adaptation-reason">{adaptation.reason}</p>
            )}
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-2 bg-background/95 backdrop-blur-xl sticky top-0 z-40 border-b border-border/20">
        <Button variant="ghost" size="sm" className="text-xs font-semibold" onClick={() => setLocation("/")} data-testid="button-exit-workout">
          Exit
        </Button>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold tracking-wider uppercase text-muted-foreground" data-testid="text-exercise-counter">
            {currentExerciseIndex + 1}/{sorted.length}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className={`h-8 w-8 toggle-elevate ${voiceCoachEnabled ? "toggle-elevated" : ""}`}
            onClick={() => setVoiceCoachEnabled(prev => !prev)}
            data-testid="button-toggle-voice"
          >
            <Volume2
              className="h-4 w-4"
              data-testid={voiceCoachEnabled ? "icon-voice-on" : "icon-voice-off"}
            />
          </Button>
        </div>
        <ExerciseListDialog
          sorted={sorted}
          exerciseMap={exerciseMap}
          currentIndex={currentExerciseIndex}
          sets={sets}
          onSelect={setCurrentExerciseIndex}
        />
      </div>

      <div className="grid grid-cols-3 bg-card/50 border-b border-border/20">
        <div className="flex flex-col items-center py-2">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Time</span>
          <span className="text-sm font-bold tabular-nums" data-testid="text-elapsed-time">{formatElapsed(elapsed)}</span>
        </div>
        <div className="flex flex-col items-center py-2 border-x border-border/20">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Volume</span>
          <span className="text-sm font-bold tabular-nums" data-testid="text-total-volume">{totalVolume.toLocaleString()} lb</span>
        </div>
        <div className="flex flex-col items-center py-2">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Reps</span>
          <span className="text-sm font-bold tabular-nums" data-testid="text-total-reps">{totalReps}</span>
        </div>
      </div>

      {currentPE && currentExercise && (
        <div className="flex-1 overflow-y-auto pb-24">
          {showWarmup && currentExerciseIndex === 0 && (
            <WarmupCooldown
              type="warmup"
              muscleGroups={workoutMuscleGroups}
              onSkip={() => setShowWarmup(false)}
            />
          )}

          <div className="relative">
            <div className="aspect-[3/1] relative overflow-hidden">
              <img
                src={MUSCLE_IMAGES[currentExercise.muscleGroup] || imgDefault}
                alt={currentExercise.muscleGroup}
                className="absolute inset-0 w-full h-full object-cover"
                loading="lazy"
                decoding="async"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-background/20" />
              <div className="absolute top-3 left-3">
                <Badge className="bg-white/15 text-white border-0 text-[9px] font-bold uppercase tracking-wider backdrop-blur-sm">
                  {currentExercise.muscleGroup.replace(/_/g, " ")}
                </Badge>
              </div>
            </div>
          </div>

          <div className="px-4 -mt-8 relative z-10 pb-2">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-black tracking-tight" data-testid="text-current-exercise">{currentExercise.name}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{currentPE.sets} sets x {currentPE.reps} reps{currentPE.rpe ? ` @ RPE ${currentPE.rpe}` : ""}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setLocation("/video-coach")}
                  data-testid="button-video-coach"
                >
                  <Video className="h-4 w-4" />
                </Button>
                {exercises && currentPE && (
                  <ExerciseSwapDialog
                    currentExercise={exerciseMap.get(currentPE.exerciseId) || currentExercise}
                    exercises={exercises}
                    isSwapped={!!exerciseSwaps[currentPE.id]}
                    onSwap={(newExerciseId, reason) => {
                      swapMutation.mutate({
                        programExerciseId: currentPE.id,
                        originalExerciseId: currentPE.exerciseId,
                        replacementExerciseId: newExerciseId,
                        reason,
                      });
                    }}
                    onReset={() => {
                      resetSwapMutation.mutate(currentPE.id);
                    }}
                  />
                )}
                <ExerciseGuideDialog exercise={currentExercise} />
              </div>
            </div>

            <PreviousPerformance exerciseId={currentPE.exerciseId} />
          </div>

          {showRestTimer && (
            <div className="px-4">
              <RestTimer
                duration={restDuration}
                onComplete={() => {
                  setShowRestTimer(false);
                  if (voiceCoachRef.current) speak("Rest complete");
                }}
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
                    className="flex items-center flex-wrap gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-3"
                    data-testid={`row-completed-set-${currentPE.id}-${si}`}
                  >
                    <div className="w-7 h-7 rounded-full bg-primary-foreground/20 flex items-center justify-center">
                      <Check className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-sm font-bold flex-1">Set {si + 1}</span>
                    <span className="text-sm font-bold">{setEntry.weight || 0} lb x {setEntry.reps}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-primary-foreground/70 text-xs h-7 px-2 no-default-hover-elevate no-default-active-elevate"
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

          <div className="px-4 mt-3">
            <Button
              variant="ghost"
              size="sm"
              className="text-xs gap-1.5"
              onClick={() => setShowNotes(prev => !prev)}
              data-testid="button-toggle-notes"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {showNotes ? "Hide Note" : "Add Note"}
            </Button>
            {showNotes && (
              <textarea
                className="w-full mt-2 rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                rows={3}
                placeholder="Add notes for this exercise..."
                value={exerciseNotes[currentPE.id] || ""}
                onChange={e => setExerciseNotes(prev => ({ ...prev, [currentPE.id]: e.target.value }))}
                data-testid={`textarea-exercise-notes-${currentPE.id}`}
              />
            )}
          </div>

          <SuggestedSection exerciseId={currentPE.exerciseId} targetReps={currentPE.reps} targetRpe={currentPE.rpe} />

          <div className="px-4 mt-4 space-y-3">
            {!allCurrentDone && (
              <Button
                variant="secondary"
                className="w-full h-11 rounded-xl font-bold text-sm"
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
                className="text-xs"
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
                className="text-primary text-xs font-semibold"
                onClick={() => setCurrentExerciseIndex(prev => prev + 1)}
                data-testid="button-next-exercise"
              >
                Next Exercise
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            )}
          </div>

          {currentExerciseIndex < sorted.length - 1 && (
            <div className="px-4 mt-3">
              <Card className="bg-muted/30 border-border/20" data-testid="card-next-exercise-preview">
                <CardContent className="p-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center">
                    <Dumbbell className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Up Next</p>
                    <p className="text-sm font-semibold truncate">
                      {exerciseMap.get(sorted[currentExerciseIndex + 1].exerciseId)?.name || "Next Exercise"}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </CardContent>
              </Card>
            </div>
          )}

          {currentExercise && currentPE && workoutLogId && (
            <WorkoutChatBar
              open={chatOpen}
              onOpenChange={setChatOpen}
              exerciseContext={{
                name: currentExercise.name,
                muscle: currentExercise.muscleGroup,
                target: `${currentPE.sets} x ${currentPE.reps}${currentPE.rpe ? ` @ RPE ${currentPE.rpe}` : ""}`,
              }}
              sessionContext={{
                exerciseIndex: currentExerciseIndex,
                totalExercises: sorted.length,
                setsCompleted: Object.values(sets).flat().filter(s => s.completed).length,
                elapsed: formatElapsed(elapsed),
                sessionLabel: todayWorkout?.dayLabel,
              }}
            />
          )}

          {allDone && sorted.length > 0 && (
            <>
              {!showCooldown ? (
                <div className="px-4 mt-4">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setShowCooldown(true)}
                    data-testid="button-show-cooldown"
                  >
                    <Flame className="mr-2 h-4 w-4" />
                    Cool-down
                  </Button>
                </div>
              ) : (
                <WarmupCooldown
                  type="cooldown"
                  muscleGroups={workoutMuscleGroups}
                  onSkip={() => setShowCooldown(false)}
                />
              )}
              <div className="px-4 mt-4">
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
            </>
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

// ─────────────────────────────────────────────────────────────────────────────
// VOLT AI — Live workout chat bar (fixed bottom, collapsed tab → expanded panel)
// ─────────────────────────────────────────────────────────────────────────────
const QUICK_PROMPTS = [
  "Should I increase weight?",
  "Swap this exercise",
  "What muscles am I hitting?",
  "How am I progressing?",
  "Focus cue for next set?",
];

interface ChatMsg { role: "user" | "assistant"; content: string; }

function WorkoutChatBar({
  open, onOpenChange, exerciseContext, sessionContext,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  exerciseContext: { name: string; muscle?: string; target?: string };
  sessionContext: { exerciseIndex: number; totalExercises: number; setsCompleted: number; elapsed: string; sessionLabel?: string };
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const chatMutation = useMutation({
    mutationFn: async (question: string) => {
      const res = await apiRequest("POST", "/api/workout/chat", {
        question,
        exercise: exerciseContext,
        sessionContext,
      });
      return res.json() as Promise<{ reply: string }>;
    },
    onSuccess: (data) => {
      setMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
    },
    onError: (e: any) => {
      toast({ title: "Coach offline", description: e.message || "Try again in a moment", variant: "destructive" });
    },
  });

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, chatMutation.isPending]);

  const send = (text: string) => {
    const q = text.trim();
    if (!q || chatMutation.isPending) return;
    setMessages(prev => [...prev, { role: "user", content: q }]);
    setInput("");
    chatMutation.mutate(q);
  };

  if (!open) {
    return (
      <button
        onClick={() => onOpenChange(true)}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-3 shadow-lg shadow-primary/30 font-bold text-sm tracking-wider uppercase hover-elevate active-elevate-2"
        data-testid="button-open-chat"
      >
        <Cpu className="h-4 w-4" />
        Ask VOLT
      </button>
    );
  }

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg border-t border-border bg-background/95 backdrop-blur-xl shadow-2xl"
      style={{ height: "min(380px, 65vh)" }}
      data-testid="panel-workout-chat"
    >
      <div className="flex items-center justify-between px-4 py-2 border-b border-border/50">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-full bg-primary/15 flex items-center justify-center">
            <Cpu className="h-3.5 w-3.5 text-primary" />
          </div>
          <div>
            <p className="text-[11px] font-bold tracking-widest uppercase text-primary">VOLT AI</p>
            <p className="text-[10px] text-muted-foreground">Live coaching · {exerciseContext.name}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onOpenChange(false)} data-testid="button-close-chat">
          <ChevronDown className="h-4 w-4" />
        </Button>
      </div>

      <div ref={scrollRef} className="overflow-y-auto px-3 py-2 space-y-2" style={{ height: "calc(100% - 130px)" }}>
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground px-1">Ask anything about your workout.</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p, i) => (
                <button
                  key={i}
                  onClick={() => send(p)}
                  className="text-[11px] rounded-full border border-border px-2.5 py-1 hover-elevate active-elevate-2"
                  data-testid={`button-quick-prompt-${i}`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            data-testid={`msg-${m.role}-${i}`}
          >
            <div
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-snug ${
                m.role === "user"
                  ? "bg-primary text-primary-foreground rounded-br-sm"
                  : "bg-muted text-foreground rounded-bl-sm"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}
        {chatMutation.isPending && (
          <div className="flex justify-start" data-testid="msg-loading">
            <div className="bg-muted rounded-2xl rounded-bl-sm px-3 py-2 text-sm text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-primary" />
              VOLT is thinking…
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(input); }}
        className="absolute bottom-0 inset-x-0 border-t border-border/50 px-3 py-2 flex items-center gap-2 bg-background"
      >
        <Button type="button" variant="ghost" size="icon" className="h-9 w-9" disabled data-testid="button-mic-stub">
          <Mic className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask VOLT…"
          className="flex-1 h-9 text-sm"
          data-testid="input-chat"
        />
        <Button type="submit" size="icon" className="h-9 w-9" disabled={!input.trim() || chatMutation.isPending} data-testid="button-send-chat">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// VOLT — Post-workout rating loop (3 phases: rating → details → insights)
// ─────────────────────────────────────────────────────────────────────────────
const RATING_TIERS: Array<{ value: "great" | "good" | "okay" | "tough" | "poor"; label: string; emoji: string; tone: string }> = [
  { value: "great", label: "Great",  emoji: "🔥", tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  { value: "good",  label: "Good",   emoji: "💪", tone: "border-primary/40 bg-primary/10 text-primary" },
  { value: "okay",  label: "Okay",   emoji: "👍", tone: "border-amber-500/40 bg-amber-500/10 text-amber-200" },
  { value: "tough", label: "Tough",  emoji: "😤", tone: "border-orange-500/40 bg-orange-500/10 text-orange-200" },
  { value: "poor",  label: "Poor",   emoji: "😣", tone: "border-rose-500/40 bg-rose-500/10 text-rose-200" },
];

const DETAIL_OPTIONS = [
  "Felt strong",
  "Hit a PR",
  "Energy was high",
  "Form felt clean",
  "Low energy",
  "Felt heavy",
  "Pain or discomfort",
  "Joints felt stiff",
  "Short on time",
  "Distracted",
  "Sleep was off",
  "Stressed",
];

function PostWorkoutRating({
  workoutLogId, sessionStats, onComplete,
}: {
  workoutLogId: number;
  sessionStats: { setsCompleted: number; elapsed: string; volumeTotal: number; prs: number; sessionLabel?: string; pathway?: string };
  onComplete: () => void;
}) {
  const [phase, setPhase] = useState<"rate" | "detail" | "insight">("rate");
  const [rating, setRating] = useState<typeof RATING_TIERS[number]["value"] | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [insight, setInsight] = useState<string>("");
  const { toast } = useToast();

  const submitMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/workout-logs/${workoutLogId}/rating`, {
        rating,
        ratingTags: tags,
        ratingNote: note,
        sessionStats,
      });
      return res.json() as Promise<{ workoutLog: { aiInsight?: string }; alertEmitted: boolean }>;
    },
    onSuccess: (data) => {
      setInsight(data.workoutLog?.aiInsight || "Session logged.");
      setPhase("insight");
      if (data.alertEmitted) {
        toast({ title: "Coach notified", description: "Your trainer has been alerted." });
      }
    },
    onError: (e: any) => {
      toast({ title: "Save failed", description: e.message || "Try again", variant: "destructive" });
    },
  });

  const toggleTag = (t: string) => {
    setTags(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  };

  return (
    <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background" data-testid="screen-post-workout-rating">
      <div className="px-5 pt-8 pb-4">
        <div className="flex items-center gap-2 mb-1">
          <Trophy className="h-4 w-4 text-primary" />
          <p className="text-[11px] font-bold tracking-widest uppercase text-primary">Workout Complete</p>
        </div>
        <h1 className="text-2xl font-black tracking-tight">{sessionStats.sessionLabel || "Today's session"}</h1>
        <p className="text-xs text-muted-foreground mt-1">{sessionStats.elapsed} · {sessionStats.setsCompleted} sets · {Math.round(sessionStats.volumeTotal).toLocaleString()} lb</p>
      </div>

      <div className="flex-1 px-5 pb-8 overflow-y-auto">
        {phase === "rate" && (
          <div className="space-y-4" data-testid="phase-rate">
            <p className="text-base font-semibold">How did that feel?</p>
            <div className="space-y-2">
              {RATING_TIERS.map(t => (
                <button
                  key={t.value}
                  onClick={() => { setRating(t.value); setPhase("detail"); }}
                  className={`w-full flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left hover-elevate active-elevate-2 ${t.tone}`}
                  data-testid={`button-rating-${t.value}`}
                >
                  <span className="text-2xl">{t.emoji}</span>
                  <span className="text-base font-bold">{t.label}</span>
                </button>
              ))}
            </div>
            <button
              onClick={onComplete}
              className="w-full text-xs text-muted-foreground py-2 hover:text-foreground"
              data-testid="button-skip-rating"
            >
              Skip
            </button>
          </div>
        )}

        {phase === "detail" && rating && (
          <div className="space-y-5" data-testid="phase-detail">
            <div>
              <p className="text-base font-semibold">Anything specific?</p>
              <p className="text-xs text-muted-foreground mt-0.5">Tap all that apply.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {DETAIL_OPTIONS.map(opt => {
                const active = tags.includes(opt);
                return (
                  <button
                    key={opt}
                    onClick={() => toggleTag(opt)}
                    className={`text-xs rounded-full border px-3 py-1.5 transition-colors ${
                      active ? "border-primary bg-primary/15 text-primary font-semibold" : "border-border text-muted-foreground hover-elevate"
                    }`}
                    data-testid={`button-tag-${opt.replace(/\s+/g, "-").toLowerCase()}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Free notes (optional)</p>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anything else worth telling your coach?"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                data-testid="textarea-rating-note"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setPhase("rate")} data-testid="button-back-rating">
                Back
              </Button>
              <Button
                className="flex-1"
                onClick={() => submitMutation.mutate()}
                disabled={submitMutation.isPending}
                data-testid="button-submit-rating"
              >
                {submitMutation.isPending ? "Analyzing…" : "Get Insights"}
                <Sparkles className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {phase === "insight" && (
          <div className="space-y-4" data-testid="phase-insight">
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-primary" />
                <p className="text-[11px] font-bold tracking-widest uppercase text-primary">VOLT AI Insights</p>
              </div>
              <p className="text-sm leading-relaxed whitespace-pre-line" data-testid="text-ai-insight">{insight}</p>
            </div>
            <Button className="w-full" size="lg" onClick={onComplete} data-testid="button-finish-rating">
              Continue
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
