# Development state

Read this first every session, then `PRODUCT_CONSTITUTION.md`, `MASTER_EXECUTION_PLAN.md` and the latest `docs/engineering-log/` entry.

_Last updated: 2026-12-02 (Session A, scheduled)_

## Repository
- `main`: `cf263e4` (#34 merged 2026-12-02: governance docs, E2E harness, session adjustment, goal identity, single load cap).
- **PR #30** `launch/wave-1-baseline` (founder/other agent) — its migration drift gate is already in #34's `e2e.yml`. Can be closed once #34 lands (founder's call; Session A does not close PRs it didn't open).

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
- **P3** Wedding-prep "Transition" multiplier and menstrual-cycle load adjustment are separate multipliers outside `shared/load-cap.ts`; review whether they should join the single cap.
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
npm run build && NODE_ENV=production PORT=5055 SESSION_SECRET=local node dist/index.cjs &
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
```

## Next executable task
**WP3.4 Scenario D (low EA)** — create an EA snapshot in the `low_clinical` band (via the energy-availability endpoints), assert synthesis +400 kcal reaches the Nutrition tab target, Low-EA set cap applies to the session, and fat-loss deficit pauses — no contradiction between training and nutrition. Then **WP5.1 coach onboarding UI E2E**. Then WP1.2 responsive matrix (add WebKit + 320/768/1440 projects).
