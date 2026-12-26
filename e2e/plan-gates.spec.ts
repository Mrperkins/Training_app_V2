/**
 * Each plan gives what the pricing page says (launch audit C1, 2026-12-25;
 * founder: enforce the landing page). On `main` 2410b82 nothing was refused:
 * an account whose trial had ended kept every paid feature.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

let pool: pg.Pool;
test.beforeAll(() => { pool = new pg.Pool({ connectionString: process.env.DATABASE_URL }); });
test.afterAll(() => pool.end());

const setPlan = (email: string, tier: string, status: string, trialEnds: string | null) => pool.query(
  `UPDATE user_profiles SET subscription_tier = $2, subscription_status = $3, trial_ends_at = $4 WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
  [email, tier, status, trialEnds]);
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString();
const MEAL = { logDate: new Date().toISOString().slice(0, 10), foodName: "Oats", calories: 300, loggedBy: "athlete", source: "manual" };
const status = async (page: Page, url: string) => (await page.request.get(url)).status();
type Sub = { tier: string; planFeatures: string[]; coveredByCoach: boolean };

test("a new athlete's trial opens everything; when it ends, only what Free sells stays open", async ({ page }) => {
  const { email } = await athleteWithProgram(page);
  expect((await json<Sub>(page.request, "/api/subscription")).planFeatures).toHaveLength(5);
  expect((await page.request.post("/api/nutrition-logs", { data: MEAL })).ok()).toBeTruthy();
  expect(await status(page, "/api/report-card")).toBe(200);

  await setPlan(email, "pro", "trialing", YESTERDAY);
  // The first request after the trial ends is refused; nothing has to load the plan first.
  const meal = await page.request.post("/api/nutrition-logs", { data: MEAL });
  expect(meal.status()).toBe(402);
  expect(await meal.json()).toMatchObject({ code: "PLAN_REQUIRED", plan: "starter" });
  for (const url of ["/api/personal-records", "/api/activity", "/api/volume-analytics", "/api/report-card", "/api/recomp-stats", "/api/foods/search?q=oats"]) {
    expect(await status(page, url), url).toBe(402);
  }
  expect((await page.request.post("/api/ai-program/save", { data: { program: {} } })).status()).toBe(402);
  // Free: the workout, her own data and the safety screens.
  for (const url of ["/api/exercises", "/api/nutrition-logs", "/api/me/export", "/api/hydration", "/api/analytics/overview"]) {
    expect(await status(page, url), url).toBe(200);
  }

  await page.goto("/nutrition");
  await expect(page.getByTestId("card-plan-lock-nutrition")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("button-log-meal")).toHaveCount(0);
  await expect(page.getByTestId("button-water-250")).toBeVisible();
  await evidence(page, "plan-gates-01-nutrition-free");
  for (const [path, card] of [["/activity", "records"], ["/report-card", "analytics"], ["/recomp", "recomp"], ["/ai-program", "ai_programs"], ["/nutrition/tools", "nutrition"]]) {
    await page.goto(path);
    await expect(page.getByTestId(`card-plan-lock-${card}`), path).toBeVisible({ timeout: 20_000 });
  }
  await page.goto("/");
  await expect(page.getByTestId("button-begin-session")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("button-see-plans-nutrition").click();
  await expect(page).toHaveURL(/\/pricing$/);
});

test("Starter opens nutrition and records, not analytics", async ({ page }) => {
  const { email } = await athleteWithProgram(page);
  await setPlan(email, "starter", "active", null);
  expect((await json<Sub>(page.request, "/api/subscription")).planFeatures).toEqual(["nutrition", "records"]);
  expect((await page.request.post("/api/nutrition-logs", { data: MEAL })).ok()).toBeTruthy();
  expect(await status(page, "/api/personal-records")).toBe(200);
  expect(await status(page, "/api/report-card")).toBe(402);
});

test("in a coach's branded app she gets what the coach set; an Aithos user who joins a coach pays for Aithos herself", async ({ page, browser }) => {
  const ctx = await browser.newContext();
  const coach = await ctx.newPage();
  const coachEmail = uniqueEmail("payer");
  await register(coach, { email: coachEmail, firstName: "Pat", intent: "coach" });
  const slug = `pat-${Date.now()}`;
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Pat Co", displayName: "Pat", slug } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  await pool.query(`UPDATE coach_profiles SET billing_status = 'active', billing_tier = 'pro', slug = $2 WHERE coach_user_id = (SELECT id FROM users WHERE email = $1)`, [coachEmail, slug]);
  await pool.query(`INSERT INTO coach_apps (coach_user_id, app_name, published, features) SELECT id, 'Pat Strong', true, '{"nutrition": true, "ai_programs": false}' FROM users WHERE email = $1`, [coachEmail]);

  // Finds the coach on Aithos and joins: the coach's plan opens nothing.
  const { email } = await athleteWithProgram(page);
  await setPlan(email, "free", "inactive", YESTERDAY);
  expect((await page.request.post(`/api/c/${slug}/join`)).ok()).toBeTruthy();
  expect(await json<Sub>(page.request, "/api/subscription")).toMatchObject({ planFeatures: [], coveredByCoach: false });
  expect(await json(page.request, "/api/tenant")).toBeNull();

  // Invited into the coach's app: included, minus what the coach switched off.
  const ctx2 = await browser.newContext();
  const member = await ctx2.newPage();
  const m = await athleteWithProgram(member);
  await setPlan(m.email, "free", "inactive", YESTERDAY);
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await member.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
  await expect.poll(async () => (await json<Sub>(member.request, "/api/subscription")).planFeatures.length, { timeout: 10_000 }).toBe(4);
  expect((await member.request.post("/api/nutrition-logs", { data: MEAL })).ok()).toBeTruthy();
  expect((await member.request.post("/api/ai-program/save", { data: { program: {} } })).status()).toBe(403);
  // Buying Aithos Pro doesn't switch on what the coach left out.
  await setPlan(m.email, "pro", "active", null);
  expect((await member.request.post("/api/ai-program/save", { data: { program: {} } })).status()).toBe(403);

  // The coach stops paying: back to her own plan.
  await setPlan(m.email, "free", "inactive", YESTERDAY);
  await pool.query(`UPDATE coach_profiles SET billing_status = 'canceled' WHERE slug = $1`, [slug]);
  expect((await json<Sub>(member.request, "/api/subscription")).planFeatures).toEqual([]);
  await ctx.close();
  await ctx2.close();
});
