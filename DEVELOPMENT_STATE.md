# Development state

Read this first every session, then `PRODUCT_CONSTITUTION.md`, `MASTER_EXECUTION_PLAN.md` and the latest `docs/engineering-log/` entry.

_Last updated: 2026-12-01 (session 1)_

## Repository
- `main`: `20fd8ef` (Pages preview, #31)
- **PR #32** `feat/quick-workout-space-scanner-catalog` → `main` — Quick Workout, space scanner, 235-exercise catalog, 12 templates, working preview. Open, awaiting review/CI.
- **PR #33** `feat/full-vision-wave-0-1` → stacked on PR #32's branch — E2E harness, actuation fixes, execution docs. Merge #32 first, then retarget this to `main`.
- **PR #30** `launch/wave-1-baseline` (founder/other agent, 2026-11-24) — release-waves doc + Postgres CI baseline incl. migration drift. Not touched; complementary to `e2e.yml`. Review together.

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
- **P2** "Get Stronger"/"Athletic Performance" goals map to the hypertrophy pathway; coach sees "gain muscle". Founder decision (DECISION_LOG).
- **P2** Main client chunk > 500 kB (Vite warning) — perf WP6.2.
- **P3** Workout logger: a set's reps placeholder shows target ("8-12") as the input value hint; fine, but RPE/weight defaults untested on resume.
- Not yet traced: nutrition, recovery, sports performance, rehab UI flows, coach messaging/scheduling/billing, AI surfaces (no keys here).

## Blockers
- Production/staging: GCP billing (founder). No live-integration testing possible without keys (see `INTEGRATION_STATUS.md`).
- Recurring autonomous sessions: not scheduled — needs founder go-ahead.

## Local environment recipe (this sandbox)
```bash
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /home/claude/pg/data -o '-p 5433 -k /tmp' start"
export DATABASE_URL=postgresql://postgres:x@127.0.0.1:5433/aithos_test
npm run build && NODE_ENV=production PORT=5055 SESSION_SECRET=local node dist/index.cjs &
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
```

## Next executable task
**WP3.4 Scenario D (low EA)** — create an EA snapshot in the `low_clinical` band (via the energy-availability endpoints), assert synthesis +400 kcal reaches the Nutrition tab target, Low-EA set cap applies to the session, and fat-loss deficit pauses — no contradiction between training and nutrition. Then **WP5.1 coach onboarding UI E2E**. Then WP1.2 responsive matrix (add WebKit + 320/768/1440 projects).
