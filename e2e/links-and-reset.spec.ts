/**
 * Launch audit C2, C3, C7, C10 (2026-12-25). On `main` 2410b82: the coaching
 * chat's text box sat behind the tab bar; shared progress links crashed; there
 * was no way back in after forgetting a password; and invite links opened the
 * landing page and were lost.
 */
import { createHash, randomBytes } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { PASSWORD, athleteWithProgram, completeAthleteOnboarding, evidence, json, register, uniqueEmail } from "./support";

let pool: pg.Pool;
test.beforeAll(() => { pool = new pg.Pool({ connectionString: process.env.DATABASE_URL }); });
test.afterAll(() => pool.end());

/** The row an emailed link points at. Only a hash is stored, so the test brings its own token. */
async function linkFor(email: string, purpose: "reset" | "verify", minutes = 60) {
  const token = randomBytes(32).toString("base64url");
  await pool.query(`INSERT INTO account_tokens (user_id, purpose, email, token_hash, expires_at)
    SELECT id, $2, email, $3, now() + make_interval(mins => $4) FROM users WHERE email = $1`,
    [email, purpose, createHash("sha256").update(token).digest("hex"), minutes]);
  return token;
}
const signIn = (page: Page, email: string, password: string) => page.request.post("/api/auth/login", { data: { email, password } });

for (const [width, height] of [[320, 568], [390, 844]]) {
  test(`coaching chat: the text box and Send are on screen, above the tab bar (${width}x${height})`, async ({ page }) => {
    await athleteWithProgram(page);
    await page.setViewportSize({ width, height });
    await page.goto("/aithos-coach");
    const box = page.getByTestId("input-coach-message");
    await expect(box).toBeVisible({ timeout: 20_000 });
    const input = (await box.boundingBox())!, send = (await page.getByTestId("button-send").boundingBox())!, nav = (await page.getByTestId("nav-bottom").boundingBox())!;
    expect(input.y + input.height).toBeLessThanOrEqual(nav.y);
    expect(input.y).toBeGreaterThan(0);
    expect(input.width).toBeGreaterThan(80);
    expect(send.x + send.width).toBeLessThanOrEqual(width);
    await evidence(page, `chat-composer-${width}`);
  });
}

test("a shared progress link shows exactly what was switched on, signed out or in", async ({ page, browser }) => {
  const { email } = await athleteWithProgram(page);
  await page.goto("/progress-share");
  await page.getByTestId("btn-create-share").click();
  // Personal records off, weight on; "Never expires" is the default and used to be refused.
  await page.getByTestId("vis-toggle-showPersonalRecords").click();
  await page.getByTestId("vis-toggle-showWeight").click();
  await evidence(page, "share-01-dialog");
  await page.getByTestId("button-create-share-link").click();
  await expect(page.getByText("Share link created")).toBeVisible();
  const [{ token, expiresAt }] = await json<Array<{ token: string; expiresAt: string | null }>>(page.request, "/api/progress-share/tokens");
  expect(expiresAt).toBeNull();

  const ctx = await browser.newContext();
  const visitor = await ctx.newPage();
  for (const p of [visitor, page]) {
    await p.goto(`/share/progress/${token}`);
    await expect(p.getByText("Athlete progress")).toBeVisible({ timeout: 20_000 });
    await expect(p.getByTestId("public-section-weight")).toContainText("180");
    await expect(p.getByTestId("public-section-workouts")).toBeVisible();
    await expect(p.getByTestId("public-section-prs")).toHaveCount(0);
  }
  await evidence(visitor, "share-02-public");
  const data = await json<Record<string, unknown>>(visitor.request, `/api/progress-share/${token}/public`);
  expect(data).not.toHaveProperty("personalRecords");
  expect(JSON.stringify(data)).not.toContain(email);
  await ctx.close();
});

test("a reset link changes the password once, signs every device out, and can't be reused", async ({ page, browser }) => {
  const email = uniqueEmail("reset");
  await register(page, { email, firstName: "Rio", intent: "athlete" });
  const ctx = await browser.newContext();
  const phone = await ctx.newPage();
  const token = await linkFor(email, "reset");

  await phone.goto(`/reset-password#${token}`);
  await expect(phone.getByTestId("panel-reset-password")).toBeVisible({ timeout: 20_000 });
  expect(phone.url()).not.toContain(token);
  await phone.getByTestId("input-new-password").fill("password");
  await phone.getByTestId("button-save-password").click();
  await expect(phone.getByTestId("text-account-link-error")).toBeVisible();
  await phone.getByTestId("input-new-password").fill("purple tractor lunch");
  await evidence(phone, "reset-01-new-password");
  await phone.getByTestId("button-save-password").click();
  await expect(phone.getByTestId("panel-reset-done")).toBeVisible();

  expect((await page.request.get("/api/profile")).status()).toBe(401); // the first device
  expect((await signIn(phone, email, PASSWORD)).status()).toBe(401);
  expect((await signIn(phone, email, "purple tractor lunch")).status()).toBe(200);
  expect((await phone.request.post("/api/auth/reset-password", { data: { token, password: "another good phrase" } })).status()).toBe(410);
  const old = await linkFor(email, "reset", -1);
  expect((await phone.request.post("/api/auth/reset-password", { data: { token: old, password: "another good phrase" } })).status()).toBe(410);
  const wrongKind = await linkFor(email, "verify");
  expect((await phone.request.post("/api/auth/reset-password", { data: { token: wrongKind, password: "another good phrase" } })).status()).toBe(410);
  await ctx.close();
});

test("forgot password says the same thing whether or not the account exists", async ({ page }) => {
  const email = uniqueEmail("known");
  await register(page, { email, firstName: "Kit", intent: "athlete" });
  const ask = async (e: string) => { const r = await page.request.post("/api/auth/forgot-password", { data: { email: e } }); return [r.status(), await r.text()]; };
  expect(await ask(email)).toEqual(await ask(uniqueEmail("nobody")));
  await page.request.post("/api/auth/logout");
  await page.goto("/login-choice");
  await page.getByTestId("button-mode-login").click();
  await page.getByTestId("link-forgot-password").click();
  await expect(page.getByTestId("panel-forgot-password")).toBeVisible({ timeout: 20_000 });
});

test("sign-up refuses a password everyone guesses; an emailed link confirms the address", async ({ page }) => {
  const weak = await page.request.post("/api/auth/register", { data: { email: uniqueEmail("weak"), password: "password", firstName: "W", acceptedTerms: true } });
  expect(weak.status()).toBe(400);
  const email = uniqueEmail("confirm");
  await register(page, { email, firstName: "Con", intent: "athlete" });
  const me = () => json<{ emailVerifiedAt: string | null }>(page.request, "/api/auth/user");
  expect((await me()).emailVerifiedAt).toBeNull();
  await page.goto(`/confirm-email#${await linkFor(email, "verify")}`);
  await expect(page.getByTestId("panel-confirm-done")).toBeVisible({ timeout: 20_000 });
  expect((await me()).emailVerifiedAt).not.toBeNull();
});

test("a buddy invite survives sign-up and setup", async ({ page, browser }) => {
  await athleteWithProgram(page);
  const { token } = await (await page.request.post("/api/buddies/invite")).json() as { token: string };
  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await friend.goto(`/buddies/join/${token}`);
  await expect(friend.getByTestId("page-invite-signed-out")).toContainText("Kai", { timeout: 20_000 });
  await evidence(friend, "invite-01-signed-out");
  await friend.getByTestId("button-invite-continue").click();
  await friend.getByTestId("button-mode-register").click();
  await friend.getByTestId("button-intent-athlete").click();
  await friend.getByTestId("input-first-name").fill("Fin");
  await friend.getByTestId("input-email").fill(uniqueEmail("fin"));
  await friend.locator("input[type=password]").fill(PASSWORD);
  await friend.getByTestId("checkbox-terms").check();
  await friend.getByTestId("button-submit-auth").click();
  await friend.waitForURL(/\/profile$/, { timeout: 30_000 }); // setup comes first
  await completeAthleteOnboarding(friend, { name: "Fin", goal: "strength", equipment: ["full-gym"] });
  await expect(friend.getByTestId("page-buddy-join")).toContainText("battle buddies", { timeout: 20_000 });
  const { buddies } = await json<{ buddies: Array<{ name: string }> }>(page.request, "/api/buddies");
  expect(buddies.map((b) => b.name)).toEqual([expect.stringContaining("Fin")]);
  await ctx.close();
});
