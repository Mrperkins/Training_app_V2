/**
 * Session B 2026-12-23: what #75 (an athlete's own program is hers) left open.
 *
 * On `main` `0cb3cea` (probe: docs/evidence/2026-12-23-session-b/probe-main.txt):
 *  1. `POST /api/workout-logs` took any `programWorkoutId`. Bea opened a log
 *     on Ana's private workout; its summary listed Ana's moves, and a set of
 *     a move the plan lacked (Box Jump) was added to Ana's own program.
 *  2. A set of a move a catalog workout lacked was added to the shared
 *     catalog, so every athlete on that program was served it.
 *  3. A Train With channel's published sessions ("creator_drops", stored as
 *     library) were readable anonymously through `/api/programs/:id/workouts`,
 *     their moves by any account, and anyone could start them, though the
 *     channel itself refuses non-followers (403) and a paid channel charges.
 *
 * Synthetic accounts and text only; no real health data.
 */
import { test, expect, type Page } from "@playwright/test";
import { json, register, uniqueEmail } from "./support";

type Exercise = { id: number; name: string };
type PE = { id: number; exerciseId: number; sets: number };

async function athlete(page: Page, firstName: string) {
  await register(page, { email: uniqueEmail(firstName.toLowerCase()), firstName, intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: {
      name: firstName, sex: "female", age: 31, heightInches: 66, currentWeightLb: 150,
      goalType: "maintain", pathway: "hypertrophy", trainingExperience: "intermediate",
      daysPerWeek: 3, sessionLengthMinutes: 45, equipment: ["Full Gym"], onboardingCompleted: true,
    },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
}

async function importProgram(page: Page, name: string, description: string) {
  const res = await page.request.post("/api/programs/import", {
    data: {
      name, description, daysPerWeek: 1, totalWeeks: 4,
      workouts: [{ dayNumber: 1, dayLabel: "Day 1", exercises: [{ name: "Goblet Squat", sets: 3, reps: "10" }, { name: "Glute Bridge", sets: 3, reps: "12" }] }],
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).program as { id: number };
}

async function startAndOpen(page: Page, programId: number) {
  const started = await page.request.post("/api/user-programs", { data: { programId, currentWeek: 1, currentDay: 1, isActive: true } });
  expect(started.ok(), await started.text()).toBeTruthy();
  const up = await json<{ id: number }>(page.request, "/api/active-program");
  const [pw] = await json<Array<{ id: number }>>(page.request, `/api/programs/${programId}/workouts`);
  return { up, pw };
}

test("a workout log only opens on a workout she may read; an unplanned set never grows someone else's program or the catalog", async ({ browser }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const ana = await ctxA.newPage();
  const bea = await ctxB.newPage();
  await athlete(ana, "Ana");
  await athlete(bea, "Bea");
  const exercises = await json<Exercise[]>(ana.request, "/api/exercises");
  const boxJump = exercises.find(e => e.name === "Box Jump")!;
  expect(boxJump).toBeTruthy();

  // Ana's own program and its Day 1.
  const mine = await importProgram(ana, `Ana Rebuild ${Date.now()}`, "Built around a C-section recovery and lower back pain.");
  const { pw: anaDay } = await startAndOpen(ana, mine.id);
  const anaMovesBefore = await json<PE[]>(ana.request, `/api/program-workouts/${anaDay.id}/exercises`);

  // 1. Bea can't open a log on Ana's workout, so she can't read or grow it through one.
  const foreign = await bea.request.post("/api/workout-logs", { data: { programWorkoutId: anaDay.id, isFinished: false } });
  expect(foreign.status()).toBe(404);
  expect((await bea.request.post("/api/workout-logs", { data: { programWorkoutId: 99_999_999, isFinished: false } })).status()).toBe(404);

  // 2. The catalog: Bea's set of a move the catalog day lacks is refused, and the day is unchanged for everyone.
  const catalog = (await json<Array<{ id: number; name: string }>>(bea.request, "/api/programs")).find(p => p.name === "Fundamentals Full Body")!;
  const { up: beaUp, pw: catDay } = await startAndOpen(bea, catalog.id);
  const catBefore = await json<PE[]>(ana.request, `/api/program-workouts/${catDay.id}/exercises`);
  const notInDay = exercises.find(e => !catBefore.some(pe => pe.exerciseId === e.id))!;
  const beaLog = await bea.request.post("/api/workout-logs", { data: { userProgramId: beaUp.id, programWorkoutId: catDay.id, isFinished: false } });
  expect(beaLog.ok(), await beaLog.text()).toBeTruthy();
  const beaLogId = (await beaLog.json()).id as number;
  const unplanned = await bea.request.post("/api/set-logs", { data: { workoutLogId: beaLogId, exerciseId: notInDay.id, setNumber: 1, reps: 10, weight: 20, completed: true } });
  expect(unplanned.status()).toBe(400);
  expect((await json<PE[]>(ana.request, `/api/program-workouts/${catDay.id}/exercises`)).length).toBe(catBefore.length);
  // A planned set in the same log still saves.
  const planned = await bea.request.post("/api/set-logs", { data: { workoutLogId: beaLogId, programExerciseId: catBefore[0].id, exerciseId: catBefore[0].exerciseId, setNumber: 1, reps: 10, weight: 20, completed: true } });
  expect(planned.ok(), await planned.text()).toBeTruthy();
  expect((await bea.request.patch(`/api/workout-logs/${beaLogId}`, { data: { isFinished: true } })).ok()).toBeTruthy();

  // Her own program still grows when she adds a move to her own session.
  const anaLog = await ana.request.post("/api/workout-logs", { data: { programWorkoutId: anaDay.id, isFinished: false } });
  expect(anaLog.ok(), await anaLog.text()).toBeTruthy();
  const own = await ana.request.post("/api/set-logs", { data: { workoutLogId: (await anaLog.json()).id, exerciseId: boxJump.id, setNumber: 1, reps: 5, completed: true } });
  expect(own.ok(), await own.text()).toBeTruthy();
  expect((await json<PE[]>(ana.request, `/api/program-workouts/${anaDay.id}/exercises`)).length).toBe(anaMovesBefore.length + 1);

  // A malformed id is a 404, not a server error.
  expect((await ana.request.get("/api/program-workouts/undefined/exercises")).status()).toBe(404);

  await Promise.all([ctxA.close(), ctxB.close()]);
});

test("a Train With channel's sessions are for its creator and followers only, not the generic program routes", async ({ browser, playwright }) => {
  const ctxCr = await browser.newContext();
  const ctxF = await browser.newContext();
  const ctxO = await browser.newContext();
  const creator = await ctxCr.newPage();
  const fan = await ctxF.newPage();
  const other = await ctxO.newPage();
  const anon = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });
  await athlete(creator, "Rae");
  await athlete(fan, "Fay");
  await athlete(other, "Oli");
  const stamp = Date.now();

  // Rae's channel, and one session she publishes from a finished workout.
  const base = await importProgram(creator, `Rae Base ${stamp}`, "Rae's own block.");
  const slug = `rae-${stamp.toString(36)}`;
  expect((await creator.request.put("/api/creators/me", { data: { displayName: "Rae Lifts", slug, programId: base.id } })).ok()).toBeTruthy();
  expect((await creator.request.post("/api/creators/me/status", { data: { status: "live" } })).ok()).toBeTruthy();
  const { up, pw } = await startAndOpen(creator, base.id);
  const [pe] = await json<PE[]>(creator.request, `/api/program-workouts/${pw.id}/exercises`);
  const log = await creator.request.post("/api/workout-logs", { data: { userProgramId: up.id, programWorkoutId: pw.id, isFinished: false } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const logId = (await log.json()).id as number;
  expect((await creator.request.post("/api/set-logs", { data: { workoutLogId: logId, programExerciseId: pe.id, exerciseId: pe.exerciseId, setNumber: 1, reps: 10, weight: 40, completed: true } })).ok()).toBeTruthy();
  expect((await creator.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  // The channel auto-publishes a finished session (autoPublish is on by default).
  // Publishing it again by hand races that and can hit the one-drop-per-log
  // index (logged in DEVELOPMENT_STATE.md), so wait for the auto-published one.
  let dropId = 0;
  await expect.poll(async () => {
    const ch = await json<{ drops: Array<{ id: number }> }>(creator.request, `/api/train-with/${slug}`);
    dropId = ch.drops[0]?.id ?? 0;
    return dropId;
  }, { timeout: 15_000 }).toBeGreaterThan(0);

  // Where the session is stored (her drops program), as the channel's creator sees it.
  const dropsProgramId = await (async () => {
    const started = await fan.request.post(`/api/train-with/${slug}/follow`);
    expect(started.ok(), await started.text()).toBeTruthy();
    const s = await fan.request.post(`/api/train-with/${slug}/drops/${dropId}/start`);
    expect(s.ok(), await s.text()).toBeTruthy();
    const { userProgramId, programWorkoutId } = await s.json() as { userProgramId: number; programWorkoutId: number };
    const enrolment = await json<Array<{ id: number; programId: number }>>(fan.request, "/api/user-programs");
    return { programId: enrolment.find(u => u.id === userProgramId)!.programId, programWorkoutId };
  })();

  // The follower trains it from the channel: she reads the session and opens a log on it.
  expect((await fan.request.get(`/api/program-workouts/${dropsProgramId.programWorkoutId}/exercises`)).status()).toBe(200);
  const fanLog = await fan.request.post("/api/workout-logs", { data: { programWorkoutId: dropsProgramId.programWorkoutId, isFinished: false } });
  expect(fanLog.ok(), await fanLog.text()).toBeTruthy();
  expect((await creator.request.get(`/api/programs/${dropsProgramId.programId}/workouts`)).status()).toBe(200);

  // The channel refuses a non-follower; the generic routes now agree.
  expect((await other.request.get(`/api/train-with/${slug}/drops/${dropId}`)).status()).toBe(403);
  expect((await anon.get(`/api/programs/${dropsProgramId.programId}`)).status()).toBe(404);
  expect((await anon.get(`/api/programs/${dropsProgramId.programId}/workouts`)).status()).toBe(404);
  expect((await other.request.get(`/api/programs/${dropsProgramId.programId}/workouts`)).status()).toBe(404);
  expect((await other.request.get(`/api/program-workouts/${dropsProgramId.programWorkoutId}/exercises`)).status()).toBe(404);
  expect((await other.request.post("/api/user-programs", { data: { programId: dropsProgramId.programId, currentWeek: 1, currentDay: 1, isActive: true } })).status()).toBe(404);
  expect((await other.request.post("/api/workout-logs", { data: { programWorkoutId: dropsProgramId.programWorkoutId, isFinished: false } })).status()).toBe(404);
  // Not as a plan for the follower either: she trains sessions from the channel.
  expect((await fan.request.post("/api/user-programs", { data: { programId: dropsProgramId.programId, currentWeek: 1, currentDay: 1, isActive: true } })).status()).toBe(404);

  // After she unfollows, the sessions close to her too.
  expect((await fan.request.post(`/api/train-with/${slug}/unfollow`)).ok()).toBeTruthy();
  expect((await fan.request.get(`/api/programs/${dropsProgramId.programId}/workouts`)).status()).toBe(404);

  await anon.dispose();
  await Promise.all([ctxCr.close(), ctxF.close(), ctxO.close()]);
});
