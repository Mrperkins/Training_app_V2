import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeReadiness, subjectiveWellness } from "../shared/subjective-wellness";
import { synthesize } from "../shared/daily-synthesis";

test("a rough morning check-in is a stop verdict; an ordinary one is green", () => {
  assert.equal(subjectiveWellness({ sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 }).verdict, "stop");
  assert.equal(subjectiveWellness({ sleepHours: 5.5, sorenessLevel: 4, energy: 2 }).verdict, "caution");
  assert.equal(subjectiveWellness({ sleepHours: 7.5, stressLevel: 2, sorenessLevel: 2, mood: 4, energy: 4 }).verdict, "green");
  assert.equal(subjectiveWellness(null).verdict, "unknown");
  assert.equal(subjectiveWellness({}).verdict, "unknown");
});

test("objective and subjective readiness merge conservatively", () => {
  assert.equal(mergeReadiness("green", "caution"), "caution");
  assert.equal(mergeReadiness("stop", "green"), "stop");
  assert.equal(mergeReadiness("unknown", "green"), "green");
  assert.equal(mergeReadiness("caution", "unknown"), "caution");
});

test("a caution check-in with no wearable turns into a reduce directive", () => {
  const w = subjectiveWellness({ sleepHours: 5.5, sorenessLevel: 4, energy: 2 });
  const s = synthesize({
    readinessVerdict: mergeReadiness("unknown", w.verdict), readinessReasons: w.reasons, acwr: null, eaTier: null,
    pathway: "hypertrophy", painOutcome: null, painLocationLabel: null, painAlternativeModalities: [], cyclePhase: "unknown",
    circadianSeverity: null, sleepScore: null, daysSinceLastWorkout: 1, forcedDeloadActive: false, hydrationPct: null,
  } as Parameters<typeof synthesize>[0], "2026-12-01");
  assert.equal(s.training.directive, "reduce");
});
