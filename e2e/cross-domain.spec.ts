/**
 * Cross-domain actuation scenarios (master directive §11) against the real
 * backend. These assert that a signal in one domain changes what the
 * athlete is actually prescribed in another — not just a text card.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

const totalSets = (rows: Array<{ sets: number }>) => rows.reduce((s, r) => s + (r.sets ?? 0), 0);

test("Scenario A: a poor-recovery check-in reduces the prescription on the next workout load", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  // Synthesis computed before any recovery data (e.g. the athlete opened Today this morning).
  const before = await json<{ training?: { directive: string } }>(page.request, "/api/daily-synthesis");
  expect(before.training?.directive).toBe("full");
  const baseline = await json<Array<{ sets: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);

  // Rough night: 4h sleep, high stress and soreness, low energy.
  const ci = await page.request.post("/api/daily-check-ins", {
    data: { sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 },
  });
  expect(ci.ok(), await ci.text()).toBeTruthy();

  // The athlete goes straight to the workout — no Today visit in between.
  type Row = { sets: number; exerciseId: number; adjustment: { setsFrom: number; setsTo: number; loadPct: number; role: string } | null; sessionAdjustment?: { directive: string; headline: string; setsBefore: number; setsAfter: number } };
  const after = await json<Row[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const synthesis = await json<{ training: { directive: string; note: string }; headline: string }>(page.request, "/api/daily-synthesis");
  // 4h sleep + maxed stress/soreness + floor mood/energy is a "stop" check-in → deload.
  expect(synthesis.training.directive).toBe("deload");

  // Volume: about a third fewer sets, never below one per exercise, and the
  // session summary accounts for exactly what was removed.
  const summary = after[0].sessionAdjustment!;
  expect(summary.directive).toBe("deload");
  expect(summary.setsBefore).toBe(totalSets(baseline));
  expect(summary.setsAfter).toBe(totalSets(after));
  expect(totalSets(after)).toBe(totalSets(baseline) - Math.round(totalSets(baseline) * 0.34));
  expect(after.every(r => r.sets >= 1)).toBeTruthy();
  for (const r of after) expect(r.adjustment?.loadPct).toBe(70);
  // Main lifts keep at least two working sets.
  for (const r of after.filter(r => r.adjustment?.role === "main")) expect(r.sets).toBeGreaterThanOrEqual(2);

  // Intensity: the load the athlete is told to use is capped too.
  const prog = await json<{ readinessCap: { capPct: number; directive: string } | null }>(page.request, `/api/exercises/${after[0].exerciseId}/progression`);
  expect(prog.readinessCap?.capPct).toBe(0.7);

  // The athlete can see what changed and why.
  await page.goto("/workout");
  const banner = page.getByTestId("banner-session-adjusted");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(`(${summary.setsBefore} → ${summary.setsAfter})`);
  await evidence(page, "scenario-a-deload-banner");
});

test("Scenario C: changing pathway re-targets nutrition and today's plan", async ({ page }) => {
  await athleteWithProgram(page);
  // Establish real targets the way onboarding does.
  const macros = await page.request.post("/api/profile/calculate-macros", {
    data: { sex: "male", age: 32, heightInches: 70, currentWeightLb: 180, activityLevel: "moderately_active", goalType: "gain_muscle" },
  });
  expect(macros.ok(), await macros.text()).toBeTruthy();
  const m = await macros.json();
  await page.request.post("/api/profile", { data: { recommendedCalories: m.calories, recommendedProteinG: m.proteinG, recommendedCarbsG: m.carbsG, recommendedFatG: m.fatG, activityLevel: "moderately_active" } });
  const before = await json<Record<string, unknown>>(page.request, "/api/nutrition/targets");

  const recBefore = (await json<{ recommendedProgramId: number | null }>(page.request, "/api/profile")).recommendedProgramId;
  const change = await page.request.post("/api/profile/change-pathway", { data: { pathway: "fatLoss", reason: "e2e" } });
  expect(change.ok(), await change.text()).toBeTruthy();
  const profile = await json<{ pathway: string; trainingGoal: string | null; recommendedProgramId: number | null }>(page.request, "/api/profile");
  expect(profile.pathway).toBe("fatLoss");
  // Her goal follows the pathway, and the old goal's recommended template is
  // replaced by one for the new goal (2026-12-18; it used to be cleared and
  // never replaced, and trainingGoal stayed hypertrophy).
  expect(profile.trainingGoal).toBe("fat_loss");
  const programs = await json<Array<{ id: number; name: string; pathway: string | null }>>(page.request, "/api/programs");
  const rec = programs.find(p => p.id === profile.recommendedProgramId);
  expect(rec?.id).not.toBe(recBefore);
  expect(rec?.pathway, rec?.name).toBe("fatLoss");
  const after = await json<Record<string, unknown>>(page.request, "/api/nutrition/targets");
  // The fat-loss block (deficit from TDEE) now drives the athlete's target.
  expect((before as { fatLoss: unknown }).fatLoss).toBeNull();
  const fl = (after as { fatLoss: { calories: number } | null }).fatLoss;
  expect(fl?.calories).toBeLessThan((before as { standard: { calories: number } }).standard.calories);
});

test("Scenario B: new knee pain mid-programme is persisted, triaged and reshapes the session", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await json(page.request, "/api/daily-synthesis");
  const baseline = await json<Array<{ id: number; exerciseId: number; sets: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);

  const report = await page.request.post("/api/pain-reports", {
    data: { location: "knee_right", severity: 6, painType: "sharp", aggravators: ["squatting"], onset: "today", notes: "Sharp on the descent" },
  });
  expect(report.status(), await report.text()).toBe(201);
  const row = await report.json() as { id: number; outcome: string; applied: { swapsCreated: number } };
  expect(["reduce_load", "rest", "see_professional"]).toContain(row.outcome);

  // Persisted and visible to the rest of the system.
  const mods = await json<{ avoidMuscleGroups: string[]; reduceLoadMuscleGroups: string[]; sources: Array<{ id: number }> }>(page.request, "/api/pain-modifications/active");
  expect(mods.sources.map(s => s.id)).toContain(row.id);
  expect([...mods.avoidMuscleGroups, ...mods.reduceLoadMuscleGroups].map(m => m.toLowerCase())).toEqual(expect.arrayContaining(["quads"]));

  // Today's plan now accounts for it, and the session is no longer the baseline.
  const synthesis = await json<{ training: { directive: string; note: string }; flags: string[] }>(page.request, "/api/daily-synthesis");
  expect(synthesis.training.directive).not.toBe("full");
  const after = await page.request.get(`/api/program-workouts/${day1.id}/exercises`);
  if (row.outcome === "rest" || row.outcome === "see_professional") {
    expect(after.status()).toBe(423); // forced-rest gate
  } else {
    const rows = await after.json() as Array<{ sets: number }>;
    const swaps = await json<unknown[]>(page.request, `/api/user-programs/${(await json<{ id: number }>(page.request, "/api/active-program")).id}/swaps`);
    expect(totalSets(rows) < totalSets(baseline) || swaps.length > 0).toBeTruthy();
  }
});

test("Goal identity: legacy goal fields re-derive the canonical goal; invalid goals are refused", async ({ page }) => {
  await athleteWithProgram(page);
  expect((await json<{ trainingGoal: string }>(page.request, "/api/profile")).trainingGoal).toBe("hypertrophy");
  // A client that only sends the legacy fields still moves the canonical goal.
  let r = await page.request.post("/api/profile", { data: { goalType: "lose_fat", pathway: "fatLoss" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  expect((await json<{ trainingGoal: string }>(page.request, "/api/profile")).trainingGoal).toBe("fat_loss");
  // Explicit primary + secondary.
  r = await page.request.post("/api/profile", { data: { trainingGoal: "maximal_strength", secondaryGoal: "endurance" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const p = await json<{ trainingGoal: string; secondaryGoal: string | null }>(page.request, "/api/profile");
  expect([p.trainingGoal, p.secondaryGoal]).toEqual(["maximal_strength", "endurance"]);
  // A secondary equal to the primary is dropped; an unknown goal is a 400.
  r = await page.request.post("/api/profile", { data: { secondaryGoal: "maximal_strength" } });
  expect((await json<{ secondaryGoal: string | null }>(page.request, "/api/profile")).secondaryGoal).toBeNull();
  r = await page.request.post("/api/profile", { data: { trainingGoal: "be_huge" } });
  expect(r.status()).toBe(400);
});

// ── Load caps never compound (PR #34 review findings) ─────────────────────

type ProgRow = { id: number; exerciseId: number; sets: number };
type Progression = {
  suggestedWeight: number; uncappedSuggestedWeight?: number; suggestedAction: string; progressionReason: string;
  readinessCap: { capPct: number } | null; painCap: { capPct: number; reductionPct: number } | null;
  loadCap?: { capPct: number; baselineCap: number; skippedCappedSessions: number };
};

/** Logs and finishes one session of `sets` × weight for the first exercise of `day1` via the API. */
async function logSession(page: Page, day1Id: number, row: ProgRow, weight: number) {
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1Id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const { id } = await log.json() as { id: number };
  for (let n = 1; n <= 3; n++) {
    const s = await page.request.post("/api/set-logs", {
      data: { workoutLogId: id, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: n, weight, reps: 10, rpe: 7, completed: true },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
  }
  const fin = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
  expect(fin.ok(), await fin.text()).toBeTruthy();
  return id;
}

test("Load caps: a lighter day is recorded and never becomes the next baseline", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  expect((await json<{ training: { directive: string } }>(page.request, "/api/daily-synthesis")).training.directive).toBe("full");
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const progUrl = `/api/exercises/${squat.exerciseId}/progression?targetRpe=7&targetReps=10`;

  // A normal session: 3 × 10 @ 100 lb, RPE on target → hold 100.
  const normalLog = await logSession(page, day1.id, squat, 100);
  const normalSets = await json<Array<{ loadCapPct: number | null }>>(page.request, `/api/workout-logs/${normalLog}/sets`);
  expect(normalSets.every(s => s.loadCapPct == null)).toBeTruthy();
  const full = await json<Progression>(page.request, progUrl);
  expect(full.suggestedWeight).toBe(100);

  // Bad night → deload (70%).
  const ci = await page.request.post("/api/daily-check-ins", { data: { sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 } });
  expect(ci.ok(), await ci.text()).toBeTruthy();
  const capped = await json<Progression>(page.request, progUrl);
  expect(capped.readinessCap?.capPct).toBe(0.7);
  expect(capped.suggestedWeight).toBe(70);

  // The athlete does the lighter session.
  const lightLog = await logSession(page, day1.id, squat, 70);

  // Still a deload day: 70% of the normal 100, not 70% of the lighter 70 (≈50).
  const again = await json<Progression>(page.request, progUrl);
  expect(again.suggestedWeight).toBe(70);

  // How: the lighter session's sets record the cap, and progression skipped it.
  const lightSets = await json<Array<{ loadCapPct: number | null }>>(page.request, `/api/workout-logs/${lightLog}/sets`);
  expect(lightSets.map(s => s.loadCapPct)).toEqual([0.7, 0.7, 0.7]);
  expect(again.loadCap?.skippedCappedSessions).toBe(1);
  expect(again.uncappedSuggestedWeight).toBe(100);

  // The client can't smuggle a cap value in. (Into an open session on the
  // same deload day: since 2026-12-06 a finished workout refuses new sets.)
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const openLog = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
  expect(openLog.ok(), await openLog.text()).toBeTruthy();
  const { id: openId } = await openLog.json() as { id: number };
  const spoof = await page.request.post("/api/set-logs", {
    data: { workoutLogId: openId, programExerciseId: squat.id, exerciseId: squat.exerciseId, setNumber: 1, weight: 70, reps: 10, rpe: 7, completed: true, loadCapPct: 1 },
  });
  expect(spoof.ok(), await spoof.text()).toBeTruthy();
  expect((await spoof.json() as { loadCapPct: number | null }).loadCapPct).toBe(0.7);
});

test("Load caps: a pain reduce_load and the synthesis it triggers apply once (70%, not ≈60%)", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await json(page.request, "/api/daily-synthesis");
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const progUrl = `/api/exercises/${squat.exerciseId}/progression?targetRpe=7&targetReps=10`;
  await logSession(page, day1.id, squat, 100);
  expect((await json<Progression>(page.request, progUrl)).suggestedWeight).toBe(100);

  // Moderate knee pain → reduce_load (−30% on quads) and a "reduce" day.
  const report = await page.request.post("/api/pain-reports", {
    data: { location: "knee_right", severity: 5, painType: "dull_ache", aggravators: ["squatting"], onset: "today", notes: "Ache on the descent" },
  });
  expect(report.status(), await report.text()).toBe(201);
  expect((await report.json() as { outcome: string }).outcome).toBe("reduce_load");
  const synth = await json<{ training: { directive: string } }>(page.request, "/api/daily-synthesis");
  expect(synth.training.directive).not.toBe("full");

  const prog = await json<Progression>(page.request, progUrl);
  expect(prog.suggestedWeight).toBe(70); // the prescribed 30% cut, not the 15% readiness cap
  expect(prog.painCap?.capPct).toBe(0.7);
  expect(prog.uncappedSuggestedWeight).toBe(100);

  // The session's per-exercise label agrees with that number.
  const rows = await json<Array<{ exerciseId: number; adjustment: { loadPct: number; loadCapSource?: string } | null }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const squatRow = rows.find(r => r.exerciseId === squat.exerciseId)!;
  expect(squatRow.adjustment?.loadPct).toBe(70);
  expect(squatRow.adjustment?.loadCapSource).toBe("pain");

  // The workout shows that one number, with the pre-pain value struck through.
  await page.goto("/workout");
  await expect(page.getByTestId("text-exercise-adjustment")).toContainText("~70% load (pain)", { timeout: 20_000 });
  await expect(page.getByTestId("badge-pain-deload")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("text-suggested-weight")).toHaveText("70");
  await expect(page.getByTestId("text-suggested-weight-original")).toContainText("100");
  await evidence(page, "load-cap-pain-single", { fullPage: true });
});

test("Load caps: on a capped day, Same weight and Log All Sets fill the capped load, not last session's", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await json(page.request, "/api/daily-synthesis");
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  await logSession(page, day1.id, squat, 100);
  const report = await page.request.post("/api/pain-reports", {
    data: { location: "knee_right", severity: 5, painType: "dull_ache", aggravators: ["squatting"], onset: "today", notes: "Ache on the descent" },
  });
  expect(report.status(), await report.text()).toBe(201);

  await page.goto("/workout");
  await expect(page.getByTestId("badge-pain-deload")).toBeVisible({ timeout: 20_000 });
  // First set: "Same weight" falls back to today's capped prescription.
  await page.getByTestId(`button-same-weight-${squat.id}-0`).click();
  await expect(page.getByTestId(`input-weight-${squat.id}-0`)).toHaveValue("70");
  await page.getByTestId(`input-weight-${squat.id}-0`).fill("");

  // One tap logs every set at the capped load, recorded under the cap.
  await page.getByTestId("button-log-all-sets").click();
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  await expect.poll(async () => (await json<Array<{ completed: boolean; exerciseId: number }>>(page.request, `/api/workout-logs/${log.id}/sets`))
    .filter(s => s.completed && s.exerciseId === squat.exerciseId).length).toBe(3);
  const sets = (await json<Array<{ weight: number; loadCapPct: number | null; exerciseId: number }>>(page.request, `/api/workout-logs/${log.id}/sets`))
    .filter(s => s.exerciseId === squat.exerciseId);
  expect(sets.map(s => s.weight)).toEqual([70, 70, 70]);
  expect(sets.every(s => s.loadCapPct === 0.7)).toBeTruthy();
  await evidence(page, "load-cap-log-all-capped", { fullPage: true });
});

test("Load caps: the wedding post-event Transition is one recorded cap and never compounds across sessions", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const progUrl = `/api/exercises/${squat.exerciseId}/progression?targetRpe=7&targetReps=10`;

  // A normal session before the switch: 3 × 10 @ 100 lb, RPE on target → hold 100.
  await logSession(page, day1.id, squat, 100);
  expect((await json<Progression>(page.request, progUrl)).suggestedWeight).toBe(100);

  // Wedding pathway, event 30 days ago → open-ended fade-out Transition (85% load).
  const past = new Date(Date.now() - 30 * 86_400_000).toLocaleDateString("en-CA");
  const prof = await page.request.post("/api/profile", { data: { pathway: "wedding", weddingEventDate: past } });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  const first = await json<Progression & { weddingPrepBlock?: { block: string } | null }>(page.request, progUrl);
  expect(first.weddingPrepBlock?.block).toBe("Transition");
  expect(first.suggestedWeight).toBe(85);
  expect(first.suggestedAction).toBe("deload");
  // The UI's capped-day autofill keys off loadCap, so the Transition must show up there.
  expect(first.loadCap?.capPct).toBe(0.85);

  // The athlete trains the prescribed 85. That lighter session records its cap…
  const lighter = await logSession(page, day1.id, squat, 85);
  const sets = await json<Array<{ loadCapPct: number | null }>>(page.request, `/api/workout-logs/${lighter}/sets`);
  expect(sets.map(s => s.loadCapPct)).toEqual([0.85, 0.85, 0.85]);

  // …so the next post-event session is still 85% of the normal 100, not 85% of 85 (≈72).
  const next = await json<Progression>(page.request, progUrl);
  expect(next.suggestedWeight).toBe(85);
  expect(next.loadCap?.skippedCappedSessions).toBe(1);

  // The workout shows that same 85 under the post-event banner.
  await page.goto("/workout");
  await expect(page.getByTestId("card-wedding-prep-banner-transition")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("text-suggested-weight")).toHaveText("85", { timeout: 20_000 });
  await evidence(page, "load-cap-wedding-transition", { fullPage: true });

  // And it combines with other caps as one: a knee pain reduce_load (70%) wins outright, not 0.85 × 0.7 ≈ 60%.
  const report = await page.request.post("/api/pain-reports", {
    data: { location: "knee_right", severity: 5, painType: "dull_ache", aggravators: ["squatting"], onset: "today", notes: "Ache on the descent" },
  });
  expect(report.status(), await report.text()).toBe(201);
  const withPain = await json<Progression>(page.request, progUrl);
  expect(withPain.loadCap?.capPct).toBe(0.7);
  expect(withPain.suggestedWeight).toBe(70);
});

test("Load caps: the cycle nudge never stacks on a cap and doesn't compound within a phase", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  // A cycle-tracking athlete on day 9 of a 28-day cycle (follicular → +3% nudge).
  expect((await page.request.post("/api/profile", { data: { sex: "female" } })).ok()).toBeTruthy();
  const opt = await page.request.patch("/api/cycle/opt-ins", { data: { trackingOptIn: true } });
  expect(opt.ok(), await opt.text()).toBeTruthy();
  const start = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);
  const cyc = await page.request.post("/api/cycle/logs", { data: { logDate: start, periodStartDate: start, cycleLengthDays: 28 } });
  expect(cyc.status(), await cyc.text()).toBe(201);
  await json(page.request, "/api/daily-synthesis");

  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const progUrl = `/api/exercises/${squat.exerciseId}/progression?targetRpe=7&targetReps=10`;
  type CycleProg = Progression & { cycleLoadAdjustment: { multiplier: number; effectiveMultiplier: number } | null };

  // She lifts 100 today, in the same follicular phase, at the target RPE.
  await logSession(page, day1.id, squat, 100);
  const same = await json<CycleProg>(page.request, progUrl);
  // That 100 already carried today's +3%: hold it. Before the fix it became 100 × 1.03 (and 1.03 again each session).
  expect(same.suggestedWeight).toBe(100);
  expect(same.cycleLoadAdjustment?.multiplier).toBe(1.03);
  expect(same.cycleLoadAdjustment?.effectiveMultiplier).toBe(1);
  // The athlete is told why the number is what it is.
  expect(same.progressionReason).toContain("Follicular phase: today's weight is set about 3% above your usual working load.");

  // Knee pain → a 70% cap on squats. The cap is the ceiling: no +3% on top of it.
  const report = await page.request.post("/api/pain-reports", {
    data: { location: "knee_right", severity: 5, painType: "dull_ache", aggravators: ["squatting"], onset: "today", notes: "Ache on the descent" },
  });
  expect(report.status(), await report.text()).toBe(201);
  const capped = await json<CycleProg>(page.request, progUrl);
  expect(capped.painCap?.capPct).toBe(0.7);
  expect(capped.cycleLoadAdjustment).toBeNull();
  // 70% of her normal load (100 lifted under +3% ≈ 97 normal → 68, rounded to the bar): never above 70.
  expect(capped.suggestedWeight).toBeLessThanOrEqual(70);
  expect(capped.suggestedWeight).toBeGreaterThanOrEqual(65);

  // Nothing about her cycle is written to the set log a coach can read.
  const log = await logSession(page, day1.id, squat, capped.suggestedWeight);
  const sets = await json<Array<{ loadCapPct: number | null }>>(page.request, `/api/workout-logs/${log}/sets`);
  expect(sets.map(s => s.loadCapPct)).toEqual([0.7, 0.7, 0.7]);
});
