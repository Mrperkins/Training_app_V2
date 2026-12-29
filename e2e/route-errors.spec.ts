/**
 * 2026-12-29 (P1, Session B's next-for-A 1 and 2).
 *
 * 1. A route's own catch block no longer answers a server error with the
 *    error's text. About 420 handlers answered `500 { message: e.message }`,
 *    so a driver error (it can name a table, a constraint and a value)
 *    reached the client. A zod `.parse()` failure answered 500 with zod's
 *    JSON; it is now a 400 that names the field.
 * 2. A pathway switch writes only the keys it changes. It replayed the whole
 *    profile it had read, so a write that landed in between (her coach
 *    setting her secondary goal) was silently undone.
 */
import { test, expect, type Browser } from "@playwright/test";
import pg from "pg";
import { evidence, json, register, uniqueEmail } from "./support";

type Profile = { pathway: string | null; secondaryGoal: string | null; secondaryGoalSetBy: string | null; hasHypertension: boolean | null };

const BASE = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 145, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

function localDb(): pg.Client {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("this test needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to touch non-local database host ${host}`);
  return new pg.Client({ connectionString: url });
}

async function athlete(browser: Browser, tag: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await register(page, { email: uniqueEmail(`rerr${tag}`), firstName: "Rae", intent: "athlete" });
  const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Rae Lin", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const id = (await json<{ id: string }>(page.request, "/api/auth/user")).id;
  return { page, id, close: () => ctx.close() };
}

test("a server error in a route answers a fixed message, never the driver's text", async ({ browser }) => {
  const a = await athlete(browser, "drv");
  const db = localDb();
  await db.connect();
  const fn = `e2e_profile_fail_${a.id.replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;
  // What a driver error can carry: a table, a constraint and a value.
  const secret = `e2e: duplicate key value violates unique constraint "users_email_key" on user_profiles (rae@example.test)`;
  try {
    await db.query(`CREATE FUNCTION ${fn}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION '${secret.replace(/'/g, "''")}'; END $$ LANGUAGE plpgsql`);
    await db.query(`CREATE TRIGGER ${fn} BEFORE UPDATE ON user_profiles FOR EACH ROW WHEN (OLD.user_id = '${a.id}') EXECUTE FUNCTION ${fn}()`);

    const sw = await a.page.request.post("/api/assessments/apply-pathway", { data: { pathway: "recomp" } });
    const swText = await sw.text();
    expect(sw.status(), swText).toBe(500);
    expect(JSON.parse(swText)).toEqual({ message: "Internal Server Error" });

    const flags = await a.page.request.patch("/api/profile/health-flags", { data: { hasHypertension: true } });
    const flagsText = await flags.text();
    expect(flags.status(), flagsText).toBe(500);
    expect(JSON.parse(flagsText)).toEqual({ message: "Failed to save health flags" });

    for (const t of [swText, flagsText]) expect(t).not.toMatch(/e2e:|users_email_key|user_profiles|example\.test|SQLSTATE|P0001/);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${fn} ON user_profiles`);
    await db.query(`DROP FUNCTION IF EXISTS ${fn}()`);
    await db.end();
  }
  // Nothing was written, and with the trigger gone the same calls succeed.
  expect((await json<Profile>(a.page.request, "/api/profile")).pathway).toBe("hypertrophy");
  expect((await a.page.request.patch("/api/profile/health-flags", { data: { hasHypertension: true } })).status()).toBe(200);
  await a.close();
});

test("a request that fails the route's schema is a 400 naming the fields, not zod's dump", async ({ browser }) => {
  const a = await athlete(browser, "zod");
  // A manual biomarker with no unit and a date that isn't one. Until
  // 2026-12-29 the body was zod's JSON dump of every issue.
  const r = await a.page.request.post("/api/healthspan/manual", { data: { key: "ldl", value: 120, unit: "", observedDate: "yesterday" } });
  const text = await r.text();
  expect(r.status(), text).toBe(400);
  expect((JSON.parse(text) as { message: string }).message).toMatch(/^Invalid request \(unit: .+; observedDate: .+\)$/);
  expect(text).not.toMatch(/"code":|"validation"|"path"|ZodError/);
  await a.close();
});

test("a pathway switch keeps her coach's secondary goal set while it ran", async ({ browser }) => {
  const a = await athlete(browser, "race");
  const coachCtx = await browser.newContext();
  const coach = await coachCtx.newPage();
  await register(coach, { email: uniqueEmail("rerrc"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await a.page.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
  const coachId = (await json<{ id: string }>(coach.request, "/api/auth/user")).id;
  expect((await json<Profile>(a.page.request, "/api/profile")).secondaryGoal).toBeNull();

  // Hold the switch between its read of her profile and its write: it picks
  // her template (a read of `programs`) in between, so a lock on `programs`
  // parks it there. A second connection watches for it.
  const lock = localDb();
  const watch = localDb();
  await lock.connect();
  await watch.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("LOCK TABLE programs IN ACCESS EXCLUSIVE MODE");
    const switching = a.page.request.post("/api/assessments/apply-pathway", { data: { pathway: "recomp" } });
    await expect.poll(async () => (await watch.query(
      `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND pid <> $1 AND query ILIKE '%from "programs"%'`,
      [(await lock.query("SELECT pg_backend_pid() AS pid")).rows[0].pid],
    )).rows[0].n, { timeout: 15_000 }).toBeGreaterThan(0);

    // Her coach sets her secondary goal while the switch is parked.
    const setting = coach.request.patch(`/api/coach/clients/${a.id}/secondary-goal`, { data: { secondaryGoal: "endurance" } });
    await expect.poll(async () => (await watch.query("SELECT secondary_goal FROM user_profiles WHERE user_id = $1", [a.id])).rows[0]?.secondary_goal, { timeout: 15_000 }).toBe("endurance");

    await lock.query("COMMIT");
    const [sw, set] = await Promise.all([switching, setting]);
    expect(sw.status(), await sw.text()).toBe(200);
    expect(set.status(), await set.text()).toBe(200);
  } finally {
    await lock.query("ROLLBACK").catch(() => {});
    await lock.end();
    await watch.end();
  }

  const p = await json<Profile>(a.page.request, "/api/profile");
  expect(p.pathway).toBe("recomp");
  // Replaying the profile it had read put these back to null.
  expect([p.secondaryGoal, p.secondaryGoalSetBy]).toEqual(["endurance", coachId]);
  // What she sees: her coach's choice, still marked as his.
  await a.page.setViewportSize({ width: 390, height: 844 });
  await a.page.goto("/profile");
  const row = a.page.getByTestId("row-secondary-goal");
  await expect(row.getByTestId("text-secondary-goal")).toHaveText("Endurance", { timeout: 30_000 });
  await expect(row.getByTestId("text-secondary-goal-set-by")).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  await evidence(a.page, "route-errors-01-secondary-goal-kept-after-switch-390");
  await coachCtx.close();
  await a.close();
});
