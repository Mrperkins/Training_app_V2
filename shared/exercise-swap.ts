/**
 * Which exercise a logged set belongs to when a program slot is swapped.
 *
 * Until 2026-12-15 the logger and the guided video coach saved every set
 * under the program's original exercise, even after a swap. After an 80 kg
 * back squat, ten air squats were stored as a back squat with no weight:
 * her squat history, Last Session, progression and PRs read the air squats,
 * and Air Squat never had a history of its own. A swap made by the pain
 * engine did the same without her doing anything.
 *
 * The rule: a set sent with the slot's original exercise while a swap is
 * active is the replacement exercise. A set sent with any other exercise is
 * stored as sent (the client already chose the replacement, or it is a
 * freeform exercise).
 */
export interface SlotSwap {
  programExerciseId: number;
  originalExerciseId: number;
  replacementExerciseId: number;
}

export function resolveLoggedExerciseId(
  sentExerciseId: number,
  programExerciseId: number | null | undefined,
  swaps: readonly SlotSwap[],
): number {
  if (programExerciseId == null) return sentExerciseId;
  const swap = swaps.find(s => s.programExerciseId === programExerciseId);
  if (!swap) return sentExerciseId;
  return sentExerciseId === swap.originalExerciseId ? swap.replacementExerciseId : sentExerciseId;
}

/** The exercise shown (and logged) for a program slot. */
export function effectiveExerciseId(
  pe: { id: number; exerciseId: number },
  swaps: Readonly<Record<number, number>>,
): number {
  return swaps[pe.id] ?? pe.exerciseId;
}
