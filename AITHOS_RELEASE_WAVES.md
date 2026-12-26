# Aithos release execution — November 24, 2026
Active scope: AITHOS_FULL_VISION_COMPLETION.md. No MVP reduction. Issue #21 remains the control thread.
Baseline main: 902257feeeec3bb202cf1f26d4afa19ea39f1769.
Targets: RC1 Dec 9; pilot Dec 12–16; public Dec 18; contingency Dec 22. Dates conditional on evidence.

## Waves and exit gates
| Wave | Window | Work | Exit |
|---|---|---|---|
| 1 | Nov 24–26 | Baseline, CI, inventory, deployment reconciliation | Reproducible clean install, typecheck, tests, build, migration drift; documented gaps and staging identity |
| 2 | Nov 27–Dec 1 | Athlete UI, strength, nutrition, recovery, canonical context and synthesis | Real data or honest empty states; no required classic detours; persisted workout and actionable synthesis |
| 3 | Dec 2–3 | Sports performance, rehab, AI specialists, clinical safeguards | All specialist workflows reachable; server-side safety holds and escalation verified |
| 4 | Dec 4–6 | Coach lifecycle, assignments, approvals, communications, payments, white-label | Athlete-coach round trip; payment replay and tenant isolation verified |
| 5 | Dec 7–9 | Security, privacy, provider configuration, infrastructure | RC1; backup/restore and rollback; no high severity defects |
| 6 | Dec 10–16 | Browser E2E, mobile, load, pilot, defect closure | RC2; five-day pilot; full regression evidence |
| 7 | Dec 17–22 | Go/no-go, staged traffic, monitoring | All gates pass; launch or explicitly delay |

## Wave 1 evidence register
Status vocabulary: verified-pass, verified-fail, implemented-unverified, blocked, not-inspected. A code file or commit message is not proof of runtime behavior.
| Item | Status | Evidence / next action |
|---|---|---|
| Main baseline | verified-pass | SHA above; PR #29 merged Oct 30 |
| Full vision contract | verified-pass | AITHOS_FULL_VISION_COMPLETION.md; issue #21 stale SHA |
| Typecheck/test/build | implemented-unverified | package.json scripts; 199 tests reported in commit 207a099, not rerun |
| Migration drift | implemented-unverified | cloudbuild.yaml generation count guard; test on clean checkout |
| Primary athlete data | implemented-unverified | runtime.tsx exports no mock datasets at inspected tail; stale comments are not proof of production mocks; trace all screens |
| Safety constraints | implemented-unverified | shared/coach-safety.ts and test/coach-evaluation.test.ts; verify mutation enforcement |
| Deployment identity | blocked | founder checklist says volt-app; cloudbuild defaults strength-metrics; inspect actual trigger/domain mapping before changing |
| Secret naming | implemented-unverified | actual DB secret SM_DATABASE_URL in cloudbuild; founder checklist says DATABASE_URL; distinguish env from secret |
| Deployment promotion | verified-fail | root cloudbuild promotes 100% after readiness/401 only; require authenticated acceptance and staged rollout |
| External providers | blocked | account/credential/approval state unknown; inventory without exposing secret values |
| Browser E2E | not-inspected | inventory existing coverage, add real browser tests |
| Backup/restore | blocked | no live infrastructure evidence |
| Clinical professional scope | blocked | founder decision and qualified review; do not claim licensure |

## Release acceptance matrix
All gates start unverified. Attach commit SHA, environment, command/test ID, result and artifact link. No silent waivers.
| Gate | Required proof | Wave |
|---|---|---|
| G01 Athlete | Signup, onboarding, program, workout resume/log/finish, history, next session | 2,6 |
| G02 Coach | Signup, invite, roster, assignment, approval, message and scheduling | 4,6 |
| G03 Shared state | Coach changes plan, athlete completes, coach sees history, synthesis incorporates result; pathway changes invalidate stale state | 2,4,6 |
| G04 Nutrition | Manual/photo/barcode/search, cached food DB, meal plans, shopping, supplements, hydration, micronutrients, adaptive targets, low EA | 2,6 |
| G05 Recovery | Sleep, readiness, HRV, load, wearables, conflict resolution, Ghost Mode, circadian, actionable recovery | 2,6 |
| G06 Sports | VBT/power, cardio/VO2, peaking, mental performance, clean sport, athletic test battery and external load | 3,6 |
| G07 Rehab | Intake, PAR-Q+, FMS, Y-Balance, ROM, MediaPipe, pain escalation, 24h rule, ACL, postpartum, biomarkers, referral and clearance | 3,6 |
| G08 AI | Both providers, common context, safe failures, mutation confirmation and server-side holds | 3,6 |
| G09 Commercial | Stripe, Connect, subscriptions, entitlements, dunning, overage, discounts, import, KPIs, white-label, webhook replay | 4,6 |
| G10 Security | Auth, IDOR, tenant isolation, consent, export/deletion, rate limits, health-data privacy | 5,6 |
| G11 Infrastructure | Staging, secrets, storage, migrations, backup/restore, monitoring, canary/rollback, provider smoke tests | 5,6 |
| G12 UX | Primary UI parity, no unlabeled mocks, mobile/desktop/PWA, accessibility, pilot | 2,6 |

## Execution rules
Before each change fetch main and inspect existing implementation. Work on focused branches. Run npm ci, npm run check, npm test, npm run build and migration drift check; add behavior tests for changed paths. Use synthetic accounts and isolated staging; never use real athlete records in tests. Do not merge failed or unverified changes. Do not deploy or mutate production accounts as part of baseline. Track blockers and update issue #21. Full vision contract controls detailed feature inventory. External provider restrictions require explicit truthful status, not fabricated success. No public release with unresolved critical/high defects, safety bypass, data loss or missing required gate.
