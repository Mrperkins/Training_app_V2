// Pure-logic tests for the HRV × ACWR readiness engine (Recovery Coach).
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReadiness, type HrvSample, type WorkloadSample } from "../shared/hrv-readiness.ts";

const TODAY = new Date("2026-06-30T12:00:00Z");
function dayKey(offset: number): string {
  const d = new Date(TODAY);
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}
// Steady workload across 28 days so ACWR ≈ 1 (not a confound for HRV tests).
const steadyLoad: WorkloadSample[] = Array.from({ length: 28 }, (_, i) => ({ date: dayKey(i), load: 100 }));

test("unknown verdict only when BOTH HRV and workload history are insufficient", () => {
  const hrv: HrvSample[] = [{ date: dayKey(0), hrvMs: 60 }, { date: dayKey(1), hrvMs: 61 }];
  // No workload history -> ACWR null AND lnZ null -> unknown.
  const r = computeReadiness({ hrvSamples: hrv, workloadSamples: [], today: TODAY });
  assert.equal(r.verdict, "unknown");
  // With workload present, the engine can still grade on ACWR alone (not unknown).
  const graded = computeReadiness({ hrvSamples: hrv, workloadSamples: steadyLoad, today: TODAY });
  assert.notEqual(graded.verdict, "unknown");
});

test("green when HRV is stable and load is balanced", () => {
  const wobble = [60, 61, 59, 62, 58, 60, 61, 60];
  const hrv: HrvSample[] = wobble.map((v, i) => ({ date: dayKey(i), hrvMs: v }));
  const r = computeReadiness({ hrvSamples: hrv, workloadSamples: steadyLoad, today: TODAY });
  assert.equal(r.verdict, "green");
});

test("stop when today's HRV crashes (severe autonomic suppression)", () => {
  const baseline = [61, 59, 60, 62, 58, 60, 61]; // offsets 1..7
  const hrv: HrvSample[] = [
    { date: dayKey(0), hrvMs: 25 }, // today: deep drop -> z << -2
    ...baseline.map((v, i) => ({ date: dayKey(i + 1), hrvMs: v })),
  ];
  const r = computeReadiness({ hrvSamples: hrv, workloadSamples: steadyLoad, today: TODAY });
  assert.ok(r.lnRmssdZ != null && r.lnRmssdZ < -1, "negative z-score");
  assert.equal(r.verdict, "stop");
});

test("workload spike pushes verdict off green", () => {
  const wobble = [60, 61, 59, 62, 58, 60, 61, 60];
  const hrv: HrvSample[] = wobble.map((v, i) => ({ date: dayKey(i), hrvMs: v }));
  // Low chronic base then a big acute week -> ACWR well above 1.5.
  const spike: WorkloadSample[] = [
    ...Array.from({ length: 7 }, (_, i) => ({ date: dayKey(i), load: 400 })),       // acute week
    ...Array.from({ length: 21 }, (_, i) => ({ date: dayKey(i + 7), load: 50 })),   // chronic weeks
  ];
  const r = computeReadiness({ hrvSamples: hrv, workloadSamples: spike, today: TODAY });
  assert.ok(r.acwr != null && r.acwr > 1.5, `acwr ${r.acwr}`);
  assert.notEqual(r.verdict, "green");
});
