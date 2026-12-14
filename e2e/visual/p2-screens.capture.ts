/**
 * P2 before/after: Today and the workout logger, one seeded athlete, the
 * same steps on any build. Everything here is a capture, not an assertion:
 * a step a build can't do (an endpoint or control it doesn't have yet) is
 * recorded in `measurements.json` and the run carries on.
 *
 *   E2E_BASE_URL=http://localhost:5056 E2E_EVIDENCE=<dir> E2E_TAG=before \
 *     npx playwright test -c e2e/visual/capture.config.ts
 */
import { test, type Page } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";
import { athleteWithProgram, json } from "../support";

const tag = process.env.E2E_TAG ?? "after";
const dir = process.env.E2E_EVIDENCE ?? "test-results/capture";
type Row = { id: number; exerciseId: number };

test("P2 screens: Today and the logger", async ({ page }) => {
  mkdirSync(dir, { recursive: true });
  const notes: Record<string, unknown> = { tag, baseURL: test.info().project.use.baseURL };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const shot = async (name: string, fullPage = false) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${tag}-${name}.png`, fullPage });
    notes[`${name}.overflowPx`] = await overflow();
  };
  const step = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); notes[`${name}.ok`] = true; } catch (e) { notes[`${name}.error`] = String((e as Error).message).split("\n")[0]; }
  };

  const { day1 } = await athleteWithProgram(page);
  const rows = await json<Row[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);

  // 1. Today, first morning: nothing logged, no check-in.
  await page.goto("/");
  await page.waitForLoadState("networkidle").catch(() => {});
  await shot("today-1-morning", true);

  // 2. Last session: 3 × 10 at 100 lb, RPE 7, on the first exercise.
  await step("previous-session", async () => {
    const active = await json<{ id: number }>(page.request, "/api/active-program");
    const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
    const { id } = await log.json() as { id: number };
    for (let n = 1; n <= 3; n++) {
      await page.request.post("/api/set-logs", { data: { workoutLogId: id, programExerciseId: rows[0].id, exerciseId: rows[0].exerciseId, setNumber: n, weight: 100, reps: 10, rpe: 7, completed: true } });
    }
    const fin = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
    if (!fin.ok()) throw new Error(`finish ${fin.status()}`);
  });
  // Program back on day 1 so the logger opens the same session in both builds.
  await step("reset-day", async () => {
    const active = await json<{ id: number }>(page.request, "/api/active-program");
    await page.request.patch(`/api/user-programs/${active.id}`, { data: { currentWeek: 1, currentDay: 1 } });
  });

  // 3. The logger: first exercise, suggestion and Last Session.
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await step("logger-open", () => logSet1.waitFor({ timeout: 30_000 }));
  await shot("logger-1-start");

  // 4. Log set 1, then look 6 seconds later: is the rest counting down?
  await step("log-set-1", async () => {
    await page.getByPlaceholder(/weight/i).first().fill("100");
    await logSet1.click();
    await page.getByTestId("rest-timer").waitFor({ timeout: 15_000 });
  });
  await page.waitForTimeout(6_000);
  await step("rest-reading", async () => { notes["rest.after6s"] = (await page.getByTestId("text-timer-display").innerText({ timeout: 2_000 })).trim(); });
  await shot("logger-2-rest");

  // 5. Narrowest phone.
  await page.setViewportSize({ width: 320, height: 720 });
  await shot("logger-3-320");
  await page.setViewportSize({ width: 390, height: 844 });

  // 6. Finish → summary.
  await step("finish", async () => {
    // Finish Workout is on the last exercise only; End Early finishes from here.
    await page.getByTestId("button-end-early").click({ timeout: 10_000 });
    await page.getByTestId("button-confirm-end-early").click({ timeout: 10_000 });
  });
  await page.waitForTimeout(2_500);
  await shot("logger-4-summary", true);

  // 7. A rough night reported: Today and the session it opens.
  await step("check-in", async () => {
    const ci = await page.request.post("/api/daily-check-ins", { data: { sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 } });
    if (!ci.ok()) throw new Error(`check-in ${ci.status()}`);
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle").catch(() => {});
  await shot("today-2-after-checkin", true);
  await page.setViewportSize({ width: 320, height: 720 });
  await shot("today-3-320", true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workout");
  await step("deload-open", () => page.getByRole("button", { name: /log set 1\//i }).waitFor({ timeout: 30_000 }));
  await shot("logger-5-after-checkin");

  writeFileSync(`${dir}/${tag}-measurements.json`, JSON.stringify(notes, null, 2));
});
