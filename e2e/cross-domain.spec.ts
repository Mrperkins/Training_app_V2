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

  const change = await page.request.post("/api/profile/change-pathway", { data: { pathway: "fatLoss", reason: "e2e" } });
  expect(change.ok(), await change.text()).toBeTruthy();
  const profile = await json<{ pathway: string; recommendedProgramId: number | null }>(page.request, "/api/profile");
  expect(profile.pathway).toBe("fatLoss");
  expect(profile.recommendedProgramId).toBeNull();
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
