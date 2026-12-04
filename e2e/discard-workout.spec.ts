/**
 * Discarding an unfinished workout is not finishing it.
 *
 * The resume-conflict prompt says "Discard and start today's" and then
 * "Previous workout discarded". It used to send the same PATCH as Finish
 * (`isFinished: true`), so the server ran every completion side effect:
 * a public "workout_completed" feed event with the discarded session's
 * volume and top set (plus PR / streak events), AI inbox insights, and
 * creator-drop completions.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

type ProgRow = { id: number; exerciseId: number };
type FeedEvent = { type: string; payload: { workoutLogId?: number } | null };

test("Discarding an unfinished workout from the resume prompt posts nothing to the feed", async ({ page }) => {
  const { program, day1 } = await athleteWithProgram(page);
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${program.id}/workouts`);
  const day2 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 2)!;
  expect(day2, "program has a week 1 day 2").toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");

  // An unfinished session on a different day than today's (day 1), with one heavy set.
  const start = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day2.id } });
  expect(start.ok(), await start.text()).toBeTruthy();
  const { id: staleId } = await start.json() as { id: number };
  const [row] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day2.id}/exercises`);
  const set = await page.request.post("/api/set-logs", {
    data: { workoutLogId: staleId, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: 1, weight: 135, reps: 5, rpe: 8, completed: true },
  });
  expect(set.ok(), await set.text()).toBeTruthy();

  // Today's workout screen offers to resume it or discard it.
  await page.goto("/workout");
  const discard = page.getByTestId("button-discard-conflict");
  await expect(discard).toBeVisible({ timeout: 20_000 });
  await evidence(page, "discard-conflict-prompt");
  await discard.click();
  await expect(page.getByText("Previous workout discarded").first()).toBeVisible({ timeout: 10_000 });

  // It is no longer in progress (the screen moves on to today's session, so the prompt won't come back)...
  await expect.poll(async () => (await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress"))?.id ?? null).not.toBe(staleId);
  // ...and nothing announces it as done. Side effects are fire-and-forget, so give them a moment.
  await page.waitForTimeout(1500);
  const feed = await json<FeedEvent[]>(page.request, "/api/social/feed");
  expect(feed.filter(e => e.payload?.workoutLogId === staleId)).toEqual([]);
  expect(feed.filter(e => ["workout_completed", "personal_record", "streak_milestone"].includes(e.type))).toEqual([]);

  // A finished session still posts as before (the discard path didn't break Finish).
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  let todayId = (await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress"))?.id;
  if (!todayId) {
    const t = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
    todayId = (await t.json() as { id: number }).id;
  }
  await page.request.post("/api/set-logs", {
    data: { workoutLogId: todayId, programExerciseId: squat.id, exerciseId: squat.exerciseId, setNumber: 1, weight: 100, reps: 10, rpe: 7, completed: true },
  });
  expect((await page.request.patch(`/api/workout-logs/${todayId}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  await expect.poll(async () => (await json<FeedEvent[]>(page.request, "/api/social/feed"))
    .filter(e => e.type === "workout_completed").map(e => e.payload?.workoutLogId)).toEqual([todayId]);
});

test("The discard endpoint only discards the caller's own unfinished workout", async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  const other = await (await browser.newContext()).newPage();
  const { day1 } = await athleteWithProgram(owner);
  await athleteWithProgram(other);
  const active = await json<{ id: number }>(owner.request, "/api/active-program");
  const start = await owner.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
  const { id } = await start.json() as { id: number };

  // Another athlete can't discard it (IDOR).
  expect((await other.request.post(`/api/workout-logs/${id}/discard`)).status()).toBe(403);
  expect(await json<{ id: number } | null>(owner.request, "/api/workout-logs/in-progress")).toMatchObject({ id });

  // The owner can, once; a finished workout can't be "discarded" after the fact.
  expect((await owner.request.post(`/api/workout-logs/${id}/discard`)).status()).toBe(200);
  expect(await json<unknown>(owner.request, "/api/workout-logs/in-progress")).toBeNull();
  expect((await owner.request.post(`/api/workout-logs/${id}/discard`)).status()).toBe(409);
});

test("A creator who discards the workout she is live with ends that live session (no drop, no completion)", async ({ page }) => {
  const { program, day1 } = await athleteWithProgram(page);
  const slug = `b-live-${Date.now().toString(36)}`;
  const setup = await page.request.put("/api/creators/me", { data: { displayName: "Kai Trains", slug, programId: program.id, autoPublish: true } });
  expect(setup.ok(), await setup.text()).toBeTruthy();
  const status = await page.request.post("/api/creators/me/status", { data: { status: "live" } });
  expect(status.ok(), await status.text()).toBeTruthy();

  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const { id } = await (await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } })).json() as { id: number };
  const go = await page.request.post("/api/creators/me/live/start");
  expect(go.ok(), await go.text()).toBeTruthy();
  expect((await json<{ live: { id: number } | null }>(page.request, "/api/creators/me/live")).live).not.toBeNull();

  expect((await page.request.post(`/api/workout-logs/${id}/discard`)).status()).toBe(200);
  // Followers aren't left watching a workout that no longer exists...
  await expect.poll(async () => (await json<{ live: unknown }>(page.request, "/api/creators/me/live")).live).toBeNull();
  // ...and the discarded workout isn't published as a drop.
  const me = await json<{ channel: { drops?: Array<{ workoutLogId?: number }> } | null; drops?: Array<{ workoutLogId?: number }> }>(page.request, "/api/creators/me");
  const drops = me.drops ?? me.channel?.drops ?? [];
  expect(drops).toEqual([]);
});
