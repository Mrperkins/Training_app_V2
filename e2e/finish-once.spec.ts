/**
 * Finishing is a transition, not a flag (Session B, 2026-12-05).
 *
 * PATCH /api/workout-logs/:id ran every completion side effect (public
 * "workout_completed" feed event, personal_record events, AI inbox insights,
 * creator-drop completions) whenever the body said `isFinished: true`, even
 * when the log was already finished. A second Finish from another tab, a
 * retried request or two concurrent requests posted the session, and its PR,
 * to friends twice. Now the side effects run only on the one request that
 * actually moves the log from in progress to finished.
 *
 * Also: the athlete's data export derives "personalRecords" from its set
 * logs. Since #44 the export keeps discarded workouts (marked discardedAt),
 * so a discarded 140 lb attempt was listed as her squat PR, and sets she
 * never completed counted too. Records now come from completed sets of
 * workouts that weren't discarded, like every other PR reader.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, json } from "./support";

type ProgRow = { id: number; exerciseId: number };
type FeedEvent = { type: string; payload: { workoutLogId?: number; exerciseId?: number; weight?: number } | null };

async function squatSession(page: Page) {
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
  };
  const finish = (id: number) => page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
  return { squat, startLog, logSet, finish };
}

test("Finishing a workout twice (second tab, retry, concurrent taps) posts it to the feed once", async ({ page }) => {
  const { squat, startLog, logSet, finish } = await squatSession(page);

  // Baseline: 3 × 10 @ 100, finished once.
  const first = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(first, n, 100);
  expect((await finish(first)).ok()).toBeTruthy();

  // A heavier session (a PR), finished, then "finished" again from a second tab.
  const second = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(second, n, 110);
  expect((await finish(second)).ok()).toBeTruthy();
  const again = await finish(second);
  expect(again.ok(), await again.text()).toBeTruthy(); // harmless for the client, but no side effects

  // Two Finish requests at the same moment.
  const third = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(third, n, 115);
  const both = await Promise.all([finish(third), finish(third)]);
  for (const r of both) expect(r.ok(), await r.text()).toBeTruthy();

  // Side effects are fire-and-forget: give them a moment.
  await page.waitForTimeout(2000);
  const feed = await json<FeedEvent[]>(page.request, "/api/social/feed");
  const completedFor = (id: number) => feed.filter(e => e.type === "workout_completed" && e.payload?.workoutLogId === id);
  expect(completedFor(first)).toHaveLength(1);
  expect(completedFor(second), "second Finish re-posted the session").toHaveLength(1);
  expect(completedFor(third), "concurrent Finish posted the session twice").toHaveLength(1);

  // One PR event per real PR: 110 (over 100) and 115 (over 110).
  const prs = feed.filter(e => e.type === "personal_record" && e.payload?.exerciseId === squat.exerciseId);
  expect(prs.map(p => p.payload?.weight).sort()).toEqual([110, 115]);
});

test("A Finish whose save fails leaves the workout in progress, so a retry still completes it (Codex on #45)", async ({ page }) => {
  const { startLog, logSet } = await squatSession(page);
  const id = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(id, n, 100);

  // Valid for the request schema, but out of range for the integer column: the save fails.
  const bad = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true, duration: 2_147_483_648 } });
  // The request's fault, so 400, not 500 (Session B 2026-12-26), and no SQL in the answer.
  expect(bad.status(), await bad.text()).toBe(400);
  expect(await bad.json()).toEqual({ message: "A number is out of range." });
  // Nothing was committed: it is still the workout in progress...
  expect((await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress"))?.id).toBe(id);

  // ...so the corrected retry is the real Finish, and it is announced once.
  const good = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true, duration: 45 } });
  expect(good.ok(), await good.text()).toBeTruthy();
  expect((await good.json() as { duration: number | null }).duration).toBe(45);
  await page.waitForTimeout(2000);
  const feed = await json<FeedEvent[]>(page.request, "/api/social/feed");
  expect(feed.filter(e => e.type === "workout_completed" && e.payload?.workoutLogId === id)).toHaveLength(1);
});

test("The data export's personal records ignore discarded workouts and uncompleted sets", async ({ page }) => {
  const { squat, startLog, logSet, finish } = await squatSession(page);

  // A finished session: 3 × 10 @ 100, plus a planned 200 she never completed.
  const done = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(done, n, 100);
  await logSet(done, 4, 200, false);
  expect((await finish(done)).ok()).toBeTruthy();

  // Two heavy sets, then the session is discarded.
  const abandoned = await startLog();
  await logSet(abandoned, 1, 140);
  await logSet(abandoned, 2, 140);
  const d = await page.request.post(`/api/workout-logs/${abandoned}/discard`);
  expect(d.status(), await d.text()).toBe(200);

  type Export = {
    workoutLogs: Array<{ id: number; discardedAt: string | null }>;
    personalRecords: Array<{ exerciseId: number; weight: number; reps: number }>;
  };
  const exp = await json<Export>(page.request, "/api/me/export");
  // The discarded session is still in her export (nothing deleted)...
  expect(exp.workoutLogs.find(w => w.id === abandoned)?.discardedAt).toBeTruthy();
  // ...but it isn't her record, and neither is a set she didn't do.
  const squatPr = exp.personalRecords.find(p => p.exerciseId === squat.exerciseId);
  expect(squatPr?.weight).toBe(100);
});
