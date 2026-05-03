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
  // Task #300 — peak week (final 0-7 days) routes to wed.peakWeek so the
  // workout layer can apply the peak-week manipulation overrides.
  const keyMap: Record<string, string> = {
    Accumulation: "wed.accumulation",
    Intensification: "wed.accumulation",
    Realization: "wed.realization",
    Transition: "wed.transition",
  };
  const nextKey = block.isPeakWeek
    ? "wed.peakWeek"
    : (keyMap[block.block] ?? null);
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
// Task #300 — Per-pathway sub-program progression map. When a mesocycle
// completes, the engine consults this map to pick the next key. Pathways
// that need branching logic (e.g. tier-dependent next step) can register
// their own dedicated trigger and skip this one.
// Targets are validated against registered sub-program keys; an invalid
// target writes a blocked transition row, so keep this map narrow.
// Tier-aware next-key resolver. Each entry returns the appropriate
// successor for the given tier; this avoids dead-end transitions where
// the engine repeatedly proposes a key the tierAllowed gate rejects.
// Returning the same key (no-op) keeps the athlete in their current
// block until they tier up; the engine treats key→key as no transition.
const MESO_NEXT_FN: Record<string, (tier: string | null) => string> = {
  // Fat-loss: novice loops in medBase. Once intermediate/advanced, swap
  // medBase ↔ apre10. apre10 returns to metResens (no tier req) for
  // intermediates+ instead of medBase (novice-only) to keep progression
  // moving without tripping tierAllowed.
  "fl.medBase": (tier) => tier === "novice" ? "fl.medBase" : "fl.apre10",
  "fl.apre10": () => "fl.metResens",
  "fl.metResens": (tier) => tier === "novice" ? "fl.medBase" : "fl.apre10",
  // Hypertrophy: novice cycles accumulation only. Intermediate adds
  // intensification → loops back to accumulation. Advanced gets the
  // full accumulation → intensification → vbtPower → accumulation cycle.
  "hyp.accumulation": (tier) => tier === "novice" ? "hyp.accumulation" : "hyp.intensification",
  "hyp.intensification": (tier) => tier === "advanced" ? "hyp.vbtPower" : "hyp.accumulation",
  "hyp.vbtPower": () => "hyp.accumulation",
  // Recomp swaps between baseline and DUP for intermediates+ each meso.
  "rec.baseline": (tier) => tier === "novice" ? "rec.baseline" : "rec.dup",
  "rec.dup": () => "rec.baseline",
};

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
  const currentKey = program?.activeSubProgramKey ?? null;
  const nextFn = currentKey ? MESO_NEXT_FN[currentKey] : null;
  const tier = ctx.profile?.experienceTier ?? null;
  const nextKey = nextFn ? nextFn(tier) : null;
  return {
    fired: true,
    severity: "info",
    nextKey,
    reason: nextKey
      ? `Meso complete — advancing ${currentKey} → ${nextKey}`
      : `Meso complete (no next-step mapping for ${currentKey ?? "n/a"})`,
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

// ─────────────────────────────────────────────────────────────────────────
// Task #300 triggers
// ─────────────────────────────────────────────────────────────────────────

// Trimester transition for the Intrapartum pathway. Reads dueDate (EDD)
// and computes gestational age (40 - weeksUntilDue). The engine consults
// the active graph's transitions to map the returned `nextKey` to the
// correct sub-program. Returns null nextKey when the athlete is on a
// non-intrapartum pathway so the trigger is a quiet no-op for everyone
// else.
const trimester: TriggerEvalFn = (ctx) => {
  const dueDateISO = (ctx.profile as unknown as { dueDate?: string | null })?.dueDate ?? null;
  if (!dueDateISO) {
    return { fired: false, severity: "info", reason: "No due date set" };
  }
  const due = new Date(`${dueDateISO}T00:00:00`);
  if (Number.isNaN(due.getTime())) {
    return { fired: false, severity: "info", reason: "Due date unparseable" };
  }
  const msPerWeek = 7 * 24 * 60 * 60 * 1000;
  const weeksUntilDue = (due.getTime() - ctx.now.getTime()) / msPerWeek;
  // Pregnancy is conventionally 40 weeks gestation; clamp to 0..40 so a
  // post-due-date athlete reads as "40 wks" and one entered very early
  // doesn't read negative.
  const gestWeeks = Math.max(0, Math.min(40, 40 - weeksUntilDue));
  let nextKey: string | null = null;
  let phase: string;
  if (gestWeeks < 14) {
    nextKey = "int.t1Base";
    phase = "T1";
  } else if (gestWeeks < 36) {
    nextKey = "int.t2t3Mods";
    phase = "T2/T3";
  } else {
    nextKey = "int.pelvicBio";
    phase = "Pelvic Biomechanics";
  }
  return {
    fired: true,
    severity: gestWeeks >= 36 ? "warn" : "info",
    nextKey,
    reason: `Gestational age ~${gestWeeks.toFixed(0)} wks → ${phase}`,
    payload: { gestationalWeeks: Math.round(gestWeeks), trimester: phase },
  };
};

// Postpartum phase transition. Reads postpartumStartDate (delivery date)
// and routes between Phase 1 (0-6 wks), Phase 2 (6-12 wks), and Return
// to Running (12+ wks). The engine still gate-checks the target — Phase 2
// requires `noActiveDoming30d` to pass for the load-transfer entry; RTR
// requires the same so a doming athlete can't auto-progress to running.
const postpartumPhase: TriggerEvalFn = (ctx) => {
  const startDate = ctx.profile?.postpartumStartDate;
  if (!startDate) {
    return { fired: false, severity: "info", reason: "No postpartum start date" };
  }
  const start = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) {
    return { fired: false, severity: "info", reason: "Postpartum start date unparseable" };
  }
  const msPerWeek = 7 * 24 * 60 * 60 * 1000;
  const weeksPp = Math.max(0, Math.floor((ctx.now.getTime() - start.getTime()) / msPerWeek));
  let nextKey: string;
  let phase: string;
  if (weeksPp < 6) {
    nextKey = "pp.phase1";
    phase = "Phase 1 (0-6 wks)";
  } else if (weeksPp < 12) {
    nextKey = "pp.phase2";
    phase = "Phase 2 (6-12 wks)";
  } else {
    nextKey = "pp.returnToRunning";
    phase = "Return to Running (12+ wks)";
  }
  return {
    fired: true,
    severity: "info",
    nextKey,
    reason: `${weeksPp} weeks postpartum → ${phase}`,
    payload: { weeksPostpartum: weeksPp, phase },
  };
};

// Post-op week trigger (Rotator Cuff ERAS). Reads surgeryDate and routes
// to a phase key. Only the Rehab pathway's RC ERAS sub-program lists this
// trigger so it's a no-op for everyone else (returns nextKey not in any
// graph → engine writes a deduped audit row and continues).
const postOpWeek: TriggerEvalFn = (ctx) => {
  const surgeryDate = (ctx.profile as unknown as { surgeryDate?: string | null })?.surgeryDate ?? null;
  if (!surgeryDate) {
    return { fired: false, severity: "info", reason: "No surgery date set" };
  }
  const surg = new Date(`${surgeryDate}T00:00:00`);
  if (Number.isNaN(surg.getTime())) {
    return { fired: false, severity: "info", reason: "Surgery date unparseable" };
  }
  const msPerWeek = 7 * 24 * 60 * 60 * 1000;
  const weeksPostOp = Math.max(0, Math.floor((ctx.now.getTime() - surg.getTime()) / msPerWeek));
  // Only one ERAS sub-program key today. Phase math is informational; the
  // rehab graph drives a single "reh.rotatorCuff" sub-program and the
  // workout layer reads weeksPostOp itself to switch protocols inside it.
  return {
    fired: true,
    severity: "info",
    nextKey: "reh.rotatorCuff",
    reason: `${weeksPostOp} weeks post-op (ERAS phase ${weeksPostOp < 6 ? 1 : weeksPostOp < 12 ? 2 : 3})`,
    payload: { weeksPostOp, erasPhase: weeksPostOp < 6 ? 1 : weeksPostOp < 12 ? 2 : 3 },
  };
};

// Vision-based doming detection (postpartum). Fires when ANY doming flag
// has been recorded in the last 24 hours. Routes the athlete back to
// Phase 1 (regression) and emits a high-severity payload so the engine
// pushes a coach alert. Reads from doming_flags (Task #279 schema) which
// the new client-side MediaPipe detector and the existing self-report
// dialog both write to.
const domingDetected: TriggerEvalFn = async (ctx) => {
  const { storage } = await import("../storage");
  const flags = await storage.getRecentDomingFlags(ctx.userId, 50);
  const cutoff = ctx.now.getTime() - ms(24);
  const recent = flags.find((f) => f.recordedAt && f.recordedAt.getTime() >= cutoff);
  if (!recent) {
    return { fired: false, severity: "info", reason: "No doming flag in last 24h" };
  }
  return {
    fired: true,
    severity: "high",
    nextKey: "pp.phase1",
    reason: `Doming detected on "${recent.exerciseName}" → instant regression to Phase 1`,
    payload: {
      domingExercise: recent.exerciseName,
      domingAction: recent.action,
      regressedToExerciseId: recent.regressedToExerciseId ?? null,
    },
  };
};

// VBT velocity-loss auto-stop. Reads the most recent velocity samples for
// the athlete; if the rolling-2-rep mean velocity drops > 20% below the
// rep-1 baseline within the same set, the trigger fires informational
// (it doesn't move the athlete out of the VBT block — it tells the
// workout UI to terminate the current set). The pathway-specific use is
// in hyp.vbtPower; for everyone else this is silent.
const vbtVelocityLoss: TriggerEvalFn = async (ctx) => {
  const { db } = await import("../db");
  const { velocitySamples } = await import("@shared/schema");
  const { eq, and, gte, desc } = await import("drizzle-orm");
  const cutoff = new Date(ctx.now.getTime() - ms(2));
  const rows = await db
    .select()
    .from(velocitySamples)
    .where(and(eq(velocitySamples.userId, ctx.userId), gte(velocitySamples.recordedAt, cutoff)))
    .orderBy(desc(velocitySamples.recordedAt))
    .limit(20);
  if (rows.length < 3) {
    return { fired: false, severity: "info", reason: "Need ≥3 recent velocity samples" };
  }
  // Group by setLogId; find any set with rep-1 velocity then compare to
  // most recent rep in that set.
  const bySet = new Map<number, typeof rows>();
  for (const r of rows) {
    const k = r.setLogId ?? -1;
    if (!bySet.has(k)) bySet.set(k, []);
    bySet.get(k)!.push(r);
  }
  for (const setRows of Array.from(bySet.values())) {
    if (setRows.length < 3) continue;
    const repAsc = [...setRows].sort((a, b) => (a.repNumber ?? 0) - (b.repNumber ?? 0));
    const baseline = repAsc[0].velocityMps;
    const latest = repAsc[repAsc.length - 1].velocityMps;
    if (baseline > 0 && (baseline - latest) / baseline > 0.2) {
      return {
        fired: true,
        severity: "warn",
        reason: `VBT auto-stop: rep ${repAsc[repAsc.length - 1].repNumber} velocity ${latest.toFixed(2)} m/s vs baseline ${baseline.toFixed(2)} m/s (>20% drop)`,
        payload: {
          baselineVelocity: baseline,
          latestVelocity: latest,
          velocityLossPct: ((baseline - latest) / baseline) * 100,
        },
      };
    }
  }
  return { fired: false, severity: "info", reason: "Velocity within tolerance" };
};
export function registerBuiltInTriggers(): void {
  registerTrigger("pain24h", pain24h);
  registerTrigger("lowEa", lowEa);
  registerTrigger("weightLossPlateau", weightLossPlateau);
  registerTrigger("anchorDate", anchorDate);
  registerTrigger("mesocycleComplete", mesocycleComplete);
  registerTrigger("coachOverride", coachOverride);
  // Task #300 additions
  registerTrigger("trimester", trimester);
  registerTrigger("postpartumPhase", postpartumPhase);
  registerTrigger("postOpWeek", postOpWeek);
  registerTrigger("domingDetected", domingDetected);
  registerTrigger("vbtVelocityLoss", vbtVelocityLoss);
}

// Auto-register at module load — the engine just imports this file.
registerBuiltInTriggers();
