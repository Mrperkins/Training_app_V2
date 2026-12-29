/**
 * Session B 2026-12-29, on #95 (route errors never carry the error's text).
 * #95 stopped catch blocks from *answering* with a caught error's text, but a
 * failed form audit still *stored* it: `failureReason: err.message`, which the
 * coach's Form screen prints under "Analysis failed". With no AI key that read
 * "No Claude API key is set (ANTHROPIC_API_KEY)"; a provider or driver error
 * would be stored the same way. The reason is now a fixed line, and the error
 * goes to the server log only.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

const FIXED = "The analysis couldn't be completed. Ask the athlete to re-upload the set.";
const SERVER_TEXT = /ANTHROPIC|API key|api_key|x-api-key|Claude|SQLSTATE|Failed query|duplicate key|ECONN|Connection error/i;

type Audit = { id: number; status: string; failureReason: string | null };

test("a failed form audit shows the coach a fixed reason, never the server's error text (390 and 320 px)", async ({ page, browser }) => {
  await athleteWithProgram(page);
  const ctx = await browser.newContext();
  const coach = await ctx.newPage();
  await register(coach, { email: uniqueEmail("facoach"), firstName: "Faye", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Faye Strength", displayName: "Coach Faye" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  const joined = await page.request.post(`/api/coach/invite/${token}/accept`);
  expect(joined.ok(), await joined.text()).toBeTruthy();

  // Her upload is accepted; the analysis runs after the reply and fails here
  // (no AI key in this environment).
  const created = await page.request.post("/api/form-audits", {
    data: { exerciseName: "Back Squat", reps: 5, weightLb: 135, videoDurationSec: 14, athleteNote: "Felt my knees cave" },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = await created.json() as { id: number };

  await expect.poll(async () => (await json<Audit>(coach.request, `/api/coach/form-audits/${id}`)).status, { timeout: 30_000 }).toBe("failed");
  const audit = await json<Audit>(coach.request, `/api/coach/form-audits/${id}`);
  expect(audit.failureReason ?? "").not.toMatch(SERVER_TEXT);
  expect(audit.failureReason).toBe(FIXED);
  const list = await json<Audit[]>(coach.request, "/api/coach/form-audits");
  expect(list.find((a) => a.id === id)?.failureReason).toBe(FIXED);

  for (const width of [390, 320]) {
    await coach.setViewportSize({ width, height: 844 });
    await coach.goto(`/coach/form-audit/${id}`);
    await expect(coach.getByText("Analysis failed")).toBeVisible({ timeout: 20_000 });
    await expect(coach.getByText(FIXED)).toBeVisible();
    expect(await coach.locator("body").innerText()).not.toMatch(SERVER_TEXT);
    const [sw, cw] = await coach.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(cw);
    await evidence(coach, `form-audit-failed-${width}`);
  }
  await ctx.close();
});
