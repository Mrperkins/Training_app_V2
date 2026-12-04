# Release gates

A gate passes only with recorded evidence (command + exit status, test run, screenshot or production check). Current evidence as of 2026-12-04. Session B re-ran every gate independently on `main` `cad78f3` (tsc 0, 258/258, build 0, migrate 17/17, drift clean, E2E 23/23), then on `fix/discard-and-cycle-e2e-2026-12-04` (E2E 31/31). Session A on `feat/cycle-ratchet-2026-12-04`: tsc 0, 258/258, build 0, empty-DB migrate 17/17 (151 tables), drift clean, E2E 23/23. 2026-12-03: Session A on `feat/truthful-loads-2026-12-03` (merged as #39, `main` `a2d5031`). Session B re-ran every gate independently on `main` `a2d5031`, then on `fix/in-progress-history-2026-12-03`. Earlier: 2026-12-02. Session A ran on `main` `cf263e4` + #35. Session B re-ran every gate independently on `main` `6a8838f`, then on its fix branches #36 and #37 (see `docs/engineering-log/2026-12-02.md` → Evaluation).

| # | Gate | Status | Evidence |
|---|---|---|---|
| 1 | TypeScript (`npx tsc --noEmit`) | Pass | exit 0, 2026-12-04 (A, cycle-ratchet branch); 2026-12-03 (A, truthful-loads branch; B on `a2d5031` and the in-progress-history fix); 2026-12-02 (A; B independently on `6a8838f`, #36, #37) |
| 2 | Unit/integration (`npm test`) | Pass | B: 258/258 on `cad78f3` and the discard branch (2026-12-04); 258/258 on the cycle-ratchet branch (2026-12-04, A; 5 new in `load-cap.test.ts`, 4 fail on `main` logic); 253/253 on the truthful-loads branch (2026-12-03, A); B: 253/253 on `a2d5031` and on the in-progress-history fix; 242/242 on `6a8838f` (B); 243/243 on #36 |
| 3 | Production build (`npm run build`) | Pass | exit 0 (2026-12-04, 2026-12-03) |
| 4 | Migrations apply to empty DB (`npm run db:migrate`) | Pass (local isolated PG 16) | 2026-12-04 A: fresh empty DB 17/17, 151 tables; 17/17 recorded on an empty DB, 2026-12-02 (0016 adds nullable `set_logs.load_cap_pct`); B re-ran on a fresh PG 16: 17/17; 2026-12-03 A: fresh empty DB 17/17, 151 tables; B on `a2d5031`: fresh PG 16, 17/17, 151 tables |
| 5 | Migration drift check | **Pass (local)**; in CI via `e2e.yml` | 2026-12-04 A: "No schema changes", nothing written; `drizzle-kit generate` → "No schema changes", 2026-12-02 (0016 snapshot committed); confirmed by B on `6a8838f`, #36 and #37; 2026-12-03 A: "No schema changes"; B on `a2d5031`: "No schema changes", nothing written |
| 6 | Ownership / IDOR tests | Partial | `test/hardening.test.ts`, `test/portal-contract.test.ts`; E2E asserts athlete 403 on coach routes |
| 7 | No-production-mock-data | Partial | Redesigned screens no longer import runtime mock constants (verified by grep 2026-12-01); no automated guard yet |
| 8 | Athlete E2E | **Pass (local)**: B 23/23 on `cad78f3`, 31/31 on `fix/discard-and-cycle-e2e-2026-12-04` (2026-12-04; ratchet spec fails on pre-#41 and on an unbounded-de-nudge mutation; discard spec fails on `main`); A 23/23 on the cycle-ratchet branch (2026-12-04; new coach PR-alert spec and the extended cycle spec fail on a `main` build); A 21/21 on the truthful-loads branch (2026-12-03); B 21/21 on `a2d5031`, 22/22 on the in-progress-history fix (new spec fails on `a2d5031`); B 14/14 on `6a8838f`, 15/15 on #36, 18/18 ×2 on #37 + main `e78571d` (2026-12-02); CI job pinned to ubuntu-24.04 | `e2e/athlete-journey.spec.ts`, `quick-workout.spec.ts`, `workout-reliability.spec.ts` |
| 9 | Coach E2E | Partial | Coach onboarding UI steps not driven yet |
| 10 | Athlete↔coach round trip | **Pass (local)** | `e2e/coach-roundtrip.spec.ts` |
| 11 | Cross-domain scenarios A–F | A, B, C pass (local); D, E-extended, F pending | `e2e/cross-domain.spec.ts`. A now asserts volume (−⅓), intensity (70% load cap) and the visible "what changed and why" banner. 2026-12-02: load caps proven non-compounding (lighter day not reused as baseline; pain + synthesis = one 70% cap). B: the wedding post-event Transition joins the single cap (#36; it had compounded 100 → 85 → 70). 2026-12-03: the cycle-phase nudge no longer stacks on a cap (75 → ≤70 lb) or compounds within a phase (105 → 100). 2026-12-04: no ~3% loss per cycle (real backend: follicular after luteal 200 → 205; six-cycle unit simulation) and the athlete is told why. B committed it as `e2e/cycle-ratchet.spec.ts` (real backend, backdated sessions) |
| 12 | Browser matrix (320–1440px; Chromium + WebKit) | Not started | Only Chromium 390px in CI. B ran a manual 320/390 overflow sweep of 8 primary routes: only Profile overflowed (fixed in #37); `e2e/mobile-a11y.spec.ts` asserts 320px for Profile and Workout |
| 13 | Accessibility (WCAG 2.2 AA audit) | Not started (spot fixes only) | #37: named warm-up checkboxes, voice toggle, goal edit; row tap targets ≥ 24px. No axe run yet (WP1.3) |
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
