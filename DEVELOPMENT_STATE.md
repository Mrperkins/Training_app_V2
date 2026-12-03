# Development state

Read this first every session, then `PRODUCT_CONSTITUTION.md`, `MASTER_EXECUTION_PLAN.md` and the latest `docs/engineering-log/` entry.

_Last updated: 2026-12-03 (Session B, independent evaluation)_

## Repository
- `main`: `a2d5031` (2026-12-03: Session A #39 cycle nudge under the single cap + truthful creatine/workout labels; before that `3adbcd9`: #34–#38).
- **2026-12-03 Session B:** `fix/in-progress-history-2026-12-03` (in-progress sets no longer read as "last session"; see below and `docs/engineering-log/2026-12-03.md` → Evaluation).
- **PR #30** `launch/wave-1-baseline` (founder/other agent) — its migration drift gate is already in #34's `e2e.yml`. Can be closed once #34 lands (founder's call; Session A does not close PRs it didn't open).

## 2026-12-03 Session A — cycle nudge into the single cap; truthful creatine + workout labels
- **Fixed (P1 integrity):** the ±3% cycle-phase nudge multiplied before the cap and was never taken back out.
  - On `main`, a pain-capped (70%) follicular day prescribed 75 lb to a 100 lb lifter.
  - Same-phase sessions ratcheted 100 → 105 → ….
  - Now `cycleLoadNudge`/`cycleNudgeFactor` in `shared/load-cap.ts`: no nudge on a capped day, a nudged baseline is de-nudged, nudge and cap are applied once and rounded once.
  - The nudge is not written to `set_logs` (that would disclose cycle phase to coaches).
- **Fixed (P2 truthful UI):** Profile/creatine showed "0% · Depleted" for athletes who never logged creatine. Now `tracking: false` gives a "Not tracking" (or "No recent doses") empty state with no percentage.
- **Fixed (P2 workout):**
  - Previous performance now shows the last session's best set, the same session as "Last Session", flagged "lighter day (~70%)" when it was capped. An earlier heavier set is labelled as such.
  - The Deload chip uses a downward icon.
- Gates: tsc 0 · `npm test` 253/253 · build 0 · migrate 17/17 on an empty DB · drift clean · `test:e2e` 21/21. The 3 new E2E specs fail on a `main` build. Details: `docs/engineering-log/2026-12-03.md`.

## 2026-12-02 Session A — load caps (PR #34 review findings)
- **Fixed (P1 integrity):** load caps compounded. A set logged under a cap became the next day's baseline (deload 100 → 70 → 50 lb), and full load never came back. And a pain reduce_load stacked on the synthesis "reduce" caused by the same pain report (server 85%, then the client applied another 30% ≈ 60%, against the prescribed 70%).
- **Now:** `shared/load-cap.ts` is the single cap resolver.
  - Most restrictive of readiness, pain, rehab and forced deload; caps never multiply.
  - `set_logs.load_cap_pct` (server-set, additive migration 0016) records the cap each set was done under.
  - Progression builds from the most recent uncapped sessions.
  - The client no longer multiplies; the per-exercise label shows the same cap ("~70% load (pain)").
- Evidence: `test/load-cap.test.ts` (6). Two E2E specs in `e2e/cross-domain.spec.ts` fail on the pre-fix build (50 vs 70; 85 vs 70) and pass now. Screens: `docs/evidence/2026-12-02-load-caps/`.
- Gates: tsc 0 · `npm test` 242/242 · build 0 · migrate 17/17 on empty DB · drift "No schema changes" · `test:e2e` 12/12. **Merged to main as #34 (`cf263e4`).**
- **Fixed (P2 logger, safety):** on a capped day, "Same weight" (first set) and "Log All Sets" filled last session's uncapped weight, so one tap could log 100 lb under a 30% pain cut. Autofill now uses the server's capped prescription and today's adjusted RPE. The suggestion card now uses the swapped exercise's id, matching the last-set lookup. E2E fails on main (100) and passes on the branch (70 × 3, cap 0.7 recorded). `test:e2e` 13/13. Branch `feat/capped-autofill-2026-12-02` (PR #35).
- **Fixed (P1 auth):** new email sign-ups intermittently landed on the role picker. A session-save race in `/api/auth/register` sat behind the CI flake on #35. Reproduced at 7–11/80; 0/400 after the fix. Spec: `e2e/auth-signup.spec.ts`. `test:e2e` 14/14.

## 2026-12-02 Session B — independent evaluation of #32–#35
- Every gate re-run on `main` `6a8838f`, with my own run and not the PR numbers: tsc 0 · `npm test` 242/242 · build 0 · migrate 17/17 (empty DB) · drift clean · `test:e2e` 14/14. A's claims held.
- **Fixed (P1 integrity), PR #36:** wedding post-event Transition compounded (100 → 85 → 70; 50 with pain). Now a cap source in `shared/load-cap.ts`, recorded on sets.
- **Fixed (P2 mobile/a11y), PR #37:** Profile goal row overflowed at 320px; goal edit, warm-up checkboxes and voice toggle had no accessible names; warm-up rows are now the tap target.
- **Fixed (P2 test reliability), PR #37:** E2E `register()` helper raced the first render (Scenario B 2-minute timeout); now waits for whichever sign-up screen appears. `e2e/harness-register.spec.ts`.
- Details and unfixed findings: `docs/engineering-log/2026-12-02.md` → Evaluation.

## Verified this session (local, isolated PG 16, production build)
- `npx tsc --noEmit` exit 0 · `npm test` 221/221 · `npm run build` exit 0 · `npm run db:migrate` 15/15
- `npm run test:e2e`: 8/8 — athlete journey, coach round trip, Scenarios A/B/C, quick workout, workout reliability, nutrition (Chromium, 390px). Reliability spec repeated 6/6 after the race fix.
- Fresh-DB seed: 12 programs / 242 exercises; `ensureCatalog()` re-adds a deleted program + exercise on an existing DB

## Defects found and fixed this session
1. Daily check-in never influenced readiness or the plan (Scenario A).
2. Synthesis "reduce" was a no-op on 3-set prescriptions; readiness "deload" unenforced.
3. Persisted synthesis went stale after check-in / sleep / pain / pathway change.
4. Dumbbell-only athletes were recommended a barbell/cable program.
5. Onboarding draft shared across accounts on one device; reload at "core complete" restarted onboarding; first name asked twice.
6. Today headline told athletes a workout would unlock readiness (it doesn't).
7. **P1** Reloading mid-workout showed logged sets as undone (two hydration races in `workout.tsx`); re-logging duplicated work.
8. **P1** API rate limit ran before auth, so every athlete behind one IP (gym Wi-Fi, carrier NAT) shared one 600 req/min budget. Now per user after auth (`applyApiRateLimit`).
10. Primary Nutrition tab and nutrition tools page computed **different targets** (tab ignored the synthesis kcal delta and recomp day plan; tools page ignored the fat-loss block). One resolver now: `shared/nutrition-target.ts`; the tab shows today's adjustment.
9. Quick workouts only appeared in history if a program was active, and then were labelled as program day 1; unfinished logs could appear in "recent sessions".

## Open defects / observations (not yet fixed)
- ~~P2 creatine "0% · Depleted"~~, ~~P3 cycle nudge outside the cap~~, ~~P3 "Last Best Set" ambiguity + Deload up-arrow~~: fixed 2026-12-03 (#39).
- ~~P1 mid-workout "last session" was today's own in-progress sets~~: fixed 2026-12-03 Session B (`fix/in-progress-history-2026-12-03`). `GET /api/exercises/:id/last-sets` and `/progression` now read finished workouts only (`finishedOnly`). Other `getExerciseSetHistory` callers (coach alerts, NSV engine, AI coach context, 1RM estimate at ~L14296) still include unfinished logs: review each (some, like NSV on set log, may intend it).
- **P2 (cycle nudge, design call for A):** `cycleNudgeFactor` clamps at `max(1, today)`, so a luteal/menstrual baseline is never fully de-nudged into a follicular day. With RPE on target and one session per phase, the prescription loses ~3% per cycle: 103 → 99.9 → 96.9 → … → 88.4 lb over 6 cycles (Session B simulation in the 2026-12-03 log). The clamp is A's deliberate guard against a ~6% jump when she ignored the luteal nudge, so B did not reverse it. Suggested fix: de-nudge against what was actually lifted vs. what was prescribed, or allow the upward de-nudge up to the heaviest recent non-reduced session. Same drift when today's phase is `unknown` after a luteal baseline.
- **P3** Cycle de-nudge dates the baseline by `completedAt.toISOString()` (UTC) but compares with local `periodStartDate`; an evening session in the Americas can anchor to the next day's period start. `completedAt` is also the insert time, not the finish time.
- **P3** `/creatine` header says "TODAY 20g" (generic loading) while "Your weight-based dose" says 24.5 g/day loading for the same athlete: two different numbers for today's dose.
- **P3** On a capped day the suggestion reason can read "RPE was high (7.0). Hold weight until RPE comes down" (the day's adjusted target RPE is 5). True, but it reads as criticism of a session done as prescribed.
- **P3** 320px sweep: 1–3 small/unnamed controls each on Recovery, Programs, Quick Workout, Profile, not yet itemised (WP1.3 axe pass).
- **P3** Sets logged before 2026-12-02 have no recorded cap, so capped days in older history still count as baseline.
- **P2** Main client chunk > 500 kB (Vite warning) — perf WP6.2.
- **P3** Workout logger: a set's reps placeholder shows target ("8-12") as the input value hint; fine, but RPE/weight defaults untested on resume.
- Not yet traced: nutrition, recovery, sports performance, rehab UI flows, coach messaging/scheduling/billing, AI surfaces (no keys here).

## Blockers
- Production/staging: GCP billing (founder). No live-integration testing possible without keys (see `INTEGRATION_STATUS.md`).

## Local environment recipe (this sandbox)
```bash
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /home/claude/pg/data -o '-p 5433 -k /tmp' start"
export DATABASE_URL=postgresql://postgres:x@127.0.0.1:5433/aithos_test
npm run build && NODE_ENV=production PORT=5055 RATE_LIMIT_AUTH_PER_15MIN=500 SESSION_SECRET=local-e2e-session-secret-0001 node dist/index.cjs &
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
```

## Next executable task
**WP3.4 Scenario D (low EA)** — create an EA snapshot in the `low_clinical` band (via the energy-availability endpoints), assert synthesis +400 kcal reaches the Nutrition tab target, Low-EA set cap applies to the session, and fat-loss deficit pauses — no contradiction between training and nutrition. Then **WP5.1 coach onboarding UI E2E**. Then WP1.2 responsive matrix (add WebKit + 320/768/1440 projects).
