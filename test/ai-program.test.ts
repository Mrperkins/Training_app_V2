/**
 * The AI Program Builder's program is checked against her goal and limits
 * before it is shown or saved (P3, Session A 2026-12-22). On `main` the
 * model's JSON was returned and stored as parsed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { aiProgramGoalBlock, checkAiProgram, maxRpeFor } from "../shared/ai-program";

const ex = (name: string, more: Record<string, unknown> = {}) => ({
  name, muscleGroup: "Quads", equipment: "Barbell", sets: 3, reps: "5", rpe: 8, restTime: "120s", notes: "", ...more,
});

test("return to activity: impact work is removed, RPE capped at 7, low reps raised into 8-15", () => {
  const { program, adjustments } = checkAiProgram({
    programName: "Rebuild", workouts: [
      { dayNumber: 1, dayLabel: "Lower", exercises: [ex("Box Jump", { equipment: "Bodyweight" }), ex("Goblet Squat", { equipment: "Dumbbell", reps: "3-5", rpe: 9 }), ex("Burpee", { equipment: "Bodyweight" })] },
    ],
  }, { goal: "return_to_activity", tolerance: true, injuries: [] });
  assert.ok(program);
  assert.deepEqual(program.workouts[0].exercises.map(e => e.name), ["Goblet Squat"]);
  const gs = program.workouts[0].exercises[0];
  assert.equal(gs.rpe, 7);
  assert.equal(gs.reps, "8-15");
  assert.equal(program.type, "return_to_activity");
  assert.ok(adjustments.some(a => a.startsWith("Removed Box Jump: jumps and impact work aren't part of return to activity")));
  assert.ok(adjustments.some(a => a.startsWith("Removed Burpee")));
  assert.ok(adjustments.some(a => a.includes("RPE 7") && a.includes("3 reps in reserve")));
  assert.ok(adjustments.some(a => a.startsWith("Reps raised to 8-15 on 1 exercise")));
});

test("her profile's tolerance holds even if the program goal is not tolerance-based", () => {
  const { program } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Jump Squat"), ex("Back Squat", { reps: "3" })] }] },
    { goal: "power", tolerance: true, injuries: [] });
  assert.deepEqual(program!.workouts[0].exercises.map(e => [e.name, e.reps, e.rpe]), [["Back Squat", "8-15", 7]]);
});

test("a strength program keeps heavy low-rep work and RPE up to 9; RPE 10 is capped", () => {
  const { program, adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Back Squat", { reps: "3", rpe: 10 }), ex("Box Jump", { equipment: "Bodyweight" })] }] },
    { goal: "maximal_strength", tolerance: false, injuries: [] });
  const [sq, bj] = program!.workouts[0].exercises;
  assert.equal(sq.reps, "3");
  assert.equal(sq.rpe, 9);
  assert.equal(bj.name, "Box Jump");
  assert.equal(maxRpeFor("maximal_strength"), 9);
  assert.equal(maxRpeFor("hypertrophy"), 10);
  assert.ok(adjustments.some(a => a.includes("RPE 9") && a.includes("maximal strength")));
});

test("injury rules remove the moves that load her injury, with the reason", () => {
  const { program, adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Walking Lunge", { equipment: "Dumbbell" }), ex("Leg Press", { equipment: "Machine" })] }] },
    { goal: "hypertrophy", tolerance: false, injuries: ["Knees"] });
  assert.deepEqual(program!.workouts[0].exercises.map(e => e.name), ["Leg Press"]);
  assert.ok(adjustments.includes("Removed Walking Lunge: it loads your knees, which you told us about."));
});

test("equipment she didn't pick is removed; bodyweight is always available", () => {
  const { program, adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Back Squat"), ex("Push-up", { equipment: "Bodyweight" }), ex("Dumbbell Row", { equipment: "dumbbell" })] }] },
    { goal: "general_fitness", tolerance: false, injuries: [], equipment: ["Dumbbell"] });
  assert.deepEqual(program!.workouts[0].exercises.map(e => [e.name, e.equipment]), [["Push-up", "Bodyweight"], ["Dumbbell Row", "Dumbbell"]]);
  assert.ok(adjustments.includes("Removed Back Squat: it needs a barbell, which you didn't pick."));
});

test("malformed model JSON is coerced: sets, reps, RPE, days, text", () => {
  const days = Array.from({ length: 9 }, (_, i) => ({ dayNumber: 1, dayLabel: `D${i}`, exercises: [ex("Bench Press", { sets: "lots", reps: 8, rpe: "11", muscleGroup: "Pecs", equipment: "Smith" })] }));
  const { program, adjustments } = checkAiProgram({ programName: 42, totalWeeks: "40", workouts: days, cardioSessions: "none" },
    { goal: "hypertrophy", tolerance: false, injuries: [], daysPerWeek: 3 });
  assert.ok(program);
  assert.equal(program.workouts.length, 3);
  assert.deepEqual(program.workouts.map(w => w.dayNumber), [1, 2, 3]);
  const b = program.workouts[0].exercises[0];
  assert.equal(b.sets, 3);
  assert.equal(b.reps, "8");
  assert.equal(b.rpe, 10);
  assert.equal(b.muscleGroup, "Full Body");
  assert.equal(b.equipment, "Smith");
  assert.equal(program.programName, "42");
  assert.equal(program.totalWeeks, 16);
  assert.deepEqual(program.cardioSessions, []);
  assert.ok(adjustments[0].includes("9 training days; you asked for 3"));
});

test("sets above 8 are capped; a day emptied by the limits is dropped; nothing usable is refused", () => {
  const r = checkAiProgram({ workouts: [
    { dayLabel: "Plyo", exercises: [ex("Box Jump"), ex("Tuck Jump")] },
    { dayLabel: "Lower", exercises: [ex("Goblet Squat", { equipment: "Dumbbell", sets: 20, reps: "10" })] },
  ] }, { goal: "return_to_activity", tolerance: true, injuries: [] });
  assert.deepEqual(r.program!.workouts.map(w => [w.dayNumber, w.dayLabel]), [[1, "Lower"]]);
  assert.equal(r.program!.workouts[0].exercises[0].sets, 8);
  assert.ok(r.adjustments.some(a => a.startsWith("1 day had nothing left")));

  const none = checkAiProgram({ workouts: [{ dayLabel: "Plyo", exercises: [ex("Box Jump")] }] }, { goal: "return_to_activity", tolerance: true, injuries: [] });
  assert.equal(none.program, null);
  assert.equal(none.error, "no_usable_days");
  assert.equal(checkAiProgram("nope", { goal: "hypertrophy", tolerance: false, injuries: [] }).error, "not_an_object");
});

test("timed work is not treated as low reps; the check is idempotent", () => {
  const input = { workouts: [{ dayLabel: "Core", exercises: [ex("Plank", { equipment: "Bodyweight", reps: "30s", rpe: 6 }), ex("Side Plank", { equipment: "Bodyweight", reps: "3 x 20s/side" })] }] };
  const limits = { goal: "return_to_activity" as const, tolerance: true, injuries: [] };
  const once = checkAiProgram(input, limits);
  assert.deepEqual(once.program!.workouts[0].exercises.map(e => e.reps), ["30s", "3 x 20s/side"]);
  const twice = checkAiProgram(once.program, limits);
  assert.deepEqual(twice.program, once.program);
  assert.deepEqual(twice.adjustments, []);
});

test("goal block: her goal's reps, rest and effort; secondary dose from planForGoals; tolerance limits", () => {
  const s = aiProgramGoalBlock({ goal: "maximal_strength", tolerance: false, secondary: "endurance", daysPerWeek: 4, athleteGoalLine: "Maximal strength; secondary: endurance" });
  assert.match(s, /PROGRAM GOAL: Maximal strength/);
  assert.match(s, /Main lifts: 1-6 reps; accessories 6-12 reps/);
  assert.match(s, /never above RPE 9/);
  assert.match(s, /Rest on main lifts: 180–300 s/);
  assert.match(s, /Secondary goal: endurance at a maintenance dose/);
  assert.match(s, /concurrent-training interference/);

  const r = aiProgramGoalBlock({ goal: "return_to_activity", tolerance: true, daysPerWeek: 3, athleteGoalLine: "Return to activity (set by the postpartum pathway…)" });
  assert.match(r, /no jumps, bounds, burpees/);
  assert.match(r, /no sets below 8 reps; RPE 7 at most/);
  assert.doesNotMatch(r, /Secondary goal/);
});

test("Codex #73: every builder equipment option is judged (Pull-up Bar, Bench)", () => {
  const { program, adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [
    ex("Pull-up", { equipment: "Pull-up Bar" }), ex("Bench Dip", { equipment: "bench" }), ex("Push-up", { equipment: "Bodyweight" }),
  ] }] }, { goal: "general_fitness", tolerance: false, injuries: [], equipment: ["Bodyweight"] });
  assert.deepEqual(program!.workouts[0].exercises.map(e => e.name), ["Push-up"]);
  assert.ok(adjustments.includes("Removed Pull-up: it needs a pull-up bar, which you didn't pick."));
  assert.ok(adjustments.includes("Removed Bench Dip: it needs a bench, which you didn't pick."));
});

test("Codex #73: a tempo note doesn't hide a low rep count; real timed work is left alone", () => {
  const limits = { goal: "return_to_activity" as const, tolerance: true, injuries: [] };
  const reps = (r: string) => checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Goblet Squat", { reps: r })] }] }, limits).program!.workouts[0].exercises[0].reps;
  assert.equal(reps("3 reps, 3s down"), "8-15");
  assert.equal(reps("3s down, 4-6 reps"), "8-15");
  assert.equal(reps("5 (3s pause)"), "8-15");
  assert.equal(reps("10 reps, 3s down"), "10 reps, 3s down");
  assert.equal(reps("3 x 20s/side"), "3 x 20s/side");
  assert.equal(reps("2 min"), "2 min");
  assert.equal(reps("400m"), "400m");
  assert.equal(reps("30 sec"), "30 sec");
  assert.equal(reps("12/side"), "12/side");
});

// ─── Session B, 2026-12-22: names outside the catalog ──────────────────
// On `main` `cffd66f` every name below passed her limits: a model-written
// name was judged only by /jump|bound|hop\b|plyo/, and the skill cap that the
// catalog generator applies to a tolerance-based athlete was never applied.

const keptNames = (names: string[], limits: Parameters<typeof checkAiProgram>[1], equipment = "Bodyweight") =>
  names.filter(n => checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex(n, { equipment, reps: "10", rpe: 6 }), ex("Glute Bridge", { equipment: "Bodyweight", reps: "10", rpe: 6 })] }] }, limits)
    .program!.workouts[0].exercises.some(e => e.name === n));

test("Session B: return to activity removes impact work by any name (hops, pogos, depth drops, sprints on foot)", () => {
  const limits = { goal: "return_to_activity" as const, tolerance: true, injuries: [] };
  const impact = ["Lateral Hops", "Pogo Hops", "Pogos", "Single-Leg Hops", "Depth Drop", "Clap Push-Up", "Double Unders", "Skipping", "A-Skips", "Hill Sprints", "Sprint"];
  assert.deepEqual(keptNames(impact, limits), []);
  const { adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Lateral Hops", { equipment: "Bodyweight" }), ex("Glute Bridge", { equipment: "Bodyweight" })] }] }, limits);
  assert.ok(adjustments.includes("Removed Lateral Hops: jumps and impact work aren't part of return to activity."));
  // A sprint on a machine isn't impact; ordinary rehab moves stay.
  assert.deepEqual(keptNames(["Bike Sprint", "Rower Sprint", "Glute Bridge", "Goblet Squat", "Dumbbell Row", "Bird Dog", "Clamshell", "Step-Up", "Cable Pull-Through", "Sit-Up", "Kettlebell Deadlift"], limits),
    ["Bike Sprint", "Rower Sprint", "Glute Bridge", "Goblet Squat", "Dumbbell Row", "Bird Dog", "Clamshell", "Step-Up", "Cable Pull-Through", "Sit-Up", "Kettlebell Deadlift"]);
});

test("Session B: return to activity removes high-skill lifts, the catalog generator's skill cap", () => {
  const limits = { goal: "return_to_activity" as const, tolerance: true, injuries: [] };
  assert.deepEqual(keptNames(["Front Squat", "Power Clean", "Hang Power Clean", "Barbell Snatch", "Clean and Jerk", "Kettlebell Snatch", "Muscle-Up", "Pistol Squat", "Nordic Ham Curl", "Turkish Get-Up"], limits, "Barbell"), []);
  const { adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Front Squat"), ex("Glute Bridge", { equipment: "Bodyweight" })] }] }, limits);
  assert.ok(adjustments.includes("Removed Front Squat: high-skill lifts aren't part of return to activity."));
  // Not a tolerance-based athlete: high-skill lifts stay.
  assert.deepEqual(keptNames(["Front Squat", "Barbell Snatch"], { goal: "power", tolerance: false, injuries: [] }, "Barbell"), ["Front Squat", "Barbell Snatch"]);
});

test("Session B: a Lower Back athlete loses barbell hinges by any name, keeps other implements", () => {
  const limits = { goal: "hypertrophy" as const, tolerance: false, injuries: ["Lower Back"] };
  assert.deepEqual(keptNames(["Barbell RDL", "RDL", "Conventional Deadlift", "Sumo Deadlift", "Stiff-Leg Deadlift", "Deficit Deadlift", "Rack Pull", "Barbell Bent-Over Row", "Bent-Over Barbell Row"], limits, "Barbell"), []);
  // No equipment given: a deadlift is a barbell deadlift.
  assert.deepEqual(keptNames(["Sumo Deadlift"], limits, ""), []);
  assert.deepEqual(keptNames(["Trap Bar Deadlift", "Hex Bar Deadlift", "Dumbbell RDL", "DB RDL", "Single-Leg RDL", "Barbell Hip Thrust"], limits, "Barbell"),
    ["Trap Bar Deadlift", "Hex Bar Deadlift", "Dumbbell RDL", "DB RDL", "Single-Leg RDL", "Barbell Hip Thrust"]);
  const { adjustments } = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Sumo Deadlift"), ex("Glute Bridge", { equipment: "Bodyweight" })] }] }, limits);
  assert.ok(adjustments.includes("Removed Sumo Deadlift: it loads your lower back, which you told us about."));
});

test("Session B: Knees, Ankles and Shoulders rules see model-written names", () => {
  const knees = { goal: "hypertrophy" as const, tolerance: false, injuries: ["Knees"] };
  assert.deepEqual(keptNames(["Lateral Hops", "Pogo Hops", "Depth Drop"], knees), []);
  const ankles = { goal: "hypertrophy" as const, tolerance: false, injuries: ["Ankles"] };
  assert.deepEqual(keptNames(["Lateral Hops", "Pogo Hops", "Depth Drop"], ankles), []);
  const shoulders = { goal: "hypertrophy" as const, tolerance: false, injuries: ["Shoulders"] };
  assert.deepEqual(keptNames(["OHP", "Strict Press", "Z Press", "Handstand Push-Up"], shoulders, "Barbell"), []);
  assert.deepEqual(keptNames(["Landmine Press", "Standing Arnold Dumbbell Press"], shoulders, "Dumbbell"), ["Landmine Press", "Standing Arnold Dumbbell Press"]);
});

test("Session B: a cardio session on foot sprints or jumps is removed for return to activity; a bike session stays", () => {
  const { program, adjustments } = checkAiProgram({
    workouts: [{ dayLabel: "A", exercises: [ex("Glute Bridge", { equipment: "Bodyweight", reps: "10", rpe: 6 })] }],
    cardioSessions: [
      { dayLabel: "Tue", type: "VO2", modality: "Hill Sprints", durationMin: 20 },
      { dayLabel: "Thu", type: "Z2", modality: "Jump Rope", durationMin: 15 },
      { dayLabel: "Sat", type: "Z2", modality: "Stationary Bike", durationMin: 30 },
    ],
  }, { goal: "return_to_activity", tolerance: true, injuries: [] });
  assert.deepEqual(program!.cardioSessions.map(c => c.modality), ["Stationary Bike"]);
  assert.ok(adjustments.includes("Removed the Hill Sprints cardio session: jumps and impact work aren't part of return to activity."));
  // Not tolerance-based, no injuries: sprints stay.
  const fit = checkAiProgram({ workouts: [{ dayLabel: "A", exercises: [ex("Back Squat")] }], cardioSessions: [{ dayLabel: "Tue", type: "VO2", modality: "Hill Sprints", durationMin: 20 }] },
    { goal: "athletic_performance", tolerance: false, injuries: [] });
  assert.equal(fit.program!.cardioSessions.length, 1);
});

test("Codex #74: reading a name as its catalog wording never drops a rule its own wording meets", () => {
  // "Handstand Push-Up" reads as an overhead press for Shoulders, and is still a push-up for Wrists;
  // an aside in brackets still counts.
  assert.deepEqual(keptNames(["Handstand Push-Up"], { goal: "hypertrophy", tolerance: false, injuries: ["Wrists"] }), []);
  assert.deepEqual(keptNames(["Dumbbell Press (Behind-the-Neck)"], { goal: "hypertrophy", tolerance: false, injuries: ["Shoulders"] }, "Dumbbell"), []);
  assert.deepEqual(keptNames(["Barbell RDL (snatch-grip)"], { goal: "hypertrophy", tolerance: false, injuries: ["Hamstrings"] }, "Barbell"), []);
});
