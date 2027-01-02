/**
 * The WADA check's stored risk (2027-01-02, `resolveWadaRisk`). The screen
 * decides; the model may raise the risk, never lower it, and never call a
 * product clean; an unchecked string from the model is ignored.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWadaSubstance, isWadaRisk, resolveWadaRisk } from "../shared/wada-prohibited";

test("a high-risk ingredient the screen found stays high risk when the model says clean", () => {
  const screen = checkWadaSubstance("Yohimbine fat burner");
  assert.equal(screen.risk, "high_risk");
  assert.equal(screen.definitive, false);
  assert.deepEqual(resolveWadaRisk({ screen, model: "clean" }), { risk: "high_risk", modelUsed: false });
  assert.deepEqual(resolveWadaRisk({ screen, model: "caution" }), { risk: "high_risk", modelUsed: false });
  assert.deepEqual(resolveWadaRisk({ screen, model: "prohibited" }), { risk: "prohibited", modelUsed: true });
  // Agreeing keeps its note.
  assert.deepEqual(resolveWadaRisk({ screen, model: "high_risk" }), { risk: "high_risk", modelUsed: true });
});

test("the model can't call an unrecognised product clean", () => {
  const screen = checkWadaSubstance("Zenith Focus Blend");
  assert.equal(screen.risk, "unknown");
  assert.deepEqual(resolveWadaRisk({ screen, model: "clean" }), { risk: "unknown", modelUsed: false });
  assert.deepEqual(resolveWadaRisk({ screen, model: "caution" }), { risk: "caution", modelUsed: true });
  assert.deepEqual(resolveWadaRisk({ screen, model: "unknown" }), { risk: "unknown", modelUsed: true });
});

test("a value outside the enum is ignored", () => {
  const screen = checkWadaSubstance("Zenith Focus Blend");
  for (const model of ["banned", "Prohibited!", "", null, 3, { level: "prohibited" }, "low"]) {
    assert.equal(resolveWadaRisk({ screen, model }).modelUsed, false, String(model));
    assert.equal(resolveWadaRisk({ screen, model }).risk, "unknown", String(model));
  }
  // Case and spacing are read, the value is checked.
  assert.deepEqual(resolveWadaRisk({ screen, model: " High_Risk " }), { risk: "high_risk", modelUsed: true });
  assert.equal(isWadaRisk("high_risk"), true);
  assert.equal(isWadaRisk("banned"), false);
});

test("a certified product stays clean unless the model raises it", () => {
  const screen = checkWadaSubstance("Whey isolate, Informed Sport");
  assert.equal(screen.risk, "clean");
  assert.deepEqual(resolveWadaRisk({ screen, model: "clean" }), { risk: "clean", modelUsed: true });
  assert.deepEqual(resolveWadaRisk({ screen, model: "caution" }), { risk: "caution", modelUsed: true });
});

test("her own value can raise a risk, or mark her product clean when the screen found nothing", () => {
  const unknown = checkWadaSubstance("Zenith Focus Blend");
  assert.equal(resolveWadaRisk({ screen: unknown, stated: "clean" }).risk, "clean");
  assert.equal(resolveWadaRisk({ screen: unknown, stated: "clean", model: "caution" }).risk, "caution");
  const high = checkWadaSubstance("Yohimbine fat burner");
  assert.equal(resolveWadaRisk({ screen: high, stated: "clean" }).risk, "high_risk");
  assert.equal(resolveWadaRisk({ screen: high, stated: "prohibited" }).risk, "prohibited");
});

test("a definitive screen is never changed", () => {
  const screen = checkWadaSubstance("Ostarine (MK-2866)");
  assert.equal(screen.definitive, true);
  assert.deepEqual(resolveWadaRisk({ screen, stated: "clean", model: "clean" }), { risk: "prohibited", modelUsed: false });
});
