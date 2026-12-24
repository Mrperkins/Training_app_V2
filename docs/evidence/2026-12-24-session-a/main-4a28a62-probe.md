# `e2e/progression-mode-scope.spec.ts` against `main` `4a28a62`

Same spec, production build of `main` `4a28a62`, own throwaway PG 16 database
(`aithos_main`, port 5056). Run 2026-12-24 by Session A.

1. "A coach's APRE-6 on her client's Back Squat is hers only…" — **fails**:
   the PATCH with no client named answered 200 and wrote the template slot:
   `{"id":1,"programWorkoutId":1,"exerciseId":2,…,"progressionMode":"apre-6",…}`
   (slot 1 = Powerbuilding 4x/Week day 1, shared by every athlete on it).
   Expected 400.
2. "Tag main lifts with APRE-10…" — **fails** on the same database because
   step 1 had already tagged the template: Ana, a brand-new athlete who had
   only just started Powerbuilding, read `apreModeCount` 1 before her coach
   tagged anything (expected 0). After resetting the throwaway DB's
   `program_exercises.progression_mode` to null and running test 2 alone,
   it **fails** with 409:
   `"This program is shared by 5 other active athlete(s). Bulk APRE tagging
   would change their autoregulation too. Tag main lifts individually for
   this client, or duplicate the program first."` — the "individually" route
   it pointed at is the per-slot PATCH from step 1, which changes the slot
   for all of them.

The same spec on this branch: 2 passed (see the PR body for the full suite).

## After the full suite on this branch (aithos_test, 166/166)
The read-only query from DECISION_LOG (library slots with a non-null
`progression_mode`) returns **0**; `athlete_progression_modes` holds 28 rows,
all written by the two new tests' coach actions. On `main` the same suite run
leaves the Powerbuilding slots tagged (see above).
