import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_CATALOG, CATALOG_BY_NAME } from "../shared/catalog/exercises";
import { CATALOG_PROGRAMS, PROGRAM_META } from "../shared/catalog/programs";
import { EQUIPMENT_TOKENS, FULL_GYM, labelsFromTokens, tokensFromLabels, hasEquipment } from "../shared/equipment";
import {
  generateQuickWorkout, quickAlternatives, QUICK_DURATIONS, QUICK_FOCUSES, QUICK_GOALS,
} from "../shared/quick-workout";
import * as quickWorkout from "../shared/quick-workout";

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

// ─── P3: the goal profile drives the quick workout (2026-12-15) ─────────
// On `main` the screen picked one of four generic goals from the legacy
// pathway: an athlete returning from injury (pathway "general") got heavy
// 5-rep barbell primaries, and endurance, power and healthspan athletes got
// the same strength session.
import { quickGoalFor, quickExerciseFor } from "../shared/quick-workout";
import { GOAL_PROFILES, TRAINING_GOAL_KEYS, type TrainingGoalKey } from "../shared/training-goals";

const forGoal = (g: TrainingGoalKey, extra: Partial<Parameters<typeof generateQuickWorkout>[0]> = {}) =>
  generateQuickWorkout({ minutes: 30, focus: "full", goal: quickGoalFor(g), trainingGoal: g, equipment: FULL_GYM, seed: 7, ...extra });

test("every goal maps to a dosing family and names the session after itself", () => {
  for (const g of TRAINING_GOAL_KEYS) {
    assert.ok((QUICK_GOALS as readonly string[]).includes(quickGoalFor(g)));
    assert.match(forGoal(g).name, new RegExp(GOAL_PROFILES[g].label));
  }
});

test("goal-driven sessions keep every invariant: kit, no repeats, time budget", () => {
  const kits: string[][] = [[], ["dumbbells", "bench"], ["kettlebell"], FULL_GYM];
  let seed = 1;
  for (const g of TRAINING_GOAL_KEYS) for (const equipment of kits) for (const focus of QUICK_FOCUSES) for (const minutes of [10, 20, 30, 45, 60]) {
    const plan = generateQuickWorkout({ minutes, focus, goal: quickGoalFor(g), trainingGoal: g, equipment, seed: seed++ });
    const available = new Set(["bodyweight", ...equipment]);
    assert.ok(plan.exercises.length >= 2, `${g}/${focus}/${minutes}`);
    assert.equal(new Set(plan.exercises.map(e => e.name)).size, plan.exercises.length);
    for (const e of plan.exercises) assert.ok(hasEquipment(available, CATALOG_BY_NAME.get(e.name.toLowerCase())!.needs), e.name);
    assert.ok(plan.estimatedMinutes <= minutes * 1.15 + 1, `${plan.name} est ${plan.estimatedMinutes} > ${minutes}`);
  }
});

test("return to activity: no jumps, no high-skill lifts, its own reps and a reps-in-reserve cue", () => {
  for (let seed = 1; seed < 40; seed++) for (const focus of ["full", "lower", "conditioning"] as const) {
    const plan = forGoal("return_to_activity", { focus, seed });
    for (const e of plan.exercises) {
      const ex = CATALOG_BY_NAME.get(e.name.toLowerCase())!;
      assert.notEqual(ex.pattern, "plyo", `${e.name} (seed ${seed}, ${focus})`);
      assert.ok(ex.skill <= 2, `${e.name} skill ${ex.skill}`);
    }
  }
  const plan = forGoal("return_to_activity");
  const loaded = plan.exercises.filter(e => !CATALOG_BY_NAME.get(e.name.toLowerCase())!.needs.every(n => n === "bodyweight") && /^\d/.test(e.reps) && !/s$|m$/.test(e.reps));
  assert.ok(loaded.length > 0);
  // On main (goal "strength"): "5" on the primaries.
  for (const e of loaded) assert.match(e.reps, /^8-15/, `${e.name} ${e.reps}`);
  for (const e of loaded) assert.match(e.notes, /Leave 3–5 reps in reserve/);
  assert.match(plan.summary, /Built for return to activity/);
});

test("power and sport goals open with a jump; endurance and healthspan keep conditioning; endurance runs as a circuit", () => {
  for (const g of ["power", "athletic_performance"] as const) {
    assert.equal(forGoal(g).exercises[0].pattern, "plyo", g);
    // Knees rule out jumps: no lead jump, and the session still builds.
    const knees = forGoal(g, { injuries: ["Knees"] });
    assert.ok(knees.exercises.every(e => e.pattern !== "plyo"));
    assert.ok(knees.exercises.length >= 2);
  }
  for (const g of ["endurance", "healthspan"] as const) {
    assert.ok(forGoal(g, { minutes: 20 }).exercises.some(e => e.pattern === "conditioning"), g);
  }
  assert.equal(forGoal("endurance").format, "circuit");
  assert.equal(forGoal("maximal_strength").format, "straight");
});

test("the goal profile sets main-lift reps and rest, never below 3 reps in a quick session", () => {
  const main = (g: TrainingGoalKey) => forGoal(g).exercises.find(e => CATALOG_BY_NAME.get(e.name.toLowerCase())!.needs.some(n => n !== "bodyweight") && !["plyo", "conditioning"].includes(e.pattern ?? ""))!;
  assert.equal(main("maximal_strength").reps, "3-6");
  assert.equal(main("power").reps, "3-5");
  assert.equal(main("hypertrophy").reps, "6-12");
  assert.equal(main("return_to_activity").reps.replace("/side", ""), "8-15");
  assert.equal(main("maximal_strength").restSeconds, 150);
  assert.equal(main("hypertrophy").restSeconds, 90);
  // Distinct goals give distinct sessions, not four relabelled ones.
  const signatures = new Set(TRAINING_GOAL_KEYS.map(g => JSON.stringify(forGoal(g).exercises.map(e => [e.pattern, e.reps, e.restSeconds]))));
  assert.equal(signatures.size, TRAINING_GOAL_KEYS.length);
});

test("a swapped-in exercise is re-dosed for her goal; a chip override keeps the generic dose", () => {
  const input = { minutes: 30, focus: "full" as const, goal: quickGoalFor("return_to_activity"), trainingGoal: "return_to_activity" as const, equipment: FULL_GYM };
  const ex = quickExerciseFor("Romanian Deadlift", input)!;
  assert.equal(ex.reps, "8-15");
  assert.match(ex.notes, /reps in reserve/);
  const chip = quickExerciseFor("Romanian Deadlift", { ...input, goal: "strength", trainingGoal: null })!;
  assert.equal(chip.reps, "6-8");
});

test("return to activity never gets impact work in any focus, and a chip keeps those limits (cold review)", () => {
  const IMPACT = /jump|burpee|skater|bound|hop\b|tuck|high knees/i;
  for (const focus of QUICK_FOCUSES) for (const minutes of [10, 20, 30, 45]) for (let seed = 1; seed < 30; seed++) {
    // Her goal, and a chip picked over it (tolerance comes from her profile).
    for (const input of [
      { goal: quickGoalFor("return_to_activity"), trainingGoal: "return_to_activity" as const },
      { goal: "strength" as const, trainingGoal: null, tolerance: true },
      { goal: "fatLoss" as const, trainingGoal: null, tolerance: true },
    ]) {
      const plan = generateQuickWorkout({ minutes, focus, equipment: FULL_GYM, seed, ...input });
      for (const e of plan.exercises) {
        const ex = CATALOG_BY_NAME.get(e.name.toLowerCase())!;
        assert.ok(!IMPACT.test(e.name) && ex.pattern !== "plyo", `${e.name} (${focus}/${minutes}/${seed}/${input.goal})`);
        assert.ok(ex.skill <= 2, `${e.name} skill ${ex.skill}`);
      }
    }
  }
});

// Session B 2026-12-15: "Have your Head Coach build it (AI)" used the model's
// plan unchecked, so a postpartum athlete got Box Jump and Burpee (proved
// live against a local stand-in model). The model's plan is now checked by
// the same deterministic limits as the catalog generator.
test("a model-written quick plan is checked against her limits", () => {
  const check = (quickWorkout as Record<string, unknown>).quickPlanViolations as
    ((names: string[], input: Record<string, unknown>) => string[]) | undefined;
  assert.equal(typeof check, "function", "quickPlanViolations is exported");
  const plan = ["Box Jump", "Burpee", "Goblet Squat", "Tuck Jumps (made up)", "Dumbbell Row"];
  // Return to activity (also rehab, postpartum, intrapartum): no jumps or impact, catalog or not.
  assert.deepEqual(check!(plan, { tolerance: true }), ["Box Jump", "Burpee", "Tuck Jumps (made up)"]);
  assert.deepEqual(check!(plan, { trainingGoal: "return_to_activity" }), ["Box Jump", "Burpee", "Tuck Jumps (made up)"]);
  // Her injuries: knees rule out jumps and burpees even without tolerance limits.
  assert.deepEqual(check!(plan, { injuries: ["Knees"] }), ["Box Jump", "Burpee", "Tuck Jumps (made up)"]);
  const barbellHinge = EXERCISE_CATALOG.find(e => e.pattern === "hinge" && e.equipment === "barbell");
  assert.ok(barbellHinge, "the catalog has a barbell hinge");
  assert.deepEqual(check!([barbellHinge!.name, "Goblet Squat"], { injuries: ["Lower Back"] }), [barbellHinge!.name]);
  // No limits: the plan stands.
  assert.deepEqual(check!(plan, { trainingGoal: "power" }), []);
  assert.deepEqual(check!(plan, {}), []);
});
