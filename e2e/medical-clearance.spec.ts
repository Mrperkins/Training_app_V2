/**
 * A "yes" to chest pain on the health screen pauses workouts (launch audit C4,
 * 2026-12-25). On `main` 2410b82 Home still said "Full session · train as
 * programmed" and the workout opened.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

const FLAGGED = {
  heartCondition: "no", chestPainActivity: "yes", chestPainRest: "no", balanceLoss: "no",
  boneJointProblem: "no", bloodPressureMeds: "no", otherReason: "no",
};
const flag = async (page: Page) => {
  const r = await page.request.put("/api/assessments/parq_plus", { data: { resultJson: FLAGGED, acceptedDisclaimerAt: new Date().toISOString() } });
  expect(r.ok(), await r.text()).toBeTruthy();
};
const start = async (page: Page) => {
  const active = (await json<Array<{ id: number; isActive: boolean }>>(page.request, "/api/user-programs")).find((p) => p.isActive)!;
  return page.request.post("/api/workout-logs", { data: { userProgramId: active.id } });
};

test("without a coach: workouts stay closed until she confirms a doctor cleared her", async ({ page }) => {
  await athleteWithProgram(page);
  await flag(page);
  expect((await start(page)).status()).toBe(423);

  await page.goto("/");
  await expect(page.getByText("See a doctor before you train").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("button-begin-session")).toHaveCount(0);
  await page.goto("/workout");
  await expect(page.getByTestId("card-medical-clearance")).toBeVisible();
  await expect(page.getByTestId("text-emergency")).toContainText("911");
  await expect(page.getByTestId("button-self-clear")).toBeDisabled();
  await evidence(page, "medical-clearance-01-gate");
  await page.getByTestId("checkbox-doctor-cleared").check();
  await page.getByTestId("button-self-clear").click();
  await expect(page.getByTestId("card-medical-clearance")).toHaveCount(0);
  // The workout opens, and starts, where the notice was.
  await expect.poll(async () => (await page.request.get("/api/workout-logs/in-progress")).json().then((l) => !!l?.id), { timeout: 20_000 }).toBe(true);
  await evidence(page, "medical-clearance-02-open");

  // A new "yes" closes them again.
  await flag(page);
  expect((await start(page)).status()).toBe(423);
});

test("with a coach: only the coach can clear her, and is told", async ({ page, browser }) => {
  await athleteWithProgram(page);
  const ctx = await browser.newContext();
  const coach = await ctx.newPage();
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await page.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();

  await flag(page);
  expect((await page.request.post("/api/assessments/parq_plus/self-clearance", { data: { doctorCleared: true } })).status()).toBe(403);
  await page.goto("/workout");
  await expect(page.getByTestId("button-clearance-message-coach")).toBeVisible();
  await expect(page.getByTestId("button-self-clear")).toHaveCount(0);
  type Alert = { type: string; clientUserId: string; resolved: boolean };
  const alert = (await json<Alert[]>(coach.request, "/api/coach/alerts")).find((a) => a.type === "medical_clearance");
  expect(alert, "the coach has an alert").toBeTruthy();

  // The coach has to go over it with her first.
  const url = `/api/coach/clients/${alert!.clientUserId}/assessments/parq_plus/acknowledge`;
  expect((await coach.request.post(url, { data: { note: "ok" } })).status()).toBe(400);
  expect((await start(page)).status()).toBe(423);
  const ack = await coach.request.post(`/api/coach/clients/${alert!.clientUserId}/assessments/parq_plus/acknowledge`, { data: { note: "Cardiology cleared her 12/20", reviewedWithAthlete: true } });
  expect(ack.ok(), await ack.text()).toBeTruthy();
  expect((await start(page)).ok()).toBeTruthy();
  await ctx.close();
});
