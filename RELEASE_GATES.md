# Release gates

A gate passes only with recorded evidence (command + exit status, test run, screenshot or production check). Current evidence as of 2026-12-02, `main` `cf263e4` + `feat/capped-autofill-2026-12-02` (see `DEVELOPMENT_STATE.md`).

| # | Gate | Status | Evidence |
|---|---|---|---|
| 1 | TypeScript (`npx tsc --noEmit`) | Pass | exit 0, 2026-12-02 |
| 2 | Unit/integration (`npm test`) | Pass | 242/242, 2026-12-02 |
| 3 | Production build (`npm run build`) | Pass | exit 0 |
| 4 | Migrations apply to empty DB (`npm run db:migrate`) | Pass (local isolated PG 16) | 17/17 recorded on an empty DB, 2026-12-02 (0016 adds nullable `set_logs.load_cap_pct`) |
| 5 | Migration drift check | **Pass (local)**; in CI via `e2e.yml` | `drizzle-kit generate` → "No schema changes", 2026-12-02 (0016 snapshot committed) |
| 6 | Ownership / IDOR tests | Partial | `test/hardening.test.ts`, `test/portal-contract.test.ts`; E2E asserts athlete 403 on coach routes |
| 7 | No-production-mock-data | Partial | Redesigned screens no longer import runtime mock constants (verified by grep 2026-12-01); no automated guard yet |
| 8 | Athlete E2E | **Pass (local, 14/14, 2026-12-02)**; CI job pinned to ubuntu-24.04 | `e2e/athlete-journey.spec.ts`, `quick-workout.spec.ts`, `workout-reliability.spec.ts` |
| 9 | Coach E2E | Partial | Coach onboarding UI steps not driven yet |
| 10 | Athlete↔coach round trip | **Pass (local)** | `e2e/coach-roundtrip.spec.ts` |
| 11 | Cross-domain scenarios A–F | A, B, C pass (local); D, E-extended, F pending | `e2e/cross-domain.spec.ts`. A now asserts volume (−⅓), intensity (70% load cap) and the visible "what changed and why" banner. 2026-12-02: load caps proven non-compounding (lighter day not reused as baseline; pain + synthesis = one 70% cap) |
| 12 | Browser matrix (320–1440px; Chromium + WebKit) | Not started | Only Chromium 390px today |
| 13 | Accessibility (WCAG 2.2 AA audit) | Not started | |
| 14 | Performance budgets (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1) | Not measured | Main bundle > 500 kB warning from Vite |
| 15 | Integrations configured and tested | Blocked | See `INTEGRATION_STATUS.md` |
| 16 | Production deploy + smoke (`/readyz`, auth) | Blocked by external dependency | Last known: 500 at `aithos.fit/readyz` (2026-09-21), founder billing |
| 17 | Founder acceptance of identity + primary UX | Pending | |

## Gate groups (founder decisions v2)
Releases are certified per audience. A group ships only when all its rows pass.

| Group | Gates | Additional requirements |
|---|---|---|
| **Athlete release** | 1–8, 11, 12–14, 16, 17 | Distinct goal pathways (P3) live, with migration of existing records verified; session adjustment explainable; no high-impact rule active without professional review; Level 1+ AI actions only after `AI_AUTONOMY_POLICY.md` §4 tests pass |
| **Coach release** | Athlete gates + 9, 10 | Coach authority over AI actions enforced and audited; coach sees every AI-applied change; Stripe Connect verified in **test mode** only |
| **Ecosystem release** (integrations, white-label) | Coach gates + 15 | Each integration has contract tests plus a live check with real credentials (test doubles are not live verification); white-label branding and "Powered by Aithos" verified |

Public release of any group requires explicit founder approval.
