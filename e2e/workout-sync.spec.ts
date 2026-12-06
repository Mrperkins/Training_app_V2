/**
 * Workout sync edge cases found in Session B's review of #46 (2026-12-06).
 *
 * 1. Two tabs on the workout, a set queued offline, the network comes back:
 *    every tab gets the "online" event and drains the shared on-device queue
 *    at once. Each read the queue and the stored sets before either posted,
 *    so the one set was stored twice. The drain now holds a cross-tab lock
 *    (Web Locks), so the second tab finds the queue already empty.
 * 2. The logger finished the session, then moved the program to the next day
 *    with a second request. If the connection dropped between the two, the
 *    session was finished but the program stayed on the day she had just
 *    trained, and the toast said it would "sync on next open" (nothing did):
 *    she was served the same workout again. The finish request now moves the
 *    program itself, once, only when it is the request that finishes it.
 *    Codex review on #47: it moves the program that workout belongs to (not
 *    whichever program is active by then), and in the same transaction as the
 *    finish, so a failed advance leaves the session open for a retry.
 */
import { test, expect } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, evidence, json } from "./support";

type Active = { id: number; currentWeek: number; currentDay: number };

test("Two tabs open when the network comes back: a queued set is stored once", async ({ page, context }) => {
  await athleteWithProgram(page);
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");

  // The same workout open in a second tab (or the installed app plus a tab).
  const tabB = await context.newPage();
  await tabB.goto("/workout");
  await expect(tabB.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });

  await context.setOffline(true);
  await page.getByPlaceholder(/weight/i).first().fill("95");
  await logSet1.click();
  await expect(page.getByText(/1 set queued/i)).toBeVisible();

  // Signal returns: both tabs hear "online".
  await context.setOffline(false);
  await expect.poll(async () => (await json<unknown[]>(page.request, `/api/workout-logs/${log.id}/sets`)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  // Give a racing second drain time to land its post.
  await page.waitForTimeout(3000);
  const sets = await json<Array<{ weight: number; setNumber: number }>>(page.request, `/api/workout-logs/${log.id}/sets`);
  expect(sets.map(s => [s.setNumber, s.weight])).toEqual([[1, 95]]);
});

test("The connection drops right after Finish lands: the program still moves to the next day", async ({ page }) => {
  await athleteWithProgram(page);
  const before = await json<Active>(page.request, "/api/active-program");
  expect([before.currentWeek, before.currentDay]).toEqual([1, 1]);
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/weight/i).first().fill("95");
  await logSet1.click();
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  await expect.poll(async () => (await json<unknown[]>(page.request, `/api/workout-logs/${log.id}/sets`)).length).toBe(1);

  // The finish request reaches the server; every request after it is lost.
  let finishLanded = false;
  await page.route("**/api/**", async route => {
    const req = route.request();
    if (finishLanded) return route.abort("internetdisconnected");
    if (req.method() === "PATCH" && new URL(req.url()).pathname === `/api/workout-logs/${log.id}` && /"isFinished":true/.test(req.postData() ?? "")) {
      const res = await route.fetch();
      finishLanded = true;
      return route.fulfill({ response: res });
    }
    return route.continue();
  });
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect.poll(() => finishLanded, { timeout: 15_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await evidence(page, "finish-then-connection-drops");
  await expect(page.getByText(/sync on next open/i)).toHaveCount(0);
  await page.unroute("**/api/**");

  // Next open: the session is finished and the program is on day 2, not on
  // the day she just trained.
  expect(await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress")).toBeNull();
  const after = await json<Active>(page.request, "/api/active-program");
  expect([after.currentWeek, after.currentDay]).toEqual([1, 2]);
});

test("Finish moves the program once: a retried finish can't skip a day, and a plain finish doesn't move it", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  const active = await json<Active>(page.request, "/api/active-program");
  const start = async () => {
    const r = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json() as { id: number }).id;
  };

  // Logger finish, then a retry of the same request (lost reply, second tab).
  const a = await start();
  for (let i = 0; i < 2; i++) {
    const r = await page.request.patch(`/api/workout-logs/${a}`, { data: { isFinished: true, advanceProgram: true } });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  let now = await json<Active>(page.request, "/api/active-program");
  expect([now.currentWeek, now.currentDay]).toEqual([1, 2]);

  // A finish that doesn't ask for it (other callers) leaves the program where it is.
  const b = await start();
  const r = await page.request.patch(`/api/workout-logs/${b}`, { data: { isFinished: true } });
  expect(r.ok(), await r.text()).toBeTruthy();
  now = await json<Active>(page.request, "/api/active-program");
  expect([now.currentWeek, now.currentDay]).toEqual([1, 2]);
});

type UserProgram = { id: number; programId: number; currentWeek: number; currentDay: number; isActive: boolean };

test("Finish moves the program the workout belongs to, not one she switched to mid-session", async ({ page }) => {
  const { day1, program } = await athleteWithProgram(page);
  const first = await json<Active>(page.request, "/api/active-program");
  const r = await page.request.post("/api/workout-logs", { data: { userProgramId: first.id, programWorkoutId: day1.id } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const logId = (await r.json() as { id: number }).id;

  // Another tab: she starts a different program while this workout is open.
  const programs = await json<Array<{ id: number; name: string }>>(page.request, "/api/programs");
  const other = programs.find(p => p.id !== program.id)!;
  const sw = await page.request.post("/api/user-programs", { data: { programId: other.id, currentWeek: 1, currentDay: 1, isActive: true } });
  expect(sw.ok(), await sw.text()).toBeTruthy();
  const second = (await sw.json() as { id: number }).id;

  const fin = await page.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true, advanceProgram: true } });
  expect(fin.ok(), await fin.text()).toBeTruthy();
  const ups = await json<UserProgram[]>(page.request, "/api/user-programs");
  const pos = (id: number) => { const u = ups.find(x => x.id === id)!; return [u.currentWeek, u.currentDay]; };
  expect(pos(second)).toEqual([1, 1]); // untouched: she hasn't trained it
  expect(pos(first.id)).toEqual([1, 2]); // the program she trained moves on
});

test("If moving the program fails, the finish rolls back and Finish can be retried", async ({ page }) => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("this test needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to add a trigger on non-local database host ${host}`);
  const { day1 } = await athleteWithProgram(page);
  const active = await json<Active>(page.request, "/api/active-program");
  const r = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const logId = (await r.json() as { id: number }).id;

  // Make the program update fail for this athlete's program only.
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const fn = `e2e_fail_up_${active.id}`;
  try {
    await db.query(`CREATE FUNCTION ${fn}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'e2e: program update fails'; END $$ LANGUAGE plpgsql`);
    await db.query(`CREATE TRIGGER ${fn} BEFORE UPDATE ON user_programs FOR EACH ROW WHEN (OLD.id = ${active.id}) EXECUTE FUNCTION ${fn}()`);
    const fail = await page.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true, advanceProgram: true } });
    expect(fail.ok()).toBeFalsy();
    // Not finished: still the open session, program unchanged.
    expect((await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress"))?.id).toBe(logId);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${fn} ON user_programs`);
    await db.query(`DROP FUNCTION IF EXISTS ${fn}()`);
    await db.end();
  }
  // The retry finishes it and moves the program, once.
  const retry = await page.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true, advanceProgram: true } });
  expect(retry.ok(), await retry.text()).toBeTruthy();
  expect(await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress")).toBeNull();
  const now = await json<Active>(page.request, "/api/active-program");
  expect([now.currentWeek, now.currentDay]).toEqual([1, 2]);
});
