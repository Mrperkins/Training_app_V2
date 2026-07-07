/**
 * client/src/pages/micro-session.tsx
 *
 * Page: Micro Session. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect, useMemo } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { lbToKg } from "@/lib/units";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Zap, Sparkles, Timer, CheckCircle2, Loader2, Activity, Heart, Flame, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { MicroSession } from "@shared/schema";

type Intent = "mobility" | "strength" | "cardio";
type Equip = "bodyweight" | "dumbbells" | "bands" | "kettlebell" | "bench";

interface MicroExercise {
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  notes?: string;
}

interface MicroPlan {
  name: string;
  summary: string;
  exercises: MicroExercise[];
}

interface SetState {
  weight: string;
  reps: string;
  rpe: string;
  completed: boolean;
}

const DURATIONS = [10, 15, 20] as const;
const INTENTS: { value: Intent; label: string; icon: typeof Activity }[] = [
  { value: "mobility", label: "Mobility", icon: Activity },
  { value: "strength", label: "Strength", icon: Flame },
  { value: "cardio", label: "Cardio", icon: Heart },
];
const EQUIP_LABELS: Record<Equip, string> = {
  bodyweight: "Bodyweight",
  dumbbells: "Dumbbells",
  bands: "Bands",
  kettlebell: "Kettlebell",
  bench: "Bench",
};

function MicroRestTimer({ duration, onSkip }: { duration: number; onSkip: () => void }) {
  const [remaining, setRemaining] = useState(duration);
  useEffect(() => {
    if (remaining <= 0) { onSkip(); return; }
    const t = setTimeout(() => setRemaining(r => r - 1), 1000);
    return () => clearTimeout(t);
  }, [remaining, onSkip]);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return (
    <Card className="border-amber-500/40 bg-amber-500/5" data-testid="card-micro-rest">
      <CardContent className="p-4 flex items-center gap-3">
        <Timer className="h-5 w-5 text-amber-500 shrink-0" />
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500">Rest</p>
          <p className="text-2xl font-black tabular-nums" data-testid="text-micro-rest-remaining">
            {mins}:{secs.toString().padStart(2, "0")}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onSkip} className="text-xs" data-testid="button-skip-rest">
          Skip
        </Button>
      </CardContent>
    </Card>
  );
}

export default function MicroSessionPage() {
  const { weightUnit } = useUnits();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [duration, setDuration] = useState<10 | 15 | 20>(15);
  const [intent, setIntent] = useState<Intent>("strength");
  const [equipment, setEquipment] = useState<Equip[]>(["bodyweight"]);
  const [session, setSession] = useState<MicroSession | null>(null);
  const [plan, setPlan] = useState<MicroPlan | null>(null);
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [sets, setSets] = useState<SetState[][]>([]);
  const [restFor, setRestFor] = useState<{ exIdx: number; setIdx: number; duration: number } | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/workouts/micro-session", {
        durationMinutes: duration,
        intent,
        equipment,
      });
      return res.json() as Promise<{ session: MicroSession; plan: MicroPlan }>;
    },
    onSuccess: (data) => {
      setSession(data.session);
      setPlan(data.plan);
      setStartedAt(Date.now());
      setExerciseIndex(0);
      setSets(data.plan.exercises.map(ex => Array.from({ length: ex.sets }, () => ({
        weight: "", reps: "", rpe: "", completed: false,
      }))));
    },
    onError: (err: unknown) => {
      // apiRequest throws `${status}: ${body}` where body is `{ message }` JSON.
      let description = "Try again in a moment.";
      if (err instanceof Error) {
        const m = err.message.replace(/^\d+:\s*/, "");
        try { description = JSON.parse(m).message ?? description; } catch { if (m) description = m; }
      }
      toast({ title: "Generation failed", description, variant: "destructive" });
    },
  });

  const completeMutation = useMutation({
    mutationFn: async () => {
      if (!startedAt) throw new Error("No session");
      // If the session couldn't be persisted at generation time, still let the
      // athlete finish — we just can't sync it to their history.
      if (!session) return { saved: false as const };
      const durationSeconds = Math.round((Date.now() - startedAt) / 1000);
      const res = await apiRequest("POST", `/api/workouts/micro-session/${session.id}/complete`, {
        durationSeconds,
      });
      await res.json();
      return { saved: true as const };
    },
    onSuccess: (result) => {
      if (result.saved) {
        queryClient.invalidateQueries({ queryKey: ["/api/me/nsvs"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["/api/adherence"] });
        queryClient.invalidateQueries({ queryKey: ["/api/workout-history"] });
        toast({ title: "Session logged", description: "Counts toward your streak." });
      } else {
        toast({ title: "Session complete", description: "Nice work — couldn't sync to your history this time." });
      }
      setLocation("/");
    },
    onError: () => toast({ title: "Save failed", variant: "destructive" }),
  });

  const totalSets = useMemo(() => sets.reduce((sum, s) => sum + s.length, 0), [sets]);
  const completedSets = useMemo(() => sets.reduce((sum, s) => sum + s.filter(x => x.completed).length, 0), [sets]);
  const allDone = totalSets > 0 && completedSets === totalSets;
  const currentEx = plan?.exercises[exerciseIndex];
  const currentExSets = sets[exerciseIndex] ?? [];
  const nextIncompleteIdx = currentExSets.findIndex(s => !s.completed);

  const updateSet = (setIdx: number, field: keyof SetState, value: string | boolean) => {
    setSets(prev => prev.map((row, i) =>
      i !== exerciseIndex ? row : row.map((s, j) => j !== setIdx ? s : { ...s, [field]: value })
    ));
  };

  const logSet = (setIdx: number) => {
    if (!currentEx) return;
    updateSet(setIdx, "completed", true);
    setRestFor({ exIdx: exerciseIndex, setIdx, duration: currentEx.restSeconds });
  };

  const goToNext = () => {
    if (!plan) return;
    if (exerciseIndex < plan.exercises.length - 1) setExerciseIndex(i => i + 1);
  };

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="px-4 pt-4 flex items-center gap-2">
        <h1 className="text-lg font-black uppercase tracking-tight" data-testid="text-page-title">Micro Session</h1>
        <Badge className="ml-auto bg-amber-500/15 text-amber-400 border-0 text-[10px] font-bold uppercase tracking-wider">
          <Zap className="h-3 w-3 mr-1" />AI
        </Badge>
      </div>

      {!plan ? (
        <div className="px-4 pt-4 space-y-4">
          <Card data-testid="card-config">
            <CardContent className="p-4 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Duration</p>
                <ToggleGroup
                  type="single"
                  value={String(duration)}
                  onValueChange={(v) => v && setDuration(parseInt(v, 10) as 10 | 15 | 20)}
                  className="grid grid-cols-3 gap-2"
                >
                  {DURATIONS.map(d => (
                    <ToggleGroupItem
                      key={d}
                      value={String(d)}
                      className="flex-col h-auto py-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      data-testid={`button-duration-${d}`}
                    >
                      <span className="text-lg font-black">{d}</span>
                      <span className="text-[9px] uppercase tracking-wider">min</span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Intent</p>
                <ToggleGroup
                  type="single"
                  value={intent}
                  onValueChange={(v) => v && setIntent(v as Intent)}
                  className="grid grid-cols-3 gap-2"
                >
                  {INTENTS.map(({ value, label, icon: Icon }) => (
                    <ToggleGroupItem
                      key={value}
                      value={value}
                      className="flex-col h-auto py-3 gap-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      data-testid={`button-intent-${value}`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-xs font-semibold">{label}</span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Equipment</p>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(EQUIP_LABELS) as Equip[]).map(e => {
                    const on = equipment.includes(e);
                    return (
                      <button
                        key={e}
                        type="button"
                        onClick={() => setEquipment(prev => on ? prev.filter(x => x !== e) : [...prev, e])}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold border ${on ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border/40 text-muted-foreground"}`}
                        data-testid={`button-equipment-${e}`}
                      >
                        {EQUIP_LABELS[e]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          <Button
            className="w-full h-12 font-black uppercase tracking-wider"
            disabled={equipment.length === 0 || generateMutation.isPending}
            onClick={() => generateMutation.mutate()}
            data-testid="button-generate"
          >
            {generateMutation.isPending ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Building…</>
            ) : (
              <><Sparkles className="h-4 w-4 mr-2" /> Generate Session</>
            )}
          </Button>
        </div>
      ) : currentEx ? (
        <div className="px-4 pt-4 space-y-4">
          <Card className="border-primary/30 bg-gradient-to-br from-primary/10 to-transparent" data-testid="card-plan-header">
            <CardContent className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{plan.name}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">{plan.summary}</p>
                </div>
                <Badge className="text-[10px] bg-primary/20 text-primary border-0 font-bold shrink-0">
                  <Timer className="h-3 w-3 mr-1" />{duration}m
                </Badge>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => setExerciseIndex(i => Math.max(0, i - 1))}
              disabled={exerciseIndex === 0}
              data-testid="button-prev-exercise"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground" data-testid="text-exercise-counter">
              Exercise {exerciseIndex + 1}/{plan.exercises.length}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={goToNext}
              disabled={exerciseIndex >= plan.exercises.length - 1}
              data-testid="button-next-exercise"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div>
            <h2 className="text-2xl font-black tracking-tight" data-testid={`text-current-exercise-${exerciseIndex}`}>{currentEx.name}</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Target: {currentEx.sets} × {currentEx.reps} · rest {currentEx.restSeconds}s
            </p>
            {currentEx.notes && <p className="text-[11px] text-muted-foreground italic mt-1">{currentEx.notes}</p>}
          </div>

          {restFor && restFor.exIdx === exerciseIndex && (
            <MicroRestTimer
              duration={restFor.duration}
              onSkip={() => setRestFor(null)}
            />
          )}

          <div className="space-y-2">
            {currentExSets.map((s, si) => {
              if (s.completed) {
                return (
                  <div
                    key={si}
                    className="flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-3"
                    data-testid={`row-completed-set-${exerciseIndex}-${si}`}
                  >
                    <div className="w-7 h-7 rounded-full bg-primary-foreground/20 flex items-center justify-center">
                      <Check className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-sm font-bold flex-1">Set {si + 1}</span>
                    <span className="text-sm font-bold tabular-nums">
                      {s.weight ? `${weightUnit === "kg" ? lbToKg(Number(s.weight)).toFixed(1) : s.weight} ${weightUnit} × ` : ""}{s.reps}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-primary-foreground/70 text-xs h-7 px-2 no-default-hover-elevate no-default-active-elevate"
                      onClick={() => updateSet(si, "completed", false)}
                      data-testid={`button-redo-set-${exerciseIndex}-${si}`}
                    >
                      Redo
                    </Button>
                  </div>
                );
              }
              if (si === nextIncompleteIdx) {
                return (
                  <div key={si} className="space-y-2" data-testid={`row-active-set-${exerciseIndex}-${si}`}>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder={weightUnit}
                        value={s.weight}
                        onChange={e => updateSet(si, "weight", e.target.value)}
                        className="text-center text-base font-bold"
                        data-testid={`input-weight-${exerciseIndex}-${si}`}
                      />
                      <Input
                        type="number"
                        inputMode="numeric"
                        placeholder={currentEx.reps}
                        value={s.reps}
                        onChange={e => updateSet(si, "reps", e.target.value)}
                        className="text-center text-base font-bold"
                        data-testid={`input-reps-${exerciseIndex}-${si}`}
                      />
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder="RPE"
                        value={s.rpe}
                        onChange={e => updateSet(si, "rpe", e.target.value)}
                        className="text-center text-base font-bold"
                        data-testid={`input-rpe-${exerciseIndex}-${si}`}
                      />
                    </div>
                    <Button
                      className="w-full h-11 font-black uppercase tracking-wider"
                      onClick={() => logSet(si)}
                      data-testid={`button-log-set-${exerciseIndex}-${si}`}
                    >
                      <Check className="mr-2 h-4 w-4" />
                      Log Set {si + 1}/{currentExSets.length}
                    </Button>
                  </div>
                );
              }
              return (
                <div
                  key={si}
                  className="flex items-center gap-2 rounded-xl bg-card border border-border/40 px-4 py-3 opacity-60"
                  data-testid={`row-pending-set-${exerciseIndex}-${si}`}
                >
                  <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-bold">{si + 1}</div>
                  <span className="text-sm text-muted-foreground flex-1">Set {si + 1}</span>
                  <span className="text-xs text-muted-foreground">{currentEx.reps} reps</span>
                </div>
              );
            })}
          </div>

          {nextIncompleteIdx === -1 && exerciseIndex < plan.exercises.length - 1 && (
            <Button
              className="w-full h-11 font-bold"
              onClick={goToNext}
              data-testid="button-next-exercise-cta"
            >
              Next Exercise <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          )}

          <Button
            className="w-full h-12 font-black uppercase tracking-wider"
            disabled={!allDone || completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            data-testid="button-finish"
          >
            {completeMutation.isPending ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving…</>
            ) : (
              <><CheckCircle2 className="h-4 w-4 mr-2" /> Finish Session ({completedSets}/{totalSets})</>
            )}
          </Button>

          <Button
            variant="ghost"
            className="w-full text-xs text-muted-foreground"
            onClick={() => { setPlan(null); setSession(null); setSets([]); setStartedAt(null); setExerciseIndex(0); setRestFor(null); }}
            data-testid="button-regenerate"
          >
            <X className="h-3 w-3 mr-1" /> Discard & Regenerate
          </Button>
        </div>
      ) : null}
    </div>
  );
}
