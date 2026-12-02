# Decision log

Newest first. "Founder?" = needs founder approval before it is treated as settled.

| Date | Decision | Rationale | Founder? |
|---|---|---|---|
| 2026-12-02 | `/api/auth/register` responds only after the session (with `loginIntent`) is saved. | express-session wrote the body before its save; the client's immediate `/api/post-login` sometimes read a session without the intent and sent new users to the role picker (7–11/80 under concurrency). | No |
| 2026-12-02 | Set autofill ("Same weight" on the first set, "Log All Sets") uses the server's capped prescription and today's adjusted RPE whenever a load cap is active; otherwise last session's values as before. | One tap could log an uncapped load on a pain/deload day, defeating the cap. | No |
| 2026-12-02 | **One load cap, recorded per set.** `shared/load-cap.ts` resolves readiness, pain reduce_load, rehab phase and forced deload; the most restrictive applies once. The server stores it on each set (`set_logs.load_cap_pct`, additive migration 0016, never client-set). Progression builds from the newest uncapped sessions; with only capped history it holds that weight and applies only the extra cap. The pain cut moved from the client into this resolver. | PR #34 review: consecutive caution days shrank the load (100 → 70 → 50) and full load never returned; pain + the synthesis it triggers gave ≈60% instead of the prescribed 70%. Date-based detection was rejected because a session logged before a same-day check-in would be misread as capped, leaving today uncapped. | No (additive, reversible). Cap values themselves remain under item 3 (professional review). |
| 2026-12-01 | Canonical goal identity: `user_profiles.training_goal` + `secondary_goal` (ten founder goals), backfilled from goal_type/pathway; goal_type kept as the calorie-math input. Goal parameters live in `shared/training-goals.ts`. | Founder decision: distinct pathways, not hypertrophy relabels. Onboarding had been storing "Get Stronger"/"Athletic Performance" as gain_muscle, so those legacy rows can only backfill as hypertrophy. | No (additive, reversible). Parameter values need coach review. |
| 2026-12-01 | Today leads with one "plan" card (directive, duration, what changed and why, check-in prompt). Synthesis records `inputs.checkedInToday`. | Founder P2: Today as command centre; the adjustment was only visible in team text. | Visual identity: founder acceptance pending (screens in docs/evidence/2026-12-01-today). |
| 2026-12-01 | **Session adjustment replaces `trimSessionVolume`** (`shared/session-adjust.ts`). reduce = ~85% load, RPE −1, accessory-only trim ≤ ~15% of session sets (main lifts keep every set; low-volume sessions change intensity only). deload = ~70% load, RPE −2, ~⅓ fewer sets, accessories first, main lifts ≥ 2 sets, nothing < 1. Load cap reaches the suggested weight via the progression endpoint. Workout shows what changed and why. | Founder review: 3→2 sets is a 33% exercise-level cut, and `loadPct` is intensity, not a volume factor. Supersedes the `trimSessionVolume` entry below. | No (reversible). Numbers are coaching defaults pending coach review. |
| 2026-12-01 | Coarse per-IP limiter (default 2400/min) runs before session lookup; credential limiter also covers OAuth start, OIDC callback and reset-password paths. | Moving the per-user limiter after auth had left pre-auth routes and the session store without a ceiling. Account recovery endpoints do not exist yet (gap logged). | No |
| 2026-12-01 | Committed the missing drizzle snapshot for 0013/0014; e2e workflow runs a migration drift check. | PR #30's baseline job was failing on real drift. | No |
| 2026-12-01 | General API rate limit keyed per signed-in user, mounted after auth; E2E server raises the sign-up throttle via env only. | Limiter ran before auth → all users behind one IP shared 600/min. | No |
| 2026-12-01 | Quick-workout logs keep the active program for adherence but no longer pin to program day 1; dashboard history covers all completed sessions. | Quick workouts were mislabelled as "Full Body A" and invisible without a program. | No |
| 2026-12-01 | Daily check-in (sleep h, stress, soreness, mood, energy) feeds readiness via `shared/subjective-wellness.ts`; worse of HRV-readiness and check-in wins. | Athletes without a wearable got no adjustment at all; the Today card asked them to check in but the check-in changed nothing (Scenario A). Point model is simple and explainable, not a clinical score. | No (reversible). Thresholds should get coach/clinical review. |
| 2026-12-01 | ~~Synthesis "reduce"/"deload" cut session volume from the **session total** (`trimSessionVolume`), not per exercise.~~ Superseded same day (see top). | Per-exercise `round(3 × 0.85) = 3` made "reduce" a no-op on 3-set prescriptions; readiness-driven deload had no enforcement. | No |
| 2026-12-01 | Daily Synthesis is regenerated after check-in, manual sleep log, pain report and user pathway change. | The workout and coach view read the persisted row; stale rows meant signals never reached the session. | No |
| 2026-12-01 | Program recommendation is equipment-aware (`shared/catalog/recommend.ts`); kit fit is a hard filter when any template fits. | A dumbbell-only athlete was recommended Powerbuilding (barbell, cables, machines). | No |
| 2026-12-01 | Onboarding draft in localStorage is keyed per account. | The global key could prefill one person's answers (incl. injuries, body stats) for the next account on the same device. | No |
| 2026-12-01 | Real-backend Playwright E2E (`e2e/`) + CI workflow with a throwaway Postgres service. | Static preview and source-string guards can't prove the full-vision gates. | No |
| 2026-12-01 | Exercise/program catalog moved to `shared/catalog`; `ensureCatalog()` adds missing rows by name on boot, never edits existing rows. | One source for seed, generator and preview; deployed DBs pick up new templates safely. | No |
| 2026-12-01 | Instant (catalog) quick workouts are unmetered; the space scan costs 2 credits. | Non-AI features shouldn't consume AI allowance. | Pricing: yes (credit cost) |

## Settled by founder (2026-12-01)
- Licensed-PT persona → **no**; rehab is advanced support tooling, never marketed as licensed PT.
- "Get Stronger" / "Athletic Performance" → **distinct pathways** on shared infrastructure (work item P3).
- Recurring autonomous sessions → **authorised** (Session A engineering, Session B evaluation), see `AI_AUTONOMY_POLICY.md` §Engineering autonomy.

## Awaiting founder
1. **Production** — Cloud Run returned 500 on `/readyz` (2026-09 checkpoint) pending billing; still unverified.
2. **Account recovery** — no password-reset / magic-link flow exists. Needs an email provider decision (and its API key) before it can ship.
3. **Professional review** of high-impact rules (check-in thresholds, session-adjustment defaults, low-EA tiers) before commercial activation.
4. ~~Merging PRs #32/#33~~ — #32 merged; #33's work merged as #34 (2026-12-02).
5. **PR #30** — superseded by #34's drift gate; close it once #34 is on main (it was not opened by Session A).
