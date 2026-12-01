/**
 * WP3.7 — the primary Nutrition tab owns its actions (no classic detour)
 * and shows the same target the engines compute.
 */
import { test, expect } from "@playwright/test";
import { json, register, uniqueEmail } from "./support";
import { resolveNutritionTarget, type NutritionTargetsResponse } from "../shared/nutrition-target";

test("log a meal, water and a supplement from the Nutrition tab; target matches the engine", async ({ page }) => {
  await register(page, { email: uniqueEmail("nut"), firstName: "Nia", intent: "athlete" });
  const macros = await (await page.request.post("/api/profile/calculate-macros", {
    data: { sex: "female", age: 31, heightInches: 65, currentWeightLb: 150, activityLevel: "moderately_active", goalType: "gain_muscle" },
  })).json();
  await page.request.post("/api/profile", { data: {
    name: "Nia", sex: "female", age: 31, heightInches: 65, currentWeightLb: 150, goalType: "gain_muscle", pathway: "hypertrophy",
    activityLevel: "moderately_active", onboardingCompleted: true,
    recommendedCalories: macros.calories, recommendedProteinG: macros.proteinG, recommendedCarbsG: macros.carbsG, recommendedFatG: macros.fatG,
  } });

  await page.goto("/nutrition");
  const targets = await json<NutritionTargetsResponse>(page.request, "/api/nutrition/targets");
  const synthesis = await json<{ nutrition: { kcalDelta: number } }>(page.request, "/api/daily-synthesis");
  const expected = resolveNutritionTarget(targets, { synthesis })!;
  await expect(page.getByText(`/ ${expected.calories.toLocaleString()} kcal`)).toBeVisible();

  // Meal (manual entry — no external food provider in the test env).
  await page.getByTestId("button-log-meal").click();
  await page.getByText("Enter manually").first().click();
  await page.getByTestId("input-meal-name").fill("Chicken rice bowl");
  await page.getByTestId("input-meal-kcal").fill("640");
  await page.getByTestId("button-save-meal").click();
  await expect(page.getByText("Chicken rice bowl")).toBeVisible();

  // Water.
  await page.getByTestId("button-water-500").click();
  await expect.poll(async () => (await json<{ totalMl: number }>(page.request, "/api/hydration")).totalMl).toBe(500);

  // Supplement: add custom, mark taken.
  await page.getByTestId("button-add-supplement").click();
  await page.getByTestId("input-supplement-name").fill("Creatine monohydrate");
  await page.getByTestId("input-supplement-dose").fill("5 g daily");
  await page.getByTestId("button-save-supplement").click();
  await page.getByRole("checkbox", { name: /mark creatine monohydrate taken/i }).click();
  await expect.poll(async () => (await json<Array<{ name: string; takenToday: boolean }>>(page.request, "/api/supplements")).find(s => /creatine/i.test(s.name))?.takenToday).toBe(true);

  // Everything survives a reload and stays on the primary tab.
  await page.reload();
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect(page.getByText("Chicken rice bowl")).toBeVisible();
  await expect(page.getByText("640").first()).toBeVisible();
});
