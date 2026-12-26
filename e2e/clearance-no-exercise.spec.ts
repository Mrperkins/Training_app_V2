/**
 * Session B 2026-12-26, on #81 (health-screen gate). While a flagged health
 * screen awaits clearance, Home said "See a doctor before you train … Hold all
 * training", and directly under it prescribed a recovery session with 25 min
 * of Zone-2 cardio and a mobility flow; once she had logged anything, her
 * Recovery Coach line on Home read "actively recover: easy mobility,
 * nasal-breathing Zone 2". The plan now prescribes no exercise.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

const FLAGGED = {
  heartCondition: "no", chestPainActivity: "yes", chestPainRest: "no", balanceLoss: "no",
  boneJointProblem: "no", bloodPressureMeds: "no", otherReason: "no",
};
type Synthesis = { training: { directive: string }; recovery: { modalities: string[]; note: string; session: Array<{ modality: string; label: string }> } };

for (const width of [320, 390]) {
  test(`a flagged health screen: no exercise in today's plan, on the API and on Home (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await athleteWithProgram(page);
    const r = await page.request.put("/api/assessments/parq_plus", { data: { resultJson: FLAGGED, acceptedDisclaimerAt: new Date().toISOString() } });
    expect(r.ok(), await r.text()).toBeTruthy();
    // One logged night, so Home shows her team's lines (it hides them on no data).
    const sleep = await page.request.post("/api/sleep/manual", { data: { durationHours: 7.5, qualityRating: 4 } });
    expect(sleep.ok(), await sleep.text()).toBeTruthy();

    const s = await json<Synthesis>(page.request, "/api/daily-synthesis");
    expect(s.training.directive).toBe("rest");
    for (const m of ["zone2_cardio", "mobility", "low_impact", "breathwork"]) {
      expect(s.recovery.modalities, m).not.toContain(m);
      expect(s.recovery.session.map((i) => i.modality), m).not.toContain(m);
    }
    expect(s.recovery.session[0]?.modality).toBe("medical_clearance");

    await page.goto("/");
    await expect(page.getByText("See a doctor before you train").first()).toBeVisible({ timeout: 20_000 });
    const team = page.getByTestId("card-team-today");
    await expect(team).toContainText("Hold all exercise");
    await expect(page.getByText(/Zone 2|Zone-2|Mobility flow|actively recover/i)).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "no sideways scroll").toBeLessThanOrEqual(0);
    await evidence(page, `clearance-home-${width}`, { fullPage: true });
  });
}
