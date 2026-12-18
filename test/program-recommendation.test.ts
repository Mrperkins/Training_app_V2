import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOG_PROGRAMS } from "../shared/catalog/programs";
import { recommendProgram } from "../shared/catalog/recommend";

const programs = CATALOG_PROGRAMS.map((p, i) => ({ id: i + 1, name: p.name, type: p.type, pathway: p.pathway, daysPerWeek: p.daysPerWeek }));

test("dumbbell-and-bench athlete building muscle gets the home dumbbell plan, not a barbell split", () => {
  const p = recommendProgram(programs, { goalType: "gain_muscle", pathway: "hypertrophy", daysPerWeek: 4, equipment: ["Dumbbells", "Bench", "Pull-up Bar"] });
  assert.equal(p?.type, "home_dumbbell");
});

test("bodyweight-only athlete gets the bodyweight plan", () => {
  const p = recommendProgram(programs, { goalType: "lose_fat", pathway: "fatLoss", daysPerWeek: 3, equipment: ["Just Bodyweight"] });
  assert.equal(p?.type, "bodyweight");
});

test("kettlebell-only athlete gets the kettlebell plan", () => {
  const p = recommendProgram(programs, { goalType: "maintain", daysPerWeek: 3, equipment: ["Kettlebells"] });
  assert.equal(p?.type, "kettlebell");
});

test("full-gym athletes still get gym programs that match their schedule", () => {
  const muscle4 = recommendProgram(programs, { goalType: "gain_muscle", pathway: "hypertrophy", daysPerWeek: 4, equipment: ["Full Gym"] });
  assert.ok(["fundamentals_upper_lower", "powerbuilding", "glute_focus"].includes(muscle4!.type), muscle4!.type);
  const fat3 = recommendProgram(programs, { goalType: "lose_fat", daysPerWeek: 3, equipment: ["Full Gym"] });
  assert.equal(fat3?.daysPerWeek, 3);
  assert.notEqual(fat3?.type, "bodyweight");
});

test("unknown equipment never filters everything out", () => {
  assert.ok(recommendProgram(programs, { goalType: "recomp" }));
  assert.ok(recommendProgram(programs.filter(p => p.type === "ppl"), { goalType: "lose_fat", equipment: ["Just Bodyweight"] }));
});

// ── P3: the canonical goal ranks the templates (2026-12-18) ──────────────
// Onboarding stores "Get stronger" and "Athletic performance" as goalType
// gain_muscle + pathway hypertrophy, so ranking by goalType gave a strength
// athlete Fundamentals Upper/Lower and an athlete a bodybuilding plan.
const GYM4 = { pathway: "hypertrophy", daysPerWeek: 4, equipment: ["Full Gym"] } as const;

test("a strength athlete (stored as gain_muscle) gets the strength template, not the hypertrophy split", () => {
  const p = recommendProgram(programs, { ...GYM4, trainingGoal: "maximal_strength", goalType: "gain_muscle" });
  assert.equal(p?.type, "powerbuilding");
  // The legacy fields alone still mean hypertrophy, as before.
  assert.equal(recommendProgram(programs, { ...GYM4, goalType: "gain_muscle" })?.type, "fundamentals_upper_lower");
});

test("athletic performance and power get the athletic template; endurance gets conditioning", () => {
  assert.equal(recommendProgram(programs, { ...GYM4, trainingGoal: "athletic_performance", goalType: "gain_muscle" })?.type, "athletic");
  assert.equal(recommendProgram(programs, { ...GYM4, trainingGoal: "power" })?.type, "athletic");
  assert.equal(recommendProgram(programs, { ...GYM4, pathway: null, trainingGoal: "endurance", goalType: "maintain" })?.type, "metcon");
});

test("return to activity gets no template — and a clinical pathway outranks a stored goal", () => {
  assert.equal(recommendProgram(programs, { ...GYM4, trainingGoal: "return_to_activity" }), null);
  for (const pathway of ["rehab", "postpartum", "intrapartum"]) {
    assert.equal(recommendProgram(programs, { ...GYM4, pathway, goalType: "maintain" }), null, pathway);
    assert.equal(recommendProgram(programs, { ...GYM4, pathway, trainingGoal: "power" }), null, `${pathway} + stored power`);
  }
});

test("every other goal gets a template it can run, and the goals don't collapse onto one plan", () => {
  const goals = ["maximal_strength", "hypertrophy", "athletic_performance", "power", "endurance", "fat_loss", "recomp", "general_fitness", "healthspan"];
  const picks = goals.map(g => recommendProgram(programs, { trainingGoal: g, daysPerWeek: 4, equipment: ["Full Gym"] })?.type);
  picks.forEach((t, i) => assert.ok(t, goals[i]));
  assert.ok(new Set(picks).size >= 5, picks.join(","));
  // Kit is still a hard filter: a dumbbell-only strength athlete isn't sent to the barbell plan.
  assert.equal(recommendProgram(programs, { trainingGoal: "maximal_strength", daysPerWeek: 3, equipment: ["Dumbbells", "Bench"] })?.type, "home_dumbbell");
});
