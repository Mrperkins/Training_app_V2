import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_CATALOG, CATALOG_BY_NAME } from "../shared/catalog/exercises";
import { CATALOG_PROGRAMS, PROGRAM_META } from "../shared/catalog/programs";
import { EQUIPMENT_TOKENS, FULL_GYM, labelsFromTokens, tokensFromLabels, hasEquipment } from "../shared/equipment";
import {
  generateQuickWorkout, quickAlternatives, QUICK_DURATIONS, QUICK_FOCUSES, QUICK_GOALS,
} from "../shared/quick-workout";

test("catalog names are unique and every exercise uses known equipment tokens", () => {
  const names = EXERCISE_CATALOG.map(e => e.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  assert.ok(EXERCISE_CATALOG.length >= 200, `catalog has ${EXERCISE_CATALOG.length} exercises`);
  for (const e of EXERCISE_CATALOG) {
    for (const n of e.needs) assert.ok((EQUIPMENT_TOKENS as readonly string[]).includes(n), `${e.name} needs unknown token ${n}`);
  }
});

test("every catalog program only references catalog exercises and has metadata", () => {
  for (const p of CATALOG_PROGRAMS) {
    assert.ok(PROGRAM_META[p.type], `missing meta for ${p.type}`);
    const days = new Set<number>();
    for (const phase of p.phases) {
      assert.ok(phase.startWeek >= 1 && phase.startWeek <= p.totalWeeks);
      for (const w of phase.workouts) {
        days.add(w.dayNumber);
        for (const x of w.exercises) assert.ok(CATALOG_BY_NAME.has(x.name.toLowerCase()), `${p.name}: unknown exercise ${x.name}`);
      }
    }
    assert.equal(days.size, p.daysPerWeek, `${p.name} day count`);
  }
});

test("equipment-specific programs only need what their metadata says", () => {
  for (const type of ["home_dumbbell", "bodyweight", "kettlebell"]) {
    const program = CATALOG_PROGRAMS.find(p => p.type === type)!;
    const kit = new Set<string>(PROGRAM_META[type].needs);
    // Negative pull-ups are an explicit optional progression in the bodyweight plan.
    const optional = new Set(["Negative Pull-Up"]);
    for (const phase of program.phases) for (const w of phase.workouts) for (const x of w.exercises) {
      if (optional.has(x.name)) continue;
      const ex = CATALOG_BY_NAME.get(x.name.toLowerCase())!;
      assert.ok(hasEquipment(kit, ex.needs), `${program.name}: ${x.name} needs ${ex.needs.join(",")}`);
    }
  }
});

test("quick workouts only use available equipment, never repeat, and respect the time budget", () => {
  const kits: string[][] = [[], ["dumbbells", "bench"], ["kettlebell"], ["bands"], FULL_GYM];
  let seed = 1;
  for (const equipment of kits) for (const focus of QUICK_FOCUSES) for (const goal of QUICK_GOALS) for (const minutes of QUICK_DURATIONS) {
    const plan = generateQuickWorkout({ minutes, focus, goal, equipment, seed: seed++ });
    const available = new Set(["bodyweight", ...equipment]);
    assert.ok(plan.exercises.length >= 2, `${focus}/${goal}/${minutes} with [${equipment}] gave ${plan.exercises.length}`);
    assert.equal(new Set(plan.exercises.map(e => e.name)).size, plan.exercises.length, "no duplicates");
    for (const e of plan.exercises) {
      const ex = CATALOG_BY_NAME.get(e.name.toLowerCase())!;
      assert.ok(hasEquipment(available, ex.needs), `${e.name} needs ${ex.needs} but kit is ${[...available]}`);
      assert.ok(e.sets >= 1 && e.sets <= 10);
    }
    assert.ok(plan.estimatedMinutes <= minutes * 1.15 + 1, `${plan.name} est ${plan.estimatedMinutes} > ${minutes}`);
  }
});

test("knee injuries keep jumping out of quick workouts", () => {
  for (let seed = 1; seed < 40; seed++) {
    const plan = generateQuickWorkout({ minutes: 30, focus: "lower", goal: "fatLoss", equipment: [], injuries: ["Knees"], seed });
    for (const e of plan.exercises) assert.ok(!/jump|burpee|skater|pistol/i.test(e.name), `${e.name} for knees`);
  }
});

test("swap alternatives share the movement pattern and fit the kit", () => {
  const input = { minutes: 30, focus: "full" as const, goal: "hypertrophy" as const, equipment: ["dumbbells", "bench"], seed: 3 };
  const alts = quickAlternatives("Dumbbell Bench Press", input);
  assert.ok(alts.length > 0);
  for (const a of alts) {
    const ex = CATALOG_BY_NAME.get(a.toLowerCase())!;
    assert.equal(ex.pattern, "h_push");
    assert.ok(hasEquipment(new Set(["bodyweight", "dumbbells", "bench"]), ex.needs));
  }
});

test("onboarding labels and tokens round-trip", () => {
  assert.deepEqual(labelsFromTokens(tokensFromLabels(["Dumbbells", "Bench", "Pull-up Bar"])).sort(), ["Bench", "Dumbbells", "Pull-up Bar"]);
  assert.deepEqual(labelsFromTokens(FULL_GYM), ["Full Gym"]);
  assert.ok(tokensFromLabels(["Home Gym"]).includes("rack"));
  assert.deepEqual(labelsFromTokens(["bodyweight"]), ["Just Bodyweight"]);
});
