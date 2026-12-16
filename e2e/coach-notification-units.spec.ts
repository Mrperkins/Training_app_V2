/**
 * The coach-approval notification reads in her unit (Session B, 2026-12-16).
 *
 * When a coach approves a progression card, the athlete gets a notification
 * that is also sent to her phone as a push. Both messages printed pounds
 * whatever her unit: a kg athlete read "Back Squat: 135 → 145 lb", and the
 * no-slot message #60 added read "Goblet Squat at 50 lb … (was 50 lb)".
 * Loads read as the app shows them elsewhere (`formatLoad`): a stored
 * 132.277 lb read "132.277" to an lb athlete; it reads 132.3 now.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, json, register, uniqueEmail } from "./support";
import { formatLoad } from "../shared/weight-entry";

type Suggestion = { id: number; exerciseId: number; programExerciseId: number | null; currentWeight: number | null; proposedWeight: number | null };

async function exerciseId(page: Page, name: string): Promise<number> {
  const all = await json<Array<{ id: number; name: string }>>(page.request, "/api/exercises");
  const hit = all.find(e => e.name === name);
  expect(hit, `${name} is in the catalog`).toBeTruthy();
  return hit!.id;
}

async function apreSquatter(page: Page, unit: "kg" | "lb") {
  await athleteWithProgram(page);
  if (unit === "kg") expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const squat = await exerciseId(page, "Back Squat");
  const prog = await page.request.post("/api/custom-program", {
    data: { name: "APRE squat", daysPerWeek: 1, totalWeeks: 4, days: [{ dayNumber: 1, exercises: [{ exerciseId: squat, sets: 4, reps: "6", rpe: 8, orderIndex: 0, progressionMode: "apre-6" }] }] },
  });
  expect(prog.ok(), await prog.text()).toBeTruthy();
  const { id: programId } = await prog.json() as { id: number };
  expect((await page.request.post("/api/user-programs", { data: { programId, currentWeek: 1, currentDay: 1, isActive: true } })).ok()).toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${programId}/workouts`);
  const day1 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;
  const [slot] = await json<Array<{ id: number; exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  return { slot, userProgramId: active.id, day1 };
}

async function coachFor(athlete: Page, coach: Page) {
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await athlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
}

async function approvedNote(athlete: Page, coach: Page, suggestionId: number): Promise<{ message: string; sug: Suggestion }> {
  const approve = await coach.request.post(`/api/coach/progression/suggestions/${suggestionId}/approve`);
  expect(approve.ok(), await approve.text()).toBeTruthy();
  const sug = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=approved")).find(s => s.id === suggestionId)!;
  const notes = await json<Array<{ type: string; message: string; payload: { suggestionId?: number } | null }>>(athlete.request, "/api/notifications");
  const note = notes.find(n => n.type === "program_update" && n.payload?.suggestionId === suggestionId);
  expect(note, JSON.stringify(notes)).toBeTruthy();
  return { message: note!.message, sug };
}

for (const unit of ["kg", "lb"] as const) {
  test(`program-update notification reads in ${unit} for a ${unit} athlete`, async ({ browser }) => {
    const athleteCtx = await browser.newContext();
    const coachCtx = await browser.newContext();
    const athlete = await athleteCtx.newPage();
    const coach = await coachCtx.newPage();
    try {
      const { slot } = await apreSquatter(athlete, unit);
      await coachFor(athlete, coach);
      const anchor = await athlete.request.post("/api/workout/apre/anchor", { data: { programExerciseId: slot.id, anchorReps: 9, currentWeightLb: 132.277 } });
      expect(anchor.status(), await anchor.text()).toBe(200);
      const { suggestionId } = await anchor.json() as { suggestionId: number };
      const { message, sug } = await approvedNote(athlete, coach, suggestionId);
      // On main a kg athlete read "(Back Squat: 132.277 → … lb)".
      expect(message).toBe(`Coach updated your program. Changes go live at your next session. (Back Squat: ${formatLoad(sug.currentWeight, unit)} → ${formatLoad(sug.proposedWeight, unit)} ${unit})`);
    } finally {
      await athleteCtx.close();
      await coachCtx.close();
    }
  });
}

test("the no-slot recommendation (#60) reads in kg for a kg athlete", async ({ browser }) => {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  try {
    const { slot, userProgramId, day1 } = await apreSquatter(athlete, "kg");
    await coachFor(athlete, coach);
    const goblet = await exerciseId(athlete, "Goblet Squat");
    expect((await athlete.request.post(`/api/user-programs/${userProgramId}/swaps`, {
      data: { programExerciseId: slot.id, originalExerciseId: slot.exerciseId, replacementExerciseId: goblet, reason: "Rack taken" },
    })).ok()).toBeTruthy();
    // Three finished goblet-squat sessions at 22.5 kg in the swapped slot, easy and over target reps.
    for (let w = 0; w < 3; w++) {
      const log = await athlete.request.post("/api/workout-logs", { data: { userProgramId, programWorkoutId: day1.id } });
      expect(log.ok(), await log.text()).toBeTruthy();
      const { id } = await log.json() as { id: number };
      for (let n = 1; n <= 3; n++) {
        const s = await athlete.request.post("/api/set-logs", {
          data: { workoutLogId: id, programExerciseId: slot.id, exerciseId: goblet, setNumber: n, weight: 49.604, reps: 10, rpe: 6, completed: true },
        });
        expect(s.ok(), await s.text()).toBeTruthy();
      }
      expect((await athlete.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
    }
    expect((await coach.request.post("/api/coach/progression/scan")).ok()).toBeTruthy();
    const card = (await json<Suggestion[]>(coach.request, "/api/coach/progression/suggestions?status=pending")).find(s => s.exerciseId === goblet);
    expect(card).toBeTruthy();
    const { message, sug } = await approvedNote(athlete, coach, card!.id);
    // On main: "Coach recommends Goblet Squat at 55 lb next time you do it (was 49.604 lb)."
    expect(message).toBe(`Coach recommends Goblet Squat at ${formatLoad(sug.proposedWeight, "kg")} kg next time you do it (was ${formatLoad(sug.currentWeight, "kg")} kg). Your program is unchanged.`);
    expect(message).not.toContain("lb");
  } finally {
    await athleteCtx.close();
    await coachCtx.close();
  }
});
