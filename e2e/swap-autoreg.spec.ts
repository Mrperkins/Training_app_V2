/**
 * A swapped slot is not the original lift for autoregulation or coach
 * targets either (Session A, 2026-12-16; B's handoff item 1 after #58/#59).
 *
 * Since #58 a set done in a swapped slot is stored as the lift she did, with
 * the slot it was done in. Three places still treated the slot as the
 * original lift. On `main` `94db15d`, with an APRE-6 Back Squat slot swapped
 * to Goblet Squat:
 *  - APRE: the panel ran on her goblet-squat sets and the anchor call logged
 *    "Back Squat: set 4 at …" and queued a Back Squat suggestion for her
 *    coach, built from goblet-squat loads (VBT samples likewise went into the
 *    back squat's load-velocity profile).
 *  - Coach target: the back squat's approved target was prefilled into her
 *    goblet squat, and her first goblet-squat set marked it "applied".
 *  - Progression scan: three goblet-squat sessions in that slot produced a
 *    suggestion keyed to the Back Squat slot; approving it would replace the
 *    back squat's target with a goblet-squat load.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

type Suggestion = { id: number; exerciseId: number; programExerciseId: number | null; liftLabel: string; status: string; proposedWeight: number | null };

async function exerciseId(page: Page, name: string): Promise<number> {
  const all = await json<Array<{ id: number; name: string }>>(page.request, "/api/exercises");
  const hit = all.find(e => e.name === name);
  expect(hit, `${name} is in the catalog`).toBeTruthy();
  return hit!.id;
}

/** An athlete on a one-day program whose only slot is a Back Squat in APRE-6 (or the given mode). */
async function apreSquatter(page: Page, progressionMode = "apre-6") {
  await athleteWithProgram(page);
  const squat = await exerciseId(page, "Back Squat");
  const prog = await page.request.post("/api/custom-program", {
    data: { name: "APRE squat", daysPerWeek: 1, totalWeeks: 4, days: [{ dayNumber: 1, exercises: [{ exerciseId: squat, sets: 4, reps: "6", rpe: 8, orderIndex: 0, progressionMode }] }] },
  });
  expect(prog.ok(), await prog.text()).toBeTruthy();
  const { id: programId } = await prog.json() as { id: number };
  const up = await page.request.post("/api/user-programs", { data: { programId, currentWeek: 1, currentDay: 1, isActive: true } });
  expect(up.ok(), await up.text()).toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${programId}/workouts`);
  const day1 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;
  const [slot] = await json<Array<{ id: number; exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  expect(slot.exerciseId).toBe(squat);
  return { slot, squat, userProgramId: active.id, day1 };
}

async function swapToGoblet(page: Page, userProgramId: number, slot: { id: number; exerciseId: number }) {
  const goblet = await exerciseId(page, "Goblet Squat");
  const res = await page.request.post(`/api/user-programs/${userProgramId}/swaps`, {
    data: { programExerciseId: slot.id, originalExerciseId: slot.exerciseId, replacementExerciseId: goblet, reason: "Rack taken" },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return goblet;
}

/** A coach with this athlete on the roster (invite accepted through the API the join page calls). */
async function coachFor(athlete: Page, coach: Page) {
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const invite = await coach.request.post("/api/coach/invite");
  expect(invite.ok(), await invite.text()).toBeTruthy();
  const { token } = await invite.json() as { token: string };
  const accept = await athlete.request.post(`/api/coach/invite/${token}/accept`);
  expect(accept.ok(), await accept.text()).toBeTruthy();
}

/** The workout the logger opened (it creates it once its queries settle). */
async function openLogId(page: Page): Promise<number> {
  let id: number | null = null;
  await expect.poll(async () => {
    id = (await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress"))?.id ?? null;
    return id;
  }, { timeout: 15_000 }).not.toBeNull();
  return id!;
}

async function suggestions(coach: Page, status: string): Promise<Suggestion[]> {
  return json<Suggestion[]>(coach.request, `/api/coach/progression/suggestions?status=${status}`);
}

test("APRE pauses on a swapped slot: no back-squat maths, log entry or coach card from goblet-squat sets", async ({ page }) => {
  const { slot, userProgramId } = await apreSquatter(page);
  await swapToGoblet(page, userProgramId, slot);

  // On main: 200, "Back Squat: set 4 at 145 lb (+10 lb)" in her plan-change log.
  const anchor = await page.request.post("/api/workout/apre/anchor", { data: { programExerciseId: slot.id, anchorReps: 9, currentWeightLb: 50 } });
  expect(anchor.status(), await anchor.text()).toBe(409);
  const body = await anchor.json() as { code: string; message: string };
  expect(body.code).toBe("slot_swapped");
  expect(body.message).toContain("APRE-6 is set for Back Squat");
  const nextWeek = await page.request.post("/api/workout/apre/next-week", { data: { programExerciseId: slot.id, set4Reps: 8, currentWeightLb: 50 } });
  expect(nextWeek.status()).toBe(409);

  // The logger says so instead of showing the panel.
  await page.goto("/workout");
  await expect(page.getByTestId("text-current-exercise")).toHaveText("Goblet Squat", { timeout: 30_000 });
  const banner = page.getByTestId("banner-autoreg-paused");
  await expect(banner).toContainText("APRE-6 is set for Back Squat. Your Goblet Squat sets are logged as they are");
  await expect(page.getByTestId(`panel-apre-${slot.id}`)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await evidence(page, "swap-autoreg-paused");

  // Back on the back squat, APRE runs as before.
  expect((await page.request.delete(`/api/user-programs/${userProgramId}/swaps/${slot.id}`)).ok()).toBeTruthy();
  const unswapped = await page.request.post("/api/workout/apre/anchor", { data: { programExerciseId: slot.id, anchorReps: 9, currentWeightLb: 135 } });
  expect(unswapped.status(), await unswapped.text()).toBe(200);
});

test("Goblet-squat sets logged before she resets the swap are not APRE back-squat sets", async ({ page }) => {
  const { slot, userProgramId } = await apreSquatter(page);
  await swapToGoblet(page, userProgramId, slot);
  await page.goto("/workout");
  await expect(page.getByTestId("text-current-exercise")).toHaveText("Goblet Squat", { timeout: 30_000 });
  for (const [n, reps] of [[1, "10"], [2, "10"], [3, "14"]] as const) {
    await page.getByTestId(`input-weight-${slot.id}-${n - 1}`).fill("50");
    await page.getByTestId(`input-reps-${slot.id}-${n - 1}`).fill(reps);
    await page.getByTestId(`button-complete-set-${slot.id}-${n - 1}`).click();
    await expect(page.locator('[data-testid^="row-completed-set-"]').nth(n - 1)).toBeVisible();
    const skip = page.getByTestId("button-skip-timer").last();
    if (await skip.isVisible().catch(() => false)) await skip.click();
  }
  await page.getByTestId("button-reset-swap").click();
  await expect(page.getByTestId("text-current-exercise")).toHaveText("Back Squat", { timeout: 15_000 });
  // The APRE panel is back, waiting for a back-squat anchor set. On the
  // parent it read her 50 lb × 14 goblet squats as the anchor ("Set 4 → …").
  await expect(page.getByTestId(`panel-apre-${slot.id}`)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId(`text-apre-set4-${slot.id}`)).toHaveCount(0);
});

test("VBT bar-speed samples from a swapped slot are refused, not filed under the original lift", async ({ page }) => {
  const { slot, userProgramId } = await apreSquatter(page, "vbt");
  await swapToGoblet(page, userProgramId, slot);
  const res = await page.request.post("/api/workout/vbt/sample", { data: { programExerciseId: slot.id, weightLb: 50, velocityMps: 0.8 } });
  expect(res.status(), await res.text()).toBe(409);
  expect((await res.json() as { code: string }).code).toBe("slot_swapped");
  const lvp = await json<{ recentSamples: unknown[] }>(page.request, `/api/workout/vbt/lvp/${slot.exerciseId}`);
  expect(lvp.recentSamples).toHaveLength(0);
});

test("A coach's back-squat target is not her goblet squat's load, and a goblet-squat set doesn't use it up", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const { slot, squat, userProgramId } = await apreSquatter(athlete);
    await coachFor(athlete, coach);

    // An APRE anchor on the real back squat queues a coach card; the coach approves it.
    const anchor = await athlete.request.post("/api/workout/apre/anchor", { data: { programExerciseId: slot.id, anchorReps: 9, currentWeightLb: 135 } });
    expect(anchor.status(), await anchor.text()).toBe(200);
    const { suggestionId } = await anchor.json() as { suggestionId: number | null };
    expect(suggestionId).not.toBeNull();
    const approve = await coach.request.post(`/api/coach/progression/suggestions/${suggestionId}/approve`);
    expect(approve.ok(), await approve.text()).toBeTruthy();
    const target = (await json<Record<string, { weight: number | null }>>(athlete.request, "/api/active-overrides"))[String(slot.id)];
    const targetLb = target.weight!;
    expect(targetLb).toBeGreaterThan(135);

    // On the back squat the target is her load.
    await athlete.goto("/workout");
    await expect(athlete.getByTestId("text-current-exercise")).toHaveText("Back Squat", { timeout: 30_000 });
    const weight1 = athlete.getByTestId(`input-weight-${slot.id}-0`);
    await expect(weight1).toHaveValue(String(targetLb));

    // She swaps to Goblet Squat mid-session: the back squat's load leaves with it.
    await athlete.getByTestId("button-swap-exercise").click();
    const dialog = athlete.getByTestId("dialog-equipment-swap");
    const gobletRow = dialog.locator('[data-testid^="row-rec-"]').filter({ hasText: /^Goblet Squat/ }).first();
    await expect(gobletRow).toBeVisible({ timeout: 15_000 });
    await gobletRow.getByRole("button", { name: "Select" }).click();
    await expect(dialog).toBeHidden();
    await expect(athlete.getByTestId("text-current-exercise")).toHaveText("Goblet Squat");
    await expect(weight1).toHaveValue("");
    await evidence(athlete, "swap-coach-target-not-prefilled");

    // And after a reload with the swap stored (on main: the target, "145").
    const goblet = await exerciseId(athlete, "Goblet Squat");
    await expect.poll(async () => (await json<Array<{ programExerciseId: number; replacementExerciseId: number }>>(athlete.request, `/api/user-programs/${userProgramId}/swaps`))
      .find(sw => sw.programExerciseId === slot.id)?.replacementExerciseId, { timeout: 15_000 }).toBe(goblet);
    await athlete.reload();
    await expect(athlete.getByTestId("text-current-exercise")).toHaveText("Goblet Squat", { timeout: 30_000 });
    await expect(weight1).toHaveValue("");
    const logId = await openLogId(athlete);

    // A goblet-squat set leaves the back squat's target waiting (on main: "applied").
    const set = await athlete.request.post("/api/set-logs", {
      data: { workoutLogId: logId, programExerciseId: slot.id, exerciseId: goblet, setNumber: 1, weight: 50, reps: 10, rpe: 7, completed: true },
    });
    expect(set.ok(), await set.text()).toBeTruthy();
    expect((await suggestions(coach, "approved")).map(s => s.id)).toContain(suggestionId);
    expect((await suggestions(coach, "applied")).map(s => s.id)).not.toContain(suggestionId);

    // A back-squat set does use it.
    expect((await athlete.request.delete(`/api/user-programs/${userProgramId}/swaps/${slot.id}`)).ok()).toBeTruthy();
    const real = await athlete.request.post("/api/set-logs", {
      data: { workoutLogId: logId, programExerciseId: slot.id, exerciseId: squat, setNumber: 2, weight: targetLb, reps: 6, rpe: 8, completed: true },
    });
    expect(real.ok(), await real.text()).toBeTruthy();
    expect((await suggestions(coach, "applied")).map(s => s.id)).toContain(suggestionId);
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

test("The progression scan keys goblet-squat sessions done in the back-squat slot to Goblet Squat, not to the slot", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const { slot, userProgramId, day1 } = await apreSquatter(athlete);
    await coachFor(athlete, coach);
    const goblet = await swapToGoblet(athlete, userProgramId, slot);

    // Three finished goblet-squat sessions in the swapped slot, easy and over target reps.
    for (let w = 0; w < 3; w++) {
      const log = await athlete.request.post("/api/workout-logs", { data: { userProgramId, programWorkoutId: day1.id } });
      expect(log.ok(), await log.text()).toBeTruthy();
      const { id } = await log.json() as { id: number };
      for (let n = 1; n <= 3; n++) {
        const s = await athlete.request.post("/api/set-logs", {
          data: { workoutLogId: id, programExerciseId: slot.id, exerciseId: goblet, setNumber: n, weight: 50, reps: 10, rpe: 6, completed: true },
        });
        expect(s.ok(), await s.text()).toBeTruthy();
      }
      expect((await athlete.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
    }

    const scan = await coach.request.post("/api/coach/progression/scan");
    expect(scan.ok(), await scan.text()).toBeTruthy();
    const pending = await suggestions(coach, "pending");
    const card = pending.find(s => s.exerciseId === goblet);
    expect(card, JSON.stringify(pending)).toBeTruthy();
    expect(card!.liftLabel).toBe("Goblet Squat");
    // On main: the Back Squat slot's id; approving it replaced the back squat's target.
    expect(card!.programExerciseId).toBeNull();

    const approve = await coach.request.post(`/api/coach/progression/suggestions/${card!.id}/approve`);
    expect(approve.ok(), await approve.text()).toBeTruthy();
    const targets = await json<Record<string, unknown>>(athlete.request, "/api/active-overrides");
    expect(targets[String(slot.id)]).toBeUndefined();
    // She is told it is advice, not a program change (on main: "Coach updated your program").
    const notes = await json<Array<{ message: string }>>(athlete.request, "/api/notifications");
    expect(notes.map(n => n.message)).toContainEqual(expect.stringMatching(/^Coach recommends Goblet Squat at .* Your program is unchanged\.$/));
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});
