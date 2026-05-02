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
import {
  Camera, Plus, Trash2, Pencil, ChevronLeft, ChevronRight, Cpu, Check, Leaf,
  Pill, ShieldCheck, Sparkles, ChevronDown, ChevronUp, Activity, AlertTriangle, Baby,
  Flame, TrendingDown, RefreshCw, Dumbbell, FlaskConical, MessageSquare, ShoppingCart,
  Lock, Unlock, ArrowLeftRight, Send, Copy, Save, Share2, RotateCcw, Download, X, Bot,
  ListPlus, Calendar,
} from "lucide-react";
import type {
  UserSupplement, PlanDay, PlanItem, ShopCategories, ShopItem, DietitianMessage,
} from "@shared/schema";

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
  message: DietitianMessage;
  proposedPlan: ProposedPlan | null;
  proposedShop: ProposedShop | null;
}

const MEAL_ORDER = ["Breakfast", "Lunch", "Dinner", "Snack"];
const PREF_OPTIONS = ["High protein", "Low carb", "Gluten free", "Dairy free", "No red meat", "Vegetarian", "Vegan"];
const RESTR_OPTIONS = ["Nuts", "Shellfish", "Eggs", "Soy", "Lactose"];
const PLAN_DAYS_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DEFAULT_MEAL_TEMPLATES = ["Breakfast", "Lunch", "Dinner", "Snacks"];
// Quick-prompt chips that fire the chat immediately. `requestPlan` /
// `requestShopping` are passed to the server so it injects the
// hard-directive 7-day-plan / shopping-list fence requirement into the
// system prompt — turning these from prefill suggestions into a
// deterministic product flow.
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
function lookupMacro(name: string) {
  const key = Object.keys(FOOD_MACROS).find(k => name.toLowerCase().includes(k.toLowerCase()));
  return key ? FOOD_MACROS[key] : null;
}

// FOOD_MACROS values are per-100g for weight-foods and per-serving for the
// rest. Parse the leading number out of the qty string and scale: grams are
// divided by 100, everything else (cups/servings/eggs/etc.) is used as-is.
// Falls back to 1.0 when no number is present so missing qtys still show
// the base macro instead of zero.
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
function scaledMacro(item: { name: string; qty?: string }) {
  const base = lookupMacro(item.name);
  if (!base) return null;
  const k = qtyMultiplier(item.qty);
  return { p: base.p * k, c: base.c * k, f: base.f * k, cal: base.cal * k };
}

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

function FatLossPathwayCard({ data }: { data: FatLossPlan }) {
  const lossPerWeek = Math.abs(data.projectedWeeklyChangeLb);
  const lastUpdatedLabel = data.lastRecalibrationAt
    ? new Date(data.lastRecalibrationAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : null;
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

// ─── CALORIE RING (hero) ───────────────────────────────────
// Big circular SVG ring that lives in the hero. The center holds the
// consumed kcal in Bebas; the sub-line shows the remaining-vs-target so
// the right-side hero column carries the same information density as
// the previous Bebas-number layout — just framed as a ring per the
// VOLT mockup.
function CalorieRing({ cur, target }: { cur: number; target: number }) {
  const size = 96;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = target > 0 ? Math.max(0, Math.min(1, cur / target)) : 0;
  const dash = circ * pct;
  const remaining = Math.max(0, target - Math.round(cur));
  const color = "hsl(73,100%,50%)";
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

// ─── GLASS MACRO STRIP ─────────────────────────────────────
// A horizontal "glass" pill row that replaces the legacy 3-MacroRing +
// calorie progress bar combo with a single component matching the VOLT
// mockup. Each pill shows the macro letter, current/target, and a thin
// progress sliver. Backdrop blur + low-alpha border give the glass
// effect; colors stay in token-aligned HSL values.
function GlassMacroStrip({ totals, targets }: {
  totals: { cal: number; p: number; c: number; f: number };
  targets: { cal: number; p: number; c: number; f: number };
}) {
  const items = [
    { key: "cal", label: "Cal", cur: totals.cal, target: targets.cal, color: "hsl(73,100%,50%)" },
    { key: "p",   label: "P",   cur: totals.p,   target: targets.p,   color: "hsl(217,91%,60%)" },
    { key: "c",   label: "C",   cur: totals.c,   target: targets.c,   color: "hsl(38,92%,55%)" },
    { key: "f",   label: "F",   cur: totals.f,   target: targets.f,   color: "hsl(280,90%,70%)" },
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
            data-testid={`pill-glass-${it.key}`}
          >
            <div className="flex items-baseline justify-between">
              <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{it.label}</span>
              <span className="font-bebas text-lg leading-none" style={{ color: it.color }} data-testid={`pill-glass-${it.key}-current`}>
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
    <div className="rounded-xl border bg-card p-4" data-testid="card-week-chart">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-bebas text-xl tracking-wide">THIS WEEK</span>
        <span className="text-[10px] text-muted-foreground">7-day kcal</span>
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
                className={`w-3/4 rounded-md transition-all ${isToday ? "shadow-[0_0_10px_hsl(73_100%_50%/0.5)]" : ""}`}
                style={{
                  height: h,
                  backgroundColor: d.calories > 0
                    ? (isToday ? "hsl(73,100%,50%)" : "hsl(73,100%,50%)")
                    : "hsl(220,9%,30%)",
                  opacity: d.calories > 0 ? (isToday ? 1 : 0.55) : 0.4,
                }}
              />
              <span className={`text-[9px] font-semibold ${isToday ? "text-[hsl(73,100%,50%)]" : "text-muted-foreground"}`}>
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Goal: {calGoal} kcal/day</span>
        {filled.length > 0 && (
          <span className="font-semibold text-[hsl(73,100%,50%)]" data-testid="text-week-avg">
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
  onApprovePlan: (days: PlanDay[]) => void;
  onApproveShop: (cats: ShopCategories) => void;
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
  // Hydrated from history (server-parsed) and patched on each new send;
  // an entry's plan/shop value is the structured JSON ready to be approved.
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
      if (data.message?.id != null && (data.proposedPlan || data.proposedShop)) {
        setProposedByMessageId(prev => ({
          ...prev,
          [data.message.id]: { plan: data.proposedPlan, shop: data.proposedShop },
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
      {/* Header bar */}
      <div className="flex items-center justify-between rounded-xl border bg-card p-3">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/10">
            <Bot className="h-4 w-4 text-[hsl(73,100%,50%)]" />
          </div>
          <div>
            <div className="text-sm font-semibold">VOLT Dietitian</div>
            <div className="text-[10px] text-[hsl(73,100%,50%)]">● Online</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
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
      </div>

      {/* Preferences panel */}
      {showPrefs && (
        <div className="space-y-3 rounded-xl border bg-card p-3" data-testid="panel-prefs">
          <div>
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Dietary preferences</div>
            <div className="flex flex-wrap gap-1.5">
              {PREF_OPTIONS.map(p => {
                const on = draftPrefs.includes(p);
                return (
                  <button
                    key={p}
                    onClick={() => togglePref(p)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      on
                        ? "border-[hsl(73,100%,50%)]/50 bg-[hsl(73,100%,50%)]/15 text-[hsl(73,100%,50%)]"
                        : "border-border bg-background text-muted-foreground hover-elevate"
                    }`}
                    data-testid={`chip-pref-${p.toLowerCase().replace(/\s+/g, "-")}`}
                  >{p}</button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Allergies / restrictions</div>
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

      {/* Quick prompts — submit immediately so the chips drive an
          end-to-end product flow (and pass requestPlan/requestShopping
          when applicable so the server emits a deterministic 7-day plan
          or full shopping list). */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {QUICK_PROMPTS.map(q => (
          <button
            key={q.label}
            onClick={() => handleSend(q.label, { requestPlan: q.requestPlan, requestShopping: q.requestShopping })}
            disabled={sendMutation.isPending}
            className="flex-shrink-0 whitespace-nowrap rounded-full border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground hover-elevate disabled:cursor-not-allowed disabled:opacity-50"
            data-testid={`button-quick-prompt-${q.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}`}
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex min-h-[280px] flex-col gap-3 rounded-xl border bg-card/40 p-3" data-testid="panel-chat-messages">
        {msgsLoading ? (
          <div className="space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-8 text-center text-xs text-muted-foreground" data-testid="text-chat-empty">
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
                <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/10">
                  <Bot className="h-3.5 w-3.5 text-[hsl(73,100%,50%)]" />
                </div>
              )}
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                isUser
                  ? "rounded-br-md bg-[hsl(73,100%,50%)] text-[hsl(220,40%,8%)]"
                  : "rounded-bl-md border bg-card"
              }`}>
                <div className="whitespace-pre-wrap" data-testid={`text-msg-${msg.id}`}>{msg.content}</div>
                {showPlanCard && (
                  <div className="mt-2 rounded-lg border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/5 p-2" data-testid={`card-plan-approval-${msg.id}`}>
                    <div className="mb-1.5 text-[11px] font-semibold text-[hsl(73,100%,50%)]">Meal plan ready to approve</div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={() => {
                          if (proposed.plan?.days) {
                            onApprovePlan(proposed.plan.days);
                            setApprovedPlanIds(prev => new Set(prev).add(msg.id));
                            onJumpTab("plan");
                          }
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
                  <div className="mt-2 rounded-lg border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/5 p-2" data-testid={`card-shop-approval-${msg.id}`}>
                    <div className="mb-1.5 text-[11px] font-semibold text-[hsl(73,100%,50%)]">Shopping list ready</div>
                    <Button
                      size="sm"
                      className="w-full"
                      variant="outline"
                      onClick={() => {
                        if (proposed.shop?.categories) {
                          onApproveShop(proposed.shop.categories);
                          setApprovedShopIds(prev => new Set(prev).add(msg.id));
                          onJumpTab("shop");
                        }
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
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[hsl(73,100%,50%)]/30 bg-[hsl(73,100%,50%)]/10">
              <Bot className="h-3.5 w-3.5 text-[hsl(73,100%,50%)]" />
            </div>
            <div className="rounded-2xl rounded-bl-md border bg-card px-3 py-2">
              <div className="flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[hsl(73,100%,50%)]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[hsl(73,100%,50%)] [animation-delay:0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[hsl(73,100%,50%)] [animation-delay:0.3s]" />
              </div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div className="flex items-end gap-2 rounded-xl border bg-card p-2">
        <Textarea
          value={chatInput}
          onChange={e => setChatInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
          placeholder="Ask your dietitian anything…"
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
// Per-day target for the meal-plan editor. When a recomp athlete's
// week-plan is available, each Mon..Sun slot carries its own training/
// rest goals so the macro strip in the editor compares the active plan
// day against the right targets rather than a single snapshot.
type MealPlanDayTarget = { cal: number; p: number; c: number; f: number; isTrainingDay?: boolean };

function MealPlanTab({
  calGoal, proteinGoal, carbsGoal, fatGoal, dayTargets, onAskDietitian, onShop, externalSeed, onSeedConsumed,
}: {
  calGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  /** Optional Mon..Sun targets (length 7). When provided, the editor's
   *  goals follow `openDay` instead of the snapshot calGoal/proteinGoal. */
  dayTargets?: MealPlanDayTarget[];
  onAskDietitian: () => void;
  onShop: () => void;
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

  // Accept proposed plan handed in from the dietitian approval flow. Reject
  // empty/malformed proposals so we never blow up the editor — the user can
  // ask the dietitian again instead.
  useEffect(() => {
    if (!externalSeed) return;
    if (!Array.isArray(externalSeed) || externalSeed.length === 0) {
      onSeedConsumed();
      return;
    }
    setPlan(externalSeed);
    setUnsaved(true);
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

  // Goals follow the active plan day when the parent supplied per-DOW
  // targets (recomp athletes have separate training/rest goals). Falls
  // back to the snapshot props for postpartum/fat-loss/default modes,
  // where the goal is constant across the week.
  const activeDayTarget = dayTargets?.[openDay];
  const effCalGoal     = activeDayTarget?.cal ?? calGoal;
  const effProteinGoal = activeDayTarget?.p   ?? proteinGoal;
  const effCarbsGoal   = activeDayTarget?.c   ?? carbsGoal;
  const effFatGoal     = activeDayTarget?.f   ?? fatGoal;

  // Macro totals are quantity-aware so editing an item's qty (e.g.
  // "150g" → "200g", "1 cup" → "2 cups") immediately re-scales the
  // day-strip the same way it scales each row, keeping the saved plan
  // and the displayed comparison truthful.
  const dayMacros = (() => {
    let p = 0, c = 0, f = 0, cal = 0;
    day.meals.forEach(m => m.items.forEach(item => {
      const macro = scaledMacro(item);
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
          <div className="font-bebas text-2xl tracking-wide">MEAL PLAN</div>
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
            <Badge variant="outline" className="border-[hsl(73,100%,50%)]/40 text-[9px] uppercase text-[hsl(73,100%,50%)]" data-testid="badge-saved">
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

      {/* Day tabs */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {plan.map((d, i) => {
          const active = i === openDay;
          const dayItems = d.meals.reduce((s, m) => s + m.items.length, 0);
          return (
            <button
              key={d.day}
              onClick={() => setOpenDay(i)}
              className={`flex-shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? "border-[hsl(73,100%,50%)] bg-[hsl(73,100%,50%)] text-[hsl(220,40%,8%)]"
                  : dayItems === 0
                    ? "border-border/60 bg-background text-muted-foreground hover-elevate"
                    : "border-border bg-card text-foreground hover-elevate"
              }`}
              data-testid={`button-plan-day-${i}`}
            >
              {d.day.slice(0, 3)}
            </button>
          );
        })}
      </div>

      {/* Macro strip */}
      <div className="rounded-xl border border-l-4 border-l-[hsl(73,100%,50%)] bg-card p-2">
        <div className="grid grid-cols-4 gap-1">
          {[
            { l: "Cal",     v: dayMacros.cal, goal: effCalGoal,     color: "hsl(73,100%,50%)" },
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
      {day.meals.map((meal, mi) => (
        <div key={mi} className="overflow-hidden rounded-xl border bg-card" data-testid={`card-plan-meal-${mi}`}>
          <div className="flex items-center justify-between border-b bg-card px-3 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[hsl(73,100%,50%)]">{meal.name}</span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-muted-foreground">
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
            const macro = scaledMacro(item);
            return (
              <div key={ii}>
                <div
                  className={`flex items-center gap-2 px-3 py-2 ${ii < meal.items.length - 1 ? "border-b" : ""} ${isEditing || isSwapping ? "bg-muted/40" : ""}`}
                  data-testid={`row-plan-item-${mi}-${ii}`}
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
            <div className="space-y-2 border-t bg-[hsl(73,100%,50%)]/5 px-3 py-2" data-testid={`panel-add-${mi}`}>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[hsl(73,100%,50%)]">
                Add food to {meal.name}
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
      ))}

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
                  ? "border-[hsl(73,100%,50%)] bg-[hsl(73,100%,50%)]/10 shadow-[0_0_12px_hsl(73_100%_50%/0.2)]"
                  : "border-border bg-card hover-elevate"
              }`}
              data-testid={`button-shop-mode-${m.id}`}
            >
              <div className={`font-bebas text-base tracking-wide ${active ? "text-[hsl(73,100%,50%)]" : ""}`}>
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
                <span className="text-[hsl(73,100%,50%)]">✓ All done!</span>
              )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted/40">
              <div
                className="h-full rounded-full bg-[hsl(73,100%,50%)] transition-all"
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
                            } ${checked ? "bg-[hsl(73,100%,50%)]/5" : "hover-elevate"}`}
                            data-testid={`row-shop-${cat.toLowerCase()}-${idx}`}
                          >
                            <div className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border ${
                              checked
                                ? "border-[hsl(73,100%,50%)] bg-[hsl(73,100%,50%)]"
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

// ─── MAIN PAGE ──────────────────────────────────────────────
export default function NutritionPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"today" | "chat" | "plan" | "shop">("today");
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
  const { data: profile } = useQuery<UserProfile>({ queryKey: ["/api/profile"] });
  const dietaryPrefs = profile?.dietaryPrefs ?? [];
  const dietaryRestrictions = profile?.dietaryRestrictions ?? [];

  const { data: quickAdd } = useQuery<{ bucket: string; items: QuickAddItem[] }>({
    queryKey: ["/api/nutrition/quick-add"],
  });
  const { data: targets } = useQuery<NutritionTargets>({ queryKey: ["/api/nutrition/targets"] });
  const { data: ea } = useQuery<EAResponse>({ queryKey: ["/api/nutrition/energy-availability"] });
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
    (a, l) => ({ cal: a.cal + l.calories, p: a.p + (l.proteinG ?? 0), c: a.c + (l.carbsG ?? 0), f: a.f + (l.fatG ?? 0) }),
    { cal: 0, p: 0, c: 0, f: 0 },
  );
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

  return (
    <div className="container mx-auto max-w-2xl space-y-4 p-4 pb-32">
      {/* ── HERO ── */}
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-[hsl(73,100%,50%)]/10 via-card to-card p-5">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-transparent via-[hsl(73,100%,50%)] to-transparent" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground" data-testid="text-page-eyebrow">
              {new Date(selectedDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
            </div>
            <h1 className="font-bebas text-4xl leading-none tracking-wide" data-testid="text-page-title">
              YOUR <span className="text-[hsl(73,100%,50%)]">NUTRITION</span>
            </h1>
            {dayTypeLabel && (
              <Badge variant="outline" className="mt-2 border-[hsl(73,100%,50%)]/40 text-[9px] text-[hsl(73,100%,50%)]" data-testid="badge-day-type">
                {dayTypeLabel}
              </Badge>
            )}
          </div>
          <CalorieRing cur={totals.cal} target={targetCal} />
        </div>

        {/* Date nav */}
        <div className="mt-3 flex items-center justify-between rounded-xl border bg-background/50 px-2 py-1">
          <Button variant="ghost" size="icon" onClick={() => setSelectedDate(shiftDate(selectedDate, -1))} data-testid="button-prev-day">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="text-xs font-medium" data-testid="text-selected-date">
            {selectedDate === getTodayStr() ? "Today" :
              new Date(selectedDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
          </div>
          <Button variant="ghost" size="icon" onClick={() => setSelectedDate(shiftDate(selectedDate, 1))} data-testid="button-next-day">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Glass macro strip — single mockup-aligned row carrying Cal/P/C/F.
          The legacy MacroRing + Progress bar combo is intentionally
          retired here; the strip is now the source of truth for macro
          presentation on the Today tab. Hidden test-id duplicates keep
          existing automation hooks working without rendering twice. */}
      <GlassMacroStrip
        totals={totals}
        targets={{ cal: targetCal, p: targetP, c: targetC, f: targetF }}
      />
      <div className="sr-only">
        <span data-testid="macro-protein-current">{Math.round(totals.p)}</span>
        <span data-testid="macro-carbs-current">{Math.round(totals.c)}</span>
        <span data-testid="macro-fat-current">{Math.round(totals.f)}</span>
        <span data-testid="text-calorie-summary">{Math.round(totals.cal)} / {targetCal}</span>
      </div>

      {/* Tab bar */}
      <div
        className="sticky top-0 z-30 -mx-4 flex border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"
        data-testid="nav-nutrition-tabs"
      >
        {[
          { id: "today" as const, label: "Today" },
          { id: "chat"  as const, label: "Dietitian" },
          { id: "plan"  as const, label: "Meal Plan" },
          { id: "shop"  as const, label: "Shopping" },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 border-b-2 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
              tab === t.id
                ? "border-[hsl(73,100%,50%)] bg-[hsl(73,100%,50%)]/5 text-[hsl(73,100%,50%)]"
                : "border-transparent text-muted-foreground hover-elevate"
            }`}
            data-testid={`tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ════════════ TODAY TAB ════════════ */}
      {tab === "today" && (
        <div className="space-y-4">
          {/* This week chart */}
          <WeekChart summary={weekSummary} calGoal={targetCal} selectedDate={selectedDate} />

          {/* Banners + pathway cards */}
          {ea?.tier === "low_clinical" && <LowEABanner recommendation={ea.recommendation} />}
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
          {targets?.mode === "recomp" && targets.recomp && <RecompCycleCard data={targets.recomp} />}
          {targets?.mode === "postpartum_lactating" && targets.postpartum && (
            <PostpartumCard data={targets.postpartum} stage={targets.lactationStage} />
          )}
          {targets?.fatLoss && <FatLossPathwayCard data={targets.fatLoss} />}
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

          {/* Quick-add */}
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

          {/* Recovery Stack */}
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

          {/* Today's meals — accordion-grouped meal cards */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-bebas text-xl tracking-wide">TODAY'S LOG</span>
              <Button variant="outline" size="sm" onClick={() => setManualOpen(true)} data-testid="button-open-manual">
                <Plus className="h-3 w-3" /> Manual
              </Button>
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
                    <div key={meal} className={`overflow-hidden rounded-xl border ${isEmpty ? "border-dashed bg-muted/20" : "bg-card"}`} data-testid={`card-meal-group-${meal.toLowerCase()}`}>
                      <button
                        onClick={() => isEmpty
                          ? (() => { setMealType(meal); setManualOpen(true); })()
                          : setOpenMealId(open ? null : meal)
                        }
                        className="flex w-full items-center justify-between gap-2 px-3 py-3 hover-elevate"
                        data-testid={`button-meal-toggle-${meal.toLowerCase()}`}
                      >
                        <div className="text-left">
                          <div className={`text-sm font-bold ${isEmpty ? "text-muted-foreground" : ""}`}>{meal}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {isEmpty
                              ? "Tap to log this meal"
                              : (
                                <span data-testid={`text-meal-totals-${meal.toLowerCase()}`}>
                                  {items.length} item{items.length === 1 ? "" : "s"} · {mealP}p / {mealC}c / {mealF}f
                                </span>
                              )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {isEmpty ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[hsl(73,100%,50%)]/40 bg-[hsl(73,100%,50%)]/5 px-2 py-0.5 text-[10px] font-semibold text-[hsl(73,100%,50%)]" data-testid={`pill-log-${meal.toLowerCase()}`}>
                              <Plus className="h-3 w-3" /> Log
                            </span>
                          ) : (
                            <>
                              <div className="text-right">
                                <div className="font-bebas text-lg leading-none" data-testid={`text-meal-cals-${meal.toLowerCase()}`}>{mealCals}</div>
                                <div className="text-[9px] text-muted-foreground">kcal</div>
                              </div>
                              <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
                            </>
                          )}
                        </div>
                      </button>
                      {open && !isEmpty && (
                        <div className="divide-y border-t">
                          {items.map(l => (
                            <div key={l.id} className="flex items-center justify-between gap-2 p-3" data-testid={`row-meal-${l.id}`}>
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
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Remaining macros + ask dietitian CTA */}
          <div className="rounded-xl border border-l-4 border-l-[hsl(73,100%,50%)] bg-card p-4">
            <div className="mb-3 font-bebas text-lg tracking-wide">REMAINING TODAY</div>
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
        <DietitianTab
          prefs={dietaryPrefs}
          restrictions={dietaryRestrictions}
          onPrefsSaved={() => queryClient.invalidateQueries({ queryKey: ["/api/profile"] })}
          onApprovePlan={(days) => {
            setPendingPlanSeed(days);
            // Persist immediately so the plan survives a refresh.
            apiRequest("PUT", "/api/nutrition/meal-plan", { days, source: "dietitian-ai" })
              .then(() => queryClient.invalidateQueries({ queryKey: ["/api/nutrition/meal-plan"] }))
              .catch(() => toast({ title: "Could not save plan", variant: "destructive" }));
          }}
          onApproveShop={(cats) => setPendingShopSeed(cats)}
          onJumpTab={(id) => setTab(id as "today" | "chat" | "plan" | "shop")}
        />
      )}

      {/* ════════════ MEAL PLAN TAB ════════════ */}
      {tab === "plan" && (
        <MealPlanTab
          calGoal={targetCal}
          proteinGoal={targetP}
          carbsGoal={targetC}
          fatGoal={targetF}
          /* Recomp pathways carry per-DOW training/rest targets — pass the
             week so each Mon..Sun plan day compares against the right
             goals (and shows training/rest day chip) instead of a single
             selectedDate snapshot. */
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
          externalSeed={pendingPlanSeed}
          onSeedConsumed={() => setPendingPlanSeed(null)}
        />
      )}

      {/* ════════════ SHOPPING TAB ════════════ */}
      {tab === "shop" && (
        <ShoppingTab
          externalSeed={pendingShopSeed}
          onSeedConsumed={() => setPendingShopSeed(null)}
        />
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
