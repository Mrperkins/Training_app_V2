# Requirements traceability

Maps every capability in `AITHOS_FULL_VISION_COMPLETION.md` to implementation and **evidence**.
Statuses: Missing · Broken · Partially implemented · Implemented but unverified · Verified locally · Verified in staging · Verified in production · Blocked by external dependency · **Not yet traced** (no one has walked it end-to-end yet — not a claim either way).

"Verified locally" = exercised by a real-backend test (`e2e/`, isolated Postgres) or a deterministic unit test named in the row, at the commit in `DEVELOPMENT_STATE.md`. Nothing is verified in staging or production yet (no running production; see `RELEASE_GATES.md`).

Last full update: 2026-12-01.

## §14 End-to-end gates
| Gate | Entry point | Status | Evidence / gap |
|---|---|---|---|
| Athlete journey: sign-up → onboarding → program → workout → history → next session | `/login-choice` → `/profile` → `/programs` → `/workout` → `/train` | **Verified locally** (Chromium 390px) | `e2e/athlete-journey.spec.ts`. Not yet covered: nutrition/hydration logging, manual recovery entry, deep profile. |
| Coach journey: sign-up → onboard → invite → shared state → assign → see response | `/coach/onboarding`, `/coach/roster`, `/coach/client/:id` | Partially verified | `e2e/coach-roundtrip.spec.ts` covers sign-up, invite, roster, assignment, result. Coach onboarding steps 2–7 set via API in the test; UI walk pending. Messaging/scheduling/billing untested. |
| Round trip: coach changes plan → athlete sees → completes → coach sees → engines use it | same | **Verified locally** (except "subsequent synthesis/progression incorporates it" beyond program-day advance) | `e2e/coach-roundtrip.spec.ts` |

## §5 Interconnection
| Requirement | Implementation | Status | Evidence / gap |
|---|---|---|---|
| Signals → one compound daily decision | `shared/daily-synthesis.ts` `synthesize()`, `server/daily-synthesis-service.ts` | Implemented; partially verified | Unit: `test/daily-synthesis.test.ts`. Check-in signal added 2026-12-01. |
| Synthesis actuates training | `/api/program-workouts/:id/exercises` set trim, `/api/dashboard` preview | **Verified locally** (reduce/deload) | `e2e/cross-domain.spec.ts` Scenario A; `trimSessionVolume` unit tests. Was a no-op before 2026-12-01. |
| Synthesis actuates nutrition (kcal delta reaches the actionable target) | `shared/nutrition-target.ts` used by the Nutrition tab and tools page | **Verified locally** (resolver + tab target equals engine) | `test/nutrition-target.test.ts`, `e2e/nutrition.spec.ts`. Delta source (EA tier) E2E pending (Scenario D). |
| Recovery session launchable from UI | `recovery.session` | Not yet traced | |
| Pathway change cascade | `/api/profile/change-pathway`, `/api/assessments/apply-pathway` | **Verified locally** (profile, recommendation cleared, fat-loss targets) | Scenario C. Synthesis regen on user change added 2026-12-01. Stale swaps/overrides reconciliation not yet tested. |
| Pain globally available | `/api/pain-reports`, `pain-modifications/active`, synthesis | **Verified locally** (persist, triage, synthesis, session reshaped or forced-rest 423) | Scenario B. Coach-view and AI-context visibility not yet asserted. |
| Low-EA protection pathway-wide | `getActiveLowEaCapForUser`, synthesis EA tier | Implemented but unverified | Scenario D test pending. |
| Coach + athlete same state | coach routes read athlete records | Verified locally for programs/assignments/history | Round-trip spec. |
| Wearable conflict resolution | `server/wearables-service.ts`, readiness collapse by date | Implemented but unverified | Scenario F test pending. |

## §6 Personal trainer
| Capability | Status | Evidence / gap |
|---|---|---|
| Onboarding → usable plan (equipment-aware) | **Verified locally** | athlete-journey spec; `test/program-recommendation.test.ts` |
| Training goal shown and changeable in Profile (P3) | **Verified locally** (2026-12-19) | `e2e/profile-training-goal.spec.ts` (healthspan → hypertrophy at 320/390, strength ↔ hypertrophy, keyboard, clinical pathway read-only, goal-only write); `test/training-goals.test.ts`. Secondary goal not pickable yet (nothing plans from it). |
| Curated programs (12 templates, 235+ exercises) | **Verified locally** (seed + `ensureCatalog` on fresh and existing DB) | `test/quick-workout.test.ts`; boot logs 2026-12-01 |
| AI-generated programs `/ai-program` | Built for her goal and checked against her limits: **verified locally with a model stand-in** (2026-12-22); live run blocked by external dependency (provider key) | `e2e/ai-program.spec.ts`, `test/ai-program.test.ts`, `shared/ai-program.ts`. Live model behaviour UNVERIFIED; needs key in staging. |
| Workout execution, set logging, persistence | **Verified locally** (sets persisted per log) | athlete-journey spec |
| Quick Workout (instant) | **Verified locally** | `e2e/quick-workout.spec.ts` (generate → run → finish → labelled history + sets in notes); `test/quick-workout.test.ts` |
| Workout resume after reload; double-tap protection | **Verified locally** | `e2e/workout-reliability.spec.ts` |
| Equipment-aware swaps, space scanner | Implemented but unverified (scanner needs vision key) | |
| Warm-up/cool-down, rest timer, resume, APRE, RPE, VBT, PRs/e1RM, volume, form/video, voice cues | Partly verified | Rest timer (deadline, lock, reload, focus mode, ±15, skip) and warm-up fold: `e2e/rest-timer.spec.ts`, `e2e/warmup-collapse.spec.ts`, `test/rest-timer.test.ts` (2026-12-07). Resume: `workout-reliability.spec.ts`. PRs/first log: `workout-truth.spec.ts`. Strength engine: `test/strength-engine.test.ts`. APRE, VBT, form/video, voice cues, cool-down: not traced. |

## §8 Nutrition (partial)
| Capability | Status | Evidence / gap |
|---|---|---|
| Manual meal log, hydration, supplement add + adherence on the primary tab; persistence across reload | **Verified locally** | `e2e/nutrition.spec.ts` |
| Food search, barcode, photo | Blocked by external dependency (food provider / vision keys) | |
| Meal plans, shopping lists, micronutrients, EA/RED-S | Not yet traced | |

## §7 Recovery · §9 Sports performance · §10 Rehab · §11 Coach platform · §12 AI · §13 Integrations
Not yet traced end-to-end in a browser against the real backend. Code and unit tests exist for many engines (`readiness-engine`, `nutrition-engine`, `athletic-testing`, `rehab-protocols`, `form-engine`, `wada-prohibited`, `coach-*`, `team-brain`, `ai-metering`). Each row will be added here as it is walked, using the statuses above. Integration status lives in `INTEGRATION_STATUS.md`.
