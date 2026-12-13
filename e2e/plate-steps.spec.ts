/**
 * Progression suggests loads she can put on the bar, in her unit
 * (Session A, 2026-12-13).
 *
 * On `main` `bf1f3cd`:
 *  - a kilogram athlete's suggestion was rounded in pound plates: after an
 *    easy 60 kg squat it said "Increase · 61.2" (135 lb), which no kg plates
 *    make (2.5 kg steps on a barbell give 62.5), and a capped day's load
 *    was off the kg plates too;
 *  - "Increase" could repeat her load: 2.5% of 80 lb rounds back to 80, so the
 *    card read "Increase" next to the weight she already lifted.
 * Now loads are rounded to her plates (`shared/plate-step.ts`: 5/2.5 lb,
 * 2.5/1.25 kg) and an increase is at least one plate.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, evidence, json } from "./support";
import { LB_PER_KG } from "../shared/weight-entry";

type ProgRow = { id: number; exerciseId: number; reps: string; rpe: number | null };
type Prog = { suggestedWeight: number; suggestedAction: string; loadCap?: { capPct: number } };

async function finishedSession(page: Page, day1Id: number, row: ProgRow, weightLb: number, rpe: number) {
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1Id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const { id } = await log.json() as { id: number };
  for (let n = 1; n <= 3; n++) {
    const s = await page.request.post("/api/set-logs", {
      data: { workoutLogId: id, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: n, weight: weightLb, reps: 12, rpe, completed: true },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
  }
  const fin = await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } });
  expect(fin.ok(), await fin.text()).toBeTruthy();
  return id;
}

async function squatRow(page: Page, day1Id: number): Promise<ProgRow> {
  const rows = await json<ProgRow[]>(page.request, `/api/program-workouts/${day1Id}/exercises`);
  const ex = await json<{ name: string; equipment: string }>(page.request, `/api/exercises/${rows[0].exerciseId}`);
  expect(ex.equipment.toLowerCase()).toContain("barbell");
  return rows[0];
}

function progressionUrl(row: ProgRow) {
  const q = new URLSearchParams({ targetReps: row.reps });
  if (row.rpe != null) q.set("targetRpe", String(row.rpe));
  return `/api/exercises/${row.exerciseId}/progression?${q}`;
}

test("A kg athlete's increase is a kg plate load: 60 kg squat → 62.5 kg, not 61.2 kg (135 lb)", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const squat = await squatRow(page, day1.id);
  // 60 kg, typed in kg (saved as the logger saves it), easy (RPE 6), all reps.
  await finishedSession(page, day1.id, squat, Number((60 * LB_PER_KG).toFixed(3)), 6);

  const prog = await json<Prog>(page.request, progressionUrl(squat));
  expect(prog.loadCap?.capPct ?? 1).toBe(1);
  expect(prog.suggestedAction).toBe("increase");
  expect(prog.suggestedWeight / LB_PER_KG).toBeCloseTo(62.5, 2);

  await page.goto("/workout");
  await expect(page.getByTestId("badge-suggested-action")).toContainText(/increase/i, { timeout: 30_000 });
  await expect(page.getByTestId("text-suggested-weight")).toHaveText("62.5");
  await expect(page.getByTestId("text-last-session-summary")).toContainText("60 kg x 12");
  await page.getByTestId("section-suggested").scrollIntoViewIfNeeded();
  await evidence(page, "plate-steps-kg-increase");
});

test("A kg athlete's lighter-day suggestion is on a kg plate too", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const squat = await squatRow(page, day1.id);
  await finishedSession(page, day1.id, squat, Number((100 * LB_PER_KG).toFixed(3)), 8);
  // A bad night caps today's load.
  const ci = await page.request.post("/api/daily-check-ins", { data: { sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 } });
  expect(ci.ok(), await ci.text()).toBeTruthy();
  const prog = await json<Prog>(page.request, progressionUrl(squat));
  const cap = prog.loadCap?.capPct ?? 1;
  expect(cap).toBeLessThan(1);
  const kg = prog.suggestedWeight / LB_PER_KG;
  // On a 2.5 kg step and within half a step of the capped load.
  expect(Math.abs(kg - Math.round(kg / 2.5) * 2.5)).toBeLessThan(0.001);
  expect(Math.abs(kg - 100 * cap)).toBeLessThanOrEqual(1.25 + 1e-6);
});

test("Increase never repeats her load: 80 lb squat at RPE 6 → 85 lb, not 80", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  const squat = await squatRow(page, day1.id);
  await finishedSession(page, day1.id, squat, 80, 6);

  const prog = await json<Prog>(page.request, progressionUrl(squat));
  expect(prog.suggestedAction).toBe("increase");
  expect(prog.suggestedWeight).toBe(85);

  await page.goto("/workout");
  await expect(page.getByTestId("badge-suggested-action")).toContainText(/increase/i, { timeout: 30_000 });
  await expect(page.getByTestId("text-suggested-weight")).toHaveText("85");
});

// Cold review (2026-12-13): the cycle nudge is applied after the increase, so
// a lighter phase could take "Increase" back to (or below) her last load.
test("A luteal-day nudge never leaves 'Increase' next to her last load or less", async ({ page }) => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("plate-steps.spec needs DATABASE_URL (the same throwaway database the E2E server uses)");
  if (!["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname)) throw new Error("refusing a non-local database");
  const { day1 } = await athleteWithProgram(page);
  expect((await page.request.post("/api/profile", { data: { sex: "female" } })).ok()).toBeTruthy();
  expect((await page.request.patch("/api/cycle/opt-ins", { data: { trackingOptIn: true } })).ok()).toBeTruthy();
  const isoDay = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  // Cycles started 50 and 22 days ago (28 days): today is luteal day 23.
  for (const ago of [50, 22]) {
    const r = await page.request.post("/api/cycle/logs", { data: { logDate: isoDay(ago), periodStartDate: isoDay(ago), cycleLengthDays: 28 } });
    expect(r.status(), await r.text()).toBe(201);
  }
  const squat = await squatRow(page, day1.id);
  // An easy 200 lb session on follicular day 10 (13 days ago).
  const logId = await finishedSession(page, day1.id, squat, 200, 6);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const at = new Date(`${isoDay(13)}T12:00:00Z`);
    const upd = await db.query(
      "update workout_logs set completed_at = $1, started_at = $1 where id = $2", [at, logId]);
    expect(upd.rowCount).toBe(1);
  } finally { await db.end(); }

  const prog = await json<Prog & { progressionReason: string; cycleLoadAdjustment: { multiplier: number } | null }>(page.request, progressionUrl(squat));
  expect(prog.cycleLoadAdjustment?.multiplier).toBe(0.97);
  if (prog.suggestedAction === "increase") expect(prog.suggestedWeight).toBeGreaterThan(200);
  else {
    expect(prog.suggestedAction).toBe("hold");
    expect(prog.progressionReason).not.toContain("Time to increase");
    expect(prog.progressionReason).toContain("Luteal phase");
  }
});
