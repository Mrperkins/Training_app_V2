/**
 * The Schedule's past-day card tells the truth about what she logged
 * (Session B, 2026-12-15).
 *
 * Since #58 a swapped slot's sets are stored as the replacement exercise.
 * The past-day card on /schedule still matched logged sets to the plan by
 * the slot's ORIGINAL exercise, so after a Back Squat → Air Squat swap the
 * day read "Back Squat · 0 of 3 sets · Not logged" and her air squats were
 * nowhere on the card, although the day was marked completed.
 *
 * It also printed stored pounds as bare numbers and labelled volume "lb"
 * for a kilogram athlete (an 80 kg set read "176.37×5").
 *
 * The spec backdates its own throwaway rows so the session is a past day.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, evidence, json } from "./support";
import { LB_PER_KG } from "../shared/weight-entry";

function testDb(): pg.Client {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("schedule-history.spec needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to backdate rows on non-local database host ${host}`);
  // Timestamps are stored without a zone; read and write them as the server does (UTC).
  return new pg.Client({ connectionString: url, options: "-c TimeZone=UTC" });
}

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday of the previous week, local noon: the first day of a program she started then. */
function lastWeeksMonday(): Date {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow - 7);
  return d;
}

type Row = { id: number; exerciseId: number; sets: number };

/**
 * An athlete who started her program last Monday and finished Day 1 that
 * day, with its first slot swapped. Returns the past day and the rows.
 */
async function pastSessionWith(page: Page, db: pg.Client, opts: { unit: "kg" | "lb"; swapTo?: string; weightKg?: number; setsBeforeSwapLb?: { sets: number; weightLb: number } }) {
  const { day1 } = await athleteWithProgram(page);
  if (opts.unit === "kg") {
    expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  }
  const rows = await json<Row[]>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const [first] = rows;
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const exercises = await json<Array<{ id: number; name: string }>>(page.request, "/api/exercises");
  const nameOf = (id: number) => exercises.find(e => e.id === id)!.name;

  let loggedId = first.exerciseId;
  if (opts.swapTo) {
    const replacement = exercises.find(e => e.name === opts.swapTo);
    expect(replacement, `${opts.swapTo} is in the catalog`).toBeTruthy();
    const sw = await page.request.post(`/api/user-programs/${active.id}/swaps`, {
      data: { programExerciseId: first.id, originalExerciseId: first.exerciseId, replacementExerciseId: replacement!.id, reason: "e2e" },
    });
    expect(sw.ok(), await sw.text()).toBeTruthy();
    loggedId = replacement!.id;
  }

  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const { id: logId } = await log.json() as { id: number };
  const weight = opts.weightKg != null ? Number((opts.weightKg * LB_PER_KG).toFixed(3)) : null;
  for (let n = 1; n <= first.sets; n++) {
    const s = await page.request.post("/api/set-logs", {
      // Sets done before she swapped are the original lift, with its load.
      data: n <= (opts.setsBeforeSwapLb?.sets ?? 0)
        ? { workoutLogId: logId, programExerciseId: first.id, exerciseId: first.exerciseId, setNumber: n, weight: opts.setsBeforeSwapLb!.weightLb, reps: 5, rpe: 8, completed: true }
        : { workoutLogId: logId, programExerciseId: first.id, exerciseId: loggedId, setNumber: n, weight, reps: 5, rpe: 7, completed: true },
    });
    expect(s.ok(), await s.text()).toBeTruthy();
  }
  expect((await page.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true } })).ok()).toBeTruthy();

  // She started last Monday and did Day 1 that day.
  const day = lastWeeksMonday();
  await db.query("UPDATE user_programs SET started_at = $1 WHERE id = $2", [day.toISOString(), active.id]);
  await db.query("UPDATE workout_logs SET started_at = $1, completed_at = $1 WHERE id = $2", [day.toISOString(), logId]);

  return { day, first, rows, originalName: nameOf(first.exerciseId), loggedName: nameOf(loggedId) };
}

async function openDay(page: Page, day: Date) {
  await page.goto("/schedule");
  // The calendar opens on this month; the past day may sit in the previous one.
  await expect(page.locator('[data-testid^="day-cell-"]').first()).toBeVisible({ timeout: 30_000 });
  const now = new Date();
  const monthsBack = (now.getFullYear() - day.getFullYear()) * 12 + now.getMonth() - day.getMonth();
  for (let i = 0; i < monthsBack; i++) await page.getByTestId("button-prev-month").click();
  const cell = page.getByTestId(`day-cell-${keyOf(day)}`);
  await expect(cell).toHaveAttribute("data-status", "completed", { timeout: 20_000 });
  await cell.click();
  const card = page.getByTestId("card-session-detail");
  await expect(card).toBeVisible();
  return card;
}

test.describe("Schedule past-day card (real backend, backdated rows)", () => {
  let db: pg.Client;
  test.beforeAll(async () => { db = testDb(); await db.connect(); });
  test.afterAll(async () => { await db?.end(); });

  test("a swapped slot shows the lift she did and its sets, not '0 of 3 · Not logged'", async ({ page }) => {
    const { day, first, originalName, loggedName } = await pastSessionWith(page, db, { unit: "lb", swapTo: "Air Squat" });
    expect(originalName).not.toBe(loggedName);
    const card = await openDay(page, day);

    const row = card.getByTestId(`row-exercise-${first.id}`);
    // On main: "Back Squat · 0 of 3 sets" and "Not logged".
    await expect(row).toContainText(loggedName);
    await expect(row).toContainText(`${first.sets} of ${first.sets} sets`);
    await expect(row).not.toContainText("Not logged");
    await expect(card.getByTestId(`logged-sets-${first.id}`)).toBeVisible();
    // It says what was planned, so the swap is explainable.
    await expect(row).toContainText(`swapped from ${originalName}`);
    await row.scrollIntoViewIfNeeded();
    await evidence(page, "schedule-past-day-swapped-slot");
    // The longer row still fits the narrowest phone.
    await page.setViewportSize({ width: 320, height: 720 });
    await row.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await evidence(page, "schedule-past-day-swapped-slot-320");
  });

  // Codex review of #59: a slot can hold two lifts (a set before the swap,
  // the rest after). The card must not label the weighted back squat as an
  // air squat.
  test("a slot swapped mid-exercise shows each lift with its own sets", async ({ page }) => {
    const { day, first, originalName, loggedName } = await pastSessionWith(page, db, {
      unit: "lb", swapTo: "Air Squat", setsBeforeSwapLb: { sets: 1, weightLb: 225 },
    });
    const card = await openDay(page, day);
    const row = card.getByTestId(`row-exercise-${first.id}`);
    await expect(row).toContainText(`${originalName} → ${loggedName}`);
    await expect(row).toContainText(`${first.sets} of ${first.sets} sets`);
    const exercises = await json<Array<{ id: number; name: string }>>(page.request, "/api/exercises");
    const idOf = (name: string) => exercises.find(e => e.name === name)!.id;
    const original = card.getByTestId(`logged-sets-${first.id}-${idOf(originalName)}`);
    const swapped = card.getByTestId(`logged-sets-${first.id}-${idOf(loggedName)}`);
    await expect(original).toContainText(originalName);
    await expect(original).toContainText("225×5");
    await expect(swapped).toContainText(loggedName);
    await expect(swapped).not.toContainText("225");
    // Her original lift is in the slot, so it isn't "swapped from" anything.
    await expect(row).not.toContainText("swapped from");
    await row.scrollIntoViewIfNeeded();
    await evidence(page, "schedule-past-day-mid-exercise-swap");
  });

  test("a kilogram athlete's past sets and volume read in kg", async ({ page }) => {
    const { day, first } = await pastSessionWith(page, db, { unit: "kg", weightKg: 80 });
    const card = await openDay(page, day);
    // On main: "176.37×5" and "… lb".
    await expect(card.getByTestId(`logged-sets-${first.id}`)).toContainText("80×5");
    await expect(card.getByTestId(`logged-sets-${first.id}`)).not.toContainText("176");
    const volumeKg = 80 * 5 * first.sets;
    await expect(card.getByTestId("stat-log-volume")).toContainText(`${volumeKg.toLocaleString("en-US")} kg`);
  });
});
