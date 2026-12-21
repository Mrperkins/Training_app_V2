/**
 * P3 (2026-12-20): the Recovery Coach names the goal her plan is built
 * around, and Profile's GOAL card header fits a 320 px phone.
 *
 * On `main`:
 * - /api/recovery/today (whose context feeds the Recovery Coach's system
 *   prompt) read the pathway tag as her "Training goal", defaulting to
 *   "Hypertrophy": a strength athlete on the hypertrophy pathway read
 *   "Hypertrophy", a fat-loss athlete with no pathway read "Hypertrophy",
 *   and a postpartum athlete read "Postpartum".
 * - The same response shipped her whole user context (`_ctx`: profile, lab
 *   report, biomarkers, set logs, nutrition logs) to the Recovery hub, which
 *   never read it.
 * - Profile crashed ("Cannot read properties of undefined (reading
 *   'label')") for an athlete whose free-text goal_sub_type was not one of
 *   the five the app knows; the API stores whatever a client sends.
 * - The GOAL card header put the pathway badge, its Change button, the
 *   calorie badge and the edit pencil on one wrapping line; that Change was
 *   a 22 px target.
 */
import { test, expect } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type HubToday = { context: Record<string, unknown> & { trainingGoal: string; recoveryPriorities: string | null } };

const BASE = {
  sex: "female", age: 31, heightInches: 65, currentWeightLb: 140, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

const CASES = [
  { tag: "str", data: { goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" }, goal: /^Maximal strength$/, priorities: "sleep, neural fatigue, joint load" },
  { tag: "fat", data: { goalType: "lose_fat", trainingGoal: "fat_loss" }, goal: /^Body-fat reduction$/, priorities: "sleep, energy availability, hunger" },
  { tag: "pp", data: { goalType: "maintain", pathway: "postpartum", trainingGoal: "power" }, goal: /^Return to activity \(set by the postpartum pathway; that pathway's limits come before any training goal\)$/, priorities: "how pain responds to training, tissue load, sleep" },
] as const;

for (const c of CASES) {
  test(`the Recovery Coach reads her training goal, not the pathway (${c.tag})`, async ({ page }) => {
    await register(page, { email: uniqueEmail(`aigoal${c.tag}`), firstName: "Ines", intent: "athlete" });
    const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Ines", ...c.data } });
    expect(r.ok(), await r.text()).toBeTruthy();

    const hub = await json<HubToday>(page.request, "/api/recovery/today");
    expect(hub.context.trainingGoal).toMatch(c.goal);
    expect(hub.context.recoveryPriorities).toBe(c.priorities);
    // Only what the hub uses is sent: not her whole stored context.
    expect(Object.keys(hub.context)).not.toContain("_ctx");
    expect(JSON.stringify(hub)).not.toContain("\"recentWorkoutLogs\"");
  });
}

test("GOAL card at 320 px: the calorie goal row shows its whole badge and a 44 px pencil; the pathway has its own row with a 44 px Change", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await register(page, { email: uniqueEmail("aigoalhdr"), firstName: "Ines", intent: "athlete" });
  // "Gain Lean Muscle" + "Hypertrophy pathway" was the longest header.
  const r = await page.request.post("/api/profile", {
    data: { ...BASE, name: "Ines", goalType: "gain_muscle", goalSubType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  await page.goto("/profile");
  const card = page.getByTestId("card-goal");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.scrollIntoViewIfNeeded();

  // "Calorie goal" since 2026-12-21: it is the calorie bucket, not her
  // training goal (the header read "GOAL · GAIN LEAN MUSCLE" above
  // "Training goal: Maximal strength"). It is a row like Pathway: label,
  // badge under it, pencil on the right.
  const cal = card.getByTestId("row-calorie-goal");
  const label = (await cal.getByText("Calorie goal", { exact: true }).boundingBox())!;
  const badge = (await cal.getByTestId("badge-goal-type").boundingBox())!;
  const edit = (await cal.getByRole("button", { name: "Edit calorie goal" }).boundingBox())!;
  const calRow = (await cal.boundingBox())!;
  // The badge is whole ("GAIN LEAN MUSCLE", not "GAIN LEAN M…") and under its label.
  const clipped = await cal.getByTestId("badge-goal-type").evaluate(el => el.scrollWidth > el.clientWidth);
  expect(clipped, "calorie badge truncated at 320 px").toBe(false);
  await expect(cal.getByTestId("badge-goal-type")).toHaveText(/^Gain lean muscle$/i);
  expect(badge.y).toBeGreaterThan(label.y);
  expect(Math.abs(badge.x - label.x)).toBeLessThan(2);
  // The pencil sits in the same row, at full size, on screen.
  expect(edit.y).toBeGreaterThanOrEqual(calRow.y);
  expect(edit.y + edit.height).toBeLessThanOrEqual(calRow.y + calRow.height);
  expect(edit.x + edit.width).toBeLessThanOrEqual(320);
  expect(edit.height).toBeGreaterThanOrEqual(44);
  expect(edit.width).toBeGreaterThanOrEqual(44);

  const row = card.getByTestId("row-pathway");
  await expect(row.getByTestId("badge-pathway")).toHaveText(/^Hypertrophy pathway$/i);
  const change = row.getByRole("button", { name: "Change pathway" });
  const cb = (await change.boundingBox())!;
  expect(cb.height).toBeGreaterThanOrEqual(44);
  expect(cb.x + cb.width).toBeLessThanOrEqual(320);
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
  await evidence(page, "ai-goal-01-goal-card-320");

  // The pathway Change still opens the pathway sheet.
  await change.click();
  await expect(page.getByRole("dialog", { name: "Change pathway" })).toBeVisible();
});

test("an unknown stored goal sub-type no longer crashes Profile; the calorie badge falls back to her calorie goal", async ({ page }) => {
  await register(page, { email: uniqueEmail("aigoalsub"), firstName: "Ines", intent: "athlete" });
  const r = await page.request.post("/api/profile", {
    data: { ...BASE, name: "Ines", goalType: "gain_muscle", goalSubType: "lean_bulk", pathway: "hypertrophy", trainingGoal: "maximal_strength" },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  expect((await json<{ goalSubType: string }>(page.request, "/api/profile")).goalSubType).toBe("lean_bulk");
  await page.goto("/profile");
  const card = page.getByTestId("card-goal");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(card.getByTestId("badge-goal-type")).toHaveText(/gain/i);
  await expect(card.getByTestId("text-training-goal")).toHaveText("Maximal strength");
});
