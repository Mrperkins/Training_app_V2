/**
 * Cycle nudge across cycles, against the real backend (P1 integrity, #41).
 *
 * A luteal/menstrual baseline (×0.97) going into a follicular day (×1.03)
 * used to come back only ×1.03, so every cycle lost ~3% (205 → 200 → …).
 * The fix lets it come back as far as the normal load she has actually
 * shown in full-load sessions in the last 42 days, and no further.
 *
 * The scenario needs sessions on earlier cycle days, and the API stamps
 * `completed_at` with "now". So this spec backdates its own rows in the
 * throwaway E2E database directly (no test-only route in the app). It
 * refuses any database that isn't on this machine.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, json } from "./support";

type ProgRow = { id: number; exerciseId: number };
type Prog = { suggestedWeight: number; progressionReason: string; cycleLoadAdjustment: { multiplier: number; effectiveMultiplier: number } | null };

const DAY = 86_400_000;
const isoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10);

function testDb(): pg.Client {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("cycle-ratchet.spec needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to backdate rows on non-local database host ${host}`);
  return new pg.Client({ connectionString: url });
}

/** A cycle-tracking athlete whose cycles started 36 and 8 days ago (28-day cycle): today is follicular day 9. */
async function cycleAthlete(page: Page) {
  const { day1 } = await athleteWithProgram(page);
  expect((await page.request.post("/api/profile", { data: { sex: "female" } })).ok()).toBeTruthy();
  const opt = await page.request.patch("/api/cycle/opt-ins", { data: { trackingOptIn: true } });
  expect(opt.ok(), await opt.text()).toBeTruthy();
  for (const ago of [36, 8]) {
    const start = isoDay(ago);
    const r = await page.request.post("/api/cycle/logs", { data: { logDate: start, periodStartDate: start, cycleLengthDays: 28 } });
    expect(r.status(), await r.text()).toBe(201);
  }
  const [squat] = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  return { day1, squat, activeId: active.id, progUrl: `/api/exercises/${squat.exerciseId}/progression?targetRpe=7&targetReps=10` };
}

/** One finished full-load session of `sets` × 10 @ RPE 7, then backdated `daysAgo` days. */
async function sessionDaysAgo(page: Page, db: pg.Client, a: Awaited<ReturnType<typeof cycleAthlete>>, weight: number, daysAgo: number, sets = 3) {
  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: a.activeId, programWorkoutId: a.day1.id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const { id } = await log.json() as { id: number };
  for (let n = 1; n <= sets; n++) {
    const s = await page.request.post("/api/set-logs", {
      data: { workoutLogId: id, programExerciseId: a.squat.id, exerciseId: a.squat.exerciseId, setNumber: n, weight, reps: 10, rpe: 7, completed: true },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
  }
  const fin = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
  expect(fin.ok(), await fin.text()).toBeTruthy();
  // Midday UTC, so the UTC calendar day (the convention computeCyclePhase uses) is unambiguous.
  const at = new Date(`${isoDay(daysAgo)}T12:00:00Z`);
  const upd = await db.query("UPDATE workout_logs SET completed_at = $1, started_at = $1 WHERE id = $2", [at, id]);
  expect(upd.rowCount).toBe(1);
  return id;
}

test.describe("Cycle nudge across cycles (real backend, backdated sessions)", () => {
  let db: pg.Client;
  test.beforeAll(async () => { db = testDb(); await db.connect(); });
  test.afterAll(async () => { await db?.end(); });

  test("a luteal baseline comes back to her shown normal on a follicular day: no ~3% loss per cycle", async ({ page }) => {
    const a = await cycleAthlete(page);
    // Last cycle: follicular day 10 at 205 (normal ≈ 199), then luteal day 25 at 195 (followed the −3%).
    await sessionDaysAgo(page, db, a, 205, 27);
    await sessionDaysAgo(page, db, a, 195, 12);

    const p = await json<Prog>(page.request, a.progUrl);
    // Before #41: 195 × 1.03 → 200, so every cycle came back ~3% lower. Now: back to 205.
    expect(p.suggestedWeight).toBe(205);
    expect(p.cycleLoadAdjustment?.multiplier).toBe(1.03);
    expect(p.progressionReason).toContain("Follicular phase: today's weight is set about 3% above your usual working load.");
  });

  test("high-volume history: the evidence still reaches the previous follicular session (Codex review on #41)", async ({ page }) => {
    const a = await cycleAthlete(page);
    await sessionDaysAgo(page, db, a, 205, 27);
    // Ten 6-set luteal sessions (60 sets) push the follicular session out of the 50-set progression history.
    for (let i = 0; i < 10; i++) await sessionDaysAgo(page, db, a, 195, 12, 6);

    const p = await json<Prog>(page.request, a.progUrl);
    expect(p.suggestedWeight).toBe(205);
  });

  test("ignoring the luteal nudge never turns into a ~6% jump", async ({ page }) => {
    const a = await cycleAthlete(page);
    // Her normal is 200: follicular 206 (≈ 200 × 1.03), then a luteal session at 200 (she ignored the −3%).
    await sessionDaysAgo(page, db, a, 206, 27);
    await sessionDaysAgo(page, db, a, 200, 12);

    const p = await json<Prog>(page.request, a.progUrl);
    // Normal 200 × 1.03 = 206 → 205 on the plate grid. An unbounded de-nudge (200 ÷ 0.97 × 1.03 ≈ 212) would give 210.
    expect(p.suggestedWeight).toBe(205);
  });

  test("without full-load evidence in the window, the conservative clamp still applies", async ({ page }) => {
    const a = await cycleAthlete(page);
    // Only an old follicular session (outside 42 days) and a recent luteal one.
    await sessionDaysAgo(page, db, a, 205, 55);
    await sessionDaysAgo(page, db, a, 195, 12);

    const p = await json<Prog>(page.request, a.progUrl);
    // 195 × 1.03 ≈ 200.9 → 200: no evidence, no step past today's own nudge.
    expect(p.suggestedWeight).toBe(200);
  });
});
