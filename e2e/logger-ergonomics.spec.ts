/**
 * Logger ergonomics (P2 Active Workout; Session A 2026-12-12).
 *
 * 1. Redo. Fixing a mistyped set ("8 reps" that were 10) cleared the weight,
 *    and logging the set again stored a SECOND row for it: on `main`, set 1
 *    was stored as 100 × 8 and 100 × 10, so it counted twice in volume,
 *    history and progression. Now Redo keeps her numbers, and logging set N
 *    again replaces the stored set (one row per set, also for replays and two
 *    requests at once).
 * 2. Kilograms. An athlete who chose kg read kg everywhere but typed into a
 *    "Weight (lb)" field: her 60 kg squat was saved as 60 lb and shown back as
 *    "27.2 kg × 5". Now the field is in her unit (main logger and focus mode)
 *    and the saved pounds are exact.
 * 3. One-hand targets: Same weight, Same reps and Redo are 44 px tall
 *    (DESIGN_SYSTEM.md: 44 px+ targets in the logger). They were 28 px.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, PASSWORD, uniqueEmail } from "./support";

type StoredSet = { id: number; programExerciseId: number; exerciseId: number; setNumber: number; weight: number | null; reps: number | null; completed: boolean };

async function openLogger(page: Page) {
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  return json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
}

async function storedSets(page: Page, logId: number) {
  return json<StoredSet[]>(page.request, `/api/workout-logs/${logId}/sets`);
}

test("Redo keeps her numbers, and logging the set again corrects it instead of storing it twice", async ({ page }) => {
  await athleteWithProgram(page);
  const log = await openLogger(page);
  const weight = page.locator('[data-testid^="input-weight-"]').first();
  const reps = page.locator('[data-testid^="input-reps-"]').first();
  await weight.fill("100");
  await reps.fill("8");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toContainText("100 lb x 8");

  await page.locator('[data-testid^="button-redo-set-"]').first().click();
  // Her numbers are still there: fixing the reps is one field.
  await expect(weight).toHaveValue("100");
  await expect(reps).toHaveValue("8");
  await reps.fill("10");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toContainText("100 lb x 10");

  await expect.poll(async () => (await storedSets(page, log.id)).map(s => [s.setNumber, s.weight, s.reps, s.completed]))
    .toEqual([[1, 100, 10, true]]);
  await evidence(page, "redo-corrected");

  // After a reload it is the corrected set, once.
  await page.reload();
  await expect(page.locator('[data-testid^="row-completed-set-"]')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toContainText("100 lb x 10");
});

// Cold review: a set queued by a Wi-Fi drop waits for the next drain (reload
// or Finish). If she then corrects it (Redo → Log) and that request goes
// straight through, the older queued copy arrives later and replaces her
// correction. Her correction now queues behind it and is sent in order.
test("Correcting a set that is still queued from a Wi-Fi drop keeps the correction", async ({ page }) => {
  await athleteWithProgram(page);
  const log = await openLogger(page);
  let dropped = 0;
  await page.route("**/api/set-logs", route => {
    if (route.request().method() !== "POST" || dropped > 0) return route.continue();
    dropped++;
    return route.abort("connectionreset");
  });
  await page.locator('[data-testid^="input-weight-"]').first().fill("100");
  await page.locator('[data-testid^="input-reps-"]').first().fill("8");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect.poll(() => dropped).toBe(1);
  await expect(page.getByTestId("banner-syncing")).toBeVisible({ timeout: 10_000 });
  await page.unroute("**/api/set-logs");

  await page.locator('[data-testid^="button-redo-set-"]').first().click();
  await page.locator('[data-testid^="input-reps-"]').first().fill("10");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toContainText("100 lb x 10");

  // Finish sends anything still queued; the stored set is her correction.
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect(page.getByTestId("screen-comprehensive-summary")).toBeVisible({ timeout: 30_000 });
  expect((await storedSets(page, log.id)).map(s => [s.setNumber, s.weight, s.reps])).toEqual([[1, 100, 10]]);
});

// Codex on #52: offline, set 1 logged as 8, then Redo → 10, then Redo → 8.
// The drain remembered every version it had sent, so the final 8 matched the
// superseded first one and was dropped as "already stored": 10 was kept.
test("Offline: two corrections of one set replay to her last numbers", async ({ page, context }) => {
  await athleteWithProgram(page);
  const log = await openLogger(page);
  await context.setOffline(true);
  const reps = page.locator('[data-testid^="input-reps-"]').first();
  await page.locator('[data-testid^="input-weight-"]').first().fill("100");
  for (const [i, r] of ["8", "10", "8"].entries()) {
    if (i > 0) await page.locator('[data-testid^="button-redo-set-"]').first().click();
    await reps.fill(r);
    await page.getByRole("button", { name: /log set 1\//i }).click();
    await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toContainText(`100 lb x ${r}`);
  }
  await expect(page.getByText(/3 sets queued/i)).toBeVisible();
  await context.setOffline(false);
  await expect.poll(async () => (await storedSets(page, log.id)).map(s => [s.setNumber, s.weight, s.reps]), { timeout: 20_000 })
    .toEqual([[1, 100, 8]]);
  // And it stays 8 once the queue is empty.
  await expect(page.getByText(/sets? queued/i)).toHaveCount(0, { timeout: 20_000 });
  expect((await storedSets(page, log.id)).map(s => [s.setNumber, s.weight, s.reps])).toEqual([[1, 100, 8]]);
});

test("Set N of an exercise is one stored set: a replay with new numbers and two requests at once never add a second row", async ({ page }) => {
  await athleteWithProgram(page);
  const log = await openLogger(page);
  // The exercise the logger is on (taken from a real logged set, so ids are right).
  await page.locator('[data-testid^="input-weight-"]').first().fill("90");
  await page.locator('[data-testid^="input-reps-"]').first().fill("8");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect.poll(async () => (await storedSets(page, log.id)).length).toBe(1);
  const [first] = await storedSets(page, log.id);
  const body = (setNumber: number, w: number, r: number) => ({
    workoutLogId: log.id, programExerciseId: first.programExerciseId, exerciseId: first.exerciseId,
    setNumber, weight: w, reps: r, rpe: 7, completed: true,
  });

  // A replay of set 1 with corrected numbers (the offline queue's path).
  const replay = await page.request.post("/api/set-logs", { data: body(1, 95, 8) });
  expect(replay.status(), await replay.text()).toBe(200);
  // Two requests for set 2 at the same moment (two tabs, a retried tap).
  const both = await Promise.all([
    page.request.post("/api/set-logs", { data: body(2, 95, 7) }),
    page.request.post("/api/set-logs", { data: body(2, 95, 7) }),
  ]);
  expect(both.map(r => r.status())).toEqual([200, 200]);

  const rows = (await storedSets(page, log.id)).filter(s => s.programExerciseId === first.programExerciseId)
    .map(s => [s.setNumber, s.weight, s.reps]).sort((a, b) => a[0]! - b[0]!);
  expect(rows).toEqual([[1, 95, 8], [2, 95, 7]]);
});

test("An athlete who chose kilograms types kilograms, and her 60 kg is saved and shown as 60 kg", async ({ page }) => {
  await athleteWithProgram(page);
  const pref = await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } });
  expect(pref.status(), await pref.text()).toBe(200);
  const log = await openLogger(page);

  const weight = page.locator('[data-testid^="input-weight-"]').first();
  await expect(weight).toHaveAttribute("placeholder", "Weight (kg)");
  await weight.fill("60");
  await page.locator('[data-testid^="input-reps-"]').first().fill("5");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toContainText("60 kg x 5");

  // The set is saved in the background after the row ticks: wait for it.
  await expect.poll(async () => (await storedSets(page, log.id)).length).toBe(1);
  const [stored] = await storedSets(page, log.id);
  expect(stored.weight).toBeCloseTo(60 * 2.20462262185, 2); // pounds, exactly 60 kg

  // Same weight on set 2 copies 60 kg, in kg.
  await page.locator('[data-testid^="button-same-weight-"]').first().click();
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toHaveValue("60");
  // Typed key by key, two-decimal kilograms are hers (a first draft cut 61.25 to 61.2).
  await page.locator('[data-testid^="input-weight-"]').first().fill("");
  await page.locator('[data-testid^="input-weight-"]').first().pressSequentially("61.25", { delay: 30 });
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toHaveValue("61.25");
  await page.locator('[data-testid^="input-weight-"]').first().fill("62.5");
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toHaveValue("62.5");
  await evidence(page, "kg-entry");

  // Focus mode is in kg too.
  await page.getByTestId("button-toggle-focus").click();
  const focusWeight = page.locator('[data-testid^="input-focus-weight-"]');
  if (await focusWeight.isVisible().catch(() => false)) {
    await expect(focusWeight).toHaveAttribute("placeholder", "kg");
    await expect(focusWeight).toHaveValue("62.5");
  } else {
    // The rest timer owns focus mode while it runs; skip it and look again.
    await page.getByTestId("button-skip-timer").last().click();
    await expect(focusWeight).toBeVisible();
    await expect(focusWeight).toHaveAttribute("placeholder", "kg");
    await expect(focusWeight).toHaveValue("62.5");
  }
  await page.getByTestId("button-focus-complete-set-" + stored.programExerciseId).click();
  await expect.poll(async () => (await storedSets(page, log.id)).find(s => s.setNumber === 2)?.weight ?? null)
    .toBeCloseTo(62.5 * 2.20462262185, 2);
});

test("Same weight, Same reps and Redo are 44 px one-hand targets", async ({ page }) => {
  await athleteWithProgram(page);
  await openLogger(page);
  await page.locator('[data-testid^="input-weight-"]').first().fill("100");
  await page.locator('[data-testid^="input-reps-"]').first().fill("8");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.locator('[data-testid^="row-completed-set-"]').first()).toBeVisible();
  for (const loc of [
    page.locator('[data-testid^="button-same-weight-"]').first(),
    page.locator('[data-testid^="button-same-reps-"]').first(),
    page.getByRole("button", { name: /^redo set 1$/i }),
  ]) {
    const box = await loc.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

// Same race #50 fixed for /api/auth/register: two affiliate sign-ups with one
// email both passed the "email taken?" check, and the second insert hit the
// unique index → 500. It gets the same generic 400 as any taken email.
test("affiliate sign-up: two at once with one email give one account and the generic refusal, never a 500", async ({ baseURL }) => {
  const headers = { "Content-Type": "application/json", "X-Forwarded-Proto": "https" };
  const enabled = await fetch(`${baseURL}/api/affiliate/feature-flag`, { headers }).then(r => r.ok ? r.json() : null).catch(() => null);
  expect(enabled?.enabled, "the E2E server runs with AFFILIATE_PROGRAM_ENABLED=true").toBe(true);
  for (let round = 0; round < 5; round++) {
    const email = uniqueEmail("aff");
    const statuses = await Promise.all([0, 1].map(() => fetch(`${baseURL}/api/affiliate/signup`, {
      method: "POST", headers,
      body: JSON.stringify({ name: "Rae Lin", email, password: PASSWORD }),
    }).then(r => r.status)));
    expect(statuses.sort()).toEqual([200, 400]);
  }
});
