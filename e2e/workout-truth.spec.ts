/**
 * Active Workout truthfulness and set safety (P2, Session A 2026-12-06).
 *
 * 1. The session summary called an athlete's first-ever log of an exercise a
 *    "PR" ("1 PR today"): there was nothing to beat. And a weight typed into a
 *    set but never completed counted as a past best, so it could hide a real
 *    PR later. Now a first log is labelled "First log", and only completed
 *    sets are past performance (shared/session-records.ts).
 * 2. Sets could be written to a finished or discarded workout (a stale tab, a
 *    late retry). Now 409 `workout_closed`.
 * 3. Because a closed workout refuses sets, Finish must not close the session
 *    before every set is in: it sends sets queued offline first and refuses to
 *    finish while any are still waiting. Sets queued before a reload are sent
 *    when the page opens online, not only on the next offline → online change.
 *    On `main`, finishing offline showed "Workout logged" with the session
 *    still open, and a queued set stayed on the device after a reload.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

type ProgRow = { id: number; exerciseId: number };
type Summary = {
  exercises: Array<{ exerciseId: number; isSessionPR: boolean; isFirstLog?: boolean; previousBestWeight?: number }>;
  prExercises: string[];
};

async function squatSessions(page: Page) {
  const { day1 } = await athleteWithProgram(page);
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const startLog = async () => {
    const r = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json() as { id: number }).id;
  };
  const logSet = async (workoutLogId: number, setNumber: number, weight: number, completed = true) => {
    const s = await page.request.post("/api/set-logs", {
      data: { workoutLogId, programExerciseId: squat.id, exerciseId: squat.exerciseId, setNumber, weight, reps: 10, rpe: 7, completed },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
    return (await s.json() as { id: number }).id;
  };
  const finish = async (id: number) => {
    const r = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };
  return { squat, startLog, logSet, finish };
}

test("The summary after her first-ever session says First log, not PR", async ({ page }) => {
  await athleteWithProgram(page);
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/weight/i).first().fill("100");
  await logSet1.click();
  await expect(page.getByRole("button", { name: /log set 2\//i })).toBeVisible();
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  const [first] = await json<Array<{ exerciseId: number }>>(page.request, `/api/workout-logs/${log.id}/sets`);

  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect(page.getByTestId("screen-comprehensive-summary")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId(`badge-first-log-${first.exerciseId}`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId(`badge-pr-${first.exerciseId}`)).toHaveCount(0);
  await expect(page.getByTestId("badge-prs")).toHaveCount(0);
  await evidence(page, "summary-first-log", { fullPage: true });
});

test("A first-ever log is not a PR; a typed-but-never-completed weight doesn't hide a real one", async ({ page }) => {
  const { squat, startLog, logSet, finish } = await squatSessions(page);

  // Session 1: her first squats ever.
  const first = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(first, n, 100);
  await finish(first);
  const s1 = await json<Summary>(page.request, `/api/workout-logs/${first}/summary`);
  const sq1 = s1.exercises.find(e => e.exerciseId === squat.exerciseId)!;
  expect(sq1.isSessionPR, "nothing to beat on a first log").toBe(false);
  expect(s1.prExercises).toEqual([]);
  expect(sq1.isFirstLog).toBe(true);

  // Session 2: she types 200 into set 3 but never completes it.
  const second = await startLog();
  await logSet(second, 1, 100);
  await logSet(second, 2, 100);
  await logSet(second, 3, 200, false);
  await finish(second);
  const s2 = await json<Summary>(page.request, `/api/workout-logs/${second}/summary`);
  expect(s2.exercises.find(e => e.exerciseId === squat.exerciseId)!.isFirstLog ?? false).toBe(false);

  // Session 3: 150 completed. Her best lifted weight was 100, so this is a PR.
  const third = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(third, n, 150);
  await finish(third);
  const s3 = await json<Summary>(page.request, `/api/workout-logs/${third}/summary`);
  const sq3 = s3.exercises.find(e => e.exerciseId === squat.exerciseId)!;
  expect(sq3.isSessionPR, "150 beats the 100 she lifted, not the 200 she never did").toBe(true);
  expect(sq3.previousBestWeight, "'vs last' compares to what she lifted last time").toBe(100);
});

test("A finished or discarded workout takes no more sets (409 workout_closed)", async ({ page }) => {
  const { squat, startLog, logSet, finish } = await squatSessions(page);
  const done = await startLog();
  const setId = await logSet(done, 1, 100);
  await finish(done);

  const late = await page.request.post("/api/set-logs", {
    data: { workoutLogId: done, programExerciseId: squat.id, exerciseId: squat.exerciseId, setNumber: 2, weight: 300, reps: 10, rpe: 7, completed: true },
  });
  expect(late.status()).toBe(409);
  expect(await late.json()).toMatchObject({ code: "workout_closed", reason: "finished" });
  const edit = await page.request.patch(`/api/set-logs/${setId}`, { data: { weight: 300 } });
  expect(edit.status()).toBe(409);
  const stored = await json<Array<{ weight: number }>>(page.request, `/api/workout-logs/${done}/sets`);
  expect(stored.map(s => s.weight)).toEqual([100]);

  const thrown = await startLog();
  await logSet(thrown, 1, 120);
  expect((await page.request.post(`/api/workout-logs/${thrown}/discard`)).ok()).toBeTruthy();
  const afterDiscard = await page.request.post("/api/set-logs", {
    data: { workoutLogId: thrown, programExerciseId: squat.id, exerciseId: squat.exerciseId, setNumber: 2, weight: 120, reps: 10, rpe: 7, completed: true },
  });
  expect(afterDiscard.status()).toBe(409);
  expect(await afterDiscard.json()).toMatchObject({ code: "workout_closed", reason: "discarded" });
});

test("Offline sets: Finish waits for them, and a reload sends them", async ({ page, context }) => {
  await athleteWithProgram(page);
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  const storedSets = async () => (await json<Array<{ completed: boolean }>>(page.request, `/api/workout-logs/${log.id}/sets`)).length;

  // Basement gym: no signal. The set is kept on the device.
  await context.setOffline(true);
  await page.getByPlaceholder(/weight/i).first().fill("95");
  await logSet1.click();
  await expect(page.getByText(/1 set queued/i)).toBeVisible();

  // Finishing now must not pretend the session is saved.
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect(page.getByText("Not finished yet").first()).toBeVisible({ timeout: 10_000 });
  await evidence(page, "offline-finish-refused");
  await expect(page.getByText("Workout logged")).toHaveCount(0);

  // She closes the app, gets signal back and opens it again: the queued set is sent.
  await page.close();
  await context.setOffline(false);
  const again = await context.newPage();
  await again.goto("/workout");
  await expect.poll(async () => (await json<Array<{ completed: boolean }>>(again.request, `/api/workout-logs/${log.id}/sets`)).length, { timeout: 20_000 }).toBe(1);
  expect(await storedSets()).toBe(1);

  // Now Finish closes the session with the set in it.
  const resumeOrLog = again.getByRole("button", { name: /log set 2\//i });
  await expect(resumeOrLog).toBeVisible({ timeout: 30_000 });
  await again.getByTestId("button-end-early").click();
  await again.getByRole("button", { name: /end now/i }).click();
  await expect.poll(async () => (await json<{ id: number } | null>(again.request, "/api/workout-logs/in-progress"))?.id ?? null, { timeout: 20_000 }).not.toBe(log.id);
  const sets = await json<Array<{ weight: number; completed: boolean }>>(again.request, `/api/workout-logs/${log.id}/sets`);
  expect(sets.filter(s => s.completed).map(s => s.weight)).toEqual([95]);
});

test("Gym Wi-Fi drops a set while the browser says online: it's queued, and Finish sends it first", async ({ page }) => {
  await athleteWithProgram(page);
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");

  // The request never reaches the server (connection reset), but navigator.onLine stays true.
  let dropped = 0;
  await page.route("**/api/set-logs", route => { dropped++; return route.abort("connectionreset"); });
  await page.getByPlaceholder(/weight/i).first().fill("95");
  await logSet1.click();
  await expect.poll(() => dropped).toBe(1);
  await expect(page.getByTestId("banner-syncing")).toBeVisible({ timeout: 10_000 });
  await page.unroute("**/api/set-logs");
  expect(await json<unknown[]>(page.request, `/api/workout-logs/${log.id}/sets`)).toHaveLength(0);

  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect(page.getByTestId("screen-comprehensive-summary")).toBeVisible({ timeout: 30_000 });
  const sets = await json<Array<{ weight: number; completed: boolean }>>(page.request, `/api/workout-logs/${log.id}/sets`);
  expect(sets.filter(s => s.completed).map(s => s.weight), "the dropped set is in the finished session").toEqual([95]);
  expect((await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress"))?.id ?? null).not.toBe(log.id);
});
