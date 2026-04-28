// Task #299 — Trigger registry for the state-machine substrate.
//
// Each trigger answers the question: "Should the engine move this athlete
// to a different sub-program right now?" The substrate ships built-in
// triggers that cover the cross-cutting rules in the task spec —
// pain24h, lowEa, weightLossPlateau, anchorDate, mesocycleComplete,
// coachOverride — and exposes `registerTrigger` so a pathway plug-in can
// add domain-specific ones (e.g. ACL hop-test progression, postpartum
// trimester advance, MED protocol stage advance) without modifying the
// engine.
//
// The engine doesn't know what these triggers do — it just calls each one
// with a context bundle and acts on the returned `TriggerEvaluation`. This
// keeps the substrate pathway-agnostic and lets Task #300 wire up the
// pathway catalogs by registering more triggers + graphs.

import type {
  TriggerEvaluation,
  TriggerKey,
  Severity,
} from "@shared/state-machine";
import type { UserProfile, UserProgram, RehabPainCheckin } from "@shared/schema";

// Context the engine passes to every trigger. Triggers read what they need
// and ignore the rest. We deliberately push the I/O into the engine so the
// trigger functions stay pure(ish) — they may still query downstream
// services (RED-S snapshot, plateau detector) but the simple ones (pain,
// anchor-date, mesocycle) need nothing else.
export interface TriggerContext {
  userId: string;
  profile: UserProfile | null;
  program: UserProgram | null;
  // Pain check-ins from the last 24h (across all pathways now — the spec
  // explicitly extends the rule beyond rehab). Sorted newest-first.
  recentPainCheckins: RehabPainCheckin[];
  // Total workouts logged in the last 14 days. Used by mesocycleComplete
  // and as a sanity floor for plateau detection.
  workoutCount14d: number;
  // Today's date in the engine's reference frame — passed in so tests can
  // pin time without monkeypatching `new Date()`.
  now: Date;
}

export type TriggerEvalFn = (
  ctx: TriggerContext,
) => Promise<TriggerEvaluation> | TriggerEvaluation;

const registry = new Map<TriggerKey, TriggerEvalFn>();

export function registerTrigger(key: TriggerKey, fn: TriggerEvalFn): void {
  registry.set(key, fn);
}

export function getTrigger(key: TriggerKey): TriggerEvalFn | undefined {
  return registry.get(key);
}

export function listRegisteredTriggers(): TriggerKey[] {
  return Array.from(registry.keys());
}

// Exported helper so tests can clear between cases. Never called in prod.
export function _resetTriggerRegistryForTests(): void {
  registry.clear();
  registerBuiltInTriggers();
}

// ─────────────────────────────────────────────────────────────────────────
// Built-in triggers
// ─────────────────────────────────────────────────────────────────────────

const ms = (h: number) => h * 60 * 60 * 1000;

// 24-h pain rule. Reads the most recent pain check-in within 24h and emits
// advance / hold / regress with the matching severity. The `nextKey` is
// left null because the *meaning* of regress is pathway-dependent (rehab
// drops back a phase, wedding goes to Transition, MED resets the day) —
// the engine resolves the actual key by consulting the active sub-program's
// `transitions` array and the pathway graph's neighbors.
const pain24h: TriggerEvalFn = (ctx) => {
  const cutoff = ctx.now.getTime() - ms(24);
  const recent = ctx.recentPainCheckins.find(
    (c) => c.recordedAt && c.recordedAt.getTime() >= cutoff,
  );
  if (!recent) {
    return { fired: false, severity: "info", reason: "No pain check-in in last 24h" };
  }
  const score = recent.painLevel ?? 0;
  if (score <= 2) {
    return {
      fired: true,
      severity: "info",
      reason: `Pain ${score}/10 (≤2) — green to advance`,
      payload: { painScore: score, decision: "advance" },
    };
  }
  if (score <= 5) {
    return {
      fired: true,
      severity: "warn",
      reason: `Pain ${score}/10 (3-5) — hold current sub-program`,
      payload: { painScore: score, decision: "hold" },
    };
  }
  return {
    fired: true,
    severity: "high",
    reason: `Pain ${score}/10 (≥6) — force regress + 48h forced rest`,
    // checkInAt anchors the forcedRestUntil write in engine.ts to the
    // qualifying pain check-in's recordedAt, NOT to the evaluation
    // wall-clock. This makes the rest window a fixed (recordedAt + 48h)
    // value: re-evaluating the same check-in across multiple sweeps /
    // event hooks produces the same target and is therefore idempotent
    // (no rolling extension). A genuinely new high-severity check-in
    // has a later recordedAt and so correctly extends the lock.
    payload: {
      painScore: score,
      decision: "regress",
      forceRestHours: 48,
      checkInAt: recent.recordedAt ? recent.recordedAt.toISOString() : null,
    },
  };
};

// Low EA (RED-S guard). Calls the existing computeEnergyAvailabilityForUser
// service — kept dynamic so this module doesn't pull the entire nutrition
// stack into the substrate's dependency surface.
const lowEa: TriggerEvalFn = async (ctx) => {
  const { computeEnergyAvailabilityForUser } = await import(
    "../energy-availability-service"
  );
  const ea = await computeEnergyAvailabilityForUser(ctx.userId, { persist: false });
  if (ea.tier === "insufficient_data" || ea.ea == null) {
    return { fired: false, severity: "info", reason: "Insufficient EA data" };
  }
  // Canonical band names from server/algorithms.ts EATier — "low_clinical"
  // is the <30 kcal/kg FFM RED-S threshold. "reduced" (30-44) is a soft
  // warning that informs the coach but doesn't trip the engine.
  if (ea.tier === "low_clinical") {
    return {
      fired: true,
      severity: "high",
      reason: `EA ${ea.ea.toFixed(0)} kcal/kg FFM (<30) — RED-S risk`,
      payload: { eaValue: ea.ea, eaTier: ea.tier },
    };
  }
  return {
    fired: false,
    severity: "info",
    reason: `EA ${ea.ea.toFixed(0)} kcal/kg FFM (${ea.tier})`,
  };
};

// Weight-loss plateau. Wraps adaptiveCalorieAdjuster — same ±0.2kg/14d
// rule already used by the nutrition engine, so the state machine reaches
// the same conclusion the rest of the app does.
const weightLossPlateau: TriggerEvalFn = async (ctx) => {
  const { adaptiveCalorieAdjuster } = await import("../algorithms");
  const { storage } = await import("../storage");
  const profile = ctx.profile;
  if (!profile?.recommendedCalories) {
    return { fired: false, severity: "info", reason: "No calorie target set" };
  }
  const bodyComp = await storage.getBodyCompositionEntries(ctx.userId);
  // storage.getBodyCompositionEntries() returns rows in DESCENDING
  // recordedAt order. Both the span calculation below AND the
  // adaptiveCalorieAdjuster's trend analysis assume chronological
  // (ascending) order — without this sort, firstDate would be the newest
  // entry and lastDate the oldest, yielding a negative span clamped to 0
  // weeks, which permanently disables the plateau trigger.
  const entries = bodyComp
    .filter((b): b is typeof b & { weight: number; recordedAt: Date } =>
      b.weight != null && b.recordedAt != null,
    )
    .map((b) => ({
      date: b.recordedAt.toISOString().slice(0, 10),
      weightLb: b.weight,
      ts: b.recordedAt.getTime(),
    }))
    .sort((a, b) => a.ts - b.ts)
    .map(({ date, weightLb }) => ({ date, weightLb }));
  if (entries.length < 8) {
    return { fired: false, severity: "info", reason: "Need 8+ weight entries" };
  }
  // Estimate weeks-in-deficit from the span between the first (oldest) and
  // last (newest) entry. This is a conservative floor — the nutrition
  // engine has its own canonical counter elsewhere; we just need enough
  // signal to fire.
  const firstDate = new Date(entries[0].date).getTime();
  const lastDate = new Date(entries[entries.length - 1].date).getTime();
  const weeksInDeficit = Math.max(
    0,
    Math.floor((lastDate - firstDate) / (7 * 24 * 60 * 60 * 1000)),
  );
  const result = adaptiveCalorieAdjuster({
    weightEntries: entries,
    currentCalories: profile.recommendedCalories,
    weeksInDeficit,
  });
  if (result.action === "none") {
    return { fired: false, severity: "info", reason: result.reason };
  }
  const sev: Severity = result.action === "diet_break" ? "high" : "warn";
  return {
    fired: true,
    severity: sev,
    reason: result.reason,
    payload: { plateauAction: result.action, adjustedCalories: result.adjustedCalories },
  };
};

// Anchor-date scheduler. Wraps computeWeddingPrepBlock — the wedding
// pathway is the substrate's bundled example. Other anchor-date pathways
// (Task #300: e.g. powerlifting meet, race day) will register additional
// trigger keys that mirror this shape.
const anchorDate: TriggerEvalFn = async (ctx) => {
  const eventDateISO = ctx.profile?.weddingEventDate ?? null;
  if (!eventDateISO) {
    return { fired: false, severity: "info", reason: "No anchor date set" };
  }
  const { computeWeddingPrepBlock } = await import("@shared/wedding-prep");
  const block = computeWeddingPrepBlock({ eventDateISO, today: ctx.now });
  if (!block) {
    return { fired: false, severity: "info", reason: "Anchor date unparseable" };
  }
  // Map the wedding block to a sub-program key. Engine still consults the
  // active graph's transitions, so a pathway can route these differently.
  const keyMap: Record<string, string> = {
    Accumulation: "wed.accumulation",
    Intensification: "wed.accumulation",
    Realization: "wed.realization",
    Transition: "wed.transition",
  };
  const nextKey = keyMap[block.block] ?? null;
  return {
    fired: true,
    severity: block.isPeakWeek ? "warn" : "info",
    nextKey,
    reason: `${block.block} block · ${block.daysToEvent} days to event`,
    payload: { weddingBlock: block.block, daysToEvent: block.daysToEvent },
  };
};

// Mesocycle complete. Coarse heuristic: ≥12 workouts in the last 28 days
// (≈3/wk for a month) with a current sub-program that's been active for
// 28+ days. Pathways that need stricter ACWR/RPE math will register their
// own.
const mesocycleComplete: TriggerEvalFn = (ctx) => {
  const program = ctx.program;
  const startedAt = program?.subProgramStartedAt;
  if (!startedAt) {
    return { fired: false, severity: "info", reason: "No sub-program start date" };
  }
  const ageDays = (ctx.now.getTime() - startedAt.getTime()) / (24 * 60 * 60 * 1000);
  if (ageDays < 28) {
    return {
      fired: false,
      severity: "info",
      reason: `Sub-program age ${ageDays.toFixed(0)}d (<28d)`,
    };
  }
  // We don't have access to "workouts in this sub-program" specifically, so
  // we use the rolling 14-d count × 2 as a proxy for monthly cadence.
  const monthly = ctx.workoutCount14d * 2;
  if (monthly < 12) {
    return {
      fired: false,
      severity: "info",
      reason: `~${monthly} workouts/mo (<12) — meso not complete`,
    };
  }
  return {
    fired: true,
    severity: "info",
    reason: `Sub-program ${ageDays.toFixed(0)}d old + ~${monthly} workouts/mo — meso complete`,
    payload: { ageDays: Math.round(ageDays), monthlyWorkouts: monthly },
  };
};

// Coach override. Fires whenever a non-null override key is set on the
// program; the engine uses this to short-circuit the normal evaluation.
const coachOverride: TriggerEvalFn = (ctx) => {
  const key = ctx.program?.coachOverrideSubProgramKey;
  if (!key) {
    return { fired: false, severity: "info", reason: "No coach override" };
  }
  return {
    fired: true,
    severity: "warn",
    nextKey: key,
    reason: `Coach pinned to ${key}`,
    payload: { coachOverride: true },
  };
};

export function registerBuiltInTriggers(): void {
  registerTrigger("pain24h", pain24h);
  registerTrigger("lowEa", lowEa);
  registerTrigger("weightLossPlateau", weightLossPlateau);
  registerTrigger("anchorDate", anchorDate);
  registerTrigger("mesocycleComplete", mesocycleComplete);
  registerTrigger("coachOverride", coachOverride);
}

// Auto-register at module load — the engine just imports this file.
registerBuiltInTriggers();
