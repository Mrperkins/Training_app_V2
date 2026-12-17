/**
 * The coach progression scan and its cards are in the athlete's unit
 * (Session A, 2026-12-17; Session B's open item 1 of 2026-12-16).
 *
 * Loads are stored in pounds. The scan added pounds (+5 lb upper, +10 lb
 * lower), so a kg athlete's 22.5 kg goblet squat got a 27.04 kg card that no
 * dumbbell makes, with the reason "add 10 lb". Every coach view printed the
 * stored pounds: "49.604 → 59.604 lbs", and a coach editing the card typed
 * pounds for an athlete who loads kilograms.
 *
 * The wedding post-event Transition (85%) is a load cap: the scan rounded
 * 135 lb × 0.85 = 114.75 up to 115, above the cap.
 *
 * Cold review: the pain and readiness gates relabelled an increase "maintain
 * … holding load" but kept the increased weight, so approving the card wrote
 * the increase into her program; and a kg Edit → Save that changed only the
 * reps rewrote an off-plate load (135 lb shown as 61.2 kg, saved 134.923).
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";
import { formatLoad, LB_PER_KG } from "../shared/weight-entry";

type Suggestion = {
  id: number; exerciseId: number; suggestionType: string; reasoning: string;
  currentWeight: number | null; proposedWeight: number | null; proposedReps: number | null; clientUnit?: string;
};

const kgLb = (kg: number) => Math.round(kg * LB_PER_KG * 1000) / 1000;

async function exerciseId(page: Page, name: string): Promise<number> {
  const all = await json<Array<{ id: number; name: string }>>(page.request, "/api/exercises");
  const hit = all.find(e => e.name === name);
  expect(hit, `${name} is in the catalog`).toBeTruthy();
  return hit!.id;
}

/** An athlete on a one-lift program, in `unit`. */
async function oneLiftAthlete(page: Page, lift: string, unit: "kg" | "lb", reps = "8-10") {
  await athleteWithProgram(page);
  if (unit === "kg") expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const liftId = await exerciseId(page, lift);
  const prog = await page.request.post("/api/custom-program", {
    data: { name: `${lift} block`, daysPerWeek: 1, totalWeeks: 4, days: [{ dayNumber: 1, exercises: [{ exerciseId: liftId, sets: 3, reps, rpe: 7, orderIndex: 0 }] }] },
  });
  expect(prog.ok(), await prog.text()).toBeTruthy();
  const { id: programId } = await prog.json() as { id: number };
  expect((await page.request.post("/api/user-programs", { data: { programId, currentWeek: 1, currentDay: 1, isActive: true } })).ok()).toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${programId}/workouts`);
  const day1 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;
  const [slot] = await json<Array<{ id: number; exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  return { liftId, slot, userProgramId: active.id, day1 };
}

/** Three finished sessions, every set at `lb` × `reps` @ RPE 6. */
async function threeEasySessions(page: Page, s: Awaited<ReturnType<typeof oneLiftAthlete>>, lb: number, reps: number) {
  for (let w = 0; w < 3; w++) {
    const log = await page.request.post("/api/workout-logs", { data: { userProgramId: s.userProgramId, programWorkoutId: s.day1.id } });
    expect(log.ok(), await log.text()).toBeTruthy();
    const { id } = await log.json() as { id: number };
    for (let n = 1; n <= 3; n++) {
      const r = await page.request.post("/api/set-logs", {
        data: { workoutLogId: id, programExerciseId: s.slot.id, exerciseId: s.liftId, setNumber: n, weight: lb, reps, rpe: 6, completed: true },
      });
      expect(r.ok(), await r.text()).toBeTruthy();
    }
    expect((await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  }
}

async function coachFor(athlete: Page, coach: Page) {
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await athlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
}

async function scannedCard(coach: Page, liftId: number): Promise<Suggestion> {
  const scan = await coach.request.post("/api/coach/progression/scan");
  expect(scan.ok(), await scan.text()).toBeTruthy();
  const card = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(s => s.exerciseId === liftId);
  expect(card, "the scan made a card for the lift").toBeTruthy();
  return card!;
}

test("a kg athlete's scan card is on her plates and the coach reads and edits it in kg", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const s = await oneLiftAthlete(athlete, "Goblet Squat", "kg");
    await coachFor(athlete, coach);
    await threeEasySessions(athlete, s, kgLb(22.5), 10);
    const card = await scannedCard(coach, s.liftId);

    // Engine: main proposed 49.604 + 10 = 59.604 lb (27.04 kg), "add 10 lb".
    expect(card.suggestionType).toBe("load_increase");
    expect(formatLoad(card.proposedWeight, "kg")).toBe("27.5");
    expect(card.reasoning).toContain("add 5 kg (to 27.5 kg)");
    expect(card.reasoning).not.toContain("lb");
    expect(card.clientUnit).toBe("kg");

    // Approvals queue: main read "Goblet Squat: 49.604 → 59.604 lbs (8 reps)".
    await coach.goto("/coach/approvals");
    const row = coach.getByTestId(`text-client-${card.id}`).locator("xpath=..");
    await expect(row).toContainText("Goblet Squat: 22.5 → 27.5 kg (8 reps)", { timeout: 20_000 });
    await expect(row).not.toContainText("lb");
    await evidence(coach, "coach-approvals-kg-card");

    // Edit in her unit: the field shows 27.5 under "Weight (kg)"; 25 saves 25 kg.
    await coach.getByTestId(`button-edit-${card.id}`).click();
    const field = coach.getByTestId(`input-edit-weight-${card.id}`);
    await expect(field).toHaveValue("27.5");
    await expect(coach.getByText("Weight (kg)")).toBeVisible();
    await evidence(coach, "coach-approvals-kg-edit");
    // Text that is not a load is refused: nothing stored, the card not marked edited (Codex on #62).
    await field.fill("25 kg");
    await coach.getByTestId(`button-save-edit-${card.id}`).click();
    // exact: Radix also announces the toast as "Notification Enter a weight…"
    // in a live region, which Google Chrome renders (strict-mode violation).
    await expect(coach.getByText("Enter a weight", { exact: true })).toBeVisible();
    const refused = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(x => x.id === card.id)! as Suggestion & { edited: boolean };
    expect(refused.edited).toBe(false);
    expect(refused.proposedWeight).toBe(card.proposedWeight);
    await field.fill("25");
    await coach.getByTestId(`button-save-edit-${card.id}`).click();
    await expect(row).toContainText("Goblet Squat: 22.5 → 25 kg", { timeout: 20_000 });
    const edited = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(x => x.id === card.id)!;
    expect(edited.proposedWeight).toBeCloseTo(kgLb(25), 2);

    // Command center pill: main read "49.604 lb → 55.116 lb".
    await coach.goto("/coach");
    const pill = coach.getByTestId(`pill-weight-${card.id}`);
    await expect(pill).toContainText("22.5 kg", { timeout: 20_000 });
    await expect(pill).toContainText("25 kg");
    await expect(pill).not.toContainText("lb");
    await pill.scrollIntoViewIfNeeded();
    await evidence(coach, "coach-center-kg-pill");
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

test("a pound athlete's scan card is unchanged: +10 lb on a lower-body lift, shown in lb", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const s = await oneLiftAthlete(athlete, "Back Squat", "lb");
    await coachFor(athlete, coach);
    await threeEasySessions(athlete, s, 135, 10);
    const card = await scannedCard(coach, s.liftId);
    expect(card.proposedWeight).toBe(145);
    expect(card.reasoning).toContain("add 10 lb");
    expect(card.clientUnit).toBe("lb");
    await coach.goto("/coach/approvals");
    const row = coach.getByTestId(`text-client-${card.id}`).locator("xpath=..");
    await expect(row).toContainText("Back Squat: 135 → 145 lb (8 reps)", { timeout: 20_000 });
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

test("the wedding post-event Transition card is on her plates and never above 85%", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const s = await oneLiftAthlete(athlete, "Back Squat", "lb");
    await coachFor(athlete, coach);
    await threeEasySessions(athlete, s, 135, 10);
    const past = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    expect((await athlete.request.post("/api/profile", { data: { pathway: "wedding", weddingEventDate: past } })).ok()).toBeTruthy();
    const card = await scannedCard(coach, s.liftId);
    expect(card.reasoning).toContain("Post-event recovery");
    // main: 135 × 0.85 = 114.75 → 115 (above the cap, off a 5 lb barbell step).
    expect(card.proposedWeight).toBe(110);
    expect(card.proposedWeight!).toBeLessThanOrEqual(135 * 0.85);
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

async function threeSessions(page: Page, s: Awaited<ReturnType<typeof oneLiftAthlete>>, lb: number, reps: number, rpe: number) {
  for (let w = 0; w < 3; w++) {
    const log = await page.request.post("/api/workout-logs", { data: { userProgramId: s.userProgramId, programWorkoutId: s.day1.id } });
    expect(log.ok(), await log.text()).toBeTruthy();
    const { id } = await log.json() as { id: number };
    for (let n = 1; n <= 3; n++) {
      const r = await page.request.post("/api/set-logs", {
        data: { workoutLogId: id, programExerciseId: s.slot.id, exerciseId: s.liftId, setNumber: n, weight: lb, reps, rpe, completed: true },
      });
      expect(r.ok(), await r.text()).toBeTruthy();
    }
    expect((await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  }
}

test("a pain-gated card holds her last load, so approving it writes no increase", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const s = await oneLiftAthlete(athlete, "Back Squat", "lb");
    await coachFor(athlete, coach);
    await threeEasySessions(athlete, s, 135, 10);
    const pain = await athlete.request.post("/api/pain-reports", { data: { location: "knee_left", severity: 7 } });
    expect(pain.ok(), await pain.text()).toBeTruthy();
    const card = await scannedCard(coach, s.liftId);
    // A knee pain report gates the card (readiness turns "stop" first, then the pain region).
    expect(card.reasoning).toMatch(/\[(readiness_gate|pain_gate_region)\]/);
    expect(card.suggestionType).toBe("maintain");
    // main: "holding load" at 145.
    expect(card.proposedWeight).toBe(135);
    // The reason agrees with the card: it read "holding load. All sets reached
    // 10 reps — add 10 lb and reset to 8 reps." next to 135 → 135 (B, 2026-12-17).
    expect(card.reasoning).not.toMatch(/add \d/);
    expect(card.reasoning).toContain("Holding at 135 lb for 8 reps");
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

test("a kg coach edit that changes only reps keeps an off-plate load as stored", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const s = await oneLiftAthlete(athlete, "Back Squat", "kg");
    await coachFor(athlete, coach);
    // Hard sessions at an old pound load (135 lb = 61.23 kg): the scan holds it.
    await threeSessions(athlete, s, 135, 10, 9);
    const card = await scannedCard(coach, s.liftId);
    expect(card.suggestionType).toBe("maintain");
    expect(card.proposedWeight).toBe(135);
    await coach.goto("/coach/approvals");
    await coach.getByTestId(`button-edit-${card.id}`).click();
    await expect(coach.getByTestId(`input-edit-weight-${card.id}`)).toHaveValue("61.2", { timeout: 20_000 });
    await coach.getByTestId(`input-edit-reps-${card.id}`).fill("9");
    await coach.getByTestId(`button-save-edit-${card.id}`).click();
    await expect.poll(async () => (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(x => x.id === card.id)!.proposedReps).toBe(9);
    const after = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(x => x.id === card.id)!;
    expect(after.proposedWeight).toBe(135);
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

test("a kg athlete's wedding Transition card is on her plates and never above 85% (B, 2026-12-17)", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const s = await oneLiftAthlete(athlete, "Back Squat", "kg");
    await coachFor(athlete, coach);
    await threeEasySessions(athlete, s, kgLb(60), 10);
    const past = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    expect((await athlete.request.post("/api/profile", { data: { pathway: "wedding", weddingEventDate: past } })).ok()).toBeTruthy();
    const card = await scannedCard(coach, s.liftId);
    expect(card.reasoning).toContain("Post-event recovery");
    // 60 kg × 0.85 = 51 kg: on her plates and at or under the cap.
    expect(formatLoad(card.proposedWeight, "kg")).toBe("50");
    expect(card.proposedWeight!).toBeLessThanOrEqual(kgLb(60) * 0.85 + 0.001);
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});

test("bulk approve across a kg and a lb client pushes each card as shown, each told in her unit (B, 2026-12-17)", async ({ browser }) => {
  const kgCtx = await browser.newContext();
  const lbCtx = await browser.newContext();
  const coachCtx = await browser.newContext({ viewport: { width: 320, height: 720 } });
  const kgAthlete = await kgCtx.newPage();
  const lbAthlete = await lbCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const kgS = await oneLiftAthlete(kgAthlete, "Goblet Squat", "kg");
    const lbS = await oneLiftAthlete(lbAthlete, "Back Squat", "lb");
    await coachFor(kgAthlete, coach);
    const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
    expect((await lbAthlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
    await threeEasySessions(kgAthlete, kgS, kgLb(22.5), 10);
    await threeEasySessions(lbAthlete, lbS, 135, 10);
    const kgCard = await scannedCard(coach, kgS.liftId);
    const lbCard = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(x => x.exerciseId === lbS.liftId)!;
    expect(lbCard, "the scan made the pound client's card").toBeTruthy();

    // 320 px: both cards in their own unit, no horizontal overflow.
    await coach.goto("/coach/approvals");
    const kgRow = coach.getByTestId(`text-client-${kgCard.id}`).locator("xpath=..");
    const lbRow = coach.getByTestId(`text-client-${lbCard.id}`).locator("xpath=..");
    await expect(kgRow).toContainText("Goblet Squat: 22.5 → 27.5 kg (8 reps)", { timeout: 20_000 });
    await expect(lbRow).toContainText("Back Squat: 135 → 145 lb (8 reps)");
    expect(await coach.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await evidence(coach, "approvals-kg-and-lb-320", { fullPage: true });

    await coach.getByTestId("button-bulk-approve").click();
    await expect.poll(async () => (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).length).toBe(0);
    const approved = await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=approved");
    expect(approved.find(x => x.id === kgCard.id)!.proposedWeight).toBe(kgCard.proposedWeight);
    expect(approved.find(x => x.id === lbCard.id)!.proposedWeight).toBe(145);

    const kgNote = (await json<Array<{ type: string; message: string }>>(kgAthlete.request, "/api/notifications")).find(n => n.type === "program_update")!;
    expect(kgNote.message).toContain("Goblet Squat: 22.5 → 27.5 kg");
    expect(kgNote.message).not.toContain("lb");
    const lbNote = (await json<Array<{ type: string; message: string }>>(lbAthlete.request, "/api/notifications")).find(n => n.type === "program_update")!;
    expect(lbNote.message).toContain("Back Squat: 135 → 145 lb");
  } finally {
    await kgCtx.close();
    await lbCtx.close();
    await coachCtx.close();
  }
});
