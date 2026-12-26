// Live-data adapter for the designed Aithos athlete screens.
//
// TRUTHFULNESS CONTRACT (AITHOS_FULL_VISION_COMPLETION.md §3): everything on
// this object is either the athlete's real record or an honest empty value
// (null / [] / "—"). There are NO design-seed fallbacks here — prototype
// values must never be shown as if they belong to a real athlete. Screens
// gate each panel on the matching `live.*` flag and show an empty state.
/* eslint-disable */
// @ts-nocheck
import { usePlanLocked } from "@/components/plan-lock";
import { createContext, useContext, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PATHWAYS } from "@shared/pathways";
import { resolveNutritionTarget } from "@shared/nutrition-target";
import { lbToEntryText, LB_PER_KG } from "@shared/weight-entry";
import { useUnits } from "@/hooks/use-units";

// Keyed by what each photo actually shows (the file names are historical):
// a lift is only illustrated by a photo of that movement pattern, otherwise
// a neutral training photo is used.
const EX_IMG: Array<[RegExp, string]> = [
  [/squat|lunge|leg press/i, "back-squat"],
  [/romanian|rdl|stiff|deadlift|clean|snatch|good ?morning/i, "barbell-row"],   // barbell pull from the floor
  [/incline|dumbbell (bench|chest) press|db press|fly|flye/i, "incline-press"], // dumbbell press on a bench
  [/bench|chest press|floor press/i, "overhead-press"],                         // barbell bench press
  [/curl/i, "romanian-deadlift"],                                               // dumbbell curl
  [/pull|chin|row|lat /i, "deadlift"],                                          // back muscles
];
function exImg(name: string): string {
  const hit = EX_IMG.find(([re]) => re.test(name));
  return `/redesign-img/${hit ? hit[1] : "deadlift"}.jpg`;
}

function fmtSleep(h: number | null | undefined): string {
  if (h == null) return "—";
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  return `${hh}:${String(mm).padStart(2, "0")}`;
}
function pctDelta(cur: number, arr: number[]): string {
  if (!arr.length) return "";
  const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
  if (!avg) return "";
  const d = Math.round(((cur - avg) / avg) * 100);
  return d === 0 ? "" : `${d > 0 ? "+" : ""}${d}% vs 28d`;
}
function shortDate(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso + (iso.length === 10 ? "T12:00:00" : ""));
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const AithosDataContext = createContext<any>(null);

export function AithosDataProvider({ children }: { children: ReactNode }) {
  const today = new Date();
  const todayISO = today.toLocaleDateString("en-CA");

  const q = (key: any) => ({ queryKey: Array.isArray(key) ? key : [key], staleTime: 60_000, retry: false });
  const { data: profile } = useQuery<any>(q("/api/profile"));
  const { data: recovery } = useQuery<any>(q("/api/recovery/today"));
  const { data: biometrics } = useQuery<any[]>(q("/api/biometrics/me"));
  const { data: dashboard } = useQuery<any>(q("/api/dashboard"));
  const { data: adherence } = useQuery<any>(q("/api/adherence"));
  const { data: synthesis } = useQuery<any>(q("/api/daily-synthesis"));
  const { data: targets } = useQuery<any>(q("/api/nutrition/targets"));
  const { data: supplementsRaw } = useQuery<any[]>(q("/api/supplements"));
  const { data: sleepSummary } = useQuery<any>(q("/api/sleep/summary"));
  const { data: analytics } = useQuery<any>(q("/api/analytics/overview"));
  const { data: volumeAnalytics } = useQuery<any>(q("/api/volume-analytics"));
  const { data: personalRecords } = useQuery<any[]>(q("/api/personal-records"));
  const { data: bodyComposition } = useQuery<any[]>(q("/api/body-composition"));
  const { data: hydrationRaw } = useQuery<any>(q("/api/hydration"));
  const { data: microsRaw } = useQuery<any>(q("/api/nutrition/micros"));
  const { data: nutritionLogs } = useQuery<any[]>({
    queryKey: ["/api/nutrition-logs", { date: todayISO }],
    queryFn: async () => {
      const r = await fetch(`/api/nutrition-logs?date=${todayISO}`, { credentials: "include" });
      if (!r.ok) throw new Error("nutrition fetch failed");
      return r.json();
    },
    staleTime: 60_000,
    retry: false,
  });

  // Without Analytics the server sends only the latest 1RM of each lift.
  const trendsLocked = usePlanLocked("analytics");
  const queryClient = useQueryClient();
  const post = async (url: string, body: any = {}) => {
    const r = await fetch(url, {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.message || "Request failed");
    return r.json();
  };

  // ── Identity + header ─────────────────────────────────────────────
  const firstName = profile?.name?.split(" ")[0] || "";
  const h = today.getHours();
  const greeting = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const kicker = today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const kickerShort = today.toLocaleDateString("en-US", { weekday: "long" }) + " · " +
    today.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  // Loads and body weight are stored in pounds; every number shown here is in
  // the athlete's own unit (a kg athlete's 62.5 kg squat is not "138 lb").
  const { weightUnit } = useUnits();
  const inUnit = (lb: number) => (weightUnit === "kg" ? lb / LB_PER_KG : lb);

  // ── Recovery metrics ──────────────────────────────────────────────
  const ctx = recovery?.context ?? {};
  const readiness: number | null = ctx.readiness ?? null;
  // Same words the team uses (readiness engine: green / caution / stop).
  const READ_LABEL: Record<string, string> = { high: "Primed", medium: "Caution", low: "Recover" };
  const readinessLabel = readiness == null
    ? "—"
    : (READ_LABEL[ctx.readinessLevel] ?? (readiness >= 70 ? "Primed" : readiness >= 45 ? "Caution" : "Recover"));
  const bios: any[] = Array.isArray(biometrics) ? biometrics : [];
  const biosChrono = [...bios].sort((a, b) => String(a.recordedDate).localeCompare(String(b.recordedDate)));
  const hrvPoints = biosChrono.filter(b => b.hrvMs != null).slice(-14);
  const hrvSeries: number[] = hrvPoints.map(b => b.hrvMs);
  const latestBio = bios[0] ?? null;
  const hrvNow = ctx.hrv ?? latestBio?.hrvMs ?? null;
  const rhrNow = latestBio?.restingHrBpm ?? null;
  const sleepH = ctx.sleep ?? sleepSummary?.latest?.durationHours ?? null;
  const sleepScore = sleepSummary?.latest?.score ?? null;
  const hasRecovery = readiness != null || hrvNow != null || sleepH != null;

  // ── Training ──────────────────────────────────────────────────────
  // Session length from what's actually prescribed: ~2.5 min per working
  // set (set + rest), ~1 min changeover per exercise, 6 min warm-up.
  const todaySets = (dashboard?.todayExercises ?? []).reduce((a: number, ex: any) => a + (Number(ex.sets) || 0), 0);
  const todayExerciseCount = dashboard?.todayExercises?.length ?? 0;
  const todayWorkout = dashboard?.activeProgram && dashboard?.program
    ? {
        name: dashboard.program.name,
        block: `Week ${dashboard.activeProgram.currentWeek} · Day ${dashboard.activeProgram.currentDay}`,
        duration: todaySets ? Math.round((6 + todaySets * 2.5 + todayExerciseCount) / 5) * 5 : null,
        totalSets: todaySets,
        // What today's Daily Synthesis changed in this session, and why
        // (shared/session-adjust.ts) — null on a normal day.
        adjustment: dashboard.sessionAdjustment ?? null,
        exercises: (dashboard.todayExercises ?? []).map((ex: any) => ({
          id: ex.id,
          name: ex.name,
          muscleGroup: ex.muscleGroup ?? "",
          sets: `${ex.sets} × ${ex.reps}`,
          load: "",
          img: exImg(ex.name ?? ""),
        })),
      }
    : null;
  // completedThisWeek holds getDay() indexes (0 = Sunday). Re-order Mon→Sun.
  // This week = Monday..Sunday containing today, from actual session dates
  // (the server's completedThisWeek is a Sun–Sat bucket, which put
  // yesterday's Sunday session at the END of the current Mon–Sun strip).
  const monday = new Date(today); monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weekDone: boolean[] = [false, false, false, false, false, false, false];
  for (const w of (dashboard?.recentWorkouts ?? [])) {
    if (!w?.completedAt) continue;
    const d = new Date(w.completedAt);
    const idx = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - monday.getTime()) / 86_400_000);
    if (idx >= 0 && idx < 7) weekDone[idx] = true;
  }
  const sessionsThisWeek = (dashboard?.recentWorkouts ?? []).filter((w: any) => w?.completedAt && new Date(w.completedAt) >= monday).length;
  const totalWorkouts = adherence?.totalWorkouts ?? dashboard?.totalWorkouts ?? 0;
  const recentWorkouts: any[] = (dashboard?.recentWorkouts ?? []).map((w: any) =>
    (w?.volume ? { ...w, volume: inUnit(w.volume) } : w));
  const hasTrainingHistory = totalWorkouts > 0;

  // ── Nutrition ─────────────────────────────────────────────────────
  const logs: any[] = Array.isArray(nutritionLogs) ? nutritionLogs : [];
  const meals = logs.map(l => ({
    id: l.id,
    time: l.mealType ? l.mealType.charAt(0).toUpperCase() + l.mealType.slice(1) : "Meal",
    name: l.foodName,
    kcal: l.calories ?? 0,
    p: Math.round(l.proteinG ?? 0), c: Math.round(l.carbsG ?? 0), f: Math.round(l.fatG ?? 0),
  }));
  // One shared calculation with the nutrition tools page: mode/day plan →
  // fat-loss → standard, then today's Daily Synthesis kcal delta.
  const resolved = resolveNutritionTarget(targets, { synthesis });
  const targetsConfigured = !!resolved;
  const tgt = resolved ?? ({} as Partial<NonNullable<typeof resolved>>);
  const kcalConsumed = logs.reduce((a, l) => a + (l.calories ?? 0), 0);
  // No invented 2,400 kcal / 180-250-70 split: until the athlete has real
  // targets these are null and the screens ask them to set them.
  const kcalTarget: number | null = resolved ? resolved.calories : null;
  const nutritionShift = resolved?.shift ?? null;
  const nutritionDayType = resolved?.dayTypeLabel ?? null;
  // Why the target is what it is: a safety pause, or expenditure measured
  // from the athlete's own food log and weight trend.
  const deficitPaused: { reason: string } | null = targets?.fatLoss?.deficitPaused ?? null;
  const measuredTdee: number | null = targets?.fatLoss?.tdeeSource === "adaptive" ? (targets.fatLoss.adaptive?.tdee ?? null) : null;
  const macros = {
    p: { v: Math.round(logs.reduce((a, l) => a + (l.proteinG ?? 0), 0)), t: targetsConfigured ? (tgt.proteinG ?? null) : null },
    c: { v: Math.round(logs.reduce((a, l) => a + (l.carbsG ?? 0), 0)), t: targetsConfigured ? (tgt.carbsG ?? null) : null },
    f: { v: Math.round(logs.reduce((a, l) => a + (l.fatG ?? 0), 0)), t: targetsConfigured ? (tgt.fatG ?? null) : null },
  };

  const supplements = (Array.isArray(supplementsRaw) ? supplementsRaw : []).map((s: any) => ({
    id: s.id, name: s.name, dose: s.dose ?? "", timing: s.timing ?? s.schedule ?? "", taken: !!s.takenToday,
  }));

  const logSupplementMutation = useMutation({
    mutationFn: (id: number) => post(`/api/supplements/${id}/log`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/supplements"] }),
  });
  const logSupplement = (id: number | undefined) => { if (id != null) logSupplementMutation.mutate(id); };

  const refreshNutrition = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/nutrition-logs"] });
    queryClient.invalidateQueries({ queryKey: ["/api/nutrition/micros"] });
    queryClient.invalidateQueries({ queryKey: ["/api/daily-synthesis"] });
  };
  // Native meal logging — same endpoint the classic page used.
  const logMealMutation = useMutation({
    mutationFn: (m: { foodName: string; calories: number; proteinG?: number; carbsG?: number; fatG?: number; mealType?: string; microsJson?: any; source?: string }) =>
      post("/api/nutrition-logs", { logDate: todayISO, loggedBy: "athlete", source: "manual", ...m }),
    onSuccess: refreshNutrition,
  });
  const deleteMealMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/nutrition-logs/${id}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error("delete failed");
    },
    onSuccess: refreshNutrition,
  });
  const addSupplementMutation = useMutation({
    mutationFn: (s: { name: string; dose?: string; catalogKey?: string }) =>
      s.catalogKey
        ? post("/api/supplements/from-catalog", { catalogKey: s.catalogKey })
        : post("/api/supplements", { name: s.name, dose: s.dose ?? "", isActive: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/supplements"] }),
  });
  const removeSupplementMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/supplements/${id}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error("delete failed");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/supplements"] }),
  });

  // Hydration — real log (the server also bumps the goal on training days).
  const hydrationEntries: any[] = hydrationRaw?.entries ?? [];
  const hydration = {
    totalMl: hydrationRaw?.totalMl ?? 0,
    goalMl: hydrationRaw?.goalMl ?? null,
    entries: hydrationEntries,
  };
  const addHydrationMutation = useMutation({
    mutationFn: (ml: number) => post("/api/hydration", { amountMl: ml, date: todayISO }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hydration"] });
      queryClient.invalidateQueries({ queryKey: ["/api/daily-synthesis"] });
    },
  });
  const removeHydrationMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/hydration/${id}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error("delete failed");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/hydration"] }),
  });

  // Micronutrients — real roll-up; only entries that carried micro data count,
  // so show them only when at least one logged food had any.
  const microCoverage = microsRaw?.coverage?.withMicroData ?? 0;
  const micro = (microsRaw?.items ?? [])
    .filter((m: any) => m.amount > 0)
    .map((m: any) => ({ name: m.label, val: m.amount, goal: m.rda, unit: m.unit }));

  // ── Progress ──────────────────────────────────────────────────────
  const curves: any = analytics?.strengthCurves ?? {};
  const curveList: any[] = Object.values(curves);
  const topCurve = curveList.slice().sort((a, b) => (b.bestE1rm ?? 0) - (a.bestE1rm ?? 0))[0];
  const topPoints: number[] = (topCurve?.dataPoints ?? []).map((p: any) => Math.round(inUnit(p.e1rm)));
  const hasStrength = topPoints.length >= 3;
  const strengthTrajectory: number[] = hasStrength ? topPoints : [];
  const strengthIndex = hasStrength ? topPoints[topPoints.length - 1] : null;
  const strengthDelta = hasStrength && topPoints[0] > 0
    ? Math.round(((topPoints[topPoints.length - 1] - topPoints[0]) / topPoints[0]) * 1000) / 10
    : null;
  const strengthSince = hasStrength ? shortDate(topCurve?.dataPoints?.[0]?.date) : "";

  const pickLift = (needle: RegExp): number[] => {
    const c = curveList.find(c => needle.test((c.exerciseName ?? "").toLowerCase()));
    return c?.dataPoints?.map((p: any) => Math.round(inUnit(p.e1rm))) ?? [];
  };
  const liftSeries = {
    squat: pickLift(/^(back |barbell )?squat/), bench: pickLift(/^(barbell )?bench press/),
    deadlift: pickLift(/^(conventional |barbell )?deadlift/), press: pickLift(/overhead press|military press|^ohp|standing (barbell )?press/),
  };
  const liftMinis = [
    { key: "squat", name: "Back Squat" }, { key: "deadlift", name: "Deadlift" },
    { key: "bench", name: "Bench Press" }, { key: "press", name: "OH Press" },
  ].map(l => {
    const s = liftSeries[l.key];
    return { ...l, data: s, value: s.length ? String(s[s.length - 1]) : "—",
      delta: s.length >= 2 ? `${s[s.length - 1] - s[0] >= 0 ? "+" : ""}${s[s.length - 1] - s[0]}` : "" };
  }).filter(l => l.data.length >= (trendsLocked ? 1 : 2));

  const vCur = volumeAnalytics?.currentWeek ?? {};
  const vTargets = volumeAnalytics?.targets ?? {};
  const realVolume = Object.keys(vTargets).map((k) => {
    const sets = Math.round(vCur[k] ?? 0);
    const target = vTargets[k]?.max ?? vTargets[k]?.min ?? 0;
    return { name: vTargets[k]?.label ?? k, sets, target, color: sets < (vTargets[k]?.min ?? target) ? 1 : 0 };
  });
  const volumeByMuscle = realVolume.some(v => v.sets > 0) ? realVolume.filter(v => v.sets > 0) : [];

  const bc: any[] = Array.isArray(bodyComposition) ? [...bodyComposition] : [];
  bc.sort((a, b) => String(a.recordedAt ?? a.recordedDate ?? a.date).localeCompare(String(b.recordedAt ?? b.recordedDate ?? b.date)));
  const col = (...keys: string[]) => bc.map(e => keys.map(k => e[k]).find(v => v != null)).filter((v: any) => v != null);
  const bcWeight = col("weightLb", "weight").map(inUnit);
  const bcLean = col("leanMassLb", "leanMass").map(inUnit);
  const bcFat = col("bodyFatPercent", "bodyFat");
  const hasBodyComp = bc.length >= 2 && (bcLean.length >= 2 || bcFat.length >= 2 || bcWeight.length >= 2);
  const bodyComp = hasBodyComp ? { weight: bcWeight, leanMass: bcLean, bodyFat: bcFat } : null;
  const bcDelta = (a: number[]) => (a.length >= 2 ? Math.round((a[a.length - 1] - a[0]) * 10) / 10 : null);

  const prList = (Array.isArray(personalRecords) ? personalRecords : [])
    .map((r: any) => {
      const best = r.best1RM ?? r.best3RM ?? r.best5RM ?? null;
      const name = r.exercise?.name ?? "Lift";
      return {
        name,
        // A kg athlete's PR reads as she lifted it (62.5), anything else rounded.
        value: best?.weight != null ? (weightUnit === "kg" ? lbToEntryText(best.weight, "kg") : `${Math.round(best.weight)}`)
          : best?.e1rm != null ? `${Math.round(inUnit(best.e1rm))}` : "—",
        unit: weightUnit,
        date: best?.date ?? "",
        delta: "",
        img: exImg(name),
      };
    })
    .filter(r => r.value !== "—")
    .slice(0, 6);

  const pathwayKey = profile?.pathway ?? null;
  const pathwayLabel = pathwayKey ? (PATHWAYS[pathwayKey]?.label ?? pathwayKey) : "Not set";

  const hasAnyData = hasRecovery || hasTrainingHistory || logs.length > 0 || hydration.totalMl > 0;

  // The synthesis headline is now honest on empty data (shared/daily-synthesis),
  // but still only surface a "read" once there is something to read.
  const aiRead = hasAnyData ? (synthesis?.training?.note ?? synthesis?.headline ?? null) : null;

  const value = {
    // header
    firstName, greeting, kicker, kickerShort, weightUnit,
    // pathway
    pathwayKey, pathwayLabel,
    // recovery
    readiness, readinessPct: readiness ?? 0, readinessLabel,
    hrv: hrvNow != null ? String(Math.round(hrvNow)) : "—",
    hrvDelta: hrvNow != null && hrvSeries.length > 3 ? pctDelta(hrvNow, hrvSeries) : "",
    rhr: rhrNow != null ? String(Math.round(rhrNow)) : "—",
    sleep: fmtSleep(sleepH),
    sleepScore,
    sleepQuality: sleepScore != null ? `${sleepScore}% quality` : "",
    strain: "—",
    hrvTrend: hrvSeries,
    hrvTrendLabels: hrvPoints.length >= 2
      ? [shortDate(hrvPoints[0].recordedDate), shortDate(hrvPoints[Math.floor(hrvPoints.length / 2)].recordedDate), shortDate(hrvPoints[hrvPoints.length - 1].recordedDate)]
      : [],
    aiRead,
    synthesis,
    // full | reduce | deload | rest — null until a synthesis exists.
    directive: synthesis?.training?.directive ?? null,
    // Only a synthesis computed with the new `inputs` block can answer this;
    // older rows say nothing rather than guessing "not checked in".
    checkedInToday: synthesis?.inputs ? !!synthesis.inputs.checkedInToday : null,
    objectiveReadiness: synthesis?.inputs ? !!synthesis.inputs.objectiveReadiness : hasRecovery,
    // training
    todayWorkout,
    streak: adherence?.currentStreak ?? 0,
    totalWorkouts,
    weekDone, sessionsThisWeek,
    recentWorkouts,
    completionRate: adherence?.completionRate ?? null,
    // nutrition
    meals, kcalConsumed, kcalTarget, macros, targetsConfigured, nutritionShift, nutritionDayType, supplements, logSupplement, deficitPaused, measuredTdee,
    logMeal: logMealMutation.mutateAsync, logMealPending: logMealMutation.isPending,
    deleteMeal: (id: number) => deleteMealMutation.mutate(id),
    addSupplement: addSupplementMutation.mutateAsync, addSupplementPending: addSupplementMutation.isPending,
    removeSupplement: (id: number) => removeSupplementMutation.mutate(id),
    hydration,
    addHydration: (ml: number) => addHydrationMutation.mutate(ml),
    removeHydration: (id: number) => removeHydrationMutation.mutate(id),
    micro, microCoverage,
    // progress (real or empty — never seeded)
    strengthTrajectory, strengthIndex, strengthDelta, strengthSince,
    volumeByMuscle, liftSeries, liftMinis, bodyComp,
    bodyCompDelta: hasBodyComp ? { lean: bcDelta(bcLean), fat: bcDelta(bcFat), weight: bcDelta(bcWeight) } : null,
    prList,
    // liveness flags — every panel that could show data gates on one of these
    live: {
      identity: !!profile?.name,
      anyData: hasAnyData,
      recovery: hasRecovery,
      hrvTrend: hrvSeries.length >= 4,
      sleep: sleepH != null,
      workout: !!todayWorkout,
      history: hasTrainingHistory,
      week: hasTrainingHistory,
      nutrition: logs.length > 0,
      supplements: supplements.length > 0,
      hydration: hydration.goalMl != null,
      micro: micro.length > 0,
      strength: hasStrength,
      lifts: liftMinis.length > 0,
      volume: volumeByMuscle.length > 0,
      bodyComp: hasBodyComp,
      prs: prList.length > 0,
    },
  };

  return <AithosDataContext.Provider value={value}>{children}</AithosDataContext.Provider>;
}

export function useAithosData() {
  const v = useContext(AithosDataContext);
  if (!v) throw new Error("useAithosData must be used inside AithosDataProvider");
  return v;
}
