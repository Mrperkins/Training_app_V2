# Release gates

A gate passes only with recorded evidence (command + exit status, test run, screenshot or production check). Current evidence as of 2026-12-01, branch `feat/full-vision-wave-0-1` (see `DEVELOPMENT_STATE.md`).

| # | Gate | Status | Evidence |
|---|---|---|---|
| 1 | TypeScript (`npx tsc --noEmit`) | Pass | exit 0, 2026-12-01 |
| 2 | Unit/integration (`npm test`) | Pass | 217/217, 2026-12-01 |
| 3 | Production build (`npm run build`) | Pass | exit 0 |
| 4 | Migrations apply to empty DB (`npm run db:migrate`) | Pass (local isolated PG 16) | 15/15 recorded; boot DDL clean |
| 5 | Migration drift check | Not run here | PR #30 proposes CI job |
| 6 | Ownership / IDOR tests | Partial | `test/hardening.test.ts`, `test/portal-contract.test.ts`; E2E asserts athlete 403 on coach routes |
| 7 | No-production-mock-data | Partial | Redesigned screens no longer import runtime mock constants (verified by grep 2026-12-01); no automated guard yet |
| 8 | Athlete E2E | **Pass (local)** | `e2e/athlete-journey.spec.ts`, `quick-workout.spec.ts`, `workout-reliability.spec.ts` |
| 9 | Coach E2E | Partial | Coach onboarding UI steps not driven yet |
| 10 | Athlete↔coach round trip | **Pass (local)** | `e2e/coach-roundtrip.spec.ts` |
| 11 | Cross-domain scenarios A–F | A, B, C pass (local); D, E-extended, F pending | `e2e/cross-domain.spec.ts` |
| 12 | Browser matrix (320–1440px; Chromium + WebKit) | Not started | Only Chromium 390px today |
| 13 | Accessibility (WCAG 2.2 AA audit) | Not started | |
| 14 | Performance budgets (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1) | Not measured | Main bundle > 500 kB warning from Vite |
| 15 | Integrations configured and tested | Blocked | See `INTEGRATION_STATUS.md` |
| 16 | Production deploy + smoke (`/readyz`, auth) | Blocked by external dependency | Last known: 500 at `aithos.fit/readyz` (2026-09-21), founder billing |
| 17 | Founder acceptance of identity + primary UX | Pending | |
