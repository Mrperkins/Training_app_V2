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
