import { test } from "node:test";
import assert from "node:assert/strict";
import { combineLoadCaps, cycleLoadNudge, cycleNudgeFactor, cycleNudgeOn, demonstratedNormal, DEMONSTRATED_NORMAL_WINDOW_DAYS, effectiveLoadCap, eventTransitionLoadCap, painLoadCap, progressionBaseline, sessionLoadCap, type PeriodAnchor } from "../shared/load-cap";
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

// ── Cross-cycle ratchet (Session B finding on #39) ──────────────────────────
// Mirrors /api/exercises/:id/progression for an athlete who always lifts what
// she is prescribed at the target RPE (so progression holds): baseline = the
// newest full-load session, today's nudge from the latest period start,
// evidence from full-load sessions in the last DEMONSTRATED_NORMAL_WINDOW_DAYS.
const DAY = 86_400_000;
function simulateCycles(opts: { cycles: number; everyDays: number; round?: (w: number) => number; withEvidence?: boolean }) {
  const round = opts.round ?? ((w: number) => w);
  const t0 = Date.UTC(2026, 0, 1, 12);
  const anchors: PeriodAnchor[] = [];
  // One plain session at the athlete's normal load before tracking started.
  const history: Array<{ doneAt: Date; bestWeight: number }> = [{ doneAt: new Date(t0 - 2 * DAY), bestWeight: 100 }];
  const out: Array<{ cycle: number; nudge: number; weight: number }> = [];
  for (let day = 0; day < opts.cycles * 28; day += opts.everyDays) {
    const today = new Date(t0 + day * DAY);
    const cycle = Math.floor(day / 28);
    const start = new Date(t0 + cycle * 28 * DAY).toISOString().slice(0, 10);
    if (!anchors.some(a => a.periodStartDate === start)) anchors.push({ periodStartDate: start, cycleLengthDays: 28 });
    const todayNudge = cycleNudgeOn(today, anchors);
    const last = history[history.length - 1];
    const since = today.getTime() - DEMONSTRATED_NORMAL_WINDOW_DAYS * DAY;
    const shown = opts.withEvidence === false ? null : demonstratedNormal(
      history.filter(h => h.doneAt.getTime() >= since).map(h => ({ bestWeight: h.bestWeight, nudge: cycleNudgeOn(h.doneAt, anchors), loadCap: null })),
    );
    const f = cycleNudgeFactor({ todayNudge, baselineNudge: cycleNudgeOn(last.doneAt, anchors), cappedToday: false, baselineWeight: last.bestWeight, demonstratedNormal: shown });
    const weight = round(last.bestWeight * f);
    history.push({ doneAt: today, bestWeight: weight });
    out.push({ cycle, nudge: todayNudge, weight });
  }
  return out;
}

test("cycle nudge holds steady across cycles: no ~3% loss at each menstrual → follicular turn", () => {
  for (const everyDays of [2, 3, 4, 5]) {
    const sim = simulateCycles({ cycles: 6, everyDays });
    for (const s of sim) {
      const expected = 100 * s.nudge;
      assert.ok(Math.abs(s.weight - expected) < 1e-6, `every ${everyDays}d, cycle ${s.cycle + 1}: ${s.weight.toFixed(2)} ≠ ${expected}`);
    }
  }
  // Without the recent-evidence bound this is the ratchet Session B measured (103 → … → ~88 by cycle 6).
  const old = simulateCycles({ cycles: 6, everyDays: 4, withEvidence: false });
  const lastFollicular = old.filter(s => s.nudge > 1).pop()!;
  assert.ok(lastFollicular.weight < 92, `the unbounded clamp alone should drift (got ${lastFollicular.weight.toFixed(1)})`);
});

test("cycle nudge with plate rounding doesn't drift down over six cycles", () => {
  const round = (w: number) => Math.round(w / 2.5) * 2.5;
  const sim = simulateCycles({ cycles: 6, everyDays: 3, round });
  const follicular = sim.filter(s => s.nudge > 1).map(s => s.weight);
  const lighter = sim.filter(s => s.nudge < 1).map(s => s.weight);
  assert.ok(Math.min(...follicular) >= 102.5 && Math.max(...follicular) <= 105, `follicular ${follicular.join(",")}`);
  assert.ok(Math.min(...lighter) >= 95 && Math.max(...lighter) <= 97.5, `luteal/menstrual ${lighter.join(",")}`);
});

test("ignoring a luteal nudge never turns into a ~6% jump", () => {
  // Follicular session 103 (normal 100), then luteal sessions where she lifted her normal 100 anyway.
  const shown = demonstratedNormal([
    { bestWeight: 100, nudge: 0.97, loadCap: null },
    { bestWeight: 100, nudge: 0.97, loadCap: null },
    { bestWeight: 103, nudge: 1.03, loadCap: null },
  ]);
  assert.ok(Math.abs(shown! - 100) < 1e-9);
  const f = cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 0.97, cappedToday: false, baselineWeight: 100, demonstratedNormal: shown });
  assert.ok(Math.abs(100 * f - 103) < 1e-9, `100 × ${f} should be 103, not 106.2`);
  // She followed it (97): back to 103, not 99.9.
  const g = cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 0.97, cappedToday: false, baselineWeight: 97, demonstratedNormal: shown });
  assert.ok(Math.abs(97 * g - 103) < 1e-9);
  // Phase unknown today after a luteal 97: back to normal 100, not held at 97.
  const h = cycleNudgeFactor({ todayNudge: 1, baselineNudge: 0.97, cappedToday: false, baselineWeight: 97, demonstratedNormal: shown });
  assert.ok(Math.abs(97 * h - 100) < 1e-9);
  // A capped day gets no nudge: the luteal 97 only goes back to normal (100), and a 70% cap is then 70, never above.
  const c = cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 0.97, cappedToday: true, baselineWeight: 97, demonstratedNormal: shown });
  assert.ok(Math.abs(97 * c - 100) < 1e-9);
  assert.ok(97 * c * 0.7 <= 70 + 1e-9);
});

test("demonstrated normal: capped days don't count, luteal days are never inflated, nothing → null", () => {
  assert.equal(demonstratedNormal([]), null);
  assert.equal(demonstratedNormal([{ bestWeight: 120, nudge: 1, loadCap: 0.7 }]), null, "a capped (lighter) day is not evidence");
  assert.equal(demonstratedNormal([{ bestWeight: 97, nudge: 0.97, loadCap: null }]), 97, "not 97 ÷ 0.97");
  // Evidence can't take her above the baseline's own de-nudged estimate.
  const f = cycleNudgeFactor({ todayNudge: 1.03, baselineNudge: 0.97, cappedToday: false, baselineWeight: 97, demonstratedNormal: 130 });
  assert.ok(Math.abs(97 * f - 103) < 1e-9, "bounded by 97 ÷ 0.97 × 1.03");
});

test("cycleNudgeOn uses the latest period start on or before the session day", () => {
  const anchors: PeriodAnchor[] = [
    { periodStartDate: "2026-01-01", cycleLengthDays: 28 },
    { periodStartDate: "2026-01-29", cycleLengthDays: 28 },
  ];
  assert.equal(cycleNudgeOn(new Date("2026-01-10T12:00:00Z"), anchors), 1.03, "day 10 → follicular");
  assert.equal(cycleNudgeOn(new Date("2026-01-20T12:00:00Z"), anchors), 0.97, "day 20 → luteal (a later start is ignored)");
  assert.equal(cycleNudgeOn(new Date("2026-01-30T12:00:00Z"), anchors), 0.97, "day 2 of the next cycle → menstrual");
  assert.equal(cycleNudgeOn(new Date("2025-12-20T12:00:00Z"), anchors), 1, "before tracking → no nudge");
  assert.equal(cycleNudgeOn(null, anchors), 1);
});
