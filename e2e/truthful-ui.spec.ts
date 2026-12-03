/**
 * Truthful UI: the athlete sees numbers that describe them, and labels that
 * agree with each other (PRODUCT_CONSTITUTION non-negotiable 2).
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

test("Creatine: an athlete who never logged creatine sees 'Not tracking', not '0% · Depleted'", async ({ page }) => {
  await athleteWithProgram(page);
  const sat = await json<{ tracking: boolean; current: unknown; status: { label: string } }>(page.request, "/api/creatine/saturation");
  expect(sat.tracking).toBe(false);
  expect(sat.current).toBeNull();
  expect(sat.status.label).toBe("Not tracking");

  await page.goto("/profile");
  const card = page.getByTestId("card-creatine-summary");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("text-creatine-not-tracking")).toHaveText("Not tracking");
  await expect(card).not.toContainText(/depleted/i);
  await expect(card).not.toContainText("%");
  await expect(page.getByTestId("text-creatine-muscle")).toHaveCount(0);
  await card.scrollIntoViewIfNeeded();
  await evidence(page, "creatine-not-tracking-profile");

  await page.goto("/creatine");
  await expect(page.getByTestId("card-saturation-not-tracking")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("badge-saturation-status")).toHaveText("Not tracking");
  await evidence(page, "creatine-not-tracking-page");

  // Once she logs a dose, the modelled saturation appears.
  const dose = await page.request.post("/api/creatine/log", { data: { logDate: new Date().toISOString().slice(0, 10), doseG: 5 } });
  expect(dose.ok(), await dose.text()).toBeTruthy();
  const after = await json<{ tracking: boolean; current: { muscle: number } | null }>(page.request, "/api/creatine/saturation");
  expect(after.tracking).toBe(true);
  expect(after.current).not.toBeNull();
  await page.goto("/profile");
  await expect(page.getByTestId("text-creatine-muscle")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("text-creatine-not-tracking")).toHaveCount(0);
});

type ProgRow = { id: number; exerciseId: number };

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
}

test("Workout: after a lighter day, previous performance agrees with Last Session, and Deload points down", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await json(page.request, "/api/daily-synthesis");
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  await logSession(page, day1.id, squat, 100);

  // A bad night → deload day (70% cap); she does the lighter session.
  const ci = await page.request.post("/api/daily-check-ins", { data: { sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 } });
  expect(ci.ok(), await ci.text()).toBeTruthy();
  await logSession(page, day1.id, squat, 70);

  await page.goto("/workout");
  const last = page.getByTestId("text-last-session-summary");
  await expect(last).toContainText("70", { timeout: 20_000 });
  // Same session, same number — not "Last Best Set: 100".
  await expect(page.getByTestId("text-prev-weight")).toContainText("70");
  await expect(page.getByTestId("text-prev-lighter-day")).toContainText("~70%");
  await expect(page.getByTestId("text-prev-heaviest")).toContainText("100");
  await expect(page.getByTestId("text-prev-heaviest")).toContainText("earlier session");

  await expect(page.getByTestId("badge-suggested-action")).toContainText(/deload/i);
  await expect(page.getByTestId("icon-progression-direction")).toHaveAttribute("data-icon", "trendDown");
  await evidence(page, "workout-previous-performance-deload", { fullPage: true });
});
