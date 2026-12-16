/**
 * Which exercise a program slot is, once it may be swapped.
 *
 * Until 2026-12-15 the logger and the guided video coach saved every set
 * under the program's original exercise, even after a swap. After an 80 kg
 * back squat, ten air squats were stored as a back squat with no weight:
 * her squat history, Last Session, progression and PRs read the air squats,
 * and Air Squat never had a history of its own.
 *
 * The client that showed her the lift sends the exercise she did. The server
 * does not rewrite it from today's swaps: a set queued offline before a swap
 * and replayed after it was done as the original lift (cold review).
 */
export function effectiveExerciseId(
  pe: { id: number; exerciseId: number },
  swaps: Readonly<Record<number, number>>,
): number {
  return swaps[pe.id] ?? pe.exerciseId;
}

/**
 * Whether a coach-approved target for a program slot is for the lift in that
 * slot now (2026-12-16).
 *
 * A target (`client_program_targets`) is keyed by slot only. After a swap the
 * slot holds a different lift, so the back squat's approved 100 kg was
 * prefilled into her goblet squat, and her first goblet-squat set marked the
 * back squat's target "applied" as if she had lifted it. A target is for the
 * exercise its suggestion was computed for; an unknown exercise (legacy row)
 * is treated as the slot's own lift.
 */
export function targetAppliesTo(
  target: { exerciseId?: number | null } | null | undefined,
  slot: { exerciseId: number },
  doingExerciseId: number,
): boolean {
  if (!target) return false;
  const targetExerciseId = target.exerciseId ?? slot.exerciseId;
  return targetExerciseId === doingExerciseId;
}
