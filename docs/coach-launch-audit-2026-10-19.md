# Aithos coach audit and 30-day launch decision

Audit date: October 19, 2026 (America/Chicago). Target release: November 18, 2026.

## Decision

**Do not launch paid public access today. Target an athlete-first web/PWA release in 30 days, with coaches in a controlled beta.** This is a release sequence, not abandonment of the athlete-and-coach vision. The founder's current instruction permits athlete-first delivery and takes precedence over the older full-vision launch contract.

The coach product has substantial existing functionality. The bottleneck is proving that it works consistently across accounts, devices, billing, and the shared athlete state. Adding more large features would reduce the chance of a dependable 30-day launch.

This review does **not** certify the athlete product. Athlete-first readiness requires its own fresh-account workout, history, nutrition/recovery, entitlements, and payment tests. Native App Store distribution and approval were outside this audit; the 30-day recommendation assumes web/PWA distribution.

## Evidence and environment

- Source: `Mrperkins/Training_app_V2`, `main` at `812cebf8f213cdfcb9b0492dbb6bc2c94be946f4` (latest main still matched at the final source check).
- Production access attempts: `https://aithos.fit/` and the documented Cloud Run deployment both returned a 503 service-unavailable page in this browser. One reload of the public domain did not recover. This establishes an observed access blocker, not a diagnosis of its cause or a claim that every user's connection fails.
- Browser testing used the actual React/Express app with its existing development-only coach identity and 60 synthetic clients, persisted in an isolated PGlite PostgreSQL-compatible test database. No production athlete records were used.
- Local development authentication bypass was already present in the repository. It was not added or changed. Consequently these browser checks do not prove real sign-in or authorization isolation.
- Desktop viewport: 1363 x 936. Responsive checks: an actual same-origin app inside a 390 x 844 CSS-pixel frame. This tests reflow and navigation; it does not emulate iOS Safari, a physical device, or the software keyboard.
- Deliberate 503 responses were injected only by an excluded local test harness to verify error states. The harness, synthetic database, temporary preview script, and mobile frame page are not part of the proposed change.
- Claude's usage gating/metering, Stripe behavior, tier prices, schema, backend authorization, and production configuration were not modified.

## Coach journey tested

| Step | Task | Result | Evidence and limit |
|---|---|---|---|
| 1 | Open live app | BLOCKED | Public domain and documented deployment returned 503; production coach audit could not proceed. |
| 2 | Enter coach workspace | PASS locally | Existing dev role switcher opened coach navigation and Command Center. Fresh coach signup/onboarding remains unverified. |
| 3 | Find clients and create invite | PASS locally | Searched the 60-client roster, expanded a client, verified trimmed search, generated a single-use invite. Recipient acceptance and clipboard-denied behavior were not end-to-end tested. |
| 4 | Review athlete and assign program | PASS locally, partial round trip | Opened Dakota Martinez, saved an Upper/Lower assignment with a synthetic QA note, then re-opened from a separate mobile browser view and saw the persisted assignment. This is not an athlete-account round trip. |
| 5 | Create calendar event | PASS locally | Saved a check-in, saw it in Agenda, and confirmed a second event's native-keyboard date edit and note were persisted. External calendar subscription/delivery and athlete confirmation were not tested. |
| 6 | Review triage | PASS for empty/error/retry | Empty lane rendered honestly; an injected outage showed an alert; retry recovered after the source was restored. A real message/reply lifecycle remains unverified. |
| 7 | Review progression approvals | PARTIAL | Scan completed with zero suggestions in the synthetic dataset. Outage/retry was verified. An approve/edit/dismiss round trip with a populated suggestion was not exercised. |
| 8 | Compose broadcast | PARTIAL | Composer loaded with audience controls; empty-message send was disabled. Broadcast delivery was not tested. |
| 9 | Review coach billing | PARTIAL / NOT PAYMENT-READY | Local Stripe-unconfigured state was explicit. Existing plans rendered. Checkout, payments, webhooks, subscription lifecycle, and meter integration were not exercised. |
| 10 | Use coach UI at 390 px | PASS for checked flows | Command Center, roster search/expansion, keyboard client link, client detail, and assignment dialog worked. Fixed detail overflow from 515 px to 390 px. Other tabs, devices, screen readers, and zoom require broader QA. |

## Fixes in this change

1. **Mobile assignment controls:** wrapped the action row instead of allowing it to extend beyond the viewport. Measured client-detail `scrollWidth` changed from 515 to 390 at a 390 px viewport. Assignment dialog remained reachable.
2. **Roster search:** trim leading/trailing whitespace. The query ` Dakota ` previously returned no matches; it now finds Dakota Martinez.
3. **Honest fetch failures:** explicit retry notices for roster, triage, approvals, form-audit list/detail, and failed Command Center data sources. A failed fetch must not masquerade as "no clients," "inbox zero," or "no pending approvals."
4. **Role and clipboard feedback:** wait for role loading before showing "Not a Coach"; show a role-retry state; catch clipboard failure and offer manual copy. Reset copied state when generating a new invite.
5. **Keyboard and filter semantics:** client names are native navigable links; search has an accessible label; roster filters expose pressed state.
6. **Truthful metrics:** replace the fabricated 14-day adherence percentage, which was only a linear function of recency, with observed workout activity. Label the top dashboard percentage as 30-day activity rather than subscription retention.
7. **Financial display:** remove platform-subscription-derived MRR/ARPA/LTV estimates from the main Command Center. They do not measure the coach's customer revenue. The underlying KPI API was not rewritten; financial analytics still need a separate correction before they can be marketed as reliable.
8. **Daily task visibility:** widen the desktop Command Center, place its four summary cards in one row on wide screens, and collapse secondary business information by default. Daily alerts and briefing now appear sooner.
9. **Safety-state conflict:** if the persisted training block is a safety guard, or a future rest restriction exists, show that restriction prominently instead of a contradictory "train as programmed" summary. Correct the training-block card's theme tokens so its content is readable in the current light theme. This is a coach-display safeguard, not a fix to the underlying synthesis/workout engine.
10. **Action feedback and freshness:** show failed scan/approval/dismiss/edit requests; refresh key coach queries on return after a 30-second stale window; count distinct athletes in the at-risk aggregate.

## Validation

- TypeScript: passed after final changes.
- Automated tests: **91 passed, 0 failed** (87 existing plus 4 focused restriction-display tests).
- Production client/server build: passed.
- Migration drift: Drizzle reported **no schema changes**.
- Whitespace/diff checks: passed for changed source.
- Browser checks: the journey table above; saved screenshots document the baseline, fixes, and intentional outage states.
- Existing ownership/portal checks are largely source/architecture assertions. They are not a substitute for runtime requests from separate authenticated coach and athlete accounts.
- The main client bundle is approximately **3.68 MB minified / 0.94 MB gzip**. No throttled mobile performance score was measured. Code splitting warrants attention before broad acquisition.
- Browser logs reviewed included extension metadata errors. Intentional test 503s and local harness setup failures are not being reported as production application defects. No broad claim of a completely clean console or full accessibility compliance is made.

## Remaining release gates

| Priority | Gate | Required proof | Owner / relationship |
|---|---|---|---|
| P0 | Restore and verify the public deployment | Public URL and readiness healthy; fresh user can load and sign in; inspect actual runtime logs to diagnose the observed 503. | Deployment/operator access; not resolved by local UI fixes. |
| P0 | Unify training restrictions with daily synthesis | A persisted guard/rest state must agree with the athlete UI, coach UI, assignment/progression decisions, and executed workout load. Test entering and leaving a restriction. | Shared decision engine plus athlete regression tests. Coach warning is fixed here; underlying mismatch remains open. |
| P0 | Prove authenticated coach-athlete isolation and round trip | Separate real test identities: invite/accept, assign, athlete sees plan, athlete completes workout, coach sees result; unrelated coach cannot read/write it. | Backend/staging E2E. Existing dev-identity tests cannot prove this. |
| P0 | Complete paid entitlements and billing lifecycle | Stripe test-mode checkout, webhook replay/idempotency, upgrade/downgrade/cancel, failed payment, quota exhaustion/reset, concurrent requests, refunds/failure handling. No unexpected overage charges. | Claude's meter work plus release integration testing. No changes to that implementation in this PR. |
| P1 | Reconcile active-client counts | Command Center showed 39 recent clients while billing showed 0 in this synthetic setup. Repeat using normal staging workout completion, with one canonical definition/window and server-side count. | Meter/billing coordination. Fixture or PGlite behavior could contribute; not established as a production defect. |
| P1 | Verify advertised paid AI and video behavior | Configured provider succeeds, failures preserve data and recover, usage is visible, failed work is not silently billed, uploads/reports reach the intended coach. | Provider configuration and cost/quality checks. Local briefing degraded because credentials were not supplied. |
| P1 | Real-device and operational verification | iPhone Safari/PWA plus Android smoke tests, keyboard/modal scrolling, account deletion/export/support path, error visibility, backup/restore and rollback rehearsal. | Release QA. Availability and recovery matter more than another feature module. |

## 30-day execution plan

| Dates | Deliverable | Exit criteria |
|---|---|---|
| Oct 20-25 | Merge coach UI fixes; recover staging/production visibility; integrate Claude's meter branch | Public app boots; metering and coach UI coexist; shared-state restriction scenarios are reproducible. |
| Oct 26-Nov 1 | Athlete release candidate and authenticated coach-athlete loop | Fresh athlete completes a real plan/workout/history journey. Separate test accounts prove ownership, invite acceptance, assignment, and completed-workout feedback. |
| Nov 2-8 | Small closed pilot: approximately 10-20 athletes and 3-5 coaches | Watch actual usage and support friction; verify payment sandbox and cost per AI request; fix data loss, entitlement, or safety-state defects first. |
| Nov 9-15 | Release hardening | Supported phone smoke tests pass; billing/limits/recovery tests pass; advertised features have evidence; no unresolved P0 defect. |
| Nov 16-18 | Final go/no-go and staged release | Launch athletes if their gates pass. Add coaches only if the authenticated round trip, billing, and operational gates also pass; otherwise retain a coach beta/waitlist. |

Freeze speculative expansion during these 30 days. Completing existing broken workflows is still in scope. A small onboarding checklist or clearer help text is warranted only where pilot users actually get stuck. Do not add a marketplace, social feed, custom native app, new clinical persona, or another AI agent to meet this release date.

## Recommended launch pricing (USD; advice, not applied to billing)

| Offer | Recommended charge | Packaging |
|---|---|---|
| Athlete Free | $0 | Dependable logging, basic history, and a useful sample experience. |
| Athlete Pro | **$14.99/month or $119/year** | Main paid athlete experience with explicit, cost-tested AI allowances. These prices already exist in the repository. |
| Coach Founding | **$29/month, up to 10 active clients** | After coach release gates pass. Offer this rate for the first 12 months, not an unlimited lifetime guarantee. Core assigned-plan/logging access should be included for coached clients. |
| Coach Growth | **$59/month, up to 25 active clients** | Introduce after pilot demand supports it. Keep included AI pools and any optional top-ups explicit. |

Current coach display prices are $39/5 clients, $99/20, $249/75, and $599/75 plus extra-seat charges. Those prices ask for substantial trust before this product has demonstrated dependable production delivery. Do not lead the initial launch with four coach tiers. The proposed counts/prices require explicit coordination with Claude's entitlement definitions and Stripe price IDs; they have not been silently changed here.

Defer a separate Elite offer until the premium capability is proven. Avoid "unlimited AI" marketing and a lifetime offer that includes recurring AI expense. Existing athlete copy currently combines "Unlimited" with daily caps and overages; reconcile that language with the final meter before selling it. For overages, prefer a spending cap and explicit opt-in top-up over surprise recurring charges.

### Current comparator evidence

- **Fitbod:** $15.99 monthly or $95.99 annually on its website. Source: [official FAQ](https://fitbod.me/faqs/) and [subscription help](https://help.fitbod.me/hc/en-us/sections/1500000506081-Subscriptions).
- **TrainHeroic coach:** $17.99/month for up to 5 athletes; $44.99 for 25; $74.99 for 50. Source: [official coach pricing](https://www.trainheroic.com/coach/).
- **Everfit Pro:** $19/month for 5 clients; $49 for 20; $95 for 50. Source: [official pricing](https://everfit.io/pricing/).

These are directional positioning comparisons, not feature-equivalent bundles. Prices were checked during this audit and may change. The recommendation is a judgment: Aithos can price near a consumer strength app while earning the right to charge established coach-platform rates through proven outcomes.

### Cost guardrail

Measure real cost per successful AI/video task, storage/egress, payment fees, and variable support before final allowances. Target at least 70-75% contribution margin on a normal-use cohort; do not promise that margin before measuring it.

Illustration only: at $14.99/month, a 75% contribution target permits about $3.75 total variable cost. If non-AI variable costs are assumed to be $2.75, only about $1 remains for AI. At an assumed $0.05 per video analysis, that is roughly 20 analyses/month, not 30 analyses/day. Those costs are assumptions, not measured Aithos vendor prices. Use the measured distribution to set limits and top-ups.

## Final recommendation

Keep November 18 as the target for a paid athlete web/PWA launch. Use coaches as design partners now, with a paid coach launch contingent on the shared-state, real-account, payment, and operational gates. No additional major feature set is warranted before those gates are met. The current source and local coach fixes are a useful release candidate input; they are not evidence that the deployed app is launch-ready.
