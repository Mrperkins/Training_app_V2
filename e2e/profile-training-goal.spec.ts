/**
 * P3 (2026-12-19): her training goal is on Profile and she can change it.
 *
 * On `main` the canonical training goal (what the recommended template,
 * Quick Workout and the AI are built around) was never shown on Profile, and
 * the only goal control there was the calorie-goal sheet (Lose weight / Build
 * muscle / Recomp / Maintain). So:
 * - A healthspan-pathway athlete could not change her training goal at all:
 *   the sheet saved, but her goal and template stayed healthspan (Session B,
 *   2026-12-18).
 * - Maximal strength ↔ hypertrophy share the calorie bucket gain_muscle, so a
 *   strength athlete could not move to hypertrophy without redoing onboarding.
 * - A postpartum athlete reads as return to activity everywhere, but Profile
 *   didn't say so or why.
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type Profile = { trainingGoal: string | null; goalType: string; pathway: string | null; recommendedProgramId: number | null };
type Program = { id: number; name: string; type: string };

const BASE = {
  sex: "female", age: 34, heightInches: 66, currentWeightLb: 150, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

async function programName(page: Page, id: number | null) {
  if (id == null) return null;
  const programs = await json<Program[]>(page.request, "/api/programs");
  return programs.find(p => p.id === id)?.name ?? `#${id}`;
}

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
}

async function pickTrainingGoal(page: Page, key: string) {
  await page.getByTestId("button-change-training-goal").click();
  const sheet = page.getByTestId("sheet-training-goal");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId(`button-training-goal-${key}`).click();
  await expect(sheet.getByTestId(`button-training-goal-${key}`)).toHaveAttribute("aria-checked", "true");
  const saved = page.waitForResponse(r => r.url().endsWith("/api/profile") && r.request().method() === "POST");
  await sheet.getByTestId("button-save-training-goal").click();
  const res = await saved;
  expect(res.ok(), `${res.status()} ${await res.text()}`).toBeTruthy();
  await expect(sheet).toBeHidden();
}

for (const width of [320, 390]) {
  test(`a healthspan-pathway athlete changes her training goal from Profile @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await register(page, { email: uniqueEmail(`tgoal${width}`), firstName: "Noor", intent: "athlete" });
    const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Noor", goalType: "maintain", pathway: "healthspan" } });
    expect(r.ok(), await r.text()).toBeTruthy();
    const p0 = await json<Profile>(page.request, "/api/profile");
    expect([p0.trainingGoal, p0.pathway]).toEqual(["healthspan", "healthspan"]);

    await page.goto("/profile");
    const row = page.getByTestId("row-training-goal");
    await expect(row.getByTestId("text-training-goal")).toHaveText("Healthspan");
    await expect(row.getByRole("button", { name: "Change training goal" })).toBeVisible();
    await row.scrollIntoViewIfNeeded();
    await noHorizontalOverflow(page);
    await evidence(page, `training-goal-01-profile-healthspan-${width}`);

    await page.getByTestId("button-change-training-goal").click();
    const sheet = page.getByTestId("sheet-training-goal");
    // Her current goal is marked; return to activity is not offered (a clinical pathway sets it).
    await expect(sheet.getByTestId("button-training-goal-healthspan")).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByTestId("button-training-goal-return_to_activity")).toHaveCount(0);
    await expect(sheet.getByTestId("button-save-training-goal")).toBeDisabled();
    await sheet.getByTestId("button-training-goal-hypertrophy").click();
    await expect(sheet.getByTestId("button-save-training-goal")).toHaveText(/train for hypertrophy/i);
    // The save button stays on screen beside the list (it ran below the fold at 320).
    await expect(sheet.getByTestId("button-save-training-goal")).toBeInViewport();
    await noHorizontalOverflow(page);
    await evidence(page, `training-goal-02-sheet-${width}`);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await pickTrainingGoal(page, "hypertrophy");

    const p1 = await json<Profile>(page.request, "/api/profile");
    // The goal moves; the pathway and calorie goal are hers to change separately.
    expect([p1.trainingGoal, p1.pathway, p1.goalType]).toEqual(["hypertrophy", "healthspan", "maintain"]);
    expect(await programName(page, p1.recommendedProgramId)).toBe("Fundamentals Upper/Lower");
    await expect(row.getByTestId("text-training-goal")).toHaveText("Hypertrophy");
    await expect(page.getByTestId("card-goal").getByTestId("badge-pathway")).toHaveText(/^Healthspan pathway$/i);

    // The AI reads it straight away.
    const memory = await json<Array<{ key: string; value: string }>>(page.request, "/api/coaching-memory");
    expect(memory.find(m => m.key === "primary_goal")?.value ?? "").toMatch(/^hypertrophy/);

    await page.goto("/");
    await expect(page.getByTestId("empty-session-recommended")).toContainText("Fundamentals Upper/Lower");
    await expect(page.getByTestId("empty-session-recommended-why")).toContainText("Picked for hypertrophy");
    await noHorizontalOverflow(page);
    await evidence(page, `training-goal-03-today-after-change-${width}`);
  });
}

test("maximal strength → hypertrophy, which share a calorie bucket, from Profile", async ({ page }) => {
  await register(page, { email: uniqueEmail("tgoalstr"), firstName: "Rae", intent: "athlete" });
  const r = await page.request.post("/api/profile", {
    data: { ...BASE, name: "Rae", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  expect(await programName(page, (await json<Profile>(page.request, "/api/profile")).recommendedProgramId)).toBe("Powerbuilding 4x/Week");

  await page.goto("/profile");
  await expect(page.getByTestId("text-training-goal")).toHaveText("Maximal strength");

  // Keyboard: one tab stop on her current goal; arrows move the choice.
  await page.getByTestId("button-change-training-goal").click();
  const sheet = page.getByTestId("sheet-training-goal");
  const current = sheet.getByTestId("button-training-goal-maximal_strength");
  await expect(current).toHaveAttribute("tabindex", "0");
  await expect(sheet.getByTestId("button-training-goal-hypertrophy")).toHaveAttribute("tabindex", "-1");
  await current.focus();
  await page.keyboard.press("ArrowDown");
  await expect(sheet.getByTestId("button-training-goal-hypertrophy")).toBeFocused();
  await expect(sheet.getByTestId("button-training-goal-hypertrophy")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await pickTrainingGoal(page, "hypertrophy");

  const p1 = await json<Profile>(page.request, "/api/profile");
  expect([p1.trainingGoal, p1.goalType, p1.pathway]).toEqual(["hypertrophy", "gain_muscle", "hypertrophy"]);
  expect(await programName(page, p1.recommendedProgramId)).toBe("Fundamentals Upper/Lower");
  await expect(page.getByTestId("text-training-goal")).toHaveText("Hypertrophy");

  // And back: the picker reaches every non-clinical goal, not only calorie buckets.
  await pickTrainingGoal(page, "maximal_strength");
  const p2 = await json<Profile>(page.request, "/api/profile");
  expect(p2.trainingGoal).toBe("maximal_strength");
  expect(await programName(page, p2.recommendedProgramId)).toBe("Powerbuilding 4x/Week");
});

test("a postpartum athlete sees return to activity, why, and no goal picker", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page, { email: uniqueEmail("tgoalpp"), firstName: "Ama", intent: "athlete" });
  const base = { ...BASE, name: "Ama", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "hypertrophy" };
  expect((await page.request.post("/api/profile", { data: base })).ok()).toBeTruthy();
  // A clinical pathway keeps her stored goal (resolveGoalWrite) and reads as return to activity.
  const r = await page.request.post("/api/profile", {
    data: { ...base, pathway: "postpartum", postpartumStartDate: new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10) },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const p = await json<Profile>(page.request, "/api/profile");
  expect([p.trainingGoal, p.pathway]).toEqual(["hypertrophy", "postpartum"]);

  await page.goto("/profile");
  const row = page.getByTestId("row-training-goal");
  await expect(row.getByTestId("text-training-goal")).toHaveText("Return to activity");
  await expect(row.getByTestId("text-training-goal-note")).toHaveText(
    "Set by your Postpartum pathway while it lasts. You can pick your own goal again after you change pathway.",
  );
  await expect(page.getByTestId("button-change-training-goal")).toHaveCount(0);
  // No target set: the stats grid has as many columns as cells (it had an empty grey third cell).
  const stats = page.getByTestId("goal-stats");
  const [cells, tracks] = await stats.evaluate(el => [el.children.length, getComputedStyle(el).gridTemplateColumns.split(" ").length]);
  expect(tracks).toBe(cells);
  await row.scrollIntoViewIfNeeded();
  await noHorizontalOverflow(page);
  await evidence(page, "training-goal-04-profile-postpartum-390");
});

test("saving a training goal sends only the goal: a stale page can't undo a pathway switched elsewhere", async ({ page }) => {
  await register(page, { email: uniqueEmail("tgoalstale"), firstName: "Ivy", intent: "athlete" });
  const base = { ...BASE, name: "Ivy", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" };
  expect((await page.request.post("/api/profile", { data: base })).ok()).toBeTruthy();
  await page.goto("/profile");
  await expect(page.getByTestId("text-training-goal")).toHaveText("Maximal strength");

  // Meanwhile, from another device: she moves to the postpartum pathway and updates her weight.
  const moved = await page.request.post("/api/profile", {
    data: { pathway: "postpartum", currentWeightLb: 158, postpartumStartDate: new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10) },
  });
  expect(moved.ok(), await moved.text()).toBeTruthy();

  // This page still shows the old pathway and its picker.
  const req = page.waitForRequest(r => r.url().endsWith("/api/profile") && r.method() === "POST");
  await pickTrainingGoal(page, "hypertrophy");
  expect((await req).postDataJSON()).toEqual({ trainingGoal: "hypertrophy" });

  const p = await json<Profile & { currentWeightLb: number }>(page.request, "/api/profile");
  // The pathway switched elsewhere stands, and she still reads as return to activity.
  expect([p.pathway, p.currentWeightLb, p.trainingGoal]).toEqual(["postpartum", 158, "hypertrophy"]);
  await page.reload();
  await expect(page.getByTestId("text-training-goal")).toHaveText("Return to activity");
  await expect(page.getByTestId("button-change-training-goal")).toHaveCount(0);
});
