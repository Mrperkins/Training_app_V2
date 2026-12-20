/**
 * Session B 2026-12-20: a pregnant athlete is never given a calorie deficit.
 *
 * On `main` 71c8599 the fat-loss engine engaged on `goalType === "lose_fat"`
 * whatever the pathway. A fat-loss athlete who became pregnant, passed the
 * PAR-Q+ and switched to the prenatal (intrapartum) pathway through the
 * gated change-pathway route kept her calorie goal, and Nutrition served
 * her 1,485 kcal/day: a 750 kcal deficit, "−1.5 lb/week". change-pathway
 * clears the stored deficit, but the engine defaults it back to 750.
 * The macro calculator did the same for a prenatal athlete whose calorie
 * goal was "lose weight".
 *
 * The fix reuses the existing deterministic pause (the sustained-low-EA
 * layer): on the prenatal pathway the deficit is removed and calories sit at
 * estimated maintenance, with a reason that sends her to her midwife or
 * obstetrician. How much to add in pregnancy is a professional decision
 * and is not made here.
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type FatLoss = {
  tdee: number; calories: number; carbsG: number; appliedDeficitKcal: number; projectedWeeklyChangeLb: number;
  deficitPaused?: { reason: string } | null;
};
type Targets = { fatLoss: FatLoss | null };

const BODY = {
  name: "Ines", sex: "female", age: 31, heightInches: 65, currentWeightLb: 160, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};
const PARQ_CLEAR = {
  heartCondition: "no", chestPainActivity: "no", chestPainRest: "no", balanceLoss: "no",
  boneJointProblem: "no", bloodPressureMeds: "no", otherReason: "no",
};

async function fatLossAthlete(page: Page, tag: string) {
  await register(page, { email: uniqueEmail(`prenatal${tag}`), firstName: "Ines", intent: "athlete" });
  const r = await page.request.post("/api/profile", {
    data: { ...BODY, goalType: "lose_fat", goalSubType: "lose_weight", goalAggressiveness: 5, pathway: "fatLoss", trainingGoal: "fat_loss" },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function switchToPrenatal(page: Page) {
  const parq = await page.request.put("/api/assessments/parq_plus", {
    data: { resultJson: PARQ_CLEAR, acceptedDisclaimerAt: new Date().toISOString() },
  });
  expect(parq.ok(), await parq.text()).toBeTruthy();
  const due = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
  const sw = await page.request.post("/api/profile/change-pathway", { data: { pathway: "intrapartum", dueDate: due } });
  expect(sw.ok(), await sw.text()).toBeTruthy();
  const p = await json<{ pathway: string; goalType: string }>(page.request, "/api/profile");
  expect(p.pathway).toBe("intrapartum");
  // Her calorie goal is untouched by the pathway switch; that is the case under test.
  expect(p.goalType).toBe("lose_fat");
}

test("a fat-loss athlete who switches to the prenatal pathway gets no calorie deficit; Nutrition says why", async ({ page }) => {
  await fatLossAthlete(page, "switch");
  const before = await json<Targets>(page.request, "/api/nutrition/targets");
  expect(before.fatLoss!.appliedDeficitKcal).toBeGreaterThan(0); // control: the deficit exists off the prenatal pathway

  await switchToPrenatal(page);
  const t = await json<Targets>(page.request, "/api/nutrition/targets");
  const fl = t.fatLoss!;
  expect(fl.appliedDeficitKcal).toBe(0);
  expect(fl.calories).toBe(fl.tdee);
  expect(fl.projectedWeeklyChangeLb).toBe(0);
  expect(fl.deficitPaused?.reason).toMatch(/prenatal pathway/i);
  expect(fl.deficitPaused?.reason).toMatch(/midwife or obstetrician/i);

  await page.goto("/nutrition");
  await expect(page.getByText(`${fl.calories.toLocaleString("en-US")} kcal left today`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Deficit paused\./)).toBeVisible();
  await expect(page.getByText(/prenatal pathway/i).first()).toBeVisible();
  await evidence(page, "prenatal-no-deficit-01-nutrition");
});

test("the macro calculator gives a prenatal athlete maintenance, not a deficit, and stores no deficit", async ({ page }) => {
  await fatLossAthlete(page, "calc");
  await switchToPrenatal(page);
  const r = await page.request.post("/api/profile/calculate-macros", {
    data: { sex: "female", age: 31, heightInches: 65, currentWeightLb: 160, activityLevel: "moderately_active", goalType: "lose_fat", aggressiveness: 5, pathway: "intrapartum" },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const m = await r.json() as { calories: number; tdee: number };
  expect(m.calories).toBe(m.tdee);
  const p = await json<{ fatLossDeficitKcal: number | null }>(page.request, "/api/profile");
  expect(p.fatLossDeficitKcal).toBeNull();
});

test("off the prenatal pathway the fat-loss deficit is unchanged", async ({ page }) => {
  await fatLossAthlete(page, "ctl");
  const r = await page.request.post("/api/profile/calculate-macros", {
    data: { sex: "female", age: 31, heightInches: 65, currentWeightLb: 160, activityLevel: "moderately_active", goalType: "lose_fat", aggressiveness: 5, pathway: "fatLoss" },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const m = await r.json() as { calories: number; tdee: number };
  expect(m.tdee - m.calories).toBe(1000);
  const t = await json<Targets>(page.request, "/api/nutrition/targets");
  expect(t.fatLoss!.appliedDeficitKcal).toBe(1000);
  expect(t.fatLoss!.deficitPaused ?? null).toBeNull();
});
