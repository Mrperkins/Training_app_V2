/**
 * Session B, 2026-12-19 — evaluation of #67 (training-goal picker).
 *
 * 1. `/api/assessments/apply-pathway` (the assessment modal and the AI
 *    coach's `set_goal`) moved an athlete onto the wedding pathway with no
 *    event date. Every other route requires one. From then on every
 *    `POST /api/profile` returned 400 "Wedding pathway requires a valid event
 *    date", so the new training-goal picker, the calorie-goal sheet and
 *    every other Profile save failed for her.
 * 2. The picker's toast said "Your recommended plan now follows it" even
 *    when a clinical pathway had been switched on elsewhere while the page
 *    was open: the server stored the goal, but she still reads as return to
 *    activity and her plan didn't move.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { json, register, uniqueEmail } from "./support";

type Profile = { userId: string; trainingGoal: string | null; pathway: string | null; weddingEventDate: string | null };

const BASE = {
  sex: "female", age: 30, heightInches: 65, currentWeightLb: 145, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

function isoDaysFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** The throwaway E2E database (refuses anything not on this machine), to plant a row as an older build stored it. */
function localDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("wedding-anchor-goal-write.spec needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to write to non-local database host ${host}`);
  return new pg.Client({ connectionString: url });
}

async function athlete(page: Page, firstName: string, extra: Record<string, unknown>) {
  await register(page, { email: uniqueEmail(firstName.toLowerCase()), firstName, intent: "athlete" });
  const r = await page.request.post("/api/profile", { data: { ...BASE, name: firstName, ...extra } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return json<Profile>(page.request, "/api/profile");
}

test("apply-pathway won't put her on the wedding pathway without an event date", async ({ page }) => {
  await athlete(page, "Ivy", { goalType: "gain_muscle", pathway: "hypertrophy" });

  const res = await page.request.post("/api/assessments/apply-pathway", { data: { pathway: "wedding" } });
  expect(res.status(), await res.text()).toBe(400);
  expect((await res.json()).code).toBe("ANCHOR_REQUIRED");
  const p = await json<Profile>(page.request, "/api/profile");
  expect([p.pathway, p.trainingGoal]).toEqual(["hypertrophy", "hypertrophy"]);

  // With her date already stored, the move goes through.
  const date = isoDaysFromNow(200);
  expect((await page.request.post("/api/profile", { data: { weddingEventDate: date } })).ok()).toBeTruthy();
  const ok = await page.request.post("/api/assessments/apply-pathway", { data: { pathway: "wedding" } });
  expect(ok.status(), await ok.text()).toBe(200);
  const p2 = await json<Profile>(page.request, "/api/profile");
  expect([p2.pathway, p2.weddingEventDate, p2.trainingGoal]).toEqual(["wedding", date, "fat_loss"]);
});

test("a wedding athlete with no stored date can still change her training goal from Profile", async ({ page }) => {
  const p = await athlete(page, "Jo", { goalType: "lose_fat", pathway: "fatLoss" });
  const db = localDb();
  await db.connect();
  try {
    // As the old apply-pathway left her: wedding pathway, no date.
    await db.query("update user_profiles set pathway = 'wedding', wedding_event_date = null where user_id = $1", [p.userId]);
  } finally {
    await db.end();
  }

  await page.goto("/profile");
  await page.getByTestId("button-change-training-goal").click();
  const sheet = page.getByTestId("sheet-training-goal");
  await sheet.getByTestId("button-training-goal-hypertrophy").click();
  const saved = page.waitForResponse(r => r.url().endsWith("/api/profile") && r.request().method() === "POST");
  await sheet.getByTestId("button-save-training-goal").click();
  const res = await saved;
  expect(res.status(), await res.text()).toBe(200);
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("text-training-goal")).toHaveText("Hypertrophy");
  const after = await json<Profile>(page.request, "/api/profile");
  expect([after.trainingGoal, after.pathway, after.weddingEventDate]).toEqual(["hypertrophy", "wedding", null]);
});

test("the wedding date guard still refuses a write that clears or breaks her date", async ({ page }) => {
  const date = isoDaysFromNow(150);
  await athlete(page, "Kit", { goalType: "lose_fat", pathway: "wedding", weddingEventDate: date });

  for (const bad of [null, "2026-02-31", "soon"]) {
    const r = await page.request.post("/api/profile", { data: { weddingEventDate: bad } });
    expect(r.status(), `weddingEventDate=${bad}: ${await r.text()}`).toBe(400);
  }
  // Moving onto wedding from another pathway still needs a date.
  const fresh = await page.context().browser()!.newContext();
  const page2 = await fresh.newPage();
  await athlete(page2, "Lux", { goalType: "lose_fat", pathway: "fatLoss" });
  expect((await page2.request.post("/api/profile", { data: { pathway: "wedding" } })).status()).toBe(400);
  await fresh.close();

  // A write that leaves pathway and date alone saves, and the date is kept.
  expect((await page.request.post("/api/profile", { data: { trainingGoal: "recomp" } })).ok()).toBeTruthy();
  const p = await json<Profile>(page.request, "/api/profile");
  expect([p.trainingGoal, p.pathway, p.weddingEventDate]).toEqual(["recomp", "wedding", date]);
});

test("the picker doesn't claim her plan moved when a clinical pathway was switched on elsewhere", async ({ page }) => {
  await athlete(page, "Mo", { goalType: "gain_muscle", pathway: "hypertrophy" });
  await page.goto("/profile");
  await expect(page.getByTestId("text-training-goal")).toHaveText("Hypertrophy");

  // Another device (or the rehab intake) moves her onto rehab while this page is open.
  expect((await page.request.post("/api/profile", { data: { pathway: "rehab" } })).ok()).toBeTruthy();

  await page.getByTestId("button-change-training-goal").click();
  const sheet = page.getByTestId("sheet-training-goal");
  await sheet.getByTestId("button-training-goal-power").click();
  const saved = page.waitForResponse(r => r.url().endsWith("/api/profile") && r.request().method() === "POST");
  await sheet.getByTestId("button-save-training-goal").click();
  expect((await saved).ok()).toBeTruthy();

  // The toast is also mirrored into an aria-live region, hence .first().
  await expect(page.getByText("Your plan hasn't changed").first()).toBeVisible();
  await expect(page.getByText(/Rehabilitation pathway sets return to activity while it lasts/).first()).toBeVisible();
  await expect(page.getByText("Training goal updated")).toHaveCount(0);
  // And the row catches up with the server.
  await expect(page.getByTestId("text-training-goal")).toHaveText("Return to activity");
  await expect(page.getByTestId("button-change-training-goal")).toHaveCount(0);
});

test("at 320 px the list doesn't show through under the sticky save button, and the last goal is reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await athlete(page, "Nia", { goalType: "gain_muscle", pathway: "hypertrophy" });
  await page.goto("/profile");
  await page.getByTestId("button-change-training-goal").click();
  const sheet = page.getByTestId("sheet-training-goal");
  await expect(sheet).toBeVisible();
  const save = sheet.getByTestId("button-save-training-goal");
  await expect(save).toBeInViewport();
  // Under the button, down to the bottom of the screen, is the footer — not a goal row.
  const box = (await save.boundingBox())!;
  const below = await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest("[role=radio]") ? "goal row" : el?.closest("[data-testid=sheet-training-goal]") ? "sheet" : "outside";
  }, [box.x + box.width / 2, Math.min(box.y + box.height + 12, 639)]);
  expect(below).toBe("sheet");
  // Scrolled to the end, the last goal sits fully above the button.
  const last = sheet.getByTestId("button-training-goal-healthspan");
  await last.scrollIntoViewIfNeeded();
  await sheet.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const lastBox = (await last.boundingBox())!;
  const saveBox = (await save.boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(saveBox.y);
  await last.click();
  await expect(last).toHaveAttribute("aria-checked", "true");
});
