/**
 * shared/progression-mode.ts
 *
 * Whose progression mode is it? (Session A, 2026-12-24)
 *
 * APRE and VBT are a coach's choice for one athlete's lift. They were stored
 * only on the program slot (`program_exercises.progression_mode`), and the
 * library templates are shared rows: every athlete on "Powerbuilding" trains
 * the same slots. So a coach tagging one client's Back Squat APRE-10 (the
 * per-slot PATCH, or "Tag main lifts with APRE-10" on the coach's client
 * page) switched it on for every other athlete on that template, and for the
 * next athlete who starts it. The bulk tag refused only while someone else
 * was *currently* active on it.
 *
 * Now a coach's choice is a per-athlete row (`athlete_progression_modes`).
 * The slot's own mode is the program's default (what the custom builder or a
 * coach's own program sets); her row, when there is one, wins for her only.
 * A row with `mode` null means "RPE for her", even on a slot that says APRE.
 */

export const PROGRESSION_MODES = ["rpe", "apre-3", "apre-6", "apre-10", "vbt"] as const;
export type ProgressionModeInput = (typeof PROGRESSION_MODES)[number];

export interface SlotModeFields {
  progressionMode: string | null;
  vbtMvtMps: number | null;
  vbtTargetVelocityMps: number | null;
}

export interface AthleteModeRow {
  programExerciseId: number;
  mode: string | null;
  vbtMvtMps: number | null;
  vbtTargetVelocityMps: number | null;
}

/** Stored form of a mode: "rpe" (the default engine) is stored as null. */
export function storedMode(mode: string | null | undefined): string | null {
  return !mode || mode === "rpe" ? null : mode;
}

/**
 * The slot as this athlete trains it: her coach's row wins over the slot's
 * own mode; VBT numbers come with the mode they belong to.
 */
export function effectiveSlot<T extends SlotModeFields & { id: number }>(slot: T, row: AthleteModeRow | null | undefined): T {
  if (!row || row.programExerciseId !== slot.id) return slot;
  const mode = storedMode(row.mode);
  return {
    ...slot,
    progressionMode: mode,
    vbtMvtMps: mode === "vbt" ? row.vbtMvtMps ?? null : null,
    vbtTargetVelocityMps: mode === "vbt" ? row.vbtTargetVelocityMps ?? null : null,
  };
}

/** `effectiveSlot` over a list, with her rows looked up by slot id. */
export function effectiveSlots<T extends SlotModeFields & { id: number }>(slots: T[], rows: AthleteModeRow[]): T[] {
  if (rows.length === 0) return slots;
  const byId = new Map(rows.map(r => [r.programExerciseId, r]));
  return slots.map(s => effectiveSlot(s, byId.get(s.id)));
}
