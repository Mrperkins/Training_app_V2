/**
 * An equipment swap's suggested load is a weight she can put on the bar
 * (Session B, 2026-12-14).
 *
 * On `main` `c94ad53`, after an 80 kg back squat the swap sheet suggested
 * "45 kg" for Air Squat, Jump Squat, Deep Squat Hold and Pistol Squat
 * (Assisted): bodyweight moves were given 65% of her barbell load. Selecting
 * one wrote 45 kg into every unfinished set and said "Working weight
 * updated". A bodyweight (or band) move has no plate load to suggest, so it
 * now gets none and her sets keep no invented weight. Loaded swaps are
 * unchanged: a dumbbell or kettlebell swap still gets a load on her plates.
 * A weight she had already typed for the barbell lift is cleared too.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";
import { LB_PER_KG } from "../shared/weight-entry";

type Rec = { exerciseId: number; name: string; recommendedLoadLb: number | null };

async function kgSquatterWithHistory(page: Page) {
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
  return row;
}

test("Swap recommendations: bodyweight moves get no plate load; loaded moves keep one on her plates", async ({ page }) => {
  const row = await kgSquatterWithHistory(page);
  const r = await json<{ recommendations: Rec[] }>(page.request, `/api/exercise-swaps/recommendations?exerciseId=${row.exerciseId}&equipment=dumbbells,kettlebells,machines,cables`);
  const exercises = await json<Array<{ id: number; equipment: string }>>(page.request, "/api/exercises");
  const equipmentOf = new Map(exercises.map(e => [e.id, (e.equipment || "").toLowerCase()]));
  const bodyweight = r.recommendations.filter(x => equipmentOf.get(x.exerciseId) === "bodyweight");
  const loaded = r.recommendations.filter(x => ["dumbbell", "dumbbells", "kettlebell", "barbell"].includes(equipmentOf.get(x.exerciseId) ?? ""));
  expect(bodyweight.length, "a bodyweight alternative is offered").toBeGreaterThan(0);
  expect(loaded.length, "a loaded alternative is offered").toBeGreaterThan(0);
  for (const x of bodyweight) expect(x.recommendedLoadLb, x.name).toBeNull();
  for (const x of loaded) {
    expect(x.recommendedLoadLb, x.name).not.toBeNull();
    const kg = x.recommendedLoadLb! / LB_PER_KG;
    expect(Math.abs(kg / 2.5 - Math.round(kg / 2.5)), `${x.name} ${kg} kg is on 2.5 kg`).toBeLessThan(0.01);
  }
});

test("Choosing a bodyweight swap in the logger writes no weight into her sets", async ({ page }) => {
  await kgSquatterWithHistory(page);
  await page.goto("/workout");
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toBeVisible({ timeout: 30_000 });
  // She had typed her squat weight before deciding to swap (Codex review of
  // #57: a null load left this 80 kg on the air squat).
  await page.locator('[data-testid^="input-weight-"]').first().fill("80");
  await page.getByTestId("button-swap-exercise").click();
  const dialog = page.getByTestId("dialog-equipment-swap");
  await expect(dialog).toBeVisible();
  const airSquat = dialog.locator('[data-testid^="row-rec-"]').filter({ hasText: /^Air Squat/ }).first();
  await expect(airSquat).toBeVisible({ timeout: 15_000 });
  // On main: "Match score … · Suggested load 45 kg".
  await expect(airSquat).not.toContainText(/Suggested load/);
  await airSquat.scrollIntoViewIfNeeded();
  await evidence(page, "swap-sheet-bodyweight-no-load");
  await airSquat.getByRole("button", { name: "Select" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Working weight updated")).toHaveCount(0);
  // On main the field read 45 (kg) for an air squat; on #57's first head it
  // kept her 80 kg squat weight. A bodyweight move starts with no weight.
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toHaveValue("");
  await evidence(page, "swap-air-squat-logger");
});
