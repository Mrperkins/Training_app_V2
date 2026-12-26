/**
 * client/src/pages/workout.tsx
 *
 * Page: Workout. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect, useCallback, useRef, useMemo, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import confetti from "canvas-confetti";
import { useCapabilities } from "@/lib/capabilities";
import { CreatorLiveBar, FanLiveStrip } from "@/components/live-control";
import {
  CHAT_PILL_OFFSET_BOTTOM_CSS,
  CHAT_PILL_CLEARANCE_CSS,
} from "@/lib/workout-chat-geometry";
import { Card, CardContent } from "@/components/ui/card";
import RecoveryCoachBlock from "@/components/recovery-coach-block";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { enqueueSetLog, drainQueue, getPendingCount } from "@/lib/offline-queue";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import type { ProgramWorkout, ProgramExercise, Exercise, SetLog, ExerciseSwap, UserProfile, WorkoutLog } from "@shared/schema";
import type { CircadianSwap } from "@shared/circadian";
import type { RowAdjustment, SessionAdjustmentSummary } from "@shared/session-adjust";
import { previousPerformance } from "@shared/previous-performance";
import { entryMatchesLb, entryTextToLb, formatLoad, lbToEntryText, spokenWeight, type EntryWeightUnit } from "@shared/weight-entry";
import { isUnloadedEquipment } from "@shared/plate-step";
import { needsWeight, setValueProblem } from "@shared/set-entry";
import { effectiveExerciseId, targetAppliesTo } from "@shared/exercise-swap";
import { adjustRest, followClockBack, isRestOver, loadRest, remainingSec, saveRest, startRest, type RestState } from "@shared/rest-timer";

type ProgramExerciseWithCircadian = ProgramExercise & {
  circadianSwap?: CircadianSwap | null;
  // Today's Daily Synthesis adjustment (shared/session-adjust.ts).
  adjustment?: RowAdjustment | null;
  sessionAdjustment?: SessionAdjustmentSummary | null;
};
import { ADAPTED_SESSION_LABELS, type AdaptedSessionType, PATHWAYS, type PathwayKey, exerciseConflictsWithPathway } from "@shared/pathways";
import { isDomingPromptCandidate } from "@shared/postpartum";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CelebrateBurst } from "@/components/celebrate-burst";
import { SessionBanner } from "@/components/session-banner";
import { C, Ic, tint, Label, Dots } from "@/lib/volt";
import { BodyMap, bodyMapSex, type MuscleGroup } from "@/components/muscle-map/BodyMap";

interface TodayCheckInResponse {
  id: number;
  recordedAt: string | null;
  adaptedSessionType: AdaptedSessionType | null;
  adaptationReason: string | null;
}

import { getMuscleGroupImageUrl } from "@shared/muscle-groups";
import { AutoregPanel } from "@/components/workout/autoreg-panel";
// Task #300 — VBT pairing inside the active workout (BLE or camera fallback).
import { VbtPairingCard } from "@/components/vbt-pairing-card";

interface SetEntry {
  setNumber: number;
  weight: string;
  reps: string;
  rpe: string;
  completed: boolean;
  /** The exercise this set was logged as. Redo re-logs it as that exercise,
   *  so a set done before a swap (or a swap reset) keeps the lift she did. */
  exerciseId?: number;
}

/**
 * The set's weight field, in the athlete's own unit. The logger's state stays
 * in pounds (what is saved, autofilled and compared); a kg athlete types and
 * reads kilograms. Her own text is kept while she types ("60."), and replaced
 * only when the pounds change from outside (autofill, Same weight).
 */
function UnitWeightInput({ lb, unit, onLbChange, ...rest }: {
  lb: string;
  unit: EntryWeightUnit;
  onLbChange: (lb: string) => void;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type">) {
  const [text, setText] = useState(() => lbToEntryText(lb, unit));
  useEffect(() => {
    setText(prev => (entryMatchesLb(prev, lb, unit) ? prev : lbToEntryText(lb, unit)));
  }, [lb, unit]);
  return (
    <Input
      {...rest}
      type="number"
      inputMode="decimal"
      step="any"
      value={text}
      onChange={e => {
        setText(e.target.value);
        onLbChange(entryTextToLb(e.target.value, unit));
      }}
    />
  );
}

/** The server's own message from an apiRequest error ("409: {\"message\":…}"). */
function serverMessage(e: Error): string {
  const body = e.message.replace(/^\d{3}: /, "");
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed.message === "string") return parsed.message;
  } catch { /* not JSON */ }
  return body || "Try again.";
}

/** Finish refused because sets logged offline haven't reached the server yet. */
class SetsAwaitingSync extends Error {
  constructor(readonly count: number) {
    super(`${count} set(s) still waiting to sync`);
  }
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

// Finish-of-session confetti. Honors prefers-reduced-motion.
function ConfettiEffect() {
  useEffect(() => {
    const reduceMotion = typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    let cancelled = false;
    const colors = ["#ff6b6b", "#feca57", "#48dbfb", "#ff9ff3", "#54a0ff", "#5f27cd", "#caff00"];
    const end = Date.now() + 3500;
    const tick = () => {
      if (cancelled) return;
      confetti({ particleCount: 6, angle: 60, spread: 55, origin: { x: 0, y: 0.7 }, colors });
      confetti({ particleCount: 6, angle: 120, spread: 55, origin: { x: 1, y: 0.7 }, colors });
      if (Date.now() < end) requestAnimationFrame(tick);
    };
    confetti({ particleCount: 120, spread: 90, origin: { x: 0.5, y: 0.6 }, colors });
    tick();
    return () => { cancelled = true; };
  }, []);

  return <div className="sr-only" aria-hidden="true" data-testid="confetti-effect" />;
}

// Task #413 — Equipment-aware swap dialog. Wraps the legacy
// ExerciseSwapDialog with an environment picker (saved
// equipmentEnvironments + ad-hoc equipment chips) and a server-scored
// recommendation list. The athlete can either accept a server rec
// (which carries a load-equivalent suggestion) or fall back to the
// classic "browse all alternatives" view by clearing the environment.
const EQUIPMENT_TOKENS: { token: string; label: string }[] = [
  { token: "barbell", label: "Barbell" },
  { token: "rack", label: "Squat rack" },
  { token: "dumbbells", label: "Dumbbells" },
  { token: "kettlebell", label: "Kettlebell" },
  { token: "cable_machine", label: "Cable machine" },
  { token: "machine", label: "Plate-loaded machine" },
  { token: "smith_machine", label: "Smith machine" },
  { token: "bands", label: "Resistance bands" },
  { token: "trx", label: "Suspension trainer" },
];

interface SwapRecommendation {
  exerciseId: number;
  name: string;
  stimulusMatchScore: number;
  reasons: string[];
  recommendedLoadLb?: number | null;
  equipmentAvailable?: boolean;
}

interface SwapRecommendationsResponse {
  target: { id: number; name: string; equipment: string };
  availableEquipment: string[] | null;
  targetEstimated1RmLb: number | null;
  recommendations: SwapRecommendation[];
  refusedForInjury: Array<{ exerciseId: number; name: string; injury: string }>;
  injuryLocations: string[];
}

// Format an lb value in the athlete's preferred unit. Sets state always
// stores weight in lb (display layers convert at render-time), so this
// is purely a presentation helper for recs + the toast.
function formatLoadInUnit(loadLb: number, unit: "lb" | "kg"): string {
  return `${formatLoad(loadLb, unit)} ${unit}`;
}

function EquipmentSwapDialog({
  currentExercise,
  exercises,
  onSwap,
  isSwapped,
  onReset,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  currentExercise: Exercise;
  exercises: Exercise[];
  onSwap: (newExerciseId: number, reason: string, equipmentContext: {
    environmentName: string | null;
    equipment: string[];
    loadAdjustmentLb: number | null;
    reasonCode: "equipment_unavailable" | "injury" | "preference" | "coach_swap";
  }) => void;
  isSwapped?: boolean;
  onReset?: () => void;
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (v: boolean) => {
    if (isControlled) controlledOnOpenChange?.(v);
    else setInternalOpen(v);
  };
  const { weightUnit } = useUnits();

  // Pull saved environments off the athlete's profile so the picker can
  // offer "Home gym", "Hotel", etc. without an extra fetch on each open.
  const { data: profile } = useQuery<UserProfile>({ queryKey: ["/api/profile"] });
  const savedEnvironments = (profile?.equipmentEnvironments ?? []) as Array<{ id: string; name: string; equipment: string[] }>;

  const [envId, setEnvId] = useState<string>("");          // "" = ad-hoc / unfiltered
  const [adHocEquipment, setAdHocEquipment] = useState<string[]>([]);

  // Effective equipment list driving the recommendations query.
  const effectiveEquipment = useMemo(() => {
    if (envId === "__none__") return null;                  // explicit "no filter"
    if (envId) return savedEnvironments.find(e => e.id === envId)?.equipment ?? [];
    return adHocEquipment.length > 0 ? adHocEquipment : null;
  }, [envId, adHocEquipment, savedEnvironments]);

  // Distinct sentinels in the query key so React Query refetches when
  // switching between "no filter" (null) and "bodyweight-only" ([]) — a
  // shared "" key would alias both states and serve stale data.
  const equipmentKey = effectiveEquipment === null ? "__any__" : effectiveEquipment.length === 0 ? "__bodyweight__" : effectiveEquipment.join(",");
  const recsQuery = useQuery<SwapRecommendationsResponse>({
    queryKey: ["/api/exercise-swaps/recommendations", currentExercise.id, equipmentKey],
    queryFn: async () => {
      const params = new URLSearchParams({ exerciseId: String(currentExercise.id) });
      // Always send the `equipment` param when the athlete picked any
      // environment (including the empty / bodyweight-only case). Only
      // an unset param disables the server-side filter.
      if (effectiveEquipment !== null) params.set("equipment", effectiveEquipment.join(","));
      const r = await fetch(`/api/exercise-swaps/recommendations?${params.toString()}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed to load swap recommendations");
      return r.json();
    },
    enabled: open,
  });

  const toggleAdHoc = (token: string) => {
    setAdHocEquipment(prev => prev.includes(token)
      ? prev.filter(t => t !== token)
      : [...prev, token]);
  };

  const buildContext = (rec?: SwapRecommendation): {
    environmentName: string | null;
    equipment: string[];
    loadAdjustmentLb: number | null;
    reasonCode: "equipment_unavailable" | "injury" | "preference" | "coach_swap";
  } => {
    const envName = envId && envId !== "__none__"
      ? savedEnvironments.find(e => e.id === envId)?.name ?? null
      : null;
    return {
      environmentName: envName,
      equipment: effectiveEquipment ?? [],
      loadAdjustmentLb: rec?.recommendedLoadLb ?? null,
      reasonCode: effectiveEquipment !== null ? "equipment_unavailable" : "preference",
    };
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div className="flex gap-1">
        <DialogTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            style={isSwapped ? { borderColor: tint(C.sapphire, 50), color: C.sapphire } : undefined}
            data-testid="button-swap-exercise"
          >
            <Ic n="refresh" sz={14} />
            {isSwapped ? "Swapped" : "Equipment swap"}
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
            <Ic n="refresh" sz={12} />
            Reset
          </Button>
        )}
      </div>
      <DialogContent className="max-h-[85vh] overflow-y-auto max-w-2xl" data-testid="dialog-equipment-swap">
        <DialogHeader>
          <DialogTitle>Equipment swap</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Replace <span className="font-medium text-foreground">{currentExercise.name}</span> with the closest stimulus you can perform with what's on hand.
        </p>

        <div className="mt-3 space-y-3">
          <div>
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Equipment environment</Label>
            <select
              value={envId}
              onChange={(e) => { setEnvId(e.target.value); if (e.target.value) setAdHocEquipment([]); }}
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              data-testid="select-equipment-environment"
            >
              <option value="">Ad-hoc (pick chips below)</option>
              <option value="__none__">No filter (any equipment)</option>
              {savedEnvironments.map(env => (
                <option key={env.id} value={env.id}>{env.name} ({env.equipment.length} items)</option>
              ))}
            </select>
          </div>

          {!envId && (
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Ad-hoc equipment</Label>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {EQUIPMENT_TOKENS.map(t => {
                  const active = adHocEquipment.includes(t.token);
                  return (
                    <button
                      key={t.token}
                      type="button"
                      onClick={() => toggleAdHoc(t.token)}
                      className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${active ? "border-emerald-500 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground hover:border-foreground/40"}`}
                      data-testid={`chip-equipment-${t.token}`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="mt-4">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Recommended swaps</Label>
          {recsQuery.isLoading && (
            <p className="text-sm text-muted-foreground italic mt-2" data-testid="text-recs-loading">Scoring alternatives…</p>
          )}
          {recsQuery.data && recsQuery.data.injuryLocations.length > 0 && (
            <div
              className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5"
              data-testid="alert-injury-refusal"
            >
              <p className="text-xs font-medium text-amber-300">
                Active pain report{recsQuery.data.injuryLocations.length === 1 ? "" : "s"}: {recsQuery.data.injuryLocations.join(", ")}
              </p>
              {recsQuery.data.refusedForInjury.length > 0 && (
                <p className="text-[11px] text-muted-foreground mt-1" data-testid="text-injury-refused-count">
                  {recsQuery.data.refusedForInjury.length} candidate{recsQuery.data.refusedForInjury.length === 1 ? "" : "s"} hidden — would load the injured area.
                </p>
              )}
            </div>
          )}
          {recsQuery.data && recsQuery.data.recommendations.length === 0 && (
            <p className="text-sm text-muted-foreground italic mt-2" data-testid="text-no-safe-recs">
              {recsQuery.data.refusedForInjury.length > 0
                ? "No safe alternatives found — every close match would load your injured area. Resolve the pain report or pick a different exercise."
                : "No close matches found. Try broadening your equipment or clearing the filter."}
            </p>
          )}
          {recsQuery.data && (
            <div className="mt-2 space-y-2" data-testid="list-recommendations">
              {recsQuery.data.recommendations.map(rec => {
                const missing = rec.equipmentAvailable === false;
                return (
                  <div
                    key={rec.exerciseId}
                    className={`rounded-md border p-3 ${missing ? "border-amber-500/40 bg-amber-500/5" : "border-emerald-500/30 bg-emerald-500/5"}`}
                    data-testid={`row-rec-${rec.exerciseId}`}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <p className="text-sm font-medium" data-testid={`text-rec-name-${rec.exerciseId}`}>{rec.name}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Match score {rec.stimulusMatchScore}
                          {typeof rec.recommendedLoadLb === "number" && rec.recommendedLoadLb > 0 && (
                            <> · Suggested load <span className="font-semibold tabular-nums" data-testid={`text-rec-load-${rec.exerciseId}`}>{formatLoadInUnit(rec.recommendedLoadLb, weightUnit)}</span></>
                          )}
                        </p>
                        {rec.reasons.length > 0 && (
                          <p className="text-[10px] text-muted-foreground mt-1">{rec.reasons.join(" · ")}</p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant={missing ? "outline" : "default"}
                        onClick={() => {
                          onSwap(rec.exerciseId, missing ? "Closest stimulus (equipment missing)" : "Equipment-aware swap", buildContext(rec));
                          setOpen(false);
                        }}
                        data-testid={`button-select-rec-${rec.exerciseId}`}
                      >
                        Select
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Legacy fallback — full muscle-group browse list. Always
              accessible via the toggle so the athlete is never trapped
              by sparse recs (e.g. exotic primary mover or strict
              equipment env). Mirrors the pre-#413 swap UX. */}
          <BrowseAllAlternatives
            currentExercise={currentExercise}
            exercises={exercises}
            onSelect={(exId) => {
              onSwap(exId, "Browsed alternatives", buildContext());
              setOpen(false);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BrowseAllAlternatives({
  currentExercise, exercises, onSelect,
}: {
  currentExercise: Exercise;
  exercises: Exercise[];
  onSelect: (exerciseId: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const sameGroup = useMemo(
    () => exercises.filter(e => e.muscleGroup === currentExercise.muscleGroup && e.id !== currentExercise.id),
    [exercises, currentExercise],
  );
  return (
    <div className="mt-4 border-t border-border pt-3">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        data-testid="button-toggle-browse-all"
      >
        {expanded ? "Hide" : "Browse all"} {currentExercise.muscleGroup.replace(/_/g, " ")} alternatives ({sameGroup.length})
      </button>
      {expanded && (
        <div className="mt-2 space-y-1 max-h-64 overflow-y-auto" data-testid="list-browse-all">
          {sameGroup.length === 0 && (
            <p className="text-xs text-muted-foreground italic">No other exercises in this muscle group.</p>
          )}
          {sameGroup.map(e => (
            <button
              key={e.id}
              type="button"
              onClick={() => onSelect(e.id)}
              className="w-full text-left px-2.5 py-1.5 rounded-md border border-border text-xs hover:border-foreground/40 hover:bg-foreground/5"
              data-testid={`button-browse-${e.id}`}
            >
              <span className="font-medium">{e.name}</span>
              <span className="text-muted-foreground ml-2 text-[10px]">{e.equipment}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ExerciseSwapDialog({
  currentExercise,
  exercises,
  onSwap,
  isSwapped,
  onReset,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  hideTrigger,
}: {
  currentExercise: Exercise;
  exercises: Exercise[];
  onSwap: (newExerciseId: number, reason?: string) => void;
  isSwapped?: boolean;
  onReset?: () => void;
  // Optional controlled open — when present, allows other CTAs (e.g. the
  // pathway "find a safer alternative" banner) to open the same dialog
  // without rendering a duplicate trigger button.
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
  hideTrigger?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (v: boolean) => {
    if (isControlled) controlledOnOpenChange?.(v);
    else setInternalOpen(v);
  };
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
      {!hideTrigger && (
        <div className="flex gap-1">
          <DialogTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              style={isSwapped ? { borderColor: tint(C.sapphire, 50), color: C.sapphire } : undefined}
              data-testid="button-swap-exercise"
            >
              <Ic n="refresh" sz={14} />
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
              <Ic n="refresh" sz={12} />
              Reset
            </Button>
          )}
        </div>
      )}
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

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Shows a rest owned by the page (`rest`, a deadline). It reads the wall
 * clock on every tick and whenever the page becomes visible again, so a
 * locked phone, a throttled tab, a re-render or switching focus mode can't
 * stall or restart it.
 */
function RestTimer({ rest, onAdjust, onClockBack, onComplete, onSkip }: {
  rest: RestState;
  onAdjust: (deltaSec: number) => void;
  /** The device clock went back from `prevNow` to `now`; the page moves the deadline with it. */
  onClockBack: (prevNow: number, now: number) => void;
  /** `late` is true when the rest ended a while ago (phone locked, app in the background); `endedAt` identifies the rest. */
  onComplete: (late: boolean, endedAt: number) => void;
  onSkip: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  // Callers pass inline handlers; keep the latest one without restarting the clock.
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onClockBackRef = useRef(onClockBack);
  onClockBackRef.current = onClockBack;
  const completedForRef = useRef<number | null>(null);
  const lastNowRef = useRef(now);

  useEffect(() => {
    const tick = () => {
      const t = Date.now();
      if (t < lastNowRef.current) onClockBackRef.current(lastNowRef.current, t);
      lastNowRef.current = t;
      setNow(t);
    };
    const interval = setInterval(tick, 250);
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, []);

  const over = isRestOver(rest, now);
  useEffect(() => {
    if (!over || completedForRef.current === rest.endsAt) return;
    completedForRef.current = rest.endsAt;
    const late = now - rest.endsAt > 3_000;
    if (!late) playTimerSound();
    onCompleteRef.current(late, rest.endsAt);
  }, [over, rest.endsAt, now]);

  const remaining = remainingSec(rest, now);
  const totalDuration = rest.totalSec;
  const adjust = (delta: number) => onAdjust(delta);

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

function WarmupCooldown({ type, muscleGroups, onSkip, checkedItems, onToggleItem, collapsed = false, onToggleCollapsed }: {
  type: "warmup" | "cooldown";
  muscleGroups: string[];
  onSkip: () => void;
  // Source-of-truth list of completed item labels (string[]) — keyed by
  // label rather than index so the persisted record survives changes to
  // the static getWarmup/CooldownExercises lists between sessions.
  checkedItems: string[];
  onToggleItem: (item: string, next: boolean) => void;
  /** Collapsed: one row ("Warm-up · 3/8 done") that opens the list on tap. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const items = type === "warmup" ? getWarmupExercises(muscleGroups) : getCooldownExercises(muscleGroups);
  const checkedSet = new Set(checkedItems);
  const doneCount = items.filter(item => checkedSet.has(item)).length;
  const title = type === "warmup" ? "Warm-up" : "Cool-down";
  // Show/Hide swap one button for another; move focus to the one now on
  // screen so keyboard and screen-reader users don't land on <body>.
  const expandRef = useRef<HTMLButtonElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const focusAfterToggleRef = useRef(false);
  useEffect(() => {
    if (!focusAfterToggleRef.current) return;
    focusAfterToggleRef.current = false;
    (collapsed ? expandRef : collapseRef).current?.focus();
  }, [collapsed]);
  const toggle = () => {
    focusAfterToggleRef.current = true;
    onToggleCollapsed?.();
  };

  if (collapsed && onToggleCollapsed) {
    return (
      <button
        type="button"
        className="mx-4 mt-4 flex items-center justify-between gap-2 text-left"
        style={{ width: "calc(100% - 2rem)", minHeight: 44, background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`, padding: "10px 16px" }}
        ref={expandRef}
        onClick={toggle}
        aria-expanded={false}
        data-testid={`button-expand-${type}`}
      >
        <span className="flex items-center gap-2">
          <Ic n="fire" sz={14} col={C.amber} />
          <span style={{ color: C.t2, fontSize: 11, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", lineHeight: 1 }}>{title}</span>
          <span style={{ fontSize: 12, color: C.t3 }} data-testid={`text-${type}-progress`}>
            {doneCount}/{items.length} done
          </span>
        </span>
        <span style={{ fontSize: 12, color: C.t3 }}>Show</span>
      </button>
    );
  }

  return (
    <div
      className="mx-4 mt-4"
      style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`, padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8 }}
      data-testid={`card-${type}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Ic n="fire" sz={14} col={C.amber} />
          <Label color={C.t2} style={{ fontSize: 11, letterSpacing: 1.5 }}>
            {title}
          </Label>
        </div>
        <div className="flex items-center gap-1">
          {onToggleCollapsed && (
            <Button
              variant="ghost"
              size="sm"
              ref={collapseRef}
              onClick={toggle}
              aria-expanded={true}
              aria-controls={`list-${type}`}
              data-testid={`button-collapse-${type}`}
            >
              Hide
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onSkip}
            data-testid={`button-skip-${type}`}
          >
            Skip
          </Button>
        </div>
      </div>
      {/* Rows touch (each row is a ≥ 24 px target on its own): with an 8 px
          gap and 32 px rows the open list pushed Log Set 1 below the fold on
          a 390 × 844 phone (P2 before/after pass, 2026-12-14). */}
      <div id={`list-${type}`}>
        {items.map((item, i) => {
          const isChecked = checkedSet.has(item);
          return (
            // The whole row is the label: it names the checkbox for screen
            // readers and makes the text a tap target, not just the 16px box.
            <label key={i} htmlFor={`${type}-item-${i}`} className="flex items-center gap-2 cursor-pointer" style={{ minHeight: 28 }} data-testid={`label-${type}-${i}`}>
              <Checkbox
                id={`${type}-item-${i}`}
                checked={isChecked}
                onCheckedChange={(v) => onToggleItem(item, !!v)}
                data-testid={`checkbox-${type}-${i}`}
              />
              <span style={{ fontSize: 13, color: isChecked ? C.t4 : C.t2, textDecoration: isChecked ? "line-through" : "none" }}>
                {item}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function speak(text: string) {
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utterance);
  } catch {}
}

function GuidedSummaryView({ workoutLogId, latestInsight, setLocation, toast }: {
  workoutLogId: number;
  latestInsight: string;
  setLocation: (path: string) => void;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const { weightUnit } = useUnits();
  const { data: setLogs } = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", workoutLogId, "sets"],
  });
  const { data: workoutLog } = useQuery<{ duration: number | null }>({
    queryKey: ["/api/workout-logs", workoutLogId],
  });
  const totals = useMemo(() => {
    const completed = (setLogs || []).filter(s => s.completed);
    const totalReps = completed.reduce((sum, s) => sum + (s.reps || 0), 0);
    const totalVolume = completed.reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0);
    return { totalReps, totalVolume };
  }, [setLogs]);
  const durationMin = workoutLog?.duration ?? 0;

  const handleShareSummary = async () => {
    const volDisplay = Math.round(weightUnit === "kg" ? totals.totalVolume / 2.20462262185 : totals.totalVolume).toLocaleString();
    const text = `Just crushed my workout! ${durationMin} min | ${volDisplay} ${weightUnit} | ${totals.totalReps} reps #${brandName().replace(/\s+/g, "")}`;
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Workout summary copied to clipboard!" });
    } catch {
      toast({ title: "Could not copy to clipboard", variant: "destructive" });
    }
  };

  return (
    <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background" data-testid="screen-guided-workout-summary">
      <div className="flex-1 flex items-center justify-center p-4">
        <div
          style={{
            width: "100%", position: "relative", overflow: "hidden",
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderLeft: `2px solid ${C.emerald}`, padding: 24, display: "flex",
            flexDirection: "column", gap: 16, textAlign: "center",
          }}
          data-testid="card-guided-summary"
        >
          <h2 style={{ color: C.t1, fontFamily: "var(--font-display)", fontSize: 24, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>
            Great workout!
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            {[
              { label: "min", value: String(durationMin), color: C.volt, testId: "text-summary-duration" },
              { label: weightUnit === "kg" ? "kg" : "lbs", value: Math.round(weightUnit === "kg" ? totals.totalVolume / 2.20462262185 : totals.totalVolume).toLocaleString(), color: C.sapphire, testId: "text-summary-volume" },
              { label: "reps", value: String(totals.totalReps), color: C.amber, testId: "text-summary-reps" },
            ].map(s => (
              <div key={s.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                <span data-testid={s.testId} style={{ color: s.color, fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{s.value}</span>
                <Label>{s.label}</Label>
              </div>
            ))}
          </div>
          {latestInsight && (
            <div
              style={{
                background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
                padding: 14, display: "flex", flexDirection: "column", gap: 8, textAlign: "left",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Ic n="cpu" sz={14} col={C.volt} />
                <Label color={C.volt} style={{ fontSize: 10, letterSpacing: 2 }}>{brandName()} Insights</Label>
              </div>
              <p style={{ color: C.t2, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line" }}>{latestInsight}</p>
            </div>
          )}
          <div className="flex flex-col gap-2 pt-2 pb-safe">
            <Button onClick={handleShareSummary} data-testid="button-share-summary">
              <Ic n="menu" sz={16} sx={{ marginRight: 8 }} />
              Share Summary
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await apiRequest("POST", "/api/social/feed/share-workout", { workoutLogId });
                  toast({ title: "Shared with friends" });
                } catch (e: any) {
                  toast({ title: "Share failed", description: e?.message ?? "", variant: "destructive" });
                }
              }}
              data-testid="button-share-to-friends"
            >
              Share to Friends
            </Button>
            <Button variant="outline" onClick={() => setLocation("/")} data-testid="button-done-workout">
              Done
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Workout() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const { weightUnit } = useUnits();
  // Detect a guided-completion handoff from /video-coach. When set, the page
  // jumps straight to the workout-summary share card instead of the editor.
  const guidedSummaryWorkoutLogId = (() => {
    if (typeof window === "undefined") return null;
    const p = new URLSearchParams(window.location.search);
    const v = p.get("summary");
    return v ? Number(v) : null;
  })();
  const [workoutLogId, setWorkoutLogId] = useState<number | null>(guidedSummaryWorkoutLogId);
  // Training along with a live creator: tell the server which log is ours
  // so finishing it credits us on their session.
  const liveAttachedRef = useRef<number | null>(null);
  useEffect(() => {
    const p = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const liveId = Number(p?.get("live")) || null;
    if (!liveId || !workoutLogId || liveAttachedRef.current === workoutLogId) return;
    liveAttachedRef.current = workoutLogId;
    apiRequest("POST", `/api/train-with/live/${liveId}/attach`, { workoutLogId }).catch(() => {});
  }, [workoutLogId]);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0);
  const [focusMode, setFocusMode] = useState(false);
  const [sets, setSets] = useState<Record<number, SetEntry[]>>({});
  // startTime is rebased to server `workout_logs.started_at` once a log
  // is resolved, so resume/refresh keeps an accurate elapsed timer.
  const [startTime, setStartTime] = useState(() => Date.now());
  const startTimeRebasedRef = useRef(false);
  const [elapsed, setElapsed] = useState(0);
  // Guards against double-creating a log when the resume-or-create
  // effect re-runs before the POST resolves.
  const workoutLogResolvedRef = useRef<boolean>(!!guidedSummaryWorkoutLogId);
  // Hydrate persisted sets from the server once per resumed log id.
  const setsHydratedRef = useRef<number | null>(null);
  // Resume/discard prompt when an unfinished log exists for a different
  // programWorkoutId than today's.
  const [resumeConflict, setResumeConflict] = useState<WorkoutLog | null>(null);
  // When a conflicting workout is resumed, override `todayWorkout` to
  // the resumed log's programWorkoutId so set hydration maps correctly.
  const [resumedWorkoutId, setResumedWorkoutId] = useState<number | null>(null);
  const exerciseIndexHydratedRef = useRef<number | null>(null);
  // The running rest between sets: a deadline owned by the page (not by the
  // timer on screen), saved per account + workout so a reload, an app restart
  // or switching focus mode carries on where it was (shared/rest-timer.ts).
  const [rest, setRest] = useState<RestState | null>(null);
  const showRestTimer = rest !== null;
  const [exerciseNotes, setExerciseNotes] = useState<Record<number, string>>({});
  const [showNotes, setShowNotes] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(false);
  const [showWarmup, setShowWarmup] = useState(true);
  // null = follow the session: the warm-up list folds to one row once she has
  // logged a working set or ticked every item, so the set she is on and her
  // rest stay on screen. A tap on Show / Hide is her choice and sticks.
  const [warmupOpen, setWarmupOpen] = useState<boolean | null>(null);
  const [showCooldown, setShowCooldown] = useState(false);
  // Per-item completion state for the warm-up & cool-down checklists.
  // Stored as the list of *labels* the user has ticked (rather than indices)
  // so the persisted record is robust to changes in getWarmup/CooldownExercises.
  // Hydrated from /api/workout-logs/:id on first load and PATCHed back when
  // the athlete toggles a checkbox.
  const [warmupChecked, setWarmupChecked] = useState<string[]>([]);
  const [cooldownChecked, setCooldownChecked] = useState<string[]>([]);
  const checklistHydratedRef = useRef(false);
  const [showShareCard, setShowShareCard] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [endedEarly, setEndedEarly] = useState(false);
  const [showEndEarlyDialog, setShowEndEarlyDialog] = useState(false);
  const [adaptationCardCollapsed, setAdaptationCardCollapsed] = useState(false);
  const [feedbackAdaptationOverridden, setFeedbackAdaptationOverridden] = useState(false);
  const endedEarlyRef = useRef(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [latestInsight, setLatestInsight] = useState<string>("");
  // Controls the swap dialog so the pathway-warning banner can open it
  // alongside the existing swap button on the exercise header.
  const [swapOpen, setSwapOpen] = useState(false);
  // Secondary exercise tools live in the overflow menu; their dialogs are
  // controlled here so menu items can open them after the menu closes.
  const [guideOpen, setGuideOpen] = useState(false);
  const [domingOpen, setDomingOpen] = useState(false);
  // Task — Time-adaptive workout picker. null = full session.
  const [minutesAvailable, setMinutesAvailable] = useState<number | null>(null);
  // Offline sync state
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  // Read by the set save without a device-storage round trip on every set.
  const pendingSyncCountRef = useRef(0);
  pendingSyncCountRef.current = pendingSyncCount;
  const { user: authUser } = useAuth();
  const ownerId = authUser?.id ?? null;
  const [startupDrainDone, setStartupDrainDone] = useState(false);
  const inFlightSetSavesRef = useRef(new Set<Promise<unknown>>());
  const finishPatchedRef = useRef(false);
  const reportRefusedSets = (n: number) => toast({
    title: `${n} offline set${n === 1 ? " wasn't" : "s weren't"} saved`,
    description: "That workout was already finished or discarded when the set reached the server.",
    variant: "destructive",
  });
  const voiceCoachRef = useRef(false);

  useEffect(() => {
    voiceCoachRef.current = voiceCoachEnabled;
  }, [voiceCoachEnabled]);

  // Rest persistence. The first time the account and workout are known, pick
  // up a rest that was running before a reload; after that, every change
  // (start, ±15 s, skip, end) is saved, so a skipped or ended rest stays gone.
  const restRestoredForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ownerId || !workoutLogId) return;
    const key = `${ownerId}:${workoutLogId}`;
    const store = safeLocalStorage();
    if (restRestoredForRef.current !== key) {
      restRestoredForRef.current = key;
      if (!rest) {
        const stored = loadRest(store, ownerId, workoutLogId, Date.now());
        if (stored) setRest(stored);
        return;
      }
    }
    saveRest(store, ownerId, workoutLogId, rest);
  }, [ownerId, workoutLogId, rest]);

  const adjustCurrentRest = (deltaSec: number) =>
    setRest(prev => (prev ? adjustRest(prev, deltaSec, Date.now()) : prev));
  const restFollowClockBack = (prevNow: number, now: number) =>
    setRest(prev => (prev ? followClockBack(prev, prevNow, now) : prev));
  // Clear only the rest that ended: a set logged at 0:00 may already have
  // started the next one in the same render gap.
  const finishRest = (late: boolean, endedAt: number) => {
    setRest(prev => (prev && prev.endsAt === endedAt ? null : prev));
    if (!late && voiceCoachRef.current) speak("Rest complete");
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setElapsed(Date.now() - startTime);
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

  useEffect(() => {
    if (!ownerId) return;
    const drain = () => drainQueue(ownerId, remaining => setPendingSyncCount(remaining))
      .then(r => {
        setPendingSyncCount(r.remaining);
        if (r.refused > 0) reportRefusedSets(r.refused);
      })
      .catch(() => {});
    const handleOnline = () => {
      setIsOnline(true);
      drain();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    // Sets queued before a reload are sent now, not only on the next
    // offline → online change (which may never come). Saved sets are read
    // for resume only after this, so the screen shows the replayed sets as
    // done (otherwise she could log them again).
    getPendingCount(ownerId)
      .then(n => {
        setPendingSyncCount(n);
        return n > 0 && navigator.onLine ? drain() : undefined;
      })
      .catch(() => {})
      .finally(() => setStartupDrainDone(true));
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [ownerId]);

  // Persist currentExerciseIndex so resume lands on the exact exercise.
  useEffect(() => {
    if (!workoutLogId) return;
    if (exerciseIndexHydratedRef.current !== workoutLogId) return;
    apiRequest("PATCH", `/api/workout-logs/${workoutLogId}`, { currentExerciseIndex })
      .catch(() => { /* non-blocking */ });
  }, [workoutLogId, currentExerciseIndex]);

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

  // Train With: /workout?up=<userProgramId>&pw=<programWorkoutId>&with=<slug>
  // runs one of a creator's sessions through the normal workout screen
  // without touching the athlete's own plan (the enrolment is inactive and
  // finishing doesn't advance anything).
  const trainWith = useMemo(() => {
    if (typeof window === "undefined") return null;
    const p = new URLSearchParams(window.location.search);
    const up = Number(p.get("up")), pw = Number(p.get("pw"));
    return up > 0 && pw > 0 ? { up, pw, slug: p.get("with"), liveId: Number(p.get("live")) || null } : null;
  }, []);
  const { data: ownActiveProgram, isLoading: loadingOwnActive } = useQuery<any>({
    queryKey: ["/api/active-program"],
    enabled: !trainWith,
  });
  const { data: allUserPrograms, isLoading: loadingUserPrograms } = useQuery<any[]>({
    queryKey: ["/api/user-programs"],
    enabled: !!trainWith,
  });
  const activeProgram = trainWith ? allUserPrograms?.find((p) => p.id === trainWith.up) : ownActiveProgram;
  const loadingActive = trainWith ? loadingUserPrograms : loadingOwnActive;


  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  // User profile — surfaces a pathway-aware caution banner above the
  // current exercise when its movement pattern conflicts with the
  // athlete's pathway (rehab/postpartum). Independent of the swap dialog
  // so the banner appears even before the athlete opens the swap menu.
  const { data: workoutUserProfile } = useQuery<UserProfile | null>({
    queryKey: ["/api/profile"],
  });
  const workoutPathway = (workoutUserProfile?.pathway || null) as PathwayKey | null;
  const workoutPathwayDef = workoutPathway ? PATHWAYS[workoutPathway] : null;

  const exerciseMap = new Map<number, Exercise>();
  exercises?.forEach(e => exerciseMap.set(e.id, e));

  const programId = activeProgram?.programId;
  const userProgramId = activeProgram?.id;
  const currentWeek = activeProgram?.currentWeek || 1;
  const currentDay = activeProgram?.currentDay || 1;

  const { data: persistedSwaps, isFetched: swapsFetched } = useQuery<ExerciseSwap[]>({
    queryKey: ["/api/user-programs", userProgramId, "swaps"],
    enabled: !!userProgramId,
  });

  const exerciseSwaps = useMemo(() => {
    const map: Record<number, number> = {};
    persistedSwaps?.forEach(s => { map[s.programExerciseId] = s.replacementExerciseId; });
    return map;
  }, [persistedSwaps]);

  const swapMutation = useMutation({
    mutationFn: async ({ programExerciseId, originalExerciseId, replacementExerciseId, reason, equipmentContext }: { programExerciseId: number; originalExerciseId: number; replacementExerciseId: number; reason?: string; equipmentContext?: unknown }) => {
      return apiRequest("POST", `/api/user-programs/${userProgramId}/swaps`, { programExerciseId, originalExerciseId, replacementExerciseId, reason, equipmentContext });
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

  // Once the athlete taps Finish, the program advances server-side and the
  // "current" workout becomes the next session. The summary must keep
  // describing the session that was just done, so freeze it at finish.
  const finishedWorkoutRef = useRef<ProgramWorkout | undefined>(undefined);
  const liveTodayWorkout = (() => {
    if (!workouts) return undefined;
    if (trainWith) return workouts.find(w => w.id === trainWith.pw);
    // Resume override: if the athlete chose to resume a conflicting log,
    // use the workout that log belongs to so the rendered template
    // (and the programExerciseIds we hydrate against) matches.
    if (resumedWorkoutId != null) {
      const resumed = workouts.find(w => w.id === resumedWorkoutId);
      if (resumed) return resumed;
    }
    const exact = workouts.find(w => w.weekNumber === currentWeek && w.dayNumber === currentDay);
    if (exact) return exact;
    const availableWeeks = Array.from(new Set(workouts.map(w => w.weekNumber))).sort((a, b) => a - b);
    let templateWeek = availableWeeks[0];
    for (const aw of availableWeeks) {
      if (aw <= currentWeek) templateWeek = aw;
    }
    return workouts.find(w => w.weekNumber === templateWeek && w.dayNumber === currentDay);
  })();
  const todayWorkout = finishedWorkoutRef.current ?? liveTodayWorkout;

  const { data: programExercises } = useQuery<ProgramExerciseWithCircadian[]>({
    queryKey: ["/api/program-workouts", todayWorkout?.id, "exercises"],
    enabled: !!todayWorkout?.id,
    // Training along live: exercises can appear as the creator logs them.
    refetchInterval: trainWith?.liveId ? 15_000 : false,
  });

  // Task #414 — Session-level shift banner. Surfaces the disruption reason
  // even when no per-exercise circadian swap fires (e.g., mild severity on a
  // session with no heavy axial lifts present).
  const { data: shiftStatus } = useQuery<{
    disruption: { severity: "none" | "mild" | "severe"; reasons: string[] };
    currentShiftType: string | null;
  } | null>({ queryKey: ["/api/shift/status"] });

  const { data: todayCheckIn, isLoading: loadingCheckIn, isFetched: checkInFetched } = useQuery<TodayCheckInResponse | null>({
    queryKey: ["/api/check-in/today"],
  });

  const { data: feedbackAdaptation, isFetched: feedbackAdaptationFetched } = useQuery<{ adaptedSessionType: string; adaptationReason: string } | null>({
    queryKey: ["/api/athlete/next-session-adaptation"],
    retry: 1,
  });

  // Merge check-in adaptation and feedback-driven adaptation.
  // Check-in wins if it recommends rest/mobility (medical/clinical path).
  // Otherwise, feedback-driven adaptation layers on top when check-in says "proceed".
  const adaptation = (() => {
    const ci = todayCheckIn?.adaptedSessionType;
    if (ci && ci !== "proceed") return { type: ci, reason: todayCheckIn?.adaptationReason ?? null };
    if (feedbackAdaptation?.adaptedSessionType) {
      return { type: feedbackAdaptation.adaptedSessionType, reason: feedbackAdaptation.adaptationReason ?? null };
    }
    return null;
  })();

  // True only when the lighter/reduce_volume adaptation comes from the feedback
  // pipeline (not from a clinical check-in). Only feedback-driven adaptations
  // can be overridden by the athlete; check-in driven ones may have medical intent.
  const isFeedbackDrivenAdaptation = (() => {
    const ci = todayCheckIn?.adaptedSessionType;
    if (ci && ci !== "proceed") return false;
    const fa = feedbackAdaptation?.adaptedSessionType;
    return fa === "lighter" || fa === "reduce_volume";
  })();

  // Task #278 — Wedding Prep peaking modulator. The timeline endpoint
  // returns null when the athlete is not on the wedding pathway or has
  // not set an event date, so this query self-gates without a manual
  // pathway check. When the athlete is inside Realization (≤14d before
  // the event) or Transition (≤14d after), we cut working sets and —
  // during the final event week — prune accessory lifts so the in-session
  // experience matches what the coach-side progression engine has
  // already suggested.
  const { data: weddingPrep, isFetched: weddingFetched } = useQuery<{
    block: "Accumulation" | "Intensification" | "Realization" | "Transition";
    daysToEvent: number;
    weeksToEvent: number;
    isPeakWeek: boolean;
    isPostEvent: boolean;
    volumeMultiplier: number;
    intensityMultiplier: number;
    pruneAccessories: boolean;
    blockSummary: string;
    nextWeekChange: string;
  } | null>({
    queryKey: ["/api/wedding-prep/timeline"],
  });
  const weddingActive = !!weddingPrep && (weddingPrep.block === "Realization" || weddingPrep.block === "Transition");

  const sortedRaw = programExercises?.sort((a, b) => a.orderIndex - b.orderIndex) || [];
  const sorted = useMemo(() => {
    // Apply check-in/feedback adaptation first; wedding-prep peaking
    // layers on top so the volume cut compounds correctly with any
    // recovery-driven set drop already in effect.
    let list: ProgramExerciseWithCircadian[] = sortedRaw;
    if (adaptation) {
      if (adaptation.type === "rest" || adaptation.type === "mobility") {
        // For rest/mobility we suppress the strength session entirely; the
        // banner/CTA below handles routing the athlete to a recovery flow.
        return [];
      }
      // If the athlete has manually overridden a feedback-driven adaptation,
      // serve the full unmodified exercise list. Check-in driven adaptations
      // are never overrideable here (isFeedbackDrivenAdaptation guard).
      if (feedbackAdaptationOverridden && isFeedbackDrivenAdaptation) {
        list = sortedRaw;
      } else if (adaptation.type === "lighter") {
        // Drop one work set per exercise (min 1) to lighten today's load.
        list = sortedRaw.map(pe => ({ ...pe, sets: Math.max(1, pe.sets - 1) }));
      } else if (adaptation.type === "reduce_volume") {
        // Halve the working sets (min 1) — used by clinical pathways when
        // recovery markers are borderline but training is still safe.
        list = sortedRaw.map(pe => ({ ...pe, sets: Math.max(1, Math.ceil(pe.sets / 2)) }));
      }
    }

    // Task #278 — Wedding peak week: prune accessory lifts (final event
    // week only) and cut working sets per the helper's volumeMultiplier.
    // Accessory detection: any lift whose name doesn't match a known
    // compound pattern AND whose muscle group is a small isolation
    // group is considered accessory. Compounds always stay.
    if (weddingActive && weddingPrep) {
      if (weddingPrep.pruneAccessories) {
        const COMPOUND_RX = /squat|deadlift|bench press|overhead press|barbell row|pull[- ]?up|chin[- ]?up|hip thrust|romanian deadlift|\brdl\b|front squat|clean|snatch|press/i;
        const ACCESSORY_GROUPS = new Set(["arms", "biceps", "triceps", "calves", "core", "abs", "forearms", "rear_delts"]);
        list = list.filter(pe => {
          const ex = exercises?.find(e => e.id === effectiveExerciseId(pe, exerciseSwaps));
          if (!ex) return true;
          const isCompound = COMPOUND_RX.test(ex.name);
          if (isCompound) return true;
          const mg = ex.muscleGroup.toLowerCase();
          return !ACCESSORY_GROUPS.has(mg);
        });
      }
      list = list.map(pe => ({
        ...pe,
        sets: Math.max(1, Math.round(pe.sets * weddingPrep.volumeMultiplier)),
      }));
    }

    return list;
  }, [sortedRaw, adaptation, feedbackAdaptationOverridden, isFeedbackDrivenAdaptation, weddingActive, weddingPrep, exercises]);

  const { data: activeOverrides, isFetched: overridesFetched } = useQuery<Record<string, { suggestionId: number | null; exerciseId?: number | null; weight: number | null; reps: number | null; sets: number | null }>>({
    queryKey: ["/api/active-overrides"],
  });
  // A coach target is for the lift it was computed for: after a swap the
  // slot holds another lift, and the back squat's 100 kg is not her goblet
  // squat's load (2026-12-16).
  const overrideForSlot = (pe: { id: number; exerciseId: number }) => {
    const ov = activeOverrides?.[String(pe.id)];
    return targetAppliesTo(ov, pe, effectiveExerciseId(pe, exerciseSwaps)) ? ov : undefined;
  };
  // Swapping away from the lift a coach target was for: the target's
  // prefilled load and reps leave with it (every swap path calls this).
  const dropTargetPrefillOnSwap = (pe: { id: number; exerciseId: number; reps: string }, newExerciseId: number) => {
    const ov = activeOverrides?.[String(pe.id)];
    if (!ov || !targetAppliesTo(ov, pe, effectiveExerciseId(pe, exerciseSwaps)) || targetAppliesTo(ov, pe, newExerciseId)) return;
    const w = ov.weight != null ? String(ov.weight) : null;
    const r = ov.reps != null ? String(ov.reps) : null;
    setSets(prev => {
      const arr = prev[pe.id] ?? [];
      if (arr.length === 0) return prev;
      return {
        ...prev,
        [pe.id]: arr.map(s => s.completed ? s : {
          ...s,
          weight: w != null && s.weight === w ? "" : s.weight,
          reps: r != null && s.reps === r ? pe.reps : s.reps,
        }),
      };
    });
  };

  useEffect(() => {
    // Wait for the override query, the feedback-adaptation query, AND the
    // wedding-prep timeline query to resolve before initializing sets.
    // This guarantees the set map reflects every modulator that should
    // be applied for this session — adaptation-driven set reductions
    // (lighter/reduce_volume) AND the wedding-prep peak-week volume cut
    // (Task #278). Without the wedding gate, a slow timeline response
    // would let the UI initialize at the program's pre-peak set count
    // for the entire session, defeating the forced peaking calendar.
    // Wait on `exercises` ONLY when accessory pruning is actually
    // about to run — i.e. an active wedding event week. The pruning
    // branch in `sorted` looks up exercise metadata to decide which
    // lifts are accessories; if exercises hasn't loaded yet we'd
    // initialize the set map from an unpruned list and never re-init
    // once exercises arrived (the empty-sets check would already be
    // false). Outside of event week, decoupling from `exercises`
    // keeps non-wedding sessions resilient to a slow or failing
    // `/api/exercises` query.
    const needsExercisesForPrune = weddingActive && !!weddingPrep?.pruneAccessories;
    if (
      sorted.length > 0
      && Object.keys(sets).length === 0
      && overridesFetched
      // Which lift is in each slot decides whether a coach target applies.
      && (!userProgramId || swapsFetched)
      && feedbackAdaptationFetched
      && weddingFetched
      && (!needsExercisesForPrune || !!exercises)
    ) {
      const initial: Record<number, SetEntry[]> = {};
      sorted.forEach(pe => {
        const ov = overrideForSlot(pe);
        // Coach-approved progression overrides the program template until
        // the client actually completes a set at the new target — see
        // server hook on POST /api/set-logs that flips status to "applied".
        // Task #278 — During an active wedding peaking block, clamp the
        // override count to the wedding-modulated program count
        // (`pe.sets` here is already the cut value from the `sorted`
        // memo). A coach-approved progression that pre-dated the peak
        // window (or simply happens to prescribe more sets than the
        // peak permits) must NOT push the athlete back above the
        // forced volume cut — the peak is non-negotiable in the final
        // 1–2 weeks per Task #278's "force" requirement.
        const rawTargetSets = ov?.sets ?? pe.sets;
        const targetSets = (weddingActive && weddingPrep)
          ? Math.min(rawTargetSets, pe.sets)
          : rawTargetSets;
        const targetReps = ov?.reps != null ? String(ov.reps) : pe.reps;
        const prefilledWeight = ov?.weight != null ? String(ov.weight) : "";
        initial[pe.id] = Array.from({ length: targetSets }, (_, i) => ({
          setNumber: i + 1,
          weight: prefilledWeight,
          reps: targetReps,
          rpe: pe.rpe?.toString() || "",
          completed: false,
        }));
      });
      setSets(initial);
    }
  }, [sorted, activeOverrides, overridesFetched, swapsFetched, exerciseSwaps, feedbackAdaptationFetched, weddingFetched, exercises]);

  // Live train-along: a freeform session gains exercises (and sets) while
  // the athlete is mid-workout. Add entries for them without touching any
  // sets already logged.
  useEffect(() => {
    if (!trainWith?.liveId || Object.keys(sets).length === 0) return;
    const missing = sorted.filter((pe) => !sets[pe.id] || sets[pe.id].length < pe.sets);
    if (missing.length === 0) return;
    setSets((prev) => {
      const next = { ...prev };
      for (const pe of missing) {
        const have = next[pe.id] ?? [];
        const add = Array.from({ length: Math.max(0, pe.sets - have.length) }, (_, i) => ({
          setNumber: have.length + i + 1, weight: "", reps: pe.reps, rpe: pe.rpe?.toString() || "", completed: false,
        }));
        next[pe.id] = [...have, ...add];
      }
      return next;
    });
  }, [sorted, trainWith?.liveId]);

  // Called when the athlete taps "Use full session" in the adaptation banner.
  // Clears the feedback-driven set reduction from local state and appends any
  // sets that were removed by the adaptation — without touching existing entries
  // so in-progress weights, reps, and completion flags are fully preserved.
  //
  // Task #278 — During an active wedding peaking block, "full session"
  // means *the full peaked session*, NOT the original program template.
  // We iterate `sorted` (which is already wedding-modulated, including
  // accessory pruning in event week) and clamp any coach-override count
  // to the wedding-cut `pe.sets` so the athlete cannot use this CTA to
  // reinflate volume past the forced peak. Outside an active wedding
  // block, behavior is unchanged.
  const handleUseFullSession = () => {
    setFeedbackAdaptationOverridden(true);
    setAdaptationCardCollapsed(true);
    setSets(prev => {
      const updated = { ...prev };
      const baseList = (weddingActive && weddingPrep) ? sorted : sortedRaw;
      baseList.forEach(pe => {
        const ov = overrideForSlot(pe);
        const rawFull = ov?.sets ?? pe.sets;
        const fullSetCount = (weddingActive && weddingPrep)
          ? Math.min(rawFull, pe.sets)
          : rawFull;
        const existing = prev[pe.id] ?? [];
        if (existing.length >= fullSetCount) return; // already at or above full count
        // Append only the sets that the adaptation had removed.
        const targetReps = ov?.reps != null ? String(ov.reps) : pe.reps;
        const prefilledWeight = ov?.weight != null ? String(ov.weight) : "";
        const extraSets = Array.from({ length: fullSetCount - existing.length }, (_, i) => ({
          setNumber: existing.length + i + 1,
          weight: prefilledWeight,
          reps: targetReps,
          rpe: pe.rpe?.toString() || "",
          completed: false,
        }));
        updated[pe.id] = [...existing, ...extraSets];
      });
      return updated;
    });
  };

  const createWorkoutLogMutation = useMutation({
    mutationFn: async () => {
      // Use fetch directly so we can read the 409 conflict body without
      // throwing. apiRequest throws `Error("<status>: <text>")` which
      // loses the parsed body shape we need for the resume prompt.
      const res = await fetch("/api/workout-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          userProgramId: activeProgram.id,
          programWorkoutId: todayWorkout!.id,
          adaptedSessionType: (feedbackAdaptationOverridden && isFeedbackDrivenAdaptation) ? null : (adaptation?.type ?? null),
          adaptationReason: (feedbackAdaptationOverridden && isFeedbackDrivenAdaptation) ? null : (adaptation?.reason ?? null),
        }),
      });
      if (res.status === 409) {
        let existing: WorkoutLog | null = null;
        try { existing = (await res.json())?.existingLog ?? null; } catch {}
        return { conflict: true as const, existingLog: existing };
      }
      if (!res.ok) {
        throw new Error(`${res.status}: ${await res.text()}`);
      }
      return { conflict: false as const, log: await res.json() };
    },
    onSuccess: (result) => {
      if (result.conflict) {
        workoutLogResolvedRef.current = false;
        if (result.existingLog) setResumeConflict(result.existingLog);
        return;
      }
      const data = result.log;
      setWorkoutLogId(data.id);
      exerciseIndexHydratedRef.current = data.id;
      if (data?.startedAt && !startTimeRebasedRef.current) {
        const t = new Date(data.startedAt).getTime();
        if (Number.isFinite(t)) {
          setStartTime(t);
          startTimeRebasedRef.current = true;
        }
      }
      // Refresh the in-progress lookup so dashboard/workout reflect the
      // newly-created log without waiting for cache invalidation.
      queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
    },
    onError: async () => {
      // Recover from any non-409 failure by re-checking server truth and
      // surfacing the resume prompt if a conflicting log actually exists.
      workoutLogResolvedRef.current = false;
      try {
        const res = await fetch("/api/workout-logs/in-progress", { credentials: "include" });
        if (res.ok) {
          const log = (await res.json()) as WorkoutLog | null;
          if (log) setResumeConflict(log);
        }
      } catch {}
    },
  });

  const handleResumeConflict = () => {
    if (!resumeConflict) return;
    const log = resumeConflict;
    setResumeConflict(null);
    workoutLogResolvedRef.current = true;
    if (log.programWorkoutId != null) setResumedWorkoutId(log.programWorkoutId);
    setWorkoutLogId(log.id);
    if (log.startedAt && !startTimeRebasedRef.current) {
      const t = new Date(log.startedAt).getTime();
      if (Number.isFinite(t)) {
        setStartTime(t);
        startTimeRebasedRef.current = true;
      }
    }
    queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
    toast({ title: "Workout resumed", description: "Picked up where you left off." });
  };

  const discardConflictMutation = useMutation({
    mutationFn: async () => {
      if (!resumeConflict) return;
      // Not the Finish PATCH: a discarded workout must not post "completed" to the feed.
      await apiRequest("POST", `/api/workout-logs/${resumeConflict.id}/discard`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
      setResumeConflict(null);
      toast({ title: "Previous workout discarded", description: "Starting today's session." });
    },
    onError: () => {
      toast({ title: "Could not discard", description: "Please try again.", variant: "destructive" });
    },
  });

  // Pause-and-resume: adopt an unfinished log if it matches today's
  // workout, otherwise prompt the user (resume vs discard).
  const { data: inProgressLog, isFetched: inProgressFetched } = useQuery<WorkoutLog | null>({
    queryKey: ["/api/workout-logs/in-progress"],
    enabled: !guidedSummaryWorkoutLogId,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (workoutLogResolvedRef.current) return;
    if (!inProgressFetched) return;
    if (!todayWorkout) return;
    if (!inProgressLog) return;
    if (inProgressLog.programWorkoutId === todayWorkout.id) {
      workoutLogResolvedRef.current = true;
      setWorkoutLogId(inProgressLog.id);
      if (inProgressLog.startedAt && !startTimeRebasedRef.current) {
        const t = new Date(inProgressLog.startedAt).getTime();
        if (Number.isFinite(t)) {
          setStartTime(t);
          startTimeRebasedRef.current = true;
        }
      }
      toast({ title: "Workout resumed", description: "Picked up where you left off." });
    } else {
      setResumeConflict(inProgressLog);
    }
  }, [inProgressFetched, inProgressLog, todayWorkout, toast]);

  // Hydrate the warm-up / cool-down checklist on first mount of an existing
  // workout log. We only fetch (and only set state) the FIRST time the
  // workout log id appears, so a mid-session toast/refetch can't blow away
  // local toggle state that hasn't yet been PATCHed back. The query is
  // disabled once hydrated to avoid clobbering subsequent toggles.
  const { data: hydrationLog } = useQuery<{
    warmupChecked: string[] | null;
    cooldownChecked: string[] | null;
  } | null>({
    queryKey: ["/api/workout-logs", workoutLogId],
    enabled: !!workoutLogId && !checklistHydratedRef.current,
  });
  useEffect(() => {
    if (!workoutLogId || checklistHydratedRef.current || !hydrationLog) return;
    if (Array.isArray(hydrationLog.warmupChecked)) setWarmupChecked(hydrationLog.warmupChecked);
    if (Array.isArray(hydrationLog.cooldownChecked)) setCooldownChecked(hydrationLog.cooldownChecked);
    checklistHydratedRef.current = true;
  }, [workoutLogId, hydrationLog]);

  // Resume: hydrate per-set state once per log id from saved set logs.
  const { data: existingSetLogsForResume, isFetched: setLogsForResumeFetched } = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", workoutLogId, "sets"],
    enabled: !!workoutLogId && setsHydratedRef.current !== workoutLogId && startupDrainDone,
  });
  useEffect(() => {
    if (!workoutLogId) return;
    if (setsHydratedRef.current === workoutLogId) return;
    // Gate on template init having populated `sets`. The init effect
    // above runs only when `Object.keys(sets).length === 0`; if we
    // hydrate first, init will see sets[peId] for the hydrated
    // exercises only and never populate the rest, leaving missing
    // exercises with no set rows. Waiting for template init ensures
    // every exercise has its template arrays before we overlay
    // server-saved values onto matching (peId, setNumber) slots.
    // Also wait while the exercise list itself is still loading: overlaying
    // saved sets onto an empty map built a partial set table (only logged
    // rows), which then blocked template init for the whole session.
    if (sorted.length === 0 || Object.keys(sets).length === 0) return;
    // Wait for the saved sets to actually load. Treating "still loading" as
    // "no saved sets" marked the log hydrated before the response arrived,
    // so a reload mid-session showed every logged set as undone (and
    // re-logging them duplicated work).
    if (!setLogsForResumeFetched) return;
    const noSetsYet = !existingSetLogsForResume || existingSetLogsForResume.length === 0;
    if (noSetsYet) {
      // Even with zero saved sets, apply persisted currentExerciseIndex so
      // resume lands on the exercise the athlete was on, and enable the
      // index PATCH effect for this log id.
      if (exerciseIndexHydratedRef.current !== workoutLogId) {
        const persisted = inProgressLog?.id === workoutLogId
          ? inProgressLog?.currentExerciseIndex
          : null;
        if (typeof persisted === "number" && persisted >= 0 && persisted < sorted.length) {
          setCurrentExerciseIndex(persisted);
        }
        exerciseIndexHydratedRef.current = workoutLogId;
      }
      setsHydratedRef.current = workoutLogId;
      return;
    }
    setSets(prev => {
      const next: Record<number, SetEntry[]> = { ...prev };
      for (const sl of existingSetLogsForResume) {
        const peId = sl.programExerciseId;
        if (!peId) continue;
        const arr = next[peId] ? [...next[peId]] : [];
        const idx = (sl.setNumber ?? 1) - 1;
        // Pad the array out so set N maps to index N-1 even if earlier
        // sets were skipped (defensive — normal flow always orders 1..N).
        while (arr.length <= idx) arr.push({ setNumber: arr.length + 1, weight: "", reps: "", rpe: "", completed: false });
        arr[idx] = {
          setNumber: sl.setNumber ?? idx + 1,
          weight: sl.weight != null ? String(sl.weight) : "",
          reps: sl.reps != null ? String(sl.reps) : "",
          rpe: sl.rpe != null ? String(sl.rpe) : "",
          completed: !!sl.completed,
          exerciseId: sl.exerciseId ?? undefined,
        };
        next[peId] = arr;
      }
      return next;
    });
    // Resume the exact exercise the athlete was on. Prefer the
    // server-persisted `currentExerciseIndex` (authoritative — set
    // every time the athlete navigates), fall back to the first
    // exercise with any incomplete set.
    if (exerciseIndexHydratedRef.current !== workoutLogId) {
      const persisted = inProgressLog?.id === workoutLogId
        ? inProgressLog?.currentExerciseIndex
        : null;
      if (typeof persisted === "number" && persisted >= 0 && persisted < sorted.length) {
        setCurrentExerciseIndex(persisted);
      } else {
        const completedByPe = new Map<number, number>();
        for (const sl of existingSetLogsForResume) {
          if (!sl.programExerciseId || !sl.completed) continue;
          completedByPe.set(sl.programExerciseId, (completedByPe.get(sl.programExerciseId) ?? 0) + 1);
        }
        const resumeIdx = sorted.findIndex(pe => (completedByPe.get(pe.id) ?? 0) < (pe.sets ?? 0));
        if (resumeIdx >= 0) setCurrentExerciseIndex(resumeIdx);
      }
      exerciseIndexHydratedRef.current = workoutLogId;
    }
    setsHydratedRef.current = workoutLogId;
  }, [workoutLogId, existingSetLogsForResume, setLogsForResumeFetched, sets, sorted, inProgressLog]);

  // Per-kind serialized PATCH queue. Without serialization, two rapid
  // toggles can land out-of-order on the server (last-arrival wins instead
  // of last-intent). We hold one in-flight request per kind and a single
  // "next" snapshot — we always coalesce to the latest local state, so
  // bursts of clicks collapse into 1 in-flight + 1 pending.
  const checklistInflightRef = useRef<{ warmup: boolean; cooldown: boolean }>({ warmup: false, cooldown: false });
  const checklistPendingRef = useRef<{ warmup: string[] | null; cooldown: string[] | null }>({ warmup: null, cooldown: null });

  const flushChecklist = (kind: "warmup" | "cooldown") => {
    if (!workoutLogId) return;
    if (checklistInflightRef.current[kind]) return;
    const next = checklistPendingRef.current[kind];
    if (next === null) return;
    checklistPendingRef.current[kind] = null;
    checklistInflightRef.current[kind] = true;
    const body = kind === "warmup" ? { warmupChecked: next } : { cooldownChecked: next };
    apiRequest("PATCH", `/api/workout-logs/${workoutLogId}`, body)
      .catch(() => {
        // Intentionally swallowed — local state is the source of truth and
        // the next toggle will retry. A persistent failure surfaces as the
        // checklist resetting on refresh, which is acceptable given users
        // can simply re-tick.
      })
      .finally(() => {
        checklistInflightRef.current[kind] = false;
        // Drain any toggle that arrived while we were in-flight.
        if (checklistPendingRef.current[kind] !== null) flushChecklist(kind);
      });
  };

  // Queue a write — local state has already been updated optimistically.
  const persistChecklist = (kind: "warmup" | "cooldown", next: string[]) => {
    checklistPendingRef.current[kind] = next;
    flushChecklist(kind);
  };

  // If the user toggled before the POST that creates the workout log
  // resolved, those toggles were captured in local state but never queued
  // (workoutLogId was null). Once the id appears, push current state once
  // so first-session quirks don't drop checks.
  useEffect(() => {
    if (!workoutLogId) return;
    if (warmupChecked.length > 0) {
      checklistPendingRef.current.warmup = warmupChecked;
      flushChecklist("warmup");
    }
    if (cooldownChecked.length > 0) {
      checklistPendingRef.current.cooldown = cooldownChecked;
      flushChecklist("cooldown");
    }
    // We only want this to run when the id transitions to truthy, not on
    // every toggle — toggles are handled by their own queue path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutLogId]);

  const handleToggleWarmup = (item: string, next: boolean) => {
    setWarmupChecked(prev => {
      const set = new Set(prev);
      if (next) set.add(item); else set.delete(item);
      const arr = Array.from(set);
      persistChecklist("warmup", arr);
      return arr;
    });
  };
  const handleToggleCooldown = (item: string, next: boolean) => {
    setCooldownChecked(prev => {
      const set = new Set(prev);
      if (next) set.add(item); else set.delete(item);
      const arr = Array.from(set);
      persistChecklist("cooldown", arr);
      return arr;
    });
  };

  const saveSetMutation = useMutation({
    // React Query pauses mutations while the browser is offline (networkMode
    // "online"), so the offline branch below never ran: the set waited in
    // page memory and was lost if the app closed. "always" runs it now, and
    // the set goes to the on-device queue.
    networkMode: "always",
    mutationFn: async (data: {
      workoutLogId: number;
      programExerciseId: number;
      exerciseId: number;
      setNumber: number;
      weight: number | null;
      reps: number | null;
      rpe: number | null;
      completed: boolean;
    }) => {
      const save = (async () => {
        // Queued sets belong to an account; never queue one without it.
        if (!ownerId && (!navigator.onLine)) throw new Error("You're offline and signed out. Reconnect and sign in to log sets.");
        if (!navigator.onLine) {
          await enqueueSetLog(data, ownerId!);
          getPendingCount(ownerId!).then(setPendingSyncCount);
          return data;
        }
        // Older sets still queued (a request that dropped on flaky Wi-Fi):
        // this one goes after them, in order. Sent straight away it would
        // arrive first, and the older queued copy of the same set (before her
        // Redo) would then replace her correction.
        if (ownerId && pendingSyncCountRef.current > 0) {
          await enqueueSetLog(data, ownerId);
          // A drain already running read the queue before this set joined it,
          // so a second pass sends it.
          const r = await drainQueue(ownerId, setPendingSyncCount).then(() => drainQueue(ownerId, setPendingSyncCount));
          setPendingSyncCount(r.remaining);
          if (r.refused > 0) reportRefusedSets(r.refused);
          return data;
        }
        try {
          const res = await apiRequest("POST", "/api/set-logs", data);
          return res.json();
        } catch (e) {
          // fetch rejects with a TypeError when the request never reached the
          // server (gym Wi-Fi drops while the browser still says "online").
          // Queue it like an offline set instead of losing it. HTTP errors
          // (the server answered) are not retried.
          if (e instanceof TypeError && ownerId) {
            await enqueueSetLog(data, ownerId!);
            getPendingCount(ownerId!).then(setPendingSyncCount);
            return data;
          }
          throw e;
        }
      })();
      // Finish waits for these, so a set tapped just before Finish is
      // stored before the session closes.
      inFlightSetSavesRef.current.add(save);
      save.finally(() => inFlightSetSavesRef.current.delete(save)).catch(() => {});
      return save;
    },
    onError: (e: Error) => {
      toast({ title: "Set not saved", description: serverMessage(e), variant: "destructive" });
    },
  });

  const finishWorkoutMutation = useMutation({
    // Runs offline too, so she is told the session isn't finished instead of
    // the tap silently waiting.
    networkMode: "always",
    mutationFn: async () => {
      finishPatchedRef.current = false;
      // Every set goes in before the session closes: finishing posts it
      // (feed, PRs) from the sets it has, and a closed workout takes no more.
      await Promise.allSettled(Array.from(inFlightSetSavesRef.current));
      if (ownerId && await getPendingCount(ownerId).catch(() => 0) > 0) {
        if (!navigator.onLine) throw new SetsAwaitingSync(await getPendingCount(ownerId));
        const drained = await drainQueue(ownerId, remaining => setPendingSyncCount(remaining));
        setPendingSyncCount(drained.remaining);
        if (drained.refused > 0) reportRefusedSets(drained.refused);
        if (drained.remaining > 0) throw new SetsAwaitingSync(drained.remaining);
      }
      finishedWorkoutRef.current = todayWorkout;
      const duration = Math.round((Date.now() - startTime) / 60000);
      const notesArray = Object.entries(exerciseNotes)
        .filter(([, note]) => note.trim())
        .map(([peId, note]) => `Exercise ${peId}: ${note.trim()}`);
      const notesString = notesArray.length > 0 ? notesArray.join("\n") : undefined;
      const exercisesCompleted = sorted.filter(pe => sets[pe.id]?.some(s => s.completed)).length;
      await apiRequest("PATCH", `/api/workout-logs/${workoutLogId}`, {
        duration,
        notes: notesString,
        endedEarly: endedEarlyRef.current,
        exercisesCompleted,
        exercisesTotal: sorted.length,
        isFinished: true,
        // The server moves the program to the next day in this same request
        // (only the request that wins the finish). A second request for it
        // could be lost after the finish landed, leaving her on the day she
        // just trained. A creator's train-with session isn't her program.
        advanceProgram: !trainWith,
      });
      finishPatchedRef.current = true;
      if (trainWith) {
        queryClient.invalidateQueries({ queryKey: ["/api/train-with/following"] });
        if (trainWith.slug) queryClient.invalidateQueries({ queryKey: [`/api/train-with/${trainWith.slug}`] });
      }
    },
    onSuccess: () => {
      // The workout is finished: no rest left running (or saved) for it.
      setRest(null);
      const reduceMotion = typeof window !== "undefined"
        && typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // No confetti for a session the athlete cut short.
      if (reduceMotion || endedEarlyRef.current) {
        setShowShareCard(true);
      } else {
        setShowConfetti(true);
        setTimeout(() => {
          setShowConfetti(false);
          setShowShareCard(true);
        }, 3500);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
      // Check for newly earned achievements after workout completion
      fetch("/api/achievements/check", { method: "POST", credentials: "include" })
        .then(r => r.json())
        .then(({ granted }) => {
          if (granted?.length > 0) {
            setTimeout(() => {
              toast({ title: `Achievement Unlocked!`, description: granted.map((a: { achievementKey: string }) => a.achievementKey.replace(/_/g, " ")).join(", ") });
            }, 1500);
          }
        })
        .catch(() => {});
      toast(endedEarlyRef.current
        ? { title: "Session saved", description: "Everything you logged is kept." }
        : { title: "Workout complete", description: "Great session." });
    },
    onError: (e: Error) => {
      if (e instanceof SetsAwaitingSync) {
        // Not finished: the session stays open with every set kept on this device.
        toast({
          title: "Not finished yet",
          description: `${e.count} set${e.count === 1 ? " is" : "s are"} still waiting to sync. Reconnect, then tap Finish again.`,
          variant: "destructive",
        });
        return;
      }
      if (!finishPatchedRef.current) {
        queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
        toast({ title: "Couldn't finish the session", description: "Your sets are saved. Check your connection and tap Finish again.", variant: "destructive" });
        return;
      }
      // The finish request landed (and moved the program on with it); only
      // something after it failed.
      setShowShareCard(true);
      queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      toast({ title: "Workout logged", description: "Sets saved.", variant: "default" });
    },
  });

  useEffect(() => {
    // Auto-create today's log only after check-in/adaptation/in-progress
    // queries settle and only if no resume conflict is awaiting choice.
    if (
      activeProgram && todayWorkout && !workoutLogId && checkInFetched && !loadingCheckIn
      && feedbackAdaptationFetched && inProgressFetched && !workoutLogResolvedRef.current
      && !createWorkoutLogMutation.isPending
      && !resumeConflict
    ) {
      workoutLogResolvedRef.current = true;
      createWorkoutLogMutation.mutate();
    }
  }, [activeProgram, todayWorkout, checkInFetched, loadingCheckIn, feedbackAdaptationFetched, inProgressFetched, workoutLogId, resumeConflict]);

  const handleSetUpdate = (peId: number, setIndex: number, field: keyof SetEntry, value: string | boolean | number) => {
    setSets(prev => {
      const updated = { ...prev };
      updated[peId] = [...(updated[peId] || [])];
      updated[peId][setIndex] = { ...updated[peId][setIndex], [field]: value };
      return updated;
    });
  };

  /** Returns false when the set was refused for its values, so "Log all sets" stops there. */
  const handleCompleteSet = async (pe: ProgramExercise, setIndex: number, override?: SetEntry): Promise<boolean | void> => {
    // `override` carries an explicit snapshot for synchronous callers
    // (handleLogAllSets) where React state hasn't committed yet.
    const setEntry = override ?? sets[pe.id]?.[setIndex];
    if (!setEntry || !workoutLogId) return;

    // Never persist a blank set as 0/0.
    const hasWeight = setEntry.weight != null && String(setEntry.weight).trim() !== "";
    const hasReps = setEntry.reps != null && String(setEntry.reps).trim() !== "";
    if (!hasWeight && !hasReps) return;

    // The exercise she did: a swapped slot logs the replacement, so the
    // original lift's history never absorbs it (shared/exercise-swap.ts). A
    // set she is correcting (Redo) keeps the exercise it was logged as.
    const loggedExerciseId = setEntry.exerciseId ?? effectiveExerciseId(pe, exerciseSwaps);
    // Send null for blanks so we never persist a silent zero.
    const weightNum = parseFloat(String(setEntry.weight ?? "").trim());
    const repsNum = parseInt(String(setEntry.reps ?? "").trim(), 10);
    const rpeNum = parseFloat(String(setEntry.rpe ?? "").trim());

    // A typo is caught here, before it becomes a record (shared/set-entry.ts).
    const problem = !hasWeight && needsWeight(exerciseMap.get(loggedExerciseId)?.equipment)
      ? "Enter the weight you used. Type 0 if you added none."
      : setValueProblem({
          weight: Number.isFinite(weightNum) ? weightNum : null,
          reps: Number.isFinite(repsNum) ? repsNum : null,
          rpe: Number.isFinite(rpeNum) ? rpeNum : null,
        }, weightUnit);
    if (problem) {
      toast({ title: "Set not saved", description: problem, variant: "destructive" });
      return false;
    }

    handleSetUpdate(pe.id, setIndex, "completed", true);
    if (override) {
      // Mirror the snapshot's filled-in values into state so the UI
      // shows what was actually persisted. Skip fields that didn't
      // change (cheap re-renders) by writing only when different.
      const live = sets[pe.id]?.[setIndex];
      if (!live || live.weight !== override.weight) handleSetUpdate(pe.id, setIndex, "weight", override.weight);
      if (!live || live.reps !== override.reps) handleSetUpdate(pe.id, setIndex, "reps", override.reps);
      if (!live || live.rpe !== override.rpe) handleSetUpdate(pe.id, setIndex, "rpe", override.rpe);
    }

    try {
      await saveSetMutation.mutateAsync({
        workoutLogId,
        programExerciseId: pe.id,
        exerciseId: loggedExerciseId,
        setNumber: setEntry.setNumber,
        weight: Number.isFinite(weightNum) ? weightNum : null,
        reps: Number.isFinite(repsNum) ? repsNum : null,
        rpe: Number.isFinite(rpeNum) ? rpeNum : null,
        completed: true,
      });
    } catch {
      // The server refused it (toast shown by the mutation). Don't show a
      // set as done that isn't stored.
      handleSetUpdate(pe.id, setIndex, "completed", false);
      return;
    }
    handleSetUpdate(pe.id, setIndex, "exerciseId", loggedExerciseId);

    if (voiceCoachRef.current) {
      const w = Number.isFinite(weightNum) ? weightNum : 0;
      const r = Number.isFinite(repsNum) ? repsNum : 0;
      speak(`Set complete. ${spokenWeight(w, weightUnit)}, ${r} reps`);
    }

    const exercise = exerciseMap.get(effectiveExerciseId(pe, exerciseSwaps));
    const restSec = getSmartRestDuration(exercise, pe);

    const allSets = sets[pe.id] || [];
    const allCompleted = allSets.every((s, i) => i === setIndex ? true : s.completed);
    if (allCompleted) {
      if (currentExerciseIndex < sorted.length - 1) {
        setTimeout(() => setCurrentExerciseIndex(prev => prev + 1), 300);
      } else {
        // Last set of last exercise — auto-launch the finish/rating flow
        setTimeout(handleFinish, 900);
      }
    } else {
      setRest(startRest(Date.now(), restSec));
    }
  };

  // Redo reopens the set with her numbers still in it, so fixing a typo is
  // one field and one tap. Logging it again replaces the stored set (the
  // server keeps one row per set), it never adds a second one.
  const handleRedoSet = (peId: number, setIndex: number) => {
    handleSetUpdate(peId, setIndex, "completed", false);
  };

  // Resolve autofill values for a set: last session matching set number →
  // closest set number → template target. Returns empty strings (never
  // silent zero) so callers can refuse to persist blank PRs.
  const autofillForSet = (pe: ProgramExercise, setIndex: number, lastSets: SetLog[]):
    { weight: string; reps: string; rpe: string } => {
    const targetSetNum = setIndex + 1;
    let match = lastSets.find(s => (s.setNumber ?? 0) === targetSetNum);
    if (!match && lastSets.length > 0) {
      match = [...lastSets].sort((a, b) =>
        Math.abs((a.setNumber ?? 0) - targetSetNum) - Math.abs((b.setNumber ?? 0) - targetSetNum)
      )[0];
    }
    // On a capped day (readiness, pain, rehab, forced deload) the server's
    // capped prescription replaces last session's weight, and today's
    // adjusted RPE target replaces last session's RPE.
    const prog = pe.id === currentPE?.id ? currentProgression : undefined;
    const capped = !!prog && (prog.loadCap?.capPct ?? 1) < 1 && prog.suggestedWeight > 0;
    const weight = capped ? String(prog!.suggestedWeight) : match?.weight != null ? String(match.weight) : "";
    const reps = match?.reps != null ? String(match.reps) : (pe.reps ? String(pe.reps).split("-")[0] : "");
    const rpe = capped && pe.rpe != null ? String(pe.rpe) : match?.rpe != null ? String(match.rpe) : (pe.rpe != null ? String(pe.rpe) : "");
    return { weight, reps, rpe };
  };

  // Note: Log All Sets + per-set Same buttons need both `currentPE` and
  // the last-session lookup — see further below where those are wired up
  // (after `currentPE` is declared).

  const handleFinish = (early = false) => {
    if (early) {
      endedEarlyRef.current = true;
      setEndedEarly(true);
    }
    finishWorkoutMutation.mutate();
  };

  const handleRatingComplete = (insight?: string) => {
    // Finish already ran before the summary — just dismiss and exit.
    if (insight) setLatestInsight(insight);
    setShowRating(false);
    setLocation("/");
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

  // Plain derivations (no hooks), so they can sit anywhere above the render.
  const anyWorkingSetDone = Object.values(sets).some(list => list.some(set => set.completed));
  const warmupItemCount = getWarmupExercises(workoutMuscleGroups).length;
  const warmupAllTicked = warmupItemCount > 0 && getWarmupExercises(workoutMuscleGroups).every(item => warmupChecked.includes(item));
  const warmupAutoCollapsed = anyWorkingSetDone || warmupAllTicked;
  const warmupCollapsed = warmupOpen === null ? warmupAutoCollapsed : !warmupOpen;

  // ─────────────────────────────────────────────────────────────────────
  // Rules-of-Hooks: every hook must run on every render, so these
  // exercise-scoped queries/memos live ABOVE the loading/empty-state guard
  // returns below. They self-gate via `enabled` and null-checks, so running
  // them before the guards is a no-op when there is no active session.
  // (Fixes React error #310 — "rendered more hooks than during the previous
  // render" — that fired when the loading guard returned early on the first
  // render and these hooks only ran once data arrived.)
  // ─────────────────────────────────────────────────────────────────────
  const currentPE = sorted[currentExerciseIndex];
  const currentExercise = currentPE ? exerciseMap.get(exerciseSwaps[currentPE.id] ?? currentPE.exerciseId) : undefined;
  // Whether the doming self-check entry appears in the overflow menu.
  // Called unconditionally (rules of hooks) with safe fallbacks.
  const domingEligible = useDomingCheckEligible(currentExercise?.name ?? "", currentExercise?.muscleGroup ?? null);

  // Last-session sets for the active exercise (used by Log All / Same).
  const currentExerciseId = currentPE
    ? (exerciseSwaps[currentPE.id] ?? currentPE.exerciseId)
    : null;
  const { data: lastSessionSetsRaw } = useQuery<SetLog[]>({
    queryKey: ["/api/exercises", currentExerciseId, "last-sets"],
    enabled: !!currentExerciseId,
  });
  // Today's prescription for the active exercise (same query as the
  // suggestion card). When a load cap is active, autofill uses it instead
  // of last session's weight, so "Same weight" / "Log All Sets" can't log
  // an uncapped load on a capped day.
  const { data: currentProgression } = useQuery<ProgressionData>({
    queryKey: [currentExerciseId && currentPE ? progressionUrlFor(currentExerciseId, currentPE.reps, currentPE.rpe) : "/api/exercises/none/progression"],
    enabled: !!currentExerciseId && !!currentPE,
  });
  const lastSessionSets = useMemo(() => {
    if (!lastSessionSetsRaw || lastSessionSetsRaw.length === 0) return [] as SetLog[];
    const targetLogId = lastSessionSetsRaw[0].workoutLogId;
    return lastSessionSetsRaw
      .filter(s => s.workoutLogId === targetLogId)
      .sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0));
  }, [lastSessionSetsRaw]);

  // Task #402 — Active pain modifications consumed by the active session.
  // Drives (a) per-exercise warning banners when a muscleGroup overlaps an
  // active report, (b) auto-reduced target loads for `reduce_load`, and
  // (c) a session-wide rest banner when the engine has prescribed `rest`.
  const { data: painMods } = useQuery<{
    avoidMuscleGroups:      string[];
    reduceLoadMuscleGroups: string[];
    loadReductionPct:       number;
    hasActiveRest:          boolean;
    requiresProfessional:   boolean;
    sources: Array<{ id: number; outcome: string; location: string; severity: number; createdAt: string | null; windowDays: number }>;
  }>({
    queryKey: ["/api/pain-modifications/active"],
  });

  const { data: recentPelvicLogs } = useQuery<{ leakageLevel: number; pressureLevel: number; painLevel: number; logDate: string }[]>({
    queryKey: ["/api/pelvic-floor"],
    queryFn: async () => {
      const r = await fetch("/api/pelvic-floor?limit=3", { credentials: "include" });
      if (!r.ok) return [];
      return r.json();
    },
    enabled: !!workoutLogId,
    staleTime: 5 * 60_000,
  });
  const HIGH_IAP_EXERCISES = ["barbell back squat", "deadlift", "box jump", "burpee", "heavy press", "romanian deadlift", "sumo deadlift", "clean", "snatch"];
  const pelvicFloorAlert = useMemo(() => {
    if (!recentPelvicLogs || recentPelvicLogs.length === 0) return false;
    return recentPelvicLogs.some(l => (l.leakageLevel ?? 0) >= 2 || (l.painLevel ?? 0) >= 2);
  }, [recentPelvicLogs]);
  const isHighIAP = useMemo(() => {
    if (!currentExercise) return false;
    return HIGH_IAP_EXERCISES.some(e => currentExercise.name.toLowerCase().includes(e));
  }, [currentExercise]);
  const painImpactCurrent = useMemo(() => {
    if (!painMods || !currentExercise) return null;
    const mg = currentExercise.muscleGroup.toLowerCase();
    const avoid = painMods.avoidMuscleGroups.some(m => m.toLowerCase() === mg);
    const reduce = painMods.reduceLoadMuscleGroups.some(m => m.toLowerCase() === mg);
    if (!avoid && !reduce) return null;
    const sources = painMods.sources.filter(s => s.outcome !== "see_professional" || avoid);
    return { avoid, reduce, pct: painMods.loadReductionPct, sources };
  }, [painMods, currentExercise]);

  if (loadingActive) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  // Guided-completion handoff from /video-coach: must win over every other
  // early return (no-active-program, no-today-workout, rest/mobility days)
  // because the workout is already finalised on the server when the
  // ?summary= param arrives.
  if (guidedSummaryWorkoutLogId) {
    return <GuidedSummaryView workoutLogId={guidedSummaryWorkoutLogId} latestInsight={latestInsight} setLocation={setLocation} toast={toast} />;
  }

  if (!activeProgram) {
    return (
      <div style={{ padding: "16px 20px 96px", maxWidth: 512, margin: "0 auto" }}>
        <div style={{
          background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
          padding: "48px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 16, textAlign: "center",
        }}>
          <div style={{
            width: 56, height: 56, background: tint(C.volt, 8),
            border: `1px solid ${tint(C.volt, 16)}`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Ic n="trophy" sz={26} col={C.volt} />
          </div>
          <div>
            <div style={{ color: C.t1, fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>
              No Active Program
            </div>
            <div style={{ color: C.t4, fontSize: 12, marginTop: 6, fontFamily: "var(--font-sans)" }}>
              Select a program first
            </div>
          </div>
          <button
            onClick={() => setLocation("/programs")}
            data-testid="button-go-programs"
            style={{
              marginTop: 4, padding: "10px 20px", background: C.volt, color: "#000",
              border: `1px solid ${C.volt}`, cursor: "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.8,
              textTransform: "uppercase", fontFamily: "var(--font-sans)",
            }}
          >
            Choose Program
          </button>
        </div>
      </div>
    );
  }

  if (!todayWorkout) {
    return (
      <div className="p-4 pb-24 text-center space-y-4 max-w-lg mx-auto">
        <div className="flex justify-center"><Ic n="check" sz={48} col={C.volt} /></div>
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
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="flex items-center gap-2">
            <Ic n="activity" sz={18} col={C.amber} />
            <p style={{ color: C.amber, fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }} data-testid="text-adaptation-label">
              {ADAPTED_SESSION_LABELS[adaptation.type] ?? adaptation.type}
            </p>
          </div>
          {adaptation.reason && (
            <p style={{ color: C.t2, fontSize: 13 }} data-testid="text-adaptation-reason">{adaptation.reason}</p>
          )}
          <p style={{ color: C.t4, fontSize: 11 }}>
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

  const handleLogAllSets = async (pe: ProgramExercise) => {
    const exerciseSets = sets[pe.id] || [];
    // Fill blanks from the autofill ladder BEFORE the completion sweep,
    // so saveSetMutation persists real numbers (never silent zero).
    const filled: SetEntry[] = exerciseSets.map((entry, i) => {
      if (entry.completed) return entry;
      const fb = autofillForSet(pe, i, lastSessionSets);
      return {
        ...entry,
        weight: entry.weight || fb.weight,
        reps: entry.reps || fb.reps,
        rpe: entry.rpe || fb.rpe,
      };
    });
    setSets(prev => ({ ...prev, [pe.id]: filled }));
    // We pass `filled[i]` straight to handleCompleteSet via its
    // `override` param so the loop is immune to the React state-commit
    // race (setSets above may not have flushed before the iteration
    // reads `sets`). handleCompleteSet itself refuses blanks so a
    // first-ever session with no template defaults won't persist 0/0.
    for (let i = 0; i < filled.length; i++) {
      if (!filled[i].completed && (filled[i].weight || filled[i].reps)) {
        if ((await handleCompleteSet(pe, i, filled[i])) === false) break;
      }
    }
  };

  // Per-set Same-as buttons. Copy weight/reps from the previous set in
  // this session, falling back to the matching set from the last session
  // when this is the first set. No-op when neither source has a value.
  const handleCopySame = (pe: ProgramExercise, setIndex: number, field: "weight" | "reps") => {
    const arr = sets[pe.id] || [];
    let value = "";
    if (setIndex > 0) {
      value = arr[setIndex - 1]?.[field] ?? "";
    }
    if (!value) {
      const fb = autofillForSet(pe, setIndex, lastSessionSets);
      value = fb[field];
    }
    if (value) handleSetUpdate(pe.id, setIndex, field, value);
  };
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

  if (showShareCard && workoutLogId) {
    const exCompleted = sorted.filter(pe => sets[pe.id]?.some(s => s.completed)).length;
    const exTotal = sorted.length;
    return (
      <ComprehensiveWorkoutSummary
        workoutLogId={workoutLogId}
        endedEarly={endedEarly}
        sessionStats={{
          setsCompleted: Object.values(sets).flat().filter(s => s.completed).length,
          elapsed: formatElapsed(elapsed),
          volumeTotal: totalVolume,
          prs: 0,
          sessionLabel: todayWorkout?.dayLabel,
          pathway: activeProgram?.pathway || undefined,
          exercisesCompleted: exCompleted,
          exercisesTotal: exTotal,
        }}
        durationMin={durationMin}
        totalVolume={totalVolume}
        totalReps={totalReps}
        showConfetti={showConfetti}
        onDone={() => {
          setShowShareCard(false);
          setShowRating(true);
        }}
        toast={toast}
      />
    );
  }

  const focusActiveSetIndex = currentSets.findIndex(s => !s.completed);
  const focusActiveSet = focusActiveSetIndex >= 0 ? currentSets[focusActiveSetIndex] : null;

  if (focusMode && currentPE && currentExercise) {
    return (
      <div className="fixed inset-0 z-[100] bg-background flex flex-col safe-area-top" data-testid="overlay-focus-mode">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/30">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFocusMode(false)}
            data-testid="button-exit-focus"
            className="text-xs font-bold"
          >
            <Ic n="chevR" sz={16} sx={{ marginRight: 6 }} /> Exit Focus
          </Button>
          <span className="text-[10px] font-bold tracking-widest uppercase" style={{ color: C.amber }} data-testid="text-focus-counter">
            Set {Math.min(completedSetsCount + 1, currentSets.length)}/{currentSets.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-6 py-6 gap-6">
          <div className="text-center">
            <p className="text-[10px] font-bold tracking-widest uppercase text-muted-foreground mb-2">
              {currentExerciseIndex + 1}/{sorted.length}
            </p>
            <h1 className="text-3xl font-black tracking-tight" data-testid="text-focus-exercise">
              {currentExercise.name}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Target: {currentPE.reps} reps{currentPE.rpe ? ` @ RPE ${currentPE.rpe}` : ""}
            </p>
          </div>

          {showRestTimer ? (
            <div className="w-full max-w-xs">
              <RestTimer
                rest={rest!}
                onAdjust={adjustCurrentRest}
                onClockBack={restFollowClockBack}
                onComplete={finishRest}
                onSkip={() => setRest(null)}
              />
            </div>
          ) : focusActiveSet && focusActiveSetIndex >= 0 ? (
            <div className="w-full max-w-xs space-y-4" data-testid="focus-active-set">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 text-center">Weight</p>
                  <UnitWeightInput
                    unit={weightUnit}
                    placeholder={weightUnit}
                    aria-label={`Weight in ${weightUnit === "kg" ? "kilograms" : "pounds"}`}
                    lb={focusActiveSet.weight}
                    onLbChange={v => handleSetUpdate(currentPE.id, focusActiveSetIndex, "weight", v)}
                    className="text-center text-2xl font-black h-14"
                    data-testid={`input-focus-weight-${currentPE.id}`}
                  />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 text-center">Reps</p>
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder={String(currentPE.reps)}
                    value={focusActiveSet.reps}
                    onChange={e => handleSetUpdate(currentPE.id, focusActiveSetIndex, "reps", e.target.value)}
                    className="text-center text-2xl font-black h-14"
                    data-testid={`input-focus-reps-${currentPE.id}`}
                  />
                </div>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 text-center">RPE</p>
                <Input
                  type="number"
                  inputMode="decimal"
                  placeholder={currentPE.rpe ? `${currentPE.rpe}` : "RPE"}
                  value={focusActiveSet.rpe}
                  onChange={e => handleSetUpdate(currentPE.id, focusActiveSetIndex, "rpe", e.target.value)}
                  className="text-center text-lg font-bold h-12"
                  data-testid={`input-focus-rpe-${currentPE.id}`}
                />
              </div>
              <Button
                className="w-full h-14 text-base font-black uppercase tracking-wider"
                onClick={() => handleCompleteSet(currentPE, focusActiveSetIndex)}
                disabled={saveSetMutation.isPending}
                data-testid={`button-focus-complete-set-${currentPE.id}`}
              >
                <Ic n="check" sz={20} sx={{ marginRight: 8 }} />
                Log Set {focusActiveSetIndex + 1}
              </Button>
            </div>
          ) : (
            <div className="text-center space-y-3" data-testid="focus-exercise-done">
              <div style={{ display: "flex", justifyContent: "center" }}><Ic n="check" sz={48} col={C.emerald} /></div>
              <p className="text-base font-bold">All sets complete</p>
              {currentExerciseIndex < sorted.length - 1 ? (
                <Button
                  size="lg"
                  onClick={() => setCurrentExerciseIndex(i => i + 1)}
                  data-testid="button-focus-next-exercise"
                >
                  Next Exercise →
                </Button>
              ) : (
                <Button
                  size="lg"
                  onClick={() => setFocusMode(false)}
                  data-testid="button-focus-finish"
                >
                  Finish Workout
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    // No `min-h-screen` here on purpose: when the day's workout content is
    // short, forcing the container to fill the viewport produced a large
    // empty band beneath the content. The page bg-background still fills the
    // viewport via the body, and the floating chat pill is portaled to body
    // so it stays anchored at the safe-area floor regardless of this height.
    <div className="max-w-lg mx-auto flex flex-col bg-background">
      {showConfetti && <ConfettiEffect />}
      {!trainWith && <CreatorLiveBar />}
      {trainWith?.liveId && trainWith.slug && <FanLiveStrip slug={trainWith.slug} programWorkoutId={trainWith.pw} />}

      {/* Recovery Coach corrective block — injects the active recovery path's
          current-phase drills into today's session. Self-hides when no path. */}
      <RecoveryCoachBlock />

      {resumeConflict && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center safe-area-top safe-area-bottom"
          style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)" }}
          data-testid="overlay-resume-conflict"
        >
          <div
            style={{
              width: "min(90vw, 380px)", background: C.ink2,
              border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`,
              padding: 24, display: "flex", flexDirection: "column", gap: 16,
            }}
            data-testid="dialog-resume-conflict"
          >
            <div>
              <p style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: C.t1 }}>
                Unfinished workout
              </p>
              <p style={{ color: C.t4, fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>
                You have a workout in progress that's different from today's session. Resume it, or discard it to start today's session fresh.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={handleResumeConflict}
                data-testid="button-resume-conflict"
                style={{
                  padding: "10px 16px", background: C.emerald, color: "#000",
                  border: "none", cursor: "pointer",
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.8,
                  textTransform: "uppercase", fontFamily: "var(--font-sans)",
                }}
              >
                Resume previous workout
              </button>
              <button
                onClick={() => discardConflictMutation.mutate()}
                disabled={discardConflictMutation.isPending}
                data-testid="button-discard-conflict"
                style={{
                  padding: "10px 16px",
                  background: "transparent", color: C.t2,
                  border: `1px solid ${C.seam}`,
                  cursor: discardConflictMutation.isPending ? "wait" : "pointer",
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.8,
                  textTransform: "uppercase", fontFamily: "var(--font-sans)",
                  opacity: discardConflictMutation.isPending ? 0.6 : 1,
                }}
              >
                {discardConflictMutation.isPending ? "Discarding..." : "Discard and start today's"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEndEarlyDialog && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center safe-area-top safe-area-bottom"
          style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)" }}
          data-testid="overlay-end-early"
        >
          <div
            style={{
              width: "min(90vw, 360px)", background: C.ink2,
              border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.crimson}`,
              padding: 24, display: "flex", flexDirection: "column", gap: 16,
            }}
            data-testid="dialog-end-early"
          >
            <div>
              <p style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: C.t1 }}>
                End workout early?
              </p>
              <p style={{ color: C.t4, fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>
                Your completed sets are already saved. You'll still get your post-workout summary and can leave feedback.
              </p>
              {(() => {
                const done = sorted.filter(pe => sets[pe.id]?.some(s => s.completed)).length;
                return done > 0 ? (
                  <p style={{ color: C.amber, fontSize: 11, marginTop: 8, fontWeight: 600 }} data-testid="text-end-early-progress">
                    {done}/{sorted.length} exercises started
                  </p>
                ) : null;
              })()}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setShowEndEarlyDialog(false)}
                data-testid="button-cancel-end-early"
              >
                Keep Going
              </Button>
              <button
                className="flex-1"
                onClick={() => { setShowEndEarlyDialog(false); handleFinish(true); }}
                data-testid="button-confirm-end-early"
                style={{
                  padding: "10px 16px", background: C.crimson, color: "#fff",
                  border: "none", cursor: "pointer",
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.8,
                  textTransform: "uppercase", fontFamily: "var(--font-sans)",
                }}
              >
                End Now
              </button>
            </div>
          </div>
        </div>
      )}

      {weddingActive && weddingPrep && (
        <div
          style={{ background: tint(C.amber, 8), borderBottom: `1px solid ${tint(C.amber, 25)}`, padding: "12px 16px" }}
          data-testid={`card-wedding-prep-banner-${weddingPrep.block.toLowerCase()}`}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Ic n="calendar" sz={14} col={C.amber} sx={{ flexShrink: 0 }} />
            <p style={{ color: C.amber, fontWeight: 700, fontSize: 12, letterSpacing: 0.4 }} data-testid="text-wedding-prep-label">
              {weddingPrep.block === "Realization"
                ? (weddingPrep.pruneAccessories
                    ? `Event week — ${weddingPrep.daysToEvent}d to your day`
                    : `Peak week — ${weddingPrep.daysToEvent}d to your day`)
                : `Recovery block — ${Math.abs(weddingPrep.daysToEvent)}d after your day`}
            </p>
          </div>
          <div style={{ marginTop: 8, paddingLeft: 22 }}>
            <p style={{ color: C.t2, fontSize: 12, lineHeight: 1.55 }} data-testid="text-wedding-prep-summary">
              {weddingPrep.block === "Realization"
                ? (weddingPrep.pruneAccessories
                    ? "Compound lifts only this week — accessories paused. Working sets cut so loads stay heavy."
                    : "Working sets cut roughly 40%, loads held at the top — peaking, not building.")
                : "Working sets and loads pulled back so you decompress cleanly. No PR attempts."}
            </p>
            <p style={{ color: C.t3, fontSize: 11, marginTop: 6, lineHeight: 1.5, fontStyle: "italic" }} data-testid="text-wedding-prep-detail">
              {weddingPrep.blockSummary}
            </p>
          </div>
        </div>
      )}

      {adaptation && (adaptation.type === "lighter" || adaptation.type === "reduce_volume") && adaptation.reason && !adaptationCardCollapsed && (
        <div
          style={{ background: tint(C.amber, 8), borderBottom: `1px solid ${tint(C.amber, 25)}`, padding: "12px 16px" }}
          data-testid={`card-adaptation-summary-${adaptation.type}`}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Ic n="activity" sz={14} col={C.amber} sx={{ flexShrink: 0 }} />
              <p style={{ color: C.amber, fontWeight: 700, fontSize: 12, letterSpacing: 0.4 }} data-testid="text-adaptation-label">
                {adaptation.type === "lighter" ? "Why is today lighter?" : "Why is today's volume reduced?"}
              </p>
            </div>
            <button
              onClick={() => setAdaptationCardCollapsed(true)}
              data-testid="button-dismiss-adaptation-card"
              style={{ background: "transparent", border: "none", cursor: "pointer", padding: "2px 4px", color: C.t4, flexShrink: 0 }}
              aria-label="Dismiss"
            >
              <Ic n="x" sz={12} col={C.t4} />
            </button>
          </div>
          <div style={{ marginTop: 8, paddingLeft: 22 }}>
            <p style={{ color: C.t2, fontSize: 12, lineHeight: 1.55 }} data-testid="text-adaptation-summary">
              {adaptation.type === "lighter"
                ? "One set has been dropped from each exercise to keep today's effort manageable."
                : "Working sets have been cut roughly in half to reduce total volume."}
            </p>
            <p style={{ color: C.t3, fontSize: 11, marginTop: 6, lineHeight: 1.5, fontStyle: "italic" }} data-testid="text-adaptation-reason">
              {adaptation.reason}
            </p>
            {isFeedbackDrivenAdaptation && (
              <button
                onClick={handleUseFullSession}
                data-testid="button-use-full-session"
                style={{
                  marginTop: 10,
                  background: "transparent",
                  border: `1px solid ${tint(C.amber, 50)}`,
                  borderRadius: 6,
                  padding: "5px 10px",
                  cursor: "pointer",
                  color: C.amber,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: 0.5,
                  textTransform: "uppercase" as const,
                  fontFamily: "var(--font-sans)",
                }}
                aria-label="Use full session"
              >
                Use full session
              </button>
            )}
          </div>
        </div>
      )}
      <div
        className="sticky top-0 z-40 glass-chrome"
        style={{ borderBottom: `1px solid ${C.seam}`, padding: "8px 16px", paddingTop: "calc(8px + env(safe-area-inset-top, 0px))", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}
      >
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="text-xs font-semibold" onClick={() => setLocation("/")} data-testid="button-exit-workout">
            Exit
          </Button>
          <button
            onClick={() => setShowEndEarlyDialog(true)}
            disabled={!workoutLogId}
            data-testid="button-end-early"
            style={{
              fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
              color: workoutLogId ? C.t4 : C.t5,
              padding: "4px 8px",
              background: "transparent",
              border: `1px solid ${C.seam}`,
              cursor: workoutLogId ? "pointer" : "not-allowed",
              fontFamily: "var(--font-sans)",
              opacity: workoutLogId ? 1 : 0.45,
            }}
          >
            End Early
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <Label color={C.t3} style={{ fontSize: 11, letterSpacing: 1.5 }}>
            <span data-testid="text-exercise-counter">{currentExerciseIndex + 1}/{sorted.length}</span>
          </Label>
          <Button
            variant="ghost"
            size="icon"
            className={`h-8 w-8 toggle-elevate ${voiceCoachEnabled ? "toggle-elevated" : ""}`}
            onClick={() => setVoiceCoachEnabled(prev => !prev)}
            aria-label={voiceCoachEnabled ? "Turn voice coach off" : "Turn voice coach on"}
            aria-pressed={voiceCoachEnabled}
            data-testid="button-toggle-voice"
          >
            <span data-testid={voiceCoachEnabled ? "icon-voice-on" : "icon-voice-off"}>
              <Ic n="activity" sz={16} />
            </span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={`h-8 w-8 toggle-elevate ${focusMode ? "toggle-elevated" : ""}`}
            onClick={() => setFocusMode(prev => !prev)}
            data-testid="button-toggle-focus"
            aria-label={focusMode ? "Exit focus mode" : "Enter focus mode"}
          >
            {focusMode ? <Ic n="chevR" sz={16} /> : <Ic n="menu" sz={16} />}
          </Button>
        </div>
        {!focusMode && (
          <ExerciseListDialog
            sorted={sorted}
            exerciseMap={exerciseMap}
            exerciseSwaps={exerciseSwaps}
            currentIndex={currentExerciseIndex}
            sets={sets}
            onSelect={setCurrentExerciseIndex}
          />
        )}
        {focusMode && (
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: C.t3, fontFamily: "var(--font-sans)" }} data-testid="text-focus-badge">
            Focus
          </span>
        )}
      </div>

      <div
        className={focusMode ? "hidden" : ""}
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1, background: C.seam, borderBottom: `1px solid ${C.seam}` }}
      >
        {/* One accent discipline: session time is the primary live metric and
            carries the skin accent; volume/reps stay neutral so the strip
            reads as one instrument instead of three competing signals. */}
        {[
          { label: "Time", value: formatElapsed(elapsed), testid: "text-elapsed-time", color: C.volt, size: 18 },
          { label: "Volume", value: `${Math.round(weightUnit === "kg" ? totalVolume / 2.20462262185 : totalVolume).toLocaleString()} ${weightUnit}`, testid: "text-total-volume", color: C.t1, size: 16 },
          { label: "Reps", value: String(totalReps), testid: "text-total-reps", color: C.t1, size: 16 },
        ].map((s) => (
          <div key={s.label} style={{ background: C.ink2, padding: "10px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
            <Label>{s.label}</Label>
            <span style={{ color: s.color, fontFamily: "var(--font-display)", fontSize: s.size, fontWeight: 700, fontVariantNumeric: "tabular-nums" }} data-testid={s.testid}>
              {s.value}
            </span>
          </div>
        ))}
      </div>

      {!isOnline && (
        <SessionBanner
          tone="danger"
          testid="banner-offline"
          title={
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span>● Offline</span>
              {pendingSyncCount > 0 && <span style={{ color: C.amber }}>— {pendingSyncCount} set{pendingSyncCount !== 1 ? "s" : ""} queued</span>}
            </span>
          }
          style={{ padding: "6px 12px", borderLeft: "none", borderRight: "none", borderTop: "none" }}
        />
      )}
      {isOnline && pendingSyncCount > 0 && (
        <SessionBanner
          tone="success"
          testid="banner-syncing"
          title={<>Syncing {pendingSyncCount} set{pendingSyncCount !== 1 ? "s" : ""}…</>}
          style={{ padding: "6px 12px", borderLeft: "none", borderRight: "none", borderTop: "none" }}
        />
      )}

      {!focusMode && workoutLogId && (
        <div style={{ padding: "6px 12px", display: "flex", alignItems: "center", gap: 6, overflowX: "auto", borderBottom: `1px solid ${C.seam}` }} data-testid="row-time-adaptive">
          <Label style={{ whiteSpace: "nowrap", fontSize: 10, letterSpacing: 1.2 }}>Time</Label>
          {[null, 15, 20, 30, 45, 60].map(m => (
            <button
              key={m ?? "full"}
              onClick={() => {
                setMinutesAvailable(m);
                if (m !== null && workoutLogId) {
                  fetch("/api/workout/time-adaptive", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ workoutLogId, minutesAvailable: m }),
                  }).catch(() => {});
                }
              }}
              style={{
                padding: "3px 10px", fontSize: 11, fontWeight: 700, letterSpacing: 0.5,
                border: `1px solid ${minutesAvailable === m ? tint(C.volt, 45) : "transparent"}`,
                background: "transparent",
                color: minutesAvailable === m ? C.volt : C.t4,
                cursor: "pointer", whiteSpace: "nowrap",
              }}
            >
              {m === null ? "Full" : `${m}m`}
            </button>
          ))}
        </div>
      )}

      {!focusMode && shiftStatus?.disruption && shiftStatus.disruption.severity !== "none" && (
        <SessionBanner
          tone={shiftStatus.disruption.severity === "severe" ? "danger" : "warning"}
          testid="banner-shift-mode-session"
          className="mx-3 mt-2"
          title={<>Shift mode · {shiftStatus.disruption.severity}</>}
        >
          {shiftStatus.disruption.reasons.join(" ") || "Training adapted around your shift window."}
        </SessionBanner>
      )}

      {pelvicFloorAlert && isHighIAP && (
        <SessionBanner
          tone="warning"
          testid="banner-pelvic-floor-warning"
          style={{ margin: "8px 12px 0" }}
          title="Pelvic floor alert"
        >
          High-IAP exercise detected with recent symptoms. Consider reducing load or substituting.
        </SessionBanner>
      )}

      {currentPE && currentExercise && (
        // Bottom protection (clearing the floating chat pill) is handled by the
        // safe-area-aware spacer rendered below the Up Next preview, so we no
        // longer need a hardcoded `pb-40` here — that double-padded the page
        // and produced a large empty band beneath the workout content.
        <div className="flex-1 overflow-y-auto">
          {/* Session-level: what today's Daily Synthesis changed and why —
              first thing in the session, before the warm-up. */}
          {currentPE?.sessionAdjustment && !focusMode && currentExerciseIndex === 0 && (
            <SessionBanner
              tone="warning"
              testid="banner-session-adjusted"
              className="mx-3 mt-3"
              title={currentPE.sessionAdjustment.directive === "deload" ? "Deload today" : "Lighter today"}
            >
              <span style={{ display: "block" }}>{currentPE.sessionAdjustment.headline}</span>
              {currentPE.sessionAdjustment.reason && (
                <span className="text-[11px]" style={{ color: C.t3, display: "block", marginTop: 3 }}>
                  Why: {currentPE.sessionAdjustment.reason}
                </span>
              )}
            </SessionBanner>
          )}
          {!focusMode && showWarmup && currentExerciseIndex === 0 && (
            <WarmupCooldown
              type="warmup"
              muscleGroups={workoutMuscleGroups}
              onSkip={() => setShowWarmup(false)}
              checkedItems={warmupChecked}
              onToggleItem={handleToggleWarmup}
              collapsed={warmupCollapsed}
              onToggleCollapsed={() => setWarmupOpen(!(warmupOpen ?? !warmupAutoCollapsed))}
            />
          )}

          {/* Task #402 — Pain banner: shown above the exercise card when an
              active pain report touches this exercise's muscle group. Surfaces
              the load cut (for reduce_load) and a clear avoid recommendation
              for train_around / rest, with a deep-link to swap. */}
          {painImpactCurrent && (
            <SessionBanner
              tone={painImpactCurrent.avoid ? "danger" : "warning"}
              testid="banner-pain-modification"
              className="mx-4 mt-2"
              icon="alert-triangle"
              action={
                painImpactCurrent.avoid ? (
                  <Button
                    size="sm" variant="outline"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setSwapOpen(true)}
                    data-testid="button-pain-swap"
                  >
                    Swap
                  </Button>
                ) : undefined
              }
            >
              <span className="text-[12px] font-semibold" style={{ color: C.t1, display: "block" }}>
                {painImpactCurrent.avoid
                  ? `Pain in ${painImpactCurrent.sources.map(s => s.location.replace(/_/g, " ")).join(", ")} — swap this exercise.`
                  : `Reducing load by ${painImpactCurrent.pct}% — pain in ${painImpactCurrent.sources.map(s => s.location.replace(/_/g, " ")).join(", ")}.${currentPE?.sessionAdjustment && 100 - painImpactCurrent.pct < currentPE.sessionAdjustment.loadPct ? ` Use this number for this exercise, not today's ~${currentPE.sessionAdjustment.loadPct}%.` : ""}`}
              </span>
              <span className="text-[10px]" style={{ color: C.t4, display: "block", marginTop: 2 }}>
                Plan active for the next {Math.max(...painImpactCurrent.sources.map(s => s.windowDays))} days.
                {painImpactCurrent.avoid ? " Use the swap menu to pick a safer alternative." : ""}
              </span>
            </SessionBanner>
          )}
          <div className={`relative ${focusMode ? "hidden" : ""}`}>
            <div className="aspect-[3/1] relative overflow-hidden">
              {/* The muscle-group photos show loaded barbell work. A bodyweight
                  or band move gets a plain band instead of a barbell it
                  doesn't use (an air squat showed a loaded back squat). */}
              {isUnloadedEquipment(currentExercise.equipment) ? (
                <div
                  className="absolute inset-0"
                  style={{ background: `linear-gradient(135deg, ${tint(C.volt, 14)}, ${C.ink2})` }}
                  data-testid="hero-unloaded"
                />
              ) : (
                <img
                  src={getMuscleGroupImageUrl(currentExercise.muscleGroup)}
                  alt={currentExercise.muscleGroup}
                  className="absolute inset-0 w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                  data-testid="hero-photo"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-background/20" />
              <div className="absolute top-3 left-3">
                <span style={{
                  padding: "3px 8px", textTransform: "uppercase", fontSize: 9,
                  letterSpacing: 1.5, fontFamily: "var(--font-sans)",
                  color: C.t1, background: tint(C.ink, 55), border: `1px solid ${C.seam}`,
                  fontWeight: 700, backdropFilter: "blur(4px)",
                }}>
                  {currentExercise.muscleGroup.replace(/_/g, " ")}
                </span>
              </div>
            </div>
          </div>

          <div className={`px-4 relative z-10 pb-2 ${focusMode ? "pt-6 text-center" : "-mt-8"}`}>
            <div className={`flex items-start justify-between gap-2 flex-wrap ${focusMode ? "flex-col items-center" : ""}`}>
              <div className={`min-w-0 ${focusMode ? "w-full" : "flex-1"}`}>
                <h2 className={`font-black tracking-tight ${focusMode ? "text-3xl" : "text-xl"}`} data-testid="text-current-exercise">{currentExercise.name}</h2>
                <p className={`text-muted-foreground mt-0.5 ${focusMode ? "text-sm" : "text-xs"}`}>{currentPE.sets} sets x {currentPE.reps} reps{currentPE.rpe ? ` @ RPE ${currentPE.rpe}` : ""}</p>
                {currentPE?.adjustment && (currentPE.adjustment.setsFrom !== currentPE.adjustment.setsTo || currentPE.adjustment.rpeFrom !== currentPE.adjustment.rpeTo) && (
                  <p className="text-[11px] mt-0.5" style={{ color: C.amber }} data-testid="text-exercise-adjustment">
                    Adjusted today:{" "}
                    {currentPE.adjustment.setsFrom !== currentPE.adjustment.setsTo ? `${currentPE.adjustment.setsFrom} → ${currentPE.adjustment.setsTo} sets` : null}
                    {currentPE.adjustment.setsFrom !== currentPE.adjustment.setsTo && currentPE.adjustment.rpeFrom !== currentPE.adjustment.rpeTo ? " · " : null}
                    {currentPE.adjustment.rpeFrom != null && currentPE.adjustment.rpeFrom !== currentPE.adjustment.rpeTo ? `RPE ${currentPE.adjustment.rpeFrom} → ${currentPE.adjustment.rpeTo}` : null}
                    {` · ~${currentPE.adjustment.loadPct}% load${currentPE.adjustment.loadCapSource === "pain" ? " (pain)" : ""}`}
                  </p>
                )}
                {currentPE?.circadianSwap && (
                  <SessionBanner
                    tone="warning"
                    testid="banner-circadian-swap"
                    className="mt-2"
                    style={{ padding: "6px 10px" }}
                    title="Shift adapt"
                  >
                    {currentPE.circadianSwap.reason}
                  </SessionBanner>
                )}
              </div>
              <div className={`flex items-center gap-1 shrink-0 ${focusMode ? "hidden" : ""}`}>
                {exercises && currentPE && (
                  <EquipmentSwapDialog
                    currentExercise={exerciseMap.get(currentPE.exerciseId) || currentExercise}
                    exercises={exercises}
                    isSwapped={!!exerciseSwaps[currentPE.id]}
                    open={swapOpen}
                    onOpenChange={setSwapOpen}
                    onSwap={(newExerciseId, reason, equipmentContext) => {
                      // Task #413 — when the recommendation carries a
                      // load-equivalent suggestion, immediately rewrite
                      // the unfinished sets for this programExercise so
                      // the athlete trains the swapped lift at the
                      // correct weight rather than the original
                      // prescription. Completed sets are left untouched.
                      const recLoad = equipmentContext.loadAdjustmentLb;
                      // A bodyweight or band move starts with no weight: a
                      // weight typed for the lift she is replacing must not
                      // be logged as an air squat's load.
                      if (isUnloadedEquipment(exerciseMap.get(newExerciseId)?.equipment)) {
                        setSets(prev => {
                          const arr = prev[currentPE.id] ?? [];
                          if (arr.length === 0) return prev;
                          return { ...prev, [currentPE.id]: arr.map(s => s.completed ? s : { ...s, weight: "" }) };
                        });
                      } else if (typeof recLoad === "number" && recLoad > 0) {
                        setSets(prev => {
                          const arr = prev[currentPE.id] ?? [];
                          if (arr.length === 0) return prev;
                          return {
                            ...prev,
                            [currentPE.id]: arr.map(s => s.completed ? s : { ...s, weight: String(recLoad) }),
                          };
                        });
                        toast({
                          title: "Working weight updated",
                          description: `Set to ${formatLoadInUnit(recLoad, weightUnit)} for the swapped lift.`,
                        });
                      } else {
                        dropTargetPrefillOnSwap(currentPE, newExerciseId);
                      }
                      swapMutation.mutate({
                        programExerciseId: currentPE.id,
                        originalExerciseId: currentPE.exerciseId,
                        replacementExerciseId: newExerciseId,
                        reason,
                        equipmentContext,
                      });
                    }}
                    onReset={() => {
                      resetSwapMutation.mutate(currentPE.id);
                    }}
                  />
                )}
                {/* Secondary tools live behind one labeled overflow menu so the
                    header stays calm; every tool remains one tap away. The menu
                    is non-modal so dialogs opened from onSelect aren't dismissed
                    by Radix focus restoration. */}
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="More tools"
                      data-testid="button-exercise-overflow"
                    >
                      <Ic n="more" sz={16} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => {
                        if (workoutLogId && todayWorkout) {
                          setLocation(`/video-coach?guided=1&workoutLogId=${workoutLogId}&programWorkoutId=${todayWorkout.id}${trainWith ? "&trainWith=1" : ""}&exercise=${encodeURIComponent(currentExercise.name)}`);
                        } else {
                          setLocation(`/video-coach?exercise=${encodeURIComponent(currentExercise.name)}`);
                        }
                      }}
                      data-testid="button-video-coach"
                    >
                      <Ic n="activity" sz={14} sx={{ marginRight: 8 }} />
                      Guided video coaching
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => setGuideOpen(true)}
                      data-testid={`button-guide-${currentExercise.id}`}
                    >
                      <Ic n="menu" sz={14} sx={{ marginRight: 8 }} />
                      Exercise guide
                    </DropdownMenuItem>
                    {domingEligible && (
                      <DropdownMenuItem
                        onSelect={() => setDomingOpen(true)}
                        data-testid={`button-doming-check-${currentExercise.id}`}
                      >
                        <Ic n="person" sz={14} sx={{ marginRight: 8 }} />
                        Doming / sinking check
                      </DropdownMenuItem>
                    )}
                    {/* Task #402 — Mid-session pain report shortcut. Opens the
                        structured triage flow so the athlete doesn't have to
                        leave their session blind. */}
                    <DropdownMenuItem
                      onSelect={() => setLocation("/pain-report")}
                      data-testid="button-report-pain-mid-set"
                    >
                      <Ic n="alert-triangle" sz={14} sx={{ marginRight: 8 }} />
                      Report pain
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <ExerciseGuideDialog exercise={currentExercise} open={guideOpen} onOpenChange={setGuideOpen} />
                {currentPE && domingEligible && (
                  <DomingCheckDialog
                    exerciseId={currentExercise.id}
                    exerciseName={currentExercise.name}
                    workoutLogId={workoutLogId}
                    open={domingOpen}
                    onOpenChange={setDomingOpen}
                    onRegress={(replacementExerciseId) => {
                      dropTargetPrefillOnSwap(currentPE, replacementExerciseId);
                      swapMutation.mutate({
                        programExerciseId: currentPE.id,
                        originalExerciseId: currentPE.exerciseId,
                        replacementExerciseId,
                        reason: "doming_self_check",
                      });
                    }}
                  />
                )}
              </div>
            </div>

            {!focusMode && (
              <PreviousPerformance
                exerciseId={currentExercise.id}
                swappedName={exerciseSwaps[currentPE.id] ? currentExercise.name : null}
              />
            )}
          </div>

          {!focusMode && workoutPathwayDef && (() => {
            const conflict = workoutPathway
              ? exerciseConflictsWithPathway(workoutPathway, currentExercise)
              : null;
            if (!conflict) return null;
            // Color the banner using the pathway's own brand color so the
            // visual signal matches the badge the athlete sees elsewhere.
            const pColor = workoutPathwayDef.color;
            return (
              <SessionBanner
                accent={pColor}
                testid="banner-pathway-warning"
                className="mx-4 mt-2"
                icon="alert-triangle"
                title={<span data-testid="text-pathway-warning-title">Caution · {workoutPathwayDef.label}</span>}
              >
                <span data-testid="text-pathway-warning-body" style={{ display: "block" }}>
                  This movement involves <span style={{ color: C.t1, fontWeight: 600 }}>{conflict}</span>, which is flagged for your pathway. If anything feels off, stop and pick a safer alternative.
                </span>
                <button
                  type="button"
                  onClick={() => setSwapOpen(true)}
                  data-testid="button-find-safer-alternative"
                  style={{
                    marginTop: 8,
                    background: "transparent", color: pColor,
                    border: `1px solid ${tint(pColor, 45)}`,
                    padding: "5px 10px",
                    fontSize: 10, fontWeight: 700,
                    letterSpacing: 1.2, textTransform: "uppercase",
                    cursor: "pointer",
                    fontFamily: "var(--font-sans)",
                    display: "inline-flex", alignItems: "center", gap: 5,
                  }}
                >
                  <Ic n="refresh" sz={11} col={pColor} />
                  Find a safer alternative
                </button>
              </SessionBanner>
            );
          })()}

          {showRestTimer && (
            <div className="px-4">
              <RestTimer
                rest={rest!}
                onAdjust={adjustCurrentRest}
                onClockBack={restFollowClockBack}
                onComplete={finishRest}
                onSkip={() => setRest(null)}
              />
            </div>
          )}

          {/* Task #267 — APRE / VBT autoregulation panel for opt-in exercises.
               Keyed on currentPE.id so navigating between APRE exercises
               remounts the panel and clears its dedupe refs. */}
          {/* APRE/VBT are set for the slot's own lift. While it is swapped,
               the server refuses them (409 slot_swapped) and the panel
               says why instead of showing the original lift's maths. */}
          {currentPE && currentPE.progressionMode && currentPE.progressionMode !== "rpe"
            && effectiveExerciseId(currentPE, exerciseSwaps) !== currentPE.exerciseId && (
            <div className="px-4 mt-2">
              <SessionBanner tone="info" testid="banner-autoreg-paused" title={`${currentPE.progressionMode.toUpperCase()} paused`}>
                {`${currentPE.progressionMode.toUpperCase()} is set for ${exerciseMap.get(currentPE.exerciseId)?.name ?? "the original lift"}. Your ${currentExercise?.name ?? "swapped lift"} sets are logged as they are; nothing is adjusted or sent to your coach.`}
              </SessionBanner>
            </div>
          )}
          {currentPE && currentPE.progressionMode && currentPE.progressionMode !== "rpe"
            && effectiveExerciseId(currentPE, exerciseSwaps) === currentPE.exerciseId && (
            <div className="px-4 mt-2">
              <AutoregPanel
                key={`autoreg-${currentPE.id}`}
                programExercise={currentPE}
                // Only sets of the slot's own lift: goblet-squat sets logged
                // before a swap was reset are not APRE back-squat sets.
                completedSets={(sets[currentPE.id] || []).filter((s) => s.exerciseId == null || s.exerciseId === currentPE.exerciseId).map((s) => ({
                  setNumber: s.setNumber,
                  weight: parseFloat(s.weight) || 0,
                  reps: parseInt(s.reps) || 0,
                  completed: s.completed,
                }))}
                activeWeightLb={parseFloat((sets[currentPE.id] || [])[currentSets.findIndex((x) => !x.completed)]?.weight || "0") || 0}
                workoutLogId={workoutLogId}
              />
              {currentPE.progressionMode === "vbt" && (
                <div className="mt-3">
                  <VbtPairingCard
                    onSample={(s) => {
                      const setIdx = currentSets.findIndex((x) => !x.completed);
                      const activeSet = currentSets[setIdx];
                      const weightLb = parseFloat(activeSet?.weight ?? "0");
                      if (setIdx < 0 || !activeSet || !Number.isFinite(weightLb) || weightLb <= 0) return;
                      fetch("/api/workout/vbt/sample", {
                        method: "POST",
                        credentials: "include",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          programExerciseId: currentPE.id,
                          weightLb,
                          velocityMps: s.velocityMps,
                          setNumber: activeSet.setNumber,
                          workoutLogId: workoutLogId ?? null,
                        }),
                      })
                        .then(r => r.ok ? r.json() : null)
                        .then((data: { drop?: { level: "stop" | "watch" | null; dropPct: number; recommendation: string } | null } | null) => {
                          // Task #300 — VBT auto-stop. When the server's
                          // velocity-drop check returns level==="stop"
                          // (≥15% off baseline) we terminate the active
                          // set immediately and toast the athlete.
                          if (data?.drop?.level === "stop") {
                            toast({
                              title: "VBT auto-stop",
                              description: `Velocity dropped ${data.drop.dropPct.toFixed(1)}% — set terminated. ${data.drop.recommendation}`,
                              variant: "destructive",
                            });
                            void handleCompleteSet(currentPE, setIdx);
                          } else if (data?.drop?.level === "watch") {
                            toast({
                              title: "Bar speed warning",
                              description: `${data.drop.dropPct.toFixed(1)}% velocity drop — fatigue creeping in.`,
                            });
                          }
                        })
                        .catch(() => {});
                    }}
                    onCameraFallback={() => {
                      setLocation(`/video-coach?exerciseId=${currentExercise.id}`);
                    }}
                  />
                </div>
              )}
            </div>
          )}

          <div className="px-4 space-y-2 mt-2">
            {currentSets.map((setEntry, si) => {
              if (setEntry.completed) {
                return (
                  <div
                    key={si}
                    style={{
                      display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8,
                      background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.emerald}`,
                      padding: "10px 14px",
                    }}
                    data-testid={`row-completed-set-${currentPE.id}-${si}`}
                  >
                    <div style={{
                      width: 24, height: 24, background: tint(C.emerald, 16),
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <Ic n="check" sz={14} col={C.emerald} />
                    </div>
                    <span style={{ flex: 1, color: C.t1, fontSize: 13, fontWeight: 700 }}>Set {si + 1}</span>
                    <span style={{ color: C.emerald, fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {formatLoad(Number(setEntry.weight) || 0, weightUnit)} {weightUnit} x {setEntry.reps}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs h-11 px-3 -my-2"
                      aria-label={`Redo set ${si + 1}`}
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
                  <div
                    key={si}
                    style={{
                      display: "flex", flexDirection: "column", gap: 8,
                      background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
                      padding: 12,
                    }}
                    data-testid={`row-active-set-${currentPE.id}-${si}`}
                  >
                    <div className="flex items-center gap-2">
                      <div className="flex-1 relative">
                        <UnitWeightInput
                          unit={weightUnit}
                          placeholder={`Weight (${weightUnit})`}
                          aria-label={`Weight in ${weightUnit === "kg" ? "kilograms" : "pounds"}`}
                          lb={setEntry.weight}
                          onLbChange={v => handleSetUpdate(currentPE.id, si, "weight", v)}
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
                    {(() => {
                      const sameWeightAvail = (si > 0 && !!currentSets[si - 1]?.weight)
                        || (si === 0 && !!autofillForSet(currentPE, si, lastSessionSets).weight);
                      const sameRepsAvail = (si > 0 && !!currentSets[si - 1]?.reps)
                        || (si === 0 && !!autofillForSet(currentPE, si, lastSessionSets).reps);
                      return (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="flex-1 h-11 text-xs text-muted-foreground"
                            disabled={!sameWeightAvail}
                            onClick={() => handleCopySame(currentPE, si, "weight")}
                            data-testid={`button-same-weight-${currentPE.id}-${si}`}
                          >
                            Same weight
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="flex-1 h-11 text-xs text-muted-foreground"
                            disabled={!sameRepsAvail}
                            onClick={() => handleCopySame(currentPE, si, "reps")}
                            data-testid={`button-same-reps-${currentPE.id}-${si}`}
                          >
                            Same reps
                          </Button>
                        </div>
                      );
                    })()}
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
                        <Ic n="check" sz={16} sx={{ marginRight: 8 }} />
                        Log Set {si + 1}/{currentSets.length}
                      </Button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={si}
                  style={{
                    display: "flex", alignItems: "center", gap: 8,
                    background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.t5}`,
                    padding: "10px 12px", opacity: 0.5,
                  }}
                  data-testid={`row-pending-set-${currentPE.id}-${si}`}
                >
                  <span style={{ color: C.t4, fontSize: 13 }}>Set {si + 1}</span>
                  <span style={{ color: C.t4, fontSize: 13, marginLeft: "auto" }}>{currentPE.reps} reps</span>
                  {currentPE.rpe && <span style={{ color: C.t4, fontSize: 11 }}>RPE {currentPE.rpe}</span>}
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
              <Ic n="menu" sz={14} />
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

          <SuggestedSection
            exerciseId={currentExerciseId ?? currentPE.exerciseId}
            targetReps={currentPE.reps}
            targetRpe={currentPE.rpe}
          />

          <div className="px-4 mt-4 space-y-3">
            {!allCurrentDone && (
              <Button
                variant="secondary"
                className="w-full h-11 rounded-md font-bold text-sm"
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
                <Ic n="arrow" sz={16} sx={{ transform: "rotate(180deg)", marginRight: 4 }} />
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
                <Ic n="chevR" sz={16} sx={{ marginLeft: 4 }} />
              </Button>
            )}
          </div>

          {currentExerciseIndex < sorted.length - 1 && (
            <div className="px-4 mt-3">
              <div
                style={{
                  background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.t5}`,
                  padding: 12, display: "flex", alignItems: "center", gap: 12,
                }}
                data-testid="card-next-exercise-preview"
              >
                <div style={{
                  width: 32, height: 32, background: tint(C.t3, 8), border: `1px solid ${C.seam}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <Ic n="trophy" sz={16} col={C.t3} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Label>Up Next</Label>
                  <p style={{ color: C.t1, fontSize: 13, fontWeight: 600, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {exerciseMap.get(effectiveExerciseId(sorted[currentExerciseIndex + 1], exerciseSwaps))?.name || "Next Exercise"}
                  </p>
                </div>
                <Ic n="chevR" sz={14} col={C.t4} />
              </div>
            </div>
          )}

          {currentExercise && currentPE && workoutLogId && exercises && (
            <WorkoutChatBar
              open={chatOpen}
              onOpenChange={setChatOpen}
              exerciseContext={{
                name: currentExercise.name,
                muscle: currentExercise.muscleGroup,
                target: `${currentPE.sets} x ${currentPE.reps}${currentPE.rpe ? ` @ RPE ${currentPE.rpe}` : ""}`,
                currentExerciseId: currentExercise.id,
                currentProgramExerciseId: currentPE.id,
              }}
              sessionContext={{
                exerciseIndex: currentExerciseIndex,
                totalExercises: sorted.length,
                setsCompleted: Object.values(sets).flat().filter(s => s.completed).length,
                currentSet: Math.min(completedSetsCount + 1, Math.max(1, currentSets.length)),
                elapsed: formatElapsed(elapsed),
                sessionLabel: todayWorkout?.dayLabel,
                pathway: activeProgram?.pathway || undefined,
              }}
              availableExercises={exercises
                .filter(e => e.muscleGroup === currentExercise.muscleGroup && e.id !== currentExercise.id)
                .slice(0, 25)
                .map(e => ({ id: e.id, name: e.name, equipment: e.equipment || undefined }))}
              onApplySwap={(swap) => {
                const swapPE = sorted.find(p => p.id === swap.programExerciseId);
                if (swapPE) dropTargetPrefillOnSwap(swapPE, swap.replacementExerciseId);
                swapMutation.mutate({
                  programExerciseId: swap.programExerciseId,
                  originalExerciseId: swap.originalExerciseId,
                  replacementExerciseId: swap.replacementExerciseId,
                  reason: swap.reason,
                });
                setChatOpen(false);
                toast({ title: "Exercise swapped", description: `Now: ${swap.replacementName}` });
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
                    <span className="mr-2"><Ic n="fire" sz={14} col={C.amber} /></span>
                    Cool-down
                  </Button>
                </div>
              ) : (
                <WarmupCooldown
                  type="cooldown"
                  muscleGroups={workoutMuscleGroups}
                  onSkip={() => setShowCooldown(false)}
                  checkedItems={cooldownChecked}
                  onToggleItem={handleToggleCooldown}
                />
              )}
              <div className="px-4 mt-4">
                <Button
                  className="w-full"
                  size="lg"
                  onClick={() => handleFinish()}
                  disabled={finishWorkoutMutation.isPending || !workoutLogId}
                  data-testid="button-finish-workout"
                >
                  <Ic n="check" sz={20} sx={{ marginRight: 8 }} />
                  Finish Workout
                </Button>
              </div>
            </>
          )}

          {/* Bottom spacer: clears the floating "Ask Aithōs anything" pill so the
              true last element on screen (Up Next preview when mid-workout, or
              the Finish Workout button when allDone) is never covered. Height
              is derived from the shared CHAT_PILL_* constants so it stays in
              sync with the actual pill geometry. Lives at the very end of the
              scroll content so it always protects whichever block is last. */}
          <div
            style={{ height: CHAT_PILL_CLEARANCE_CSS }}
            aria-hidden="true"
          />
        </div>
      )}
    </div>
  );
}

/** One URL per (exercise, target) so the suggestion card and the set autofill share a cached prescription. */
function progressionUrlFor(exerciseId: number, targetReps: string | null | undefined, targetRpe: number | null | undefined): string {
  const params = new URLSearchParams();
  if (targetRpe != null) params.set("targetRpe", String(targetRpe));
  if (targetReps) params.set("targetReps", targetReps);
  const qs = params.toString();
  return `/api/exercises/${exerciseId}/progression${qs ? `?${qs}` : ""}`;
}

interface ProgressionData {
  suggestedWeight: number;
  suggestedAction: "increase" | "hold" | "deload" | "new";
  plateauWeeks: number;
  lastSessionSummary: { weight: number; reps: number; rpe: number; date: string | null } | null;
  progressionReason: string;
  rpeBasedSuggestedWeight?: number | null;
  // Task #280 — VBT auto-rescale block. Present only when the athlete is
  // on Hypertrophy / Recomp AND a load-velocity profile exists for this
  // exercise. `source === "vbt"` means the prescription was overridden
  // with the daily LVP-derived e1RM at MVT; "rep_estimate" means the LVP
  // exists but isn't fresh / confident enough to drive the prescription.
  vbt?: {
    e1RmLb: number;
    mvtMps: number;
    rSquared: number;
    confidence: "high" | "medium" | "low";
    ageDays: number | null;
    fresh: boolean;
    source: "vbt" | "rep_estimate";
    reason: string;
  } | null;
  readinessCap?: { active: boolean; capPct: number; directive: string; reason: string } | null;
  // Pain reduce_load cap for this exercise, resolved on the server together
  // with every other cap (shared/load-cap.ts). suggestedWeight already
  // includes it; never apply it again here.
  painCap?: { active: boolean; capPct: number; reductionPct: number; locations: string[]; reason: string } | null;
  uncappedSuggestedWeight?: number;
  loadCap?: { capPct: number; baselineCap: number; skippedCappedSessions: number };
}

function SuggestedSection({ exerciseId, targetReps, targetRpe }: {
  exerciseId: number;
  targetReps: string;
  targetRpe: number | null;
}) {
  const { weightUnit } = useUnits();
  const progressionUrl = progressionUrlFor(exerciseId, targetReps, targetRpe);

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
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.t5}`, padding: 12 }}>
          <p style={{ color: C.t4, fontSize: 12, fontStyle: "italic" }} data-testid="text-progression-reason">
            {progression?.progressionReason || "No previous data available."}
          </p>
          {progression?.readinessCap?.active && (
            <p style={{ color: C.amber, fontSize: 12, marginTop: 4 }} data-testid="text-readiness-cap">
              Aim for ~{Math.round(progression.readinessCap.capPct * 100)}% of your usual load today. {progression.readinessCap.reason}
            </p>
          )}
        </div>
      </div>
    );
  }

  const actionConfig: Record<string, { iconName: string; color: string; label: string; accent: string }> = {
    increase: { iconName: "trend", color: C.emerald, label: "Increase", accent: C.emerald },
    hold: { iconName: "activity", color: C.amber, label: "Hold", accent: C.amber },
    deload: { iconName: "trendDown", color: C.crimson, label: "Deload", accent: C.crimson },
    new: { iconName: "activity", color: C.t4, label: "New", accent: C.t4 },
  };

  const config = actionConfig[progression.suggestedAction];

  const chip = (color: string, iconName: string, text: string, testid: string) => (
    <span
      style={{
        display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px",
        textTransform: "uppercase", fontSize: 10, letterSpacing: 1,
        fontFamily: "var(--font-sans)", fontWeight: 700,
        color, background: tint(color, 12), border: `1px solid ${tint(color, 22)}`,
      }}
      data-testid={testid}
    >
      <Ic n={iconName} sz={10} col={color} />
      {text}
    </span>
  );

  return (
    <div className="px-4 mt-4" data-testid="section-suggested">
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${config.accent}`, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Label>Suggested</Label>
          <div className="flex items-center flex-wrap gap-1.5">
            {progression.plateauWeeks >= 3 &&
              chip(C.amber, "activity", `Plateau (${progression.plateauWeeks} sessions)`, "badge-plateau-warning")}
            {progression.vbt && progression.vbt.source === "vbt" &&
              chip(C.sapphire, "activity", `VBT-derived · e1RM ${formatLoad(progression.vbt.e1RmLb, weightUnit)} ${weightUnit}`, "badge-vbt-derived")}
            {chip(config.color, config.iconName, config.label, "badge-suggested-action")}
          </div>
        </div>

        {(() => {
          // The server returns one prescription with the most restrictive
          // cap already applied (pain, readiness, rehab, forced deload). When
          // pain is the reason, show the pre-cap value struck through.
          const painCap = progression.painCap?.active ? progression.painCap : null;
          const shown = progression.suggestedWeight;
          const original = progression.uncappedSuggestedWeight;
          const showOriginal = !!painCap && typeof original === "number" && original > shown;
          const fmt = (w: number) => formatLoad(w, weightUnit);
          // The badge states the cut she sees. A capped load rounds down to
          // her plates (the cap is a ceiling), so a 70% cap of 62.5 kg is
          // 42.5 kg, −32%; "−30%" there was not what the numbers showed.
          // Only when pain is the cap that set the load: a stricter forced
          // deload or readiness cap would otherwise read as pain's cut.
          const painBinds = !!painCap && painCap.capPct <= (progression.loadCap?.capPct ?? painCap.capPct) + 1e-6;
          return (
            <div className="flex items-center gap-3 flex-wrap">
              <span data-testid="icon-progression-direction" data-icon={config.iconName} aria-hidden="true" style={{ flexShrink: 0 }}>
                <Ic n={config.iconName} sz={22} col={painCap ? C.crimson : config.color} />
              </span>
              <div>
                <span style={{ color: painCap ? C.crimson : config.color, fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }} data-testid="text-suggested-weight">
                  {fmt(shown)}
                </span>
                <span style={{ color: C.t4, fontSize: 13, marginLeft: 4 }}>{weightUnit}</span>
                {showOriginal && (
                  <span
                    style={{ color: C.t4, fontSize: 12, marginLeft: 8, textDecoration: "line-through", fontVariantNumeric: "tabular-nums" }}
                    data-testid="text-suggested-weight-original"
                  >
                    {fmt(original!)} {weightUnit}
                  </span>
                )}
                {painCap && (
                  <span
                    style={{
                      marginLeft: 8, padding: "2px 6px", fontSize: 9, fontWeight: 700,
                      letterSpacing: 0.8, textTransform: "uppercase",
                      background: tint(C.crimson, 12), color: C.crimson,
                      border: `1px solid ${tint(C.crimson, 26)}`, borderRadius: 4,
                    }}
                    data-testid="badge-pain-deload"
                  >
                    Pain deload −{painBinds && showOriginal ? Math.round((1 - shown / original!) * 100) : painCap.reductionPct}%
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        <p style={{ color: C.t4, fontSize: 12 }} data-testid="text-progression-reason">
          {progression.painCap?.active
            ? `${progression.painCap.reason} ${progression.progressionReason}`
            : progression.progressionReason}
        </p>
        {progression.readinessCap?.active && !(progression.painCap?.active && progression.painCap.capPct <= progression.readinessCap.capPct) && (
          <p style={{ color: C.amber, fontSize: 12 }} data-testid="text-readiness-cap">
            Load capped at ~{Math.round(progression.readinessCap.capPct * 100)}% today. {progression.readinessCap.reason}
          </p>
        )}

        {progression.lastSessionSummary && (
          <div style={{ paddingTop: 8, borderTop: `1px solid ${C.seam}` }}>
            <Label>Last Session</Label>
            <p style={{ color: C.t2, fontSize: 12, marginTop: 4 }} data-testid="text-last-session-summary">
              {formatLoad(progression.lastSessionSummary.weight, weightUnit)} {weightUnit} x {progression.lastSessionSummary.reps} reps @ RPE {progression.lastSessionSummary.rpe}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function PreviousPerformance({ exerciseId, swappedName }: { exerciseId: number; swappedName: string | null }) {
  const { weightUnit } = useUnits();
  const { data: lastSets, isSuccess } = useQuery<SetLog[]>({
    queryKey: ["/api/exercises", exerciseId, "last-sets"],
  });

  // The latest session's best set (same session as the suggestion card's
  // "Last Session"); a heavier set from an earlier session is labelled as such.
  // Always the exercise on screen: after a swap it is the replacement's own
  // history, never the original lift's (an air squat read 80 kg × 5 from her
  // back squat until 2026-12-15).
  const prev = previousPerformance(lastSets ?? []);
  if (!prev) {
    // A swapped-in lift she has never logged says so, rather than leaving
    // her to wonder whether the history is missing.
    if (swappedName && isSuccess) {
      return (
        <p className="mt-2 text-xs text-muted-foreground" data-testid="text-prev-none">
          No finished {swappedName} sets yet
        </p>
      );
    }
    return null;
  }
  const fmt = (w: number | null) => formatLoad(w || 0, weightUnit);
  const { lastSession, lastSessionCapPct, heaviestRecent } = prev;

  return (
    <div className="mt-2 text-xs text-muted-foreground" data-testid="text-max-weight">
      <p className="font-medium text-foreground text-xs">Last session · best set</p>
      <p data-testid="text-prev-weight">
        {fmt(lastSession.weight)} {weightUnit} x {lastSession.reps || 0} reps
        {lastSessionCapPct != null && (
          <span data-testid="text-prev-lighter-day"> · lighter day (~{Math.round(lastSessionCapPct * 100)}%)</span>
        )}
      </p>
      {(lastSession.rpe || 0) > 0 && <p data-testid="text-prev-rpe">RPE {lastSession.rpe}</p>}
      {heaviestRecent && (
        <p data-testid="text-prev-heaviest">
          Heaviest recent: {fmt(heaviestRecent.weight)} {weightUnit} x {heaviestRecent.reps || 0} reps (earlier session)
        </p>
      )}
    </div>
  );
}

// Task #279 — Postpartum doming/sinking self-check button. Only renders for
// athletes with the postpartum pathway and only on candidate exercises (core
// + loaded compounds). On confirm we POST a flag, then if the server returns
// a regression we ask the parent to swap the program slot to that exercise.
// Response shape from POST /api/postpartum/doming-flag — kept colocated
// with the only consumer so the route contract stays obvious.
interface DomingFlagResponse {
  ok: boolean;
  regression: { id: number | null; name: string; rationale: string } | null;
}

/** Gate for the doming self-check tool: postpartum pathway enabled AND the
    current exercise is a doming-prompt candidate. Extracted from the old
    DomingCheckButton so the overflow menu can decide whether to show the
    entry while the dialog itself stays controlled by the parent. */
function useDomingCheckEligible(exerciseName: string, muscleGroup: string | null) {
  const { data: gate } = useQuery<{ enabled: boolean; pathway: string | null }>({
    queryKey: ["/api/postpartum/doming-candidates"],
  });
  return !!gate?.enabled && isDomingPromptCandidate(exerciseName, muscleGroup ?? null);
}

function DomingCheckDialog({
  exerciseId, exerciseName, workoutLogId, onRegress, open, onOpenChange,
}: {
  exerciseId: number;
  exerciseName: string;
  workoutLogId: number | null;
  onRegress: (replacementExerciseId: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const flagMutation = useMutation<DomingFlagResponse>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/postpartum/doming-flag", {
        workoutLogId: workoutLogId ?? null,
        exerciseId,
        exerciseName,
      });
      return (await res.json()) as DomingFlagResponse;
    },
    onSuccess: (data) => {
      const reg = data.regression;
      onOpenChange(false);
      if (reg && reg.id) {
        onRegress(reg.id);
        toast({
          title: `Swapped to ${reg.name}`,
          description: `${reg.rationale} Logged for your coach.`,
        });
      } else if (reg) {
        toast({
          title: `Logged — try ${reg.name}`,
          description: `${reg.rationale} We couldn't auto-swap; pick it from the swap menu.`,
        });
      } else {
        toast({
          title: "Doming flagged for your coach",
          description: "Stop the set and switch to a regression. We logged this so your coach can review.",
        });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/postpartum/doming-flags"] });
    },
    onError: (e: any) => {
      toast({ title: "Couldn't log doming flag", description: e?.message || "Try again", variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-doming-check">
        <DialogHeader>
          <DialogTitle>Doming or sinking?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Brace, exhale, and look down at your midline. Do you see a ridge bulging
          along the linea alba (doming) or a valley sinking in (sinking)?
        </p>
        <p className="text-xs text-muted-foreground">
          If yes, we'll log it for your coach and swap to a safer regression for
          the rest of this set.
        </p>
        <div className="flex gap-2 mt-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => onOpenChange(false)}
            data-testid="button-doming-no"
          >
            No, I'm flat
          </Button>
          <Button
            className="flex-1"
            onClick={() => flagMutation.mutate()}
            disabled={flagMutation.isPending}
            data-testid="button-doming-yes"
          >
            {flagMutation.isPending ? "Logging..." : "Yes — swap"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExerciseGuideDialog({
  exercise, open, onOpenChange,
}: {
  exercise: Exercise;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: gifData, isLoading: gifLoading } = useQuery<{ gifUrl: string | null }>({
    queryKey: ["/api/exercises", exercise.id, "gif"],
    enabled: open,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{exercise.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {open && (
            gifLoading ? (
              <Skeleton className="w-full rounded" style={{ height: 200 }} />
            ) : gifData?.gifUrl ? (
              <div style={{ borderRadius: 4, overflow: "hidden", background: "#111", textAlign: "center" }}>
                <img
                  src={gifData.gifUrl}
                  alt={`${exercise.name} form demonstration`}
                  data-testid={`img-gif-${exercise.id}`}
                  style={{ width: "100%", maxHeight: 280, objectFit: "contain" }}
                  loading="lazy"
                />
              </div>
            ) : (
              // Task #437 — wger has incomplete image coverage and serves
              // statics rather than animated GIFs, so reserve the same
              // visual slot with an empty-state placeholder to prevent
              // CLS and broken-image icons.
              <div
                data-testid={`badge-no-demo-${exercise.id}`}
                style={{
                  height: 200, borderRadius: 4, background: "#111",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: C.t3, fontSize: 12, textAlign: "center", padding: 16,
                }}
              >
                No demo available
              </div>
            )
          )}
          {exercise.description && (
            <p style={{ color: C.t3, fontSize: 13 }}>{exercise.description}</p>
          )}
          {exercise.instructions && (
            <div>
              <Label color={C.t2} style={{ fontSize: 11, letterSpacing: 1.5, marginBottom: 8 }}>How to Perform</Label>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {exercise.instructions.split("\n").map((step, i) => (
                  <p key={i} style={{ color: C.t3, fontSize: 13, lineHeight: 1.5 }}>{step}</p>
                ))}
              </div>
            </div>
          )}
          {exercise.alternatives && exercise.alternatives.length > 0 && (
            <div>
              <Label color={C.t2} style={{ fontSize: 11, letterSpacing: 1.5, marginBottom: 8 }}>Alternatives</Label>
              <div>
                {exercise.alternatives.map((alt, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "8px 0",
                      borderBottom: i < exercise.alternatives!.length - 1 ? `1px solid ${C.seam}` : "none",
                    }}
                  >
                    <Ic n="trophy" sz={14} col={C.t4} />
                    <span style={{ color: C.t2, fontSize: 13 }} data-testid={`text-alternative-${i}`}>{alt}</span>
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
  sorted, exerciseMap, exerciseSwaps, currentIndex, sets, onSelect
}: {
  sorted: ProgramExercise[];
  exerciseMap: Map<number, Exercise>;
  exerciseSwaps: Record<number, number>;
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
            const exercise = exerciseMap.get(effectiveExerciseId(pe, exerciseSwaps));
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
                  <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "8px 12px 4px" }} data-testid={`label-superset-${pe.supersetGroup}`}>
                    <Ic n="refresh" sz={11} col={C.volt} />
                    <Label color={C.volt} style={{ fontSize: 10, letterSpacing: 1.5 }}>Superset</Label>
                  </div>
                )}
                <button
                  onClick={() => { onSelect(i); setOpen(false); }}
                  className={isCurrent ? "" : "hover-elevate"}
                  style={{
                    width: "100%", textAlign: "left", display: "flex", alignItems: "center",
                    flexWrap: "wrap", gap: 12, padding: "10px 12px",
                    background: isCurrent ? tint(C.volt, 8) : "transparent",
                    border: isCurrent ? `1px solid ${tint(C.volt, 25)}` : "1px solid transparent",
                    borderLeft: isSuperset ? `2px solid ${tint(C.volt, 30)}` : (isCurrent ? `1px solid ${tint(C.volt, 25)}` : "1px solid transparent"),
                    marginLeft: isSuperset ? 12 : 0,
                  }}
                  data-testid={`button-select-exercise-${i}`}
                >
                  <span style={{ color: C.t4, fontSize: 11, width: 20, textAlign: "center" }}>{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{
                      color: allComplete ? C.t4 : C.t1, fontSize: 13,
                      textDecoration: allComplete ? "line-through" : "none",
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>
                      {exercise?.name || "Exercise"}
                    </p>
                    <p style={{ color: C.t4, fontSize: 10, marginTop: 2 }}>{pe.sets}x{pe.reps}</p>
                  </div>
                  {allComplete && <Ic n="check" sz={14} col={C.emerald} />}
                  {!allComplete && completedCount > 0 && (
                    <span style={{ color: C.t4, fontSize: 10 }}>{completedCount}/{pe.sets}</span>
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

const QUICK_PROMPTS = [
  "Is this weight right for me?",
  "Swap this exercise",
  "What muscle does this work?",
  "How's my progress on this lift?",
  "What should I focus on next set?",
];

interface ChatExercise {
  name: string;
  muscle?: string;
  target?: string;
  currentExerciseId: number;
  currentProgramExerciseId: number;
}
interface ChatSessionContext {
  exerciseIndex: number;
  totalExercises: number;
  setsCompleted: number;
  /** The set she is on in the open exercise. setsCompleted counts the whole session. */
  currentSet: number;
  elapsed: string;
  sessionLabel?: string;
  pathway?: string;
}
interface AvailableExercise { id: number; name: string; equipment?: string; }
// Web Speech API — minimal typed interface since it may not be in the project's DOM lib version.
interface SpeechRecognitionResultEvent {
  readonly results: { readonly [index: number]: { readonly [index: number]: { readonly transcript: string } } };
}
interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  start(): void;
  abort(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface SwapEventPayload {
  originalExerciseId: number;
  replacementExerciseId: number;
  replacementName: string;
  programExerciseId: number;
  reason: string;
}
interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  swap?: SwapEventPayload;
  streaming?: boolean;
}


function WorkoutChatBar({
  open, onOpenChange, exerciseContext, sessionContext, availableExercises, onApplySwap,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  exerciseContext: ChatExercise;
  sessionContext: ChatSessionContext;
  availableExercises: AvailableExercise[];
  onApplySwap: (swap: SwapEventPayload) => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([
    { role: "assistant", text: `${sessionContext.sessionLabel ?? "Session"} loaded. Ask me anything mid-workout — swaps, form cues, pacing. I have your full session context.` },
  ]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const { toast } = useToast();

  // Detect Web Speech API support once (cross-browser, vendor-prefixed)
  const SpeechRecognitionAPI: SpeechRecognitionConstructor | null =
    typeof window !== "undefined"
      ? ((window as unknown as Record<string, SpeechRecognitionConstructor>).SpeechRecognition
          ?? (window as unknown as Record<string, SpeechRecognitionConstructor>).webkitSpeechRecognition
          ?? null)
      : null;
  const hasSpeech = SpeechRecognitionAPI !== null;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, isStreaming]);

  // Cleanup any active stream and speech recognition on unmount or when chat collapses
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.abort();
    };
  }, []);

  // Stop listening when chat panel closes
  useEffect(() => {
    if (!open && isListening) {
      recognitionRef.current?.abort();
      setIsListening(false);
    }
  }, [open, isListening]);

  const toggleVoice = () => {
    if (!SpeechRecognitionAPI) return;
    if (isListening) {
      recognitionRef.current?.abort();
      setIsListening(false);
      return;
    }
    const recognition = new SpeechRecognitionAPI();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => { setIsListening(false); recognitionRef.current = null; };
    recognition.onerror = () => { setIsListening(false); recognitionRef.current = null; };
    recognition.onresult = (e: SpeechRecognitionResultEvent) => {
      const transcript = e.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput(transcript);
        send(transcript);
      }
    };
    recognition.start();
  };

  const send = async (textArg?: string) => {
    const q = (textArg ?? input).trim();
    if (!q || isStreaming) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", text: q }, { role: "assistant", text: "", streaming: true }]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/workout/chat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
        signal: controller.signal,
        body: JSON.stringify({
          question: q,
          exercise: exerciseContext,
          sessionContext,
          availableExercises,
          history: messages
            .filter(m => !m.streaming && m.text.trim().length > 0)
            .slice(-10)
            .map(m => ({ role: m.role, text: m.text })),
        }),
      });
      if (!res.ok || !res.body) throw new Error(`Chat request failed (${res.status})`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let pendingSwap: SwapEventPayload | undefined;
      // The server reports a failed model call as an `error` event. It used to
      // be thrown inside the parse guard below and swallowed, so the reply
      // bubble read "Done." while the coach had said nothing.
      let streamError: string | undefined;

      const handleEvent = (eventName: string, dataLine: string) => {
        let payload: { text?: unknown; message?: unknown };
        try {
          payload = JSON.parse(dataLine);
        } catch (err) {
          console.error("SSE parse error:", err);
          return;
        }
        if (eventName === "token" && typeof payload.text === "string") {
          const piece = payload.text;
          setMessages(prev => {
            const next = [...prev];
            const i = next.length - 1;
            next[i] = { ...next[i], text: next[i].text + piece };
            return next;
          });
        } else if (eventName === "swap") {
          pendingSwap = payload as unknown as SwapEventPayload;
        } else if (eventName === "error") {
          streamError = typeof payload.message === "string" && payload.message ? payload.message : "Chat error";
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          if (!block.trim()) continue;
          let eventName = "message";
          let dataLine = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) eventName = line.slice(7).trim();
            else if (line.startsWith("data: ")) dataLine += (dataLine ? "\n" : "") + line.slice(6);
          }
          if (dataLine) handleEvent(eventName, dataLine);
        }
      }
      if (streamError) throw new Error(streamError);

      setMessages(prev => {
        const next = [...prev];
        const i = next.length - 1;
        const text = next[i].text.trim();
        next[i] = {
          ...next[i],
          streaming: false,
          swap: pendingSwap,
          // An empty reply is not an answer: say nothing came back.
          text: text || (pendingSwap ? `Try ${pendingSwap.replacementName}.` : "No answer came back. Ask again in a moment."),
        };
        return next;
      });
    } catch (e) {
      const err = e instanceof Error ? e : new Error("Chat unavailable");
      if (err.name === "AbortError") return;
      setMessages(prev => {
        const next = [...prev];
        const i = next.length - 1;
        next[i] = { role: "assistant", text: "Coach is offline — try again in a moment.", streaming: false };
        return next;
      });
      toast({ title: "Chat error", description: err.message, variant: "destructive" });
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  if (!open) {
    // Render the floating pill into document.body so its `position: fixed`
    // anchors to the viewport regardless of any ancestor that might create
    // a new containing block (transforms, filters, contain, etc.).
    return createPortal(
      <button
        onClick={() => onOpenChange(true)}
        className="fixed inset-x-0 mx-auto z-50 hover-elevate active-elevate-2 text-left glass-chrome"
        style={{
          // Sit just above the iOS home indicator with a small breathing gap
          // (CHAT_PILL_BOTTOM_GAP_PX). Keeping the offset tight removes the
          // dead band that previously made the pill look "floating high".
          bottom: CHAT_PILL_OFFSET_BOTTOM_CSS,
          width: "calc(100% - 2rem)", maxWidth: "28rem",
          border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
          padding: "10px 14px", display: "flex", alignItems: "center", gap: 12,
        }}
        data-testid="button-open-chat"
      >
        <div style={{
          width: 32, height: 32, background: tint(C.volt, 14), border: `1px solid ${tint(C.volt, 28)}`,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        }}>
          <Ic n="cpu" sz={16} col={C.volt} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ color: C.t1, fontSize: 13, fontWeight: 600 }}>Ask {brandName()} anything</p>
          <p style={{ color: C.t4, fontSize: 10 }}>Swaps · form cues · pacing · questions</p>
        </div>
        <Ic n="chevD" sz={14} col={C.t4} sx={{ transform: "rotate(180deg)" }} />
      </button>,
      document.body,
    );
  }

  return createPortal(
    <div
      className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg border-t border-border bg-background/95 backdrop-blur-xl shadow-2xl flex flex-col"
      style={{ height: "min(380px, 65vh)" }}
      data-testid="panel-workout-chat"
    >
      <div className="flex items-center gap-2 px-4 py-2 shrink-0" style={{ borderBottom: `1px solid ${C.seam}` }}>
        <div style={{
          width: 28, height: 28, background: tint(C.volt, 14), border: `1px solid ${tint(C.volt, 28)}`,
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Ic n="cpu" sz={14} col={C.volt} />
        </div>
        <div className="flex-1 min-w-0">
          <Label color={C.volt} style={{ fontSize: 10, letterSpacing: 2 }}>
            <span data-testid="text-chat-title">{brandName()} AI Coach</span>
          </Label>
          <p style={{ color: C.t4, fontSize: 10, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {exerciseContext.name} · Set {sessionContext.currentSet}
          </p>
        </div>
        <Button aria-label="Close chat" variant="ghost" size="icon" className="h-8 w-8" onClick={() => onOpenChange(false)} data-testid="button-close-chat">
          <Ic n="chevD" sz={16} />
        </Button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`} data-testid={`msg-${m.role}-${i}`}>
            <div className="max-w-[85%] space-y-1.5">
              <div
                className={`rounded-2xl px-3 py-2 text-sm leading-snug whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-primary text-primary-foreground rounded-br-sm"
                    : "bg-muted text-foreground rounded-bl-sm border border-border/50"
                }`}
              >
                {m.text}
                {m.streaming && (
                  <span className="inline-flex items-center ml-1 align-middle" data-testid="indicator-streaming">
                    <Dots size={4} />
                  </span>
                )}
              </div>
              {m.swap && (
                <button
                  onClick={() => onApplySwap(m.swap!)}
                  className="hover-elevate active-elevate-2"
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 8,
                    background: tint(C.volt, 8), border: `1px solid ${tint(C.volt, 28)}`,
                    borderLeft: `2px solid ${C.volt}`, padding: "8px 12px",
                  }}
                  data-testid={`button-apply-swap-${i}`}
                >
                  <Ic n="refresh" sz={14} col={C.volt} />
                  <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <Label color={C.volt} style={{ fontSize: 10, letterSpacing: 1.5 }}>Tap to apply swap</Label>
                    <p style={{ color: C.t1, fontSize: 12, fontWeight: 600, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {m.swap.replacementName}
                    </p>
                  </div>
                  <Ic n="chevR" sz={14} col={C.volt} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="px-3 py-1.5 flex gap-1.5 overflow-x-auto shrink-0" style={{ borderTop: `1px solid ${C.seam}` }} data-testid="row-quick-prompts">
        {QUICK_PROMPTS.map((p, i) => (
          <button
            key={i}
            onClick={() => send(p)}
            disabled={isStreaming}
            className="hover-elevate active-elevate-2 disabled:opacity-50"
            style={{
              fontSize: 11, padding: "4px 10px", whiteSpace: "nowrap", flexShrink: 0,
              color: C.t3, background: C.ink2, border: `1px solid ${C.seam}`,
            }}
            data-testid={`button-quick-prompt-${i}`}
          >
            {p}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(); }}
        className="px-3 py-2 border-t border-border/50 flex items-center gap-2 shrink-0"
        style={{
          // Keep mic / input / send tappable above the iOS home indicator.
          paddingBottom: "calc(0.5rem + env(safe-area-inset-bottom, 0px))",
        }}
      >
        {hasSpeech && (
          <button
            type="button"
            onClick={toggleVoice}
            disabled={isStreaming}
            data-testid="button-mic"
            title={isListening ? "Stop listening" : "Speak your question"}
            style={{
              width: 36, height: 36, flexShrink: 0, display: "flex", alignItems: "center",
              justifyContent: "center", borderRadius: "50%",
              background: isListening ? "rgba(239,68,68,0.15)" : "transparent",
              border: isListening ? "1px solid rgba(239,68,68,0.5)" : "1px solid transparent",
              cursor: isStreaming ? "not-allowed" : "pointer", opacity: isStreaming ? 0.4 : 1,
            }}
          >
            <Ic
              n="activity"
              sz={16}
              col={isListening ? "#ef4444" : C.t4}
              sx={isListening ? { animation: "volt-pulse 1s ease-in-out infinite" } : undefined}
            />
          </button>
        )}
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything mid-set…"
          className="flex-1 h-9 text-sm"
          data-testid="input-chat"
          disabled={isStreaming}
        />
        <Button aria-label="Send chat" type="submit" size="icon" className="h-9 w-9" disabled={!input.trim() || isStreaming} data-testid="button-send-chat">
          <Ic n="arrow" sz={16} />
        </Button>
      </form>
    </div>,
    document.body,
  );
}

type RatingId = "great" | "good" | "okay" | "tough" | "poor";

interface RatingTier {
  id: RatingId;
  label: string;
  sub: string;
  color: string;
  iconName: string;
}

const RATING_TIERS: RatingTier[] = [
  { id: "great", label: "Felt great",        sub: "Strong, energized, hit all targets", color: C.emerald,  iconName: "fire"     },
  { id: "good",  label: "Solid session",     sub: "Mostly on track, minor adjustments", color: C.volt,     iconName: "check"    },
  { id: "okay",  label: "Got through it",    sub: "Low energy but completed the work",  color: C.amber,    iconName: "activity" },
  { id: "tough", label: "Workout was tough", sub: "Struggled — weights felt heavy",     color: C.orchid,   iconName: "heart"    },
  { id: "poor",  label: "Not my best",       sub: "Off day — body wasn't cooperating",  color: C.crimson,  iconName: "refresh"  },
];

const DETAIL_OPTIONS_BY_RATING: Record<RatingId, string[]> = {
  great: ["Hit a PR", "Weights felt light", "Great pump", "High energy all session", "Recovery was strong"],
  good:  ["Mostly on target", "One or two tough sets", "Form felt solid", "Slightly tired but pushed through"],
  okay:  ["Low sleep affected me", "Was distracted", "Nutrition was off today", "Fatigue from previous session"],
  tough: ["Weights felt heavier than normal", "Joints felt stiff", "Didn't hit all reps", "Cardiovascular was tough"],
  poor:  ["Very low energy", "Pain or discomfort", "Skipped some sets", "Was not mentally there today"],
};

interface PostWorkoutSessionStats {
  setsCompleted: number;
  elapsed: string;
  volumeTotal: number;
  prs: number;
  sessionLabel?: string;
  pathway?: string;
  exercisesCompleted?: number;
  exercisesTotal?: number;
}

function PostWorkoutRating({
  workoutLogId, sessionStats, onComplete,
}: {
  workoutLogId: number;
  sessionStats: PostWorkoutSessionStats;
  onComplete: (insight?: string) => void;
}) {
  const { weightUnit } = useUnits();
  const [phase, setPhase] = useState<"rate" | "detail" | "insight">("rate");
  const [rating, setRating] = useState<RatingId | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [insight, setInsight] = useState("");
  // Task #269 — in-session NPRS captured for Rehab pathway only.
  // Null = athlete hasn't picked a value yet; we still allow submission
  // (the question is recommended, not required, so we never block their
  // session-rating flow on it).
  const [inSessionPain, setInSessionPain] = useState<number | null>(null);
  const { toast } = useToast();
  const isRehab = sessionStats.pathway === "rehab";

  const selectedTier = rating ? RATING_TIERS.find(t => t.id === rating) ?? null : null;

  const submitMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/workout-logs/${workoutLogId}/rating`, {
        rating,
        ratingTags: tags,
        ratingNote: note,
        sessionStats,
      });
      // Persist the in-session NPRS score before returning so the
      // 24h pain-checkin flow has the numeric in-session input
      // available when computing the traffic-light tier. Failures
      // surface as a toast but don't block the rating from completing.
      if (isRehab && inSessionPain != null) {
        try {
          await apiRequest("POST", "/api/rehab/in-session-pain", {
            workoutLogId,
            painDuringSessionLevel: inSessionPain,
          });
        } catch (err: any) {
          toast({ title: "Pain check-in didn't save", description: err?.message || "We'll prompt you again later.", variant: "destructive" });
        }
      }
      return res.json() as Promise<{ workoutLog: { aiInsight?: string }; alertEmitted: boolean }>;
    },
    onSuccess: (data) => {
      const text = data.workoutLog?.aiInsight || "Session logged.";
      setInsight(text);
      setPhase("insight");
      if (data.alertEmitted) toast({ title: "Coach notified", description: "Your trainer has been alerted." });
    },
    onError: (e: Error) => {
      toast({ title: "Save failed", description: e.message || "Try again", variant: "destructive" });
    },
  });

  const toggleTag = (t: string) => setTags(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);

  return (
    <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background overflow-y-auto" data-testid="screen-post-workout-rating">
      {phase === "rate" && (
        <div className="flex-1 px-5 pt-8 pb-safe space-y-6" data-testid="phase-rate">
          <div className="text-center space-y-3" style={{ position: "relative" }}>
            <CelebrateBurst size={200} particles={14} testId="burst-session-complete" />
            <div style={{
              margin: "0 auto", width: 64, height: 64, background: tint(C.volt, 14),
              border: `2px solid ${tint(C.volt, 35)}`, display: "flex",
              alignItems: "center", justifyContent: "center", position: "relative", zIndex: 1,
            }}>
              <Ic n="trophy" sz={28} col={C.volt} />
            </div>
            <p style={{
              fontFamily: "var(--font-display)", fontSize: 30, letterSpacing: 3,
              textTransform: "uppercase", color: C.volt, lineHeight: 1, fontWeight: 700,
              position: "relative", zIndex: 1,
            }} data-testid="text-session-complete">Session<br/>Complete</p>
            <p style={{ color: C.t4, fontSize: 12 }} data-testid="text-session-meta">
              {sessionStats.sessionLabel || "Today's session"} · {sessionStats.elapsed}
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            {[
              { label: "Volume", value: Math.round(weightUnit === "kg" ? sessionStats.volumeTotal / 2.20462262185 : sessionStats.volumeTotal).toLocaleString(), unit: weightUnit === "kg" ? "kg" : "lbs", color: C.sapphire },
              { label: "Sets Done", value: String(sessionStats.setsCompleted), unit: "sets", color: C.volt },
              { label: "PRs", value: String(sessionStats.prs), unit: "today", color: C.amber },
            ].map(s => (
              <div key={s.label} style={{
                background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${s.color}`,
                padding: 12, textAlign: "center",
              }}>
                <Label>{s.label}</Label>
                <p style={{
                  color: s.color, fontFamily: "var(--font-display)", fontSize: 22,
                  fontWeight: 700, fontVariantNumeric: "tabular-nums", lineHeight: 1, marginTop: 4,
                }} data-testid={`stat-${s.label.toLowerCase().replace(/\s+/g, "-")}`}>{s.value}</p>
                <p style={{ color: C.t4, fontSize: 10, marginTop: 4 }}>{s.unit}</p>
              </div>
            ))}
          </div>

          <div>
            <p style={{ fontFamily: "var(--font-display)", fontSize: 20, letterSpacing: 1, textTransform: "uppercase", color: C.t1, fontWeight: 700 }}>
              How was that session?
            </p>
            <p style={{ color: C.t4, fontSize: 12, marginTop: 4 }}>Your honest feedback trains {brandName()} to optimize your next workout.</p>
            {/* Task #402 — Pain shortcut from the post-workout rating screen.
                If anything hurt during/after, route the athlete into the
                structured triage flow rather than burying it in tags. */}
            <button
              type="button"
              data-testid="button-rating-report-pain"
              onClick={() => (window.location.href = "/pain-report")}
              style={{
                marginTop: 8,
                background: "transparent", border: `1px solid ${tint(C.crimson, 30)}`,
                color: C.crimson, borderRadius: 8, padding: "6px 12px",
                fontSize: 11, fontWeight: 700, letterSpacing: 0.6,
                textTransform: "uppercase", cursor: "pointer",
                display: "inline-flex", alignItems: "center", gap: 6,
              }}
            >
              <Ic n="alert-triangle" sz={12} col={C.crimson} /> Report pain
            </button>
          </div>

          <div className="space-y-2">
            {RATING_TIERS.map(t => {
              const active = rating === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setRating(t.id)}
                  className="w-full text-left hover-elevate active-elevate-2"
                  style={{
                    display: "flex", alignItems: "center", gap: 12, padding: "12px 16px",
                    background: active ? tint(t.color, 10) : C.ink2,
                    border: `1px solid ${active ? tint(t.color, 35) : C.seam}`,
                    borderLeft: `2px solid ${active ? t.color : C.seam}`,
                  }}
                  data-testid={`button-rating-${t.id}`}
                >
                  <div style={{
                    width: 40, height: 40, background: tint(t.color, 14),
                    border: `1px solid ${tint(t.color, 28)}`,
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    <Ic n={t.iconName} sz={16} col={t.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: active ? t.color : C.t1, fontSize: 13, fontWeight: 700 }}>{t.label}</p>
                    <p style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>{t.sub}</p>
                  </div>
                  {active && <span data-testid={`icon-rating-selected-${t.id}`}><Ic n="check" sz={18} col={t.color} /></span>}
                </button>
              );
            })}
          </div>

          <Button
            className="w-full"
            size="lg"
            disabled={!rating}
            onClick={() => setPhase("detail")}
            data-testid="button-continue-to-detail"
          >
            Continue
            <Ic n="chevR" sz={16} sx={{ marginLeft: 4 }} />
          </Button>
        </div>
      )}

      {phase === "detail" && rating && selectedTier && (
        <div className="flex-1 px-5 pt-8 pb-safe space-y-5" data-testid="phase-detail">
          <div>
            <div style={{
              display: "flex", alignItems: "center", gap: 12, marginBottom: 16,
              background: tint(selectedTier.color, 10), border: `1px solid ${tint(selectedTier.color, 35)}`,
              borderLeft: `2px solid ${selectedTier.color}`, padding: "10px 12px",
            }}>
              <div style={{
                width: 36, height: 36, background: tint(selectedTier.color, 14),
                border: `1px solid ${tint(selectedTier.color, 28)}`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <Ic n={selectedTier.iconName} sz={16} col={selectedTier.color} />
              </div>
              <div style={{ minWidth: 0 }}>
                <Label color={selectedTier.color} style={{ fontSize: 10, letterSpacing: 2 }}>You selected</Label>
                <p style={{ color: C.t1, fontSize: 13, fontWeight: 700, marginTop: 2 }} data-testid="text-selected-rating">{selectedTier.label}</p>
              </div>
            </div>
            <p style={{ fontFamily: "var(--font-display)", fontSize: 20, letterSpacing: 1, textTransform: "uppercase", color: C.t1, fontWeight: 700 }}>
              Tell {brandName()} a bit more
            </p>
            <p style={{ color: C.t4, fontSize: 12, marginTop: 4 }}>Select anything that applies. This helps calibrate your next session.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {DETAIL_OPTIONS_BY_RATING[rating].map(opt => {
              const active = tags.includes(opt);
              return (
                <button
                  key={opt}
                  onClick={() => toggleTag(opt)}
                  className="hover-elevate"
                  style={{
                    fontSize: 12, padding: "6px 12px",
                    color: active ? selectedTier.color : C.t4,
                    background: active ? tint(selectedTier.color, 12) : "transparent",
                    border: `1px solid ${active ? tint(selectedTier.color, 35) : C.seam}`,
                    fontWeight: active ? 600 : 400,
                  }}
                  data-testid={`button-tag-${opt.replace(/\s+/g, "-").toLowerCase()}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <div>
            <Label style={{ marginBottom: 8 }}>Anything else? (optional)</Label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder='e.g. "Left shoulder felt tight on the press"'
              className="w-full px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
              style={{ background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1 }}
              data-testid="textarea-rating-note"
            />
          </div>

          {/* Task #269 — In-session NPRS prompt for the Rehab pathway.
              0-10 scale, surfaced only when sessionStats.pathway === "rehab".
              The selection is sent alongside the rating mutation; the
              traffic-light tier on the next-session card is computed from
              max(this number, the next-day 24-h follow-up). */}
          {isRehab && (
            <div data-testid="section-in-session-pain">
              <Label style={{ marginBottom: 8 }}>Pain during the session itself? (0-10)</Label>
              <p style={{ color: C.t4, fontSize: 11, marginTop: -4, marginBottom: 8 }}>
                0 = none, 3 = mild, 6 = moderate, 10 = worst imaginable. Drives the traffic-light decision for your next session.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(11, 1fr)", gap: 4 }}>
                {Array.from({ length: 11 }, (_, i) => i).map(n => {
                  const active = inSessionPain === n;
                  const tierColor = n >= 6 ? C.crimson : n >= 4 ? C.amber : C.emerald;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setInSessionPain(n)}
                      data-testid={`button-in-session-pain-${n}`}
                      style={{
                        padding: "8px 0",
                        background: active ? tint(tierColor, 14) : C.ink2,
                        border: `1px solid ${active ? tierColor : C.seam}`,
                        color: active ? tierColor : C.t3,
                        fontFamily: "var(--font-display)",
                        fontSize: 14,
                        fontWeight: 700,
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setPhase("rate")} data-testid="button-back-rating">
              Back
            </Button>
            <Button
              className="flex-1"
              size="lg"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
              data-testid="button-submit-rating"
            >
              {submitMutation.isPending ? (<><Dots /><span style={{ marginLeft: 6 }}>Analyzing…</span></>) : (<><Ic n="cpu" sz={16} sx={{ marginRight: 6 }} />Get AI Insights</>)}
            </Button>
          </div>
        </div>
      )}

      {phase === "insight" && (
        <div className="flex-1 px-5 pt-8 pb-safe space-y-5" data-testid="phase-insight">
          <div>
            <Label style={{ marginBottom: 8 }}>Post-Workout Analysis</Label>
            <p style={{ fontFamily: "var(--font-display)", fontSize: 30, letterSpacing: 1, lineHeight: 1, textTransform: "uppercase", color: C.t1, fontWeight: 700 }}>
              {brandName()}<br/><span style={{ color: C.volt }}>Insights</span>
            </p>
          </div>

          {selectedTier && (
            <div
              style={{
                display: "flex", alignItems: "center", gap: 12, padding: "10px 12px",
                background: tint(selectedTier.color, 10), border: `1px solid ${tint(selectedTier.color, 35)}`,
                borderLeft: `2px solid ${selectedTier.color}`,
              }}
              data-testid="card-rating-echo"
            >
              <Ic n={selectedTier.iconName} sz={16} col={selectedTier.color} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ color: selectedTier.color, fontSize: 13, fontWeight: 700 }}>{selectedTier.label}</p>
                {tags.length > 0 && <p style={{ color: C.t4, fontSize: 11, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tags.join(" · ")}</p>}
              </div>
            </div>
          )}

          <div style={{
            background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
            padding: 16, display: "flex", flexDirection: "column", gap: 8,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Ic n="cpu" sz={14} col={C.volt} />
              <Label color={C.volt} style={{ fontSize: 10, letterSpacing: 2 }}>{brandName()} AI Coach</Label>
            </div>
            <p style={{ color: C.t2, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line" }} data-testid="text-ai-insight">{insight}</p>
          </div>

          <Button className="w-full" size="lg" onClick={() => onComplete(insight)} data-testid="button-finish-rating">
            Continue
            <Ic n="chevR" sz={16} sx={{ marginLeft: 4 }} />
          </Button>
        </div>
      )}
    </div>
  );
}

const FEEDBACK_PILLS = [
  "Felt amazing", "Hit a PR!", "Low energy", "Joints felt tight",
  "Weights felt light", "Good pump", "Cardio was tough", "Skipped a set",
  "Great recovery", "Needs more rest",
];

interface ExerciseSummaryItem {
  exerciseId: number;
  exerciseName: string;
  muscleGroup: string;
  setsCompleted: number;
  setsTotal: number;
  bestWeight: number;
  bestReps: number;
  isSessionPR: boolean;
  /** First time she has completed this exercise: nothing to beat, so not a PR. */
  isFirstLog?: boolean;
  volume: number;
  previousBestWeight?: number;
  previousBestReps?: number;
}

interface MuscleVolumeEntry {
  muscleGroup: string;
  volumeLbs: number;
  percent: number;
}

interface WorkoutSummaryData {
  workoutLog: any;
  exercises: ExerciseSummaryItem[];
  setsCompleted: number;
  setsTotal: number;
  volumeByMuscleGroup: MuscleVolumeEntry[];
  /** Sets per muscle-map region (primary 1, secondary 0.5), largest first. */
  musclesWorked?: Array<{ group: MuscleGroup; sets: number }>;
  prExercises: string[];
  previousSession: { totalVolume: number; setsCompleted: number; duration: number | null; completedAt: string } | null;
}

const MAP_GROUP_LABEL: Record<string, string> = {
  CHEST: "Chest", BACK_LOWER: "Lower back", TRAPEZIUS: "Traps", RHOMBOIDS: "Upper back", LATS: "Lats",
  SHOULDERS_FRONT: "Front delts", SHOULDERS_SIDE: "Side delts", SHOULDERS_REAR: "Rear delts",
  BICEPS: "Biceps", TRICEPS: "Triceps", FOREARMS: "Forearms", CORE: "Abs", OBLIQUES: "Obliques",
  GLUTES: "Glutes", QUADS: "Quads", HAMSTRINGS: "Hamstrings", CALVES: "Calves", ADDUCTORS: "Adductors", ABDUCTORS: "Abductors",
};

// Post-workout body map: every region this session worked, shaded by how many
// sets it got relative to the most-worked region (primary sets count 1,
// secondary 0.5). The lightest worked region still reads clearly.
function MusclesWorkedCard({ worked }: { worked: Array<{ group: MuscleGroup; sets: number }> }) {
  const { data: profile } = useQuery<{ sex?: string | null } | null>({ queryKey: ["/api/profile"], staleTime: 60_000 });
  const max = Math.max(...worked.map((w) => w.sets), 1);
  const values: Partial<Record<MuscleGroup, number>> = {};
  for (const w of worked) values[w.group] = 0.15 + 0.85 * (w.sets / max);
  const top = worked.slice(0, 6);
  return (
    <div data-testid="section-muscles-worked" style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 16, padding: "16px 12px 14px" }}>
      <p style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: 2, textTransform: "uppercase", color: C.t3, fontWeight: 700, margin: "0 4px 10px" }}>Muscles Worked</p>
      <BodyMap view="both" sex={bodyMapSex(profile?.sex)} variant="photo" height={280} values={values} ariaLabel="Muscles worked this session" />
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 4px 10px", fontSize: 11, color: C.t3 }}>
        <span>Fewer sets</span>
        <span style={{ flex: 1, height: 6, borderRadius: 3, background: `linear-gradient(90deg, ${tint(C.volt, 25)}, ${C.volt})` }} />
        <span>More sets</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "0 4px" }}>
        {top.map((w) => (
          <span key={w.group} data-testid={`chip-worked-${w.group.toLowerCase()}`} style={{ fontSize: 12, padding: "5px 10px", borderRadius: 14, border: `1px solid ${C.seam}`, color: C.t1, background: tint(C.volt, Math.round(6 + 18 * (w.sets / max))) }}>
            {MAP_GROUP_LABEL[w.group] ?? w.group} · {w.sets % 1 ? w.sets.toFixed(1) : w.sets} sets
          </span>
        ))}
      </div>
    </div>
  );
}

// Expandable per-exercise summary card with PR badge + vs-last delta.
function ExerciseSummaryCard({ ex, workoutLogId }: { ex: ExerciseSummaryItem; workoutLogId: number }) {
  const [expanded, setExpanded] = useState(false);
  const { weightUnit } = useUnits();
  const { data: sessionSets } = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", workoutLogId, "sets"],
    enabled: expanded,
  });
  const myRows = useMemo(() => {
    if (!sessionSets) return [] as SetLog[];
    return sessionSets
      .filter(s => s.exerciseId === ex.exerciseId)
      .sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0));
  }, [sessionSets, ex.exerciseId]);
  const prDelta = (ex.isSessionPR && ex.previousBestWeight != null && ex.bestWeight > ex.previousBestWeight)
    ? ex.bestWeight - ex.previousBestWeight
    : null;
  // vs-last-session deltas drive the per-exercise summary line. Both
  // can be positive, negative, or zero; we only suppress when there's
  // no previous data at all (first-ever session for this exercise) so
  // we don't fake a PR-of-nothing. Computed against the athlete's best
  // set in the prior session so it tracks the heaviest lift, matching
  // the "bestWeight"/"bestReps" summary metric used everywhere else.
  const weightDelta = (ex.previousBestWeight != null && ex.bestWeight > 0)
    ? ex.bestWeight - ex.previousBestWeight
    : null;
  const repsDelta = (ex.previousBestReps != null && ex.bestReps > 0)
    ? ex.bestReps - ex.previousBestReps
    : null;
  const fmtDelta = (n: number, unit: string) => `${n > 0 ? "+" : ""}${n} ${unit}`;
  const deltaColor = (n: number) => n > 0 ? C.emerald : n < 0 ? C.t4 : C.t5;
  return (
    <div
      style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${ex.isSessionPR ? C.volt : C.t5}` }}
      data-testid={`row-exercise-${ex.exerciseId}`}
    >
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full text-left"
        style={{ display: "block", padding: "10px 14px", background: "transparent", border: "none", color: "inherit", cursor: "pointer" }}
        aria-expanded={expanded}
        data-testid={`button-toggle-exercise-${ex.exerciseId}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="flex items-center gap-2 flex-wrap">
              <p style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>{ex.exerciseName}</p>
              {ex.isSessionPR && (
                <span data-testid={`badge-pr-${ex.exerciseId}`} style={{ fontSize: 9, padding: "1px 6px", background: tint(C.volt, 18), color: C.volt, fontWeight: 700, letterSpacing: 1 }}>
                  PR{prDelta !== null ? ` +${formatLoad(prDelta, weightUnit)} ${weightUnit}` : ""}
                </span>
              )}
              {ex.isFirstLog && (
                <span data-testid={`badge-first-log-${ex.exerciseId}`} style={{ fontSize: 9, padding: "1px 6px", border: `1px solid ${C.seam}`, color: C.t3, fontWeight: 700, letterSpacing: 1 }}>
                  FIRST LOG
                </span>
              )}
            </div>
            <p style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>
              {ex.muscleGroup.replace(/_/g, " ")} · {ex.setsCompleted}/{ex.setsTotal} sets
            </p>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            {ex.setsCompleted === 0 ? (
              <span style={{ color: C.t4, fontSize: 11, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }} data-testid={`text-skipped-${ex.exerciseId}`}>
                Skipped
              </span>
            ) : (
              <>
                <span style={{ color: C.sapphire, fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                  {ex.volume > 0 ? `${Math.round(weightUnit === "kg" ? ex.volume / 2.20462262185 : ex.volume).toLocaleString()} ${weightUnit}` : `${ex.bestReps} reps`}
                </span>
                <p style={{ color: C.t4, fontSize: 10, marginTop: 2 }}>
                  {ex.bestWeight > 0 ? `best: ${formatLoad(ex.bestWeight, weightUnit)} ${weightUnit} × ${ex.bestReps}` : "bodyweight"}
                </p>
              </>
            )}
            {ex.previousBestWeight != null && ex.previousBestWeight > 0 && (
              <p style={{ color: C.t5, fontSize: 9, marginTop: 1 }} data-testid={`text-prev-best-${ex.exerciseId}`}>
                prev best: {formatLoad(ex.previousBestWeight, weightUnit)} {weightUnit} × {ex.previousBestReps ?? 0}
              </p>
            )}
            {(weightDelta !== null || repsDelta !== null) && (
              <p style={{ fontSize: 9, marginTop: 1, fontWeight: 700, letterSpacing: 0.3 }} data-testid={`text-delta-${ex.exerciseId}`}>
                {weightDelta !== null && (
                  <span style={{ color: deltaColor(weightDelta) }}>{fmtDelta(Number((weightUnit === "kg" ? weightDelta / 2.20462262185 : weightDelta).toFixed(weightUnit === "kg" ? 1 : 0)), weightUnit)}</span>
                )}
                {weightDelta !== null && repsDelta !== null && (
                  <span style={{ color: C.t5 }}> · </span>
                )}
                {repsDelta !== null && (
                  <span style={{ color: deltaColor(repsDelta) }}>{fmtDelta(repsDelta, "reps")}</span>
                )}
                <span style={{ color: C.t5 }}> vs last</span>
              </p>
            )}
          </div>
        </div>
      </button>
      {expanded && (
        <div style={{ borderTop: `1px solid ${C.seam}`, padding: "8px 14px 12px" }} data-testid={`section-sets-${ex.exerciseId}`}>
          {myRows.length === 0 ? (
            <p style={{ color: C.t5, fontSize: 11 }}>No sets logged.</p>
          ) : (
            <div className="space-y-1">
              {myRows.map(s => (
                <div
                  key={s.id}
                  style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: C.t3 }}
                  data-testid={`row-summary-set-${ex.exerciseId}-${s.setNumber ?? 0}`}
                >
                  <span style={{ width: 36, color: C.t4 }}>Set {s.setNumber ?? 0}</span>
                  <span style={{ flex: 1, color: s.completed ? C.t1 : C.t5, fontFamily: "var(--font-display)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                    {formatLoad(s.weight ?? 0, weightUnit)} {weightUnit} × {(s.reps ?? 0)}
                  </span>
                  {s.rpe != null && (
                    <span style={{ color: C.t5 }}>RPE {s.rpe}</span>
                  )}
                  {s.completed && <Ic n="check" sz={12} col={C.emerald} />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ComprehensiveWorkoutSummary(props: {
  workoutLogId: number;
  endedEarly: boolean;
  sessionStats: PostWorkoutSessionStats;
  durationMin: number;
  totalVolume: number;
  totalReps: number;
  showConfetti: boolean;
  onDone: () => void;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const caps = useCapabilities();
  const { workoutLogId, endedEarly, sessionStats, durationMin, totalVolume, totalReps, showConfetti, onDone, toast } = props;
  const { weightUnit } = useUnits();
  const volDisplay = (lb: number) => Math.round(weightUnit === "kg" ? lb / 2.20462262185 : lb).toLocaleString();
  const [feedbackScore, setFeedbackScore] = useState<number | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [aiInsight, setAiInsight] = useState("");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const hasSpeech = typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const toggleVoice = () => {
    if (!hasSpeech) return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const transcript = e.results[0]?.[0]?.transcript || "";
      if (transcript) setFeedbackText(prev => (prev ? prev + " " + transcript : transcript));
    };
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);
    rec.start();
    recognitionRef.current = rec;
    setIsListening(true);
  };

  const { data: summary, isLoading: summaryLoading } = useQuery<WorkoutSummaryData>({
    queryKey: ["/api/workout-logs", workoutLogId, "summary"],
    queryFn: async () => {
      const res = await fetch(`/api/workout-logs/${workoutLogId}/summary`);
      if (!res.ok) throw new Error("failed to load summary");
      return res.json();
    },
    retry: 1,
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/workout-logs/${workoutLogId}/rating`, {
        ratingScore: feedbackScore,
        ratingFeedbackText: feedbackText,
        ratingTags: [],
        sessionStats,
      });
      return res.json() as Promise<{ workoutLog: { aiInsight?: string }; alertEmitted: boolean }>;
    },
    onSuccess: (data) => {
      const text = data.workoutLog?.aiInsight || "Session logged. Rest up and come back strong.";
      setAiInsight(text);
      setFeedbackSubmitted(true);
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
    },
    onError: (e: Error) => {
      toast({ title: "Save failed", description: e.message || "Try again", variant: "destructive" });
    },
  });

  const handleShare = async () => {
    const prText = (summary?.prExercises?.length ?? 0) > 0 ? ` ${summary!.prExercises.length} PR${summary!.prExercises.length > 1 ? "s" : ""}!` : "";
    const text = `${endedEarly ? "Ended early" : "Crushed it"} — ${durationMin} min | ${volDisplay(totalVolume)} ${weightUnit} | ${totalReps} reps${prText} #${brandName().replace(/\s+/g, "")}`;
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Workout summary copied to clipboard!" });
    } catch {
      toast({ title: "Could not copy to clipboard", variant: "destructive" });
    }
  };

  const prCount = summary?.prExercises?.length ?? 0;
  // volumeByMuscleGroup is now a sorted array — first entry is top muscle
  const topMuscle = summary?.volumeByMuscleGroup?.[0]?.muscleGroup ?? null;
  const volDelta = summary?.previousSession
    ? totalVolume - summary.previousSession.totalVolume
    : null;
  const serverSetsCompleted = summary?.setsCompleted ?? sessionStats.setsCompleted;
  const serverSetsTotal = summary?.setsTotal ?? sessionStats.setsCompleted;

  return (
    <div className="max-w-lg mx-auto min-h-screen flex flex-col bg-background overflow-y-auto" data-testid="screen-comprehensive-summary">
      {showConfetti && <ConfettiEffect />}

      {/* Hero */}
      <div
        style={{
          position: "relative", overflow: "hidden", padding: "32px 20px 24px",
          background: C.ink2, borderBottom: `1px solid ${C.seam}`,
          borderLeft: endedEarly ? `3px solid ${C.amber}` : `3px solid ${C.emerald}`,
          textAlign: "center",
        }}
        data-testid="card-summary-hero"
      >
        <CelebrateBurst size={220} particles={endedEarly ? 6 : 14} testId="burst-summary-hero" />
        <div style={{
          margin: "0 auto 12px", width: 60, height: 60,
          background: tint(endedEarly ? C.amber : C.emerald, 14),
          border: `2px solid ${tint(endedEarly ? C.amber : C.emerald, 35)}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          position: "relative", zIndex: 1,
        }}>
          <Ic n={endedEarly ? "activity" : "trophy"} sz={26} col={endedEarly ? C.amber : C.emerald} />
        </div>
        <p style={{
          fontFamily: "var(--font-display)", fontSize: 28, letterSpacing: 3,
          textTransform: "uppercase", color: endedEarly ? C.amber : C.emerald,
          lineHeight: 1, fontWeight: 700, position: "relative", zIndex: 1,
        }} data-testid="text-summary-title">
          {endedEarly ? "Session Ended Early" : "Session Complete"}
        </p>
        <p style={{ color: C.t4, fontSize: 12, marginTop: 6, position: "relative", zIndex: 1 }}>
          {sessionStats.sessionLabel || "Today's session"} · {sessionStats.elapsed}
        </p>

        {/* Key stats: duration / volume / exercises / reps */}
        {/* exercises shows completed/total from workoutLog fields saved at finish */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 6, marginTop: 20, position: "relative", zIndex: 1 }}>
          {(() => {
            const exCompleted = summary?.workoutLog?.exercisesCompleted ?? sessionStats.exercisesCompleted ?? null;
            const exTotal = summary?.workoutLog?.exercisesTotal ?? sessionStats.exercisesTotal ?? null;
            const exLabel = exCompleted !== null && exTotal !== null ? `${exCompleted}/${exTotal}` : exCompleted !== null ? String(exCompleted) : "—";
            return [
              { label: "min", value: String(durationMin), color: C.volt },
              { label: `${weightUnit} vol`, value: volDisplay(totalVolume), color: C.sapphire },
              { label: "exercises", value: exLabel, color: C.amber },
              { label: "reps", value: String(totalReps), color: C.orchid },
            ];
          })().map(s => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
              <span className="volt-count-pop" style={{ color: s.color, fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, fontVariantNumeric: "tabular-nums" }} data-testid={`stat-${s.label.replace(/\s+/g, "-")}`}>{s.value}</span>
              <Label>{s.label}</Label>
            </div>
          ))}
        </div>

        {/* PRs + comparison badges */}
        {!summaryLoading && (prCount > 0 || volDelta !== null || topMuscle) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 14, position: "relative", zIndex: 1 }}>
            {prCount > 0 && (
              <span style={{ padding: "3px 10px", background: tint(C.volt, 16), border: `1px solid ${tint(C.volt, 35)}`, color: C.volt, fontSize: 11, fontWeight: 700 }} data-testid="badge-prs">
                {prCount} PR{prCount > 1 ? "s" : ""} today
              </span>
            )}
            {volDelta !== null && (
              <span style={{ padding: "3px 10px", background: tint(volDelta >= 0 ? C.emerald : C.crimson, 12), border: `1px solid ${tint(volDelta >= 0 ? C.emerald : C.crimson, 30)}`, color: volDelta >= 0 ? C.emerald : C.crimson, fontSize: 11, fontWeight: 700 }} data-testid="badge-vol-delta">
                {volDelta >= 0 ? "+" : ""}{Math.round(weightUnit === "kg" ? volDelta / 2.20462262185 : volDelta).toLocaleString()} {weightUnit} vs last
              </span>
            )}
            {topMuscle && (
              <span style={{ padding: "3px 10px", background: tint(C.sapphire, 12), border: `1px solid ${tint(C.sapphire, 30)}`, color: C.sapphire, fontSize: 11, fontWeight: 700 }} data-testid="badge-top-muscle">
                Top: {topMuscle.replace(/_/g, " ")}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 px-4 py-4 space-y-4 pb-safe">

        {/* Per-exercise breakdown */}
        {summaryLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : summary?.exercises && summary.exercises.length > 0 && (
          <div data-testid="section-exercises">
            <p style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: 2, textTransform: "uppercase", color: C.t3, fontWeight: 700, marginBottom: 8 }}>Exercises</p>
            <div className="space-y-2">
              {summary.exercises.map(ex => (
                <ExerciseSummaryCard key={ex.exerciseId} ex={ex} workoutLogId={workoutLogId} />
              ))}
            </div>
          </div>
        )}

        {/* Muscles worked: body map shaded by sets per region (darker gold = more sets). */}
        {!summaryLoading && summary?.musclesWorked && summary.musclesWorked.length > 0 && (
          <MusclesWorkedCard worked={summary.musclesWorked} />
        )}

        {/* Muscle volume breakdown with % bars (array sorted by volumeLbs desc) */}
        {!summaryLoading && summary?.volumeByMuscleGroup && summary.volumeByMuscleGroup.length > 0 && (
          <div data-testid="section-muscle-volume">
            <p style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: 2, textTransform: "uppercase", color: C.t3, fontWeight: 700, marginBottom: 8 }}>Volume by Muscle</p>
            <div className="space-y-1.5">
              {summary.volumeByMuscleGroup.map(({ muscleGroup, volumeLbs, percent }) => (
                <div key={muscleGroup} style={{ display: "flex", alignItems: "center", gap: 8 }} data-testid={`row-muscle-${muscleGroup}`}>
                  <p style={{ color: C.t3, fontSize: 11, width: 88, flexShrink: 0, textTransform: "capitalize" }}>{muscleGroup.replace(/_/g, " ")}</p>
                  <div style={{ flex: 1, height: 6, background: C.seam }}>
                    <div style={{ height: "100%", width: `${percent}%`, background: C.sapphire, minWidth: 2 }} />
                  </div>
                  <p style={{ color: C.t4, fontSize: 10, width: 96, textAlign: "right", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                    {Math.round(weightUnit === "kg" ? volumeLbs / 2.20462262185 : volumeLbs).toLocaleString()} {weightUnit} <span style={{ color: C.t5 }}>({percent}%)</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Previous session comparison */}
        {!summaryLoading && summary?.previousSession && (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.t5}`, padding: 14 }} data-testid="card-prev-comparison">
            <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
              <p style={{ fontFamily: "var(--font-display)", fontSize: 14, letterSpacing: 2, textTransform: "uppercase", color: C.t3, fontWeight: 700 }}>vs Last Session</p>
              <p style={{ color: C.t5, fontSize: 10 }} data-testid="text-prev-date">
                {new Date(summary.previousSession.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              {[
                { label: "Volume", prev: volDisplay(summary.previousSession.totalVolume), curr: volDisplay(totalVolume), unit: weightUnit === "kg" ? "kg" : "lbs", delta: (weightUnit === "kg" ? (totalVolume - summary.previousSession.totalVolume) / 2.20462262185 : (totalVolume - summary.previousSession.totalVolume)) },
                { label: "Sets", prev: String(summary.previousSession.setsCompleted), curr: String(sessionStats.setsCompleted), unit: "sets", delta: sessionStats.setsCompleted - summary.previousSession.setsCompleted },
                { label: "Duration", prev: summary.previousSession.duration ? `${summary.previousSession.duration}m` : "—", curr: `${durationMin}m`, unit: "", delta: summary.previousSession.duration ? durationMin - summary.previousSession.duration : null },
              ].map(s => (
                <div key={s.label} style={{ textAlign: "center" }}>
                  <Label style={{ fontSize: 9 }}>{s.label}</Label>
                  <p style={{ color: C.t1, fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, marginTop: 2 }}>{s.curr}</p>
                  {s.delta !== null && (
                    <p style={{ fontSize: 10, color: s.delta > 0 ? C.emerald : s.delta < 0 ? C.crimson : C.t4, marginTop: 1 }}>
                      {s.delta > 0 ? "+" : ""}{typeof s.delta === "number" && s.label === "Volume" ? Math.round(s.delta).toLocaleString() : s.delta}{s.unit}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Integrated feedback section */}
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`, padding: 16 }} data-testid="section-feedback">
          <p style={{ fontFamily: "var(--font-display)", fontSize: 16, letterSpacing: 1, textTransform: "uppercase", color: C.t1, fontWeight: 700, marginBottom: 4 }}>
            How was that session?
          </p>
          <p style={{ color: C.t4, fontSize: 11, marginBottom: 14 }}>Rate 0–10 and leave a note. Your feedback trains {brandName()} to optimize your next session.</p>

          {feedbackSubmitted ? (
            <div className="space-y-3" data-testid="section-feedback-submitted">
              {feedbackScore !== null && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ color: feedbackScore >= 7 ? C.emerald : feedbackScore >= 5 ? C.amber : C.crimson, fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 700 }}>
                    {feedbackScore}/10
                  </span>
                  <span style={{ color: C.t3, fontSize: 12 }}>
                    {feedbackScore >= 9 ? "Exceptional" : feedbackScore >= 7 ? "Great session" : feedbackScore >= 5 ? "Solid effort" : feedbackScore >= 3 ? "Tough day" : "Rough session"}
                  </span>
                </div>
              )}
              {aiInsight && (
                <div style={{ background: "transparent", borderTop: `1px solid ${C.seam}`, paddingTop: 12 }} data-testid="card-ai-insight">
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <Ic n="cpu" sz={13} col={C.volt} />
                    <Label color={C.volt} style={{ fontSize: 9, letterSpacing: 2 }}>{brandName()} AI Coach</Label>
                  </div>
                  <p style={{ color: C.t2, fontSize: 12, lineHeight: 1.55, whiteSpace: "pre-line" }} data-testid="text-ai-insight">{aiInsight}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* 0-10 tappable star row */}
              <div>
                <p style={{ color: C.t4, fontSize: 11, marginBottom: 8 }}>Tap a star to rate (0 = worst, 10 = best)</p>
                <div style={{ display: "flex", gap: 0, alignItems: "center", flexWrap: "nowrap", paddingBottom: 4 }} data-testid="row-score-stars">
                  {Array.from({ length: 11 }, (_, i) => {
                    const isSelected = feedbackScore !== null && i <= feedbackScore;
                    const col = i >= 7 ? C.emerald : i >= 5 ? C.amber : C.crimson;
                    return (
                      <button
                        key={i}
                        onClick={() => setFeedbackScore(i)}
                        data-testid={`button-score-${i}`}
                        title={`Score ${i}/10`}
                        style={{
                          flex: "1 1 0", minWidth: 0, height: 36, fontSize: 18, lineHeight: 1,
                          background: "transparent", border: "none",
                          cursor: "pointer", color: isSelected ? col : C.t5,
                          transition: "color 0.1s, transform 0.1s",
                          transform: feedbackScore === i ? "scale(1.3)" : "scale(1)",
                          padding: 0,
                        }}
                      >
                        {i === 0 ? "○" : "★"}
                      </button>
                    );
                  })}
                </div>
                {feedbackScore !== null && (
                  <p style={{ color: C.t4, fontSize: 11, marginTop: 6 }} data-testid="text-score-label">
                    <span style={{ color: feedbackScore >= 7 ? C.emerald : feedbackScore >= 5 ? C.amber : C.crimson, fontWeight: 700 }}>{feedbackScore}/10</span>
                    {" — "}
                    {feedbackScore >= 9 ? "Exceptional session" : feedbackScore >= 7 ? "Great session" : feedbackScore >= 5 ? "Solid effort" : feedbackScore >= 3 ? "Tough day" : "Rough session"}
                  </p>
                )}
              </div>

              {/* Quick-add pills */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} data-testid="row-feedback-pills">
                {FEEDBACK_PILLS.map(pill => (
                  <button
                    key={pill}
                    onClick={() => setFeedbackText(prev => prev ? `${prev} ${pill.toLowerCase()}.` : `${pill}.`)}
                    data-testid={`button-pill-${pill.replace(/\s+/g, "-").toLowerCase()}`}
                    style={{
                      fontSize: 11, padding: "4px 10px",
                      color: C.t3, background: "transparent",
                      border: `1px solid ${C.seam}`,
                      cursor: "pointer", fontFamily: "var(--font-sans)",
                    }}
                  >
                    {pill}
                  </button>
                ))}
              </div>

              {/* Text + voice input */}
              <div style={{ position: "relative" }}>
                <textarea
                  rows={2}
                  value={feedbackText}
                  onChange={e => setFeedbackText(e.target.value)}
                  placeholder="Anything else? (optional)"
                  className="w-full px-3 py-2 text-sm focus:outline-none resize-none"
                  style={{ background: "transparent", border: `1px solid ${C.seam}`, color: C.t1, paddingRight: hasSpeech ? 40 : 12 }}
                  data-testid="textarea-feedback"
                />
                {hasSpeech && (
                  <button aria-label="Voice feedback"
                    type="button"
                    onClick={toggleVoice}
                    data-testid="button-voice-feedback"
                    style={{
                      position: "absolute", right: 8, top: 8, width: 28, height: 28,
                      background: isListening ? "rgba(239,68,68,0.15)" : "transparent",
                      border: isListening ? "1px solid rgba(239,68,68,0.4)" : "1px solid transparent",
                      borderRadius: "50%", cursor: "pointer",
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                  >
                    <Ic n="activity" sz={14} col={isListening ? "#ef4444" : C.t4}
                      sx={isListening ? { animation: "volt-pulse 1s ease-in-out infinite" } : undefined} />
                  </button>
                )}
              </div>

              <Button
                className="w-full"
                onClick={() => submitMutation.mutate()}
                disabled={submitMutation.isPending || feedbackScore === null}
                data-testid="button-submit-feedback"
              >
                {submitMutation.isPending ? (
                  <><Dots /><span style={{ marginLeft: 6 }}>{caps.ai ? "Getting insights…" : "Saving…"}</span></>
                ) : caps.ai ? (
                  <><Ic n="cpu" sz={16} sx={{ marginRight: 6 }} />Submit & Get AI Insights</>
                ) : (
                  <>Submit</>
                )}
              </Button>
              {feedbackScore === null && (
                <p style={{ color: C.t5, fontSize: 10, textAlign: "center" }}>Select a score above to submit</p>
              )}
            </div>
          )}
        </div>

        {/* Share + Done */}
        <div className="flex flex-col gap-2 pt-2 pb-safe">
          <Button variant="outline" onClick={handleShare} data-testid="button-share-summary">
            <Ic n="menu" sz={16} sx={{ marginRight: 8 }} />
            Share Summary
          </Button>
          <Button onClick={onDone} data-testid="button-done-workout">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
