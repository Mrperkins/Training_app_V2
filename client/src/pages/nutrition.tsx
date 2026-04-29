import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useRef, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Camera, Plus, Trash2, Pencil, ChevronLeft, ChevronRight, Cpu, Check, Leaf,
  Pill, ShieldCheck, Sparkles, ChevronDown, ChevronUp, Activity, AlertTriangle, Baby,
  Flame, TrendingDown, RefreshCw, Dumbbell, FlaskConical,
} from "lucide-react";
import type { UserSupplement } from "@shared/schema";

interface NutritionLog {
  id: number;
  logDate: string;
  foodName: string;
  calories: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  mealType: string | null;
  loggedBy: string;
  source: string;
  createdAt: string;
}

interface UserProfile {
  recommendedCalories: number | null;
  recommendedProteinG: number | null;
  recommendedCarbsG: number | null;
  recommendedFatG: number | null;
}

type EATier = "optimal" | "reduced" | "low_clinical" | "insufficient_data";

interface EAResponse {
  ea: number | null;
  tier: EATier;
  daysCounted: number;
  fatFreeMassKg: number;
  avgIntakeKcal: number;
  avgExerciseKcal: number;
  recommendation: string;
}

interface RecompCycle {
  baseCalories: number;
  proteinG: number;
  trainingDayCalories: number;
  restDayCalories: number;
  trainingDayCarbsG: number;
  restDayCarbsG: number;
  trainingDayFatG: number;
  restDayFatG: number;
  rationale: string;
  weekPlan: { dayIndex: number; isTrainingDay: boolean; calories: number; carbsG: number; fatG: number; proteinG: number }[];
  // Task #276 — surfaces which protein anchor is in play so the athlete
  // sees why their protein number is what it is. The reason string
  // indicates whether the BW cap (1.4 g/lb) was applied on top of the LBM
  // anchor.
  proteinAnchor?: "bodyweight" | "lbm";
  proteinAnchorReason?: string;
}

interface PostpartumPlan {
  bmr: number;
  floorCalories: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  lactationKcalAdd: number;
  notes: string;
}

interface FatLossPlan {
  bmr: number;
  tdee: number;
  // Task #344 — surfaced so the UI can show "Powered by your measured RMR"
  // when a recent lab RMR is anchoring the plan instead of a Mifflin estimate.
  bmrSource?: "measured" | "mifflin_st_jeor";
  // Deficit the athlete chose (positive integer kcal/day, before clamp).
  deficitKcal: number;
  // Deficit actually applied after the 1200 kcal/day floor — can be smaller
  // than `deficitKcal` for very light athletes whose TDEE − chosen-deficit
  // would drop below the floor.
  appliedDeficitKcal: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  // Negative for fat loss (lb/wk lost). Derived from appliedDeficitKcal.
  projectedWeeklyChangeLb: number;
  withinRecommendedBand: boolean;
  targetWeightLb: number | null;
  // ISO timestamp of the last (re)calibration. Null when the athlete has
  // a recommendedCalories baseline from a pre-Task-274 onboarding flow.
  lastRecalibrationAt: string | null;
  recommendedDeficitMinKcal: number;
  recommendedDeficitMaxKcal: number;
  recalibrationIntervalDays: number;
  weeklyTrainingMix: { resistanceSessions: number; cardioSessions: number; rationale: string };
}

interface NutritionTargets {
  mode: "standard" | "recomp" | "postpartum_lactating";
  configured: boolean;
  reason?: string;
  trainingDayPattern?: boolean[];
  lactationStage?: "exclusive" | "partial" | "weaning";
  // Task #276 — surfaced on Recomp responses so the LBM-anchor toggle in the
  // RecompCycleCard reflects current state.
  useLbmAnchorProtein?: boolean;
  fatFreeMassLb?: number | null;
  standard?: { calories: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null };
  recomp?: RecompCycle;
  postpartum?: PostpartumPlan;
  // Task #274 — present whenever the athlete is on the Fat Loss pathway
  // (or has goalType/goalSubType=lose_fat). Layered on top of the standard
  // payload — coach-configured nutrition modes still take precedence for
  // the daily macro display.
  fatLoss?: FatLossPlan | null;
  // Task #276 — RED-S triage. Present only when the athlete's rolling 7-day
  // EA falls into the clinical low band (<30 kcal/kg FFM/day). On Recomp
  // pathway the response also carries a `volumeCap` block describing the
  // 25% weekly resistance volume cap auto-applied by the engine.
  lowEnergyAvailability?: {
    tier: string;
    ea: number | null;
    recommendation: string;
    volumeCap: { pct: number; reason: string; appliesUntilEaRecovers: true } | null;
  } | null;
}

interface ClientNotification {
  id: number;
  userId: string;
  type: string;
  message: string;
  link: string | null;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

interface QuickAddItem {
  foodName: string;
  calories: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  mealType: string;
  count: number;
}

interface SupplementWithStatus extends UserSupplement {
  takenToday: boolean;
}

interface PhotoAnalysisResult {
  foodName: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  context: string;
}

const MEAL_ORDER = ["Breakfast", "Lunch", "Dinner", "Snack"];

function getTodayStr() { return new Date().toISOString().split("T")[0]; }
function shiftDate(s: string, d: number) {
  const dt = new Date(s + "T00:00:00"); dt.setDate(dt.getDate() + d);
  return dt.toISOString().split("T")[0];
}
function fileToBase64(file: File): Promise<{ base64: string; mediaType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const [meta, b64] = result.split(",");
      const mt = /data:([^;]+)/.exec(meta)?.[1] || "image/jpeg";
      resolve({ base64: b64, mediaType: mt });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function eaTierColor(t: EATier): string {
  if (t === "optimal") return "hsl(142,76%,45%)";
  if (t === "reduced") return "hsl(38,92%,55%)";
  if (t === "low_clinical") return "hsl(0,84%,60%)";
  return "hsl(220,9%,55%)";
}
function eaTierLabel(t: EATier): string {
  if (t === "optimal") return "Optimal";
  if (t === "reduced") return "Reduced";
  if (t === "low_clinical") return "Low EA";
  return "Insufficient data";
}

function EAGauge({ data }: { data: EAResponse }) {
  const ea = data.ea ?? 0;
  // Gauge shows 10 → 60 kcal/kg FFM/day. Tier bands: <30 red, 30-45 amber, ≥45 green.
  const min = 10, max = 60;
  const pct = data.ea == null ? 0 : Math.max(0, Math.min(100, ((ea - min) / (max - min)) * 100));
  const color = eaTierColor(data.tier);
  return (
    <div className="rounded-xl border bg-card p-4" data-testid="card-ea-gauge">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4" style={{ color }} />
          <span className="text-sm font-semibold">Energy Availability</span>
          <Badge variant="outline" className="text-[9px]" data-testid="badge-ea-tier" style={{ borderColor: `${color}66`, color }}>
            {eaTierLabel(data.tier)}
          </Badge>
        </div>
        <span className="text-[10px] text-muted-foreground">7-day avg</span>
      </div>
      <div className="mb-2 flex items-baseline gap-2">
        <span className="font-bebas text-4xl leading-none" style={{ color }} data-testid="text-ea-value">
          {data.ea == null ? "—" : data.ea.toFixed(1)}
        </span>
        <span className="text-[11px] text-muted-foreground">kcal / kg FFM / day</span>
      </div>
      {/* Tier band track with marker */}
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/40">
        <div className="absolute inset-y-0 left-0" style={{ width: `${((30 - min) / (max - min)) * 100}%`, backgroundColor: "hsl(0,84%,60%)", opacity: 0.25 }} />
        <div className="absolute inset-y-0" style={{ left: `${((30 - min) / (max - min)) * 100}%`, width: `${((45 - 30) / (max - min)) * 100}%`, backgroundColor: "hsl(38,92%,55%)", opacity: 0.25 }} />
        <div className="absolute inset-y-0" style={{ left: `${((45 - min) / (max - min)) * 100}%`, right: 0, backgroundColor: "hsl(142,76%,45%)", opacity: 0.25 }} />
        {data.ea != null && (
          <div className="absolute top-0 h-full w-1 rounded-full" style={{ left: `calc(${pct}% - 2px)`, backgroundColor: color }} data-testid="marker-ea" />
        )}
      </div>
      <div className="mt-1 flex justify-between text-[9px] text-muted-foreground">
        <span>{min}</span><span>30</span><span>45</span><span>{max}</span>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground" data-testid="text-ea-recommendation">
        {data.recommendation}
      </p>
      {data.ea != null && (
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[10px] text-muted-foreground">
          <div data-testid="text-ea-intake"><span className="font-semibold text-foreground">{data.avgIntakeKcal}</span> intake</div>
          <div data-testid="text-ea-exercise"><span className="font-semibold text-foreground">{data.avgExerciseKcal}</span> exercise</div>
          <div data-testid="text-ea-ffm"><span className="font-semibold text-foreground">{data.fatFreeMassKg}</span> kg FFM</div>
        </div>
      )}
    </div>
  );
}

function LowEABanner({ recommendation }: { recommendation: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[hsl(0,84%,60%)]/40 bg-[hsl(0,84%,60%)]/10 p-3" data-testid="banner-low-ea">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[hsl(0,84%,60%)]" />
      <div>
        <div className="text-sm font-semibold text-[hsl(0,84%,60%)]">Clinical Low Energy Availability</div>
        <p className="mt-1 text-xs leading-relaxed text-foreground/85">{recommendation}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          RED-S risk: chronic LEA can suppress sex hormones, bone mineral density, immune function, and training adaptation. Speak with your coach before further restriction.
        </p>
      </div>
    </div>
  );
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function RecompCycleCard({ data }: { data: RecompCycle }) {
  const anchor = data.proteinAnchor ?? "bodyweight";
  const anchorLabel = anchor === "lbm" ? "LBM-anchored protein" : "BW-anchored protein";
  return (
    <div className="rounded-xl border bg-card p-4" data-testid="card-recomp-cycle">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[hsl(73,100%,50%)]" />
          <span className="text-sm font-semibold">Recomp Carb Cycling</span>
        </div>
        <Badge variant="outline" className="border-[hsl(73,100%,50%)]/40 text-[9px] text-[hsl(73,100%,50%)]">
          {data.baseCalories} kcal base
        </Badge>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Badge
          variant="outline"
          className="border-[hsl(73,100%,50%)]/40 text-[9px] uppercase tracking-wider text-[hsl(73,100%,50%)]"
          data-testid="badge-protein-anchor"
        >
          {anchorLabel}
        </Badge>
        {data.proteinAnchorReason && (
          <span className="text-[10px] text-muted-foreground" data-testid="text-protein-anchor-reason">
            {data.proteinAnchorReason}
          </span>
        )}
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/5 p-3" data-testid="card-train-day">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(73,100%,50%)]">Training day</div>
          <div className="mt-1 font-bebas text-2xl leading-none">{data.trainingDayCalories}<span className="ml-1 text-[10px] text-muted-foreground">kcal</span></div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {data.proteinG}p · <span className="text-foreground">{data.trainingDayCarbsG}c</span> · {data.trainingDayFatG}f
          </div>
        </div>
        <div className="rounded-lg border bg-muted/20 p-3" data-testid="card-rest-day">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Rest day</div>
          <div className="mt-1 font-bebas text-2xl leading-none">{data.restDayCalories}<span className="ml-1 text-[10px] text-muted-foreground">kcal</span></div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {data.proteinG}p · <span className="text-foreground">{data.restDayCarbsG}c</span> · {data.restDayFatG}f
          </div>
        </div>
      </div>
      <div className="mb-2 flex items-center gap-1">
        {data.weekPlan.map((d, i) => (
          <div
            key={i}
            className={`flex-1 rounded text-center py-1 text-[10px] font-medium ${d.isTrainingDay ? "bg-[hsl(73,100%,50%)]/20 text-foreground" : "bg-muted/30 text-muted-foreground"}`}
            data-testid={`day-${i}`}
            title={`${DAY_NAMES[i]}: ${d.calories} kcal · ${d.carbsG}c`}
          >
            {DAY_NAMES[i]}
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{data.rationale}</p>
    </div>
  );
}

function PostpartumCard({ data, stage }: { data: PostpartumPlan; stage?: string }) {
  return (
    <div className="rounded-xl border border-[hsl(330,75%,65%)]/40 bg-[hsl(330,75%,65%)]/5 p-4" data-testid="card-postpartum">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Baby className="h-4 w-4 text-[hsl(330,75%,65%)]" />
          <span className="text-sm font-semibold">Postpartum / Lactating Mode</span>
        </div>
        <Badge variant="outline" className="border-[hsl(330,75%,65%)]/40 text-[9px] capitalize text-[hsl(330,75%,65%)]" data-testid="badge-lactation-stage">
          {stage ?? "exclusive"}
        </Badge>
      </div>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <div className="rounded-lg border bg-card/50 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Daily target</div>
          <div className="mt-1 font-bebas text-2xl leading-none" data-testid="text-pp-calories">{data.calories}<span className="ml-1 text-[10px] text-muted-foreground">kcal</span></div>
          <div className="mt-1 text-[11px] text-muted-foreground">{data.proteinG}p · {data.carbsG}c · {data.fatG}f</div>
        </div>
        <div className="rounded-lg border border-[hsl(0,84%,60%)]/40 bg-[hsl(0,84%,60%)]/5 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(0,84%,60%)]">Floor — do not go below</div>
          <div className="mt-1 font-bebas text-2xl leading-none text-[hsl(0,84%,60%)]" data-testid="text-pp-floor">{data.floorCalories}<span className="ml-1 text-[10px] text-muted-foreground">kcal</span></div>
          <div className="mt-1 text-[11px] text-muted-foreground">+{data.lactationKcalAdd} lactation</div>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground" data-testid="text-pp-notes">{data.notes}</p>
    </div>
  );
}

// Task #274 — Fat Loss athlete card. Surfaces the chosen deficit, projected
// weekly weight change, last recalibration date, and the resistance-vs-cardio
// weekly mix the athlete should aim for to protect lean tissue. Pure
// presentational — all numbers come straight from /api/nutrition/targets.fatLoss
// so the engine stays the single source of truth.
function FatLossPathwayCard({ data }: { data: FatLossPlan }) {
  const lossPerWeek = Math.abs(data.projectedWeeklyChangeLb);
  const lastUpdatedLabel = data.lastRecalibrationAt
    ? new Date(data.lastRecalibrationAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : null;
  // Show the *chosen* deficit prominently per spec #1 ("chosen deficit
  // visible"). When the 1200 kcal/day floor reduces it, surface the applied
  // deficit as a secondary callout so the athlete understands why their
  // actual rate is slower than the chosen pace would predict.
  const wasClamped = data.appliedDeficitKcal < data.deficitKcal;
  return (
    <div className="rounded-xl border border-[hsl(28,90%,55%)]/40 bg-[hsl(28,90%,55%)]/5 p-4" data-testid="card-fat-loss">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-[hsl(28,90%,55%)]" />
          <span className="text-sm font-semibold">Fat Loss Plan</span>
        </div>
        <Badge
          variant="outline"
          className="border-[hsl(28,90%,55%)]/40 text-[9px] text-[hsl(28,90%,55%)]"
          data-testid="badge-fat-loss-deficit"
        >
          −{data.deficitKcal} kcal/day chosen
        </Badge>
      </div>
      {wasClamped && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[hsl(0,84%,60%)]/40 bg-[hsl(0,84%,60%)]/5 p-2" data-testid="banner-fat-loss-floor">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(0,84%,60%)]" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Your chosen −{data.deficitKcal} kcal/day deficit was reduced to −{data.appliedDeficitKcal} kcal/day to keep
            calories above the 1,200 kcal/day floor.
          </p>
        </div>
      )}

      {/* Task #344 — when a recent lab RMR is anchoring the plan, show it
          explicitly so the athlete knows their measured rate (not a Mifflin
          estimate) is driving today's calorie target. */}
      {data.bmrSource === "measured" && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[hsl(73,100%,50%)]/40 bg-[hsl(73,100%,50%)]/5 p-2" data-testid="banner-bmr-source-measured">
          <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(73,100%,50%)]" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Powered by your measured RMR.</span>{" "}
            Your daily calories anchor on your most recent lab metabolic test instead of a generic Mifflin estimate.
          </p>
        </div>
      )}

      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border bg-card/50 p-3" data-testid="card-fat-loss-target">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Daily target</div>
          <div className="mt-1 font-bebas text-2xl leading-none" data-testid="text-fat-loss-calories">
            {data.calories}
            <span className="ml-1 text-[10px] text-muted-foreground">kcal</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground" data-testid="text-fat-loss-bmr-line">
            TDEE {data.tdee}
            {data.bmrSource === "measured" && (
              <span className="ml-1 text-[hsl(73,100%,50%)]" data-testid="text-fat-loss-bmr-source">(measured RMR)</span>
            )}
            {" · "}{data.proteinG}p · {data.carbsG}c · {data.fatG}f
          </div>
        </div>
        <div className="rounded-lg border border-[hsl(28,90%,55%)]/30 bg-[hsl(28,90%,55%)]/10 p-3" data-testid="card-fat-loss-projected">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[hsl(28,90%,55%)]">
            <TrendingDown className="h-3 w-3" /> Projected
          </div>
          <div className="mt-1 font-bebas text-2xl leading-none text-[hsl(28,90%,55%)]" data-testid="text-fat-loss-projected">
            ~{lossPerWeek.toFixed(1)}<span className="ml-1 text-[10px] text-muted-foreground">lb/wk</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">at the current deficit</div>
        </div>
      </div>

      {!data.withinRecommendedBand && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[hsl(45,100%,50%)]/40 bg-[hsl(45,100%,50%)]/5 p-2" data-testid="banner-fat-loss-band">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(45,100%,50%)]" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Sustainable Fat Loss deficits sit between {data.recommendedDeficitMinKcal}–{data.recommendedDeficitMaxKcal} kcal/day.
            Outside this band, lean-mass loss accelerates and adherence drops.
          </p>
        </div>
      )}

      <div className="mb-2 flex items-start gap-2 rounded-lg border bg-card/40 p-2" data-testid="row-fat-loss-resistance-mix">
        <Dumbbell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(73,100%,50%)]" />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">
            {data.weeklyTrainingMix.resistanceSessions} resistance / {data.weeklyTrainingMix.cardioSessions} cardio sessions per week.
          </span>{" "}
          {data.weeklyTrainingMix.rationale}
        </p>
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground" data-testid="row-fat-loss-recalibration">
        <div className="flex items-center gap-1.5">
          <RefreshCw className="h-3 w-3" />
          <span>
            {lastUpdatedLabel
              ? `Last updated ${lastUpdatedLabel}`
              : "Not yet calibrated"}
          </span>
        </div>
        <span>
          Auto-recalibrates every {data.recalibrationIntervalDays} days
        </span>
      </div>
    </div>
  );
}

function MacroRing({ label, cur, target, color, testId }: {
  label: string; cur: number; target: number; color: string; testId: string;
}) {
  const pct = target > 0 ? Math.min(100, (cur / target) * 100) : 0;
  return (
    <div className="flex-1 rounded-xl border bg-card p-3" data-testid={testId}>
      <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mb-2 flex items-baseline gap-1">
        <span className="font-bebas text-2xl leading-none" style={{ color }} data-testid={`${testId}-current`}>{Math.round(cur)}</span>
        <span className="text-[11px] text-muted-foreground">/ {target}{label === "Calories" ? "" : "g"}</span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-muted/40">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

export default function NutritionPage() {
  const { toast } = useToast();
  const [selectedDate, setSelectedDate] = useState(getTodayStr());
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [photoResult, setPhotoResult] = useState<PhotoAnalysisResult | null>(null);
  const [photoMealType, setPhotoMealType] = useState("Lunch");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [foodName, setFoodName] = useState("");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  const [mealType, setMealType] = useState("Breakfast");

  const [suppOpen, setSuppOpen] = useState(false);
  const [editingSupp, setEditingSupp] = useState<SupplementWithStatus | null>(null);
  const [suppName, setSuppName] = useState("");
  const [suppDose, setSuppDose] = useState("");
  const [suppTiming, setSuppTiming] = useState("");
  const [suppSchedule, setSuppSchedule] = useState("Daily");
  const [suppExpanded, setSuppExpanded] = useState(true);

  const { data: logs, isLoading: logsLoading } = useQuery<NutritionLog[]>({
    queryKey: ["/api/nutrition-logs", selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/nutrition-logs?date=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
  });
  const { data: profile } = useQuery<UserProfile>({ queryKey: ["/api/user-profile"] });
  const { data: quickAdd } = useQuery<{ bucket: string; items: QuickAddItem[] }>({
    queryKey: ["/api/nutrition/quick-add"],
  });
  const { data: targets } = useQuery<NutritionTargets>({ queryKey: ["/api/nutrition/targets"] });
  const { data: ea } = useQuery<EAResponse>({ queryKey: ["/api/nutrition/energy-availability"] });
  // Task #274 — surface a toast/banner the first time the athlete sees an
  // unread fat_loss_recalibration notification (server pushes one when the
  // every-2-weeks dynamic-TDEE recompute changes their calorie target).
  const { data: clientNotifs } = useQuery<ClientNotification[]>({
    queryKey: ["/api/notifications"],
  });
  const markNotifReadMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/notifications/${id}/read`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });
  useEffect(() => {
    if (!clientNotifs) return;
    const unreadRecal = clientNotifs.find(
      (n) => n.type === "fat_loss_recalibration" && !n.readAt,
    );
    if (!unreadRecal) return;
    toast({
      title: "Fat Loss target recalibrated",
      description: unreadRecal.message,
    });
    markNotifReadMutation.mutate(unreadRecal.id);
    // Intentionally exclude the mutation from deps — it's stable enough and
    // we want this to fire once per fresh notification, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientNotifs]);
  const { data: supplements, isLoading: suppLoading } = useQuery<SupplementWithStatus[]>({
    queryKey: ["/api/supplements"],
  });

  const addLogMutation = useMutation({
    mutationFn: async (payload: Partial<NutritionLog> & { logDate: string; foodName: string; calories: number; mealType: string; source: string }) => {
      await apiRequest("POST", "/api/nutrition-logs", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/quick-add"] });
    },
    onError: () => toast({ title: "Failed to add meal", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/nutrition-logs/${id}`); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] }),
  });

  const addSupplementMutation = useMutation({
    mutationFn: async () => {
      const body = { name: suppName, dose: suppDose, schedule: suppSchedule, timing: suppTiming, isActive: true };
      if (editingSupp) {
        await apiRequest("PATCH", `/api/supplements/${editingSupp.id}`, body);
      } else {
        await apiRequest("POST", "/api/supplements", body);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
      const wasEdit = !!editingSupp;
      setEditingSupp(null);
      setSuppName(""); setSuppDose(""); setSuppTiming(""); setSuppSchedule("Daily"); setSuppOpen(false);
      toast({ title: wasEdit ? "Supplement updated" : "Supplement added" });
    },
    onError: () => toast({ title: "Failed to save supplement", variant: "destructive" }),
  });

  function openEditSupplement(s: SupplementWithStatus) {
    setEditingSupp(s);
    setSuppName(s.name);
    setSuppDose(s.dose ?? "");
    setSuppTiming(s.timing ?? "");
    setSuppSchedule(s.schedule ?? "Daily");
    setSuppOpen(true);
  }
  function openAddSupplement() {
    setEditingSupp(null);
    setSuppName(""); setSuppDose(""); setSuppTiming(""); setSuppSchedule("Daily");
    setSuppOpen(true);
  }

  const logSupplementMutation = useMutation({
    mutationFn: async (id: number) => { await apiRequest("POST", `/api/supplements/${id}/log`); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/supplements"] }),
  });

  const deleteSupplementMutation = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/supplements/${id}`); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/supplements"] }),
  });

  const handlePhotoSelect = async (file: File) => {
    setPhotoFile(file);
    setPhotoResult(null);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const analyzePhoto = async () => {
    if (!photoFile) return;
    setAnalyzing(true);
    try {
      const { base64, mediaType } = await fileToBase64(photoFile);
      const res = await apiRequest("POST", "/api/nutrition/photo-analyze", {
        imageBase64: base64,
        mediaType: ["image/jpeg", "image/png", "image/webp"].includes(mediaType) ? mediaType : "image/jpeg",
      });
      const data = (await res.json()) as PhotoAnalysisResult;
      setPhotoResult(data);
    } catch (e) {
      toast({ title: "Analysis failed", description: e instanceof Error ? e.message : "Try again", variant: "destructive" });
    } finally {
      setAnalyzing(false);
    }
  };

  const confirmPhotoLog = () => {
    if (!photoResult) return;
    addLogMutation.mutate({
      logDate: selectedDate,
      foodName: photoResult.foodName,
      calories: photoResult.calories,
      proteinG: photoResult.proteinG,
      carbsG: photoResult.carbsG,
      fatG: photoResult.fatG,
      mealType: photoMealType,
      source: "photo",
    }, {
      onSuccess: () => {
        toast({ title: "Meal logged from photo" });
        setPhotoOpen(false); setPhotoFile(null); setPhotoPreview(null); setPhotoResult(null);
      },
    });
  };

  const handleQuickAdd = (item: QuickAddItem) => {
    addLogMutation.mutate({
      logDate: selectedDate,
      foodName: item.foodName,
      calories: item.calories,
      proteinG: item.proteinG,
      carbsG: item.carbsG,
      fatG: item.fatG,
      mealType: item.mealType,
      source: "quick-add",
    }, {
      onSuccess: () => toast({ title: `${item.foodName} added` }),
    });
  };

  const handleManualSubmit = () => {
    if (!foodName.trim() || !calories) {
      toast({ title: "Name and calories required", variant: "destructive" });
      return;
    }
    addLogMutation.mutate({
      logDate: selectedDate,
      foodName,
      calories: parseInt(calories),
      proteinG: proteinG ? parseFloat(proteinG) : null,
      carbsG: carbsG ? parseFloat(carbsG) : null,
      fatG: fatG ? parseFloat(fatG) : null,
      mealType,
      source: "manual",
    }, {
      onSuccess: () => {
        toast({ title: `${foodName} logged` });
        setFoodName(""); setCalories(""); setProteinG(""); setCarbsG(""); setFatG("");
        setManualOpen(false);
      },
    });
  };

  const totals = (logs ?? []).reduce(
    (a, l) => ({
      cal: a.cal + l.calories,
      p: a.p + (l.proteinG ?? 0),
      c: a.c + (l.carbsG ?? 0),
      f: a.f + (l.fatG ?? 0),
    }),
    { cal: 0, p: 0, c: 0, f: 0 },
  );
  // Compute display targets — in recomp mode, macros & calories are pulled
  // from the active day type (today). In postpartum mode, we use the
  // postpartum daily target. Otherwise fall back to the persisted onboarding
  // recommendations from the profile.
  let targetCal = profile?.recommendedCalories ?? 2000;
  let targetP   = profile?.recommendedProteinG ?? 165;
  let targetC   = profile?.recommendedCarbsG ?? 250;
  let targetF   = profile?.recommendedFatG ?? 75;
  let dayTypeLabel: string | null = null;
  if (targets?.mode === "recomp" && targets.recomp) {
    // Map JS getDay() (Sun=0..Sat=6) to our Mon=0..Sun=6 array index.
    const today = new Date(selectedDate + "T00:00:00").getDay();
    const idx = (today + 6) % 7;
    const dayPlan = targets.recomp.weekPlan[idx];
    if (dayPlan) {
      targetCal = dayPlan.calories;
      targetP = dayPlan.proteinG;
      targetC = dayPlan.carbsG;
      targetF = dayPlan.fatG;
      dayTypeLabel = dayPlan.isTrainingDay ? "Training day" : "Rest day";
    }
  } else if (targets?.mode === "postpartum_lactating" && targets.postpartum) {
    targetCal = targets.postpartum.calories;
    targetP = targets.postpartum.proteinG;
    targetC = targets.postpartum.carbsG;
    targetF = targets.postpartum.fatG;
  }

  const grouped: Record<string, NutritionLog[]> = {};
  for (const meal of MEAL_ORDER) {
    const items = (logs ?? []).filter(l => l.mealType === meal);
    if (items.length) grouped[meal] = items;
  }
  const other = (logs ?? []).filter(l => !l.mealType || !MEAL_ORDER.includes(l.mealType));
  if (other.length) grouped["Other"] = other;

  return (
    <div className="container mx-auto max-w-2xl space-y-4 p-4 pb-32">
      {/* Header */}
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Nutrition</div>
        <h1 className="font-bebas text-4xl leading-none tracking-wide" data-testid="text-page-title">
          FUEL <span className="text-[hsl(73,100%,50%)]">DASHBOARD</span>
        </h1>
      </div>

      {/* Date nav */}
      <div className="flex items-center justify-between rounded-xl border bg-card px-3 py-2">
        <Button variant="ghost" size="icon" onClick={() => setSelectedDate(shiftDate(selectedDate, -1))} data-testid="button-prev-day">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-sm font-medium" data-testid="text-selected-date">
          {new Date(selectedDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
        </div>
        <Button variant="ghost" size="icon" onClick={() => setSelectedDate(shiftDate(selectedDate, 1))} data-testid="button-next-day">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* Macro rings */}
      <div className="flex gap-2">
        <MacroRing label="Protein" cur={totals.p} target={targetP} color="hsl(73,100%,50%)" testId="macro-protein" />
        <MacroRing label="Carbs" cur={totals.c} target={targetC} color="hsl(217,91%,60%)" testId="macro-carbs" />
        <MacroRing label="Fat" cur={totals.f} target={targetF} color="hsl(38,92%,55%)" testId="macro-fat" />
      </div>
      <div className="rounded-xl border bg-card p-3">
        <div className="mb-1 flex items-baseline justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Calories</span>
            {dayTypeLabel && (
              <Badge variant="outline" className="border-[hsl(73,100%,50%)]/40 text-[9px] text-[hsl(73,100%,50%)]" data-testid="badge-day-type">
                {dayTypeLabel}
              </Badge>
            )}
          </div>
          <span className="text-xs text-muted-foreground" data-testid="text-calorie-summary">{Math.round(totals.cal)} / {targetCal}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
          <div className="h-full rounded-full bg-[hsl(73,100%,50%)]" style={{ width: `${Math.min(100, (totals.cal / targetCal) * 100)}%` }} />
        </div>
      </div>

      {/* Task #265: LEA banner — surfaces above the fold when a coach review is needed */}
      {ea?.tier === "low_clinical" && <LowEABanner recommendation={ea.recommendation} />}

      {/* Task #276 — Recomp pathway volume-cap banner. Shown only when EA is
          in the clinical Low band AND the athlete is on Recomp. Surfaced
          above the pathway card so the cap is the first thing they see. */}
      {targets?.lowEnergyAvailability?.volumeCap && (
        <div
          className="flex items-start gap-3 rounded-2xl border p-4"
          style={{ borderColor: "hsl(0 84% 60% / 0.5)", background: "hsl(0 84% 60% / 0.05)" }}
          data-testid="banner-recomp-volume-cap"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" style={{ color: "hsl(0 84% 60%)" }} strokeWidth={1.8} />
          <div className="text-[12px] leading-relaxed">
            <div className="mb-0.5 font-semibold" style={{ color: "hsl(0 84% 60%)" }} data-testid="text-volume-cap-headline">
              Weekly volume capped {targets.lowEnergyAvailability.volumeCap.pct}% — Low Energy Availability
            </div>
            <div className="text-muted-foreground" data-testid="text-volume-cap-reason">
              {targets.lowEnergyAvailability.volumeCap.reason}
            </div>
          </div>
        </div>
      )}

      {/* Task #265: pathway-specific target cards */}
      {targets?.mode === "recomp" && targets.recomp && <RecompCycleCard data={targets.recomp} />}
      {targets?.mode === "postpartum_lactating" && targets.postpartum && (
        <PostpartumCard data={targets.postpartum} stage={targets.lactationStage} />
      )}
      {/* Task #274: Fat Loss athlete card. Layered alongside other pathway
          cards because the engine returns it whenever the athlete is on
          the Fat Loss pathway, regardless of which nutrition mode the
          coach has configured. */}
      {targets?.fatLoss && <FatLossPathwayCard data={targets.fatLoss} />}
      {/* Task #265: surface configuration gaps so athletes know why pathway targets are missing */}
      {targets && targets.mode !== "standard" && targets.configured === false && targets.reason && (
        <div
          className="flex items-start gap-3 rounded-2xl border bg-card p-4"
          style={{ borderColor: "hsl(45 100% 50% / 0.4)" }}
          data-testid="banner-targets-not-configured"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" style={{ color: "hsl(45 100% 50%)" }} strokeWidth={1.8} />
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "hsl(45 100% 50%)" }}>
              {targets.mode === "recomp" ? "Recomp targets unavailable" : "Postpartum targets unavailable"}
            </p>
            <p className="text-sm text-muted-foreground" data-testid="text-targets-reason">{targets.reason}</p>
          </div>
        </div>
      )}

      {/* Task #265: Energy Availability gauge */}
      {ea && <EAGauge data={ea} />}

      {/* Photo log CTA */}
      <button
        type="button"
        onClick={() => setPhotoOpen(true)}
        className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed bg-card p-5 transition hover:border-[hsl(73,100%,50%)]/50 hover-elevate active-elevate-2"
        data-testid="button-open-photo"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/10">
          <Camera className="h-5 w-5 text-[hsl(73,100%,50%)]" />
        </div>
        <div className="text-left">
          <div className="text-sm font-semibold">Log a meal</div>
          <div className="text-xs text-muted-foreground">Snap a photo — AI estimates macros instantly</div>
        </div>
      </button>

      {/* Quick-add tiles */}
      {quickAdd && quickAdd.items.length > 0 && (
        <div>
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Quick-Add — Your {quickAdd.bucket} Regulars
          </div>
          <div className="flex flex-wrap gap-2">
            {quickAdd.items.map((q) => (
              <button
                key={q.foodName}
                onClick={() => handleQuickAdd(q)}
                disabled={addLogMutation.isPending}
                className="rounded-xl border bg-card px-3 py-2 text-left transition hover-elevate active-elevate-2"
                data-testid={`button-quick-add-${q.foodName.toLowerCase().replace(/\s+/g, "-")}`}
              >
                <div className="text-sm font-semibold">{q.foodName}</div>
                <div className="text-[10px] text-muted-foreground">{q.calories} cal · used {q.count}×</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recovery Stack (supplements) */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Pill className="h-4 w-4 text-[hsl(280,90%,70%)]" />
            <span className="text-sm font-semibold">Recovery Stack</span>
            <Badge variant="outline" className="border-[hsl(280,90%,70%)]/40 text-[10px] text-[hsl(280,90%,70%)]">Science-Backed</Badge>
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" onClick={() => setSuppExpanded(!suppExpanded)} data-testid="button-toggle-stack">
              {suppExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
            <Button variant="outline" size="sm" onClick={openAddSupplement} data-testid="button-add-supplement">
              <Plus className="h-3 w-3" /> Add
            </Button>
          </div>
        </div>
        {suppExpanded && (
          <div className="overflow-hidden rounded-xl border bg-card">
            {suppLoading ? (
              <div className="space-y-2 p-3"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            ) : !supplements || supplements.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground" data-testid="text-supplements-empty">
                Add your first supplement to track adherence and discover correlations with recovery.
              </div>
            ) : supplements.map((s, i) => (
              <div
                key={s.id}
                className={`flex items-center gap-3 px-3 py-3 ${i < supplements.length - 1 ? "border-b" : ""}`}
                data-testid={`row-supplement-${s.id}`}
              >
                <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border ${s.takenToday ? "border-emerald-500/60 bg-emerald-500/10" : "border-border bg-muted/30"}`}>
                  {s.takenToday ? <Check className="h-4 w-4 text-emerald-500" /> : <Leaf className="h-4 w-4 text-muted-foreground" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold truncate" data-testid={`text-supplement-name-${s.id}`}>{s.name}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {[s.dose, s.timing].filter(Boolean).join(" · ") || s.schedule || "—"}
                  </div>
                  {s.insightText && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[hsl(280,90%,70%)]" data-testid={`text-insight-${s.id}`}>
                      <Sparkles className="h-3 w-3" />{s.insightText}
                    </div>
                  )}
                </div>
                <Button
                  size="sm"
                  variant={s.takenToday ? "outline" : "default"}
                  disabled={s.takenToday || logSupplementMutation.isPending}
                  onClick={() => logSupplementMutation.mutate(s.id)}
                  className={s.takenToday ? "border-emerald-500/60 text-emerald-500" : ""}
                  data-testid={`button-log-supplement-${s.id}`}
                >
                  {s.takenToday ? "Done" : "Log"}
                </Button>
                <Button size="icon" variant="ghost" onClick={() => openEditSupplement(s)} data-testid={`button-edit-supplement-${s.id}`}>
                  <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => deleteSupplementMutation.mutate(s.id)} data-testid={`button-delete-supplement-${s.id}`}>
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Today's meals */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold">Today's Meals</span>
          <Button variant="outline" size="sm" onClick={() => setManualOpen(true)} data-testid="button-open-manual">
            <Plus className="h-3 w-3" /> Manual
          </Button>
        </div>
        {logsLoading ? (
          <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
        ) : Object.keys(grouped).length === 0 ? (
          <Card><CardContent className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-meals">
            No meals logged yet. Snap a photo or use a quick-add tile.
          </CardContent></Card>
        ) : (
          <div className="space-y-3">
            {Object.entries(grouped).map(([meal, items]) => (
              <div key={meal}>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{meal}</div>
                <Card>
                  <CardContent className="divide-y p-0">
                    {items.map(l => (
                      <div key={l.id} className="flex items-center justify-between p-3" data-testid={`row-meal-${l.id}`}>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {l.source === "photo" && <Camera className="h-3 w-3 text-[hsl(73,100%,50%)]" />}
                            <span className="truncate text-sm font-medium" data-testid={`text-meal-name-${l.id}`}>{l.foodName}</span>
                            {l.loggedBy === "trainer" && (
                              <Badge variant="outline" className="border-[hsl(73,100%,50%)]/40 text-[9px] text-[hsl(73,100%,50%)]" data-testid={`badge-trainer-logged-${l.id}`}>
                                <ShieldCheck className="mr-0.5 h-2.5 w-2.5" />Trainer logged
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {l.calories} cal · {Math.round(l.proteinG ?? 0)}p / {Math.round(l.carbsG ?? 0)}c / {Math.round(l.fatG ?? 0)}f
                          </div>
                        </div>
                        <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(l.id)} data-testid={`button-delete-meal-${l.id}`}>
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Photo dialog */}
      <Dialog open={photoOpen} onOpenChange={(v) => { setPhotoOpen(v); if (!v) { setPhotoFile(null); setPhotoPreview(null); setPhotoResult(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Snap a meal</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {photoPreview ? (
              <img src={photoPreview} alt="meal preview" className="aspect-[4/3] w-full rounded-lg object-cover" data-testid="img-photo-preview" />
            ) : (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-muted/30 hover-elevate"
                data-testid="button-pick-photo"
              >
                <Camera className="h-8 w-8 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Tap to take or upload a photo</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handlePhotoSelect(f); }}
              data-testid="input-photo-file"
            />
            {photoResult ? (
              <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3" data-testid="card-photo-result">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-500">
                  <Cpu className="h-4 w-4" />AI Analysis · edit if needed
                </div>
                <div>
                  <Label htmlFor="p-name" className="text-xs">Food</Label>
                  <Input id="p-name" value={photoResult.foodName} onChange={(e) => setPhotoResult({ ...photoResult, foodName: e.target.value })} data-testid="input-photo-name" />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div><Label htmlFor="p-cal" className="text-xs">Cal</Label><Input id="p-cal" type="number" value={photoResult.calories} onChange={(e) => setPhotoResult({ ...photoResult, calories: parseInt(e.target.value) || 0 })} data-testid="input-photo-cal" /></div>
                  <div><Label htmlFor="p-p" className="text-xs">Protein</Label><Input id="p-p" type="number" value={photoResult.proteinG} onChange={(e) => setPhotoResult({ ...photoResult, proteinG: parseFloat(e.target.value) || 0 })} data-testid="input-photo-protein" /></div>
                  <div><Label htmlFor="p-c" className="text-xs">Carbs</Label><Input id="p-c" type="number" value={photoResult.carbsG} onChange={(e) => setPhotoResult({ ...photoResult, carbsG: parseFloat(e.target.value) || 0 })} data-testid="input-photo-carbs" /></div>
                  <div><Label htmlFor="p-f" className="text-xs">Fat</Label><Input id="p-f" type="number" value={photoResult.fatG} onChange={(e) => setPhotoResult({ ...photoResult, fatG: parseFloat(e.target.value) || 0 })} data-testid="input-photo-fat" /></div>
                </div>
                {photoResult.context && <div className="text-xs text-muted-foreground">{photoResult.context}</div>}
                <Select value={photoMealType} onValueChange={setPhotoMealType}>
                  <SelectTrigger data-testid="select-photo-meal"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MEAL_ORDER.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : analyzing ? (
              <div className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground" data-testid="status-analyzing">
                <Cpu className="h-4 w-4 animate-pulse" />Analyzing macros…
              </div>
            ) : null}
          </div>
          <DialogFooter className="gap-2">
            {photoResult ? (
              <>
                <Button variant="outline" onClick={() => setPhotoResult(null)} data-testid="button-reanalyze">Re-analyze</Button>
                <Button onClick={confirmPhotoLog} disabled={addLogMutation.isPending} data-testid="button-confirm-log">
                  <Check className="h-4 w-4" /> Log this meal
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setPhotoOpen(false)} data-testid="button-cancel-photo">Cancel</Button>
                <Button onClick={analyzePhoto} disabled={!photoFile || analyzing} data-testid="button-analyze">
                  <Cpu className="h-4 w-4" /> Analyze
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual entry */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Manual entry</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="m-name">Food</Label>
              <Input id="m-name" value={foodName} onChange={(e) => setFoodName(e.target.value)} data-testid="input-manual-name" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="m-cal">Calories</Label><Input id="m-cal" type="number" value={calories} onChange={(e) => setCalories(e.target.value)} data-testid="input-manual-calories" /></div>
              <div><Label htmlFor="m-meal">Meal</Label>
                <Select value={mealType} onValueChange={setMealType}>
                  <SelectTrigger id="m-meal" data-testid="select-manual-meal"><SelectValue /></SelectTrigger>
                  <SelectContent>{MEAL_ORDER.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label htmlFor="m-p">Protein g</Label><Input id="m-p" type="number" value={proteinG} onChange={(e) => setProteinG(e.target.value)} data-testid="input-manual-protein" /></div>
              <div><Label htmlFor="m-c">Carbs g</Label><Input id="m-c" type="number" value={carbsG} onChange={(e) => setCarbsG(e.target.value)} data-testid="input-manual-carbs" /></div>
              <div><Label htmlFor="m-f">Fat g</Label><Input id="m-f" type="number" value={fatG} onChange={(e) => setFatG(e.target.value)} data-testid="input-manual-fat" /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualOpen(false)}>Cancel</Button>
            <Button onClick={handleManualSubmit} disabled={addLogMutation.isPending} data-testid="button-manual-submit">Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add supplement dialog */}
      <Dialog open={suppOpen} onOpenChange={setSuppOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingSupp ? "Edit supplement" : "Add to Recovery Stack"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="s-name">Name</Label><Input id="s-name" value={suppName} onChange={(e) => setSuppName(e.target.value)} placeholder="e.g. Creatine Monohydrate" data-testid="input-supp-name" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="s-dose">Dose</Label><Input id="s-dose" value={suppDose} onChange={(e) => setSuppDose(e.target.value)} placeholder="5g" data-testid="input-supp-dose" /></div>
              <div><Label htmlFor="s-timing">Timing</Label><Input id="s-timing" value={suppTiming} onChange={(e) => setSuppTiming(e.target.value)} placeholder="Post-workout" data-testid="input-supp-timing" /></div>
            </div>
            <div>
              <Label>Schedule</Label>
              <Select value={suppSchedule} onValueChange={setSuppSchedule}>
                <SelectTrigger data-testid="select-supp-schedule"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Daily">Daily</SelectItem>
                  <SelectItem value="Workout days">Workout days</SelectItem>
                  <SelectItem value="As needed">As needed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuppOpen(false)}>Cancel</Button>
            <Button onClick={() => addSupplementMutation.mutate()} disabled={!suppName || addSupplementMutation.isPending} data-testid="button-supp-submit">Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
