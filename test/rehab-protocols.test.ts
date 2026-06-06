// Pure-logic tests for the guided recovery protocol library.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  regionForLocation, REHAB_PROTOCOLS, REGION_LABELS, nextPhase, getPhase,
  REHAB_PHASE_KEYS, UNIVERSAL_RED_FLAGS, SAFETY_DISCLAIMER,
  REGION_MUSCLE_GROUPS, regionAffectsMuscleGroup, rehabPhaseLoadCap,
  type RegionKey,
} from "../shared/rehab-protocols.ts";
import { referralResourcesFor, REFERRAL_RESOURCES } from "../shared/referral-resources.ts";

test("regionForLocation maps both sides + unmapped -> null", () => {
  assert.equal(regionForLocation("knee_left"), "knee");
  assert.equal(regionForLocation("knee_right"), "knee");
  assert.equal(regionForLocation("shoulder_left"), "shoulder");
  assert.equal(regionForLocation("hip_right"), "hip");
  assert.equal(regionForLocation("elbow_left"), "elbow");
  assert.equal(regionForLocation("wrist_hand_right"), "wrist_hand");
  assert.equal(regionForLocation("upper_back"), "upper_back");
  assert.equal(regionForLocation("chest"), null); // intentionally unmapped
});

test("library covers all 9 regions, each fully formed", () => {
  const regions = Object.keys(REHAB_PROTOCOLS) as RegionKey[];
  assert.equal(regions.length, 9);
  for (const r of regions) {
    const p = REHAB_PROTOCOLS[r];
    assert.equal(p.region, r);
    assert.ok(REGION_LABELS[r], `label for ${r}`);
    assert.equal(p.phases.length, 3, `${r} has 3 phases`);
    assert.ok(p.redFlags.length > 0, `${r} has red flags`);
    for (const phase of p.phases) {
      assert.ok(phase.exercises.length > 0, `${r}/${phase.key} has exercises`);
      assert.ok(phase.stretches.length > 0, `${r}/${phase.key} has stretches`);
      assert.ok(phase.progressionCriteria.length > 0, `${r}/${phase.key} has progression`);
    }
    // Phases are in canonical order.
    assert.deepEqual(p.phases.map((x) => x.key), REHAB_PHASE_KEYS);
  }
});

test("phase progression walks acute -> subacute -> return -> null", () => {
  assert.equal(nextPhase("acute"), "subacute");
  assert.equal(nextPhase("subacute"), "return");
  assert.equal(nextPhase("return"), null);
});

test("getPhase returns the requested phase, falls back safely", () => {
  assert.equal(getPhase("knee", "subacute").key, "subacute");
  assert.equal(getPhase("knee", "acute").key, "acute");
});

test("safety content is present", () => {
  assert.ok(SAFETY_DISCLAIMER.length > 40);
  assert.ok(UNIVERSAL_RED_FLAGS.length >= 5);
});

// ── Phase-driven load cap (PT workout actuation) ────────────────────────────
test("rehabPhaseLoadCap: acute most protected, return uncapped", () => {
  assert.equal(rehabPhaseLoadCap("acute"), 0.5);
  assert.equal(rehabPhaseLoadCap("subacute"), 0.7);
  assert.equal(rehabPhaseLoadCap("return"), 1.0);
});

test("regionAffectsMuscleGroup matches the region's loaded patterns", () => {
  assert.equal(regionAffectsMuscleGroup("knee", "Quads"), true);   // case-insensitive
  assert.equal(regionAffectsMuscleGroup("knee", "chest"), false);
  assert.equal(regionAffectsMuscleGroup("lower_back", "back"), true);
  assert.equal(regionAffectsMuscleGroup("shoulder", "shoulders"), true);
  assert.equal(regionAffectsMuscleGroup("knee", null), false);
});

test("every region maps to >=1 muscle group", () => {
  for (const r of Object.keys(REHAB_PROTOCOLS) as RegionKey[]) {
    assert.ok(REGION_MUSCLE_GROUPS[r] && REGION_MUSCLE_GROUPS[r].length > 0, `${r} mapped`);
  }
});

// ── Referral resources ──────────────────────────────────────────────────────
test("referral: red-flag includes urgent care, standard omits it", () => {
  const red = referralResourcesFor("red_flag");
  const std = referralResourcesFor("standard");
  assert.ok(red.some((r) => r.type === "urgent"));
  assert.ok(!std.some((r) => r.type === "urgent"));
  assert.ok(std.some((r) => r.type === "physical_therapist"));
});

test("referral resources all carry an https url + label", () => {
  for (const r of REFERRAL_RESOURCES) {
    assert.match(r.url, /^https:\/\//);
    assert.ok(r.label && r.description);
  }
});
