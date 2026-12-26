/**
 * client/src/pages/cardio.tsx
 *
 * Page: Cardio. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { lbToKg, kgToLb, miToKm } from "@/lib/units";
import {
  Heart, Zap, Timer, ChevronDown, ChevronUp,
  Play, Activity, Target, TrendingUp, Bike, Footprints,
  Waves, ArrowRight, Info, RefreshCw, Settings, FlaskConical,
  Check, ShieldAlert, Flame, Gauge, AlertTriangle
} from "lucide-react";

interface Modality {
  id: string;
  displayName: string;
  metricHints: string[];
}

interface TestMeta {
  id: string;
  name: string;
  modalitySupport: string[];
  inputs: string[];
  recommendedRetestWeeks: number;
}

interface CardioProfile {
  id: number;
  equipment: string[];
  preferredModality: string | null;
  hrMax: number | null;
  hrRest: number | null;
  currentVo2: number | null;
  goalVo2: number | null;
  daysPerWeek: number;
  age: number | null;
  sex: string | null;
  weightLb: number | null;
}

interface TestResult {
  id: number;
  testId: string;
  testName: string;
  estimatedVo2: number | null;
  inputs: Record<string, unknown>;
  recordedAt: string;
  notes: string | null;
}

interface ZoneTarget {
  rpe: { min: number; max: number; cue: string };
  hrMaxPct: { min: number; max: number } | null;
  hrBpmFromHrMax: { min: number; max: number } | null;
  hrBpmFromHrr: { min: number; max: number } | null;
}

interface Zones {
  Z2: ZoneTarget;
  TEMPO: ZoneTarget;
  VO2: ZoneTarget;
}

interface SessionStructure {
  warmupMin: number;
  steadyMin?: number;
  cooldownMin: number;
  intervals?: { reps: number; workMin: number; recoveryMin: number };
}

interface CardioSession {
  type: string;
  title: string;
  modality: string;
  modalityId: string;
  targets: Record<string, ZoneTarget>;
  structure: SessionStructure;
  cues: Record<string, string>;
  metricHints: string[];
  notes: string[];
}

interface WeekPlan {
  week: number;
  deload: boolean;
  sessions: CardioSession[];
  retestSuggestion: string | null;
}

interface CardioPlan {
  id: number;
  plan: WeekPlan[];
  meta: Record<string, unknown>;
  isActive: boolean;
}

// Cardiometabolic flags live on user_profiles. Wired in via /api/profile so
// the cardio engine can apply the 55–75% HRmax cap when prescribing.
interface UserProfileLite {
  id: number;
  hasHypertension: boolean;
  hasType2Diabetes: boolean;
}

interface Prescription {
  modalityId: string;
  modalityDisplay: string;
  targetVo2Pct: number;
  targetVo2: number;
  achievedVo2: number;
  achievedVo2Pct: number;
  speedMph: number | null;
  gradePct: number | null;
  watts: number | null;
  gait: "walk" | "run" | "cycle";
  hrCapBpm: number | null;
  hrFloorBpm: number | null;
  hrTargetBpm: number | null;
  kcalEstimate: number;
  durationMinutes: number;
  capped: boolean;
  capReasons: string[];
  notes: string[];
}

const EQUIPMENT_OPTIONS: { id: string; label: string; icon: typeof Bike }[] = [
  { id: "walkingPad", label: "Walking Pad", icon: Footprints },
  { id: "treadmill", label: "Treadmill", icon: Footprints },
  { id: "outdoorWalkRun", label: "Outdoor", icon: Footprints },
  { id: "bike", label: "Bike", icon: Bike },
  { id: "assaultBike", label: "Air Bike", icon: Bike },
  { id: "rower", label: "Rower", icon: Waves },
  { id: "stairs", label: "Stairs", icon: TrendingUp },
  { id: "stairStepper", label: "Stepper", icon: TrendingUp },
  { id: "elliptical", label: "Elliptical", icon: Activity },
];

function vo2Label(vo2: number | null): string {
  if (!vo2) return "Not tested";
  if (vo2 < 25) return "Very Low";
  if (vo2 < 35) return "Below Average";
  if (vo2 < 42) return "Average";
  if (vo2 < 50) return "Good";
  if (vo2 < 55) return "Excellent";
  return "Elite";
}

function vo2Color(vo2: number | null): string {
  if (!vo2) return "text-muted-foreground";
  if (vo2 < 25) return "text-red-500";
  if (vo2 < 35) return "text-orange-500";
  if (vo2 < 42) return "text-yellow-500";
  if (vo2 < 50) return "text-green-500";
  if (vo2 < 55) return "text-emerald-500";
  return "text-cyan-400";
}

function HeroCard({ profile }: { profile: CardioProfile | null }) {
  const vo2 = profile?.currentVo2 ?? null;
  const goal = profile?.goalVo2 ?? null;
  const progress = vo2 && goal ? Math.min(vo2 / goal, 1) : 0;
  const circumference = 2 * Math.PI * 52;

  return (
    <div className="relative overflow-hidden rounded-2xl bg-[var(--ink-2)] p-6" data-testid="card-cardio-hero">
      <div className="absolute inset-0 bg-[var(--ink-2)] opacity-30" />
      <div className="absolute top-0 right-0 w-48 h-48 bg-[var(--volt)]/5 rounded-full -translate-y-12 translate-x-12" />

      <div className="relative flex items-center gap-6">
        <div className="relative shrink-0">
          <svg width="120" height="120" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
            {vo2 && goal && (
              <circle
                cx="60" cy="60" r="52"
                fill="none"
                stroke="url(#vo2Gradient)"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
                transform="rotate(-90 60 60)"
                className="transition-all duration-1000 ease-out"
              />
            )}
            <defs>
              <linearGradient id="vo2Gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b82f6" />
                <stop offset="100%" stopColor="#06b6d4" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold text-foreground tabular-nums" data-testid="text-hero-vo2">
              {vo2 ? vo2.toFixed(1) : "—"}
            </span>
            <span className="text-[10px] text-[var(--t3)] uppercase tracking-wider">VO2max</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div>
            <Badge
              variant="secondary"
              className={`text-[10px] mb-1.5 ${vo2 ? "bg-white/10 border-white/10 text-foreground" : "bg-white/5 text-[var(--t3)]"}`}
              data-testid="badge-fitness-level"
            >
              {vo2Label(vo2)}
            </Badge>
            <p className="text-foreground text-sm font-medium">
              {vo2 && goal
                ? `${Math.round(progress * 100)}% to goal (${goal})`
                : vo2
                ? "Set a goal to track progress"
                : "Run a test to get started"}
            </p>
          </div>

          <div className="flex gap-4">
            {profile?.hrMax && (
              <div>
                <p className="text-lg font-bold text-foreground tabular-nums" data-testid="text-hero-hrmax">{profile.hrMax}</p>
                <p className="text-[10px] text-[var(--t3)]">HR Max</p>
              </div>
            )}
            {profile?.daysPerWeek && (
              <div>
                <p className="text-lg font-bold text-foreground tabular-nums" data-testid="text-hero-days">{profile.daysPerWeek}</p>
                <p className="text-[10px] text-[var(--t3)]">Days/Wk</p>
              </div>
            )}
            {profile?.hrRest && (
              <div>
                <p className="text-lg font-bold text-foreground tabular-nums" data-testid="text-hero-hrrest">{profile.hrRest}</p>
                <p className="text-[10px] text-[var(--t3)]">HR Rest</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ZoneStrip({ zones, profile }: { zones: Zones | undefined; profile: CardioProfile | null }) {
  if (!zones) return null;

  const hasHRR = !!(profile?.hrMax && profile?.hrRest);

  const zoneConfig = [
    { key: "Z2" as const, label: "Zone 2", color: "from-green-500 to-green-600", textColor: "text-green-500 dark:text-green-400", bgColor: "bg-green-500/10" },
    { key: "TEMPO" as const, label: "Tempo", color: "from-yellow-500 to-amber-500", textColor: "text-yellow-500 dark:text-yellow-400", bgColor: "bg-yellow-500/10" },
    { key: "VO2" as const, label: "VO2max", color: "from-red-500 to-rose-600", textColor: "text-red-500 dark:text-red-400", bgColor: "bg-red-500/10" },
  ];

  return (
    <div className="space-y-3" data-testid="section-zones">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-zones-heading">Training Zones</h2>
        <span className="text-[10px] text-muted-foreground">
          {hasHRR ? "HRR-based" : profile?.hrMax ? "HR Max %" : "RPE only"}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {zoneConfig.map(({ key, label, textColor, bgColor }) => {
          const zone = zones[key];
          const hrZone = zone.hrBpmFromHrr || zone.hrBpmFromHrMax;
          return (
            <Card key={key} className={`${bgColor} border-0`} data-testid={`card-zone-${key}`}>
              <CardContent className="p-3 text-center space-y-1">
                <p className={`text-xs font-bold ${textColor}`} data-testid={`text-zone-label-${key}`}>{label}</p>
                {hrZone ? (
                  <>
                    <p className="text-lg font-bold tabular-nums" data-testid={`text-zone-hr-${key}`}>
                      {hrZone.min}-{hrZone.max}
                    </p>
                    <p className="text-[10px] text-muted-foreground">bpm</p>
                  </>
                ) : (
                  <>
                    <p className="text-lg font-bold tabular-nums" data-testid={`text-zone-rpe-${key}`}>
                      RPE {zone.rpe.min}-{zone.rpe.max}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{zone.rpe.cue}</p>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function SessionCard({ session, dayNumber }: { session: CardioSession; dayNumber: number }) {
  const typeStyles: Record<string, { accent: string; badge: string; dot: string }> = {
    Z2_BASE: { accent: "bg-green-500", badge: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20", dot: "bg-green-500" },
    VO2_HIIT: { accent: "bg-red-500", badge: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20", dot: "bg-red-500" },
    TEMPO: { accent: "bg-yellow-500", badge: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/20", dot: "bg-yellow-500" },
  };

  const style = typeStyles[session.type] || { accent: "bg-muted", badge: "bg-muted", dot: "bg-muted" };

  const totalMin = session.structure.warmupMin
    + (session.structure.steadyMin || 0)
    + session.structure.cooldownMin
    + (session.structure.intervals
      ? session.structure.intervals.reps * (session.structure.intervals.workMin + session.structure.intervals.recoveryMin)
      : 0);

  return (
    <Card className="overflow-hidden" data-testid={`card-session-${dayNumber}`}>
      <div className="flex">
        <div className={`w-1 shrink-0 ${style.accent}`} />
        <CardContent className="p-4 space-y-3 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline" className={`text-[10px] ${style.badge}`} data-testid={`badge-session-type-${dayNumber}`}>
                {session.type === "Z2_BASE" ? "Zone 2" : session.type === "VO2_HIIT" ? "VO2 HIIT" : "Tempo"}
              </Badge>
              <span className="text-[10px] text-muted-foreground">Day {dayNumber}</span>
            </div>
            <p className="text-sm font-semibold" data-testid={`text-session-title-${dayNumber}`}>{session.title}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-lg font-bold tabular-nums">{totalMin}</p>
            <p className="text-[10px] text-muted-foreground">min</p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[10px] text-muted-foreground flex-wrap">
          <span className="flex items-center gap-1">
            <Timer className="h-3 w-3" />
            {session.structure.warmupMin}m warm-up
          </span>
          <span className="text-border">·</span>
          {session.structure.steadyMin ? (
            <>
              <span>{session.structure.steadyMin}m steady</span>
              <span className="text-border">·</span>
            </>
          ) : null}
          {session.structure.intervals ? (
            <>
              <span>{session.structure.intervals.reps}×{session.structure.intervals.workMin}m on / {session.structure.intervals.recoveryMin}m off</span>
              <span className="text-border">·</span>
            </>
          ) : null}
          <span>{session.structure.cooldownMin}m cooldown</span>
        </div>

        {Object.entries(session.cues).length > 0 && (
          <div className="space-y-1 pt-1">
            {Object.entries(session.cues).map(([key, cue]) => (
              <div key={key} className="flex items-start gap-2">
                <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
                <p className="text-[11px] text-muted-foreground" data-testid={`text-cue-${dayNumber}-${key}`}>{cue}</p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
      </div>
    </Card>
  );
}

// ─── Task #271 — ACSM speed/grade prescription widget ───────────────────
// Athlete picks a target intensity (% of VO2max) and duration. The server
// reverses the ACSM walking/running/leg-ergometer equation to a concrete
// speed + grade (or watts), surfaces the HR cap when HTN/T2D flags are
// on, and returns the kcal estimate for the prescribed duration.
function PrescribeWidget({ profile, healthFlags }: {
  profile: CardioProfile | null;
  healthFlags: { hasHypertension: boolean; hasType2Diabetes: boolean };
}) {
  const { toast } = useToast();
  const { distanceUnit } = useUnits();
  const [intensity, setIntensity] = useState<"Z2" | "TEMPO" | "VO2">("Z2");
  const [duration, setDuration] = useState("30");
  const [modalityId, setModalityId] = useState<string>("");
  const [grade, setGrade] = useState<string>("");
  const [result, setResult] = useState<Prescription | null>(null);

  const intensityToPct: Record<string, number> = { Z2: 0.65, TEMPO: 0.78, VO2: 0.90 };

  const supportedModalities: { id: string; label: string }[] = [
    { id: "treadmill", label: "Treadmill" },
    { id: "walkingPad", label: "Walking Pad" },
    { id: "outdoorWalkRun", label: "Outdoor" },
    { id: "bike", label: "Bike" },
    { id: "assaultBike", label: "Air Bike" },
  ];

  const effectiveModality = modalityId
    || (profile?.preferredModality && supportedModalities.find(m => m.id === profile.preferredModality)?.id)
    || "treadmill";

  const prescribeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/cardio/prescribe", {
        targetVo2Pct: intensityToPct[intensity],
        durationMinutes: parseInt(duration) || 30,
        modalityId: effectiveModality,
        preferGradePct: grade ? parseFloat(grade) : null,
      });
      return res.json() as Promise<Prescription>;
    },
    onSuccess: (data) => {
      setResult(data);
    },
    onError: (e: any) => {
      toast({
        title: "Couldn't prescribe",
        description: e?.message || "Make sure you've recorded a VO2max test.",
        variant: "destructive",
      });
    },
  });

  if (!profile) return null;

  const noVo2 = !profile.currentVo2;
  const hasFlags = healthFlags.hasHypertension || healthFlags.hasType2Diabetes;
  const isCycle = effectiveModality === "bike" || effectiveModality === "assaultBike";

  return (
    <div className="space-y-3" data-testid="section-prescribe">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-prescribe-heading">
          Speed / Grade Prescription
        </h2>
        <Badge variant="outline" className="text-[10px]" data-testid="badge-prescribe-source">ACSM</Badge>
      </div>

      {noVo2 && (
        <Card className="border-dashed">
          <CardContent className="p-4 flex items-start gap-2">
            <Info className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground" data-testid="text-prescribe-needs-vo2">
              Run a VO2max test below to unlock specific treadmill speed and grade prescriptions.
            </p>
          </CardContent>
        </Card>
      )}

      {!noVo2 && (
        <Card data-testid="card-prescribe-form">
          <CardContent className="p-4 space-y-4">
            {hasFlags && (
              <div className="flex items-start gap-2 p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg" data-testid="banner-prescribe-cap">
                <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Safety cap active — intensity will be limited to ≤ 75% HRmax for {[
                    healthFlags.hasHypertension && "hypertension",
                    healthFlags.hasType2Diabetes && "type 2 diabetes",
                  ].filter(Boolean).join(" + ")}.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Target Intensity</Label>
              <div className="grid grid-cols-3 gap-1.5">
                {(["Z2", "TEMPO", "VO2"] as const).map(z => (
                  <Button
                    key={z}
                    variant={intensity === z ? "secondary" : "outline"}
                    size="sm"
                    className={intensity === z ? "ring-1 ring-primary/30" : ""}
                    onClick={() => setIntensity(z)}
                    data-testid={`button-prescribe-intensity-${z}`}
                  >
                    {z === "Z2" ? "Zone 2 · 65%" : z === "TEMPO" ? "Tempo · 78%" : "VO2 · 90%"}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Modality</Label>
                <Select value={effectiveModality} onValueChange={setModalityId}>
                  <SelectTrigger aria-label="Type of cardio" className="h-9" data-testid="select-prescribe-modality">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {supportedModalities.map(m => (
                      <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Duration (min)</Label>
                <Input
                  type="number"
                  value={duration}
                  onChange={e => setDuration(e.target.value)}
                  className="h-9"
                  data-testid="input-prescribe-duration"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{isCycle ? "n/a" : "Grade %"}</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={grade}
                  onChange={e => setGrade(e.target.value)}
                  placeholder="auto"
                  disabled={isCycle}
                  className="h-9"
                  data-testid="input-prescribe-grade"
                />
              </div>
            </div>

            <Button
              className="w-full"
              onClick={() => prescribeMutation.mutate()}
              disabled={prescribeMutation.isPending}
              data-testid="button-prescribe"
            >
              {prescribeMutation.isPending ? "Calculating..." : "Get Speed + Grade"}
            </Button>

            {result && (
              <div className="space-y-3 pt-2 border-t border-border" data-testid="card-prescribe-result">
                <div className="grid grid-cols-3 gap-2">
                  {result.speedMph != null ? (
                    <div className="bg-muted/50 rounded-lg p-2.5 text-center">
                      <p className="text-lg font-bold tabular-nums" data-testid="text-prescribe-speed">{(distanceUnit === "km" ? miToKm(result.speedMph) : result.speedMph).toFixed(1)}</p>
                      <p className="text-[10px] text-muted-foreground uppercase">{distanceUnit === "km" ? "kph" : "mph"} {result.gait}</p>
                    </div>
                  ) : (
                    <div className="bg-muted/50 rounded-lg p-2.5 text-center">
                      <p className="text-lg font-bold tabular-nums" data-testid="text-prescribe-watts">{result.watts}</p>
                      <p className="text-[10px] text-muted-foreground uppercase">watts</p>
                    </div>
                  )}
                  {result.gradePct != null && !isCycle && (
                    <div className="bg-muted/50 rounded-lg p-2.5 text-center">
                      <p className="text-lg font-bold tabular-nums" data-testid="text-prescribe-grade">{result.gradePct.toFixed(1)}%</p>
                      <p className="text-[10px] text-muted-foreground uppercase">grade</p>
                    </div>
                  )}
                  <div className="bg-muted/50 rounded-lg p-2.5 text-center">
                    <p className="text-lg font-bold tabular-nums flex items-center justify-center gap-1" data-testid="text-prescribe-kcal">
                      <Flame className="h-3.5 w-3.5 text-orange-500" />{result.kcalEstimate}
                    </p>
                    <p className="text-[10px] text-muted-foreground uppercase">kcal</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-muted/30 rounded-lg p-2 flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs font-semibold tabular-nums" data-testid="text-prescribe-vo2">
                        {result.achievedVo2.toFixed(1)} mL/kg/min
                      </p>
                      <p className="text-[10px] text-muted-foreground">{Math.round(result.achievedVo2Pct * 100)}% VO2max</p>
                    </div>
                  </div>
                  <div className={`${result.hrCapBpm ? "bg-amber-500/10 border-amber-500/20 border" : "bg-muted/30"} rounded-lg p-2 flex items-center gap-2`}>
                    <Heart className={`h-4 w-4 ${result.hrCapBpm ? "text-amber-500" : "text-muted-foreground"}`} />
                    <div>
                      {result.hrCapBpm ? (
                        <>
                          <p className="text-xs font-semibold tabular-nums" data-testid="text-prescribe-hr-cap">
                            ≤ {result.hrCapBpm} bpm cap
                          </p>
                          <p className="text-[10px] text-muted-foreground">target ~{result.hrTargetBpm}</p>
                        </>
                      ) : result.hrTargetBpm ? (
                        <>
                          <p className="text-xs font-semibold tabular-nums" data-testid="text-prescribe-hr-target">
                            ~{result.hrTargetBpm} bpm
                          </p>
                          <p className="text-[10px] text-muted-foreground">target HR</p>
                        </>
                      ) : (
                        <p className="text-[10px] text-muted-foreground">No HRmax set</p>
                      )}
                    </div>
                  </div>
                </div>

                {result.notes.length > 0 && (
                  <ul className="space-y-1">
                    {result.notes.map((n, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-[11px] text-muted-foreground" data-testid={`text-prescribe-note-${i}`}>
                        <Info className="h-3 w-3 shrink-0 mt-0.5" />
                        {n}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PlanSection() {
  const { data: plan, isLoading } = useQuery<CardioPlan | null>({
    queryKey: ["/api/cardio/plan"],
  });
  const { data: profile } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });
  const { toast } = useToast();
  const [expandedWeek, setExpandedWeek] = useState<number | null>(null);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/cardio/generate-plan");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/plan"] });
      toast({ title: "Cardio plan generated" });
    },
    onError: () => {
      toast({ title: "Save your profile first", variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="space-y-4" data-testid="section-plan">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-plan-heading">
          {plan ? "Training Plan" : "Cardio Plan"}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-xs gap-1.5"
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending}
          data-testid="button-generate-plan"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${generateMutation.isPending ? "animate-spin" : ""}`} />
          {plan ? "Regenerate" : "Generate Plan"}
        </Button>
      </div>

      {plan && plan.meta && (
        <div className="flex gap-4 px-1">
          <div>
            <p className="text-xl font-bold tabular-nums" data-testid="text-plan-weeks">{(plan.meta as any).weeks}</p>
            <p className="text-[10px] text-muted-foreground">Weeks</p>
          </div>
          <div>
            <p className="text-xl font-bold tabular-nums" data-testid="text-plan-days">{(plan.meta as any).daysPerWeek}</p>
            <p className="text-[10px] text-muted-foreground">Days/Wk</p>
          </div>
          <div>
            <p className="text-sm font-semibold mt-0.5" data-testid="text-plan-modality">{(plan.meta as any).modality}</p>
            <p className="text-[10px] text-muted-foreground">Modality</p>
          </div>
        </div>
      )}

      {plan && plan.plan && (
        <div className="space-y-2">
          {(Array.isArray(plan.plan) ? plan.plan : Object.values(plan.plan) as WeekPlan[]).map((week: WeekPlan) => {
            const isExpanded = expandedWeek === week.week;
            const sessions = Array.isArray(week.sessions) ? week.sessions : Object.values(week.sessions || {}) as CardioSession[];
            return (
              <div key={week.week} data-testid={`card-week-${week.week}`}>
                <button
                  className="w-full flex items-center justify-between gap-2 py-2.5 px-1 rounded-lg transition-colors"
                  onClick={() => setExpandedWeek(isExpanded ? null : week.week)}
                  data-testid={`button-week-toggle-${week.week}`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-bold" data-testid={`text-week-label-${week.week}`}>
                      Week {week.week}
                    </span>
                    {week.deload && (
                      <Badge variant="secondary" className="text-[10px]" data-testid={`badge-deload-${week.week}`}>Deload</Badge>
                    )}
                    {week.retestSuggestion && (
                      <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20" data-testid={`badge-retest-${week.week}`}>Retest</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{sessions.length} sessions</span>
                    {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="space-y-2 pb-2">
                    {sessions.map((session: CardioSession, idx: number) => (
                      <SessionCard key={idx} session={session} dayNumber={idx + 1} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!plan && (
        <Card className="border-dashed">
          <CardContent className="p-6 text-center space-y-3">
            <Zap className="h-8 w-8 mx-auto text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Generate a personalized cardio plan based on your profile</p>
            <Button
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending}
              data-testid="button-generate-plan-empty"
            >
              {generateMutation.isPending ? "Generating..." : "Generate Plan"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function TestsSection() {
  const { weightUnit, distanceUnit } = useUnits();
  const { data: tests } = useQuery<TestMeta[]>({
    queryKey: ["/api/cardio/tests"],
  });
  const { data: testResults, isLoading: resultsLoading } = useQuery<TestResult[]>({
    queryKey: ["/api/cardio/test-results"],
  });
  const { data: profile } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });

  const { toast } = useToast();
  const [selectedTest, setSelectedTest] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [showHistory, setShowHistory] = useState(false);

  const runTestMutation = useMutation({
    mutationFn: async () => {
      const numericInputs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(inputs)) {
        if (k === "sex") {
          numericInputs[k] = v;
        } else {
          numericInputs[k] = parseFloat(v);
        }
      }
      const res = await apiRequest("POST", "/api/cardio/run-test", {
        testId: selectedTest,
        inputs: numericInputs,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/test-results"] });
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/profile"] });
      if (data.estimatedVo2) {
        toast({ title: `VO2max estimated: ${data.estimatedVo2} ml/kg/min` });
      } else {
        toast({ title: "Test recorded" });
      }
      setSelectedTest(null);
      setInputs({});
    },
    onError: () => {
      toast({ title: "Failed to run test", variant: "destructive" });
    },
  });

  const selectedTestMeta = tests?.find(t => t.id === selectedTest);

  const INPUT_LABELS: Record<string, string> = {
    distance_meters: "Distance (m)",
    time_minutes: "Time (min)",
    hr_end_bpm: "End HR (bpm)",
    hr_15sec_post_bpm: "Post HR (bpm)",
    age: "Age",
    sex: "Sex (M/F)",
    weight_kg_or_lb: `Weight (${weightUnit})`,
  };

  const dist1_5 = distanceUnit === "km" ? "2.4 km" : "1.5 miles";
  const dist1 = distanceUnit === "km" ? "1.6 km" : "1 mile";
  const TEST_INSTRUCTIONS: Record<string, string> = {
    cooper12min: "Warm up 10-15 min easy. Cover as much distance as possible in 12:00 at a hard sustainable effort. Record distance.",
    run1_5mile: `Warm up 10-15 min easy. Run ${dist1_5} as fast as you can sustain. Record total time.`,
    rockport1mileWalk: `Walk ${dist1} as fast as possible without jogging. Record time and heart rate immediately at finish.`,
    queensCollegeStep: "Step up/down for 3 minutes at a steady cadence. Measure HR immediately after and enter BPM.",
  };

  return (
    <div className="space-y-4" data-testid="section-tests">
      <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-tests-heading">Fitness Tests</h2>

      <div className="grid grid-cols-2 gap-2">
        {tests?.map(test => {
          const isSelected = selectedTest === test.id;
          return (
            <Button
              key={test.id}
              variant={isSelected ? "secondary" : "outline"}
              className={`h-auto py-3 flex flex-col items-center gap-1.5 ${isSelected ? "ring-2 ring-primary" : ""}`}
              onClick={() => {
                if (isSelected) {
                  setSelectedTest(null);
                  setInputs({});
                } else {
                  setSelectedTest(test.id);
                  const prefill: Record<string, string> = {};
                  if (test.inputs.includes("age") && profile?.age) prefill.age = String(profile.age);
                  if (test.inputs.includes("sex") && profile?.sex) prefill.sex = profile.sex;
                  if (test.inputs.includes("weight_kg_or_lb") && profile?.weightLb) prefill.weight_kg_or_lb = String(profile.weightLb);
                  setInputs(prefill);
                }
              }}
              data-testid={`button-test-${test.id}`}
            >
              <Play className="h-4 w-4" />
              <span className="text-[11px] leading-tight text-center">{test.name}</span>
            </Button>
          );
        })}
      </div>

      {selectedTest && selectedTestMeta && (
        <Card data-testid="card-test-form">
          <CardContent className="p-4 space-y-4">
            <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
              <Info className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground" data-testid="text-test-instructions">
                {TEST_INSTRUCTIONS[selectedTestMeta.id] || "Complete the test and enter your results below."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {selectedTestMeta.inputs.map(inputKey => (
                <div key={inputKey} className="space-y-1.5">
                  <Label className="text-xs">{INPUT_LABELS[inputKey] || inputKey}</Label>
                  {inputKey === "sex" ? (
                    <Select value={inputs[inputKey] || ""} onValueChange={v => setInputs(prev => ({ ...prev, [inputKey]: v }))}>
                      <SelectTrigger aria-label="Test type" data-testid={`select-test-${inputKey}`}>
                        <SelectValue placeholder="--" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">Male</SelectItem>
                        <SelectItem value="F">Female</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      type="number"
                      value={inputs[inputKey] || ""}
                      onChange={e => setInputs(prev => ({ ...prev, [inputKey]: e.target.value }))}
                      data-testid={`input-test-${inputKey}`}
                    />
                  )}
                </div>
              ))}
            </div>

            <Button
              className="w-full"
              onClick={() => runTestMutation.mutate()}
              disabled={runTestMutation.isPending || selectedTestMeta.inputs.some(k => !inputs[k])}
              data-testid="button-run-test"
            >
              {runTestMutation.isPending ? "Calculating..." : "Calculate VO2max"}
            </Button>
          </CardContent>
        </Card>
      )}

      {!resultsLoading && testResults && testResults.length > 0 && (
        <div>
          <button
            className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors py-1"
            onClick={() => setShowHistory(!showHistory)}
            data-testid="button-toggle-test-history"
          >
            {showHistory ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Test History ({testResults.length})
          </button>

          {showHistory && (
            <div className="space-y-2 mt-2">
              {testResults.map(result => (
                <div key={result.id} className="flex items-center justify-between py-2 px-1 border-b border-border last:border-0" data-testid={`row-test-result-${result.id}`}>
                  <div>
                    <p className="text-sm font-medium" data-testid={`text-result-name-${result.id}`}>{result.testName}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(result.recordedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </p>
                  </div>
                  {result.estimatedVo2 && (
                    <div className="text-right">
                      <p className={`text-lg font-bold tabular-nums ${vo2Color(result.estimatedVo2)}`} data-testid={`text-result-vo2-${result.id}`}>
                        {result.estimatedVo2}
                      </p>
                      <p className="text-[10px] text-muted-foreground">ml/kg/min</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SettingsSection() {
  const { weightUnit } = useUnits();
  const { data: profile, isLoading } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });
  const { data: modalities } = useQuery<Modality[]>({
    queryKey: ["/api/cardio/modalities"],
  });
  const { data: userProfile } = useQuery<UserProfileLite | null>({
    queryKey: ["/api/profile"],
  });

  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);

  const [equipment, setEquipment] = useState<string[]>([]);
  const [preferredModality, setPreferredModality] = useState<string>("");
  const [hrMax, setHrMax] = useState("");
  const [hrRest, setHrRest] = useState("");
  const [currentVo2, setCurrentVo2] = useState("");
  const [goalVo2, setGoalVo2] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState("3");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState("");
  const [weightLb, setWeightLb] = useState("");
  const [hasHypertension, setHasHypertension] = useState(false);
  const [hasType2Diabetes, setHasType2Diabetes] = useState(false);
  // Track whether the user has interacted with the flag toggles since the
  // section mounted. This prevents a delayed `/api/profile` response from
  // overwriting an active edit, while still allowing the flags to hydrate
  // even if `/api/profile` resolves later than `/api/cardio/profile`.
  const [flagsTouched, setFlagsTouched] = useState(false);
  const [initialized, setInitialized] = useState(false);

  if (!initialized && profile && !isLoading) {
    setEquipment(profile.equipment || []);
    setPreferredModality(profile.preferredModality || "");
    setHrMax(profile.hrMax ? String(profile.hrMax) : "");
    setHrRest(profile.hrRest ? String(profile.hrRest) : "");
    setCurrentVo2(profile.currentVo2 ? String(profile.currentVo2) : "");
    setGoalVo2(profile.goalVo2 ? String(profile.goalVo2) : "");
    setDaysPerWeek(String(profile.daysPerWeek || 3));
    setAge(profile.age ? String(profile.age) : "");
    setSex(profile.sex || "");
    setWeightLb(profile.weightLb ? String(weightUnit === "kg" ? lbToKg(profile.weightLb).toFixed(1) : profile.weightLb) : "");
    setInitialized(true);
  }

  if (!initialized && !profile && !isLoading) {
    setInitialized(true);
    setIsOpen(true);
  }

  // Hydrate cardiometabolic flags whenever a fresh /api/profile arrives —
  // independent of `initialized` so the cardio profile load order can't
  // strand the flag state at default `false` (which would silently disable
  // the HTN/T2D HRmax cap on save). Skipped once the user starts editing.
  useEffect(() => {
    if (flagsTouched || !userProfile) return;
    setHasHypertension(!!userProfile.hasHypertension);
    setHasType2Diabetes(!!userProfile.hasType2Diabetes);
  }, [userProfile, flagsTouched]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/cardio/profile", {
        equipment,
        preferredModality: preferredModality || null,
        hrMax: hrMax ? parseInt(hrMax) : null,
        hrRest: hrRest ? parseInt(hrRest) : null,
        currentVo2: currentVo2 ? parseFloat(currentVo2) : null,
        goalVo2: goalVo2 ? parseFloat(goalVo2) : null,
        daysPerWeek: parseInt(daysPerWeek) || 3,
        age: age ? parseInt(age) : null,
        sex: sex || null,
        weightLb: weightLb ? (weightUnit === "kg" ? kgToLb(parseFloat(weightLb)) : parseFloat(weightLb)) : null,
      });
      // Persist cardiometabolic flags via the dedicated PATCH endpoint so
      // we never round-trip the entire user-profile row from cached state
      // (which used to risk silently clobbering server-side flags if the
      // local copy hadn't hydrated yet). The server merges only these two
      // booleans onto the existing profile.
      await apiRequest("PATCH", "/api/profile/health-flags", {
        hasHypertension,
        hasType2Diabetes,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/zones"] });
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      // Allow the next /api/profile response to re-hydrate the flag state
      // — the server is now the source of truth again until the user edits.
      setFlagsTouched(false);
      toast({ title: "Profile saved" });
    },
    onError: () => {
      toast({ title: "Failed to save", variant: "destructive" });
    },
  });

  const toggleEquipment = (id: string) => {
    setEquipment(prev =>
      prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]
    );
  };

  if (isLoading) {
    return <Skeleton className="h-10 w-full" />;
  }

  const hasProfile = !!profile;

  return (
    <div data-testid="section-settings">
      <button
        className="w-full flex items-center justify-between gap-2 py-2"
        onClick={() => setIsOpen(!isOpen)}
        data-testid="button-toggle-settings"
      >
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-bold uppercase tracking-wider">
            {hasProfile ? "Settings" : "Set Up Profile"}
          </span>
        </div>
        {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>

      {isOpen && (
        <div className="space-y-5 pt-3 pb-2">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Equipment</Label>
            <div className="flex flex-wrap gap-1.5">
              {EQUIPMENT_OPTIONS.map((eq) => {
                const selected = equipment.includes(eq.id);
                const EqIcon = eq.icon;
                return (
                  <Button
                    key={eq.id}
                    variant={selected ? "secondary" : "outline"}
                    size="sm"
                    className={`text-xs gap-1.5 ${selected ? "ring-1 ring-primary/30" : ""}`}
                    onClick={() => toggleEquipment(eq.id)}
                    data-testid={`button-equip-${eq.id}`}
                  >
                    <EqIcon className="h-3 w-3" />
                    {eq.label}
                    {selected && <Check className="h-3 w-3" />}
                  </Button>
                );
              })}
            </div>
          </div>

          {equipment.length > 0 && modalities && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Preferred Modality</Label>
              <Select value={preferredModality} onValueChange={setPreferredModality}>
                <SelectTrigger aria-label="Preferred cardio" className="h-9" data-testid="select-preferred-modality">
                  <SelectValue placeholder="Auto-select best option" />
                </SelectTrigger>
                <SelectContent>
                  {modalities
                    .filter(m => equipment.includes(m.id))
                    .map(m => (
                      <SelectItem key={m.id} value={m.id}>{m.displayName}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Max HR</Label>
              <Input type="number" placeholder="e.g. 190" value={hrMax} onChange={e => setHrMax(e.target.value)} className="h-9" data-testid="input-hr-max" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Resting HR</Label>
              <Input type="number" placeholder="e.g. 60" value={hrRest} onChange={e => setHrRest(e.target.value)} className="h-9" data-testid="input-hr-rest" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Current VO2max</Label>
              <Input type="number" placeholder="Run a test" value={currentVo2} onChange={e => setCurrentVo2(e.target.value)} className="h-9" data-testid="input-current-vo2" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Goal VO2max</Label>
              <Input type="number" placeholder="e.g. 50" value={goalVo2} onChange={e => setGoalVo2(e.target.value)} className="h-9" data-testid="input-goal-vo2" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Age</Label>
              <Input type="number" placeholder="30" value={age} onChange={e => setAge(e.target.value)} className="h-9" data-testid="input-age" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Sex</Label>
              <Select value={sex} onValueChange={setSex}>
                <SelectTrigger aria-label="Sex" className="h-9" data-testid="select-sex">
                  <SelectValue placeholder="--" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="M">Male</SelectItem>
                  <SelectItem value="F">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Weight ({weightUnit})</Label>
              <Input type="number" placeholder={weightUnit === "kg" ? "82" : "180"} value={weightLb} onChange={e => setWeightLb(e.target.value)} className="h-9" data-testid="input-weight-lb" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Cardio Days / Week</Label>
            <div className="flex gap-1.5">
              {[3, 4, 5, 6].map(d => (
                <Button
                  key={d}
                  variant={parseInt(daysPerWeek) === d ? "secondary" : "outline"}
                  size="sm"
                  className={`flex-1 ${parseInt(daysPerWeek) === d ? "ring-1 ring-primary/30" : ""}`}
                  onClick={() => setDaysPerWeek(String(d))}
                  data-testid={`button-days-${d}`}
                >
                  {d}
                </Button>
              ))}
            </div>
          </div>

          {/* Task #271 — Cardiometabolic safety flags. Drives the HR cap
              applied by the prescribe endpoint and the 48-hour aerobic-gap
              warning surfaced on the coach schedule. */}
          <div className="space-y-2 pt-1 border-t border-border">
            <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5" />
              Cardiometabolic Conditions
            </Label>
            <p className="text-[10px] text-muted-foreground -mt-1">
              When set, the cardio engine caps prescribed intensity at 75% HRmax for safety.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant={hasHypertension ? "secondary" : "outline"}
                size="sm"
                className={`text-xs gap-1.5 ${hasHypertension ? "ring-1 ring-amber-500/40" : ""}`}
                onClick={() => { setFlagsTouched(true); setHasHypertension(v => !v); }}
                data-testid="button-flag-hypertension"
              >
                Hypertension
                {hasHypertension && <Check className="h-3 w-3" />}
              </Button>
              <Button
                variant={hasType2Diabetes ? "secondary" : "outline"}
                size="sm"
                className={`text-xs gap-1.5 ${hasType2Diabetes ? "ring-1 ring-amber-500/40" : ""}`}
                onClick={() => { setFlagsTouched(true); setHasType2Diabetes(v => !v); }}
                data-testid="button-flag-t2-diabetes"
              >
                Type 2 Diabetes
                {hasType2Diabetes && <Check className="h-3 w-3" />}
              </Button>
            </div>
            {hasType2Diabetes && parseInt(daysPerWeek) < 4 && (
              <p className="text-[10px] text-amber-600 dark:text-amber-400 flex items-start gap-1" data-testid="text-diabetic-gap-warning">
                <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                Fewer than 4 cardio days/week may leave a 48-hour gap that is risky for glycemic control.
              </p>
            )}
          </div>

          <Button
            className="w-full"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || equipment.length === 0}
            data-testid="button-save-profile"
          >
            {saveMutation.isPending ? "Saving..." : "Save Profile"}
          </Button>
        </div>
      )}
    </div>
  );
}

export default function Cardio() {
  const { data: profile, isLoading: profileLoading } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });
  const { data: zones } = useQuery<Zones>({
    queryKey: ["/api/cardio/zones"],
  });
  const { data: userProfile } = useQuery<UserProfileLite | null>({
    queryKey: ["/api/profile"],
  });

  if (profileLoading) {
    return (
      <div className="pb-24 max-w-lg mx-auto p-4 space-y-6">
        <Skeleton className="h-[140px] w-full rounded-2xl" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const healthFlags = {
    hasHypertension: !!userProfile?.hasHypertension,
    hasType2Diabetes: !!userProfile?.hasType2Diabetes,
  };

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-cardio-title">Cardio</h1>
        <p className="text-sm text-muted-foreground">VO2max training & programming</p>
      </div>

      <div className="px-4 space-y-8">
        <HeroCard profile={profile || null} />

        {zones && <ZoneStrip zones={zones} profile={profile || null} />}

        <PrescribeWidget profile={profile || null} healthFlags={healthFlags} />

        <PlanSection />

        <TestsSection />

        <div className="border-t border-border pt-4">
          <SettingsSection />
        </div>
      </div>
    </div>
  );
}
