/**
 * POST /api/profile is the athlete's own profile form. Server-managed state
 * (billing and entitlements, quota counters, safety gates, engine anchors,
 * lab values, account lifecycle) is not hers to write through it.
 *
 * On `main` (3f13cf7) both tests fail: the profile write changed her
 * subscription and entitlements, and Profile → Edit goal → Save returned 400
 * for every trialing athlete (the sheet echoes the profile back, and
 * trialEndsAt arrives as a JSON string).
 */
import { test, expect } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type Sub = { tier: string; status: string; billingInterval: string | null; hasActiveSubscription: boolean; formCheckCredits: number; features: Record<string, boolean> };
type Profile = Record<string, unknown> & { goalType: string | null };

const SERVER_MANAGED = {
  subscriptionTier: "elite", subscriptionStatus: "active", billingInterval: "lifetime", grandfatheredPricing: true,
  stripeCustomerId: "cus_x", stripeSubscriptionId: "sub_x", formCheckCredits: 999,
  forcedRestUntil: null, forcedDeloadUntil: null, experienceTier: "advanced",
  fatLossDeficitKcal: 3000, measuredRmrKcal: 4000, calendarFeedToken: "guessable", currentShiftType: "night",
};

test("an athlete's profile write can't change her billing, entitlements, safety gates or engine state", async ({ page }) => {
  await register(page, { email: uniqueEmail("fields"), firstName: "Mia", intent: "athlete" });
  const sub0 = await json<Sub>(page.request, "/api/subscription");
  const p0 = await json<Profile>(page.request, "/api/profile");

  const r = await page.request.post("/api/profile", { data: { name: "Mia", ...SERVER_MANAGED } });
  expect(r.ok(), await r.text()).toBeTruthy();

  const sub1 = await json<Sub>(page.request, "/api/subscription");
  expect(sub1).toEqual(sub0);
  expect(sub1.hasActiveSubscription).toBe(false);
  const p1 = await json<Profile>(page.request, "/api/profile");
  expect(p1.name).toBe("Mia"); // her own fields still save
  for (const k of Object.keys(SERVER_MANAGED)) expect(p1[k], k).toEqual(p0[k]);
});

test("Profile → Edit goal → Save works for a trialing athlete", async ({ page }) => {
  await register(page, { email: uniqueEmail("goalsheet"), firstName: "Lia", intent: "athlete" });
  expect((await json<Sub>(page.request, "/api/subscription")).status).toBe("trialing");
  const prof = await page.request.post("/api/profile", {
    data: {
      name: "Lia", sex: "female", age: 29, heightInches: 66, currentWeightLb: 150, activityLevel: "moderately_active",
      goalType: "gain_muscle", pathway: "hypertrophy", trainingExperience: "intermediate", daysPerWeek: 4,
      sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
    },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();

  await page.goto("/profile");
  await page.getByTestId("button-edit-goal").click();
  await page.getByTestId("button-subtype-lose_weight").click();
  const saved = page.waitForResponse(res => res.url().endsWith("/api/profile") && res.request().method() === "POST");
  await page.getByTestId("button-save-goal-edit").click();
  const res = await saved;
  expect(res.ok(), `${res.status()} ${await res.text()}`).toBeTruthy();
  await expect(page.getByText("Goal updated!").first()).toBeVisible();
  await evidence(page, "profile-goal-sheet-saved");
  expect((await json<Profile>(page.request, "/api/profile")).goalType).toBe("lose_fat");
});

test("a coach's profile write can't change her plan, seats, Stripe state or AI metering", async ({ page }) => {
  await register(page, { email: uniqueEmail("coachfields"), firstName: "Cora", intent: "coach" });
  await page.request.get("/api/coach/profile"); // creates the row
  const status0 = await json<Record<string, unknown>>(page.request, "/api/coach/billing/status");
  const c0 = await json<Record<string, unknown>>(page.request, "/api/coach/profile");
  const write = {
    billingTier: "agency", billingStatus: "active", billingInterval: "year", grandfatheredPricing: true,
    stripeCustomerId: "cus_x", stripeSubscriptionId: "sub_x", clientSlotLimit: 999, extraSeats: 500,
    aiUsageCount: 0, aiOverageCount: 0, grossMarginPct: 9999,
  };
  const r = await page.request.patch("/api/coach/profile", { data: { tagline: "Strong, simply.", ...write } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const c1 = await json<Record<string, unknown>>(page.request, "/api/coach/profile");
  expect(c1.tagline).toBe("Strong, simply."); // her own fields still save
  for (const k of Object.keys(write)) expect(c1[k], k).toEqual(c0[k]);
  expect(await json<Record<string, unknown>>(page.request, "/api/coach/billing/status")).toEqual(status0);
});
