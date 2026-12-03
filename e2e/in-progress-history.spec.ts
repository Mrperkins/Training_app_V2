/**
 * "Last session" means the last *finished* session (PRODUCT_CONSTITUTION
 * non-negotiable 2: labels that agree with what happened).
 *
 * Sets are saved as the athlete logs them, so today's unfinished workout is
 * already in set_logs. Before this fix the workout screen's history reads
 * (GET /api/exercises/:id/last-sets and /progression) included it: after a
 * reload mid-workout, "Last session · best set" and the suggestion card's
 * "Last Session" showed the set she had just done today, and progression
 * built today's suggestion from today's own first set (100 → 125 here).
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

type ProgRow = { id: number; exerciseId: number };

test("Mid-workout, Last Session and progression come from the last finished session, not today's sets", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const active = await json<{ id: number }>(page.request, "/api/active-program");

  const startLog = async () => {
    const r = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json() as { id: number }).id;
  };
  const logSet = async (workoutLogId: number, setNumber: number, weight: number) => {
    const s = await page.request.post("/api/set-logs", {
      data: { workoutLogId, programExerciseId: squat.id, exerciseId: squat.exerciseId, setNumber, weight, reps: 10, rpe: 7, completed: true },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
  };

  // A finished session at 100 lb.
  const done = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(done, n, 100);
  const fin = await page.request.patch(`/api/workout-logs/${done}`, { data: { isFinished: true } });
  expect(fin.ok(), await fin.text()).toBeTruthy();
  const before = await json<{ suggestedWeight: number; lastSessionSummary: { weight: number } }>(page.request, `/api/exercises/${squat.exerciseId}/progression`);
  expect(before.lastSessionSummary.weight).toBe(100);

  // Today: one set in (heavier, to tell them apart), workout not finished.
  const today = await startLog();
  await logSet(today, 1, 120);

  const during = await json<{ suggestedWeight: number; lastSessionSummary: { weight: number } }>(page.request, `/api/exercises/${squat.exerciseId}/progression`);
  expect(during.lastSessionSummary.weight).toBe(100);
  expect(during.suggestedWeight).toBe(before.suggestedWeight);

  const lastSets = await json<{ workoutLogId: number }[]>(page.request, `/api/exercises/${squat.exerciseId}/last-sets`);
  expect(lastSets.length).toBeGreaterThan(0);
  expect(lastSets.every(s => s.workoutLogId === done)).toBe(true);

  // Resume the workout (reload): both history lines show the finished session.
  await page.goto("/workout");
  await expect(page.getByTestId("text-last-session-summary")).toContainText("100", { timeout: 20_000 });
  await expect(page.getByTestId("text-prev-weight")).toContainText("100");
  await expect(page.getByTestId("text-prev-weight")).not.toContainText("120");
  await evidence(page, "workout-resume-last-session", { fullPage: true });
});
