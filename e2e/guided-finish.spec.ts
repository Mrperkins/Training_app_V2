/**
 * Guided video-coach session: finishing the last set must finish the workout
 * the same way the logger's Finish does (Session B, 2026-12-11).
 *
 * The guided page saved its sets, then sent `PATCH /api/workout-logs/:id
 * { duration }` (no `isFinished`) and a second client-computed PATCH that
 * moved the *active* program to the next day. So a guided session:
 *  - was never finished history (Last Session, progression and PRs read
 *    finished workouts only) and stayed the athlete's open workout;
 *  - moved the program with a separate request that could be lost (the
 *    two-request pattern fixed for the logger in #47), and moved her own
 *    program even when the session was a creator's train-with session.
 * Review of the fix: the duration must be the whole workout (from the log's
 * start, like the logger), and the exercise counts must be counted, not
 * assumed.
 *
 * Seam: the camera and the pose model are test doubles, so the page can run
 * here (storage.googleapis.com, where the model lives, is unreachable). A
 * canvas stream stands in for the camera, and the lazily loaded MediaPipe
 * chunk is served as a stub whose PoseLandmarker sees nobody (0 reps). The
 * backend, database and every request the page sends are real.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, evidence, json } from "./support";

// The app's service worker would fetch the MediaPipe chunk itself, out of
// page.route's reach.
test.use({ serviceWorkers: "block" });

type Active = { id: number; currentWeek: number; currentDay: number };
type PE = { id: number; exerciseId: number; sets: number; orderIndex: number; reps: string };

/** The guided page's target reps for an exercise ("8-10" → 10). */
const targetReps = (pe: PE) => Math.max(...(pe.reps.match(/\d+/g) ?? ["10"]).map(Number));

/**
 * The pose stub sees nobody, so Finish counts 0 reps. Since 2026-12-13 the
 * page asks for her reps instead of storing a completed 0-rep set; she enters
 * the reps she did (here, the target) and saves.
 */
async function saveZeroRepSet(page: Page, reps: number) {
  await expect(page.getByTestId("panel-zero-rep-prompt")).toBeVisible();
  await page.getByTestId("input-zero-rep-reps").fill(String(reps));
  await page.getByTestId("button-zero-rep-save").click();
}
type Log = { id: number; isFinished: boolean | null; discardedAt: string | null; duration: number | null; endedEarly: boolean | null; exercisesCompleted: number | null; exercisesTotal: number | null; userProgramId: number | null };

const POSE_STUB = `
export const PoseLandmarker = {
  async createFromOptions() {
    return { detectForVideo() { return { landmarks: [], worldLandmarks: [] }; }, setOptions() {}, close() {} };
  },
};`;

function testDb(): pg.Client {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("guided-finish.spec needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to edit rows on non-local database host ${host}`);
  // UTC sessions, like the app (server/db.ts): timestamps are stored without a zone.
  return new pg.Client({ connectionString: url, options: "-c TimeZone=UTC" });
}

async function fakeCameraAndPose(page: Page) {
  await page.addInitScript(() => {
    const md = navigator.mediaDevices ?? ((navigator as any).mediaDevices = {});
    md.getUserMedia = async () => {
      const c = document.createElement("canvas");
      c.width = 640; c.height = 480;
      const g = c.getContext("2d")!;
      setInterval(() => { g.fillStyle = "#333"; g.fillRect(0, 0, 640, 480); }, 100);
      return (c as any).captureStream(15);
    };
  });
  await page.route(/\/assets\/vision_bundle-[^/]+\.js$/, route =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: POSE_STUB }));
}

/** Logs every set of the workout through the API except the very last one. */
async function logAllButLastSet(page: Page, logId: number, programWorkoutId: number): Promise<PE[]> {
  const pes = (await json<PE[]>(page.request, `/api/program-workouts/${programWorkoutId}/exercises`))
    .sort((a, b) => a.orderIndex - b.orderIndex);
  expect(pes.length).toBeGreaterThan(0);
  for (const [i, pe] of pes.entries()) {
    const sets = i === pes.length - 1 ? pe.sets - 1 : pe.sets;
    for (let n = 1; n <= sets; n++) {
      const r = await page.request.post("/api/set-logs", {
        data: { workoutLogId: logId, programExerciseId: pe.id, exerciseId: pe.exerciseId, setNumber: n, weight: 50, reps: 8, rpe: 7, completed: true },
      });
      expect(r.ok(), await r.text()).toBe(true);
    }
  }
  return pes;
}

function recordWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", req => {
    if (req.method() === "PATCH" && /\/api\/(workout-logs|user-programs)\//.test(req.url())) {
      writes.push(`${new URL(req.url()).pathname} ${req.postData()}`);
    }
  });
  return writes;
}

/** On the guided page: camera on, then the last set, start to finish. */
async function finishLastGuidedSet(page: Page) {
  await page.getByTestId("button-start-camera").click();
  const start = page.getByTestId("button-start-tracking");
  const intro = page.getByTestId("button-voice-intro-continue");
  await expect(start).toBeEnabled({ timeout: 30_000 });
  // The first-run voice intro may open over the page.
  if (await intro.isVisible()) await intro.click();
  await expect(intro).toBeHidden();
  await start.click();
  await page.getByTestId("button-finish-set").click();
  await saveZeroRepSet(page, 8);
  await page.waitForURL(/\/workout\?summary=/, { timeout: 20_000 });
  await expect(page.getByTestId("screen-guided-workout-summary")).toBeVisible({ timeout: 15_000 });
}

function finishRequest(writes: string[], logId: number) {
  const finishes = writes.filter(w => w.startsWith(`/api/workout-logs/${logId} `));
  expect(finishes).toHaveLength(1);
  return JSON.parse(finishes[0].split(" ").slice(1).join(" "));
}

test("Finishing a guided video-coach session finishes the workout and moves the program once, in one request", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  const pes = await logAllButLastSet(page, log.id, day1.id);

  // She started the workout 40 minutes ago in the logger and switched to the
  // camera for the last set.
  const db = testDb();
  await db.connect();
  try {
    await db.query("update workout_logs set started_at = now() - interval '40 minutes' where id = $1", [log.id]);
  } finally { await db.end(); }

  await fakeCameraAndPose(page);
  const writes = recordWrites(page);
  await page.goto(`/video-coach?guided=1&workoutLogId=${log.id}&programWorkoutId=${day1.id}`);
  await finishLastGuidedSet(page);
  await evidence(page, "guided-finish-summary");
  // The summary shows (and shares) the saved duration, not the copy of the
  // workout the guided page read before finishing it (Codex on #51).
  await expect(page.getByTestId("text-summary-duration")).toHaveText(/^(39|40|41)$/);

  // Finished history, not an open workout, with the whole workout's numbers.
  const after = await json<Log>(page.request, `/api/workout-logs/${log.id}`);
  expect(after.isFinished).toBe(true);
  expect(after.discardedAt).toBeNull();
  expect(after.duration).toBeGreaterThanOrEqual(39);
  expect(after.duration).toBeLessThanOrEqual(41);
  expect([after.exercisesCompleted, after.exercisesTotal, after.endedEarly]).toEqual([pes.length, pes.length, false]);
  const open = await page.request.get("/api/workout-logs/in-progress");
  expect(open.ok() ? await open.json() : null).toBeFalsy();

  // The program moved to day 2, once, by the finish request itself.
  const active = await json<Active>(page.request, "/api/active-program");
  expect([active.currentWeek, active.currentDay]).toEqual([1, 2]);
  expect(writes.filter(w => w.startsWith("/api/user-programs/"))).toEqual([]);
  expect(finishRequest(writes, log.id)).toMatchObject({ isFinished: true, advanceProgram: true });
});

test("A guided finish of a creator's train-with session (opened from the logger) moves no program", async ({ page }) => {
  const { program: own } = await athleteWithProgram(page);
  // A train-with session runs an inactive enrolment (created beside her active
  // program, as server/train-with.ts does) through the logger. Inserted
  // directly: POST /api/user-programs deactivates her own program.
  const programs = await json<Array<{ id: number; name: string }>>(page.request, "/api/programs");
  const other = programs.find(p => p.id !== own.id)!;
  const me = await json<{ id: string }>(page.request, "/api/auth/user");
  const db = testDb();
  await db.connect();
  let enrolment: { id: number };
  try {
    enrolment = (await db.query(
      "insert into user_programs (user_id, program_id, current_week, current_day, is_active) values ($1, $2, 1, 1, false) returning id",
      [me.id, other.id])).rows[0];
  } finally { await db.end(); }
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${other.id}/workouts`);
  const pw = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;

  await fakeCameraAndPose(page);
  await page.goto(`/workout?up=${enrolment.id}&pw=${pw.id}`);
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  const log = await json<Log>(page.request, "/api/workout-logs/in-progress");
  expect(log.userProgramId).toBe(enrolment.id);
  await logAllButLastSet(page, log.id, pw.id);
  await page.reload();
  await expect(page.getByTestId("button-exercise-overflow").first()).toBeVisible({ timeout: 30_000 });

  // The logger's own link to the camera coach.
  const writes = recordWrites(page);
  await page.getByTestId("button-exercise-overflow").first().click();
  await page.getByTestId("button-video-coach").click();
  await page.waitForURL(/\/video-coach\?guided=1/);
  expect(new URL(page.url()).searchParams.get("trainWith")).toBe("1");
  await finishLastGuidedSet(page);

  expect((await json<Log>(page.request, `/api/workout-logs/${log.id}`)).isFinished).toBe(true);
  expect(finishRequest(writes, log.id)).toMatchObject({ isFinished: true, advanceProgram: false });
  expect(writes.filter(w => w.startsWith("/api/user-programs/"))).toEqual([]);
  const mine = await json<Array<{ id: number; currentWeek: number; currentDay: number }>>(page.request, "/api/user-programs");
  expect(mine.find(p => p.id === enrolment.id)).toMatchObject({ currentWeek: 1, currentDay: 1 });
  const active = await json<Active>(page.request, "/api/active-program");
  expect([active.currentWeek, active.currentDay]).toEqual([1, 1]);
});

// Session A 2026-12-12 (cold review of the one-row-per-set change): moving to
// the next exercise reset the guided set counter to 0, so the first guided set
// of an exercise she had already started in the logger was stored as set 1.
// The server now keeps one row per set number, so that replaced her logged
// set 1. The stored number now follows the sets the workout already has.
test("A guided set on an exercise she already started in the logger is a new set, not a replacement", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  const pes = (await json<PE[]>(page.request, `/api/program-workouts/${day1.id}/exercises`)).sort((a, b) => a.orderIndex - b.orderIndex);
  expect(pes.length).toBeGreaterThan(1);
  const [a, b] = pes;
  const post = (pe: PE, n: number, weight: number, reps: number) => page.request.post("/api/set-logs", {
    data: { workoutLogId: log.id, programExerciseId: pe.id, exerciseId: pe.exerciseId, setNumber: n, weight, reps, rpe: 7, completed: true },
  });
  // Exercise A: all but its last set. Exercise B: set 1 only (100 × 10).
  for (let n = 1; n < a.sets; n++) expect((await post(a, n, 50, 8)).ok()).toBe(true);
  expect((await post(b, 1, 100, 10)).ok()).toBe(true);

  await fakeCameraAndPose(page);
  await page.goto(`/video-coach?guided=1&workoutLogId=${log.id}&programWorkoutId=${day1.id}`);
  await page.getByTestId("button-start-camera").click();
  const start = page.getByTestId("button-start-tracking");
  const intro = page.getByTestId("button-voice-intro-continue");
  await expect(start).toBeEnabled({ timeout: 30_000 });
  if (await intro.isVisible()) await intro.click();
  await expect(intro).toBeHidden();
  // A's last set, then the page moves on to B.
  await start.click();
  await page.getByTestId("button-finish-set").click();
  await saveZeroRepSet(page, 8);
  await expect.poll(async () => (await json<Array<{ programExerciseId: number }>>(page.request, `/api/workout-logs/${log.id}/sets`))
    .filter(s => s.programExerciseId === a.id).length, { timeout: 15_000 }).toBe(a.sets);
  // B's first guided set: once the page has moved on to B (it counts her
  // logged set: "Set 2"), past the rest between exercises.
  await expect(page.getByText(/^Set 2 of \d+ · target/)).toBeVisible({ timeout: 15_000 });
  // The page ignores Finish until its 1.5 s hand-over to the next exercise
  // has run (the refreshed set list can show B a moment earlier).
  await page.waitForTimeout(2_000);
  const skipRest = page.getByTestId("button-skip-rest");
  if (await skipRest.isVisible()) await skipRest.click();
  await expect(skipRest).toBeHidden();
  await expect(start).toBeEnabled({ timeout: 15_000 });
  await start.click();
  const posted = page.waitForResponse(r => r.url().endsWith("/api/set-logs") && r.request().method() === "POST", { timeout: 15_000 });
  await page.getByTestId("button-finish-set").click();
  await saveZeroRepSet(page, targetReps(b));
  expect((await posted).status()).toBe(200);

  await expect.poll(async () => (await json<Array<{ programExerciseId: number; setNumber: number; weight: number; reps: number }>>(page.request, `/api/workout-logs/${log.id}/sets`))
    .filter(s => s.programExerciseId === b.id).map(s => [s.setNumber, s.weight, s.reps]).sort((x, y) => x[0] - y[0]), { timeout: 15_000 })
    .toEqual([[1, 100, 10], [2, 100, targetReps(b)]]);
});

// Session A 2026-12-13 (B's P3 from 2026-12-11): with nobody in frame the
// camera counts 0 reps, and Finish Set stored a completed 0-rep set (it counted
// toward the exercise's sets and moved the page on). Now the page asks: she
// enters the reps she did, or goes back to the set and nothing is stored.
test("Guided: Finish with 0 counted reps asks for her reps and never stores a 0-rep set", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  const [first] = (await json<PE[]>(page.request, `/api/program-workouts/${day1.id}/exercises`)).sort((a, b) => a.orderIndex - b.orderIndex);
  const setPosts: string[] = [];
  page.on("request", r => { if (r.method() === "POST" && r.url().endsWith("/api/set-logs")) setPosts.push(r.postData() ?? ""); });

  await fakeCameraAndPose(page);
  await page.goto(`/video-coach?guided=1&workoutLogId=${log.id}&programWorkoutId=${day1.id}`);
  await page.getByTestId("button-start-camera").click();
  const start = page.getByTestId("button-start-tracking");
  const intro = page.getByTestId("button-voice-intro-continue");
  await expect(start).toBeEnabled({ timeout: 30_000 });
  if (await intro.isVisible()) await intro.click();
  await expect(intro).toBeHidden();

  // Nobody in frame: Finish asks, and nothing is stored.
  await start.click();
  await expect(page.getByTestId("button-finish-set")).toHaveText(/0 reps/);
  await page.getByTestId("button-finish-set").click();
  const prompt = page.getByTestId("panel-zero-rep-prompt");
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText("didn't count any reps");
  // Blank (a one-tap default would invent reps), focus on the question, Save off.
  await expect(page.getByTestId("input-zero-rep-reps")).toHaveValue("");
  // No grey target in the field either: it read as a filled-in value.
  await expect(page.getByTestId("input-zero-rep-reps")).not.toHaveAttribute("placeholder");
  await expect(page.locator("#zero-rep-title")).toBeFocused();
  // Only the question is a live region. On main the whole panel was
  // aria-live="assertive", so every keystroke re-announced "Save set · N reps".
  await expect(page.locator("#zero-rep-title")).toHaveAttribute("aria-live", "polite");
  await expect(prompt).not.toHaveAttribute("aria-live", /.+/);
  expect(await page.getByTestId("button-zero-rep-save").evaluate(el => !!el.closest("[aria-live]"))).toBe(false);
  await expect(page.getByTestId("button-zero-rep-save")).toBeDisabled();
  await evidence(page, "guided-zero-rep-prompt");

  // "Back to set": nothing saved, the same set is still next.
  await page.getByTestId("button-zero-rep-back").click();
  await expect(prompt).toBeHidden();
  await expect(start).toHaveText(/Start Set 1/);
  await expect(start).toBeFocused();
  await page.waitForTimeout(500);
  expect(setPosts).toEqual([]);
  expect(await json<unknown[]>(page.request, `/api/workout-logs/${log.id}/sets`)).toEqual([]);

  // Again; 0 can't be saved; she enters 7.
  await start.click();
  await page.getByTestId("button-finish-set").click();
  await expect(prompt).toBeVisible();
  const reps = page.getByTestId("input-zero-rep-reps");
  await reps.fill("0");
  await expect(page.getByTestId("button-zero-rep-save")).toBeDisabled();
  await reps.fill("7");
  await expect(page.getByTestId("button-zero-rep-save")).toHaveText("Save set · 7 reps");
  await page.getByTestId("button-zero-rep-save").click();
  await expect(prompt).toBeHidden();

  await expect.poll(async () => (await json<Array<{ programExerciseId: number; setNumber: number; reps: number; completed: boolean }>>(page.request, `/api/workout-logs/${log.id}/sets`))
    .map(s => [s.programExerciseId, s.setNumber, s.reps, s.completed]), { timeout: 15_000 })
    .toEqual([[first.id, 1, 7, true]]);
  expect(setPosts.map(p => JSON.parse(p).reps)).toEqual([7]);
  await expect(page.getByText(/^Set 2 of \d+ · target/)).toBeVisible();
});

// Cold review (2026-12-13): a failed save must keep her reps on screen and
// add nothing to the page's set list; the retry stores and lists one set.
test("Guided: a failed save of entered reps keeps the question open; the retry stores one set", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");

  await fakeCameraAndPose(page);
  await page.goto(`/video-coach?guided=1&workoutLogId=${log.id}&programWorkoutId=${day1.id}`);
  await page.getByTestId("button-start-camera").click();
  const start = page.getByTestId("button-start-tracking");
  const intro = page.getByTestId("button-voice-intro-continue");
  await expect(start).toBeEnabled({ timeout: 30_000 });
  if (await intro.isVisible()) await intro.click();
  await expect(intro).toBeHidden();
  await start.click();
  await page.getByTestId("button-finish-set").click();

  let fail = true;
  await page.route("**/api/set-logs", route => (fail && route.request().method() === "POST" ? route.abort("failed") : route.continue()));
  await page.getByTestId("input-zero-rep-reps").fill("6");
  await page.getByTestId("button-zero-rep-save").click();
  // Still asking, her 6 kept, nothing listed or stored, Start not offered.
  await expect(page.getByTestId("button-zero-rep-save")).toHaveText("Save set · 6 reps");
  await expect(page.getByTestId("input-zero-rep-reps")).toHaveValue("6");
  await expect(page.getByText("Completed Sets")).toHaveCount(0);
  await expect(start).toHaveCount(0);
  expect(await json<unknown[]>(page.request, `/api/workout-logs/${log.id}/sets`)).toEqual([]);

  fail = false;
  await page.getByTestId("button-zero-rep-save").click();
  await expect(page.getByTestId("panel-zero-rep-prompt")).toBeHidden();
  await expect.poll(async () => (await json<Array<{ reps: number }>>(page.request, `/api/workout-logs/${log.id}/sets`)).map(s => s.reps), { timeout: 15_000 })
    .toEqual([6]);
  await expect(page.getByText("Completed Sets")).toBeVisible();
  await expect(page.getByText(/^6 reps$/)).toHaveCount(1);
});
