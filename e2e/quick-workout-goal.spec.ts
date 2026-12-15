/**
 * P3 — her goal profile builds the Quick Workout (Session A, 2026-12-15).
 *
 * On `main` `028e3b9` the screen chose one of four generic goals from the
 * legacy pathway. An athlete whose goal is return to activity (pathway left
 * general) was given "30-min Full body · Strength": barbell primaries at 5
 * reps and box jumps. Now the default chip is "My goal · Return to activity"
 * and the server builds from her stored goal profile; picking a chip still
 * overrides it for that session.
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";
import { CATALOG_BY_NAME } from "../shared/catalog/exercises";

type Plan = { name: string; summary: string; format: string; exercises: Array<{ name: string; sets: number; reps: string; pattern?: string; notes: string }> };

async function athlete(page: Page, trainingGoal: string) {
  await register(page, { email: uniqueEmail("qwg"), firstName: "Rae", intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: {
      name: "Rae", sex: "female", age: 41, heightInches: 66, currentWeightLb: 150, goalType: "maintain",
      trainingGoal, trainingExperience: "intermediate", daysPerWeek: 3, equipment: ["Full Gym"], onboardingCompleted: true,
    },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  const p = await json<{ trainingGoal: string | null }>(page.request, "/api/profile");
  expect(p.trainingGoal).toBe(trainingGoal);
}

test("Return to activity: the default Quick Workout is built from her goal, and a chip still overrides it", async ({ page }) => {
  await athlete(page, "return_to_activity");
  await page.goto("/quick-workout");
  const mine = page.getByTestId("button-goal-profile");
  await expect(mine).toContainText("My goal · Return to activity");
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("button-duration-30").click();
  await page.getByTestId("button-focus-full").click();
  await page.getByTestId("button-goal-general").scrollIntoViewIfNeeded();
  await evidence(page, "quick-workout-my-goal-chip");
  // The goal chip fits a 320 px phone.
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId("button-goal-general").scrollIntoViewIfNeeded();
  await evidence(page, "quick-workout-my-goal-chip-320");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("button-generate").click();
  // On main: "30-min Full body · Strength".
  await expect(page.getByTestId("text-plan-name")).toHaveText("30-min Full body · Return to activity");
  await expect(page.getByTestId("text-plan-summary")).toContainText("Built for return to activity: main lifts 8–15 reps, 3–5 reps in reserve.");
  const rows = await page.locator("[data-testid^=row-plan-exercise-]").allInnerTexts();
  expect(rows.join(" ")).not.toMatch(/jump|burpee|skater|bound/i);
  await evidence(page, "quick-workout-return-to-activity-plan");

  // Picking a chip is an override for this session.
  await page.goto("/quick-workout");
  await page.getByTestId("button-goal-strength").click();
  await expect(page.getByTestId("button-goal-profile")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("button-generate").click();
  await expect(page.getByTestId("text-plan-name")).toHaveText(/· Strength$/);
});

test("The server builds from the stored goal profile when no chip is sent; each goal gets its own session", async ({ page }) => {
  await athlete(page, "return_to_activity");
  const build = async (body: Record<string, unknown>) => {
    const r = await page.request.post("/api/workouts/micro-session", { data: { mode: "instant", durationMinutes: 30, focus: "full", equipment: ["barbell", "dumbbells", "bench", "cable_machine", "machine", "kettlebell", "pullup_bar"], seed: 11, ...body } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json() as { plan: Plan }).plan;
  };
  const rta = await build({});
  expect(rta.name).toBe("30-min Full body · Return to activity");
  for (const e of rta.exercises) {
    const ex = CATALOG_BY_NAME.get(e.name.toLowerCase())!;
    expect(ex.pattern, e.name).not.toBe("plyo");
    expect(ex.skill, e.name).toBeLessThanOrEqual(2);
    if (ex.needs.some(n => n !== "bodyweight") && /^\d+(-\d+)?(\/side)?$/.test(e.reps)) {
      // On main: "5" on the barbell primaries.
      expect(e.reps.replace("/side", ""), e.name).toBe("8-15");
      expect(e.notes).toContain("Leave 3–5 reps in reserve.");
    }
  }
  // A legacy client that sends an intent keeps its behaviour.
  expect((await build({ intent: "strength" })).name).toBe("30-min Full body · Strength");

  // Her goal changes, the next session follows it.
  expect((await page.request.post("/api/profile", { data: { trainingGoal: "power" } })).ok()).toBeTruthy();
  const power = await build({});
  expect(power.name).toBe("30-min Full body · Power");
  expect(power.exercises[0].pattern).toBe("plyo");
  expect((await page.request.post("/api/profile", { data: { trainingGoal: "endurance" } })).ok()).toBeTruthy();
  const endurance = await build({});
  expect(endurance.format).toBe("circuit");
  expect(endurance.exercises.some(e => e.pattern === "conditioning")).toBe(true);
});
