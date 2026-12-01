# Decision log

Newest first. "Founder?" = needs founder approval before it is treated as settled.

| Date | Decision | Rationale | Founder? |
|---|---|---|---|
| 2026-12-01 | General API rate limit keyed per signed-in user, mounted after auth; E2E server raises the sign-up throttle via env only. | Limiter ran before auth → all users behind one IP shared 600/min. | No |
| 2026-12-01 | Quick-workout logs keep the active program for adherence but no longer pin to program day 1; dashboard history covers all completed sessions. | Quick workouts were mislabelled as "Full Body A" and invisible without a program. | No |
| 2026-12-01 | Daily check-in (sleep h, stress, soreness, mood, energy) feeds readiness via `shared/subjective-wellness.ts`; worse of HRV-readiness and check-in wins. | Athletes without a wearable got no adjustment at all; the Today card asked them to check in but the check-in changed nothing (Scenario A). Point model is simple and explainable, not a clinical score. | No (reversible). Thresholds should get coach/clinical review. |
| 2026-12-01 | Synthesis "reduce"/"deload" cut session volume from the **session total** (`trimSessionVolume`), not per exercise. | Per-exercise `round(3 × 0.85) = 3` made "reduce" a no-op on 3-set prescriptions; readiness-driven deload had no enforcement. | No |
| 2026-12-01 | Daily Synthesis is regenerated after check-in, manual sleep log, pain report and user pathway change. | The workout and coach view read the persisted row; stale rows meant signals never reached the session. | No |
| 2026-12-01 | Program recommendation is equipment-aware (`shared/catalog/recommend.ts`); kit fit is a hard filter when any template fits. | A dumbbell-only athlete was recommended Powerbuilding (barbell, cables, machines). | No |
| 2026-12-01 | Onboarding draft in localStorage is keyed per account. | The global key could prefill one person's answers (incl. injuries, body stats) for the next account on the same device. | No |
| 2026-12-01 | Real-backend Playwright E2E (`e2e/`) + CI workflow with a throwaway Postgres service. | Static preview and source-string guards can't prove the full-vision gates. | No |
| 2026-12-01 | Exercise/program catalog moved to `shared/catalog`; `ensureCatalog()` adds missing rows by name on boot, never edits existing rows. | One source for seed, generator and preview; deployed DBs pick up new templates safely. | No |
| 2026-12-01 | Instant (catalog) quick workouts are unmetered; the space scan costs 2 credits. | Non-AI features shouldn't consume AI allowance. | Pricing: yes (credit cost) |

## Awaiting founder
1. **Licensed-PT persona** — build the credentialed role/sign-off workflow, or present rehab as PT-support tooling (contract §10). Engineering default until decided: PT-support, no licensure claims.
2. **"Get Stronger" / "Athletic Performance" goals** map to the hypertrophy pathway and the coach sees "gain muscle". Add `strength`/`performance` pathways, or keep the mapping and relabel?
3. **Recurring autonomous engineering sessions** (master directive §24) — not scheduled. Requires explicit go-ahead.
4. **Production** — Cloud Run returned 500 on `/readyz` (2026-09 checkpoint) pending founder billing; still unverified.
