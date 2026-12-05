// Task #405 — Goal milestone tracker. Pure compute layer that sits on
// top of existing data: set_logs (PRs), body_composition, and
// vo2_test_results. The athlete never edits progress manually — every
// `currentValue` is derived on read. Crossing a milestone stamps
// `hitAt` exactly once and emits an inbox notification (one per
// milestone, deduped by `goal-milestone:<id>`); reaching the target
// flips the goal to `completed` and emits a celebration notification
// (deduped by `goal-completed:<id>`).

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "./db";
import {
  goals as goalsTable,
  goalMilestones as goalMilestonesTable,
  bodyComposition,
  vo2TestResults,
  setLogs,
  workoutLogs,
  type Goal,
  type GoalMilestone,
  type InsertGoal,
} from "@shared/schema";
import { ensemble1RM } from "./algorithms";
import { emitInsight } from "./ai-notifications";
export type GoalProgress = {
  goal: Goal;
  milestones: GoalMilestone[];
  currentValue: number | null;
  // 0..1, clamped. Always computed in the "improvement" direction so
  // the UI can render a single progress bar regardless of up/down goals.
  percent: number;
  daysRemaining: number;
  // Index of the next-not-yet-hit milestone (1-based) or null when all
  // milestones are hit (i.e. the goal is complete).
  nextMilestoneIdx: number | null;
};

const NUM_MILESTONES = 4;

// ── Milestone generation ────────────────────────────────────────────────
// 4 evenly-spaced milestones between (startValue, startDate) and
// (targetValue, targetDate). The 4th milestone IS the target — stamping
// it `hitAt` is what flips the goal to completed.
export function generateMilestones(
  startValue: number,
  targetValue: number,
  startDate: string,
  targetDate: string,
  unitLabel: string,
): Array<{ idx: number; label: string; targetValue: number; targetDate: string }> {
  const start = new Date(startDate + "T00:00:00Z").getTime();
  const end = new Date(targetDate + "T00:00:00Z").getTime();
  const span = end - start;
  const out: Array<{ idx: number; label: string; targetValue: number; targetDate: string }> = [];
  for (let i = 1; i <= NUM_MILESTONES; i++) {
    const frac = i / NUM_MILESTONES;
    const v = startValue + (targetValue - startValue) * frac;
    const d = new Date(start + span * frac);
    const ymd = d.toISOString().slice(0, 10);
    const pct = Math.round(frac * 100);
    const valStr = Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString();
    out.push({
      idx: i,
      label: `${pct}% — ${valStr}${unitLabel} by ${ymd}`,
      targetValue: Math.round(v * 100) / 100,
      targetDate: ymd,
    });
  }
  return out;
}
export function unitForMetric(metricKey: string): string {
  switch (metricKey) {
    case "exercise_e1rm":
    case "exercise_top_weight":
    case "body_weight_lb":
    case "lean_mass_lb":
      return " lb";
    case "body_fat_percent":
      return "%";
    case "vo2_max":
      return " ml/kg/min";
    default:
      return "";
  }
}

// ── Current-value evaluators ────────────────────────────────────────────
async function evalExerciseE1rm(userId: string, exerciseId: number): Promise<number | null> {
  const rows = await db
    .select({ weight: setLogs.weight, reps: setLogs.reps })
    .from(setLogs)
    .innerJoin(workoutLogs, eq(setLogs.workoutLogId, workoutLogs.id))
    .where(and(
      eq(workoutLogs.userId, userId),
      isNull(workoutLogs.discardedAt),
      eq(setLogs.exerciseId, exerciseId),
      eq(setLogs.completed, true),
    ));
  let best = 0;
  for (const r of rows) {
    if (!r.weight || !r.reps || r.weight <= 0 || r.reps <= 0) continue;
    const e = ensemble1RM(r.weight, r.reps);
    const v = e ? e.estimated1RM : r.weight * (1 + r.reps / 30);
    if (v > best) best = v;
  }
  return best > 0 ? Math.round(best * 10) / 10 : null;
}

async function evalExerciseTopWeight(userId: string, exerciseId: number): Promise<number | null> {
  const rows = await db
    .select({ weight: setLogs.weight })
    .from(setLogs)
    .innerJoin(workoutLogs, eq(setLogs.workoutLogId, workoutLogs.id))
    .where(and(
      eq(workoutLogs.userId, userId),
      isNull(workoutLogs.discardedAt),
      eq(setLogs.exerciseId, exerciseId),
      eq(setLogs.completed, true),
    ));
  let best = 0;
  for (const r of rows) if ((r.weight ?? 0) > best) best = r.weight!;
  return best > 0 ? best : null;
}

async function evalBodyComp(userId: string, field: "weight" | "bodyFatPercent" | "leanMassLb"): Promise<number | null> {
  const rows = await db
    .select()
    .from(bodyComposition)
    .where(eq(bodyComposition.userId, userId))
    .orderBy(sql`${bodyComposition.recordedAt} desc`)
    .limit(20);
  for (const r of rows) {
    const v = r[field as keyof typeof r] as number | null | undefined;
    if (v != null && Number.isFinite(v)) return Math.round((v as number) * 100) / 100;
  }
  return null;
}

async function evalVo2Max(userId: string): Promise<number | null> {
  const rows = await db
    .select({ vo2: vo2TestResults.estimatedVo2 })
    .from(vo2TestResults)
    .where(eq(vo2TestResults.userId, userId))
    .orderBy(sql`${vo2TestResults.recordedAt} desc`)
    .limit(1);
  const v = rows[0]?.vo2;
  return v != null && Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}
export async function computeCurrentValue(goal: Goal): Promise<number | null> {
  switch (goal.metricKey) {
    case "exercise_e1rm":
      return goal.exerciseId ? evalExerciseE1rm(goal.userId, goal.exerciseId) : null;
    case "exercise_top_weight":
      return goal.exerciseId ? evalExerciseTopWeight(goal.userId, goal.exerciseId) : null;
    case "body_weight_lb":
      return evalBodyComp(goal.userId, "weight");
    case "body_fat_percent":
      return evalBodyComp(goal.userId, "bodyFatPercent");
    case "lean_mass_lb":
      return evalBodyComp(goal.userId, "leanMassLb");
    case "vo2_max":
      return evalVo2Max(goal.userId);
    default:
      return null;
  }
}

function pctComplete(start: number, target: number, current: number | null, direction: string): number {
  if (current == null) return 0;
  const total = target - start;
  if (total === 0) return 1;
  const progressed = current - start;
  let p = direction === "down" ? (start - current) / Math.abs(total) : progressed / total;
  if (!Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(1, p));
}

function isMilestoneHit(currentValue: number, milestoneTarget: number, direction: string): boolean {
  return direction === "down" ? currentValue <= milestoneTarget : currentValue >= milestoneTarget;
}

// ── Storage helpers (kept here to avoid IStorage churn) ─────────────────
export async function listGoals(userId: string): Promise<Goal[]> {
  return db.select().from(goalsTable).where(eq(goalsTable.userId, userId)).orderBy(sql`${goalsTable.createdAt} desc`);
}
export async function listMilestonesForGoals(goalIds: number[]): Promise<Map<number, GoalMilestone[]>> {
  if (goalIds.length === 0) return new Map();
  const rows = await db.select().from(goalMilestonesTable)
    .where(sql`${goalMilestonesTable.goalId} IN ${goalIds}`)
    .orderBy(goalMilestonesTable.idx);
  const m = new Map<number, GoalMilestone[]>();
  for (const r of rows) {
    if (!m.has(r.goalId)) m.set(r.goalId, []);
    m.get(r.goalId)!.push(r);
  }
  return m;
}
export async function getGoal(id: number, userId: string): Promise<Goal | undefined> {
  const [g] = await db.select().from(goalsTable).where(and(eq(goalsTable.id, id), eq(goalsTable.userId, userId)));
  return g;
}
export async function createGoalWithMilestones(insert: InsertGoal): Promise<Goal> {
  const [created] = await db.insert(goalsTable).values(insert).returning();
  const ms = generateMilestones(
    created.startValue, created.targetValue,
    created.startDate, created.targetDate,
    unitForMetric(created.metricKey),
  );
  await db.insert(goalMilestonesTable).values(ms.map(m => ({
    goalId: created.id, idx: m.idx, label: m.label,
    targetValue: m.targetValue, targetDate: m.targetDate,
  })));
  return created;
}
export async function deleteGoal(id: number, userId: string): Promise<void> {
  await db.delete(goalsTable).where(and(eq(goalsTable.id, id), eq(goalsTable.userId, userId)));
}

// ── Evaluate + emit ─────────────────────────────────────────────────────
// Walks every active goal for the user, marks any newly-hit milestones,
// completes goals that hit their final milestone, and emits inbox
// notifications. Idempotent — re-running on the same data is a no-op.
export async function evaluateAndEmitForUser(userId: string): Promise<GoalProgress[]> {
  const all = await listGoals(userId);
  const milestonesByGoal = await listMilestonesForGoals(all.map(g => g.id));
  const out: GoalProgress[] = [];
  const now = new Date();
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  for (const g of all) {
    const ms = milestonesByGoal.get(g.id) ?? [];
    const current = await computeCurrentValue(g);
    const percent = pctComplete(g.startValue, g.targetValue, current, g.direction);

    if (g.status === "active" && current != null) {
      for (const m of ms) {
        if (m.hitAt) continue;
        if (!isMilestoneHit(current, m.targetValue, g.direction)) continue;
        // Stamp hit + emit inbox notification (idempotent via signalHash).
        await db.update(goalMilestonesTable)
          .set({ hitAt: new Date() })
          .where(eq(goalMilestonesTable.id, m.id));
        m.hitAt = new Date();
        const isFinal = m.idx === NUM_MILESTONES;
        await emitInsight(userId, {
          category: "goal",
          severity: isFinal ? "high" : "medium",
          headline: isFinal
            ? `Goal complete: ${g.title}`
            : `Milestone hit: ${m.label}`,
          body: isFinal
            ? `You reached your target of ${g.targetValue}${unitForMetric(g.metricKey)}. New goal time?`
            : `${g.title} — you're ${Math.round((m.idx / NUM_MILESTONES) * 100)}% of the way there.`,
          deepLink: "/goals",
          signalHash: isFinal ? `goal-completed:${g.id}` : `goal-milestone:${m.id}`,
        }).catch(() => {});
      }
      // Complete the goal if every milestone is hit.
      const allHit = ms.length > 0 && ms.every(m => m.hitAt);
      if (allHit) {
        await db.update(goalsTable)
          .set({ status: "completed", completedAt: new Date() })
          .where(eq(goalsTable.id, g.id));
        g.status = "completed";
        g.completedAt = new Date();
      }
    }

    const targetMs = new Date(g.targetDate + "T00:00:00Z").getTime();
    const daysRemaining = Math.max(0, Math.ceil((targetMs - todayMs) / 86_400_000));
    const nextMilestoneIdx = ms.find(m => !m.hitAt)?.idx ?? null;

    out.push({ goal: g, milestones: ms, currentValue: current, percent, daysRemaining, nextMilestoneIdx });
  }
  return out;
}

// Read-only progress for coach view — no emission, no mutation.
export async function readProgressForUser(userId: string): Promise<GoalProgress[]> {
  const all = await listGoals(userId);
  const milestonesByGoal = await listMilestonesForGoals(all.map(g => g.id));
  const out: GoalProgress[] = [];
  const now = new Date();
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (const g of all) {
    const ms = milestonesByGoal.get(g.id) ?? [];
    const current = await computeCurrentValue(g);
    const percent = pctComplete(g.startValue, g.targetValue, current, g.direction);
    const targetMs = new Date(g.targetDate + "T00:00:00Z").getTime();
    const daysRemaining = Math.max(0, Math.ceil((targetMs - todayMs) / 86_400_000));
    const nextMilestoneIdx = ms.find(m => !m.hitAt)?.idx ?? null;
    out.push({ goal: g, milestones: ms, currentValue: current, percent, daysRemaining, nextMilestoneIdx });
  }
  return out;
}
