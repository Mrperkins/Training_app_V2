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
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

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

test("A coach's PR alert waits for the finished session; an in-progress set is not a PR yet", async ({ browser }) => {
  const coach = await (await browser.newContext()).newPage();
  const page = await (await browser.newContext()).newPage();

  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const invite = await coach.request.post("/api/coach/invite");
  expect(invite.ok(), await invite.text()).toBeTruthy();
  const { token } = await invite.json() as { token: string };

  const { day1 } = await athleteWithProgram(page);
  const accept = await page.request.post(`/api/coach/invite/${token}/accept`);
  expect(accept.ok(), await accept.text()).toBeTruthy();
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
  type Alert = { type: string; workoutLogId: number | null; payload: { recentE1rm?: number; priorE1rm?: number } | null };
  const prAlerts = async () => {
    const scan = await coach.request.post("/api/coach/alerts/scan");
    expect(scan.ok(), await scan.text()).toBeTruthy();
    return (await json<Alert[]>(coach.request, "/api/coach/alerts")).filter(a => a.type === "pr");
  };

  // A finished session: 3 × 10 @ 100.
  const done = await startLog();
  for (let n = 1; n <= 3; n++) await logSet(done, n, 100);
  await finish(done);

  // Today, mid-workout: one set at 120. Not a finished session, so no PR alert yet.
  // (Before the fix the scan read this partial session as the latest and
  // opened a PR alert from its first set, which then blocked the real one.)
  const today = await startLog();
  await logSet(today, 1, 120);
  expect(await prAlerts()).toEqual([]);

  // She finishes the session, with a heavier top set: now the coach gets one PR alert for the whole session.
  await logSet(today, 2, 120);
  await logSet(today, 3, 125);
  await finish(today);
  const after = await prAlerts();
  expect(after).toHaveLength(1);
  expect(after[0].workoutLogId).toBe(today);
  expect(Math.round(after[0].payload!.recentE1rm!)).toBe(Math.round(125 * (1 + 10 / 30)));
  expect(Math.round(after[0].payload!.priorE1rm!)).toBe(Math.round(100 * (1 + 10 / 30)));
});
