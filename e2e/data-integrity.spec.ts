/**
 * Launch audit C5 and C8 (2026-12-25): impossible sets were saved, and any
 * coach could change safety flags, or add moves, for every athlete on Aithos.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, json, register, uniqueEmail } from "./support";

type Ex = { id: number; name: string; contraindicatedFor: string[] | null; ownerUserId?: string | null };

test("a set outside human range is refused with a reason", async ({ page }) => {
  await athleteWithProgram(page);
  const active = (await json<Array<{ id: number; isActive: boolean }>>(page.request, "/api/user-programs")).find((p) => p.isActive)!;
  const log = await (await page.request.post("/api/workout-logs", { data: { userProgramId: active.id } })).json() as { id: number };
  const [ex] = await json<Ex[]>(page.request, "/api/exercises");
  const base = { workoutLogId: log.id, programExerciseId: 1, exerciseId: ex.id, setNumber: 1, completed: true };
  for (const bad of [{ weight: 99999, reps: 5 }, { weight: 100, reps: 5000 }, { weight: -50, reps: 5 }]) {
    const r = await page.request.post("/api/set-logs", { data: { ...base, ...bad } });
    expect(r.status(), JSON.stringify(bad)).toBe(400);
  }
});

test("a coach can't change the safety flags every athlete shares", async ({ page }) => {
  await register(page, { email: uniqueEmail("tags"), firstName: "Tag", intent: "coach" });
  const [ex] = await json<Ex[]>(page.request, "/api/exercises");
  const r = await page.request.patch(`/api/coach/exercises/${ex.id}/pathway-tags`, { data: { contraindicatedFor: [] } });
  expect(r.status()).toBe(403);
  const after = (await json<Ex[]>(page.request, "/api/exercises")).find((e) => e.id === ex.id)!;
  expect(after.contraindicatedFor).toEqual(ex.contraindicatedFor);
});
