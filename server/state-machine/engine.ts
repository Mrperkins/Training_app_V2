// Task #299 — State-machine engine.
//
// `evaluateUser(userId)` is the single entry point. The engine:
//   1. loads the athlete's profile + active program + recent signals
//   2. recomputes the experience tier (cheap, idempotent)
//   3. resolves the active sub-program from the pathway graph
//   4. runs every trigger declared on that sub-program in order
//   5. for the first trigger that fires with a target key, checks the
//      target's gates and either commits the transition (writes a
//      sub_program_transitions row + updates user_programs) or records a
//      blocked transition for the coach feed
//   6. for "informational" triggers (pain24h on a non-rehab pathway:
//      fired but no nextKey), it still writes a row with applied=true +
//      from_key=to_key so the coach feed shows the signal
//
// The function is idempotent: when nothing changes (no triggers fire, or
// the trigger picks the same key the athlete is already on), no rows are
// written. This lets the scheduler poll daily and the event hooks fire on
// every workout-log POST without flooding the transition table.

import { db } from "../db";
import { eq, and, desc, gte, isNull, sql } from "drizzle-orm";
import {
  userPrograms,
  userProfiles,
  rehabPainCheckins,
  workoutLogs,
  subProgramTransitions,
  coachClients,
  coachAlerts,
  type UserProgram,
  type UserProfile,
  type SubProgramTransition,
} from "@shared/schema";
import type {
  TriggerEvaluation,
  ExperienceTier,
} from "@shared/state-machine";
import { classifyExperience } from "@shared/experience-tier";
import {
  getPathwayGraph,
  findSubProgram,
  findPredecessor,
  DEFAULT_SUB_PROGRAM_KEY,
} from "./registry";
import { getTrigger, type TriggerContext } from "./triggers";
import { getGate, type GateContext } from "./gates";
export interface EvaluateResult {
  userId: string;
  experienceTier: ExperienceTier | null;
  activeSubProgramKey: string | null;
  changed: boolean;
  transitionId?: number;
  reason?: string;
  blocked?: boolean;
  blockedReason?: string;
}

const ms = (h: number) => h * 60 * 60 * 1000;

async function loadContext(
  userId: string,
  now: Date,
): Promise<{
  profile: UserProfile | null;
  program: UserProgram | null;
  recentPainCheckins: typeof rehabPainCheckins.$inferSelect[];
  workoutCount14d: number;
}> {
  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);
  const [program] = await db
    .select()
    .from(userPrograms)
    .where(and(eq(userPrograms.userId, userId), eq(userPrograms.isActive, true)))
    .limit(1);
  const cutoff = new Date(now.getTime() - ms(24));
  const recentPainCheckins = await db
    .select()
    .from(rehabPainCheckins)
    .where(
      and(
        eq(rehabPainCheckins.userId, userId),
        gte(rehabPainCheckins.recordedAt, cutoff),
      ),
    )
    .orderBy(desc(rehabPainCheckins.recordedAt));
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * ms(1));
  const wc = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(workoutLogs)
    .where(
      and(
        eq(workoutLogs.userId, userId),
        isNull(workoutLogs.discardedAt),
        gte(workoutLogs.completedAt, fourteenDaysAgo),
      ),
    );
  return {
    profile: profile ?? null,
    program: program ?? null,
    recentPainCheckins,
    workoutCount14d: wc[0]?.c ?? 0,
  };
}

async function recomputeExperienceTier(
  userId: string,
  profile: UserProfile,
  workoutCount14d: number,
): Promise<ExperienceTier> {
  // Use the rolling 14d count × 26 as a coarse "lifetime workouts" proxy
  // when we don't have the full count handy. The classifier only cares
  // about ranges (≥40, ≥200) so this is good enough for tier banding;
  // pathway plug-ins can pass exact counts via direct classifier calls.
  const totalWorkouts = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(workoutLogs)
    .where(and(eq(workoutLogs.userId, userId), isNull(workoutLogs.discardedAt)));
  const total = totalWorkouts[0]?.c ?? 0;
  const distinctWeeks = await db
    .select({
      c: sql<number>`count(distinct date_trunc('week', ${workoutLogs.completedAt}))::int`,
    })
    .from(workoutLogs)
    .where(and(eq(workoutLogs.userId, userId), isNull(workoutLogs.discardedAt)));
  const weeks = distinctWeeks[0]?.c ?? 0;
  // Self-reported level from onboarding is a floor until the athlete
  // enters years trained (someone who picks "Intermediate" shouldn't be
  // shown as Novice on day one).
  const reportedYears = profile.trainingExperience === "advanced" ? 3
    : profile.trainingExperience === "intermediate" ? 1 : null;
  const result = classifyExperience({
    yearsTraining: profile.yearsTraining ?? reportedYears,
    totalWorkouts: total,
    weeksTrained: weeks,
  });
  if (
    profile.experienceTier !== result.tier
    || !profile.experienceTierRecomputedAt
    // Re-stamp at most once per 24h to keep this cheap.
    || Date.now() - profile.experienceTierRecomputedAt.getTime() > ms(24)
  ) {
    await db
      .update(userProfiles)
      .set({
        experienceTier: result.tier,
        experienceTierRecomputedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));
  }
  return result.tier;
}

async function checkGates(
  gateKeys: string[] | undefined,
  ctx: GateContext,
): Promise<{ pass: boolean; firstFailure?: string }> {
  if (!gateKeys || gateKeys.length === 0) return { pass: true };
  for (const key of gateKeys) {
    const fn = getGate(key);
    if (!fn) {
      // Unregistered gate — fail closed so a typo in the graph doesn't
      // silently ungate a clinical sub-program.
      return { pass: false, firstFailure: `Unknown gate "${key}"` };
    }
    const result = await fn(ctx);
    if (!result.pass) return { pass: false, firstFailure: result.reason };
  }
  return { pass: true };
}

async function writeTransition(
  data: Partial<typeof subProgramTransitions.$inferInsert>,
): Promise<SubProgramTransition> {
  const [row] = await db
    .insert(subProgramTransitions)
    .values({
      userId: data.userId!,
      userProgramId: data.userProgramId ?? null,
      fromKey: data.fromKey ?? null,
      toKey: data.toKey!,
      trigger: data.trigger!,
      reason: data.reason ?? null,
      applied: data.applied ?? true,
      blockedReason: data.blockedReason ?? null,
    })
    .returning();
  return row;
}

// Per-user serialization map. Concurrent evaluateUser calls for the same
// userId (e.g. nightly sweep firing at the same moment as an event-driven
// scheduleEvaluation from a workout-log POST) chain through a single
// promise so the trigger loop, gate checks, and audit-row writes execute
// strictly in order — no two evaluations for the same athlete can race
// against each other and produce duplicate transition rows or fight over
// forcedRestUntil writes. Different userIds remain fully parallel.
//
// In-process only (single Node instance per deployment, which is the
// substrate's deployment model); a multi-instance future would need a
// DB advisory lock keyed on userId, but that's deliberately out of scope
// for Task #299 per the task brief.
const userEvaluationQueue = new Map<string, Promise<unknown>>();
export async function evaluateUser(
  userId: string,
  opts: { now?: Date } = {},
): Promise<EvaluateResult> {
  const prev = userEvaluationQueue.get(userId) ?? Promise.resolve();
  // Chain on both fulfilment and rejection of the previous evaluation so
  // a single failure doesn't deadlock the queue for that athlete.
  const next: Promise<EvaluateResult> = prev.then(
    () => evaluateUserSerialized(userId, opts),
    () => evaluateUserSerialized(userId, opts),
  );
  // Slot ourselves in as the new tail. When this evaluation settles AND
  // no later call has further extended the chain, drop the entry so the
  // map doesn't grow unbounded over a long-lived process.
  const sentinel = next.finally(() => {
    if (userEvaluationQueue.get(userId) === sentinel) {
      userEvaluationQueue.delete(userId);
    }
  });
  userEvaluationQueue.set(userId, sentinel);
  return next;
}

async function evaluateUserSerialized(
  userId: string,
  opts: { now?: Date } = {},
): Promise<EvaluateResult> {
  const now = opts.now ?? new Date();
  const ctx = await loadContext(userId, now);

  if (!ctx.profile) {
    return { userId, experienceTier: null, activeSubProgramKey: null, changed: false };
  }

  // Tier recompute — runs even without an active program. Mutate the
  // in-memory profile so downstream gates (notably tierAllowed) see the
  // freshly-computed tier instead of the stale or null value loaded at
  // ctx assembly time.
  const tier = await recomputeExperienceTier(userId, ctx.profile, ctx.workoutCount14d);
  if (ctx.profile && ctx.profile.experienceTier !== tier) {
    ctx.profile.experienceTier = tier;
  }

  if (!ctx.program) {
    return {
      userId,
      experienceTier: tier,
      activeSubProgramKey: null,
      changed: false,
      reason: "No active program",
    };
  }

  const graph = getPathwayGraph(ctx.profile.pathway);

  // If the program has no sub-program assigned yet, seed it from the
  // graph's initial key and record the seed as a transition row so the
  // coach feed shows the entry. We DO NOT return early here — execution
  // falls through to the override / pain / trigger-loop logic below so
  // anchor-date and other immediate-placement triggers can advance the
  // newly-seeded athlete in the SAME evaluation pass (architect noted
  // the previous early return delayed first-load placement by one cycle).
  // Refresh ctx.program with the seeded values so downstream code sees a
  // consistent view, and remember the seed-row id so we can return it
  // when no later trigger fires.
  let currentKey = ctx.program.activeSubProgramKey ?? null;
  let seedTransitionId: number | undefined;
  let seedReason: string | undefined;
  if (!currentKey) {
    currentKey = graph.initialKey;
    await db
      .update(userPrograms)
      .set({
        activeSubProgramKey: currentKey,
        subProgramStartedAt: now,
        subProgramTrigger: "seed",
      })
      .where(eq(userPrograms.id, ctx.program.id));
    const seedRow = await writeTransition({
      userId,
      userProgramId: ctx.program.id,
      fromKey: null,
      toKey: currentKey,
      trigger: "seed",
      reason: `Seeded initial sub-program for pathway "${graph.pathway}"`,
      applied: true,
    });
    seedTransitionId = seedRow.id;
    seedReason = seedRow.reason ?? undefined;
    // Sync the in-memory program snapshot so trigger evaluations,
    // override checks, and any downstream reads of ctx.program see the
    // seeded state without an extra DB round-trip.
    ctx.program.activeSubProgramKey = currentKey;
    ctx.program.subProgramStartedAt = now;
    ctx.program.subProgramTrigger = "seed";
  }

  // Self-heal a stale active key that no longer appears in the graph
  // (pathway-graph rewrites between releases can otherwise strand
  // athletes on a key with no transitions). Reset the active key on
  // userPrograms and write a "self_heal" audit row so the coach feed
  // shows the recovery, then continue evaluation against the fresh key.
  if (!findSubProgram(graph.pathway, currentKey)) {
    const fromKey = currentKey;
    currentKey = graph.initialKey;
    await db
      .update(userPrograms)
      .set({
        activeSubProgramKey: currentKey,
        subProgramStartedAt: now,
        subProgramTrigger: "self_heal",
      })
      .where(eq(userPrograms.id, ctx.program.id));
    await writeTransition({
      userId,
      userProgramId: ctx.program.id,
      fromKey,
      toKey: currentKey,
      trigger: "self_heal",
      reason: `Active key "${fromKey}" not registered in pathway "${graph.pathway}" — reset to initial`,
      applied: true,
    });
  }
  const subProgram = findSubProgram(graph.pathway, currentKey)
    ?? graph.subPrograms[0];

  const triggerCtx: TriggerContext = {
    userId,
    profile: ctx.profile,
    program: ctx.program,
    recentPainCheckins: ctx.recentPainCheckins,
    workoutCount14d: ctx.workoutCount14d,
    now,
  };
  const gateCtx: GateContext = { userId, profile: ctx.profile, now };
  // Mutated below per target sub-program so the tierAllowed gate can read
  // SUB_PROGRAM_METADATA[targetSubProgramKey].tierRequirement without
  // baking the lookup into every gate.

  // Coach block: when set, we still EVALUATE every trigger and persist a
  // blocked-transition row for each commit-style decision so the coach
  // feed stays auditable while the block is in effect. Pain-rule safety
  // side effects (forcedRestUntil + coach alert) are not suppressed —
  // those are non-negotiable safety regressions, not coach-driven state
  // movement. Informational signals (no-key-change rows) write through
  // as normal because they're observations, not transitions.
  const blockedMode = ctx.program.coachBlockedTransitions === true;

  // SAFETY-FIRST: pain24h evaluates UNCONDITIONALLY, before any override /
  // block / trigger-loop short-circuit. The 24-h pain rule is a non-
  // negotiable safety regression — without this hoist, a coach pin
  // (override key == current key) would silently suppress the forced-rest
  // enforcement and let athletes train through a ≥6/10 check-in. The
  // SIDE EFFECTS (forcedRestUntil write + coach alert) run here; the
  // pain evaluation result is also cached so the regression-priority
  // block below can commit the key change BEFORE the trigger loop runs,
  // preventing earlier-listed triggers (anchorDate, etc.) from preempting
  // the safety rule on graph-order alone.
  let painEvalResult: TriggerEvaluation | null = null;
  {
    const painFn = getTrigger("pain24h");
    if (painFn) {
      painEvalResult = await painFn(triggerCtx);
      if (
        painEvalResult.fired &&
        painEvalResult.payload?.decision === "regress"
      ) {
        const restHours = Number(painEvalResult.payload?.forceRestHours ?? 0);
        if (restHours > 0) {
          const checkInAtRaw = painEvalResult.payload?.checkInAt;
          const checkInAt =
            typeof checkInAtRaw === "string" ? new Date(checkInAtRaw) : null;
          const anchor =
            checkInAt && Number.isFinite(checkInAt.getTime()) ? checkInAt : now;
          const target = new Date(anchor.getTime() + ms(restHours));
          const currentRest = ctx.profile?.forcedRestUntil
            ? new Date(ctx.profile.forcedRestUntil)
            : null;
          const alreadyAtTarget =
            currentRest != null && currentRest.getTime() === target.getTime();
          if (!alreadyAtTarget) {
            await db
              .update(userProfiles)
              .set({ forcedRestUntil: target })
              .where(eq(userProfiles.userId, userId));
            await emitCoachAlert(
              userId,
              "pain_rule_regression",
              "high",
              painEvalResult,
            );
            // Refresh the cached profile so the in-loop pain handler's
            // alreadyAtTarget check reads the value we just wrote rather
            // than the pre-update snapshot, preserving idempotency.
            if (ctx.profile) ctx.profile.forcedRestUntil = target;
          }
        }
      }
    }
  }

  // Coach override takes precedence over every trigger. If the override key
  // differs from the current key, apply the override (gates bypassed by
  // design — coach is asserting clinical judgement). If it matches the
  // current key, the override is "pinning" — short-circuit the trigger
  // loop so engine signals can't drift the athlete off the coach's choice.
  // Pain-rule safety side effects already ran above, so this short-circuit
  // is safe: the workout-log/serve gates still block the athlete via the
  // forcedRestUntil column even though the active sub-program key stays
  // pinned.
  const overrideKey = ctx.program.coachOverrideSubProgramKey;
  if (overrideKey) {
    if (overrideKey !== currentKey) {
      const overrideTarget = findSubProgram(graph.pathway, overrideKey);
      if (overrideTarget) {
        await db
          .update(userPrograms)
          .set({
            activeSubProgramKey: overrideKey,
            subProgramStartedAt: now,
            subProgramTrigger: "coach_override",
          })
          .where(eq(userPrograms.id, ctx.program.id));
        const row = await writeTransition({
          userId,
          userProgramId: ctx.program.id,
          fromKey: currentKey,
          toKey: overrideKey,
          trigger: "coach_override",
          reason: "Applied coach override",
          applied: true,
        });
        return {
          userId,
          experienceTier: tier,
          activeSubProgramKey: overrideKey,
          changed: true,
          transitionId: row.id,
          reason: "Applied coach override",
        };
      }
      // Override points at a key not in the current graph — log a blocked
      // row once per 24h so the coach sees they need to clear it, but
      // don't crash the engine.
      const dup = await db
        .select()
        .from(subProgramTransitions)
        .where(
          and(
            eq(subProgramTransitions.userId, userId),
            eq(subProgramTransitions.trigger, "coach_override"),
            gte(subProgramTransitions.evaluatedAt, new Date(now.getTime() - ms(24))),
          ),
        )
        .limit(1);
      if (dup.length === 0) {
        await writeTransition({
          userId,
          userProgramId: ctx.program.id,
          fromKey: currentKey,
          toKey: overrideKey,
          trigger: "coach_override",
          reason: `Override key "${overrideKey}" not registered for pathway "${graph.pathway}"`,
          applied: false,
          blockedReason: "Unknown override key",
        });
      }
      return {
        userId,
        experienceTier: tier,
        activeSubProgramKey: currentKey,
        changed: false,
        blocked: true,
        blockedReason: "Unknown override key",
      };
    }
    // Override matches current key → pin in place, skip trigger eval.
    return {
      userId,
      experienceTier: tier,
      activeSubProgramKey: currentKey,
      changed: false,
      reason: "Pinned by coach override",
    };
  }

  // ENGINE-LEVEL PAIN-RULE PRIORITY: when pain24h has decided to regress,
  // commit the regression HERE — before the trigger loop runs — so the
  // pathway's transitions[] ordering can never let an earlier-listed
  // trigger (e.g. anchorDate, which is intentionally first in the bundled
  // wedding pathway because anchor-date roll-overs are the dominant
  // signal in that graph) preempt the safety regression. The in-loop
  // pain handler stays in place as a defense-in-depth fallback for
  // pathways that wire pain24h via a custom transitions[] but skip the
  // engine entry point; both share the same audit-row dedup so a second
  // pain commit in the same evaluation is a no-op.
  if (
    painEvalResult?.fired &&
    painEvalResult.payload?.decision === "regress"
  ) {
    const regressTarget =
      painEvalResult.nextKey ?? findPredecessor(graph, currentKey);
    if (regressTarget !== currentKey) {
      if (blockedMode) {
        // Coach has blocked transitions → record the regression as a
        // blocked audit row but do NOT actually move the athlete.
        // Forced-rest already applied in the safety block above is a
        // safety override the coach block does not suppress.
        const row = await writeTransition({
          userId,
          userProgramId: ctx.program.id,
          fromKey: currentKey,
          toKey: regressTarget,
          trigger: "pain24h",
          reason: painEvalResult.reason,
          applied: false,
          blockedReason: "Coach has blocked transitions on this program",
        });
        return {
          userId,
          experienceTier: tier,
          activeSubProgramKey: currentKey,
          changed: false,
          transitionId: row.id,
          blocked: true,
          blockedReason: "Coach has blocked transitions on this program",
          reason: painEvalResult.reason,
        };
      }
      // Real key change: commit the regression. Gates are intentionally
      // bypassed — the pain rule is a safety regression, not a
      // promotion, so clearance gates don't apply.
      await db
        .update(userPrograms)
        .set({
          activeSubProgramKey: regressTarget,
          subProgramStartedAt: now,
          subProgramTrigger: "pain24h",
        })
        .where(eq(userPrograms.id, ctx.program.id));
      const row = await writeTransition({
        userId,
        userProgramId: ctx.program.id,
        fromKey: currentKey,
        toKey: regressTarget,
        trigger: "pain24h",
        reason: painEvalResult.reason,
        applied: true,
      });
      return {
        userId,
        experienceTier: tier,
        activeSubProgramKey: regressTarget,
        changed: true,
        transitionId: row.id,
        reason: painEvalResult.reason,
      };
    }
    // Already at the regression target — no key change, but we still
    // write a deduped audit row so the forced-rest event is preserved
    // in the transition history (and the coach feed) without flooding
    // on the daily sweep.
    const dup = await db
      .select()
      .from(subProgramTransitions)
      .where(
        and(
          eq(subProgramTransitions.userId, userId),
          eq(subProgramTransitions.trigger, "pain24h"),
          gte(subProgramTransitions.evaluatedAt, new Date(now.getTime() - ms(1))),
        ),
      )
      .limit(1);
    let regressRowId: number | undefined;
    if (dup.length === 0) {
      const row = await writeTransition({
        userId,
        userProgramId: ctx.program.id,
        fromKey: currentKey,
        toKey: currentKey,
        trigger: "pain24h",
        reason: painEvalResult.reason,
        applied: true,
      });
      regressRowId = row.id;
    }
    return {
      userId,
      experienceTier: tier,
      activeSubProgramKey: currentKey,
      changed: false,
      transitionId: regressRowId,
      reason: painEvalResult.reason,
    };
  }

  // Walk the transitions in order. The first trigger that produces an
  // ACTIONABLE change (different sub-program key, gates pass) wins and
  // returns. Triggers that fire informationally (no key change, e.g.
  // anchorDate when the athlete is already in the right block, or
  // weightLossPlateau on a steady week) write a deduped audit row and
  // CONTINUE the loop so later, higher-stakes triggers (pain24h, lowEa)
  // still get to run on the same evaluation.
  // Pain24h regressions are already handled above the loop (engine-level
  // priority), so the in-loop pain handler only has to deal with hold /
  // advance decisions — the regress branch is kept as defense-in-depth
  // and is a no-op via the audit-row dedup when a regression has already
  // been committed at the top of the function.
  for (const triggerKey of subProgram.transitions ?? []) {
    const fn = getTrigger(triggerKey);
    if (!fn) continue;
    const evalResult: TriggerEvaluation = await fn(triggerCtx);
    if (!evalResult.fired) continue;

    // Substrate-level transition contract: when a cross-cutting detector
    // (lowEa, weightLossPlateau, etc.) fires without picking a pathway-
    // specific target, route it into the graph's registered guard sub-
    // program. Pain24h is excluded — it owns its regression target via
    // findPredecessor + an explicit nextKey override path.
    if (
      !evalResult.nextKey &&
      triggerKey !== "pain24h" &&
      graph.guardKeys?.[triggerKey]
    ) {
      evalResult.nextKey = graph.guardKeys[triggerKey];
    }

    // Pain rule has a side effect even when no key change happens: a high
    // score (≥6) sets userProfiles.forcedRestUntil = now + 48h and
    // raises a coach alert. We do this here (not inside the trigger) so
    // triggers stay free of writes.
    if (triggerKey === "pain24h") {
      const decision = (evalResult.payload?.decision as string) ?? "advance";
      const restHours = Number(evalResult.payload?.forceRestHours ?? 0);
      if (restHours > 0) {
        // Anchor forcedRestUntil to the qualifying check-in's recordedAt
        // (carried in payload.checkInAt by the pain24h trigger). This makes
        // the write idempotent: re-evaluating the same check-in across
        // multiple sweeps and event hooks (workout-log, check-in, biometric
        // POST) computes the same target value and skips the UPDATE if the
        // column is already at that value, so the 48h lock is NEVER
        // re-extended past the original (recordedAt + 48h). A genuinely
        // new high-severity check-in has a later recordedAt and so
        // correctly extends the lock; a missing checkInAt (legacy rows
        // without recordedAt) falls back to wall-clock with the same
        // idempotency guard so we still don't roll forward.
        const checkInAtRaw = evalResult.payload?.checkInAt;
        const checkInAt = typeof checkInAtRaw === "string" ? new Date(checkInAtRaw) : null;
        const anchor = checkInAt && Number.isFinite(checkInAt.getTime()) ? checkInAt : now;
        const target = new Date(anchor.getTime() + ms(restHours));
        const currentRest = ctx.profile?.forcedRestUntil
          ? new Date(ctx.profile.forcedRestUntil)
          : null;
        const alreadyAtTarget =
          currentRest != null && currentRest.getTime() === target.getTime();
        if (!alreadyAtTarget) {
          await db
            .update(userProfiles)
            .set({ forcedRestUntil: target })
            .where(eq(userProfiles.userId, userId));
          await emitCoachAlert(userId, "pain_rule_regression", "high", evalResult);
        }
      }
      // Hold/advance with no key change → write a deduped informational
      // row but don't change the active key, and CONTINUE the loop so
      // later cross-cutting triggers (lowEa, weightLossPlateau,
      // mesocycleComplete) can still fire on the same evaluation. Only
      // pain regressions are top-priority early-returns; routine pain
      // check-ins must not starve RED-S / plateau detection.
      if (decision !== "regress") {
        const dup = await db
          .select()
          .from(subProgramTransitions)
          .where(
            and(
              eq(subProgramTransitions.userId, userId),
              eq(subProgramTransitions.trigger, "pain24h"),
              gte(subProgramTransitions.evaluatedAt, new Date(now.getTime() - ms(1))),
            ),
          )
          .limit(1);
        if (dup.length === 0) {
          await writeTransition({
            userId,
            userProgramId: ctx.program.id,
            fromKey: currentKey,
            toKey: currentKey,
            trigger: triggerKey,
            reason: evalResult.reason,
            applied: true,
          });
          if (decision === "hold") {
            await db
              .update(userPrograms)
              .set({ subProgramTrigger: "pain_hold" })
              .where(eq(userPrograms.id, ctx.program.id));
          }
        }
        continue;
      }
      // Regress: pain decisions take priority over every other signal,
      // so we must return early here even when the regression target
      // equals the current key — otherwise later triggers (anchorDate,
      // lowEa, plateau) would still get to fire on the same eval after
      // a high-pain event, which contradicts the spec.
      // The regression target is "one level back" in the graph — we let
      // a custom pain24h trigger override via evalResult.nextKey so a
      // pathway plug-in can pick a more appropriate target than the
      // immediate predecessor (e.g. ACL graph's "controlled motion").
      const regressTarget = evalResult.nextKey ?? findPredecessor(graph, currentKey);
      if (regressTarget !== currentKey) {
        if (blockedMode) {
          // Coach has blocked transitions → record the regression as a
          // blocked audit row but do NOT actually move the athlete.
          // Forced-rest already applied above is a safety override the
          // coach block does not suppress.
          const row = await writeTransition({
            userId,
            userProgramId: ctx.program.id,
            fromKey: currentKey,
            toKey: regressTarget,
            trigger: "pain24h",
            reason: evalResult.reason,
            applied: false,
            blockedReason: "Coach has blocked transitions on this program",
          });
          return {
            userId,
            experienceTier: tier,
            activeSubProgramKey: currentKey,
            changed: false,
            transitionId: row.id,
            blocked: true,
            blockedReason: "Coach has blocked transitions on this program",
            reason: evalResult.reason,
          };
        }
        // Real key change: commit the regression. Gates are intentionally
        // bypassed — the pain rule is a safety regression, not a
        // promotion, so clearance gates don't apply.
        await db
          .update(userPrograms)
          .set({
            activeSubProgramKey: regressTarget,
            subProgramStartedAt: now,
            subProgramTrigger: "pain24h",
          })
          .where(eq(userPrograms.id, ctx.program.id));
        const row = await writeTransition({
          userId,
          userProgramId: ctx.program.id,
          fromKey: currentKey,
          toKey: regressTarget,
          trigger: "pain24h",
          reason: evalResult.reason,
          applied: true,
        });
        return {
          userId,
          experienceTier: tier,
          activeSubProgramKey: regressTarget,
          changed: true,
          transitionId: row.id,
          reason: evalResult.reason,
        };
      }
      // Already at the regression target — no key change, but we still
      // write a deduped audit row so the forced-rest event is preserved
      // in the transition history (and the coach feed) without flooding
      // on the daily sweep.
      const dup = await db
        .select()
        .from(subProgramTransitions)
        .where(
          and(
            eq(subProgramTransitions.userId, userId),
            eq(subProgramTransitions.trigger, "pain24h"),
            gte(subProgramTransitions.evaluatedAt, new Date(now.getTime() - ms(1))),
          ),
        )
        .limit(1);
      let regressRowId: number | undefined;
      if (dup.length === 0) {
        const row = await writeTransition({
          userId,
          userProgramId: ctx.program.id,
          fromKey: currentKey,
          toKey: currentKey,
          trigger: "pain24h",
          reason: evalResult.reason,
          applied: true,
        });
        regressRowId = row.id;
      }
      return {
        userId,
        experienceTier: tier,
        activeSubProgramKey: currentKey,
        changed: false,
        transitionId: regressRowId,
        reason: evalResult.reason,
      };
    }

    // Trigger fired but no target key → informational signal (e.g.
    // weightLossPlateau warning, lowEa warn band). Write one audit row
    // per (user, trigger) per 24h so the daily scheduler doesn't flood
    // the table while the situation persists, then keep evaluating
    // later triggers in the chain.
    if (!evalResult.nextKey) {
      const dup = await db
        .select()
        .from(subProgramTransitions)
        .where(
          and(
            eq(subProgramTransitions.userId, userId),
            eq(subProgramTransitions.trigger, triggerKey),
            gte(subProgramTransitions.evaluatedAt, new Date(now.getTime() - ms(24))),
          ),
        )
        .limit(1);
      if (dup.length === 0) {
        await writeTransition({
          userId,
          userProgramId: ctx.program.id,
          fromKey: currentKey,
          toKey: currentKey,
          trigger: triggerKey,
          reason: evalResult.reason,
          applied: true,
        });
        if (evalResult.severity === "high") {
          await emitCoachAlert(userId, "state_transition", "high", evalResult, {
            fromKey: currentKey,
            toKey: currentKey,
            trigger: triggerKey,
          });
        }
      }
      continue;
    }

    // Target key chosen — validate it exists in the graph, gate it, and
    // either commit or write a blocked row.
    const targetKey = evalResult.nextKey;
    if (targetKey === currentKey) {
      // Trigger pointed at the current key — not actionable. Keep
      // evaluating later triggers so e.g. anchorDate firing on a
      // wedding athlete already in realization doesn't block pain24h
      // or lowEa from running on the same evaluation.
      continue;
    }
    const target = findSubProgram(graph.pathway, targetKey);
    if (!target) {
      const row = await writeTransition({
        userId,
        userProgramId: ctx.program.id,
        fromKey: currentKey,
        toKey: targetKey,
        trigger: triggerKey,
        reason: evalResult.reason,
        applied: false,
        blockedReason: `Target sub-program "${targetKey}" not registered for pathway "${graph.pathway}"`,
      });
      return {
        userId,
        experienceTier: tier,
        activeSubProgramKey: currentKey,
        changed: false,
        transitionId: row.id,
        blocked: true,
        blockedReason: row.blockedReason ?? undefined,
      };
    }
    // Task #300 — Always run the tier gate alongside the explicit graph
     // gates so an advanced-only sub-program (e.g. hyp.vbtPower) can't be
     // entered by a novice/intermediate even if the pathway author forgot
     // to list "tierAllowed" on the node.
    const gateCtxForTarget = { ...gateCtx, targetSubProgramKey: targetKey };
    const gatesWithTier = Array.from(new Set([...(target.gates ?? []), "tierAllowed"]));
    const gateCheck = await checkGates(gatesWithTier, gateCtxForTarget);
    if (!gateCheck.pass) {
      const row = await writeTransition({
        userId,
        userProgramId: ctx.program.id,
        fromKey: currentKey,
        toKey: targetKey,
        trigger: triggerKey,
        reason: evalResult.reason,
        applied: false,
        blockedReason: gateCheck.firstFailure ?? "Gate check failed",
      });
      return {
        userId,
        experienceTier: tier,
        activeSubProgramKey: currentKey,
        changed: false,
        transitionId: row.id,
        blocked: true,
        blockedReason: row.blockedReason ?? undefined,
      };
    }

    // Commit transition (or write blocked row when coach has the
    // program locked). Either way, the coach feed gets a transition row
    // so they can see what the engine attempted.
    if (blockedMode) {
      const row = await writeTransition({
        userId,
        userProgramId: ctx.program.id,
        fromKey: currentKey,
        toKey: targetKey,
        trigger: triggerKey,
        reason: evalResult.reason,
        applied: false,
        blockedReason: "Coach has blocked transitions on this program",
      });
      return {
        userId,
        experienceTier: tier,
        activeSubProgramKey: currentKey,
        changed: false,
        transitionId: row.id,
        blocked: true,
        blockedReason: "Coach has blocked transitions on this program",
        reason: evalResult.reason,
      };
    }
    await db
      .update(userPrograms)
      .set({
        activeSubProgramKey: targetKey,
        subProgramStartedAt: now,
        subProgramTrigger: triggerKey,
      })
      .where(eq(userPrograms.id, ctx.program.id));
    const row = await writeTransition({
      userId,
      userProgramId: ctx.program.id,
      fromKey: currentKey,
      toKey: targetKey,
      trigger: triggerKey,
      reason: evalResult.reason,
      applied: true,
    });
    // High-severity transitions surface to the coach inbox so the override
    // / block-transitions workflow has a single landing page.
    if (evalResult.severity === "high") {
      await emitCoachAlert(userId, "state_transition", "high", evalResult, {
        fromKey: currentKey,
        toKey: targetKey,
        trigger: triggerKey,
      });
    }
    return {
      userId,
      experienceTier: tier,
      activeSubProgramKey: targetKey,
      changed: true,
      transitionId: row.id,
      reason: evalResult.reason,
    };
  }

  // No trigger fired. If we seeded the athlete earlier in this same call,
  // surface the seed transition id + reason so the caller still sees the
  // first-load placement as a real change (the seed audit row is already
  // persisted). Otherwise it's a quiet evaluation day.
  if (seedTransitionId !== undefined) {
    return {
      userId,
      experienceTier: tier,
      activeSubProgramKey: currentKey,
      changed: true,
      transitionId: seedTransitionId,
      reason: seedReason,
    };
  }
  return {
    userId,
    experienceTier: tier,
    activeSubProgramKey: currentKey,
    changed: false,
    reason: "No trigger fired",
  };
}

// Push a high-severity transition or pain-rule regression into the coach
// inbox. Idempotent on (coach, client, type) — `findOpenAlertByTypeClient`
// short-circuits if an unresolved alert of the same type already exists.
async function emitCoachAlert(
  clientUserId: string,
  type: "pain_rule_regression" | "state_transition",
  severity: "info" | "warn" | "high",
  evalResult: TriggerEvaluation,
  extraPayload: Record<string, unknown> = {},
): Promise<void> {
  const [rel] = await db
    .select()
    .from(coachClients)
    .where(eq(coachClients.clientUserId, clientUserId))
    .orderBy(desc(coachClients.joinedAt))
    .limit(1);
  if (!rel?.coachUserId) return;
  const { storage } = await import("../storage");
  const open = await storage.findOpenAlertByTypeClient(rel.coachUserId, clientUserId, type);
  if (open) return;
  await db.insert(coachAlerts).values({
    coachUserId: rel.coachUserId,
    clientUserId,
    type,
    severity,
    message: evalResult.reason,
    suggestedAction:
      type === "pain_rule_regression"
        ? "Athlete is on forced rest. Review pain check-in and decide next step before next session."
        : "State machine flagged a high-severity transition. Review and override if needed.",
    payload: { ...(evalResult.payload ?? {}), ...extraPayload, severity: evalResult.severity },
    resolved: false,
  });
}

// Lightweight reader for the "/api/state-machine/me" endpoint.
export async function getStateMachineSnapshot(userId: string) {
  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);
  const [program] = await db
    .select()
    .from(userPrograms)
    .where(and(eq(userPrograms.userId, userId), eq(userPrograms.isActive, true)))
    .limit(1);
  const transitions = await db
    .select()
    .from(subProgramTransitions)
    .where(eq(subProgramTransitions.userId, userId))
    .orderBy(desc(subProgramTransitions.evaluatedAt))
    .limit(10);
  const graph = profile ? getPathwayGraph(profile.pathway) : null;
  const sub = program?.activeSubProgramKey
    ? findSubProgram(profile?.pathway, program.activeSubProgramKey)
    : null;
  // Task #300 — pull rich UI metadata (rationale, locked exercises,
  // intensity / volume bands, gate hints, tags) from the shared registry
  // so the dashboard sub-program card renders without an extra round-trip.
  // Lazy-import keeps server startup graph free of the shared pathways
  // import surface.
  const { SUB_PROGRAM_METADATA } = await import("@shared/sub-programs");
  const meta = program?.activeSubProgramKey
    ? SUB_PROGRAM_METADATA[program.activeSubProgramKey] ?? null
    : null;
  return {
    experienceTier: profile?.experienceTier ?? null,
    pathway: profile?.pathway ?? null,
    activeSubProgramKey: program?.activeSubProgramKey ?? null,
    activeSubProgramLabel: meta?.label ?? sub?.label ?? null,
    activeSubProgramRationale: meta?.rationale ?? null,
    activeSubProgramLockedExercises: meta?.lockedExercises ?? [],
    activeSubProgramIntensityBand: meta?.intensityBand ?? null,
    activeSubProgramVolumeBand: meta?.volumeBand ?? null,
    activeSubProgramGates: meta?.gates ?? [],
    activeSubProgramTags: meta?.tags ?? [],
    subProgramStartedAt: program?.subProgramStartedAt ?? null,
    subProgramTrigger: program?.subProgramTrigger ?? null,
    coachOverrideSubProgramKey: program?.coachOverrideSubProgramKey ?? null,
    coachBlockedTransitions: program?.coachBlockedTransitions ?? false,
    forcedRestUntil: profile?.forcedRestUntil ?? null,
    pathwayInitialKey: graph?.initialKey ?? null,
    recentTransitions: transitions,
  };
}
