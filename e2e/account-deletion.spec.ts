/**
 * Deleting an account (launch audit C6, 2026-12-25). Settings says the data is
 * erased after 30 days, but on `main` 2410b82 the deletion date was never
 * read: the account signed straight back in and nothing was ever erased.
 */
import { test, expect } from "@playwright/test";
import pg from "pg";
import { PASSWORD, athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";
import { USER_COLUMNS } from "../server/account-deletion-map";

let pool: pg.Pool;
test.beforeAll(() => { pool = new pg.Pool({ connectionString: process.env.DATABASE_URL }); });
test.afterAll(() => pool.end());
const idOf = async (email: string): Promise<string> => (await pool.query(`SELECT id FROM users WHERE email = $1`, [email])).rows[0]?.id;

test("a deleted account is signed out everywhere, and signing in offers to restore it", async ({ page, browser }) => {
  const email = uniqueEmail("restore");
  await register(page, { email, firstName: "Rae", intent: "athlete" });
  const other = await (await browser.newContext()).newPage();
  expect((await other.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();

  expect((await page.request.delete("/api/me", { data: { confirm: "DELETE" } })).ok()).toBeTruthy();
  expect((await page.request.get("/api/profile")).status()).toBe(401);
  expect((await other.request.get("/api/profile")).status()).toBe(401); // her other device too

  await page.goto("/login-choice");
  await page.getByTestId("button-mode-login").click();
  await page.getByTestId("input-email").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByTestId("button-submit-auth").click();
  await expect(page.getByTestId("panel-restore-account")).toBeVisible();
  expect((await page.request.get("/api/profile")).status()).toBe(401); // not signed in until she restores
  await evidence(page, "account-deletion-01-restore");
  await page.getByTestId("button-restore-account").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login-choice") && !u.pathname.startsWith("/api/"));
  expect((await page.request.get("/api/profile")).ok()).toBeTruthy();
  await other.context().close();
});

test("nobody can restore an account without signing in to it", async ({ request }) => {
  expect((await request.post("/api/auth/restore")).status()).toBe(401);
});

// Session B 2026-12-26: restore never checked the purge date. The purge job
// runs once a day in the server (and not while it sleeps), so an account past
// its 30 days could be brought back before it was erased.
test("after its 30 days a deleted account can't be restored, even before the erasure has run", async ({ page }) => {
  const email = uniqueEmail("expired");
  await register(page, { email, firstName: "Ivy", intent: "athlete" });
  const id = await idOf(email);
  expect((await page.request.delete("/api/me", { data: { confirm: "DELETE" } })).ok()).toBeTruthy();
  const { DELETION_GRACE_DAYS } = await import("../server/account-deletion");

  // She signs in on day 29 and is offered the restore; the 30 days run out
  // before she taps it.
  await pool.query(`UPDATE user_profiles SET account_deleted_at = timezone('UTC', now()) - make_interval(days => $2, mins => -2) WHERE user_id = $1`, [id, DELETION_GRACE_DAYS]);
  const login = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(login.status()).toBe(403);
  expect(await login.json()).toMatchObject({ code: "ACCOUNT_DELETED", restorable: true });
  await pool.query(`UPDATE user_profiles SET account_deleted_at = timezone('UTC', now()) - make_interval(days => $2, hours => 1) WHERE user_id = $1`, [id, DELETION_GRACE_DAYS]);
  const late = await page.request.post("/api/auth/restore");
  expect(late.status(), await late.text()).toBe(410);
  expect((await pool.query(`SELECT account_deleted_at FROM user_profiles WHERE user_id = $1`, [id])).rows[0].account_deleted_at).not.toBeNull();
  expect((await page.request.get("/api/profile")).status()).toBe(401);

  // Signing in after the 30 days says it can't be restored, and offers nothing.
  await page.goto("/login-choice");
  await page.getByTestId("button-mode-login").click();
  await page.getByTestId("input-email").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByTestId("button-submit-auth").click();
  await expect(page.getByTestId("panel-account-expired")).toBeVisible();
  await expect(page.getByTestId("button-restore-account")).toHaveCount(0);
  await evidence(page, "account-deletion-02-expired");
  expect((await page.request.post("/api/auth/restore")).status()).toBe(401); // no account to restore in this session
  expect((await page.request.get("/api/profile")).status()).toBe(401);
});

test("after 30 days everything she owned is erased; before that, nothing is, and nobody else's data goes", async ({ page, browser }) => {
  const { email } = await athleteWithProgram(page);
  const active = (await json<Array<{ id: number; isActive: boolean }>>(page.request, "/api/user-programs")).find((p) => p.isActive)!;
  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const id = await idOf(email);

  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  const friendEmail = uniqueEmail("stays");
  await register(friend, { email: friendEmail, firstName: "Fay", intent: "athlete" });
  const friendId = await idOf(friendEmail);

  expect((await page.request.delete("/api/me", { data: { confirm: "DELETE" } })).ok()).toBeTruthy();
  const { purgeDeletedAccounts, DELETION_GRACE_DAYS } = await import("../server/account-deletion");
  await pool.query(`UPDATE user_profiles SET account_deleted_at = now() - make_interval(days => $2, hours => -1) WHERE user_id = $1`, [id, DELETION_GRACE_DAYS]);
  await purgeDeletedAccounts();
  expect(await idOf(email)).toBe(id); // 29 days 23 hours: still there

  await pool.query(`UPDATE user_profiles SET account_deleted_at = now() - make_interval(days => $2, hours => 1) WHERE user_id = $1`, [id, DELETION_GRACE_DAYS]);
  expect((await purgeDeletedAccounts()).failed).toBe(0);
  expect(await idOf(email)).toBeUndefined();
  for (const [table, cols] of Object.entries(USER_COLUMNS)) {
    for (const [column, rule] of Object.entries(cols)) {
      if (rule === "keep") continue;
      const { rowCount } = await pool.query(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [id]);
      expect(rowCount, `${table}.${column}`).toBe(0);
    }
  }
  expect((await pool.query(`SELECT 1 FROM user_profiles WHERE user_id = $1`, [friendId])).rowCount).toBe(1);
  expect((await friend.request.get("/api/profile")).ok()).toBeTruthy();
  await ctx.close();
});
