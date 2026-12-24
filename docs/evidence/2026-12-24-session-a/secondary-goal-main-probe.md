# Secondary goal: `main` `4a28a62` vs `feat/secondary-goal-2026-12-24`

Production builds, PG 16 throwaway databases, run 2026-12-24 by Session A.
Probe: sign up, `POST /api/profile` with maximal strength + secondary endurance
(hypertrophy pathway), then `POST /api/profile {"trainingGoal":"endurance"}`.

| | `trainingGoal` | `secondaryGoal` | coaching memory `primary_goal` |
|---|---|---|---|
| `main` `4a28a62` | endurance | **endurance** | "endurance **(secondary: endurance)** — hypertrophy pathway" |
| this branch | endurance | null | "endurance — hypertrophy pathway" |

`e2e/profile-secondary-goal.spec.ts` against the `4a28a62` build: 3/3 fail.
- @320 and @390: `row-secondary-goal` not found (Profile has no way to set it).
- Clinical pathway: after moving onto the postpartum pathway her AI coaches'
  memory read `"return to activity (secondary: endurance) — postpartum pathway"`.
  The pathway's limits come first; on this branch no secondary is read there.

Screenshots (`secondary-goal-0*-{320,390}.png`): the row before, the sheet with
each choice's dose, the row and toast after saving. No horizontal overflow
(asserted at both widths); the save button stays in view at 320 × 844.
