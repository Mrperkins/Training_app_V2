import { test } from "node:test";
import assert from "node:assert/strict";
import { combineLoadCaps, cycleLoadNudge, cycleNudgeFactor, effectiveLoadCap, eventTransitionLoadCap, painLoadCap, progressionBaseline, sessionLoadCap } from "../shared/load-cap";
import { synthesisLoadCap } from "../shared/session-adjust";

const mods = (over: Partial<{ reduceLoadMuscleGroups: string[]; avoidMuscleGroups: string[]; loadReductionPct: number }> = {}) => ({
  reduceLoadMuscleGroups: ["Quads"], avoidMuscleGroups: [], loadReductionPct: 30, ...over,
});

test("caps never multiply: the most restrictive one applies", () => {
  // Pain reduce_load (70%) on the same day the pain report turns synthesis to "reduce" (85%).
  const today = combineLoadCaps([synthesisLoadCap("reduce"), painLoadCap("quads", mods())]);
  assert.equal(today, 0.7, "not 0.85 × 0.70 ≈ 0.595");
  assert.equal(combineLoadCaps([]), 1);
  assert.equal(combineLoadCaps([null, undefined, 1, 0, -1, Number.NaN]), 1, "invalid values are ignored");
});

test("pain cap only applies to reduce_load groups, case-insensitive; avoided groups are swapped, not loaded lighter", () => {
  assert.equal(painLoadCap("quads", mods()), 0.7);
  assert.equal(painLoadCap("Chest", mods()), 1);
  assert.equal(painLoadCap("quads", mods({ avoidMuscleGroups: ["quads"] })), 1);
  assert.equal(painLoadCap("quads", mods({ loadReductionPct: 0 })), 1);
  assert.equal(painLoadCap("quads", null), 1);
});

test("consecutive caution days don't shrink the load: progression skips capped sessions", () => {
  // Newest first: two lighter days under a reduce cap, then a normal 100 lb day.
  const history = [
    { id: 3, bestWeight: 85, loadCap: 0.85 },
    { id: 2, bestWeight: 85, loadCap: 0.85 },
    { id: 1, bestWeight: 100, loadCap: null },
  ];
  const base = progressionBaseline(history);
  assert.deepEqual(base.sessions.map(s => s.id), [1]);
  assert.equal(base.baselineCap, 1);
  assert.equal(base.skippedCapped, 2);
  // Another reduce day: 85% of 100, not 85% of 85.
  const cap = effectiveLoadCap(0.85, base.baselineCap);
  assert.equal(base.sessions[0].bestWeight * cap, 85);
});

test("full loading comes back as soon as the cap lifts", () => {
  const base = progressionBaseline([
    { id: 2, bestWeight: 70, loadCap: 0.7 },
    { id: 1, bestWeight: 100, loadCap: 1 },
  ]);
  assert.equal(base.sessions[0].bestWeight, 100);
  assert.equal(effectiveLoadCap(1, base.baselineCap), 1);
});

test("only capped history: hold that weight; apply only the part of today's cap beyond it", () => {
  const base = progressionBaseline([{ id: 1, bestWeight: 70, loadCap: 0.7 }]);
  assert.equal(base.baselineCap, 0.7);
  assert.equal(effectiveLoadCap(0.7, base.baselineCap), 1, "same cap again → same weight, no compounding");
  assert.equal(effectiveLoadCap(1, base.baselineCap), 1, "never jump back up on an estimate");
  assert.ok(Math.abs(effectiveLoadCap(0.595, 0.85) - 0.7) < 1e-9);
});

test("a session's cap is the most restrictive recorded on its sets; legacy rows count as uncapped", () => {
  assert.equal(sessionLoadCap([null, 0.85, 0.7]), 0.7);
  assert.equal(sessionLoadCap([null, null]), 1);
  assert.equal(sessionLoadCap([]), 1);
});

test("wedding post-event Transition is a cap (maintenance 85%); Realization keeps load", () => {
  assert.equal(eventTransitionLoadCap({ block: "Transition", intensityMultiplier: 0.85 }), 0.85);
  assert.equal(eventTransitionLoadCap({ block: "Realization", intensityMultiplier: 1 }), 1);
  assert.equal(eventTransitionLoadCap({ block: "Accumulation", intensityMultiplier: 1 }), 1);
  assert.equal(eventTransitionLoadCap(null), 1);
  assert.equal(eventTransitionLoadCap({ block: "Transition", intensityMultiplier: Number.NaN }), 1, "invalid multipliers are ignored");
  // Combined once with pain (70%), not 0.85 × 0.70 ≈ 0.595.
  assert.equal(combineLoadCaps([eventTransitionLoadCap({ block: "Transition", intensityMultiplier: 0.85 }), painLoadCap("quads", mods())]), 0.7);
  // A maintenance session recorded at 0.85 is skipped as baseline, so the next session is 85% of normal again.
  const pick = progressionBaseline([{ loadCap: 0.85, w: 85 }, { loadCap: null, w: 100 }]);
  assert.equal(pick.sessions[0].w, 100);
});

test("cycle nudge: ±3% by phase, nothing when the phase is unknown", () => {
  assert.equal(cycleLoadNudge("follicular"), 1.03);
  assert.equal(cycleLoadNudge("ovulatory"), 1.03);
  assert.equal(cycleLoadNudge("luteal"), 0.97);
  assert.equal(cycleLoadNudge("menstrual"), 0.97);
  assert.equal(cycleLoadNudge("unknown"), 1);
  assert.equal(cycleLoadNudge(null), 1);
});

test("cycle nudge never stacks on a cap: on a capped day the cap is the ceiling", () => {
  // Normal 100, follicular day, pain cap 70% → at most 70, never 0.7 × 1.03 ≈ 72.
  const normal = 100;
  const f = cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 1, cappedToday: true });
  assert.equal(f, 1);
  assert.ok(normal * f * 0.7 <= 70);
  // The baseline was lifted under a follicular nudge (103 = normal 100 × 1.03): the cap is 70% of normal, not of 103.
  const g = cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 1.03, cappedToday: true });
  assert.ok(Math.abs(103 * g * 0.7 - 70) < 1e-9);
});

test("cycle nudge doesn't snowball across sessions in the same phase", () => {
  // Two luteal sessions: 97 lifted under the nudge → hold 97, not 97 × 0.97 ≈ 94.
  assert.equal(cycleNudgeFactor({ todayNudge: 0.97, baselineNudge: 0.97, cappedToday: false }), 1);
  // Two follicular sessions: 103 → hold 103, not 106.
  assert.equal(cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 1.03, cappedToday: false }), 1);
  // Follicular baseline, luteal today: normal 100 × 0.97.
  assert.ok(Math.abs(103 * cycleNudgeFactor({ todayNudge: 0.97, baselineNudge: 1.03, cappedToday: false }) - 97) < 1e-9);
  // Untracked baseline, follicular today: the plain nudge.
  assert.equal(cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 1, cappedToday: false }), 1.03);
});

test("cycle nudge never estimates upward from a reduced day beyond today's nudge", () => {
  // Luteal baseline (97), follicular today: at most ×1.03 of what was lifted, not ×1.062.
  assert.equal(cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 0.97, cappedToday: false }), 1.03);
  // Luteal baseline, no nudge today (phase unknown) or a capped day: hold what was lifted.
  assert.equal(cycleNudgeFactor({ todayNudge: 1, baselineNudge: 0.97, cappedToday: false }), 1);
  assert.equal(cycleNudgeFactor({ todayNudge: 0.97, baselineNudge: 0.97, cappedToday: true }), 1);
  // Bad input is ignored.
  assert.equal(cycleNudgeFactor({ todayNudge: Number.NaN, baselineNudge: 0, cappedToday: false }), 1);
});
