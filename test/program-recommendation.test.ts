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
