# QA matrix

What each layer must prove, where it lives, and how to run it.

| Layer | Scope | Location | Command | Runs in CI |
|---|---|---|---|---|
| Types | whole repo (client, server, shared) | `tsconfig.json` | `npm run check` | Release Gate |
| Unit / engine | pure engines: synthesis, readiness, nutrition, strength, rehab, athletic testing, quick workout, recommendation, wellness, metering | `test/*.test.ts` | `npm test` | Release Gate |
| Architecture contracts | interconnection + portal contracts | `test/interconnection-architecture.test.ts`, `test/portal-contract.test.ts` | `npm test` | Release Gate |
| Real-backend E2E | athlete journey, coach round trip, cross-domain scenarios + load caps (incl. wedding Transition, cycle nudge), truthful UI (`truthful-ui.spec.ts`: creatine empty state, previous performance vs Last Session; `in-progress-history.spec.ts`: resuming mid-workout, Last Session and progression come from the last finished session), cycle nudge across cycles with backdated sessions (`cycle-ratchet.spec.ts`; needs `DATABASE_URL` at test time, local hosts only), discard is not finish (`discard-workout.spec.ts`), discarded workouts are not history (`discard-history.spec.ts`), finishing posts once and export records are truthful (`finish-once.spec.ts`), offline/flaky-network sets survive and are sent before Finish, closed workouts refuse sets, first log is not a PR (`workout-truth.spec.ts`; uses `context.setOffline` and `page.route` aborts), two tabs drain the offline queue once and Finish moves the program in the same request (`workout-sync.spec.ts`), rest timer is a wall-clock deadline: counts down while the workout clock runs, survives a phone lock, reload, focus mode and a clock set back; skip is remembered; no rest across accounts (`rest-timer.spec.ts`; uses `page.clock`), warm-up folds after the first working set with keyboard focus kept (`warmup-collapse.spec.ts`), a guided video-coach session finishes the workout and moves the program in one request, never after a train-with session (`guided-finish.spec.ts`; camera and MediaPipe chunk are test doubles, service workers blocked; needs `DATABASE_URL`), two simultaneous sign-ups with one email give 409 not 500 (`auth-signup.spec.ts`), one row per set: Redo corrects, replays and concurrent posts never add a row, kg athletes type kg, 44 px targets, affiliate sign-up race (`logger-ergonomics.spec.ts`), a kg athlete's loads read in kg on the summary's Volume by muscle, Progress PRs and Train recent sessions, lb athletes unchanged (`kg-display-units.spec.ts`), a bodyweight swap gets no plate load and writes no weight into her sets; loaded swaps are on her plates (`swap-loads.spec.ts`), the APRE panel for a kg athlete reads kg plate loads and names Set 4 (`apre-kg.spec.ts`), coach profile first-save race (`coach-profile-race.spec.ts`), sign-up race, Today, nutrition, quick workout, workout reliability, 320px/a11y (`mobile-a11y.spec.ts`), helper timing (`harness-register.spec.ts`) | `e2e/*.spec.ts` | `npm run test:e2e` (see `e2e/README.md`) | `e2e.yml` |
| Migrations | apply to empty DB; drift | `migrations/`, `scripts/ci-migrate.mjs` | `npm run db:migrate` | `e2e.yml` (apply + drift check) |
| Static preview | Pages build + base path + sample-data label | `vite.preview.config.ts`, `client/src/preview/` | `PAGES_BASE=/Training_app_V2/ npx vite build --config vite.preview.config.ts` | `pages-preview.yml` (+ `scripts/preview-smoke.mjs`: every route × athlete/coach/affiliate renders without the error screen) |
| Visual / responsive | 320–1440px, Chromium + WebKit | planned (WP1.2); interim: `e2e/mobile-a11y.spec.ts` (Profile, Workout at 320px), first-screen check in `warmup-collapse.spec.ts`; before/after capture tool `e2e/visual/` (not a gate: `E2E_TAG=before\|after npx playwright test -c e2e/visual/capture.config.ts`) | `npm run test:e2e` | `e2e.yml` (partial) |
| Accessibility | axe + keyboard | planned (WP1.3); interim: accessible-name assertions in `e2e/mobile-a11y.spec.ts` | `npm run test:e2e` | `e2e.yml` (partial) |
| Performance | bundle, LCP/INP/CLS lab | planned (WP6.2) | — | — |
| Security | ownership/IDOR, auth, rate limits | `test/hardening.test.ts` + E2E 403 checks; sweep planned (WP6.1) | `npm test` | partial |

## Required for every significant change
Requirements alignment · functional correctness · real data · persistence · authorization · error handling · responsive · visual consistency · accessibility · regression test · cross-domain effects. Record the commands and results in the day's engineering log.

## Known test-environment notes
- Production mode needs `SESSION_SECRET` ≥ 16 characters, otherwise `/readyz` returns `failed`.
- The production cookie is `secure`; E2E sends `X-Forwarded-Proto: https` (app trusts one proxy hop).
- No third-party keys in E2E: AI, Stripe, email, SMS, wearables run their fallback/disabled paths. Live-integration tests belong in staging.
- Sandbox here blocks outbound HTTP (fonts, wger images); harmless console errors.
- The pose model is fetched from storage.googleapis.com (blocked here and in CI). Camera specs use the seam in `e2e/guided-finish.spec.ts`: a canvas `captureStream` camera, and a stub served for `/assets/vision_bundle-*.js`. Block service workers, otherwise the app's SW fetches the chunk itself.
- Specs that edit the throwaway DB must connect with `-c TimeZone=UTC`, as `server/db.ts` does (timestamps are stored without a zone; the sandbox PG defaults to America/Chicago).
- The E2E server needs `AFFILIATE_PROGRAM_ENABLED=true` (as in `e2e.yml`) and a `SESSION_SECRET` of at least 16 characters.
- `uniqueEmail` must stay collision-free: specs create several accounts in one millisecond.
- DB-backed specs (`cycle-ratchet`, `guided-finish`, `plate-steps`, `workout-sync`) read `DATABASE_URL` in the **Playwright runner**, not only the server: export it for `npm run test:e2e`, or 8 tests fail/skip with "needs DATABASE_URL".
- Load rounding (`shared/plate-step.ts`): suggestions round to the nearest plate in her unit; a **capped** load rounds down (the cap is a ceiling) and a **hold** is never above her last load. `e2e/plate-steps.spec.ts` guards both.
