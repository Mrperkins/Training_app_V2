// Live-data adapter for the pixel-perfect designed screens.
// Maps the app's real APIs into the exact shapes the handoff prototypes
// consume. Personal data is real-or-placeholder ("—"); ambient chart
// series fall back to the design seeds (flagged via `live`) so layouts
// never collapse while an account is still empty.
/* eslint-disable */
// @ts-nocheck
import { createContext, useContext, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  HRV_TREND, RECOV_WEEK, TODAY_WORKOUT, MEALS, SUPPLEMENTS, COACH_MESSAGES,
  UPCOMING, ADHERENCE_30, SLEEP_STAGES, HR_LIVE, LIFT_SERIES, BODY_COMP,
  HYDRATION_DAY, MICRO, STRENGTH_TRAJECTORY, VOLUME_BY_MUSCLE,
} from "./runtime";
import { PATHWAYS } from "@shared/pathways";

const EX_IMG: Record<string, string> = {
  "back squat": "back-squat", "squat": "back-squat", "barbell squat": "back-squat",
  "romanian deadlift": "romanian-deadlift", "rdl": "romanian-deadlift",
  "deadlift": "deadlift", "bench press": "barbell-bench-press",
  "barbell bench press": "barbell-bench-press", "incline press": "incline-press",
  "incline bench press": "incline-press", "overhead press": "overhead-press",
  "barbell row": "barbell-row", "bent-over row": "barbell-row",
  "pull-up": "pull-up", "pullup": "pull-up",
};
function exImg(name: string): string {
  const key = Object.keys(EX_IMG).find(k => name.toLowerCase().includes(k));
  return `/redesign-img/${key ? EX_IMG[key] : "back-squat"}.jpg`;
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

const AithosDataContext = createContext<any>(null);

export function AithosDataProvider({ children }: { children: ReactNode }) {
  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);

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

  // ── Identity + header ─────────────────────────────────────────────
  const firstName = profile?.name?.split(" ")[0] || "athlete";
  const h = today.getHours();
  const greeting = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const kicker = today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const kickerShort = today.toLocaleDateString("en-US", { weekday: "long" }) + " · " +
    today.toLocaleDateString("en-US", { month: "short", day: "numeric" });

  // ── Recovery metrics ──────────────────────────────────────────────
  const ctx = recovery?.context ?? {};
  const readiness: number | null = ctx.readiness ?? null;
  // getReadinessLevel() returns high|medium|low and defaults to "medium" even
  // with no data, so gate the label on the numeric score being present, then
  // map the level to the design's Primed/Steady/Guarded vocabulary.
  const READ_LABEL: Record<string, string> = { high: "Primed", medium: "Steady", low: "Guarded" };
  const readinessLabel = readiness == null
    ? "—"
    : (READ_LABEL[ctx.readinessLevel] ?? (readiness >= 70 ? "Primed" : readiness >= 45 ? "Steady" : "Guarded"));
  // /api/biometrics/me returns newest-first — sort ascending by date for
  // the trend line, and take index 0 of the raw list as "latest".
  const bios: any[] = Array.isArray(biometrics) ? biometrics : [];
  const biosChrono = [...bios].sort((a, b) => String(a.recordedDate).localeCompare(String(b.recordedDate)));
  const hrvSeries = biosChrono.filter(b => b.hrvMs != null).map(b => b.hrvMs).slice(-14);
  const latestBio = bios[0] ?? null;
  const hrvNow = ctx.hrv ?? latestBio?.hrvMs ?? null;
  const rhrNow = latestBio?.restingHrBpm ?? null;
  const sleepH = ctx.sleep ?? sleepSummary?.latest?.durationHours ?? null;
  const sleepScore = sleepSummary?.latest?.score ?? null;

  // ── Today's workout ───────────────────────────────────────────────
  const todayWorkout = dashboard?.activeProgram && dashboard?.program
    ? {
        name: dashboard.program.name,
        block: `Week ${dashboard.activeProgram.currentWeek} · Day ${dashboard.activeProgram.currentDay}`,
        duration: Math.max(30, (dashboard.todayExercises?.length ?? 4) * 12),
        exercises: (dashboard.todayExercises ?? []).map((ex: any) => ({
          name: ex.name,
          sets: `${ex.sets} × ${ex.reps}`,
          load: "—",
          img: exImg(ex.name ?? ""),
        })),
      }
    : null;

  // ── Nutrition ─────────────────────────────────────────────────────
  const logs: any[] = Array.isArray(nutritionLogs) ? nutritionLogs : [];
  const meals = logs.map(l => ({
    time: l.mealType ? l.mealType.charAt(0).toUpperCase() + l.mealType.slice(1) : "—",
    name: l.foodName,
    kcal: l.calories ?? 0,
    p: Math.round(l.proteinG ?? 0), c: Math.round(l.carbsG ?? 0), f: Math.round(l.fatG ?? 0),
  }));
  // Targets nest under a per-mode key. The mode value ("postpartum_lactating")
  // doesn't always equal the response key ("postpartum"); map it. Recomp uses
  // baseCalories rather than a flat `calories`, so try both.
  const TARGET_KEY: Record<string, string> = {
    standard: "standard", recomp: "recomp", postpartum_lactating: "postpartum",
  };
  const tgt = targets?.[TARGET_KEY[targets?.mode] ?? targets?.mode] ?? targets?.standard ?? {};
  const kcalConsumed = logs.reduce((a, l) => a + (l.calories ?? 0), 0);
  const kcalTarget = tgt.calories ?? tgt.baseCalories ?? tgt.trainingDayCalories ?? 2400;
  const macros = {
    p: { v: Math.round(logs.reduce((a, l) => a + (l.proteinG ?? 0), 0)), t: tgt.proteinG ?? 180 },
    c: { v: Math.round(logs.reduce((a, l) => a + (l.carbsG ?? 0), 0)), t: tgt.carbsG ?? 250 },
    f: { v: Math.round(logs.reduce((a, l) => a + (l.fatG ?? 0), 0)), t: tgt.fatG ?? 70 },
  };

  const supplements = (Array.isArray(supplementsRaw) ? supplementsRaw : []).map((s: any) => ({
    id: s.id, name: s.name, dose: s.dose ?? "", timing: s.timing ?? s.schedule ?? "", taken: !!s.takenToday,
  }));

  // Marks a supplement taken for today via the same endpoint the classic
  // supplements page uses, then refetches so the checkmark sticks.
  const queryClient = useQueryClient();
  const logSupplementMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/supplements/${id}/log`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!r.ok) throw new Error("supplement log failed");
      return r.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/supplements"] }),
  });
  const logSupplement = (id: number | undefined) => {
    if (id != null) logSupplementMutation.mutate(id);
  };

  // ── Progress: estimated-1RM curves, lift series, volume, body comp, PRs ──
  const curves: any = analytics?.strengthCurves ?? {};
  const curveList: any[] = Object.values(curves);
  // Trajectory = the strongest lift's e1rm points over time (composite index).
  const topCurve = curveList.slice().sort((a, b) => (b.bestE1rm ?? 0) - (a.bestE1rm ?? 0))[0];
  const topPoints: number[] = (topCurve?.dataPoints ?? []).map((p: any) => Math.round(p.e1rm));
  const hasStrength = topPoints.length >= 3;
  const strengthTrajectory = hasStrength ? topPoints : STRENGTH_TRAJECTORY;
  const strengthIndex = hasStrength ? topPoints[topPoints.length - 1] : null;

  const pickLift = (needle: string): number[] => {
    const c = curveList.find(c => (c.exerciseName ?? "").toLowerCase().includes(needle));
    return c?.dataPoints?.map((p: any) => Math.round(p.e1rm)) ?? [];
  };
  const realLifts = {
    squat: pickLift("squat"), bench: pickLift("bench"),
    deadlift: pickLift("deadlift"), press: pickLift("press"),
  };
  const hasLifts = Object.values(realLifts).some((a: number[]) => a.length >= 2);
  const liftSeries = hasLifts
    ? {
        squat: realLifts.squat.length ? realLifts.squat : LIFT_SERIES.squat,
        bench: realLifts.bench.length ? realLifts.bench : LIFT_SERIES.bench,
        deadlift: realLifts.deadlift.length ? realLifts.deadlift : LIFT_SERIES.deadlift,
        press: realLifts.press.length ? realLifts.press : LIFT_SERIES.press,
      }
    : LIFT_SERIES;

  // Volume by muscle: this week's sets vs target ceiling (color 1 = under).
  const vCur = volumeAnalytics?.currentWeek ?? {};
  const vTargets = volumeAnalytics?.targets ?? {};
  const realVolume = Object.keys(vTargets).map((k) => {
    const sets = Math.round(vCur[k] ?? 0);
    const target = vTargets[k]?.max ?? vTargets[k]?.min ?? 0;
    return { name: vTargets[k]?.label ?? k, sets, target, color: sets < (vTargets[k]?.min ?? target) ? 1 : 0 };
  });
  const volumeByMuscle = realVolume.some(v => v.sets > 0) ? realVolume : VOLUME_BY_MUSCLE;

  // Body composition series (chronological).
  const bc: any[] = Array.isArray(bodyComposition) ? [...bodyComposition] : [];
  bc.sort((a, b) => String(a.recordedAt ?? a.recordedDate ?? a.date).localeCompare(String(b.recordedAt ?? b.recordedDate ?? b.date)));
  const hasBodyComp = bc.length >= 2;
  const bodyComp = hasBodyComp
    ? {
        weight: bc.map(e => e.weightLb ?? e.weightKg ?? e.weight).filter((v: any) => v != null),
        leanMass: bc.map(e => e.leanMassLb ?? e.leanMassKg ?? e.leanMass).filter((v: any) => v != null),
        bodyFat: bc.map(e => e.bodyFatPercent ?? e.bodyFat).filter((v: any) => v != null),
      }
    : BODY_COMP;

  // /api/personal-records → { exercise:{name}, best1RM:{weight,reps,e1rm,date},
  // best3RM, best5RM, bestVolume }[]. Prefer the 1RM, else the best available.
  const prList = (Array.isArray(personalRecords) ? personalRecords : [])
    .slice(0, 6)
    .map((r: any) => {
      const best = r.best1RM ?? r.best3RM ?? r.best5RM ?? null;
      const name = r.exercise?.name ?? "Lift";
      return {
        name,
        value: best?.weight != null ? `${Math.round(best.weight)}`
          : best?.e1rm != null ? `${Math.round(best.e1rm)}` : "—",
        unit: "lb",
        date: best?.date ?? "",
        delta: "",
        img: exImg(name),
      };
    });

  const pathwayKey = profile?.pathway ?? null;
  const pathwayLabel = pathwayKey ? (PATHWAYS[pathwayKey]?.label ?? pathwayKey) : "Not set";

  const value = {
    // header
    firstName, greeting, kicker, kickerShort,
    // pathway
    pathwayKey, pathwayLabel,
    // recovery
    readiness, readinessPct: readiness ?? 0, readinessLabel,
    hrv: hrvNow != null ? String(Math.round(hrvNow)) : "—",
    hrvDelta: hrvNow != null && hrvSeries.length > 3 ? pctDelta(hrvNow, hrvSeries) : "",
    rhr: rhrNow != null ? String(Math.round(rhrNow)) : "—",
    sleep: fmtSleep(sleepH),
    sleepQuality: sleepScore != null ? `${sleepScore}% quality` : "",
    strain: "—",
    hrvTrend: hrvSeries.length >= 4 ? hrvSeries : HRV_TREND,
    recovWeek: RECOV_WEEK,
    aiRead: synthesis?.training?.note ?? synthesis?.headline ?? synthesis?.note ?? null,
    // training
    todayWorkout,
    streak: adherence?.currentStreak ?? 0,
    totalWorkouts: adherence?.totalWorkouts ?? 0,
    upcoming: UPCOMING,
    adherence30: ADHERENCE_30,
    // nutrition
    meals, kcalConsumed, kcalTarget, macros, supplements, logSupplement,
    // messages
    coachMessages: COACH_MESSAGES,
    // progress (real when workout history exists, else design seeds)
    strengthTrajectory, volumeByMuscle, liftSeries, bodyComp,
    strengthIndex, prList,
    // ambient (no dedicated endpoint yet — design seeds)
    sleepStages: SLEEP_STAGES,
    hrLive: HR_LIVE,
    hydration: HYDRATION_DAY,
    micro: MICRO,
    // liveness flags — screens may use these to hide demo-only panels
    live: {
      identity: !!profile?.name,
      recovery: readiness != null || hrvNow != null,
      workout: !!todayWorkout,
      nutrition: logs.length > 0,
      supplements: supplements.length > 0,
      hrvTrend: hrvSeries.length >= 4,
      progress: hasStrength || volumeByMuscle !== VOLUME_BY_MUSCLE,
      messages: false,
    },
  };

  return <AithosDataContext.Provider value={value}>{children}</AithosDataContext.Provider>;
}

export function useAithosData() {
  const v = useContext(AithosDataContext);
  if (!v) throw new Error("useAithosData must be used inside AithosDataProvider");
  return v;
}
