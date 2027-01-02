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
  // Its "clean" is not used: the screen's note stays (see the Session B test below).
  assert.deepEqual(resolveWadaRisk({ screen, model: "clean" }), { risk: "clean", modelUsed: false });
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

// 2027-01-02 Session B. The founder settled "Awaiting founder" #11: an AI read
// never calls a product clean. With `modelUsed: true` on a model "clean", the
// route replaced the screen's note ("… always confirm the specific lot/batch")
// with the model's and tagged it "(AI-assisted)" under a CLEAN badge: the AI's
// read, calling it clean. A model "clean" is never used, whatever it agrees with.
test("a model's clean is never used, even when the stored risk is clean", () => {
  const certified = checkWadaSubstance("Whey isolate, Informed Sport");
  assert.deepEqual(resolveWadaRisk({ screen: certified, model: "clean" }), { risk: "clean", modelUsed: false });
  assert.deepEqual(resolveWadaRisk({ screen: certified, model: " CLEAN " }), { risk: "clean", modelUsed: false });
  const unknown = checkWadaSubstance("Zenith Focus Blend");
  assert.deepEqual(resolveWadaRisk({ screen: unknown, stated: "clean", model: "clean" }), { risk: "clean", modelUsed: false });
});

// A model that raises the risk in another spelling ("high-risk", "High Risk")
// was dropped, so the stored risk stayed below the model's read.
test("a model's raise is read in hyphen or space spelling", () => {
  const unknown = checkWadaSubstance("Zenith Focus Blend");
  for (const model of ["high-risk", "High Risk", "HIGH_RISK", "high  risk"]) {
    assert.deepEqual(resolveWadaRisk({ screen: unknown, model }), { risk: "high_risk", modelUsed: true }, model);
  }
  // Still only the enum: a spelling that isn't one of the five is ignored.
  assert.equal(resolveWadaRisk({ screen: unknown, model: "high-risk!" }).modelUsed, false);
});
