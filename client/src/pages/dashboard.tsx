// VOLT athlete home — port of volt-snapshot-v2.jsx wired to backend APIs.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useVideoCoachUsage } from "@/hooks/use-video-coach-usage";
import { C, Ic, Label, Num, Delta, ThinBar, Arc, Rule, Dots, tint } from "@/lib/volt";
import { VoltSlideMenu } from "@/components/volt-client-shell";
import { WeeklyCheckinCard } from "@/components/weekly-checkin-card";
import type { ReactNode } from "react";
import type { PublicUser } from "@shared/models/auth";
import { AreaChart, Area, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { computeProjection, GOAL_SUB_TYPE_META, AGGRESSIVENESS_LABELS, type GoalSubType } from "@/lib/goal-projection";

type DashboardResp = {
  activeProgram: { id: number; currentWeek: number; currentDay: number; programId: number } | null;
  program: { name: string; daysPerWeek: number } | null;
  totalWorkouts: number;
  recentWorkouts: { id: number; completedAt: string | null; duration: number | null; dayLabel: string; volume: number; totalReps: number; totalSets: number }[];
  todayExercises: { id: number; name: string; muscleGroup: string; sets: number; reps: string }[];
  latestBody: { weight: number | null; bodyFatPercent: number | null; recordedAt: string | null } | null;
  bodyEntries: { weight: number | null; bodyFatPercent: number | null; recordedAt: string | null }[];
  personalRecords: { exerciseId: number; name: string; weight: number; reps: number; e1rm: number; date: string | null }[];
};
type Biometric = { recordedDate: string; hrvMs: number | null; restingHrBpm: number | null; sleepHours: number | null; recoveryScore: number | null; source: string };
type AdherenceResp = { currentStreak: number; longestStreak: number; totalWorkouts: number; completionRate: number };
type RecoveryResp = {
  readinessScore: number | null;
  recommendation: string | null;
  factors: { sleep: { value: number | null; score: number }; stress: { value: number | null; score: number } } | null;
  trend: { recordedAt?: string | null; readinessScore: number }[];
};
type ProfileResp = {
  name: string | null;
  pathway: string | null;
  recommendedCalories: number | null;
  recommendedProteinG: number | null;
  recommendedCarbsG: number | null;
  recommendedFatG: number | null;
  goalType: string | null;
  goalSubType: string | null;
  goalTargetValue: number | null;
  goalTargetDate: string | null;
  goalAggressiveness: number | null;
  currentWeightLb: number | null;
  bodyFatPercent: number | null;
  startingWeightLb: number | null;
  targetWeightLb: number | null;
} | null;
type NutritionLog = { calories: number; proteinG: number | null; carbsG: number | null; fatG: number | null };
type DailyReadResp = { text: string; source: string };

type WidgetId = "streak" | "volume" | "bio" | "body" | "nutrition" | "readiness" | "goals";
const DEFAULT_ORDER: WidgetId[] = ["streak", "goals", "volume", "bio", "body", "nutrition", "readiness"];

const WIDGET_META: Record<WidgetId, { label: string; icon: string; color: string }> = {
  goals: { label: "Goal", icon: "trophy", color: C.volt },
  streak: { label: "Streak", icon: "fire", color: C.amber },
  volume: { label: "Volume & PRs", icon: "trophy", color: C.volt },
  bio: { label: "Biometrics", icon: "heart", color: C.crimson },
  body: { label: "Body", icon: "ruler", color: C.sapphire },
  nutrition: { label: "Nutrition", icon: "drop", color: C.sapphire },
  readiness: { label: "Readiness", icon: "activity", color: C.emerald },
};

const todayISO = () => new Date().toISOString().slice(0, 10);

type AggregatedData = {
  firstName: string;
  pathway: string;
  weekDays: number[];
  streak: number;
  bestStreak: number;
  sessionsWk: number;
  sessionsGoal: number;
  volThisWk: number;
  volLastWk: number;
  recentSessions: { name: string; volume: number; isLatest: boolean }[];
  prs: { name: string; weight: number; reps: number; e1rm: number }[];
  body: {
    wt: number | null; wtDelta: number | null;
    bf: number | null; bfDelta: number | null;
    lbm: number | null;
  };
  bodyTrend: number[];
  bio: {
    readiness: number | null;
    sleep: number | null;
    sleepTarget: number;
    hrv: number | null;
    rhr: number | null;
    wearableConnected: boolean;
  };
  nut: { pro: number; proT: number; carb: number; carbT: number; fat: number; fatT: number; cal: number; calT: number };
  nextSession: string;
  hasProgram: boolean;
  goal: {
    hasGoal: boolean;
    goalSubType: GoalSubType;
    goalTargetValue: number | null;
    goalTargetDate: string | null;
    goalAggressiveness: number;
    currentWeightLb: number | null;
    bodyFatPct: number | null;
    startingWeightLb: number | null;
    targetWeightLb: number | null;
    progress: number | null;
  };
  rawBodyEntries: { weight: number | null; bodyFatPercent: number | null; recordedAt: string | null }[];
  rawPRs: { exerciseId: number; name: string; weight: number; reps: number; e1rm: number; date: string | null }[];
};

function aggregate(args: {
  user: PublicUser | null | undefined;
  profile: ProfileResp | undefined;
  dashboard: DashboardResp | undefined;
  adherence: AdherenceResp | undefined;
  recovery: RecoveryResp | undefined;
  nutritionLogs: NutritionLog[] | undefined;
  biometrics: Biometric[] | undefined;
}): AggregatedData {
  const { user, profile, dashboard, adherence, recovery, nutritionLogs, biometrics } = args;

  const firstName = profile?.name?.split(" ")[0] || user?.firstName || "Athlete";
  const pathway = profile?.pathway || "general";

  // Weekly sessions Mon–Sun → 1=session done that day
  const now = new Date();
  const monday = new Date(now);
  const dayOfWeek = (now.getDay() + 6) % 7;
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - dayOfWeek);
  const weekDays = [0, 0, 0, 0, 0, 0, 0];
  const recent = dashboard?.recentWorkouts || [];
  for (const w of recent) {
    if (!w.completedAt) continue;
    const d = new Date(w.completedAt);
    const idx = Math.floor((d.getTime() - monday.getTime()) / (24 * 3600 * 1000));
    if (idx >= 0 && idx < 7) weekDays[idx] = 1;
  }

  const ms = 24 * 3600 * 1000;
  const t = now.getTime();
  let volThisWk = 0, volLastWk = 0;
  for (const w of recent) {
    if (!w.completedAt) continue;
    const age = t - new Date(w.completedAt).getTime();
    if (age < 7 * ms) volThisWk += w.volume;
    else if (age < 14 * ms) volLastWk += w.volume;
  }

  const sessionsWk = weekDays.reduce((a, b) => a + b, 0);
  const sessionsGoal = dashboard?.program?.daysPerWeek || 5;

  const recentSessions = recent.slice(0, 3).map((w, i) => ({
    name: w.dayLabel,
    volume: w.volume,
    isLatest: i === 0,
  }));

  const prs = (dashboard?.personalRecords || []).slice(0, 3).map(p => ({
    name: p.name, weight: p.weight, reps: p.reps, e1rm: p.e1rm,
  }));

  const lb = dashboard?.latestBody;
  const trendEntries = (dashboard?.bodyEntries || []).slice(0, 4).reverse();
  const fourWeeksAgo = trendEntries[0];
  const wt = lb?.weight ?? null;
  const bf = lb?.bodyFatPercent ?? null;
  const wtDelta = (wt != null && fourWeeksAgo?.weight != null) ? +(wt - fourWeeksAgo.weight).toFixed(1) : null;
  const bfDelta = (bf != null && fourWeeksAgo?.bodyFatPercent != null) ? +(bf - fourWeeksAgo.bodyFatPercent).toFixed(1) : null;
  const lbm = (wt != null && bf != null) ? +(wt * (1 - bf / 100)).toFixed(1) : null;
  const bodyTrend = trendEntries.map(e => e.weight ?? 0).filter(v => v > 0);

  const sortedBio = [...(biometrics || [])].sort((a, b) => (a.recordedDate < b.recordedDate ? 1 : -1));
  const hrv = sortedBio.find(b => b.hrvMs != null)?.hrvMs ?? null;
  const rhr = sortedBio.find(b => b.restingHrBpm != null)?.restingHrBpm ?? null;
  const wearableConnected = sortedBio.some(b => b.source !== "manual");

  const readiness = recovery?.readinessScore ?? null;
  const sleep = recovery?.factors?.sleep?.value ?? sortedBio.find(b => b.sleepHours != null)?.sleepHours ?? null;

  const logs = nutritionLogs || [];
  const sum = logs.reduce(
    (acc, l) => ({
      cal: acc.cal + (l.calories || 0),
      pro: acc.pro + (l.proteinG || 0),
      carb: acc.carb + (l.carbsG || 0),
      fat: acc.fat + (l.fatG || 0),
    }),
    { cal: 0, pro: 0, carb: 0, fat: 0 }
  );

  let nextSession = "Open a program";
  const todayEx = dashboard?.todayExercises || [];
  if (todayEx.length > 0 && dashboard?.program) {
    nextSession = `${dashboard.program.name} · Day ${dashboard.activeProgram?.currentDay}`;
  }

  return {
    firstName,
    pathway,
    weekDays,
    streak: adherence?.currentStreak ?? 0,
    bestStreak: Math.max(adherence?.longestStreak ?? 0, adherence?.currentStreak ?? 0, 1),
    sessionsWk,
    sessionsGoal,
    volThisWk,
    volLastWk,
    recentSessions,
    prs,
    body: { wt, wtDelta, bf, bfDelta, lbm },
    bodyTrend,
    bio: { readiness, sleep, sleepTarget: 7, hrv, rhr, wearableConnected },
    nut: {
      pro: Math.round(sum.pro), proT: profile?.recommendedProteinG ?? 165,
      carb: Math.round(sum.carb), carbT: profile?.recommendedCarbsG ?? 250,
      fat: Math.round(sum.fat), fatT: profile?.recommendedFatG ?? 80,
      cal: Math.round(sum.cal), calT: profile?.recommendedCalories ?? 2400,
    },
    nextSession,
    hasProgram: !!dashboard?.activeProgram,
    goal: (() => {
      const hasGoal = !!profile?.goalType;
      const goalSubType = (profile?.goalSubType as GoalSubType) ?? (
        profile?.goalType === "lose_fat" ? "lose_weight" :
        profile?.goalType === "gain_muscle" ? "gain_muscle" :
        profile?.goalType === "recomp" ? "recomp" : "maintain"
      );
      const curW = dashboard?.latestBody?.weight ?? profile?.currentWeightLb ?? null;
      const startW = profile?.startingWeightLb ?? curW;
      const targetV = profile?.goalTargetValue ?? null;             // amount to lose/gain
      const curBfPct = dashboard?.latestBody?.bodyFatPercent ?? profile?.bodyFatPercent ?? null;
      let progress: number | null = null;
      if (goalSubType === "lose_weight" && targetV != null && startW != null && curW != null) {
        const lostSoFar = Math.max(0, startW - curW);
        progress = Math.min(100, Math.round((lostSoFar / targetV) * 100));
      } else if (goalSubType === "gain_muscle" && targetV != null && startW != null && curW != null) {
        const gainedSoFar = Math.max(0, curW - startW);
        progress = Math.min(100, Math.round((gainedSoFar / targetV) * 100));
      } else if (goalSubType === "lose_fat_percent" && targetV != null && curBfPct != null) {
        // targetV = target BF%; progress = how much of the BF% reduction achieved
        const startBfPct = profile?.bodyFatPercent ?? curBfPct;
        const totalReduce = Math.max(0.1, startBfPct - targetV);
        const reducedSoFar = Math.max(0, startBfPct - curBfPct);
        progress = Math.min(100, Math.round((reducedSoFar / totalReduce) * 100));
      } else if (profile?.targetWeightLb != null && curW != null && startW != null) {
        // Legacy: absolute targetWeightLb fallback
        const totalDiff = Math.abs(profile.targetWeightLb - startW);
        if (totalDiff > 0) {
          const moved = Math.abs(curW - startW);
          const dir = (profile.targetWeightLb < startW)
            ? (curW <= startW ? moved : 0)
            : (curW >= startW ? moved : 0);
          progress = Math.min(100, Math.round((dir / totalDiff) * 100));
        }
      }
      return {
        hasGoal,
        goalSubType,
        goalTargetValue: profile?.goalTargetValue ?? null,
        goalTargetDate: profile?.goalTargetDate ?? null,
        goalAggressiveness: profile?.goalAggressiveness ?? 3,
        currentWeightLb: curW,
        bodyFatPct: dashboard?.latestBody?.bodyFatPercent ?? profile?.bodyFatPercent ?? null,
        startingWeightLb: startW ?? null,
        targetWeightLb: profile?.targetWeightLb ?? null,
        progress,
      };
    })(),
    rawBodyEntries: (dashboard?.bodyEntries || []).slice().reverse(),
    rawPRs: dashboard?.personalRecords || [],
  };
}

function W_Streak({ D }: { D: AggregatedData }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          <Label>Current Streak</Label>
          <div style={{ marginTop: 8 }}>
            <Num size={56} color={C.amber}>{D.streak}</Num>
            <span style={{ color: C.amber, fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 600, marginTop: 2, display: "block" }}>
              {D.streak === 1 ? "consecutive day" : "consecutive days"}
            </span>
          </div>
          <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ color: C.t4, fontSize: 11 }}>Personal best</div>
            <div style={{ color: C.t2, fontFamily: "'Rajdhani',sans-serif", fontSize: 14, fontWeight: 700 }}>{D.bestStreak} days</div>
          </div>
          <div style={{ marginTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <Label>Progress to best</Label>
              <span style={{ color: C.t3, fontSize: 10, fontWeight: 600 }}>{D.streak}/{D.bestStreak}</span>
            </div>
            <ThinBar pct={D.streak / Math.max(1, D.bestStreak)} color={C.amber} h={2} />
          </div>
        </div>
        <div>
          <Label>This Week</Label>
          <div style={{ display: "flex", gap: 5, marginTop: 8 }}>
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
                <div style={{
                  width: 30, height: 30, borderRadius: 6,
                  background: D.weekDays[i] ? tint(C.amber, 13) : C.ink4,
                  border: `1px solid ${D.weekDays[i] ? tint(C.amber, 33) : C.seam}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  transition: "all 0.3s",
                }}>
                  {D.weekDays[i] ? <Ic n="check" sz={12} col={C.amber} /> : <div style={{ width: 4, height: 4, borderRadius: 2, background: C.t5 }} />}
                </div>
                <span style={{ color: C.t5, fontSize: 9, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>{d}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <Label>Sessions</Label>
              <span style={{ color: C.amber, fontFamily: "'Rajdhani',sans-serif", fontSize: 13, fontWeight: 700 }}>{D.sessionsWk} / {D.sessionsGoal}</span>
            </div>
            <ThinBar pct={D.sessionsWk / Math.max(1, D.sessionsGoal)} color={C.amber} h={2} />
          </div>
        </div>
      </div>
    </div>
  );
}

function W_Volume({ D }: { D: AggregatedData }) {
  const volPctChange = D.volLastWk > 0 ? Math.round(((D.volThisWk - D.volLastWk) / D.volLastWk) * 100) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div>
          <Label>Weekly Volume</Label>
          <div style={{ marginTop: 8 }}>
            <Num size={52} color={C.volt} unit="lbs" unitSize={16}>
              {D.volThisWk >= 1000 ? (D.volThisWk / 1000).toFixed(1) + "K" : Math.round(D.volThisWk).toString()}
            </Num>
          </div>
          <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
            {D.volLastWk > 0 ? <Delta val={volPctChange} /> : <span style={{ color: C.t4, fontSize: 10 }}>No prior week</span>}
            <span style={{ color: C.t4, fontSize: 10 }}>vs last week</span>
          </div>
        </div>
      </div>
      <Rule />
      <div>
        <Label color={C.t4}>Recent Sessions</Label>
        {D.recentSessions.length === 0 ? (
          <div style={{ color: C.t4, fontSize: 12, marginTop: 12 }}>No completed sessions yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 10 }}>
            {D.recentSessions.map((s, i) => (
              <div key={i} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "10px 0",
                borderBottom: i < D.recentSessions.length - 1 ? `1px solid ${C.seam}` : "none",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {s.isLatest && (
                    <div style={{ background: C.volt, borderRadius: 3, padding: "1px 5px" }}>
                      <span style={{ color: "#000", fontSize: 8, fontWeight: 800, letterSpacing: 1.5, fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase" }}>Last</span>
                    </div>
                  )}
                  <span style={{ color: s.isLatest ? C.t1 : C.t3, fontSize: 13, fontWeight: s.isLatest ? 600 : 400 }}>{s.name}</span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ color: s.isLatest ? C.volt : C.t2, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700 }}>
                    {s.volume >= 1000 ? (s.volume / 1000).toFixed(1) + "K" : Math.round(s.volume)}
                  </span>
                  <span style={{ color: C.t4, fontSize: 10, marginLeft: 3 }}>lbs</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Rule />
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <Label color={C.t4}>Personal Records</Label>
          <Link href="/records">
            <span style={{ color: C.volt, fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", cursor: "pointer" }}>All →</span>
          </Link>
        </div>
        {D.prs.length === 0 ? (
          <div style={{ color: C.t4, fontSize: 12 }}>Log a working set to see your PRs.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {D.prs.map((p, i) => (
              <div key={i} data-testid={`row-pr-${i}`} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "10px 0",
                borderBottom: i < D.prs.length - 1 ? `1px solid ${C.seam}` : "none",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Ic n="trophy" sz={13} col={C.volt} />
                  <span style={{ color: C.t2, fontSize: 13, fontWeight: 500 }}>{p.name}</span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ color: C.volt, fontFamily: "'Rajdhani',sans-serif", fontSize: 17, fontWeight: 700 }}>{p.weight}</span>
                  <span style={{ color: C.t4, fontSize: 10, marginLeft: 3 }}>lbs × {p.reps}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function W_Body({ D }: { D: AggregatedData }) {
  if (D.body.wt == null) {
    return <EmptyMetric label="No body composition logged" cta="Log a measurement" href="/body" />;
  }
  const metrics = [
    { label: "Body Weight", val: D.body.wt.toFixed(1), unit: "lbs", delta: D.body.wtDelta ?? 0, invert: true, color: C.sapphire },
    { label: "Body Fat", val: D.body.bf != null ? D.body.bf.toFixed(1) : "—", unit: "%", delta: D.body.bfDelta ?? 0, invert: true, color: C.orchid },
    { label: "Lean Mass", val: D.body.lbm != null ? D.body.lbm.toFixed(1) : "—", unit: "lbs", delta: 0, invert: false, color: C.emerald },
  ];
  const trendData = D.bodyTrend.length >= 2 ? D.bodyTrend : null;
  const tMin = trendData ? Math.min(...trendData) : 0;
  const tMax = trendData ? Math.max(...trendData) : 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 0 }}>
        {metrics.map((m, i) => (
          <div key={m.label} style={{
            flex: 1,
            padding: "0 16px 0 0",
            borderRight: i < metrics.length - 1 ? `1px solid ${C.seam}` : "none",
            marginRight: i < metrics.length - 1 ? 16 : 0,
          }}>
            <Label>{m.label}</Label>
            <div style={{ marginTop: 8 }}>
              <Num size={26} color={m.color}>{m.val}</Num>
              <span style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>{m.unit}</span>
            </div>
            <div style={{ marginTop: 6 }}>
              <Delta val={m.delta} invert={m.invert} size={10} />
            </div>
          </div>
        ))}
      </div>
      {trendData && (
        <>
          <Rule />
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <Label>Recent Weight Trend</Label>
              <span style={{ color: C.emerald, fontSize: 10, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
                Δ {(trendData[trendData.length - 1] - trendData[0]).toFixed(1)} lbs
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 48 }}>
              {trendData.map((v, i) => {
                const pct = tMax > tMin ? (v - tMin) / (tMax - tMin) : 0.5;
                const h = 12 + pct * 36;
                const isLatest = i === trendData.length - 1;
                return (
                  <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                    <div style={{
                      width: "100%", height: h, borderRadius: 3,
                      background: isLatest ? C.sapphire : tint(C.sapphire, 21),
                      boxShadow: isLatest ? `0 0 10px ${tint(C.sapphire, 31)}` : "none",
                    }} />
                    <div style={{ color: C.t5, fontSize: 9, fontFamily: "'DM Sans',sans-serif" }}>W{i + 1}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function W_Bio({ D }: { D: AggregatedData }) {
  const { readiness, sleep, hrv, rhr, wearableConnected } = D.bio;
  if (readiness == null && hrv == null && rhr == null) {
    return <EmptyMetric label="No recovery check-in or wearable data" cta="Log a check-in" href="/recovery" />;
  }
  const readinessColor = readiness == null ? C.t4 : readiness >= 80 ? C.emerald : readiness >= 60 ? C.amber : C.t4;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
        <Arc pct={(readiness ?? 0) / 100} size={100} stroke={6} color={readinessColor} trackColor={C.ink4} glow>
          <div style={{ textAlign: "center" }}>
            <div style={{ color: readinessColor, fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, lineHeight: 1 }}>{readiness ?? "—"}</div>
            <div style={{ color: C.t4, fontSize: 9, letterSpacing: 1.5, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", marginTop: 2 }}>Ready</div>
          </div>
        </Arc>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            { label: "HRV", val: hrv != null ? `${Math.round(hrv)}` : "—", sub: hrv != null ? "ms" : "Connect wearable", color: C.sapphire },
            { label: "Resting HR", val: rhr != null ? `${rhr}` : "—", sub: rhr != null ? "bpm" : "Connect wearable", color: C.crimson },
            { label: "Sleep", val: sleep != null ? `${sleep}h` : "—", sub: sleep != null ? (sleep >= 7 ? "Above 7h" : "Below 7h") : "No data", color: C.orchid },
          ].map(m => (
            <div key={m.label} style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <div style={{ width: 6, height: 22, borderRadius: 3, background: m.color, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <Label>{m.label}</Label>
                  <span style={{ color: m.val === "—" ? C.t4 : m.color, fontFamily: "'Rajdhani',sans-serif", fontSize: 16, fontWeight: 700 }}>{m.val}</span>
                </div>
                <div style={{ color: C.t5, fontSize: 10, marginTop: 2 }}>{m.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {!wearableConnected && (hrv == null || rhr == null) && (
        <Link href="/connections">
          <div data-testid="link-connect-wearable" style={{
            background: tint(C.sapphire, 5), border: `1px solid ${tint(C.sapphire, 16)}`,
            borderRadius: 8, padding: "9px 12px", display: "flex", alignItems: "center", justifyContent: "space-between",
            cursor: "pointer",
          }}>
            <span style={{ color: C.sapphire, fontSize: 12, fontWeight: 600 }}>Connect a wearable for HRV & resting HR</span>
            <Ic n="chevR" sz={12} col={C.sapphire} />
          </div>
        </Link>
      )}
      {readiness != null && (
        <div style={{
          background: readiness >= 80 ? tint(C.emerald, 3) : tint(C.amber, 3),
          border: `1px solid ${tint(readiness >= 80 ? C.emerald : C.amber, 13)}`,
          borderRadius: 8, padding: "9px 12px",
        }}>
          <span style={{ color: readiness >= 80 ? C.emerald : C.amber, fontSize: 12, fontWeight: 500, lineHeight: 1.4 }}>
            {readiness >= 80
              ? "All systems green. High-intensity training is optimal today."
              : readiness >= 60
                ? "Recovery slightly below baseline. Consider moderate intensity."
                : "Recovery is low. Light session recommended."}
          </span>
        </div>
      )}
    </div>
  );
}

function W_Nutrition({ D }: { D: AggregatedData }) {
  const { pro, proT, carb, carbT, fat, fatT, cal, calT } = D.nut;
  const macros = [
    { label: "Protein", cur: pro, target: proT, color: C.volt, unit: "g" },
    { label: "Carbs", cur: carb, target: carbT, color: C.sapphire, unit: "g" },
    { label: "Fat", cur: fat, target: fatT, color: C.amber, unit: "g" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {macros.map(m => (
          <div key={m.label}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 7 }}>
              <Label>{m.label}</Label>
              <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                <span style={{ color: m.cur >= m.target * 0.9 ? m.color : C.t4, fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700 }}>{m.cur}</span>
                <span style={{ color: C.t5, fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}>/ {m.target}{m.unit}</span>
              </div>
            </div>
            <ThinBar pct={m.cur / Math.max(1, m.target)} color={m.color} h={2} />
          </div>
        ))}
      </div>
      <Rule />
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
          <Label>Daily Calories</Label>
          <span style={{ color: C.t3, fontSize: 10, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>{Math.max(0, calT - cal)} remaining</span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginBottom: 8 }}>
          <Num size={32} color={C.t1}>{cal}</Num>
          <span style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>/ {calT} kcal</span>
        </div>
        <ThinBar pct={cal / Math.max(1, calT)} color={C.emerald} h={2} />
      </div>
    </div>
  );
}

function W_Readiness({ D }: { D: AggregatedData }) {
  const { readiness, sleep } = D.bio;
  if (readiness == null) {
    return <EmptyMetric label="No recovery check-in today" cta="Log a check-in" href="/recovery" />;
  }
  const col = readiness >= 80 ? C.emerald : readiness >= 60 ? C.amber : C.t4;
  const label = readiness >= 80 ? "Optimal" : readiness >= 60 ? "Moderate" : "Recovery";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
      <Arc pct={readiness / 100} size={140} stroke={7} color={col} trackColor={C.ink4} glow>
        <div style={{ textAlign: "center" }}>
          <div style={{ color: col, fontFamily: "'Rajdhani',sans-serif", fontSize: 44, fontWeight: 700, lineHeight: 1 }}>{readiness}</div>
          <div style={{ color: C.t4, fontSize: 10, letterSpacing: 2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", marginTop: 3 }}>{label}</div>
        </div>
      </Arc>
      <div style={{ width: "100%", display: "flex", gap: 8 }}>
        {[
          { k: "Sleep", v: sleep != null ? `${sleep}h` : "—", ok: (sleep ?? 0) >= 7 },
          { k: "Score", v: `${readiness}`, ok: readiness >= 70 },
          { k: "Sessions", v: `${D.sessionsWk}/${D.sessionsGoal}`, ok: D.sessionsWk >= D.sessionsGoal },
        ].map(m => (
          <div key={m.k} style={{ flex: 1, background: C.ink4, borderRadius: 8, padding: "10px 8px", textAlign: "center", border: `1px solid ${C.seam}` }}>
            <div style={{ color: m.ok ? C.emerald : C.amber, fontFamily: "'Rajdhani',sans-serif", fontSize: 15, fontWeight: 700 }}>{m.v}</div>
            <Label>{m.k}</Label>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyMetric({ label, cta, href }: { label: string; cta: string; href: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "8px 0" }}>
      <div style={{ color: C.t4, fontSize: 13 }}>{label}</div>
      <Link href={href}>
        <span style={{ color: C.volt, fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", cursor: "pointer" }}>
          {cta} →
        </span>
      </Link>
    </div>
  );
}

type GoalsMetric = "weight" | "bf" | "lean" | "strength";

function W_Goals({ D }: { D: AggregatedData }) {
  const { goal, rawBodyEntries, rawPRs } = D;
  const [, setLocation] = useLocation();
  const [activeMetric, setActiveMetric] = useState<GoalsMetric>("weight");

  const meta = GOAL_SUB_TYPE_META[goal.goalSubType];
  const AGGR_COLORS = [C.emerald, C.emerald, C.amber, C.amber, C.crimson];
  const aggrColor = AGGR_COLORS[(goal.goalAggressiveness ?? 3) - 1] ?? C.volt;
  const aggrLabel = AGGRESSIVENESS_LABELS[(goal.goalAggressiveness ?? 3) - 1] ?? "Moderate";

  // Available metrics — only show if data exists
  const hasBfData = rawBodyEntries.some(e => e.bodyFatPercent != null);
  const hasLeanData = rawBodyEntries.some(e => e.weight != null && e.bodyFatPercent != null);
  const hasStrength = rawPRs.length > 0;
  const hasBodyEntries = rawBodyEntries.some(e => e.weight != null);

  const availableMetrics: { id: GoalsMetric; label: string }[] = [
    { id: "weight", label: "Weight" },
    ...(hasBfData ? [{ id: "bf" as GoalsMetric, label: "Body Fat %" }] : []),
    ...(hasLeanData ? [{ id: "lean" as GoalsMetric, label: "Lean Mass" }] : []),
    ...(hasStrength ? [{ id: "strength" as GoalsMetric, label: "Strength" }] : []),
  ];

  // Ensure activeMetric is valid
  const effectiveMetric = availableMetrics.find(m => m.id === activeMetric)
    ? activeMetric
    : "weight";

  // Build projection points (for overlay)
  const targetV = goal.goalTargetValue;
  const projection = useMemo(() => {
    if (!targetV || !goal.startingWeightLb) return null;
    return computeProjection({
      goalSubType: goal.goalSubType,
      aggressiveness: goal.goalAggressiveness ?? 3,
      startingWeightLb: goal.startingWeightLb,
      startingBodyFatPercent: goal.bodyFatPct,
      targetValue: targetV,
      targetDate: goal.goalTargetDate ? new Date(goal.goalTargetDate) : null,
    });
  }, [goal, targetV]);

  // Deadline chip
  const weeksLeft = goal.goalTargetDate
    ? Math.ceil((new Date(goal.goalTargetDate).getTime() - Date.now()) / (7 * 24 * 3600 * 1000))
    : projection?.weeksNeeded ?? null;

  // Build chart data by metric
  const chartData = useMemo(() => {
    if (effectiveMetric === "strength") {
      // Top lift = exercise with the highest e1rm
      if (rawPRs.length === 0) return [];
      const topLift = rawPRs.reduce((best, p) => p.e1rm > best.e1rm ? p : best, rawPRs[0]);
      // Filter to that exercise's entries (same exerciseId), sorted by date
      const entries = rawPRs
        .filter(p => p.exerciseId === topLift.exerciseId && p.date)
        .sort((a, b) => new Date(a.date!).getTime() - new Date(b.date!).getTime());
      // If there's only one dated entry for this exercise, show it as a single point
      const series = entries.length > 0 ? entries : [topLift];
      return series.map(p => ({
        name: p.date
          ? new Date(p.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })
          : topLift.name,
        actual: p.e1rm,
        projected: null as number | null,
      }));
    }
    // Body metrics — combine actual entries + projected overlay
    const projMap = new Map<number, { weightLb: number; leanMassLb: number; fatMassLb: number }>();
    if (projection) {
      projection.points.forEach(pt => projMap.set(pt.week, pt));
    }
    // Actual entries sorted oldest→newest
    const sorted = rawBodyEntries
      .filter(e => e.recordedAt && (effectiveMetric === "weight" ? e.weight != null : effectiveMetric === "bf" ? e.bodyFatPercent != null : e.weight != null && e.bodyFatPercent != null))
      .slice()
      .sort((a, b) => new Date(a.recordedAt!).getTime() - new Date(b.recordedAt!).getTime());

    const actualPts = sorted.map(e => {
      const date = new Date(e.recordedAt!);
      const wt = e.weight ?? 0;
      const bf = e.bodyFatPercent ?? 0;
      const lean = wt * (1 - bf / 100);
      const name = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      const actual =
        effectiveMetric === "weight" ? (e.weight ?? null)
        : effectiveMetric === "bf" ? (e.bodyFatPercent ?? null)
        : lean;
      return { name, actual, projected: null as number | null };
    });

    // Append projection points (weeks from today)
    const projPts = (projection?.points ?? []).map(pt => {
      const name = pt.week === 0 ? "Now" : `+${pt.week}w`;
      const projected =
        effectiveMetric === "weight" ? pt.weightLb
        : effectiveMetric === "bf" ? +(pt.fatMassLb / pt.weightLb * 100).toFixed(1)
        : pt.leanMassLb;
      return { name, actual: null as number | null, projected };
    });

    return [...actualPts, ...projPts];
  }, [effectiveMetric, rawBodyEntries, rawPRs, projection]);

  const metricColor = effectiveMetric === "bf" ? C.amber : effectiveMetric === "lean" ? C.emerald : effectiveMetric === "strength" ? C.sapphire : C.volt;

  if (!goal.hasGoal) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "16px 0" }}>
        <Ic n="trophy" sz={32} col={C.t5} />
        <div style={{ color: C.t4, fontSize: 13, textAlign: "center", fontFamily: "'DM Sans',sans-serif" }}>
          No goal set yet
        </div>
        <button
          data-testid="button-set-goal"
          onClick={() => setLocation("/profile")}
          style={{
            background: tint(C.volt, 12), border: `1px solid ${tint(C.volt, 24)}`,
            color: C.volt, padding: "8px 16px", fontSize: 11, fontWeight: 700,
            letterSpacing: 0.8, textTransform: "uppercase", cursor: "pointer",
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          Set Goal →
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header: goal type + deadline chip + progress ring */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Ic n={meta.icon} sz={16} col={C.volt} />
          <span style={{ color: C.t1, fontSize: 15, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", letterSpacing: 0.5 }}>
            {meta.label}
          </span>
          {/* Deadline chip */}
          {weeksLeft != null && (
            <span data-testid="text-goal-deadline-chip" style={{
              color: weeksLeft <= 4 ? C.crimson : weeksLeft <= 8 ? C.amber : C.t4,
              fontSize: 10, fontWeight: 700, letterSpacing: 0.8,
              fontFamily: "'DM Sans',sans-serif", padding: "2px 7px",
              background: tint(weeksLeft <= 4 ? C.crimson : C.seam, 8),
              border: `1px solid ${tint(weeksLeft <= 4 ? C.crimson : C.seam, 16)}`,
            }}>
              {weeksLeft > 0 ? `−${weeksLeft}w` : "Due"}
            </span>
          )}
        </div>
        {/* Circular progress ring */}
        <div style={{ position: "relative", width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Arc
            pct={(goal.progress ?? 0) / 100}
            color={C.volt}
            trackColor={tint(C.volt, 10)}
            size={44}
            stroke={4}
          />
          <span data-testid="text-widget-goal-progress" style={{
            position: "absolute", fontSize: 9, fontWeight: 700, color: C.volt,
            fontFamily: "'DM Sans',sans-serif", fontVariantNumeric: "tabular-nums",
          }}>
            {goal.progress ?? 0}%
          </span>
        </div>
      </div>

      {/* Aggressiveness badge */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{
          color: aggrColor, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase",
          fontFamily: "'DM Sans',sans-serif", padding: "2px 8px",
          background: tint(aggrColor, 10), border: `1px solid ${tint(aggrColor, 20)}`,
        }}>
          {aggrLabel}
        </span>
        {targetV != null && (
          <span style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>
            Target: <span style={{ color: C.volt, fontWeight: 700 }}>{targetV} {meta.unit}</span>
          </span>
        )}
      </div>

      {/* Metric toggle pills */}
      {availableMetrics.length > 1 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {availableMetrics.map(m => {
            const active = effectiveMetric === m.id;
            const mc = m.id === "bf" ? C.amber : m.id === "lean" ? C.emerald : m.id === "strength" ? C.sapphire : C.volt;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`button-metric-${m.id}`}
                onClick={() => setActiveMetric(m.id)}
                style={{
                  padding: "4px 10px", fontSize: 10, fontWeight: 700, letterSpacing: 0.8,
                  textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
                  background: active ? tint(mc, 14) : "transparent",
                  color: active ? mc : C.t4,
                  border: `1px solid ${active ? tint(mc, 28) : C.seam}`,
                  cursor: "pointer",
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Chart — actual vs projected (or strength e1rm) */}
      {effectiveMetric !== "strength" && !hasBodyEntries ? (
        <div style={{
          padding: "16px 8px", textAlign: "center", border: `1px solid ${C.seam}`,
          color: C.t4, fontSize: 11, fontFamily: "'DM Sans',sans-serif",
        }}>
          <Ic n="bar" sz={20} col={C.t5} sx={{ display: "block", margin: "0 auto 6px" }} />
          No data yet — log your first body measurement
        </div>
      ) : chartData.length > 0 ? (
        <ResponsiveContainer width="100%" height={90}>
          <AreaChart data={chartData} margin={{ top: 2, right: 4, left: -28, bottom: 0 }}>
            <defs>
              <linearGradient id="gact" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={metricColor} stopOpacity={0.3} />
                <stop offset="95%" stopColor={metricColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="name" tick={{ fill: "var(--t4)", fontSize: 7 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <YAxis domain={["auto", "auto"]} hide />
            <Tooltip
              contentStyle={{ background: "var(--ink-2)", border: "1px solid var(--seam)", fontSize: 9 }}
              itemStyle={{ color: "var(--t1)" }}
            />
            {/* Actual (area fill) */}
            <Area type="monotone" dataKey="actual" stroke={metricColor} strokeWidth={1.5} fill="url(#gact)" dot={false} name="Actual" connectNulls={false} />
            {/* Projected (dashed line, no fill) */}
            {effectiveMetric !== "strength" && (
              <Area type="monotone" dataKey="projected" stroke={metricColor} strokeWidth={1} strokeDasharray="4 3" fill="none" dot={false} name="Projected" connectNulls={false} />
            )}
          </AreaChart>
        </ResponsiveContainer>
      ) : null}

      <button
        data-testid="button-edit-goal-widget"
        onClick={() => setLocation("/profile")}
        style={{
          background: "transparent", border: `1px solid var(--seam)`,
          color: "var(--t4)", padding: "6px 12px", fontSize: 10, fontWeight: 700,
          letterSpacing: 0.8, textTransform: "uppercase", cursor: "pointer",
          fontFamily: "'DM Sans',sans-serif", width: "100%",
        }}
      >
        Edit Goal
      </button>
    </div>
  );
}

const RENDERERS: Record<WidgetId, (p: { D: AggregatedData }) => ReactNode> = {
  goals: W_Goals,
  streak: W_Streak,
  volume: W_Volume,
  bio: W_Bio,
  body: W_Body,
  nutrition: W_Nutrition,
  readiness: W_Readiness,
};

function peek(id: WidgetId, D: AggregatedData): { val: string; unit: string; color: string } {
  switch (id) {
    case "goals": {
      const g = D.goal;
      if (!g.hasGoal) return { val: "—", unit: "", color: C.volt };
      if (g.progress !== null) return { val: String(g.progress), unit: "%", color: C.volt };
      const tv = g.goalTargetValue ?? g.targetWeightLb;
      return { val: tv != null ? String(tv) : "—", unit: "lb", color: C.volt };
    }
    case "streak": return { val: String(D.streak), unit: "d", color: C.amber };
    case "volume": return { val: D.volThisWk >= 1000 ? (D.volThisWk / 1000).toFixed(1) + "K" : String(Math.round(D.volThisWk)), unit: "lbs", color: C.volt };
    case "bio": return { val: D.bio.readiness != null ? String(D.bio.readiness) : (D.bio.hrv != null ? String(Math.round(D.bio.hrv)) : "—"), unit: D.bio.readiness != null ? "/100" : "ms", color: C.emerald };
    case "body": return { val: D.body.wt != null ? D.body.wt.toFixed(1) : "—", unit: "lbs", color: C.sapphire };
    case "nutrition": return { val: String(D.nut.pro), unit: "g", color: C.sapphire };
    case "readiness": return { val: D.bio.readiness != null ? String(D.bio.readiness) : "—", unit: "/100", color: C.emerald };
  }
}

function CustomizeDrawer({ order, onSave, onClose }: {
  order: WidgetId[];
  onSave: (next: WidgetId[]) => void;
  onClose: () => void;
}) {
  const [local, setLocal] = useState<WidgetId[]>([...order]);
  const [hidden, setHidden] = useState<WidgetId[]>(
    DEFAULT_ORDER.filter(w => !order.includes(w))
  );

  const move = (id: WidgetId, dir: number) => {
    const i = local.indexOf(id);
    const next = [...local];
    const t = i + dir;
    if (t < 0 || t >= next.length) return;
    [next[i], next[t]] = [next[t], next[i]];
    setLocal(next);
  };
  const toggle = (id: WidgetId) => {
    if (local.includes(id)) {
      setLocal(p => p.filter(x => x !== id));
      setHidden(p => [...p, id]);
    } else {
      setLocal(p => [...p, id]);
      setHidden(p => p.filter(x => x !== id));
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 600, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(12px)" }} />
      <div style={{
        position: "relative",
        background: C.ink2,
        borderRadius: "20px 20px 0 0",
        border: `1px solid ${C.seam}`,
        borderBottom: "none",
        maxHeight: "82vh",
        display: "flex", flexDirection: "column",
        animation: "slideIn 0.28s cubic-bezier(.4,0,.2,1)",
      }}>
        <div style={{ display: "flex", justifyContent: "center", padding: "14px 0 6px" }}>
          <div style={{ width: 32, height: 3, borderRadius: 2, background: C.seamB }} />
        </div>
        <div style={{ padding: "8px 20px 16px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ color: C.t1, fontSize: 18, fontWeight: 700, fontFamily: "'DM Sans',sans-serif", lineHeight: 1 }}>Customize</div>
            <div style={{ color: C.t4, fontSize: 12, marginTop: 4 }}>Reorder and toggle widgets</div>
          </div>
          <button
            data-testid="button-customize-save"
            onClick={() => { onSave(local); onClose(); }}
            style={{
              background: C.volt, border: "none", borderRadius: 8,
              padding: "9px 18px", cursor: "pointer",
              color: "#000", fontSize: 12, fontWeight: 800,
              fontFamily: "'DM Sans',sans-serif", letterSpacing: 0.5,
            }}
          >Save</button>
        </div>
        <div style={{ height: 1, background: C.seam }} />
        <div style={{ overflowY: "auto", padding: "16px 20px 40px", display: "flex", flexDirection: "column" }}>
          {local.length > 0 && <Label color={C.t5} style={{ marginBottom: 10 }}>Visible</Label>}
          {local.map((id, i) => {
            const w = WIDGET_META[id];
            return (
              <div key={id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 0", borderBottom: `1px solid ${C.seam}` }}>
                <Ic n="grip" sz={14} col={C.t5} />
                <div style={{ width: 8, height: 8, borderRadius: 2, background: w.color, flexShrink: 0 }} />
                <span style={{ flex: 1, color: C.t2, fontSize: 14, fontWeight: 500, fontFamily: "'DM Sans',sans-serif" }}>{w.label}</span>
                <div style={{ display: "flex", gap: 4 }}>
                  <button data-testid={`button-widget-up-${id}`} onClick={() => move(id, -1)} disabled={i === 0} style={{ background: "none", border: `1px solid ${C.seam}`, borderRadius: 5, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: i === 0 ? "not-allowed" : "pointer", opacity: i === 0 ? 0.25 : 1 }}>
                    <Ic n="chevD" sz={11} col={C.t3} sx={{ transform: "rotate(180deg)" }} />
                  </button>
                  <button data-testid={`button-widget-down-${id}`} onClick={() => move(id, 1)} disabled={i === local.length - 1} style={{ background: "none", border: `1px solid ${C.seam}`, borderRadius: 5, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: i === local.length - 1 ? "not-allowed" : "pointer", opacity: i === local.length - 1 ? 0.25 : 1 }}>
                    <Ic n="chevD" sz={11} col={C.t3} />
                  </button>
                  <button data-testid={`button-widget-hide-${id}`} onClick={() => toggle(id)} style={{ background: tint(C.crimson, 7), border: `1px solid ${tint(C.crimson, 14)}`, borderRadius: 5, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                    <Ic n="close" sz={10} col={C.crimson} />
                  </button>
                </div>
              </div>
            );
          })}
          {hidden.length > 0 && (
            <>
              <div style={{ marginTop: 20, marginBottom: 10 }}><Label color={C.t5}>Hidden</Label></div>
              {hidden.map(id => {
                const w = WIDGET_META[id];
                return (
                  <div key={id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 0", borderBottom: `1px solid ${C.seam}`, opacity: 0.4 }}>
                    <Ic n="grip" sz={14} col={C.t5} />
                    <div style={{ width: 8, height: 8, borderRadius: 2, background: C.t5, flexShrink: 0 }} />
                    <span style={{ flex: 1, color: C.t3, fontSize: 14, fontFamily: "'DM Sans',sans-serif" }}>{w.label}</span>
                    <button data-testid={`button-widget-show-${id}`} onClick={() => toggle(id)} style={{ background: tint(C.emerald, 7), border: `1px solid ${tint(C.emerald, 14)}`, borderRadius: 5, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                      <Ic n="plus" sz={11} col={C.emerald} />
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Slide-out menu and nav groups live in client/src/components/volt-client-shell.tsx
// so every athlete page shares the same header and navigation via the app shell.

function loadOrder(userId: string | undefined): WidgetId[] {
  if (typeof window === "undefined" || !userId) return DEFAULT_ORDER;
  try {
    const raw = localStorage.getItem(`volt:home-order:${userId}`);
    if (!raw) return DEFAULT_ORDER;
    const parsed = JSON.parse(raw) as string[];
    const valid = parsed.filter((x): x is WidgetId => x in WIDGET_META);
    if (!valid.length) return DEFAULT_ORDER;
    // Merge any new default widgets that the user's stored order doesn't yet contain,
    // appending them at the end so the user's custom order is preserved.
    const missing = DEFAULT_ORDER.filter(w => !valid.includes(w));
    return [...valid, ...missing];
  } catch { return DEFAULT_ORDER; }
}
function saveOrder(userId: string | undefined, order: WidgetId[]) {
  if (typeof window === "undefined" || !userId) return;
  try { localStorage.setItem(`volt:home-order:${userId}`, JSON.stringify(order)); } catch { /* ignore */ }
}

export default function Dashboard() {
  const { user } = useAuth() as { user: PublicUser | null | undefined };
  const userId = user?.id;

  const { data: dashboard } = useQuery<DashboardResp>({ queryKey: ["/api/dashboard"] });
  const { data: adherence } = useQuery<AdherenceResp>({ queryKey: ["/api/adherence"] });
  const { data: recovery } = useQuery<RecoveryResp>({ queryKey: ["/api/recovery-status"] });
  const { data: profile } = useQuery<ProfileResp>({ queryKey: ["/api/profile"] });
  const { data: biometrics } = useQuery<Biometric[]>({ queryKey: ["/api/biometrics/me"] });
  const { data: nutritionLogs } = useQuery<NutritionLog[]>({
    queryKey: ["/api/nutrition-logs", { date: todayISO() }],
    queryFn: async () => {
      const r = await fetch(`/api/nutrition-logs?date=${todayISO()}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed nutrition fetch");
      return r.json();
    },
  });

  const D = useMemo(
    () => aggregate({ user, profile, dashboard, adherence, recovery, nutritionLogs, biometrics }),
    [user, profile, dashboard, adherence, recovery, nutritionLogs, biometrics]
  );

  const [order, setOrder] = useState<WidgetId[]>(DEFAULT_ORDER);
  const [open, setOpen] = useState<WidgetId | null>(null);
  const [customize, setCustomize] = useState(false);
  const [menu, setMenu] = useState(false);
  const orderHydratedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || orderHydratedFor.current === userId) return;
    setOrder(loadOrder(userId));
    orderHydratedFor.current = userId;
  }, [userId]);

  const dailyRead = useMutation({
    mutationFn: async () => {
      const payload = {
        firstName: D.firstName,
        pathway: D.pathway,
        streak: D.streak,
        volWk: D.volThisWk,
        volPrev: D.volLastWk,
        hrv: D.bio.hrv,
        readiness: D.bio.readiness,
        sleep: D.bio.sleep,
        nextSession: D.nextSession,
      };
      const r = await apiRequest("POST", "/api/me/daily-read", payload);
      return (await r.json()) as DailyReadResp;
    },
  });
  const aiText = dailyRead.data?.text || "";
  const aiLoading = dailyRead.isPending || (!dailyRead.data && !dailyRead.isError);

  const aiFiredFor = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || aiFiredFor.current === userId) return;
    aiFiredFor.current = userId;
    dailyRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, D.streak, D.volThisWk, D.bio.readiness, D.bio.hrv]);

  const { data: videoCoachUsage } = useVideoCoachUsage();
  const showAiUsageCard = !!videoCoachUsage && videoCoachUsage.limit > 0
    && (videoCoachUsage.hasHistoricalUsage || videoCoachUsage.used > 0);
  const aiUsagePct = videoCoachUsage && videoCoachUsage.limit > 0 ? videoCoachUsage.used / videoCoachUsage.limit : 0;
  const aiUsageHigh = aiUsagePct > 0.75;
  const aiUsageColor = videoCoachUsage && videoCoachUsage.remaining <= 0 ? C.crimson : aiUsageHigh ? C.amber : C.volt;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";

  return (
    <div className="volt-root" style={{
      background: C.ink, minHeight: "100vh", maxWidth: 430, margin: "0 auto",
      fontFamily: "'DM Sans',sans-serif", color: C.t1, overflowX: "hidden",
    }}>
      <div style={{
        position: "sticky", top: 0, zIndex: 200,
        background: tint(C.ink, 94), backdropFilter: "blur(24px) saturate(180%)",
        borderBottom: `1px solid ${C.seam}`,
        padding: "13px 20px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            data-testid="button-open-menu"
            onClick={() => setMenu(true)}
            style={{ background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%", width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <Ic n="menu" sz={13} col={C.t3} />
          </button>
          <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, letterSpacing: 3.5, color: C.t1 }}>VOLT</span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            data-testid="button-refresh-ai"
            onClick={() => dailyRead.mutate()}
            style={{ background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%", width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <Ic n="refresh" sz={13} col={C.t4} sx={{ animation: aiLoading ? "spin 1s linear infinite" : "none" }} />
          </button>
          <button
            data-testid="button-customize-open"
            onClick={() => setCustomize(true)}
            style={{ background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%", width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <Ic n="pencil" sz={13} col={C.t4} />
          </button>
          <Link href="/profile">
            <div data-testid="link-profile-avatar" style={{ width: 30, height: 30, borderRadius: "50%", background: C.ink4, border: `1.5px solid ${tint(C.volt, 25)}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <Ic n="person" sz={14} col={C.volt} />
            </div>
          </Link>
        </div>
      </div>

      <div style={{ padding: "28px 20px 0", animation: "fadeUp 0.3s ease" }}>
        <div data-testid="text-greeting" style={{ color: C.t4, fontSize: 11, letterSpacing: 2, textTransform: "uppercase", fontWeight: 500, marginBottom: 6 }}>
          {greeting} · {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
        </div>
        <div data-testid="text-firstname" style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 38, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1, color: C.t1 }}>
          {D.firstName}<span style={{ color: C.t5 }}>.</span>
        </div>
      </div>

      <div style={{ padding: "16px 20px 0", animation: "fadeUp 0.38s ease" }}>
        <div style={{
          position: "relative",
          background: C.ink2,
          borderRadius: 12,
          border: `1px solid ${C.seam}`,
          overflow: "hidden",
        }}>
          <div style={{ height: 1.5, background: `linear-gradient(90deg, transparent, ${C.volt}, transparent)` }} />
          <div style={{ padding: "14px 16px 16px", display: "flex", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, paddingTop: 2 }}>
              <div style={{ width: 26, height: 26, borderRadius: 6, background: tint(C.volt, 8), border: `1px solid ${tint(C.volt, 16)}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Ic n="cpu" sz={13} col={C.volt} />
              </div>
              <div style={{ width: 4, height: 4, borderRadius: "50%", background: C.volt, animation: "glow 2s ease-in-out infinite" }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Label color={C.volt} style={{ marginBottom: 8 }}>VOLT AI · Daily Read</Label>
              {aiLoading ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 4 }}>
                  <Dots color={C.volt} />
                  <span style={{ color: C.t4, fontSize: 12 }}>Analyzing your data</span>
                </div>
              ) : (
                <div data-testid="text-ai-daily-read" style={{ color: C.t2, fontSize: 13.5, lineHeight: 1.55, fontFamily: "'DM Sans',sans-serif" }}>
                  {aiText}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div style={{ padding: "12px 20px 0", animation: "fadeUp 0.44s ease" }}>
        <div data-testid="card-up-next" style={{
          background: C.ink2, borderRadius: 12, border: `1px solid ${C.seam}`,
          padding: "14px 16px", display: "flex", alignItems: "center", gap: 14,
        }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: tint(C.volt, 8), border: `1px solid ${tint(C.volt, 16)}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Ic n="bolt" sz={16} col={C.volt} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Label color={C.t4}>Up Next</Label>
            <div data-testid="text-up-next" style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: 0.3, marginTop: 4, lineHeight: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {D.nextSession}
            </div>
          </div>
          <Link href={D.hasProgram ? "/workout" : "/programs"}>
            <button data-testid="button-start-session" style={{
              background: C.volt, border: "none", borderRadius: 8,
              padding: "10px 18px", cursor: "pointer", color: "#000",
              fontFamily: "'DM Sans',sans-serif", fontSize: 12, fontWeight: 800,
              letterSpacing: 1.5, textTransform: "uppercase", flexShrink: 0,
            }}>START</button>
          </Link>
        </div>
      </div>

      {showAiUsageCard && videoCoachUsage && (
        <div style={{ padding: "12px 20px 0", animation: "fadeUp 0.5s ease" }}>
          <Link href="/video-coach">
            <div data-testid="card-ai-form-checks" style={{
              background: C.ink2, borderRadius: 12, border: `1px solid ${C.seam}`,
              padding: "14px 16px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 12,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ width: 36, height: 36, borderRadius: 8, background: tint(aiUsageColor, 8), border: `1px solid ${tint(aiUsageColor, 16)}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Ic n="cpu" sz={16} col={aiUsageColor} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Label color={C.t4}>AI Form Checks · Today</Label>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
                    <span data-testid="text-ai-usage-used" style={{ color: aiUsageColor, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, fontWeight: 700, lineHeight: 1 }}>
                      {videoCoachUsage.used}
                    </span>
                    <span style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>
                      / {videoCoachUsage.limit} used
                    </span>
                    <span style={{ flex: 1 }} />
                    <span data-testid="text-ai-usage-remaining" style={{ color: C.t3, fontSize: 11, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>
                      {videoCoachUsage.remaining} left
                    </span>
                  </div>
                </div>
                <Ic n="chevR" sz={12} col={C.t4} />
              </div>
              <ThinBar pct={aiUsagePct} color={aiUsageColor} h={2} />
              {aiUsageHigh && videoCoachUsage.remaining > 0 && (
                <div data-testid="text-ai-usage-warning" style={{ color: C.amber, fontSize: 11, fontWeight: 500, lineHeight: 1.4 }}>
                  Heads up — you've used most of today's AI form checks. Save a few for later sets.
                </div>
              )}
              {videoCoachUsage.remaining <= 0 && (
                <div data-testid="text-ai-usage-limit" style={{ color: C.crimson, fontSize: 11, fontWeight: 500, lineHeight: 1.4 }}>
                  Daily limit reached — resets at midnight UTC.
                </div>
              )}
            </div>
          </Link>
        </div>
      )}

      <WeeklyCheckinCard />

      <div style={{ padding: "20px 20px 100px", display: "flex", flexDirection: "column" }}>
        {order.map((id, idx) => {
          const w = WIDGET_META[id];
          const isOpen = open === id;
          const Render = RENDERERS[id];
          const peekData = peek(id, D);
          return (
            <div key={id} style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderTopLeftRadius: idx === 0 ? 12 : 0,
              borderTopRightRadius: idx === 0 ? 12 : 0,
              borderBottomLeftRadius: idx === order.length - 1 ? 12 : 0,
              borderBottomRightRadius: idx === order.length - 1 ? 12 : 0,
              borderBottom: idx === order.length - 1 ? `1px solid ${C.seam}` : "none",
              overflow: "hidden",
              animation: `fadeUp 0.${5 + idx}s ease`,
            }}>
              <button
                data-testid={`button-toggle-${id}`}
                onClick={() => setOpen(isOpen ? null : id)}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 12,
                  padding: "14px 16px", background: "none", border: "none",
                  cursor: "pointer", textAlign: "left",
                }}
              >
                <div style={{ width: 3, height: 24, borderRadius: 2, background: w.color, flexShrink: 0 }} />
                <div style={{ width: 26, height: 26, borderRadius: 6, background: tint(w.color, 8), border: `1px solid ${tint(w.color, 16)}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Ic n={w.icon} sz={13} col={w.color} />
                </div>
                <Label>{w.label}</Label>
                <div style={{ flex: 1 }} />
                {!isOpen && (
                  <div style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
                    <span style={{ color: peekData.color, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700 }}>{peekData.val}</span>
                    <span style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>{peekData.unit}</span>
                  </div>
                )}
                <Ic n="chevD" sz={12} col={C.t4} sx={{ transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
              </button>
              {isOpen && (
                <div style={{ padding: "0 16px 18px", animation: "fadeUp 0.18s ease" }}>
                  <div style={{ height: 1, background: C.seam, marginBottom: 16 }} />
                  <Render D={D} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {customize && (
        <CustomizeDrawer
          order={order}
          onClose={() => setCustomize(false)}
          onSave={(next) => {
            setOrder(next);
            saveOrder(userId, next);
            queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
          }}
        />
      )}
      <VoltSlideMenu open={menu} onClose={() => setMenu(false)} />
    </div>
  );
}
