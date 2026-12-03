import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDailyDosesFromLogs, creatineTrackingState, getCreatineStatus, simulateCreatineSaturation } from "../server/creatine-engine";

test("an athlete who never logged creatine is 'not tracking', not '0% · Depleted'", () => {
  const doses = buildDailyDosesFromLogs([], 90);
  // The model alone would call this person depleted…
  const sim = simulateCreatineSaturation(doses);
  assert.equal(getCreatineStatus(sim[sim.length - 1].muscle).label, "Depleted");
  // …so the honest state takes precedence: no percentage, no red label.
  const state = creatineTrackingState(doses, false);
  assert.equal(state.tracking, false);
  assert.equal(state.status?.label, "Not tracking");
  assert.doesNotMatch(state.status!.color, /red/);
});

test("doses only outside the 90-day window read as 'no recent doses'", () => {
  const old = new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10);
  const doses = buildDailyDosesFromLogs([{ logDate: old, doseG: 5 }], 90);
  const state = creatineTrackingState(doses, true);
  assert.equal(state.tracking, false);
  assert.equal(state.status?.label, "No recent doses");
});

test("a dose in the window means tracking, with the modelled status", () => {
  const today = new Date().toISOString().slice(0, 10);
  const doses = buildDailyDosesFromLogs([{ logDate: today, doseG: 5 }], 90);
  const state = creatineTrackingState(doses, true);
  assert.equal(state.tracking, true);
  assert.equal(state.status, null);
});
