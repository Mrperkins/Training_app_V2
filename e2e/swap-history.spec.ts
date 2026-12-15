/**
 * A swapped lift is the lift she did, everywhere (Session A, 2026-12-15).
 *
 * On `main` `028e3b9`, after an 80 kg back squat she swapped to Air Squat:
 *  - the logger showed "Last session · best set 80 kg x 5 reps" under Air
 *    Squat (the back squat's history) and a loaded-barbell photo;
 *  - every set she logged was saved as a Back Squat (the logger and the
 *    guided video coach sent the slot's original exercise), so her squat
 *    history read ten bodyweight reps and Air Squat never had a history.
 * Now sets are stored as the replacement (server-resolved, so the guided
 * coach and offline replays are covered too), the logger shows the
 * replacement's own history or says it has none, and a bodyweight move gets
 * no barbell photo.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";
import { LB_PER_KG } from "../shared/weight-entry";

type SetLog = { id: number; exerciseId: number; programExerciseId: number; setNumber: number; weight: number | null; reps: number | null };

async function kgSquatter(page: Page) {
  const { day1 } = await athleteWithProgram(page);
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const [row] = await json<Array<{ id: number; exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const { id } = await log.json() as { id: number };
  for (let n = 1; n <= 3; n++) {
    const s = await page.request.post("/api/set-logs", {
      data: { workoutLogId: id, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: n, weight: Number((80 * LB_PER_KG).toFixed(3)), reps: 5, rpe: 8, completed: true },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
  }
  expect((await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  return { row, day1, userProgramId: active.id };
}

async function airSquatId(page: Page): Promise<number> {
  const exercises = await json<Array<{ id: number; name: string }>>(page.request, "/api/exercises");
  const air = exercises.find(e => e.name === "Air Squat");
  expect(air, "Air Squat is in the catalog").toBeTruthy();
  return air!.id;
}

test("After a swap the logger shows the replacement's own history and logs her sets as the replacement", async ({ page }) => {
  const { row } = await kgSquatter(page);
  const airId = await airSquatId(page);
  await page.goto("/workout");
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toBeVisible({ timeout: 30_000 });
  // Before the swap: her own squat history and the squat photo.
  await expect(page.getByTestId("text-prev-weight")).toContainText("80 kg x 5");
  const heroPhoto = page.locator('img[src*="/muscle-groups/"]');
  await expect(heroPhoto).toBeVisible();

  await page.getByTestId("button-swap-exercise").click();
  const dialog = page.getByTestId("dialog-equipment-swap");
  const airSquat = dialog.locator('[data-testid^="row-rec-"]').filter({ hasText: /^Air Squat/ }).first();
  await expect(airSquat).toBeVisible({ timeout: 15_000 });
  await airSquat.getByRole("button", { name: "Select" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("text-current-exercise")).toHaveText("Air Squat");

  // On main: "Last session · best set 80 kg x 5 reps" under Air Squat.
  await expect(page.getByTestId("text-prev-weight")).toHaveCount(0);
  await expect(page.getByTestId("text-prev-none")).toHaveText("No finished Air Squat sets yet");
  // On main: the quads photo (a loaded back squat).
  await expect(heroPhoto).toHaveCount(0);
  await expect(page.getByTestId("hero-unloaded")).toBeVisible();
  // The exercise list names what she is doing.
  await page.getByTestId("button-exercise-list").click();
  await expect(page.getByRole("dialog").getByText("Air Squat").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await evidence(page, "swap-air-squat-own-history");

  // Log one set of air squats.
  await page.getByTestId(`input-reps-${row.id}-0`).fill("12");
  await page.getByTestId(`button-complete-set-${row.id}-0`).click();
  const logId = (await json<{ id: number }>(page.request, "/api/workout-logs/in-progress")).id;
  await expect.poll(async () => (await json<SetLog[]>(page.request, `/api/workout-logs/${logId}/sets`)).filter(s => s.programExerciseId === row.id).length, { timeout: 15_000 }).toBe(1);
  const [stored] = (await json<SetLog[]>(page.request, `/api/workout-logs/${logId}/sets`)).filter(s => s.programExerciseId === row.id);
  // On main this was the back squat's id.
  expect(stored.exerciseId).toBe(airId);
  expect(stored.reps).toBe(12);
});

test("A set sent with the original lift of a swapped slot is stored as the replacement (guided coach, offline replay)", async ({ page }) => {
  const { row, day1, userProgramId } = await kgSquatter(page);
  const airId = await airSquatId(page);
  const swap = await page.request.post(`/api/user-programs/${userProgramId}/swaps`, {
    data: { programExerciseId: row.id, originalExerciseId: row.exerciseId, replacementExerciseId: airId, reason: "equipment_unavailable" },
  });
  expect(swap.ok(), await swap.text()).toBeTruthy();
  const log = await page.request.post("/api/workout-logs", { data: { userProgramId, programWorkoutId: day1.id } });
  const { id } = await log.json() as { id: number };
  // The guided video coach sent the slot's original exercise on main.
  const s = await page.request.post("/api/set-logs", {
    data: { workoutLogId: id, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: 1, weight: null, reps: 15, rpe: 6, completed: true },
  });
  expect(s.ok(), await s.text()).toBeTruthy();
  expect((await s.json() as SetLog).exerciseId).toBe(airId);
  expect((await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();

  // Her back squat history is still her back squat; Air Squat has its own.
  const squat = await json<SetLog[]>(page.request, `/api/exercises/${row.exerciseId}/last-sets`);
  expect(squat.length).toBeGreaterThan(0);
  for (const x of squat) expect(x.reps, "no air-squat reps in her squat history").toBe(5);
  const air = await json<SetLog[]>(page.request, `/api/exercises/${airId}/last-sets`);
  expect(air.map(x => x.reps)).toEqual([15]);

  // Resetting the swap: the slot's own lift is logged as itself again.
  expect((await page.request.delete(`/api/user-programs/${userProgramId}/swaps/${row.id}`)).ok()).toBeTruthy();
  const log2 = await page.request.post("/api/workout-logs", { data: { userProgramId, programWorkoutId: day1.id } });
  const { id: id2 } = await log2.json() as { id: number };
  const s2 = await page.request.post("/api/set-logs", {
    data: { workoutLogId: id2, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: 1, weight: Number((80 * LB_PER_KG).toFixed(3)), reps: 5, rpe: 8, completed: true },
  });
  expect((await s2.json() as SetLog).exerciseId).toBe(row.exerciseId);
});
