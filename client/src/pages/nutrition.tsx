/**
 * client/src/pages/nutrition.tsx
 *
 * Page: Nutrition. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { todayKey, dateKey } from "@/lib/dates";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useRef, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { lbToKg } from "@/lib/units";
import {
  Camera, Plus, Trash2, Pencil, ChevronLeft, ChevronRight, Cpu, Check, Leaf,
  Pill, ShieldCheck, Sparkles, ChevronDown, ChevronUp, Activity, AlertTriangle, Baby,
  Flame, TrendingDown, RefreshCw, Dumbbell, FlaskConical, MessageSquare, ShoppingCart,
  Lock, Unlock, ArrowLeftRight, Send, Copy, Save, Share2, RotateCcw, Download, X, Bot,
  ListPlus, Calendar, ScanLine,
} from "lucide-react";
import BarcodeScannerModal from "@/components/barcode-scanner";
import type {
  PlanDay, PlanItem, ShopCategories, ShopItem, DietitianMessage,
} from "@shared/schema";
import { C, tint } from "@/lib/volt";
import SupplementsPage from "@/pages/supplements";
import { useIsMobile } from "@/hooks/use-mobile";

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
  dietaryPrefs?: string[] | null;
  dietaryRestrictions?: string[] | null;
  // Used by MealPlanWizard to skip the goal-picker step when the
  // athlete already supplied their objective during onboarding.
  goalType?: string | null;
  goalSubType?: string | null;
  pathway?: string | null;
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
  bmrSource?: "measured" | "mifflin_st_jeor";
  deficitKcal: number;
  appliedDeficitKcal: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  projectedWeeklyChangeLb: number;
  withinRecommendedBand: boolean;
  targetWeightLb: number | null;
  lastRecalibrationAt: string | null;
  recommendedDeficitMinKcal: number;
  recommendedDeficitMaxKcal: number;
  recalibrationIntervalDays: number;
  weeklyTrainingMix: { resistanceSessions: number; cardioSessions: number; rationale: string };
  deficitPaused?: { lowEaDays: number; reason: string };
  tdeeSource?: "adaptive" | "formula";
  adaptive?: { tdee: number; trendWeightLb: number; weeklyTrendLb: number; avgIntakeKcal: number; windowDays: number } | null;
  adaptiveNote?: string | null;
}

interface NutritionTargets {
  mode: "standard" | "recomp" | "postpartum_lactating";
  configured: boolean;
  reason?: string;
  trainingDayPattern?: boolean[];
  lactationStage?: "exclusive" | "partial" | "weaning";
  useLbmAnchorProtein?: boolean;
  fatFreeMassLb?: number | null;
  standard?: { calories: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null };
  recomp?: RecompCycle;
  postpartum?: PostpartumPlan;
  fatLoss?: FatLossPlan | null;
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

interface PhotoAnalysisResult {
  foodName: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  context: string;
}

interface WeekSummary {
  days: { date: string; label: string; calories: number }[];
}

interface MealPlanRow {
  id: number;
  userId: string;
  days: PlanDay[];
  source: string;
  updatedAt: string | null;
}

interface ShoppingListRow {
  id: number;
  userId: string;
  mode: "weekly" | "biweekly" | "freezer";
  categories: ShopCategories;
  checkedKeys: string[];
  mealPlanId: number | null;
  source: string;
  updatedAt: string | null;
}

interface ProposedPlan {
  days?: PlanDay[];
  [k: string]: unknown;
}

interface ProposedShop {
  categories?: ShopCategories;
  [k: string]: unknown;
}

interface ChatSendResponse {
  // null when the request was made with `silent: true` (wizard generation
  // path) — in that case the server skips persisting either turn.
  message: DietitianMessage | null;
  proposedPlan: ProposedPlan | null;
  proposedShop: ProposedShop | null;
}

const MEAL_ORDER = ["Breakfast", "Lunch", "Dinner", "Snack"];
const PREF_OPTIONS = ["High protein", "Low carb", "Gluten free", "Dairy free", "No red meat", "Vegetarian", "Vegan"];
const RESTR_OPTIONS = ["Nuts", "Shellfish", "Eggs", "Soy", "Lactose"];
const PLAN_DAYS_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DEFAULT_MEAL_TEMPLATES = ["Breakfast", "Lunch", "Dinner", "Snacks"];
const QUICK_PROMPTS: Array<{ label: string; requestPlan?: boolean; requestShopping?: boolean }> = [
  { label: "What should I eat for dinner?" },
  { label: "Build me a 7-day meal plan", requestPlan: true },
  { label: "Am I hitting my protein?" },
  { label: "Suggest a pre-workout meal" },
  { label: "Make a shopping list", requestShopping: true },
];

const SWAP_DB: Record<string, string[]> = {
  "Chicken Breast":   ["Salmon fillet", "Turkey breast", "Lean beef mince", "Tofu 200g", "Tuna steak"],
  "Salmon fillet":    ["Chicken breast", "Sea bass", "Shrimp 200g", "Cod fillet", "Mackerel"],
  "Beef":             ["Chicken breast", "Turkey mince", "Tofu", "Lean pork loin"],
  "Chicken thighs":   ["Chicken breast", "Duck breast", "Turkey thighs", "Lean pork loin"],
  "Brown Rice":       ["Quinoa", "White rice", "Sweet potato", "Pasta 200g", "Couscous"],
  "White rice":       ["Brown rice", "Quinoa", "Cauliflower rice", "Bulgur wheat"],
  "Sweet potato":     ["White potato", "Butternut squash", "Parsnip mash", "Brown rice"],
  "Oat":              ["Overnight oats", "Protein pancakes", "Whole grain toast", "Granola"],
  "Greek Yogurt":     ["Cottage cheese", "Skyr", "Quark", "Kefir", "Protein shake"],
  "Egg":              ["Omelette", "Boiled eggs", "Poached eggs", "Tofu scramble"],
  "Protein Shake":    ["Greek yogurt + berries", "Cottage cheese", "2 boiled eggs", "Tuna wrap"],
};
const SWAP_DEFAULT = ["Custom food", "Browse library"];

function getSwaps(itemName: string): string[] {
  const key = Object.keys(SWAP_DB).find(k => itemName.toLowerCase().includes(k.toLowerCase()));
  return key ? SWAP_DB[key] : SWAP_DEFAULT;
}

const FOOD_MACROS: Record<string, { p: number; c: number; f: number; cal: number }> = {
  "Chicken Breast":  { p: 31, c: 0, f: 3.6, cal: 165 },
  "Salmon":          { p: 25, c: 0, f: 13, cal: 208 },
  "Brown Rice":      { p: 2.6, c: 23, f: 0.9, cal: 112 },
  "Sweet potato":    { p: 1.6, c: 20, f: 0.1, cal: 86 },
  "Greek Yogurt":    { p: 10, c: 3.6, f: 0.4, cal: 59 },
  "Oat":             { p: 2.4, c: 12, f: 1.4, cal: 71 },
  "Protein Shake":   { p: 30, c: 5, f: 2, cal: 158 },
  "Egg":             { p: 9, c: 0.6, f: 7, cal: 100 },
  "Tuna":            { p: 24, c: 0, f: 2, cal: 130 },
  "Beef":            { p: 26, c: 0, f: 15, cal: 250 },
};
function lookupMacro(name: string, extra?: Record<string, { p: number; c: number; f: number; cal: number }>) {
  const key = Object.keys(FOOD_MACROS).find(k => name.toLowerCase().includes(k.toLowerCase()));
  if (key) return FOOD_MACROS[key];
  // Fall back to the cached food DB results (keyed by the exact item name).
  if (extra && extra[name]) return extra[name];
  return null;
}

function qtyMultiplier(qty: string | undefined): number {
  if (!qty) return 1;
  const m = qty.match(/(\d+(?:\.\d+)?)/);
  if (!m) return 1;
  const n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return 1;
  if (/(?:^|\s|\d)g\b|gram/i.test(qty)) return n / 100;
  if (/oz\b|ounce/i.test(qty)) return (n * 28.35) / 100;
  return n;
}
function scaledMacro(item: { name: string; qty?: string }, extra?: Record<string, { p: number; c: number; f: number; cal: number }>) {
  const base = lookupMacro(item.name, extra);
  if (!base) return null;
  const k = qtyMultiplier(item.qty);
  return { p: base.p * k, c: base.c * k, f: base.f * k, cal: base.cal * k };
}

function getTodayStr() { return todayKey(); }
function shiftDate(s: string, d: number) {
  const dt = new Date(s + "T12:00:00"); dt.setDate(dt.getDate() + d);
  return dateKey(dt);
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

// Scale qty strings for the bi-weekly / freezer shopping modes (mockup parity).
function scaleQty(qty: string | undefined, mode: "weekly" | "biweekly" | "freezer"): string {
  if (!qty) return "";
  const mult = mode === "biweekly" ? 2 : mode === "freezer" ? 3 : 1;
  if (mult === 1) return qty;
  return qty.replace(/(\d+(?:\.\d+)?)/g, n => {
    const v = parseFloat(n);
    return Number.isFinite(v) ? String(+(v * mult).toFixed(2)).replace(/\.?0+$/, "") : n;
  });
}

function makeEmptyPlan(): PlanDay[] {
  return PLAN_DAYS_LABELS.map(d => ({
    day: d,
    meals: DEFAULT_MEAL_TEMPLATES.map(m => ({ name: m, items: [] })),
  }));
}

function EAGauge({ data }: { data: EAResponse }) {
  const ea = data.ea ?? 0;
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
          <Activity className="h-4 w-4 text-[var(--volt)]" />
          <span className="text-sm font-semibold">Recomp Carb Cycling</span>
        </div>
        <Badge variant="outline" className="border-[color-mix(in_srgb,var(--volt)_40%,transparent)] text-[9px] text-[var(--volt)]">
          {data.baseCalories} kcal base
        </Badge>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Badge
          variant="outline"
          className="border-[color-mix(in_srgb,var(--volt)_40%,transparent)] text-[9px] uppercase tracking-wider text-[var(--volt)]"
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
        <div className="rounded-lg border border-[color-mix(in_srgb,var(--volt)_30%,transparent)] bg-[color-mix(in_srgb,var(--volt)_5%,transparent)] p-3" data-testid="card-train-day">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--volt)]">Training day</div>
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
            className={`flex-1 rounded text-center py-1 text-[10px] font-medium ${d.isTrainingDay ? "bg-[color-mix(in_srgb,var(--volt)_20%,transparent)] text-foreground" : "bg-muted/30 text-muted-foreground"}`}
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

function FatLossPathwayCard({ data }: { data: FatLossPlan }) {
  const { weightUnit } = useUnits();
  const lossPerWeek = Math.abs(data.projectedWeeklyChangeLb);
  const lastUpdatedLabel = data.lastRecalibrationAt
    ? new Date(data.lastRecalibrationAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : null;
  const wasClamped = !data.deficitPaused && data.appliedDeficitKcal < data.deficitKcal;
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
      <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground" data-testid="text-tdee-source">
        {data.tdeeSource === "adaptive" && data.adaptive
          ? <>Expenditure <span className="font-semibold text-foreground">{data.adaptive.tdee.toLocaleString()} kcal/day</span>, measured from your food log and weight trend over {data.adaptive.windowDays} days (trend {data.adaptive.weeklyTrendLb > 0 ? "+" : ""}{weightUnit === "kg" ? `${(data.adaptive.weeklyTrendLb * 0.4536).toFixed(2)} kg` : `${data.adaptive.weeklyTrendLb} lb`}/week). Single weigh-ins don't move it.</>
          : <>Expenditure is a formula estimate for now.{data.adaptiveNote ? ` ${data.adaptiveNote}` : ""}</>}
      </p>
      {data.deficitPaused && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[hsl(0,84%,60%)]/40 bg-[hsl(0,84%,60%)]/5 p-2" data-testid="banner-fat-loss-paused">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(0,84%,60%)]" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Deficit paused.</span> {data.deficitPaused.reason}
          </p>
        </div>
      )}
      {wasClamped && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[hsl(0,84%,60%)]/40 bg-[hsl(0,84%,60%)]/5 p-2" data-testid="banner-fat-loss-floor">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(0,84%,60%)]" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Your chosen −{data.deficitKcal} kcal/day deficit was reduced to −{data.appliedDeficitKcal} kcal/day to keep
            calories above the 1,200 kcal/day floor.
          </p>
        </div>
      )}
      {data.bmrSource === "measured" && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-[color-mix(in_srgb,var(--volt)_40%,transparent)] bg-[color-mix(in_srgb,var(--volt)_5%,transparent)] p-2" data-testid="banner-bmr-source-measured">
          <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--volt)]" />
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
              <span className="ml-1 text-[var(--volt)]" data-testid="text-fat-loss-bmr-source">(measured RMR)</span>
            )}
            {" · "}{data.proteinG}p · {data.carbsG}c · {data.fatG}f
          </div>
        </div>
        <div className="rounded-lg border border-[hsl(28,90%,55%)]/30 bg-[hsl(28,90%,55%)]/10 p-3" data-testid="card-fat-loss-projected">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[hsl(28,90%,55%)]">
            <TrendingDown className="h-3 w-3" /> Projected
          </div>
          <div className="mt-1 font-bebas text-2xl leading-none text-[hsl(28,90%,55%)]" data-testid="text-fat-loss-projected">
            ~{(weightUnit === "kg" ? lbToKg(lossPerWeek) : lossPerWeek).toFixed(1)}<span className="ml-1 text-[10px] text-muted-foreground">{weightUnit}/wk</span>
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
        <Dumbbell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--volt)]" />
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
            {lastUpdatedLabel ? `Last updated ${lastUpdatedLabel}` : "Not yet calibrated"}
          </span>
        </div>
        <span>Auto-recalibrates every {data.recalibrationIntervalDays} days</span>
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

function CalorieRing({ cur, target }: { cur: number; target: number }) {
  const size = 96;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = target > 0 ? Math.max(0, Math.min(1, cur / target)) : 0;
  const dash = circ * pct;
  const remaining = Math.max(0, target - Math.round(cur));
  const color = "var(--volt)";
  return (
    <div
      className="flex flex-col items-center"
      data-testid="ring-hero-calories"
    >
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2} cy={size / 2} r={r}
            stroke="hsl(var(--muted) / 0.4)" strokeWidth={stroke} fill="none"
          />
          <circle
            cx={size / 2} cy={size / 2} r={r}
            stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
            strokeDasharray={`${dash} ${circ - dash}`}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div
            className="font-bebas text-2xl leading-none"
            style={{ color }}
            data-testid="text-hero-calories"
          >
            {Math.round(cur)}
          </div>
          <div className="text-[8px] uppercase tracking-wider text-muted-foreground">
            of {target}
          </div>
        </div>
      </div>
      <div
        className="mt-1 text-[9px] uppercase tracking-wider text-muted-foreground"
        data-testid="text-hero-cal-summary"
      >
        {remaining} kcal left
      </div>
    </div>
  );
}

function GlassMacroStrip({ totals, targets }: {
  totals: { cal: number; p: number; c: number; f: number };
  targets: { cal: number; p: number; c: number; f: number };
}) {
  const items = [
    { key: "cal", testId: "text-calorie-summary", label: "Cal", cur: totals.cal, target: targets.cal, color: "var(--volt)" },
    { key: "p",   testId: "macro-protein",       label: "P",   cur: totals.p,   target: targets.p,   color: "hsl(217,91%,60%)" },
    { key: "c",   testId: "macro-carbs",         label: "C",   cur: totals.c,   target: targets.c,   color: "hsl(38,92%,55%)" },
    { key: "f",   testId: "macro-fat",           label: "F",   cur: totals.f,   target: targets.f,   color: "hsl(280,90%,70%)" },
  ];
  return (
    <div
      className="grid grid-cols-4 gap-2 rounded-2xl border border-white/10 bg-white/5 p-2 backdrop-blur-md dark:bg-white/[0.02]"
      data-testid="strip-glass-macros"
    >
      {items.map(it => {
        const pct = it.target > 0 ? Math.min(100, (it.cur / it.target) * 100) : 0;
        return (
          <div
            key={it.key}
            className="flex flex-col gap-1 rounded-xl bg-background/40 p-2"
            data-testid={it.testId}
          >
            <div className="flex items-baseline justify-between">
              <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{it.label}</span>
              <span
                className="font-bebas text-lg leading-none"
                style={{ color: it.color }}
                data-testid={it.key === "cal" ? "pill-glass-cal-current" : `${it.testId}-current`}
              >
                {Math.round(it.cur)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[8px] text-muted-foreground">/ {it.target}{it.key === "cal" ? "" : "g"}</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-muted/40">
              <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: it.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── WEEK CHART (Today tab) ─────────────────────────────────
// `selectedDate` (YYYY-MM-DD) drives both the 7-day window (server returns
// the trailing 7 days ending on selectedDate via ?date=) and the highlighted
// bar so prev/next-day navigation stays consistent across logs/totals/chart.
function WeekChart({ summary, calGoal, selectedDate }: { summary: WeekSummary | undefined; calGoal: number; selectedDate: string }) {
  const days = summary?.days ?? [];
  const matchedIdx = days.findIndex(d => d.date === selectedDate);
  const todayIdx = matchedIdx >= 0 ? matchedIdx : days.length - 1;
  const maxC = Math.max(...days.map(d => d.calories), 1);
  const filled = days.filter(d => d.calories > 0);
  const avg = filled.length > 0 ? Math.round(filled.reduce((a, b) => a + b.calories, 0) / filled.length) : 0;
  return (
    <div
      data-testid="card-week-chart"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 14,
        padding: 16,
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <span
          className="font-bebas text-xl tracking-wide"
          style={{ color: C.t1, letterSpacing: 1.2 }}
        >
          THIS WEEK
        </span>
        <span style={{
          fontSize: 10, fontWeight: 700, color: C.t4,
          letterSpacing: 1.2, textTransform: "uppercase",
        }}>
          7-day kcal
        </span>
      </div>
      <div className="mb-2 flex h-20 items-end gap-1">
        {days.map((d, i) => {
          const h = d.calories > 0 ? Math.max(4, (d.calories / maxC) * 68) : 4;
          const isToday = i === todayIdx;
          return (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1" data-testid={`week-day-${i}`}>
              {d.calories > 0 && (
                <div className="text-[8px] font-semibold text-muted-foreground">
                  {d.calories >= 1000 ? `${(d.calories / 1000).toFixed(1)}k` : d.calories}
                </div>
              )}
              <div
                className={`w-3/4 rounded-md transition-all ${isToday ? "" : ""}`}
                style={{
                  height: h,
                  backgroundColor: d.calories > 0
                    ? (isToday ? "var(--volt)" : "var(--volt)")
                    : "hsl(220,9%,30%)",
                  opacity: d.calories > 0 ? (isToday ? 1 : 0.55) : 0.4,
                }}
              />
              <span className={`text-[9px] font-semibold ${isToday ? "text-[var(--volt)]" : "text-muted-foreground"}`}>
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Goal: {calGoal} kcal/day</span>
        {filled.length > 0 && (
          <span className="font-semibold text-[var(--volt)]" data-testid="text-week-avg">
            Avg: {avg} kcal
          </span>
        )}
      </div>
    </div>
  );
}

// ─── DIETITIAN TAB ───────────────────────────────────────────
function DietitianTab({
  prefs, restrictions, onPrefsSaved, onApprovePlan, onApproveShop, onJumpTab,
}: {
  prefs: string[];
  restrictions: string[];
  onPrefsSaved: (prefs: string[], restr: string[]) => void;
  onApprovePlan: (days: PlanDay[]) => Promise<void>;
  onApproveShop: (cats: ShopCategories) => Promise<void>;
  onJumpTab: (id: string) => void;
}) {
  const { toast } = useToast();
  // Server enriches each assistant row with parsed `proposedPlan` /
  // `proposedShop` (re-extracted from the raw stored content), so the
  // in-message approval cards survive hard refresh.
  type EnrichedMessage = DietitianMessage & { proposedPlan?: ProposedPlan | null; proposedShop?: ProposedShop | null };
  const { data: msgData, isLoading: msgsLoading } = useQuery<{ messages: EnrichedMessage[] }>({
    queryKey: ["/api/nutrition/dietitian/messages"],
  });
  const messages = msgData?.messages ?? [];
  const [showPrefs, setShowPrefs] = useState(false);
  const [draftPrefs, setDraftPrefs] = useState<string[]>(prefs);
  const [draftRestr, setDraftRestr] = useState<string[]>(restrictions);
  const [chatInput, setChatInput] = useState("");
  const [proposedByMessageId, setProposedByMessageId] = useState<Record<number, { plan?: ProposedPlan | null; shop?: ProposedShop | null }>>({});
  const [approvedPlanIds, setApprovedPlanIds] = useState<Set<number>>(new Set());
  const [approvedShopIds, setApprovedShopIds] = useState<Set<number>>(new Set());
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setDraftPrefs(prefs); }, [prefs]);
  useEffect(() => { setDraftRestr(restrictions); }, [restrictions]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  // Backfill proposedByMessageId from server-parsed history so refreshes
  // don't clear the inline approval cards. Pure additive — never erases
  // entries that the live `sendMutation` already populated.
  useEffect(() => {
    if (!messages.length) return;
    setProposedByMessageId(prev => {
      const next = { ...prev };
      let changed = false;
      for (const m of messages) {
        if (m.role !== "assistant") continue;
        if (next[m.id]) continue;
        if (m.proposedPlan || m.proposedShop) {
          next[m.id] = { plan: m.proposedPlan ?? null, shop: m.proposedShop ?? null };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [messages]);

  const sendMutation = useMutation({
    mutationFn: async (payload: { content: string; requestPlan?: boolean; requestShopping?: boolean }) => {
      const res = await apiRequest("POST", "/api/nutrition/dietitian/message", payload);
      return await res.json() as ChatSendResponse;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/dietitian/messages"] });
      const msgId = data.message?.id;
      if (msgId != null && (data.proposedPlan || data.proposedShop)) {
        setProposedByMessageId(prev => ({
          ...prev,
          [msgId]: { plan: data.proposedPlan, shop: data.proposedShop },
        }));
      }
    },
    onError: (e) => toast({
      title: "Dietitian unavailable",
      description: e instanceof Error ? e.message : "Try again",
      variant: "destructive",
    }),
  });

  const clearMutation = useMutation({
    mutationFn: async () => { await apiRequest("DELETE", "/api/nutrition/dietitian/messages"); },
    onSuccess: () => {
      setProposedByMessageId({});
      setApprovedPlanIds(new Set());
      setApprovedShopIds(new Set());
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/dietitian/messages"] });
    },
  });

  const prefsMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", "/api/user-profile/dietary-preferences", {
        prefs: draftPrefs, restrictions: draftRestr,
      });
      return await res.json() as { dietaryPrefs: string[]; dietaryRestrictions: string[] };
    },
    onSuccess: (data) => {
      onPrefsSaved(data.dietaryPrefs, data.dietaryRestrictions);
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "Preferences saved" });
    },
    onError: () => toast({ title: "Failed to save preferences", variant: "destructive" }),
  });

  const handleSend = (text?: string, opts?: { requestPlan?: boolean; requestShopping?: boolean }) => {
    const t = (text ?? chatInput).trim();
    if (!t || sendMutation.isPending) return;
    setChatInput("");
    sendMutation.mutate({ content: t, ...(opts ?? {}) });
  };

  const togglePref = (p: string) => setDraftPrefs(s => s.includes(p) ? s.filter(x => x !== p) : [...s, p]);
  const toggleRestr = (r: string) => setDraftRestr(s => s.includes(r) ? s.filter(x => x !== r) : [...s, r]);

  return (
    <div className="space-y-3">
      {/* Inline toolbar — replaces the old "Aithōs DIETITIAN" sub-header
          so /nutrition uses the same shared app header as every other
          page. The Preferences toggle and Reset-chat affordances live
          here directly above the chat transcript. */}
      <div className="flex items-center justify-end gap-1">
        <Button
          size="sm"
          variant={showPrefs ? "default" : "outline"}
          onClick={() => setShowPrefs(p => !p)}
          data-testid="button-toggle-prefs"
        >
          Preferences
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => clearMutation.mutate()}
          disabled={clearMutation.isPending || messages.length === 0}
          data-testid="button-reset-chat"
          title="Reset chat"
        >
          <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      </div>

      {/* Preferences panel */}
      {showPrefs && (
        <div
          className="space-y-3 p-3"
          data-testid="panel-prefs"
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 14,
          }}
        >
          <div>
            <div
              className="mb-2 font-bebas"
              style={{
                fontSize: 14, color: C.t1,
                letterSpacing: 1.5, textTransform: "uppercase",
              }}
            >
              Dietary preferences
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PREF_OPTIONS.map(p => {
                const on = draftPrefs.includes(p);
                return (
                  <button
                    key={p}
                    onClick={() => togglePref(p)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      on
                        ? "border-[color-mix(in_srgb,var(--volt)_50%,transparent)] bg-[color-mix(in_srgb,var(--volt)_15%,transparent)] text-[var(--volt)]"
                        : "border-border bg-background text-muted-foreground hover-elevate"
                    }`}
                    data-testid={`chip-pref-${p.toLowerCase().replace(/\s+/g, "-")}`}
                  >{p}</button>
                );
              })}
            </div>
          </div>
          <div>
            <div
              className="mb-2 font-bebas"
              style={{
                fontSize: 14, color: C.t1,
                letterSpacing: 1.5, textTransform: "uppercase",
              }}
            >
              Allergies / restrictions
            </div>
            <div className="flex flex-wrap gap-1.5">
              {RESTR_OPTIONS.map(r => {
                const on = draftRestr.includes(r);
                return (
                  <button
                    key={r}
                    onClick={() => toggleRestr(r)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      on
                        ? "border-[hsl(0,84%,60%)]/50 bg-[hsl(0,84%,60%)]/15 text-[hsl(0,84%,60%)]"
                        : "border-border bg-background text-muted-foreground hover-elevate"
                    }`}
                    data-testid={`chip-restr-${r.toLowerCase().replace(/\s+/g, "-")}`}
                  >{r}</button>
                );
              })}
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => prefsMutation.mutate()}
            disabled={prefsMutation.isPending}
            data-testid="button-save-prefs"
          >
            <Save className="h-3.5 w-3.5" /> Save preferences
          </Button>
        </div>
      )}

      {/* Quick prompts */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {QUICK_PROMPTS.map(q => (
          <button
            key={q.label}
            onClick={() => handleSend(q.label, { requestPlan: q.requestPlan, requestShopping: q.requestShopping })}
            disabled={sendMutation.isPending}
            className="flex-shrink-0 whitespace-nowrap hover-elevate disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              borderRadius: 999,
              padding: "6px 14px",
              fontSize: 11, fontWeight: 700, letterSpacing: 0.6,
              background: C.ink2,
              border: `1px solid ${C.seamB}`,
              color: C.t1,
              cursor: "pointer",
            }}
            data-testid={`button-quick-prompt-${q.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}`}
          >
            {q.label}
          </button>
        ))}
      </div>

      <p className="px-1 text-[11px]" style={{ color: C.t3 }} data-testid="text-shared-thread-note">
        Part of your team conversation: your Head Coach and Recovery Coach see this chat, and what you tell them shows up here.
      </p>
      {/* Messages */}
      <div
        className="flex min-h-[280px] flex-col gap-3 p-3"
        data-testid="panel-chat-messages"
        style={{
          background: tint(C.ink, 60),
          border: `1px solid ${C.seam}`,
          borderRadius: 14,
        }}
      >
        {msgsLoading ? (
          <div className="space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
        ) : messages.length === 0 ? (
          <div
            className="flex flex-1 items-center justify-center py-8 text-center"
            data-testid="text-chat-empty"
            style={{ fontSize: 12, color: C.t4 }}
          >
            Ask anything — meal ideas, macro hits, a 7-day plan, or a shopping list.
          </div>
        ) : messages.map(msg => {
          const isUser = msg.role === "user";
          const proposed = proposedByMessageId[msg.id] ?? {};
          const showPlanCard = msg.hasPlan && proposed.plan && !approvedPlanIds.has(msg.id);
          const showShopCard = msg.hasShop && proposed.shop && !approvedShopIds.has(msg.id);
          // Older messages from a prior session have no in-memory proposal
          // (we never re-parse the assistant content client-side). The
          // approval card is silently hidden for those — the user can ask
          // again to re-trigger generation.
          return (
            <div
              key={msg.id}
              className={`flex items-end gap-2 ${isUser ? "justify-end" : "justify-start"}`}
              data-testid={`msg-${msg.role}-${msg.id}`}
            >
              {!isUser && (
                <div
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center"
                  style={{
                    borderRadius: 8,
                    background: tint(C.volt, 14),
                    border: `1px solid ${tint(C.volt, 32)}`,
                  }}
                >
                  <Bot className="h-3.5 w-3.5" style={{ color: C.volt }} />
                </div>
              )}
              <div
                className="max-w-[80%] px-3 py-2 text-sm leading-relaxed"
                style={isUser
                  ? {
                      borderRadius: 16, borderBottomRightRadius: 6,
                      background: C.volt, color: C.ink,
                      fontWeight: 600,
                    }
                  : {
                      borderRadius: 16, borderBottomLeftRadius: 6,
                      background: C.ink2,
                      border: `1px solid ${C.seam}`,
                      color: C.t1,
                    }
                }
              >
                {(msg as { fromTeamChat?: boolean }).fromTeamChat && (
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider opacity-70" data-testid="tag-from-team-chat">From your team chat</div>
                )}
                <div className="whitespace-pre-wrap" data-testid={`text-msg-${msg.id}`}>{msg.content}</div>
                {showPlanCard && (
                  <div
                    className="mt-2 p-2"
                    data-testid={`card-plan-approval-${msg.id}`}
                    style={{
                      borderRadius: 10,
                      background: tint(C.volt, 6),
                      border: `1px solid ${tint(C.volt, 32)}`,
                    }}
                  >
                    <div
                      className="mb-1.5"
                      style={{
                        fontSize: 11, fontWeight: 700, color: C.volt,
                        letterSpacing: 0.6, textTransform: "uppercase",
                      }}
                    >
                      Meal plan ready to approve
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={async () => {
                          if (!proposed.plan?.days) return;
                          try {
                            await onApprovePlan(proposed.plan.days);
                            setApprovedPlanIds(prev => new Set(prev).add(msg.id));
                            onJumpTab("plan");
                          } catch {}
                        }}
                        data-testid={`button-approve-plan-${msg.id}`}
                      >
                        Approve & view
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleSend("Revise that plan — make it punchier and add more variety.")}
                        data-testid={`button-revise-plan-${msg.id}`}
                      >
                        Revise
                      </Button>
                    </div>
                  </div>
                )}
                {showShopCard && (
                  <div
                    className="mt-2 p-2"
                    data-testid={`card-shop-approval-${msg.id}`}
                    style={{
                      borderRadius: 10,
                      background: tint(C.volt, 6),
                      border: `1px solid ${tint(C.volt, 32)}`,
                    }}
                  >
                    <div
                      className="mb-1.5"
                      style={{
                        fontSize: 11, fontWeight: 700, color: C.volt,
                        letterSpacing: 0.6, textTransform: "uppercase",
                      }}
                    >
                      Shopping list ready
                    </div>
                    <Button
                      size="sm"
                      className="w-full"
                      variant="outline"
                      onClick={async () => {
                        if (!proposed.shop?.categories) return;
                        try {
                          await onApproveShop(proposed.shop.categories);
                          setApprovedShopIds(prev => new Set(prev).add(msg.id));
                          onJumpTab("shop");
                        } catch {}
                      }}
                      data-testid={`button-approve-shop-${msg.id}`}
                    >
                      <ShoppingCart className="h-3.5 w-3.5" /> View shopping list
                    </Button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {sendMutation.isPending && (
          <div className="flex items-end gap-2" data-testid="indicator-typing">
            <div
              className="flex h-7 w-7 items-center justify-center"
              style={{
                borderRadius: 8,
                background: tint(C.volt, 14),
                border: `1px solid ${tint(C.volt, 32)}`,
              }}
            >
              <Bot className="h-3.5 w-3.5" style={{ color: C.volt }} />
            </div>
            <div
              className="px-3 py-2"
              style={{
                borderRadius: 16, borderBottomLeftRadius: 6,
                background: C.ink2,
                border: `1px solid ${C.seam}`,
              }}
            >
              <div className="flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full" style={{ background: C.volt }} />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full [animation-delay:0.15s]" style={{ background: C.volt }} />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full [animation-delay:0.3s]" style={{ background: C.volt }} />
              </div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div
        className="flex items-end gap-2 p-2"
        style={{
          background: C.ink2,
          border: `1px solid ${C.seam}`,
          borderRadius: 14,
        }}
      >
        <Textarea
          value={chatInput}
          onChange={e => setChatInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
          placeholder="Ask your Nutritionist anything…"
          rows={1}
          className="min-h-[40px] resize-none border-0 bg-transparent text-sm focus-visible:ring-0"
          data-testid="input-chat"
        />
        <Button
          size="icon"
          onClick={() => handleSend()}
          disabled={!chatInput.trim() || sendMutation.isPending}
          data-testid="button-send-chat"
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

// ─── MEAL PLAN TAB ──────────────────────────────────────────
// All four macro goals come in from the parent so the tab compares against
// the athlete's *real* daily targets — including Recomp training/rest-day,
// Postpartum lactation, and Fat Loss recalibration adjustments.
type MealPlanDayTarget = { cal: number; p: number; c: number; f: number; isTrainingDay?: boolean };

function MealPlanTab({
  calGoal, proteinGoal, carbsGoal, fatGoal, dayTargets, onAskDietitian, onShop, onCreatePlan, externalSeed, onSeedConsumed,
}: {
  calGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  dayTargets?: MealPlanDayTarget[];
  onAskDietitian: () => void;
  onShop: () => void;
  onCreatePlan: () => void;
  externalSeed: PlanDay[] | null;
  onSeedConsumed: () => void;
}) {
  const { toast } = useToast();
  const { data: serverPlan, isLoading } = useQuery<MealPlanRow | null>({
    queryKey: ["/api/nutrition/meal-plan"],
  });

  const [plan, setPlan] = useState<PlanDay[] | null>(null);
  const [openDay, setOpenDay] = useState(0);
  const [unsaved, setUnsaved] = useState(false);
  const [editingItem, setEditingItem] = useState<{ mi: number; ii: number } | null>(null);
  const [swapTarget, setSwapTarget] = useState<{ mi: number; ii: number } | null>(null);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editNote, setEditNote] = useState("");
  const [newFoodName, setNewFoodName] = useState("");
  const [customSwap, setCustomSwap] = useState("");
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [barcodeMealIndex, setBarcodeMealIndex] = useState<number | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);

  // Hydrate state from server (or empty plan when there's no row).
  // The empty-array fallback below also guards against a malformed server
  // row (`days: []`) — without it `plan[openDay]` is undefined and the tab
  // crashes when the user reaches it.
  useEffect(() => {
    if (plan !== null) return;
    if (isLoading) return;
    const days = serverPlan?.days as PlanDay[] | undefined;
    setPlan(days && days.length > 0 ? days : makeEmptyPlan());
  }, [serverPlan, isLoading, plan]);

  // Resolve macros for any plan item the tiny static dictionary doesn't know,
  // using the server-cached food DB (USDA / Open Food Facts). One batched call;
  // results merge into the per-item + per-day macro math below.
  const unresolvedNames = [...new Set(
    (plan ?? []).flatMap(d => d.meals.flatMap(m => m.items.map(i => i.name)))
      .filter(n => n && !lookupMacro(n)),
  )].slice(0, 60);
  const { data: dbMacroResp } = useQuery<{ macros: Record<string, { p: number; c: number; f: number; cal: number } | null> }>({
    queryKey: ["/api/foods/macros-batch", unresolvedNames.join("|")],
    queryFn: async () => {
      if (unresolvedNames.length === 0) return { macros: {} };
      const res = await apiRequest("POST", "/api/foods/macros-batch", { names: unresolvedNames });
      return res.json();
    },
    enabled: unresolvedNames.length > 0,
    staleTime: 5 * 60_000,
  });
  const dbMacros = Object.fromEntries(
    Object.entries(dbMacroResp?.macros ?? {}).filter(([, v]) => v != null),
  ) as Record<string, { p: number; c: number; f: number; cal: number }>;

  // Accept proposed plan handed in from the dietitian approval flow. Reject
  // empty/malformed proposals so we never blow up the editor — the user can
  // ask the dietitian again instead.
  useEffect(() => {
    if (!externalSeed) return;
    if (!Array.isArray(externalSeed) || externalSeed.length === 0) {
      onSeedConsumed();
      return;
    }
    // External seeds always come from a flow that has already PUT the plan
    // to the server (dietitian approve, wizard approve), so the editor should
    // open in a clean/saved state — not flagged as unsaved.
    setPlan(externalSeed);
    setUnsaved(false);
    setOpenDay(0);
    onSeedConsumed();
  }, [externalSeed, onSeedConsumed]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!plan) throw new Error("No plan");
      const res = await apiRequest("PUT", "/api/nutrition/meal-plan", { days: plan });
      return await res.json();
    },
    onSuccess: () => {
      setUnsaved(false);
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/meal-plan"] });
      toast({ title: "Meal plan saved" });
    },
    onError: () => toast({ title: "Failed to save plan", variant: "destructive" }),
  });

  const deriveShopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/nutrition/shopping-list/from-plan", {});
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/shopping-list"] });
      toast({ title: "Shopping list refreshed from plan" });
      onShop();
    },
    onError: (e) => toast({
      title: "Cannot derive shopping list",
      description: e instanceof Error ? e.message : "Save your plan first",
      variant: "destructive",
    }),
  });

  if (isLoading || !plan) {
    return <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-40" /></div>;
  }

  const day = plan[openDay] ?? plan[0];

  const activeDayTarget = dayTargets?.[openDay];
  const effCalGoal     = activeDayTarget?.cal ?? calGoal;
  const effProteinGoal = activeDayTarget?.p   ?? proteinGoal;
  const effCarbsGoal   = activeDayTarget?.c   ?? carbsGoal;
  const effFatGoal     = activeDayTarget?.f   ?? fatGoal;

  const dayMacros = (() => {
    let p = 0, c = 0, f = 0, cal = 0;
    day.meals.forEach(m => m.items.forEach(item => {
      const macro = scaledMacro(item, dbMacros);
      if (macro) { p += macro.p; c += macro.c; f += macro.f; cal += macro.cal; }
    }));
    if (cal === 0 && day.macros) return day.macros;
    return { p: Math.round(p), c: Math.round(c), f: Math.round(f), cal: Math.round(cal) };
  })();

  const updateItem = (mi: number, ii: number, patch: Partial<PlanItem>) => {
    setPlan(prev => prev?.map((d, di) => di !== openDay ? d : {
      ...d,
      meals: d.meals.map((m, mii) => mii !== mi ? m : {
        ...m,
        items: m.items.map((it, iii) => iii !== ii ? it : { ...it, ...patch }),
      }),
    }) ?? prev);
    setUnsaved(true);
  };
  const removeItem = (mi: number, ii: number) => {
    setPlan(prev => prev?.map((d, di) => di !== openDay ? d : {
      ...d,
      meals: d.meals.map((m, mii) => mii !== mi ? m : {
        ...m,
        items: m.items.filter((_, iii) => iii !== ii),
      }),
    }) ?? prev);
    setUnsaved(true);
  };
  const swapItem = (mi: number, ii: number, newName: string) => {
    updateItem(mi, ii, { name: newName });
    setSwapTarget(null);
    setCustomSwap("");
  };
  const appendItem = (mi: number, name: string) => {
    if (!name.trim()) return;
    setPlan(prev => prev?.map((d, di) => di !== openDay ? d : {
      ...d,
      meals: d.meals.map((m, mii) => mii !== mi ? m : {
        ...m,
        items: [...m.items, { name: name.trim(), qty: "", note: "", locked: false }],
      }),
    }) ?? prev);
    setUnsaved(true);
    setNewFoodName("");
    setAddingTo(null);
  };
  const copyDay = (toIdx: number) => {
    setPlan(prev => prev?.map((d, di) => di !== toIdx ? d : {
      ...d,
      meals: JSON.parse(JSON.stringify(plan[openDay].meals)) as PlanDay["meals"],
    }) ?? prev);
    setUnsaved(true);
    setCopyOpen(false);
    toast({ title: `Copied ${day.day} → ${plan[toIdx].day}` });
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div
            className="font-bebas text-2xl tracking-wide"
            style={{ color: C.t1, letterSpacing: 1.5 }}
          >
            MEAL PLAN
          </div>
          <div className="text-[11px] text-muted-foreground" data-testid="text-plan-day-target">
            7-day · {effCalGoal} kcal target{activeDayTarget?.isTrainingDay !== undefined ? ` · ${activeDayTarget.isTrainingDay ? "Training day" : "Rest day"}` : ""} · tap any item to edit
          </div>
        </div>
        <div className="flex items-center gap-2">
          {unsaved ? (
            <Badge variant="outline" className="border-[hsl(28,90%,55%)]/40 text-[9px] uppercase text-[hsl(28,90%,55%)]" data-testid="badge-unsaved">
              Unsaved
            </Badge>
          ) : (
            <Badge variant="outline" className="border-[color-mix(in_srgb,var(--volt)_40%,transparent)] text-[9px] uppercase text-[var(--volt)]" data-testid="badge-saved">
              Saved
            </Badge>
          )}
          <Button
            size="sm"
            variant={unsaved ? "default" : "outline"}
            onClick={() => saveMutation.mutate()}
            disabled={!unsaved || saveMutation.isPending}
            data-testid="button-save-plan"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </Button>
          <Button size="icon" variant="outline" onClick={() => setCopyOpen(true)} data-testid="button-copy-day" title="Copy this day">
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Create new plan CTA — opens AI wizard (volt-glow tile) */}
      <button
        type="button"
        onClick={onCreatePlan}
        data-testid="button-open-wizard"
        className="flex w-full items-center justify-between text-left transition hover-elevate active-elevate-2"
        style={{
          background: `linear-gradient(135deg, ${tint(C.volt, 8)}, ${C.ink2})`,
          border: `1px solid ${tint(C.volt, 28)}`,
          borderRadius: 16,
          padding: 14,
          boxShadow: `inset 0 0 0 1px ${tint(C.volt, 12)}, 0 8px 24px -16px ${C.volt}`,
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center"
            style={{
              borderRadius: 12,
              background: tint(C.volt, 18),
              border: `1px solid ${tint(C.volt, 36)}`,
            }}
          >
            <Sparkles className="h-4 w-4" style={{ color: C.volt }} />
          </div>
          <div>
            <div
              className="font-bebas text-base tracking-wide"
              style={{ color: C.volt, letterSpacing: 1.4 }}
            >
              CREATE A NEW PLAN
            </div>
            <div style={{ fontSize: 11, color: C.t4 }}>
              AI-built 7-day plan tailored to your goal
            </div>
          </div>
        </div>
        <ChevronRight className="h-4 w-4" style={{ color: C.volt }} />
      </button>

      {/* Day tabs */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {plan.map((d, i) => {
          const active = i === openDay;
          const dayItems = d.meals.reduce((s, m) => s + m.items.length, 0);
          return (
            <button
              key={d.day}
              onClick={() => setOpenDay(i)}
              data-testid={`button-plan-day-${i}`}
              className="flex-shrink-0 transition hover-elevate"
              style={{
                borderRadius: 999,
                padding: "6px 14px",
                fontSize: 11, fontWeight: 700,
                letterSpacing: 0.8,
                background: active ? C.volt : (dayItems === 0 ? "transparent" : C.ink2),
                color: active ? C.ink : (dayItems === 0 ? C.t4 : C.t1),
                border: `1px solid ${active ? C.volt : (dayItems === 0 ? C.seam : C.seamB)}`,
                cursor: "pointer",
              }}
            >
              {d.day.slice(0, 3)}
            </button>
          );
        })}
      </div>

      {/* Macro strip */}
      <div
        style={{
          background: C.ink2,
          border: `1px solid ${C.seam}`,
          borderLeft: `3px solid ${C.volt}`,
          borderRadius: 12,
          padding: 10,
        }}
      >
        <div className="grid grid-cols-4 gap-1">
          {[
            { l: "Cal",     v: dayMacros.cal, goal: effCalGoal,     color: "var(--volt)" },
            { l: "Protein", v: dayMacros.p,   goal: effProteinGoal, color: "hsl(217,91%,60%)" },
            { l: "Carbs",   v: dayMacros.c,   goal: effCarbsGoal,   color: "hsl(38,92%,55%)" },
            { l: "Fat",     v: dayMacros.f,   goal: effFatGoal,     color: "hsl(280,90%,70%)" },
          ].map(s => {
            const over = s.v > s.goal;
            return (
              <div key={s.l} className="text-center" data-testid={`plan-macro-${s.l.toLowerCase()}`}>
                <div className="font-bebas text-lg leading-none" style={{ color: over ? "hsl(0,84%,60%)" : s.color }}>
                  {s.v}{s.l !== "Cal" ? "g" : ""}
                </div>
                <div className="mt-0.5 text-[8px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {s.l}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Meals */}
      {day.meals.map((meal, mi) => {
        const populated = meal.items.length > 0;
        return (
        <div
          key={mi}
          data-testid={`card-plan-meal-${mi}`}
          style={{
            overflow: "hidden",
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderLeft: populated ? `3px solid ${C.volt}` : `1px solid ${C.seam}`,
            borderRadius: 14,
          }}
        >
          <div
            className="flex items-center justify-between px-3 py-2"
            style={{
              background: tint(C.volt, populated ? 6 : 3),
              borderBottom: `1px solid ${C.seam}`,
            }}
          >
            <span
              className="font-bebas"
              style={{
                fontSize: 16, letterSpacing: 1.4,
                textTransform: "uppercase", color: C.volt,
              }}
            >
              {meal.name}
            </span>
            <div className="flex items-center gap-2">
              <span style={{ fontSize: 10, color: C.t4, fontWeight: 700, letterSpacing: 0.6 }}>
                {meal.items.length} item{meal.items.length === 1 ? "" : "s"}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAddingTo(addingTo === mi ? null : mi)}
                data-testid={`button-add-item-${mi}`}
              >
                <Plus className="h-3 w-3" /> Add
              </Button>
            </div>
          </div>

          {meal.items.map((item, ii) => {
            const isEditing = editingItem?.mi === mi && editingItem?.ii === ii;
            const isSwapping = swapTarget?.mi === mi && swapTarget?.ii === ii;
            const macro = scaledMacro(item, dbMacros);
            return (
              <div key={ii}>
                <div
                  className="flex items-center gap-2 px-3 py-2"
                  data-testid={`row-plan-item-${mi}-${ii}`}
                  style={{
                    borderBottom: ii < meal.items.length - 1 ? `1px solid ${C.seam}` : undefined,
                    background: isEditing || isSwapping ? tint(C.volt, 4) : undefined,
                  }}
                >
                  <button
                    onClick={() => updateItem(mi, ii, { locked: !item.locked })}
                    className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border ${
                      item.locked
                        ? "border-[hsl(28,90%,55%)]/50 bg-[hsl(28,90%,55%)]/10 text-[hsl(28,90%,55%)]"
                        : "border-border text-muted-foreground"
                    }`}
                    title={item.locked ? "Locked" : "Tap to lock"}
                    data-testid={`button-lock-${mi}-${ii}`}
                  >
                    {item.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = isEditing ? null : { mi, ii };
                      setEditingItem(next);
                      setSwapTarget(null);
                      if (next) { setEditQty(item.qty ?? ""); setEditNote(item.note ?? ""); }
                    }}
                    className="min-w-0 flex-1 text-left"
                    data-testid={`button-edit-${mi}-${ii}`}
                  >
                    <div className="truncate text-sm font-medium">{item.name}</div>
                    {(item.qty || item.note) && (
                      <div className="truncate text-[10px] text-muted-foreground">
                        {[item.qty, item.note].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    {macro && (
                      <div className="mt-0.5 flex gap-2 text-[9px] font-semibold opacity-80">
                        <span className="text-[hsl(217,91%,60%)]">{macro.p}p</span>
                        <span className="text-[hsl(38,92%,55%)]">{macro.c}c</span>
                        <span className="text-[hsl(280,90%,70%)]">{macro.f}f</span>
                        <span className="text-muted-foreground">{macro.cal}kcal</span>
                      </div>
                    )}
                  </button>
                  <Button
                    size="icon"
                    variant={isSwapping ? "default" : "outline"}
                    onClick={() => { setSwapTarget(isSwapping ? null : { mi, ii }); setEditingItem(null); }}
                    data-testid={`button-swap-${mi}-${ii}`}
                    title="Swap"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => removeItem(mi, ii)}
                    data-testid={`button-remove-${mi}-${ii}`}
                  >
                    <X className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>

                {isEditing && (
                  <div className="space-y-2 border-b bg-muted/20 px-3 py-2" data-testid={`panel-edit-${mi}-${ii}`}>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-1">
                        <Label className="text-[9px] uppercase tracking-wider text-muted-foreground">Quantity</Label>
                        <Input
                          value={editQty}
                          onChange={e => setEditQty(e.target.value)}
                          placeholder="e.g. 200g"
                          data-testid={`input-edit-qty-${mi}-${ii}`}
                        />
                      </div>
                      <div className="col-span-2">
                        <Label className="text-[9px] uppercase tracking-wider text-muted-foreground">Note / prep</Label>
                        <Input
                          value={editNote}
                          onChange={e => setEditNote(e.target.value)}
                          placeholder="e.g. grilled, no sauce"
                          data-testid={`input-edit-note-${mi}-${ii}`}
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => { updateItem(mi, ii, { qty: editQty, note: editNote }); setEditingItem(null); }}
                        data-testid={`button-save-edit-${mi}-${ii}`}
                      >Save</Button>
                      <Button size="sm" variant="outline" onClick={() => setEditingItem(null)} data-testid={`button-cancel-edit-${mi}-${ii}`}>Cancel</Button>
                    </div>
                  </div>
                )}

                {isSwapping && (
                  <div className="space-y-1.5 border-b bg-muted/20 px-3 py-2" data-testid={`panel-swap-${mi}-${ii}`}>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[hsl(217,91%,60%)]">Swap with…</div>
                    {getSwaps(item.name).map(s => (
                      <button
                        key={s}
                        onClick={() => swapItem(mi, ii, s)}
                        className="block w-full rounded-md border bg-card px-2.5 py-1.5 text-left text-sm hover-elevate"
                        data-testid={`button-swap-suggest-${mi}-${ii}-${s.toLowerCase().replace(/\s+/g, "-")}`}
                      >
                        <span className="mr-2 text-[hsl(217,91%,60%)]">→</span>{s}
                      </button>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <Input
                        value={customSwap}
                        onChange={e => setCustomSwap(e.target.value)}
                        placeholder="Type a custom swap…"
                        data-testid={`input-custom-swap-${mi}-${ii}`}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { if (customSwap.trim()) swapItem(mi, ii, customSwap.trim()); }}
                        data-testid={`button-use-custom-swap-${mi}-${ii}`}
                      >Use</Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {addingTo === mi && (
            <div className="space-y-2 border-t bg-[color-mix(in_srgb,var(--volt)_5%,transparent)] px-3 py-2" data-testid={`panel-add-${mi}`}>
              <div className="flex items-center justify-between">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--volt)]">
                  Add food to {meal.name}
                </div>
                <button
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg"
                  style={{ background: "rgba(73,100%,50%,0.1)", color: "var(--volt)" }}
                  onClick={() => { setBarcodeMealIndex(mi); setShowBarcodeScanner(true); }}
                  data-testid={`button-barcode-scan-${mi}`}
                  title="Scan barcode"
                >
                  <ScanLine size={12} /> Scan
                </button>
              </div>
              <div className="flex gap-2">
                <Input
                  value={newFoodName}
                  onChange={e => setNewFoodName(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") appendItem(mi, newFoodName); }}
                  placeholder="Food name or description…"
                  data-testid={`input-add-${mi}`}
                />
                <Button size="sm" onClick={() => appendItem(mi, newFoodName)} data-testid={`button-confirm-add-${mi}`}>Add</Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["Greek yogurt 200g", "Protein shake", "Oats 80g", "Chicken breast 150g", "Almonds 30g"].map(f => (
                  <button
                    key={f}
                    onClick={() => appendItem(mi, f)}
                    className="rounded-full border bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground hover-elevate"
                    data-testid={`button-quick-add-${mi}-${f.toLowerCase().replace(/\s+/g, "-")}`}
                  >{f}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        );
      })}

      {/* Bottom actions */}
      <div className="flex gap-2 pt-1">
        <Button variant="outline" className="flex-1" onClick={onAskDietitian} data-testid="button-plan-ask-dietitian">
          <MessageSquare className="h-3.5 w-3.5" /> Ask Dietitian
        </Button>
        <Button
          className="flex-1"
          onClick={() => deriveShopMutation.mutate()}
          disabled={deriveShopMutation.isPending}
          data-testid="button-plan-to-shop"
        >
          <ListPlus className="h-3.5 w-3.5" /> Generate shopping list
        </Button>
      </div>

      {/* Copy day dialog */}
      <Dialog open={copyOpen} onOpenChange={setCopyOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Copy {day.day} to…</DialogTitle>
          </DialogHeader>
          <div className="text-xs text-muted-foreground">Replaces all meals on the target day.</div>
          <div className="space-y-1.5">
            {plan.map((d, i) => i === openDay ? null : (
              <button
                key={d.day}
                onClick={() => copyDay(i)}
                className="flex w-full items-center justify-between rounded-lg border bg-card px-3 py-2 text-left hover-elevate"
                data-testid={`button-copy-target-${i}`}
              >
                <span className="text-sm font-semibold">{d.day}</span>
                <span className="text-[11px] text-muted-foreground">
                  {d.meals.reduce((s, m) => s + m.items.length, 0)} items →
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Barcode Scanner Modal */}
      {showBarcodeScanner && (
        <BarcodeScannerModal
          onFoodSelected={(food) => {
            if (barcodeMealIndex !== null) {
              appendItem(barcodeMealIndex, food.name);
            }
            setShowBarcodeScanner(false);
            setBarcodeMealIndex(null);
          }}
          onClose={() => { setShowBarcodeScanner(false); setBarcodeMealIndex(null); }}
        />
      )}
    </div>
  );
}

// ─── SHOPPING TAB ───────────────────────────────────────────
function ShoppingTab({
  externalSeed, onSeedConsumed,
}: {
  externalSeed: ShopCategories | null;
  onSeedConsumed: () => void;
}) {
  const { toast } = useToast();
  const { data: serverList, isLoading } = useQuery<ShoppingListRow | null>({
    queryKey: ["/api/nutrition/shopping-list"],
  });

  const [mode, setMode] = useState<"weekly" | "biweekly" | "freezer">("weekly");
  const [categories, setCategories] = useState<ShopCategories | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (hydrated || isLoading) return;
    if (serverList) {
      setMode(serverList.mode);
      setCategories(serverList.categories ?? {});
      setCheckedKeys(new Set(serverList.checkedKeys ?? []));
      setOpenCat(Object.keys(serverList.categories ?? {})[0] ?? null);
    } else {
      setCategories({});
    }
    setHydrated(true);
  }, [serverList, isLoading, hydrated]);

  const persistMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await apiRequest("PUT", "/api/nutrition/shopping-list", body);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/shopping-list"] });
    },
    onError: (e) => toast({ title: "Failed to save list", description: e instanceof Error ? e.message : "", variant: "destructive" }),
  });

  // Persist the dietitian-approved seed FIRST, then mark the seed consumed
  // and update the local view on success. If the PUT fails the seed stays
  // pending and the user can retry, so an approved list is never silently
  // lost on a refresh.
  useEffect(() => {
    if (!externalSeed) return;
    persistMutation.mutate(
      { categories: externalSeed, checkedKeys: [], source: "dietitian-ai" },
      {
        onSuccess: () => {
          setCategories(externalSeed);
          setCheckedKeys(new Set());
          setOpenCat(Object.keys(externalSeed)[0] ?? null);
          onSeedConsumed();
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSeed]);

  if (isLoading || !categories) {
    return <div className="space-y-3"><Skeleton className="h-14" /><Skeleton className="h-40" /></div>;
  }

  const allItems: { cat: string; idx: number; key: string; item: ShopItem }[] = [];
  Object.entries(categories).forEach(([cat, items]) =>
    items.forEach((it, idx) => allItems.push({ cat, idx, key: `${cat}:${idx}:${it.name}`, item: it })),
  );
  const totalItems = allItems.length;
  const totalChecked = allItems.filter(a => checkedKeys.has(a.key)).length;

  const toggleItem = (key: string) => {
    const next = new Set(checkedKeys);
    if (next.has(key)) next.delete(key); else next.add(key);
    setCheckedKeys(next);
    persistMutation.mutate({ checkedKeys: Array.from(next) });
  };
  const setModeAndPersist = (m: "weekly" | "biweekly" | "freezer") => {
    setMode(m);
    persistMutation.mutate({ mode: m });
  };
  const reset = () => {
    setCheckedKeys(new Set());
    persistMutation.mutate({ checkedKeys: [] });
    toast({ title: "List reset" });
  };
  const exportText = () => {
    const lines: string[] = ["Shopping list — " + mode];
    for (const [cat, items] of Object.entries(categories)) {
      lines.push("");
      lines.push(`# ${cat}`);
      items.forEach((it, idx) => {
        const key = `${cat}:${idx}:${it.name}`;
        const mark = checkedKeys.has(key) ? "[x]" : "[ ]";
        const qty = scaleQty(it.qty, mode);
        lines.push(`${mark} ${it.name}${qty ? ` — ${qty}` : ""}`);
      });
    }
    return lines.join("\n");
  };
  const handleShare = async () => {
    const text = exportText();
    const navAny = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    if (navAny.share) {
      try { await navAny.share({ title: "Shopping list", text }); return; } catch { /* fall through */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Shopping list copied" });
    } catch {
      toast({ title: "Could not copy", variant: "destructive" });
    }
  };
  const handleExport = () => {
    const blob = new Blob([exportText()], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shopping-list-${mode}-${getTodayStr()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="font-bebas text-2xl tracking-wide">SHOPPING LIST</div>

      {/* Mode selector */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { id: "weekly" as const,   l: "Weekly",     sub: "7-day shop" },
          { id: "biweekly" as const, l: "Bi-Weekly",  sub: "14-day bulk" },
          { id: "freezer" as const,  l: "Freezer",    sub: "Batch cook" },
        ].map(m => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setModeAndPersist(m.id)}
              className={`rounded-xl border p-2.5 text-center transition ${
                active
                  ? "border-[var(--volt)] bg-[color-mix(in_srgb,var(--volt)_10%,transparent)]"
                  : "border-border bg-card hover-elevate"
              }`}
              data-testid={`button-shop-mode-${m.id}`}
            >
              <div className={`font-bebas text-base tracking-wide ${active ? "text-[var(--volt)]" : ""}`}>
                {m.l}
              </div>
              <div className="text-[9px] text-muted-foreground">{m.sub}</div>
            </button>
          );
        })}
      </div>

      {mode === "freezer" && (
        <div className="rounded-xl border border-[hsl(217,91%,60%)]/30 bg-[hsl(217,91%,60%)]/5 p-3" data-testid="banner-freezer">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[hsl(217,91%,60%)]">
            Freezer Prep Mode
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            Quantities tripled for batch cooking. Plan for containers and freezer bags.
          </div>
        </div>
      )}

      {totalItems === 0 ? (
        <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground" data-testid="text-shop-empty">
          No items yet. Build a meal plan and tap Generate shopping list, or ask the Dietitian.
        </div>
      ) : (
        <>
          {/* Progress */}
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
              <span className="text-muted-foreground" data-testid="text-shop-progress">{totalChecked}/{totalItems} items checked</span>
              {totalChecked === totalItems && totalItems > 0 && (
                <span className="text-[var(--volt)]">✓ All done!</span>
              )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted/40">
              <div
                className="h-full rounded-full bg-[var(--volt)] transition-all"
                style={{ width: `${totalItems > 0 ? (totalChecked / totalItems) * 100 : 0}%` }}
              />
            </div>
          </div>

          {/* Categories */}
          <div className="space-y-2">
            {Object.entries(categories).map(([cat, items]) => {
              const open = openCat === cat;
              const catChecked = items.filter((_, idx) => checkedKeys.has(`${cat}:${idx}:${items[idx].name}`)).length;
              return (
                <div key={cat} data-testid={`section-shop-${cat.toLowerCase()}`}>
                  <button
                    onClick={() => setOpenCat(open ? null : cat)}
                    className="flex w-full items-center justify-between rounded-lg px-1 py-2 hover-elevate"
                    data-testid={`button-toggle-cat-${cat.toLowerCase()}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bebas text-base capitalize tracking-wide">{cat}</span>
                      <Badge variant="outline" className="text-[9px]">
                        {catChecked}/{items.length}
                      </Badge>
                    </div>
                    <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
                  </button>
                  {open && (
                    <div className="overflow-hidden rounded-xl border bg-card">
                      {items.map((it, idx) => {
                        const key = `${cat}:${idx}:${it.name}`;
                        const checked = checkedKeys.has(key);
                        return (
                          <button
                            key={key}
                            onClick={() => toggleItem(key)}
                            className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${
                              idx < items.length - 1 ? "border-b" : ""
                            } ${checked ? "bg-[color-mix(in_srgb,var(--volt)_5%,transparent)]" : "hover-elevate"}`}
                            data-testid={`row-shop-${cat.toLowerCase()}-${idx}`}
                          >
                            <div className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border ${
                              checked
                                ? "border-[var(--volt)] bg-[var(--volt)]"
                                : "border-border"
                            }`}>
                              {checked && <Check className="h-3 w-3 text-[hsl(220,40%,8%)]" />}
                            </div>
                            <span className={`flex-1 text-sm ${checked ? "text-muted-foreground line-through" : ""}`}>
                              {it.name}
                            </span>
                            {it.qty && (
                              <span className="rounded-md border bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                {scaleQty(it.qty, mode)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer actions */}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={handleShare} data-testid="button-shop-share">
              <Share2 className="h-3.5 w-3.5" /> Share
            </Button>
            <Button variant="outline" className="flex-1" onClick={reset} data-testid="button-shop-reset">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
            <Button className="flex-1" onClick={handleExport} data-testid="button-shop-export">
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── MEAL PLAN WIZARD ───────────────────────────────────────
const WIZARD_DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Coerce whatever the AI returned into exactly 7 ordered PlanDays so the
// stored meal plan always has the shape the editor + shopping list expect.
function normalizeTo7Days(input: PlanDay[]): PlanDay[] {
  const out: PlanDay[] = [];
  for (let i = 0; i < 7; i++) {
    const src = input[i];
    if (src && typeof src === "object") {
      out.push({
        day: typeof src.day === "string" && src.day.trim() ? src.day : WIZARD_DAY_NAMES[i],
        meals: Array.isArray(src.meals) ? src.meals.map(m => ({
          name: typeof m?.name === "string" ? m.name : "Meal",
          items: Array.isArray(m?.items)
            ? m.items.map(it => ({
                name: typeof it?.name === "string" ? it.name : String(it ?? ""),
                qty: it?.qty == null ? undefined : String(it.qty),
                note: it?.note == null ? undefined : String(it.note),
                locked: typeof it?.locked === "boolean" ? it.locked : undefined,
              }))
            : [],
        })) : [],
        macros: src.macros && typeof src.macros === "object"
          ? {
              cal: Number(src.macros.cal) || 0,
              p:   Number(src.macros.p)   || 0,
              c:   Number(src.macros.c)   || 0,
              f:   Number(src.macros.f)   || 0,
            }
          : { cal: 0, p: 0, c: 0, f: 0 },
      });
    } else {
      out.push({ day: WIZARD_DAY_NAMES[i], meals: [], macros: { cal: 0, p: 0, c: 0, f: 0 } });
    }
  }
  return out;
}

const VOLT_GREEN = "hsl(142,71%,51%)";
const VOLT_VOLT  = "var(--volt)";
const WIZARD_GOAL_OPTIONS = [
  { id: "muscle", label: "Build Muscle",     sub: "High protein, caloric surplus" },
  { id: "fat",    label: "Lose Fat",         sub: "Deficit, preserve muscle" },
  { id: "recomp", label: "Body Recomp",      sub: "Simultaneous cut & build" },
  { id: "perf",   label: "Peak Performance", sub: "Fuel training, maximize output" },
  { id: "health", label: "General Health",   sub: "Balanced, sustainable eating" },
];
const WIZARD_STYLE_OPTIONS = [
  "Standard (no restrictions)", "High protein", "Low carb / keto", "Mediterranean",
  "Paleo", "Vegetarian", "Vegan", "Intermittent fasting",
];
const WIZARD_AVOID_OPTIONS = [
  "Gluten", "Dairy", "Eggs", "Nuts", "Shellfish", "Red meat",
  "Pork", "Soy", "Fish", "Raw vegetables", "Spicy food",
];
const WIZARD_BUDGET_OPTIONS = [
  { id: "low",  label: "Budget",   sub: "~$50/wk",      detail: "Whole grains, eggs, canned protein, seasonal veg" },
  { id: "mid",  label: "Moderate", sub: "$75–100/wk",   detail: "Lean meats, fresh produce, quality staples" },
  { id: "high", label: "Premium",  sub: "$120+/wk",     detail: "Grass-fed, organic, specialty proteins, variety" },
];
const WIZARD_PREP_OPTIONS = [
  { id: "minimal",  label: "Minimal",          sub: "<20 min/day",   detail: "Mostly quick-prep, batch-friendly meals" },
  { id: "moderate", label: "Moderate",         sub: "30–45 min/day", detail: "Some cooking, mix of fresh and prepped" },
  { id: "enjoy",    label: "I enjoy cooking",  sub: "1h+/day",       detail: "Full recipes, variety, culinary exploration" },
];

// Map a stored profile.goalSubType / goalType onto the wizard's goal
// option ids. Returns "" when no confident mapping exists, in which
// case the wizard falls back to the goal-picker step so the athlete
// always confirms an objective before generation.
function profileGoalToWizardId(p: UserProfile | undefined | null): string {
  if (!p) return "";
  const sub = (p.goalSubType ?? "").toLowerCase();
  if (sub === "lose_weight" || sub === "lose_fat_percent") return "fat";
  if (sub === "gain_muscle") return "muscle";
  if (sub === "recomp") return "recomp";
  if (sub === "maintain") return "health";
  // Pathway is a coarser fallback when goalSubType wasn't captured.
  const pw = (p.pathway ?? "").toLowerCase();
  if (pw === "fatloss") return "fat";
  if (pw === "hypertrophy" || pw === "strength" || pw === "powerbuilding") return "muscle";
  if (pw === "recomp") return "recomp";
  if (pw === "performance" || pw === "athletic") return "perf";
  return "";
}

// Pre-select wizard chips that match the athlete's saved
// dietary_prefs / dietary_restrictions from onboarding. Loose,
// case-insensitive substring matching so "high-protein" stored on the
// profile lights up the "High protein" chip without exact equality.
function matchOptions(saved: string[] | null | undefined, options: string[]): string[] {
  if (!saved || saved.length === 0) return [];
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const savedNorm = saved.map(norm);
  return options.filter(opt => {
    const o = norm(opt);
    return savedNorm.some(s => o === s || o.includes(s) || s.includes(o));
  });
}

function MealPlanWizard({
  onClose, onPlanReady, calGoal, proteinGoal,
}: {
  onClose: () => void;
  onPlanReady: (days: PlanDay[]) => void;
  calGoal: number;
  proteinGoal: number;
}) {
  const { toast } = useToast();
  // Read the athlete's profile so onboarding-captured pathway, goal
  // and dietary prefs pre-fill the wizard. We read it from cache if
  // the parent NutritionPage already fetched it (always true in the
  // current shell), so this is effectively a synchronous lookup.
  const { data: profile } = useQuery<UserProfile>({ queryKey: ["/api/profile"] });
  // Per Task #395: only skip the goal-picker when BOTH pathway and a
  // goalType/goalSubType are on file — partial profile data must still
  // surface the picker so the athlete confirms an objective.
  const hasProfileObjective = !!(profile?.pathway && (profile?.goalType || profile?.goalSubType));
  const profileGoalId = hasProfileObjective ? profileGoalToWizardId(profile) : "";
  const hasProfileGoal = !!profileGoalId;
  // When pathway+goal are already on file we skip the goal-picker
  // step and start at preferences (1). Otherwise we keep the existing
  // 5-step flow.
  const startStep = hasProfileGoal ? 1 : 0;
  const [step, setStep] = useState(startStep);
  const [goal, setGoal] = useState(profileGoalId);
  const [styles, setStyles] = useState<string[]>(() => matchOptions(profile?.dietaryPrefs ?? null, WIZARD_STYLE_OPTIONS));
  const [avoids, setAvoids] = useState<string[]>(() => matchOptions(profile?.dietaryRestrictions ?? null, WIZARD_AVOID_OPTIONS));
  const [budget, setBudget] = useState("mid");
  const [prepTime, setPrepTime] = useState("moderate");
  const [mealsPerDay, setMealsPerDay] = useState(3);
  const [includeSnacks, setIncSnacks] = useState(true);
  const [calorieAdj, setCalAdj] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [genStep, setGenStep] = useState(0);
  const [genError, setGenError] = useState(false);
  const [generatedPlan, setGenPlan] = useState<PlanDay[] | null>(null);
  const [customAvoid, setCustomAvoid] = useState("");

  // If profile loads after the initial render (cache miss), back-fill
  // the goal/styles/avoids without overwriting anything the user has
  // already toggled this session.
  useEffect(() => {
    if (!profile) return;
    // Same gate as the initial render: don't auto-advance the wizard
    // unless both pathway and goalType/goalSubType are on file.
    if (!goal && hasProfileObjective && profileGoalId) {
      setGoal(profileGoalId);
      if (step === 0) setStep(1);
    }
    if (styles.length === 0) {
      const m = matchOptions(profile.dietaryPrefs ?? null, WIZARD_STYLE_OPTIONS);
      if (m.length) setStyles(m);
    }
    if (avoids.length === 0) {
      const m = matchOptions(profile.dietaryRestrictions ?? null, WIZARD_AVOID_OPTIONS);
      if (m.length) setAvoids(m);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const GEN_STEPS = [
    "Analyzing your preferences…",
    "Calculating macro targets…",
    "Selecting food combinations…",
    "Balancing nutrients across 7 days…",
    "Optimizing meal timing…",
    "Finalizing your plan…",
  ];

  const toggleArr = (arr: string[], setArr: (v: string[]) => void, val: string) =>
    setArr(arr.includes(val) ? arr.filter(x => x !== val) : [...arr, val]);

  useEffect(() => {
    if (step !== 5) return;
    setGenerating(true);
    setGenStep(0);
    setGenError(false);
    setGenPlan(null);

    // Cancellation guard: the user can close the overlay or hit Back mid-flight.
    // We don't want to apply state updates from a stale generation.
    let cancelled = false;
    let finishTimer: ReturnType<typeof setTimeout> | null = null;
    let i = 0;
    const interval = setInterval(() => {
      i++;
      setGenStep(prev => Math.min(prev + 1, GEN_STEPS.length - 1));
      if (i >= GEN_STEPS.length - 1) clearInterval(interval);
    }, 600);

    const goalLabel = WIZARD_GOAL_OPTIONS.find(g => g.id === goal)?.label || goal;
    const targetCalories = calGoal + calorieAdj;
    const prompt = [
      `Build me a complete 7-day meal plan tailored to:`,
      `- Goal: ${goalLabel}`,
      `- Eating style: ${styles.length ? styles.join(", ") : "standard, no restrictions"}`,
      `- Avoid / allergies: ${avoids.length ? avoids.join(", ") : "none"}`,
      `- Weekly grocery budget: ${WIZARD_BUDGET_OPTIONS.find(b => b.id === budget)?.label}`,
      `- Daily prep time: ${WIZARD_PREP_OPTIONS.find(p => p.id === prepTime)?.label}`,
      `- ${mealsPerDay} meals per day${includeSnacks ? " plus snacks" : ""}`,
      `- Calorie target: ${targetCalories} kcal/day`,
      `- Protein target: ${proteinGoal}g/day`,
      ``,
      `Make it specific (e.g. "Chicken breast 180g"), realistic, varied across the week.`,
    ].join("\n");

    (async () => {
      try {
        const res = await apiRequest("POST", "/api/nutrition/dietitian/message", {
          content: prompt,
          requestPlan: true,
          silent: true,
        });
        const data = await res.json() as ChatSendResponse;
        if (cancelled) return;
        clearInterval(interval);
        setGenStep(GEN_STEPS.length - 1);
        const raw = data.proposedPlan?.days;
        finishTimer = setTimeout(() => {
          if (cancelled) return;
          if (Array.isArray(raw) && raw.length > 0) {
            setGenPlan(normalizeTo7Days(raw));
          } else {
            setGenError(true);
          }
          setGenerating(false);
        }, 600);
      } catch (e) {
        if (cancelled) return;
        clearInterval(interval);
        setGenerating(false);
        setGenError(true);
        toast({
          title: "Couldn't generate plan",
          description: e instanceof Error ? e.message : "Try again",
          variant: "destructive",
        });
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(interval);
      if (finishTimer) clearTimeout(finishTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const canNext = () => (step === 0 ? !!goal : true);
  // Progress excludes any steps we skipped at the front. Steps 0..4
  // are the input screens (5 is the generate/result screen, where the
  // bar is hidden), so the bar fills to 100% on the last input step
  // regardless of whether step 0 was skipped.
  const progress = ((step - startStep) / (4 - startStep)) * 100;
  const titles = [
    { t: "WHAT'S YOUR GOAL?",          s: "This shapes every meal we build for you." },
    { t: "HOW DO YOU EAT?",            s: "We'll match your preferences, not fight them." },
    { t: "ANYTHING OFF THE TABLE?",    s: "Allergies, dislikes, hard no's." },
    { t: "GROCERY BUDGET & PREP TIME", s: "Realistic plans only." },
    { t: "MEAL STRUCTURE",             s: "How many meals and when do you eat?" },
  ];

  return (
    <div className="fixed inset-0 z-[300] flex flex-col bg-background" data-testid="overlay-meal-plan-wizard">
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-12">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground"
            data-testid="button-wizard-cancel"
          >
            <X className="h-4 w-4" /> Cancel
          </button>
          <div className="text-[11px] font-bold text-muted-foreground">
            {step < 5 ? `${step - startStep + 1} of ${5 - startStep}` : ""}
          </div>
          {step > startStep && step < 5 ? (
            <button
              onClick={() => setStep(s => Math.max(startStep, s - 1))}
              className="text-xs font-bold text-muted-foreground"
              data-testid="button-wizard-back"
            >Back</button>
          ) : <div className="w-12" />}
        </div>

        {/* Progress bar */}
        {step < 5 && (
          <div className="mx-5 mt-3 h-[3px] overflow-hidden rounded-full bg-muted/40">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${progress}%`, background: VOLT_GREEN, boxShadow: `0 0 8px ${VOLT_GREEN}` }}
              data-testid="bar-wizard-progress"
            />
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 pt-6 pb-32">
          {step < 5 && (
            <>
              <div className="font-bebas text-3xl leading-none tracking-wide">{titles[step].t}</div>
              <div className="mt-1 mb-5 text-[13px] leading-relaxed text-muted-foreground">{titles[step].s}</div>
            </>
          )}

          {/* Step 0: Goal */}
          {step === 0 && (
            <div className="space-y-2.5">
              {WIZARD_GOAL_OPTIONS.map(g => {
                const sel = goal === g.id;
                return (
                  <button
                    key={g.id}
                    onClick={() => setGoal(g.id)}
                    className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                      sel
                        ? "border-[hsl(142,71%,51%)]/50 bg-[hsl(142,71%,51%)]/10"
                        : "border-border bg-card hover-elevate"
                    }`}
                    data-testid={`button-wizard-goal-${g.id}`}
                  >
                    <div className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border ${
                      sel ? "border-[hsl(142,71%,51%)]/40 bg-[hsl(142,71%,51%)]/20" : "border-border bg-muted/30"
                    }`}>
                      {sel ? <Check className="h-5 w-5" style={{ color: VOLT_GREEN }} /> : <Sparkles className="h-4 w-4 text-muted-foreground" />}
                    </div>
                    <div>
                      <div className="font-bebas text-xl tracking-wide" style={{ color: sel ? VOLT_GREEN : undefined }}>
                        {g.label}
                      </div>
                      <div className="text-xs text-muted-foreground">{g.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Step 1: Style + calorie adj */}
          {step === 1 && (
            <>
              <div className="text-[11px] text-muted-foreground mb-3">Select all that apply — or skip to use standard.</div>
              <div className="flex flex-wrap gap-2">
                {WIZARD_STYLE_OPTIONS.map(s => {
                  const sel = styles.includes(s);
                  return (
                    <button
                      key={s}
                      onClick={() => toggleArr(styles, setStyles, s)}
                      className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition ${
                        sel
                          ? "border-[hsl(142,71%,51%)]/50 bg-[hsl(142,71%,51%)]/10 text-[hsl(142,71%,51%)]"
                          : "border-border bg-card text-muted-foreground hover-elevate"
                      }`}
                      data-testid={`chip-wizard-style-${s.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}`}
                    >{s}</button>
                  );
                })}
              </div>

              <div className="mt-7 rounded-2xl border bg-card p-4" data-testid="card-wizard-calorie-adj">
                <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Calorie Target Adjustment
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-bebas text-3xl leading-none" style={{ color: VOLT_GREEN }}>
                    {calGoal + calorieAdj}
                  </span>
                  <span className="text-xs text-muted-foreground">kcal/day</span>
                  {calorieAdj !== 0 && (
                    <span className={`text-[11px] font-bold ${calorieAdj > 0 ? "text-[hsl(28,90%,55%)]" : "text-[hsl(217,91%,60%)]"}`}>
                      {calorieAdj > 0 ? "+" : ""}{calorieAdj}
                    </span>
                  )}
                </div>
                <input
                  type="range" min={-500} max={500} step={50} value={calorieAdj}
                  onChange={e => setCalAdj(parseInt(e.target.value))}
                  className="mt-3 w-full"
                  data-testid="slider-wizard-cal-adj"
                />
                <div className="mt-1 flex justify-between text-[9px] text-muted-foreground">
                  <span>−500 (cut)</span><span>Maintenance</span><span>+500 (bulk)</span>
                </div>
              </div>
            </>
          )}

          {/* Step 2: Avoid */}
          {step === 2 && (
            <>
              <div className="text-[11px] text-muted-foreground mb-3">Nothing selected = no restrictions.</div>
              <div className="flex flex-wrap gap-2">
                {WIZARD_AVOID_OPTIONS.map(a => {
                  const sel = avoids.includes(a);
                  return (
                    <button
                      key={a}
                      onClick={() => toggleArr(avoids, setAvoids, a)}
                      className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition ${
                        sel
                          ? "border-[hsl(0,84%,60%)]/50 bg-[hsl(0,84%,60%)]/10 text-[hsl(0,84%,60%)]"
                          : "border-border bg-card text-muted-foreground hover-elevate"
                      }`}
                      data-testid={`chip-wizard-avoid-${a.toLowerCase().replace(/\s+/g, "-")}`}
                    >{sel ? "✕ " : ""}{a}</button>
                  );
                })}
              </div>
              <div className="mt-5 rounded-xl border bg-card p-3.5">
                <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground mb-2">
                  Anything else?
                </div>
                <Input
                  value={customAvoid}
                  onChange={e => setCustomAvoid(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && customAvoid.trim()) {
                      toggleArr(avoids, setAvoids, customAvoid.trim());
                      setCustomAvoid("");
                    }
                  }}
                  placeholder="e.g. mushrooms, cilantro, Brussels sprouts…"
                  data-testid="input-wizard-custom-avoid"
                />
                <div className="mt-1.5 text-[10px] text-muted-foreground">Press Enter to add</div>
              </div>
            </>
          )}

          {/* Step 3: Budget + prep */}
          {step === 3 && (
            <>
              <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground mb-2.5">
                Weekly Budget
              </div>
              <div className="space-y-2 mb-5">
                {WIZARD_BUDGET_OPTIONS.map(b => {
                  const sel = budget === b.id;
                  return (
                    <button
                      key={b.id}
                      onClick={() => setBudget(b.id)}
                      className={`flex w-full flex-col rounded-2xl border p-3.5 text-left transition ${
                        sel ? "border-[hsl(142,71%,51%)]/40 bg-[hsl(142,71%,51%)]/10" : "border-border bg-card hover-elevate"
                      }`}
                      data-testid={`button-wizard-budget-${b.id}`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="font-bebas text-lg tracking-wide" style={{ color: sel ? VOLT_GREEN : undefined }}>
                          {b.label}
                        </div>
                        <div className="font-bebas text-base" style={{ color: sel ? VOLT_GREEN : "hsl(var(--muted-foreground))" }}>
                          {b.sub}
                        </div>
                      </div>
                      <div className="text-[11px] leading-relaxed text-muted-foreground">{b.detail}</div>
                    </button>
                  );
                })}
              </div>

              <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground mb-2.5">
                Daily Prep Time
              </div>
              <div className="space-y-2">
                {WIZARD_PREP_OPTIONS.map(p => {
                  const sel = prepTime === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setPrepTime(p.id)}
                      className={`flex w-full flex-col rounded-2xl border p-3.5 text-left transition ${
                        sel ? "border-[hsl(142,71%,51%)]/40 bg-[hsl(142,71%,51%)]/10" : "border-border bg-card hover-elevate"
                      }`}
                      data-testid={`button-wizard-prep-${p.id}`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="font-bebas text-lg tracking-wide" style={{ color: sel ? VOLT_GREEN : undefined }}>
                          {p.label}
                        </div>
                        <div className="font-bebas text-base" style={{ color: sel ? VOLT_GREEN : "hsl(var(--muted-foreground))" }}>
                          {p.sub}
                        </div>
                      </div>
                      <div className="text-[11px] text-muted-foreground">{p.detail}</div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Step 4: Meal structure */}
          {step === 4 && (
            <>
              <div className="rounded-2xl border bg-card p-5">
                <div className="text-center text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground mb-3">
                  Meals Per Day
                </div>
                <div className="flex items-center">
                  <button
                    onClick={() => setMealsPerDay(m => Math.max(2, m - 1))}
                    className="flex h-14 w-14 items-center justify-center rounded-l-xl border bg-muted/30 font-bebas text-2xl text-muted-foreground"
                    data-testid="button-wizard-meals-dec"
                  >−</button>
                  <div className="flex h-14 flex-1 items-center justify-center border-y bg-muted/10">
                    <span className="font-bebas text-4xl leading-none" style={{ color: VOLT_GREEN }} data-testid="text-wizard-meals-count">
                      {mealsPerDay}
                    </span>
                  </div>
                  <button
                    onClick={() => setMealsPerDay(m => Math.min(6, m + 1))}
                    className="flex h-14 w-14 items-center justify-center rounded-r-xl border bg-muted/30 font-bebas text-2xl text-muted-foreground"
                    data-testid="button-wizard-meals-inc"
                  >+</button>
                </div>
                <div className="mt-2 text-center text-[11px] text-muted-foreground">
                  {mealsPerDay === 2 ? "Breakfast + Dinner only"
                    : mealsPerDay === 3 ? "Breakfast, Lunch, Dinner"
                    : mealsPerDay === 4 ? "3 meals + 1 snack"
                    : mealsPerDay === 5 ? "3 meals + 2 snacks"
                    : "6 small meals"}
                </div>
              </div>

              <button
                onClick={() => setIncSnacks(s => !s)}
                className={`mt-3 flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                  includeSnacks ? "border-[hsl(142,71%,51%)]/40 bg-[hsl(142,71%,51%)]/5" : "border-border bg-card"
                }`}
                data-testid="button-wizard-toggle-snacks"
              >
                <div className={`relative h-6 w-11 flex-shrink-0 rounded-full transition ${
                  includeSnacks ? "bg-[hsl(142,71%,51%)]" : "bg-muted"
                }`}>
                  <div
                    className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all"
                    style={{ left: includeSnacks ? "22px" : "2px" }}
                  />
                </div>
                <div>
                  <div className="text-sm font-bold">Include Snacks</div>
                  <div className="text-[11px] text-muted-foreground">Protein-focused snacks between meals</div>
                </div>
              </button>

              <div className="mt-3 rounded-xl border border-[hsl(142,71%,51%)]/20 bg-[hsl(142,71%,51%)]/5 p-3.5">
                <div className="text-[9px] font-bold uppercase tracking-[0.12em] mb-2.5" style={{ color: VOLT_GREEN }}>
                  Your Plan Summary
                </div>
                {[
                  { k: "Goal",     v: WIZARD_GOAL_OPTIONS.find(g => g.id === goal)?.label || "—" },
                  { k: "Calories", v: `${calGoal + calorieAdj} kcal/day` },
                  { k: "Style",    v: styles.length ? styles.join(", ") : "Standard" },
                  { k: "Avoids",   v: avoids.length ? avoids.join(", ") : "None" },
                  { k: "Budget",   v: WIZARD_BUDGET_OPTIONS.find(b => b.id === budget)?.label || "Moderate" },
                  { k: "Meals",    v: `${mealsPerDay}/day${includeSnacks ? " + snacks" : ""}` },
                ].map(s => (
                  <div key={s.k} className="flex justify-between border-b border-white/5 py-1.5 last:border-b-0">
                    <span className="text-[11px] text-muted-foreground">{s.k}</span>
                    <span className="max-w-[60%] truncate text-right text-[11px] font-bold">{s.v}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Step 5: Generate / ready / error */}
          {step === 5 && (
            <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
              {generating && !generatedPlan && !genError && (
                <>
                  <div className="relative mb-8 h-28 w-28">
                    <div className="absolute inset-0 animate-spin rounded-full border-4 border-muted/30 border-t-[hsl(142,71%,51%)]" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Sparkles className="h-7 w-7" style={{ color: VOLT_GREEN }} />
                    </div>
                  </div>
                  <div className="font-bebas text-2xl tracking-wide">BUILDING YOUR PLAN</div>
                  <div className="mt-2 mb-7 min-h-[22px] text-sm" style={{ color: VOLT_GREEN }} data-testid="text-wizard-gen-status">
                    {GEN_STEPS[genStep]}
                  </div>
                  <div className="w-full max-w-[300px] space-y-2">
                    {GEN_STEPS.slice(0, -1).map((s, i) => (
                      <div key={i} className="flex items-center gap-2.5">
                        <div className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border ${
                          i <= genStep ? "border-[hsl(142,71%,51%)]/40 bg-[hsl(142,71%,51%)]/20" : "border-border bg-muted/20"
                        }`}>
                          {i < genStep && <Check className="h-3 w-3" style={{ color: VOLT_GREEN }} />}
                          {i === genStep && <div className="h-1.5 w-1.5 rounded-full" style={{ background: VOLT_GREEN }} />}
                        </div>
                        <span className={`text-xs ${i <= genStep ? "text-foreground/90" : "text-muted-foreground"}`}>{s}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {!generating && generatedPlan && (
                <div className="w-full" data-testid="panel-wizard-plan-ready">
                  <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-[hsl(142,71%,51%)]/40 bg-[hsl(142,71%,51%)]/10">
                    <Check className="h-9 w-9" style={{ color: VOLT_GREEN }} />
                  </div>
                  <div className="font-bebas text-3xl tracking-wide">PLAN READY</div>
                  <div className="mt-1.5 mb-6 text-sm text-muted-foreground">
                    {generatedPlan.length}-day plan generated · personalized to your preferences
                  </div>

                  <div className="mb-5 rounded-2xl border bg-card p-3.5 text-left">
                    <div className="text-[9px] font-bold uppercase tracking-[0.12em] mb-2.5" style={{ color: VOLT_GREEN }}>
                      Preview
                    </div>
                    {generatedPlan.slice(0, 2).map((d, i) => (
                      <div key={i} className={i < 1 ? "mb-2.5" : ""}>
                        <div className="text-xs font-bold mb-1">{d.day}
                          {d.macros && (
                            <span className="ml-2 font-bebas text-sm" style={{ color: VOLT_GREEN }}>
                              {d.macros.cal} kcal
                            </span>
                          )}
                        </div>
                        {d.meals.slice(0, 2).map((m, mi) => (
                          <div key={mi} className="mb-0.5 text-[11px] text-muted-foreground">
                            <span className="font-semibold text-foreground/80">{m.name}:</span>{" "}
                            {m.items.slice(0, 2).map(it => it.name).join(", ")}
                            {m.items.length > 2 ? "…" : ""}
                          </div>
                        ))}
                      </div>
                    ))}
                    {generatedPlan.length > 2 && (
                      <div className="mt-1.5 text-[11px] text-muted-foreground">
                        + {generatedPlan.length - 2} more days…
                      </div>
                    )}
                  </div>

                  <Button
                    className="h-12 w-full font-bebas text-lg tracking-[0.15em]"
                    style={{ background: VOLT_VOLT, color: "hsl(220,40%,8%)" }}
                    onClick={() => onPlanReady(generatedPlan)}
                    data-testid="button-wizard-approve"
                  >
                    APPROVE & VIEW PLAN
                  </Button>
                  <Button
                    variant="outline" className="mt-2 h-10 w-full text-xs font-bold"
                    onClick={() => { setStep(4); setGenPlan(null); }}
                    data-testid="button-wizard-regenerate"
                  >Adjust preferences & regenerate</Button>
                </div>
              )}

              {genError && !generating && (
                <div className="text-center" data-testid="panel-wizard-error">
                  <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[hsl(0,84%,60%)]" />
                  <div className="font-bebas text-2xl tracking-wide">GENERATION FAILED</div>
                  <div className="mt-2 mb-6 text-sm leading-relaxed text-muted-foreground">
                    Couldn't reach the AI dietitian. Check your connection and try again.
                  </div>
                  <Button
                    variant="outline" className="h-12 w-full font-bebas text-base tracking-[0.15em]"
                    style={{ borderColor: `${VOLT_GREEN}40`, color: VOLT_GREEN }}
                    onClick={() => { setStep(4); setGenError(false); }}
                    data-testid="button-wizard-retry"
                  >← GO BACK & RETRY</Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky bottom CTA */}
        {step < 5 && (
          <div className="absolute bottom-0 left-0 right-0 mx-auto max-w-[430px] px-5 pb-9 pt-3"
            style={{ background: "linear-gradient(transparent, hsl(var(--background)) 40%)" }}>
            <Button
              onClick={() => { if (canNext()) setStep(s => s + 1); }}
              disabled={!canNext()}
              className="h-14 w-full font-bebas text-xl tracking-[0.15em]"
              style={{ background: canNext() ? VOLT_VOLT : undefined, color: canNext() ? "hsl(220,40%,8%)" : undefined }}
              data-testid="button-wizard-continue"
            >
              {step === 4 ? "GENERATE MY PLAN →" : "CONTINUE →"}
            </Button>
            {step === 0 && (
              <div className="mt-2.5 text-center text-[11px] text-muted-foreground">
                You can change this anytime
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── HERO KPI cell — matches Exercises/Library hero strip ─────────
function NutritionHeroKpi({
  val, sub, color, borderRight, testId,
}: {
  val: number | string;
  sub: string;
  color: string;
  borderRight: boolean;
  testId: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        padding: "12px 6px",
        textAlign: "center",
        borderRight: borderRight ? `1px solid ${C.seamB}` : "none",
        minWidth: 0,
      }}
      data-testid={testId}
    >
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 22, color, lineHeight: 1, fontVariantNumeric: "tabular-nums",
        }}
      >
        {val}
      </div>
      <div
        style={{
          fontSize: 9, fontWeight: 600, color: C.t4,
          textTransform: "uppercase", letterSpacing: 0.7, marginTop: 2,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}
      >
        {sub}
      </div>
    </div>
  );
}

// Task #414 — Retimed fueling cues when an athlete is on shift. Self-hides
// when no active shift window. Slot kcal/macros come straight from the
// shared circadian module (server-authoritative) so we don't duplicate
// the math client-side.
function ShiftMealTimingCard() {
  const q = useQuery<{ plan: { slots: Array<{ key: string; label: string; cue: string; timeIso: string; kcal: number; proteinG: number; carbsG: number; fatG: number }> } | null }>({
    queryKey: ["/api/shift/meal-timing"],
  });
  const slots = q.data?.plan?.slots;
  if (!slots || slots.length === 0) return null;
  return (
    <div
      data-testid="card-shift-meal-timing"
      style={{ background: "rgba(245,158,11,.06)", border: "1px solid rgba(245,158,11,.35)", borderLeft: "3px solid #f59e0b", borderRadius: 12, padding: 14 }}
    >
      <div className="flex items-center justify-between">
        <div style={{ fontFamily: "var(--font-display)", fontSize: 16, color: "#f59e0b", letterSpacing: 1.2 }}>
          Retimed Fueling — On Shift
        </div>
        <span data-testid="badge-meal-timing-applied" style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: "#f59e0b", background: "rgba(245,158,11,.14)", borderRadius: 6, padding: "3px 7px" }}>
          Auto-applied
        </span>
      </div>
      <div style={{ color: "#aaa", fontSize: 11.5, marginBottom: 10 }}>
        Your active schedule today — same daily totals, repositioned around your shift window and kept in sync with your targets.
      </div>
      <div className="space-y-2">
        {slots.map(s => (
          <div
            key={s.key}
            data-testid={`slot-shift-meal-${s.key}`}
            className="flex items-start gap-3 p-2 rounded"
            style={{ background: "rgba(0,0,0,.3)", border: "1px solid rgba(255,255,255,.08)" }}
          >
            <div style={{ width: 56, fontFamily: "var(--font-display)", color: "#f59e0b", fontSize: 13 }}>
              {new Date(s.timeIso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </div>
            <div className="flex-1 min-w-0">
              <div style={{ color: "#fff", fontSize: 12, fontWeight: 600 }}>{s.label}</div>
              <div style={{ color: "#aaa", fontSize: 11, lineHeight: 1.4 }}>{s.cue}</div>
            </div>
            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: "#bbb", fontSize: 11 }}>
              <div>{s.kcal} cal</div>
              <div>P{s.proteinG} · C{s.carbsG} · F{s.fatG}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Today's fuel adjustment — surfaces the Daily Synthesis nutrition directive on
// the nutrition page so the athlete sees, e.g., "+400 kcal — low energy
// availability" right where they log food. Closes the synthesis→nutrition loop
// without mutating the macro engine. Self-hides when there's no adjustment.
function SynthesisFuelBanner() {
  const { data } = useQuery<{ nutrition: { kcalDelta: number; note: string }; priority: string }>({
    queryKey: ["/api/daily-synthesis"],
    refetchOnWindowFocus: false,
  });
  if (!data?.nutrition) return null;
  const delta = data.nutrition.kcalDelta;
  if (delta === 0) return null;
  const accent = delta > 0 ? C.amber : C.sapphire;
  return (
    <div data-testid="card-synthesis-fuel" style={{ borderRadius: 14, background: C.ink2, border: `1px solid ${C.seamB}`, borderLeft: `3px solid ${accent}`, padding: 13 }}>
      <div className="flex items-center gap-2">
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: accent }}>Today's fuel</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: accent }}>{delta > 0 ? `+${delta}` : delta} kcal</span>
      </div>
      <p style={{ fontSize: 12, color: C.t2, marginTop: 4, lineHeight: 1.4 }}>{data.nutrition.note}</p>
    </div>
  );
}

// Hydration tracker — ring + quick-add chips. Goal is derived server-side
// from bodyweight + training-day bump. Optimistic-ish via query invalidation.
type HydrationResp = {
  date: string;
  totalMl: number;
  goalMl: number;
  entries: { id: number; amountMl: number; createdAt: string | null }[];
};
function HydrationCard() {
  const { data } = useQuery<HydrationResp>({
    queryKey: ["/api/hydration"],
    refetchOnWindowFocus: false,
  });
  const addMut = useMutation({
    mutationFn: async (amountMl: number) => apiRequest("POST", "/api/hydration", { amountMl }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hydration"] });
      queryClient.invalidateQueries({ queryKey: ["/api/daily-synthesis"] });
    },
  });
  const undoMut = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/hydration/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hydration"] });
      queryClient.invalidateQueries({ queryKey: ["/api/daily-synthesis"] });
    },
  });
  const total = data?.totalMl ?? 0;
  const goal = data?.goalMl ?? 2500;
  const pct = Math.min(100, Math.round((total / goal) * 100));
  const lastId = data?.entries?.[0]?.id ?? null;
  const accent = pct >= 100 ? C.sapphire : C.sapphire;
  return (
    <div
      data-testid="card-hydration"
      style={{ borderRadius: 14, background: C.ink2, border: `1px solid ${C.seamB}`, borderLeft: `3px solid ${C.sapphire}`, padding: 14 }}
    >
      <div className="flex items-center justify-between">
        <span className="font-bebas text-xl tracking-wide" style={{ color: C.t1, letterSpacing: 1.2 }}>HYDRATION</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: accent }} data-testid="text-hydration-total">
          {(total / 1000).toFixed(total % 1000 === 0 ? 0 : 1)}L <span style={{ color: C.t4, fontWeight: 600 }}>/ {(goal / 1000).toFixed(goal % 1000 === 0 ? 0 : 1)}L</span>
        </span>
      </div>
      <div style={{ height: 10, borderRadius: 999, background: tint(C.sapphire, 10), marginTop: 10, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: C.sapphire, borderRadius: 999, transition: "width .3s" }} data-testid="bar-hydration" />
      </div>
      <div className="flex items-center gap-2 mt-3 flex-wrap">
        {[250, 500, 750].map((ml) => (
          <button
            key={ml}
            onClick={() => addMut.mutate(ml)}
            disabled={addMut.isPending}
            data-testid={`button-hydration-add-${ml}`}
            style={{
              flex: "1 1 0", minWidth: 0, padding: "8px 6px", borderRadius: 10,
              background: tint(C.sapphire, 8), border: `1px solid ${tint(C.sapphire, 32)}`,
              color: C.sapphire, fontSize: 12, fontWeight: 800, cursor: "pointer",
            }}
          >
            +{ml >= 1000 ? `${ml / 1000}L` : `${ml}ml`}
          </button>
        ))}
        {lastId != null && (
          <button
            onClick={() => undoMut.mutate(lastId)}
            disabled={undoMut.isPending}
            data-testid="button-hydration-undo"
            style={{
              padding: "8px 12px", borderRadius: 10, background: "transparent",
              border: `1px solid ${C.seam}`, color: C.t3, fontSize: 12, fontWeight: 700, cursor: "pointer",
            }}
          >
            Undo
          </button>
        )}
      </div>
    </div>
  );
}

// Food-database search → log. Uses the server-cached food DB (USDA / Open
// Food Facts), scales the chosen food to the logged grams, and writes the
// nutrition log WITH its micronutrient contribution so the micros roll-up has
// real data. This is the bridge that makes both the cached food DB (2B) and
// micronutrient tracking (2C) live in the day's log.
type FoodSearchResult = {
  source: string; externalId: string; name: string; brand: string | null;
  per100g: { calories: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null };
  servingG: number | null;
  microsPer100g: Record<string, number>;
};
function FoodSearchLogCard({ selectedDate, mealType }: { selectedDate: string; mealType: string }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(false);
  const [picked, setPicked] = useState<FoodSearchResult | null>(null);
  const [grams, setGrams] = useState("100");
  const { toast } = useToast();
  const { data, isFetching } = useQuery<{ results: FoodSearchResult[] }>({
    queryKey: ["/api/foods/search", q],
    queryFn: async () => {
      const res = await fetch(`/api/foods/search?q=${encodeURIComponent(q)}`, { credentials: "include" });
      if (!res.ok) return { results: [] };
      return res.json();
    },
    enabled: active && q.trim().length >= 2,
    staleTime: 60_000,
  });
  const logMut = useMutation({
    mutationFn: async (payload: any) => apiRequest("POST", "/api/nutrition-logs", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/micros", selectedDate] });
      queryClient.invalidateQueries({ queryKey: ["/api/daily-synthesis"] });
      setPicked(null); setQ(""); setActive(false);
      toast({ title: "Food logged" });
    },
  });
  const submit = () => {
    if (!picked) return;
    const g = Math.max(1, parseFloat(grams) || 100);
    const f = g / 100;
    const micros: Record<string, number> = {};
    for (const [k, v] of Object.entries(picked.microsPer100g || {})) {
      if (typeof v === "number") micros[k] = Math.round(v * f * 100) / 100;
    }
    logMut.mutate({
      logDate: selectedDate,
      foodName: picked.brand ? `${picked.name} (${picked.brand})` : picked.name,
      calories: Math.round((picked.per100g.calories ?? 0) * f),
      proteinG: Math.round((picked.per100g.proteinG ?? 0) * f * 10) / 10,
      carbsG: Math.round((picked.per100g.carbsG ?? 0) * f * 10) / 10,
      fatG: Math.round((picked.per100g.fatG ?? 0) * f * 10) / 10,
      mealType,
      source: "food-db",
      microsJson: Object.keys(micros).length ? micros : null,
    });
  };
  return (
    <div data-testid="card-food-search" style={{ borderRadius: 14, background: C.ink2, border: `1px solid ${C.seamB}`, padding: 14 }}>
      <span className="font-bebas text-xl tracking-wide" style={{ color: C.t1, letterSpacing: 1.2 }}>SEARCH & LOG FOOD</span>
      <input
        value={q}
        onChange={(e) => { setQ(e.target.value); setActive(true); setPicked(null); }}
        placeholder="Search foods (e.g. greek yogurt)"
        data-testid="input-food-search"
        style={{ width: "100%", marginTop: 8, padding: "9px 11px", borderRadius: 10, background: C.ink, border: `1px solid ${C.seam}`, color: C.t1, fontSize: 13 }}
      />
      {active && q.trim().length >= 2 && !picked && (
        <div style={{ marginTop: 8, display: "grid", gap: 6, maxHeight: 220, overflowY: "auto" }}>
          {isFetching && <div style={{ fontSize: 12, color: C.t4 }}>Searching…</div>}
          {!isFetching && (data?.results?.length ?? 0) === 0 && <div style={{ fontSize: 12, color: C.t4 }}>No matches.</div>}
          {data?.results?.map((r) => (
            <button
              key={`${r.source}:${r.externalId}`}
              onClick={() => { setPicked(r); setGrams(r.servingG ? String(r.servingG) : "100"); }}
              data-testid={`button-food-result-${r.externalId}`}
              style={{ textAlign: "left", padding: "8px 10px", borderRadius: 9, background: tint(C.volt, 4), border: `1px solid ${C.seam}`, color: C.t1, cursor: "pointer" }}
            >
              <div style={{ fontSize: 12, fontWeight: 700 }}>{r.name}{r.brand ? ` · ${r.brand}` : ""}</div>
              <div style={{ fontSize: 10, color: C.t4, marginTop: 1 }}>{Math.round(r.per100g.calories ?? 0)} kcal / 100g</div>
            </button>
          ))}
        </div>
      )}
      {picked && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: C.t1 }}>{picked.name}{picked.brand ? ` · ${picked.brand}` : ""}</div>
          <div className="flex items-center gap-2 mt-2">
            <input
              type="number" value={grams} onChange={(e) => setGrams(e.target.value)}
              data-testid="input-food-grams"
              style={{ width: 90, padding: "8px 10px", borderRadius: 9, background: C.ink, border: `1px solid ${C.seam}`, color: C.t1, fontSize: 13 }}
            />
            <span style={{ fontSize: 12, color: C.t4 }}>grams</span>
            <button onClick={submit} disabled={logMut.isPending} data-testid="button-food-log" style={{ marginLeft: "auto", padding: "8px 16px", borderRadius: 9, background: C.volt, color: C.ink, fontSize: 12, fontWeight: 800, border: "none", cursor: "pointer" }}>Log</button>
            <button onClick={() => setPicked(null)} style={{ padding: "8px 12px", borderRadius: 9, background: "transparent", border: `1px solid ${C.seam}`, color: C.t3, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Micronutrient roll-up panel — sums micros from foods logged via the food DB
// and shows % of RDA. Honest about coverage (free-text logs carry no micros).
type MicrosResp = {
  date: string;
  items: { key: string; label: string; unit: string; amount: number; rda: number; pct: number }[];
  coverage: { loggedEntries: number; withMicroData: number };
};
function MicrosPanel({ selectedDate }: { selectedDate: string }) {
  const { data } = useQuery<MicrosResp>({
    queryKey: ["/api/nutrition/micros", selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/nutrition/micros?date=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error("micros");
      return res.json();
    },
    refetchOnWindowFocus: false,
  });
  if (!data) return null;
  if (data.coverage.withMicroData === 0) {
    return (
      <div data-testid="card-micros-empty" style={{ borderRadius: 14, background: C.ink2, border: `1px solid ${C.seamB}`, padding: 14 }}>
        <span className="font-bebas text-xl tracking-wide" style={{ color: C.t1, letterSpacing: 1.2 }}>MICRONUTRIENTS</span>
        <p style={{ fontSize: 12, color: C.t4, marginTop: 6, lineHeight: 1.4 }}>
          Log foods via “Search &amp; Log Food” or the barcode scanner to track micronutrients. Free-text and photo logs don’t carry micronutrient data.
        </p>
      </div>
    );
  }
  return (
    <div data-testid="card-micros" style={{ borderRadius: 14, background: C.ink2, border: `1px solid ${C.seamB}`, padding: 14 }}>
      <div className="flex items-center justify-between">
        <span className="font-bebas text-xl tracking-wide" style={{ color: C.t1, letterSpacing: 1.2 }}>MICRONUTRIENTS</span>
        <span style={{ fontSize: 10, color: C.t4 }}>{data.coverage.withMicroData}/{data.coverage.loggedEntries} logs counted</span>
      </div>
      <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
        {data.items.map((it) => {
          const pct = Math.min(100, it.pct);
          const col = it.pct >= 100 ? C.emerald : it.pct >= 50 ? C.amber : C.crimson;
          return (
            <div key={it.key} data-testid={`row-micro-${it.key}`}>
              <div className="flex items-center justify-between" style={{ fontSize: 11, marginBottom: 3 }}>
                <span style={{ color: C.t2, fontWeight: 600 }}>{it.label}</span>
                <span style={{ color: C.t3 }}>{it.amount}{it.unit} <span style={{ color: C.t4 }}>/ {it.rda}{it.unit} · {it.pct}%</span></span>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: tint(col, 12), overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${pct}%`, background: col, borderRadius: 999 }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── MAIN PAGE ──────────────────────────────────────────────
export default function NutritionPage() {
  const { toast } = useToast();
  type NutritionTab = "today" | "chat" | "plan" | "shop" | "supplements";
  // Initial tab honors `?tab=` (e.g. /nutrition?tab=supplements arrives via the
  // /supplements redirect so the old standalone bookmark still lands on the
  // right section).
  const initialTab: NutritionTab = (() => {
    if (typeof window === "undefined") return "today";
    const q = new URLSearchParams(window.location.search).get("tab");
    return q === "chat" || q === "plan" || q === "shop" || q === "supplements"
      ? q
      : "today";
  })();
  const [tab, setTab] = useState<NutritionTab>(initialTab);
  const isMobile = useIsMobile();
  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    const el = tabBtnRefs.current[tab];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [tab]);
  // Keep tab in sync if the URL `?tab=` changes while the page stays mounted
  // (e.g. dashboard card → /nutrition?tab=supplements while already on
  // /nutrition). Listen for popstate + a custom location event from wouter.
  useEffect(() => {
    const sync = () => {
      const q = new URLSearchParams(window.location.search).get("tab");
      if (q === "today" || q === "chat" || q === "plan" || q === "shop" || q === "supplements") {
        setTab(q);
      }
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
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
  const [openMealId, setOpenMealId] = useState<string | null>(null);
  const [pendingPlanSeed, setPendingPlanSeed] = useState<PlanDay[] | null>(null);
  const [pendingShopSeed, setPendingShopSeed] = useState<ShopCategories | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const { data: logs, isLoading: logsLoading } = useQuery<NutritionLog[]>({
    queryKey: ["/api/nutrition-logs", selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/nutrition-logs?date=${selectedDate}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
  });
  const { data: profile } = useQuery<UserProfile>({ queryKey: ["/api/profile"] });
  const dietaryPrefs = profile?.dietaryPrefs ?? [];
  const dietaryRestrictions = profile?.dietaryRestrictions ?? [];

  const { data: quickAdd } = useQuery<{ bucket: string; items: QuickAddItem[] }>({
    queryKey: ["/api/nutrition/quick-add"],
  });
  const { data: targets } = useQuery<NutritionTargets>({ queryKey: ["/api/nutrition/targets"] });
  const { data: ea } = useQuery<EAResponse>({ queryKey: ["/api/nutrition/energy-availability"] });
  // Daily Synthesis nutrition directive — drives the live macro auto-shift below.
  const { data: synthesis } = useQuery<{ nutrition: { kcalDelta: number; note: string } }>({
    queryKey: ["/api/daily-synthesis"],
    refetchOnWindowFocus: false,
  });
  const { data: weekSummary } = useQuery<WeekSummary>({
    queryKey: ["/api/nutrition/week-summary", selectedDate],
    queryFn: async ({ queryKey }) => {
      const [base, date] = queryKey as [string, string];
      const res = await fetch(`${base}?date=${date}`, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
      return res.json();
    },
  });
  const { data: clientNotifs } = useQuery<ClientNotification[]>({ queryKey: ["/api/notifications"] });
  const markNotifReadMutation = useMutation({
    mutationFn: async (id: number) => { await apiRequest("POST", `/api/notifications/${id}/read`, {}); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/notifications"] }),
  });
  // Strict Mode mounts effects twice in dev, which would fire two toasts and
  // two mark-read POSTs for the same recalibration row before the cache
  // invalidation lands. The ref guard ensures we toast at most once per row id
  // for the lifetime of this page mount.
  const toastedRecalRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!clientNotifs) return;
    const unreadRecal = clientNotifs.find(n => n.type === "fat_loss_recalibration" && !n.readAt);
    if (!unreadRecal) return;
    if (toastedRecalRef.current.has(unreadRecal.id)) return;
    toastedRecalRef.current.add(unreadRecal.id);
    toast({ title: "Fat Loss target recalibrated", description: unreadRecal.message });
    markNotifReadMutation.mutate(unreadRecal.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientNotifs]);

  const addLogMutation = useMutation({
    mutationFn: async (payload: Partial<NutritionLog> & { logDate: string; foodName: string; calories: number; mealType: string; source: string }) => {
      await apiRequest("POST", "/api/nutrition-logs", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/quick-add"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/week-summary"] });
    },
    onError: () => toast({ title: "Failed to add meal", variant: "destructive" }),
  });
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => { await apiRequest("DELETE", `/api/nutrition-logs/${id}`); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs", selectedDate] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/week-summary"] });
    },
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
    (a, l) => ({ cal: a.cal + l.calories, p: a.p + (l.proteinG ?? 0), c: a.c + (l.carbsG ?? 0), f: a.f + (l.fatG ?? 0) }),
    { cal: 0, p: 0, c: 0, f: 0 },
  );
  // No personal targets yet → generic starter numbers, always labelled as such
  // (never shown as if they were this athlete's prescription).
  const targetsAreEstimate = profile?.recommendedCalories == null
    && !(targets?.mode === "recomp" && targets.recomp)
    && !(targets?.mode === "postpartum_lactating" && targets.postpartum);
  let targetCal = profile?.recommendedCalories ?? 2000;
  let targetP   = profile?.recommendedProteinG ?? 165;
  let targetC   = profile?.recommendedCarbsG ?? 250;
  let targetF   = profile?.recommendedFatG ?? 75;
  let dayTypeLabel: string | null = null;
  if (targets?.mode === "recomp" && targets.recomp) {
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

  // ── Macro auto-shift (closes the synthesis → nutrition loop) ─────────────
  // The Daily Synthesis emits a kcal delta for today (e.g. +400 on low energy
  // availability, or a cut on a deload/rest day). We apply it to the live
  // target the athlete logs against: the delta flows into CARBS (which flex
  // with training load), protein stays fixed (a floor), fat is unchanged. We
  // never cut a lactating athlete's calories.
  let macroShift: { delta: number; note: string } | null = null;
  {
    let rawDelta = synthesis?.nutrition?.kcalDelta ?? 0;
    if (targets?.mode === "postpartum_lactating") rawDelta = Math.max(0, rawDelta);
    if (rawDelta !== 0) {
      const carbDeltaG = Math.round(rawDelta / 4); // 4 kcal per g carb
      const newCarbs = Math.max(0, targetC + carbDeltaG);
      const appliedCarbDeltaG = newCarbs - targetC;          // honour the 0 floor
      const appliedKcal = appliedCarbDeltaG * 4;
      targetC = newCarbs;
      targetCal = Math.max(1200, targetCal + appliedKcal);
      if (appliedKcal !== 0) {
        macroShift = { delta: appliedKcal, note: synthesis?.nutrition?.note ?? "" };
      }
    }
  }

  // Group logs by meal for the new day-collapsed list. We always render
  // the four canonical slots — even empty ones — so the user has a visible
  // "+ Log <meal>" affordance for upcoming meals (per spec). "Other" only
  // appears when there's actually an unassigned log.
  const grouped = useMemo(() => {
    const out: Record<string, NutritionLog[]> = {};
    for (const meal of MEAL_ORDER) {
      out[meal] = (logs ?? []).filter(l => l.mealType === meal);
    }
    const other = (logs ?? []).filter(l => !l.mealType || !MEAL_ORDER.includes(l.mealType));
    if (other.length) out["Other"] = other;
    return out;
  }, [logs]);

  const todayHeroLabel = new Date(selectedDate + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "long", month: "long", day: "numeric",
  }).toUpperCase();

  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }} className="pb-32">
      {/* ══ HERO — full-bleed, matches Exercises/Library style ══════════ */}
      <div
        data-testid="nutrition-hero"
        style={{ position: "relative", overflow: "hidden" }}
      >
        <div
          style={{
            position: "absolute", inset: 0,
            background: `radial-gradient(ellipse at 20% 0%, ${tint(C.volt, 12)}, transparent 55%),
              radial-gradient(ellipse at 85% 65%, ${tint(C.volt, 8)}, transparent 50%),
              linear-gradient(170deg, ${tint(C.volt, 5)}, ${C.ink})`,
          }}
        />
        <svg
          style={{ position: "absolute", inset: 0, opacity: 0.05 }}
          width="100%" height="100%" viewBox="0 0 430 260" preserveAspectRatio="none"
        >
          {Array.from({ length: 16 }).map((_, i) => (
            <line
              key={i}
              x1={i * 34 - 180} y1={0}
              x2={i * 34 + 200} y2={260}
              stroke={C.volt} strokeWidth={0.8}
            />
          ))}
        </svg>
        {/* Decorative apple/leaf glyph */}
        <svg
          style={{ position: "absolute", right: -10, top: 24, opacity: 0.06 }}
          width={220} height={220} viewBox="0 0 24 24"
        >
          <path
            d="M12 6c1.5-3 4-4 6-3-1 3-3 5-6 5zM7 8c-2.5 0-4.5 2.5-4.5 6 0 4 2.5 8 5.5 8 1 0 2-.5 3-.5s2 .5 3 .5c3 0 5.5-4 5.5-8 0-3.5-2-6-4.5-6-1.5 0-3 1-4 1s-2.5-1-4-1z"
            fill="none" stroke={C.volt} strokeWidth={1.2}
            strokeLinecap="round" strokeLinejoin="round"
          />
        </svg>
        <div
          style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
            background: `linear-gradient(180deg,transparent,${C.volt},transparent)`,
          }}
        />

        <div style={{ position: "relative", padding: "24px 20px 22px" }}>
          <div
            style={{
              display: "flex", justifyContent: "space-between",
              alignItems: "flex-start", marginBottom: 18,
            }}
          >
            <div data-testid="text-nutrition-title">
              <div
                style={{
                  fontSize: 10, fontWeight: 700, color: C.t4,
                  letterSpacing: 1.8, textTransform: "uppercase", marginBottom: 6,
                }}
                data-testid="text-hero-date"
              >
                {todayHeroLabel}
              </div>
              <div data-testid="text-display-title" style={{ fontFamily: "var(--font-sans)", fontSize: 26, color: C.t1, letterSpacing: "-0.02em", lineHeight: 1.15, fontWeight: 500 }}>Nutritionist&apos;s workspace</div>
            </div>
            {dayTypeLabel && (
              <div
                style={{
                  marginTop: 8,
                  background: tint(C.ink, 55),
                  backdropFilter: "blur(10px)",
                  border: `1px solid ${tint(C.volt, 21)}`,
                  borderRadius: 22,
                  padding: "6px 13px",
                  maxWidth: 160,
                }}
                data-testid="badge-day-type"
              >
                <span style={{
                  fontSize: 10, fontWeight: 700, color: C.volt,
                  letterSpacing: 0.5, whiteSpace: "nowrap",
                }}>
                  {dayTypeLabel.toUpperCase()}
                </span>
              </div>
            )}
          </div>

          <div
            data-testid="hero-kpi-strip"
            style={{
              display: "flex",
              background: tint(C.ink, 40),
              backdropFilter: "blur(8px)",
              border: `1px solid ${C.seamB}`,
              borderRadius: 14,
              overflow: "hidden",
            }}
          >
            <NutritionHeroKpi val={Math.round(totals.cal)} sub={`/${targetCal} kcal${targetsAreEstimate ? " est." : ""}`} color={C.volt} borderRight testId="kpi-calories" />
            <NutritionHeroKpi val={Math.round(totals.p)} sub={`/${targetP}g P${targetsAreEstimate ? " est." : ""}`} color={C.sapphire} borderRight testId="kpi-protein" />
            <NutritionHeroKpi val={Math.round(totals.c)} sub={`/${targetC}g C${targetsAreEstimate ? " est." : ""}`} color={C.amber} borderRight testId="kpi-carbs" />
            <NutritionHeroKpi val={Math.round(totals.f)} sub={`/${targetF}g F${targetsAreEstimate ? " est." : ""}`} color={C.orchid} borderRight={false} testId="kpi-fat" />
          </div>

          {/* Date nav */}
          <div
            style={{
              marginTop: 12,
              display: "flex", alignItems: "center", justifyContent: "space-between",
              background: tint(C.ink, 55),
              backdropFilter: "blur(10px)",
              border: `1px solid ${C.seamB}`,
              borderRadius: 12,
              padding: "4px 6px",
            }}
          >
            <Button variant="ghost" size="icon" onClick={() => setSelectedDate(shiftDate(selectedDate, -1))} data-testid="button-prev-day">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="text-xs font-medium" data-testid="text-selected-date" style={{ color: C.t1 }}>
              {selectedDate === getTodayStr() ? "Today" :
                new Date(selectedDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
            </div>
            <Button variant="ghost" size="icon" onClick={() => setSelectedDate(shiftDate(selectedDate, 1))} data-testid="button-next-day">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Tab bar — Aithōs premium sticky, full-bleed */}
      <div
        data-testid="nav-nutrition-tabs"
        className="nutrition-tabs-strip"
        style={{
          position: "sticky", top: 56, zIndex: 40,
          display: "flex",
          overflowX: isMobile ? "auto" : "hidden",
          overflowY: "hidden",
          WebkitOverflowScrolling: "touch",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
          background: tint(C.ink, 94),
          backdropFilter: "blur(18px) saturate(180%)",
          WebkitBackdropFilter: "blur(18px) saturate(180%)",
          borderBottom: `1px solid ${C.seam}`,
        }}
      >
        <style>{`.nutrition-tabs-strip::-webkit-scrollbar{display:none}`}</style>
        {[
          { id: "today" as const, label: "Dashboard" },
          { id: "chat"  as const, label: "Ask" },
          { id: "plan"  as const, label: "Meal Plan" },
          { id: "shop"  as const, label: "Shop" },
          { id: "supplements" as const, label: "Supplements" },
        ].map(t => {
          const isActive = tab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => { tabBtnRefs.current[t.id] = el; }}
              onClick={() => setTab(t.id)}
              data-testid={`tab-${t.id}`}
              style={{
                flex: isMobile ? "0 0 auto" : 1,
                whiteSpace: "nowrap",
                padding: isMobile ? "12px 18px 10px" : "12px 4px 10px",
                fontSize: isMobile ? 12 : 11,
                fontWeight: 700,
                letterSpacing: 1.1, textTransform: "uppercase",
                background: isActive ? tint(C.volt, 5) : "transparent",
                color: isActive ? C.volt : C.t4,
                border: "none",
                borderBottom: `2px solid ${isActive ? C.volt : "transparent"}`,
                cursor: "pointer",
                transition: "color 120ms, background 120ms",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ════════════ TODAY TAB ════════════ */}
      {tab === "today" && (
        <div className="space-y-4 px-4 pt-4">
          {/* Task #414 — Retimed fueling cues when on shift. */}
          <ShiftMealTimingCard />
          {/* Daily Synthesis fuel adjustment (EA/recovery-driven). */}
          <SynthesisFuelBanner />
          {/* Hydration tracker — ring + quick-add. */}
          <HydrationCard />
          {/* Food-DB search → log (carries micronutrients). */}
          <FoodSearchLogCard selectedDate={selectedDate} mealType={mealType} />
          {/* Micronutrient roll-up vs RDA. */}
          <MicrosPanel selectedDate={selectedDate} />
          {/* This week chart */}
          <WeekChart summary={weekSummary} calGoal={targetCal} selectedDate={selectedDate} />

          {/* Today's meals — accordion-grouped meal cards */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span
                className="font-bebas text-xl tracking-wide"
                style={{ color: C.t1, letterSpacing: 1.2 }}
              >
                TODAY'S MEALS
              </span>
            </div>
            {logsLoading ? (
              <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
            ) : (
              <div className="space-y-2">
                {Object.values(grouped).every(arr => arr.length === 0) && (
                  <div className="sr-only" data-testid="text-no-meals">No meals logged yet.</div>
                )}
                {Object.entries(grouped).map(([meal, items]) => {
                  const open = openMealId === meal;
                  const mealCals = items.reduce((s, l) => s + l.calories, 0);
                  const mealP = Math.round(items.reduce((s, l) => s + (l.proteinG ?? 0), 0));
                  const mealC = Math.round(items.reduce((s, l) => s + (l.carbsG ?? 0), 0));
                  const mealF = Math.round(items.reduce((s, l) => s + (l.fatG ?? 0), 0));
                  const isEmpty = items.length === 0;
                  return (
                    <div
                      key={meal}
                      data-testid={`card-meal-group-${meal.toLowerCase()}`}
                      style={{
                        overflow: "hidden",
                        borderRadius: 14,
                        background: isEmpty ? tint(C.ink, 60) : C.ink2,
                        border: `1px solid ${isEmpty ? C.seam : C.seamB}`,
                        borderLeft: isEmpty ? `1px solid ${C.seam}` : `3px solid ${C.volt}`,
                        opacity: isEmpty ? 0.85 : 1,
                      }}
                    >
                      <button
                        onClick={() => { if (!isEmpty) setOpenMealId(open ? null : meal); }}
                        disabled={isEmpty}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-3 ${isEmpty ? "" : "hover-elevate"}`}
                        data-testid={`button-meal-toggle-${meal.toLowerCase()}`}
                        style={!isEmpty ? { background: tint(C.volt, 4) } : undefined}
                      >
                        <div className="text-left">
                          <div
                            className={isEmpty ? "" : "font-bebas"}
                            style={
                              isEmpty
                                ? { fontSize: 13, fontWeight: 700, color: C.t4, letterSpacing: 0.4, textTransform: "uppercase" }
                                : { fontSize: 16, color: C.volt, letterSpacing: 1.4, textTransform: "uppercase" }
                            }
                          >
                            {meal}
                          </div>
                          <div style={{ fontSize: 11, color: C.t4, marginTop: 2 }}>
                            {isEmpty
                              ? "Nothing logged yet"
                              : (
                                <span data-testid={`text-meal-totals-${meal.toLowerCase()}`}>
                                  {items.length} item{items.length === 1 ? "" : "s"} · {mealP}p / {mealC}c / {mealF}f
                                </span>
                              )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {!isEmpty && (
                            <>
                              <div className="text-right">
                                <div className="font-bebas text-lg leading-none" style={{ color: C.t1 }} data-testid={`text-meal-cals-${meal.toLowerCase()}`}>{mealCals}</div>
                                <div style={{ fontSize: 9, color: C.t4, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", marginTop: 2 }}>kcal</div>
                              </div>
                              <ChevronRight className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`} style={{ color: C.volt }} />
                            </>
                          )}
                        </div>
                      </button>
                      {open && !isEmpty && (
                        <div style={{ borderTop: `1px solid ${C.seam}` }}>
                          {items.map((l, li) => (
                            <div
                              key={l.id}
                              className="flex items-center justify-between gap-2 p-3"
                              data-testid={`row-meal-${l.id}`}
                              style={{ borderBottom: li < items.length - 1 ? `1px solid ${C.seam}` : undefined }}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  {l.source === "photo" && <Camera className="h-3 w-3" style={{ color: C.volt }} />}
                                  <span className="truncate text-sm font-medium" style={{ color: C.t1 }} data-testid={`text-meal-name-${l.id}`}>{l.foodName}</span>
                                  {l.loggedBy === "trainer" && (
                                    <Badge variant="outline" className="text-[9px]" style={{ borderColor: tint(C.volt, 40), color: C.volt }} data-testid={`badge-trainer-logged-${l.id}`}>
                                      <ShieldCheck className="mr-0.5 h-2.5 w-2.5" />Trainer logged
                                    </Badge>
                                  )}
                                </div>
                                <div style={{ fontSize: 11, color: C.t4, marginTop: 2 }}>
                                  {l.calories} cal · {Math.round(l.proteinG ?? 0)}p / {Math.round(l.carbsG ?? 0)}c / {Math.round(l.fatG ?? 0)}f
                                </div>
                              </div>
                              <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(l.id)} data-testid={`button-delete-meal-${l.id}`}>
                                <Trash2 className="h-3.5 w-3.5" style={{ color: C.t4 }} />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Remaining macros + ask dietitian CTA */}
          <div
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderLeft: `3px solid ${C.volt}`,
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div
              className="mb-3 font-bebas text-lg tracking-wide"
              style={{ color: C.t1, letterSpacing: 1.2 }}
            >
              REMAINING TODAY
            </div>

            {macroShift && (
              <div
                data-testid="note-macro-autoshift"
                className="mb-3 text-[11px]"
                style={{ color: macroShift.delta > 0 ? C.amber : C.sapphire, lineHeight: 1.4 }}
              >
                ⓘ Target auto-adjusted {macroShift.delta > 0 ? "+" : ""}{macroShift.delta} kcal today (carbs){macroShift.note ? ` — ${macroShift.note}` : ""}
              </div>
            )}

            {targetsAreEstimate && (
              <div className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-foreground" data-testid="banner-targets-estimate">
                These are generic starter targets, not yours yet. Add your height, weight and goal in your profile and your Nutritionist will set personal targets.
              </div>
            )}
            {/* Calories remaining bar */}
            <div className="mb-3" data-testid="row-remaining-calories">
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-muted-foreground">Calories</span>
                <div className="flex items-baseline gap-1">
                  <span className="font-bebas text-base text-[var(--volt)]" data-testid="text-remaining-cal">
                    {Math.max(0, Math.round(targetCal - totals.cal))}
                  </span>
                  <span className="text-[10px] text-muted-foreground">/ {targetCal} kcal left</span>
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted/40">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, (totals.cal / Math.max(1, targetCal)) * 100)}%`,
                    backgroundColor: "var(--volt)",
                  }}
                />
              </div>
            </div>

            <div className="space-y-2">
              {[
                { l: "Protein", remain: Math.max(0, targetP - totals.p), goal: targetP, color: "hsl(217,91%,60%)" },
                { l: "Carbs",   remain: Math.max(0, targetC - totals.c), goal: targetC, color: "hsl(38,92%,55%)" },
                { l: "Fat",     remain: Math.max(0, targetF - totals.f), goal: targetF, color: "hsl(280,90%,70%)" },
              ].map(s => (
                <div key={s.l} data-testid={`row-remaining-${s.l.toLowerCase()}`}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-muted-foreground">{s.l}</span>
                    <div className="flex items-baseline gap-1">
                      <span className="font-bebas text-base" style={{ color: s.color }}>{Math.round(s.remain)}</span>
                      <span className="text-[10px] text-muted-foreground">/ {s.goal}g left</span>
                    </div>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted/40">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, ((s.goal - s.remain) / s.goal) * 100)}%`,
                        backgroundColor: s.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              className="mt-3 w-full"
              onClick={() => setTab("chat")}
              data-testid="button-ask-dietitian-today"
            >
              <MessageSquare className="h-3.5 w-3.5" /> Ask dietitian what to eat tonight →
            </Button>
          </div>
        </div>
      )}

      {/* ════════════ DIETITIAN TAB ════════════ */}
      {tab === "chat" && (
        <div className="px-4 pt-4">
        <DietitianTab
          prefs={dietaryPrefs}
          restrictions={dietaryRestrictions}
          onPrefsSaved={() => queryClient.invalidateQueries({ queryKey: ["/api/profile"] })}
          onApprovePlan={async (days) => {
            try {
              await apiRequest("PUT", "/api/nutrition/meal-plan", { days, source: "dietitian-ai" });
              setPendingPlanSeed(days);
              queryClient.invalidateQueries({ queryKey: ["/api/nutrition/meal-plan"] });
            } catch (e) {
              toast({ title: "Could not save plan", variant: "destructive" });
              throw e;
            }
          }}
          onApproveShop={async (cats) => { setPendingShopSeed(cats); }}
          onJumpTab={(id) => setTab(id as NutritionTab)}
        />
        </div>
      )}

      {/* ════════════ MEAL PLAN TAB ════════════ */}
      {tab === "plan" && (
        <div className="px-4 pt-4">
        <MealPlanTab
          calGoal={targetCal}
          proteinGoal={targetP}
          carbsGoal={targetC}
          fatGoal={targetF}
          dayTargets={
            targets?.mode === "recomp" && targets.recomp
              ? targets.recomp.weekPlan.map(d => ({
                  cal: d.calories,
                  p: d.proteinG,
                  c: d.carbsG,
                  f: d.fatG,
                  isTrainingDay: d.isTrainingDay,
                }))
              : undefined
          }
          onAskDietitian={() => setTab("chat")}
          onShop={() => setTab("shop")}
          onCreatePlan={() => setWizardOpen(true)}
          externalSeed={pendingPlanSeed}
          onSeedConsumed={() => setPendingPlanSeed(null)}
        />
        </div>
      )}

      {wizardOpen && (
        <MealPlanWizard
          calGoal={targetCal}
          proteinGoal={targetP}
          onClose={() => setWizardOpen(false)}
          onPlanReady={async (days) => {
            try {
              await apiRequest("PUT", "/api/nutrition/meal-plan", { days, source: "wizard-ai" });
              setPendingPlanSeed(days);
              queryClient.invalidateQueries({ queryKey: ["/api/nutrition/meal-plan"] });
              setWizardOpen(false);
              setTab("plan");
              toast({ title: "Meal plan saved" });
            } catch (e) {
              toast({
                title: "Could not save plan",
                description: e instanceof Error ? e.message : "Try again",
                variant: "destructive",
              });
            }
          }}
        />
      )}

      {/* ════════════ SHOPPING TAB ════════════ */}
      {tab === "shop" && (
        <div className="px-4 pt-4">
          <ShoppingTab
            externalSeed={pendingShopSeed}
            onSeedConsumed={() => setPendingShopSeed(null)}
          />
        </div>
      )}

      {/* ════════════ SUPPLEMENTS TAB ════════════ */}
      {tab === "supplements" && (
        <div data-testid="tab-content-supplements" className="px-4 pt-4">
          <SupplementsPage embedded />
        </div>
      )}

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

    </div>
  );
}
