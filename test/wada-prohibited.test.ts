// Tests for the deterministic WADA prohibited-substance screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWadaSubstance, WADA_CLASSES } from "../shared/wada-prohibited.ts";

test("flags anabolic agents (S1) definitively, incl. brand + SARM aliases", () => {
  for (const name of ["Stanozolol", "Winstrol Depot", "Ostarine MK-2866", "LGD-4033 Ligandrol", "Clenbuterol"]) {
    const r = checkWadaSubstance(name);
    assert.equal(r.risk, "prohibited", `${name} prohibited`);
    assert.equal(r.classCode, "S1");
    assert.equal(r.definitive, true);
    assert.equal(r.scope, "always");
  }
});

test("flags in-competition stimulants (S6) with correct scope", () => {
  const r = checkWadaSubstance("Pre-workout with 1,3-dimethylamylamine (DMAA)");
  assert.equal(r.risk, "prohibited");
  assert.equal(r.classCode, "S6");
  assert.equal(r.scope, "in_competition");
  assert.equal(r.definitive, true);
});

test("flags peptide hormones (S2)", () => {
  assert.equal(checkWadaSubstance("EPO").classCode, "S2");
  assert.equal(checkWadaSubstance("somatropin growth hormone").classCode, "S2");
});

test("high-risk contamination ingredients are warned but not definitive", () => {
  const r = checkWadaSubstance("Test booster (proprietary blend, yohimbine)");
  assert.equal(r.risk, "high_risk");
  assert.equal(r.definitive, false); // let the LLM add nuance
});

test("third-party certification reads as clean", () => {
  const r = checkWadaSubstance("Whey Protein — NSF Certified for Sport");
  assert.equal(r.risk, "clean");
});

test("unrecognised names are 'unknown' (NOT auto-permitted) and non-definitive", () => {
  const r = checkWadaSubstance("Generic Multivitamin 5000");
  assert.equal(r.risk, "unknown");
  assert.equal(r.definitive, false); // falls through to the LLM fallback
});

test("class table integrity: codes, scope, non-empty substance lists", () => {
  for (const c of WADA_CLASSES) {
    assert.match(c.code, /^[SMP]\d/);
    assert.ok(c.substances.length > 0);
    assert.ok(c.scope === "always" || c.scope === "in_competition");
    // substances are normalised lowercase for substring matching
    for (const s of c.substances) assert.equal(s, s.toLowerCase());
  }
});
