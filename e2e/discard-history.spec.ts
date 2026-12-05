/**
 * A discarded workout is not history (PRODUCT_CONSTITUTION non-negotiable 2:
 * labels that agree with what happened).
 *
 * "Discard and start today's" closed the log with isFinished = true, the same
 * flag as Finish. Every history reader that asks "finished?" then counted the
 * discarded session: Last Session and progression built from its sets, the
 * coach got a PR alert for it, adherence counted it as a workout, and it was
 * listed in the program's workout history. Now discard also stamps
 * `discarded_at`, and history reads skip it. The athlete's own data export
 * still contains it, marked as discarded.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

type ProgRow = { id: number; exerciseId: number };
type Progression = { suggestedWeight: number; lastSessionSummary: { weight: number } | null };

async function squatSession(page: Page) {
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
  const finish = async (id: number) => {
    const r = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
    expect(r.ok(), await r.text()).toBeTruthy();
  };
  const discard = async (id: number) => {
    const r = await page.request.post(`/api/workout-logs/${id}/discard`);
    expect(r.status(), await r.text()).toBe(200);
  };
  return { squat, active, startLog, logSet, finish, discard };
}

test("A discarded workout is not Last Session, progression baseline, adherence or workout history", async ({ page }) => {
  const { squat, active, startLog, logSet, finish, discard } = await squatSession(page);

  // A finished session: 3 × 10 @ 100.
  const done = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(done, n, 100);
  await finish(done);
  const before = await json<Progression>(page.request, `/api/exercises/${squat.exerciseId}/progression`);
  expect(before.lastSessionSummary?.weight).toBe(100);
  const adherenceBefore = await json<{ totalWorkouts: number }>(page.request, "/api/adherence");

  // A session she abandons after two heavy sets, then discards.
  const abandoned = await startLog();
  await logSet(abandoned, 1, 140);
  await logSet(abandoned, 2, 140);
  await discard(abandoned);

  // Progression and Last Session still come from the finished session.
  const after = await json<Progression>(page.request, `/api/exercises/${squat.exerciseId}/progression`);
  expect(after.lastSessionSummary?.weight).toBe(100);
  expect(after.suggestedWeight).toBe(before.suggestedWeight);
  const lastSets = await json<{ workoutLogId: number }[]>(page.request, `/api/exercises/${squat.exerciseId}/last-sets`);
  expect(lastSets.length).toBeGreaterThan(0);
  expect(lastSets.every(s => s.workoutLogId === done)).toBe(true);

  // It isn't a workout: not counted, not listed.
  const adherenceAfter = await json<{ totalWorkouts: number }>(page.request, "/api/adherence");
  expect(adherenceAfter.totalWorkouts).toBe(adherenceBefore.totalWorkouts);
  const listed = await json<{ id: number }[]>(page.request, `/api/user-programs/${active.id}/workout-logs`);
  expect(listed.map(l => l.id)).toContain(done);
  expect(listed.map(l => l.id)).not.toContain(abandoned);

  // It can't be finished or shared afterwards (both would announce it as done).
  expect((await page.request.patch(`/api/workout-logs/${abandoned}`, { data: { isFinished: true } })).status()).toBe(409);
  expect((await page.request.post("/api/social/feed/share-workout", { data: { workoutLogId: abandoned } })).status()).toBe(409);

  // Her own data export still has it, marked discarded (nothing was deleted).
  const exp = await json<{ workoutLogs?: Array<{ id: number; discardedAt: string | null }> }>(page.request, "/api/me/export");
  const rows = exp.workoutLogs ?? [];
  expect(rows.find(w => w.id === abandoned)?.discardedAt).toBeTruthy();
  expect(rows.find(w => w.id === done)?.discardedAt ?? null).toBeNull();

  // Today's workout screen: "Last session" is the finished 100, not the discarded 140.
  await page.goto("/workout");
  await expect(page.getByTestId("text-last-session-summary")).toContainText("100", { timeout: 20_000 });
  await expect(page.getByTestId("text-last-session-summary")).not.toContainText("140");
  await expect(page.getByTestId("text-prev-weight")).not.toContainText("140");
  await evidence(page, "workout-after-discard-last-session", { fullPage: true });
});

test("A coach gets no PR alert for a discarded session", async ({ browser }) => {
  const coach = await (await browser.newContext()).newPage();
  const page = await (await browser.newContext()).newPage();

  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const invite = await coach.request.post("/api/coach/invite");
  expect(invite.ok(), await invite.text()).toBeTruthy();
  const { token } = await invite.json() as { token: string };

  const { startLog, logSet, finish, discard } = await squatSession(page);
  const accept = await page.request.post(`/api/coach/invite/${token}/accept`);
  expect(accept.ok(), await accept.text()).toBeTruthy();

  type Alert = { type: string; workoutLogId: number | null; payload: { recentE1rm?: number; priorE1rm?: number } | null };
  const prAlerts = async () => {
    const scan = await coach.request.post("/api/coach/alerts/scan");
    expect(scan.ok(), await scan.text()).toBeTruthy();
    return (await json<Alert[]>(coach.request, "/api/coach/alerts")).filter(a => a.type === "pr");
  };

  const done = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(done, n, 100);
  await finish(done);

  // Two heavy sets, then discarded: no PR.
  const abandoned = await startLog();
  await logSet(abandoned, 1, 140);
  await logSet(abandoned, 2, 140);
  await discard(abandoned);
  expect(await prAlerts()).toEqual([]);

  // A real session at 105 is a PR against the finished 100 (the discarded 140 isn't a prior best).
  const next = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(next, n, 105);
  await finish(next);
  const alerts = await prAlerts();
  expect(alerts).toHaveLength(1);
  expect(alerts[0].workoutLogId).toBe(next);
  expect(Math.round(alerts[0].payload!.priorE1rm!)).toBe(Math.round(100 * (1 + 10 / 30)));
});
