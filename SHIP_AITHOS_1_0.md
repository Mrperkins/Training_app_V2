# AITHOS 1.0 — SHIP NOW RELEASE CONTRACT

**Release candidate base:** `main` at commit `b38f7c3`  
**Objective:** ship Aithos 1.0 to real users as quickly as possible without fragmenting the product into disconnected feature islands.

This document supersedes open-ended "finish everything" development prompts for the 1.0 release.

---

## 1. Release mode

Aithos is in **feature freeze** until 1.0 is live.

Do not:
- add new product areas;
- redesign functioning screens for taste;
- refactor working systems unless required to fix a launch blocker;
- add new wearable providers, coaching personas, analytics modules, training algorithms, or monetization models;
- create another broad audit or roadmap;
- treat optional integrations as launch blockers.

Do:
- deploy the current release candidate;
- reproduce launch-critical defects;
- fix only defects that block the release gates below;
- verify the fix in the deployed environment;
- ship.

Anything non-blocking becomes a post-launch issue.

---

## 2. The product must behave as one interconnected loop

Aithos 1.0 is not a collection of features. It is one longitudinal athlete system.

Canonical loop:

```
IDENTITY / SUBSCRIPTION
        ↓
ONBOARDING + PROFILE + GOALS
        ↓
UNIFIED USER CONTEXT
        ↓
READINESS / BIOMETRICS / SLEEP / PAIN / CYCLE / NUTRITION
        ↓
PROGRAM + TODAY'S TRAINING DECISION
        ↓
WORKOUT EXECUTION + SET LOGS + FORM / AUTOREGULATION SIGNALS
        ↓
COMPLETION + HISTORY
        ↓
PROGRESSION / RECOVERY / NUTRITION / COACH ALERTS / AI CONTEXT
        ↓
NEXT TRAINING DECISION
        ↺
```

The existing `server/user-context.ts::buildUserContext` and shared `UserContext` shape are the canonical cross-system context layer for launch-critical decision engines.

### Interconnection invariant

If a launch feature produces information that should alter the athlete's training, recovery, nutrition, coaching, or next-session decision, that information must be available to the appropriate downstream consumer through persisted user-linked data and/or the unified user context.

No launch-critical feature may depend on an isolated duplicate profile, disconnected cache, or separate fake state.

---

## 3. Required launch interconnections

### Identity
One authenticated Aithos user identity must anchor:
- profile;
- onboarding;
- subscription/entitlements;
- programs;
- workout logs and set history;
- readiness/check-ins;
- biometrics/wearables;
- sleep;
- pain/injury signals;
- nutrition state;
- cycle/postpartum context when opted in;
- coach-client relationship;
- AI/coach context.

Cross-user leakage is P0.

### Wearables → biometrics → downstream decisions
Connected wearable data must persist under the authenticated user and feed the common biometrics/sleep/readiness path.

Provider-specific data may differ, but downstream training logic must consume normalized Aithos state rather than requiring the UI or AI coach to understand every provider independently.

A wearable provider being unavailable is not a blocker if manual/core operation works.

### Workout → history → progression
Completing a workout must:
1. persist the workout;
2. persist set/exercise performance;
3. remain visible after a new session/login;
4. be available to progression/history logic;
5. influence subsequent training recommendations where the relevant progression mode applies.

A visually completed workout that does not affect history is P0/P1.

### Readiness/recovery → training
Readiness, pain, sleep/biometric, and applicable cycle/recovery signals must reach training decision logic through the existing shared context/engines.

A readiness widget that displays data but never affects any intended downstream decision is considered disconnected.

### Nutrition/recovery ↔ training load
Where Aithos already implements energy availability, nutrition targets, recovery state, or volume-cap logic, those existing signals must remain linked to the same athlete and may modify downstream recommendations as already designed.

Do not invent new nutrition logic during release.

### Coach ↔ athlete
The coach experience must operate on the same underlying athlete state:
- assigned program;
- recent workout performance;
- readiness/biometrics where implemented;
- nutrition/recovery signals where implemented;
- progression suggestions/approvals;
- alerts.

Coach state must not diverge from athlete state.

### AI coach → shared athlete state
AI coaching must use the existing unified context/persisted athlete state where the current architecture supports it.

The AI must not present itself as having access to data that was not actually loaded.

Failure of an optional AI provider must degrade gracefully and must not prevent a user from completing the core workout flow.

### Billing → entitlement
Stripe is the source of truth for payment events; Aithos must reconcile resulting subscription state to the correct user/account.

A successful live payment that does not grant the intended Aithos access is P0.

A failed/cancelled payment that incorrectly grants paid access is P0/P1 depending on exposure.

---

## 4. Aithos 1.0 binary release gates

Release is approved when all gates pass in the deployed production candidate.

### G1 — Production
- production deployment succeeds;
- database migrations succeed;
- readiness health check succeeds;
- deployed application serves the expected current build;
- `aithos.fit` resolves to the intended production service.

### G2 — Authentication / persistence
- new user can create/sign into an account;
- session works;
- logout works;
- user can sign back in from a fresh browser session;
- their persisted state is still present.

### G3 — Athlete onboarding → plan
- new athlete completes required onboarding;
- profile/goals persist;
- athlete reaches a valid usable training state/program/today experience.

### G4 — Core workout closed loop
- athlete starts a workout;
- logs sets;
- finishes workout;
- completion persists;
- workout appears in history;
- subsequent progression/history logic can see the performance.

### G5 — Shared-context decision loop
Using at least one seeded/test athlete with sufficient data:
- readiness/recovery state is loaded for that athlete;
- applicable workout/progression decision code receives shared context;
- a changed relevant signal can be observed in at least one intended downstream recommendation/path;
- no duplicate/disconnected identity is used.

This is the primary **interconnection gate**.

### G6 — Coach closed loop
- coach signs in;
- linked athlete is visible;
- coach sees the correct athlete data;
- coach can perform at least one launch-critical action (program assignment/update or progression approval);
- athlete subsequently sees the resulting state.

### G7 — Stripe live path
- real/live-mode checkout can be initiated;
- webhook is accepted;
- subscription state reconciles to the correct account;
- paid entitlement is reflected in Aithos;
- cancellation/payment-failure path does not silently leave invalid paid state.

Use the smallest safe live transaction allowed by the configured product/pricing and refund it after verification if appropriate.

### G8 — Safety / isolation
No known P0:
- cross-user data access;
- destructive data loss;
- broken billing reconciliation;
- inability to authenticate;
- inability to complete/save the core workout;
- production boot/migration failure.

---

## 5. Severity rule

### P0 — stop release
Security/privacy breach, cross-user data exposure, destructive data loss, billing charged without correct entitlement, catastrophic auth failure, production unavailable, core workout cannot be saved.

### P1 — fix before release
Core user journey unusable for a meaningful portion of users, coach/athlete state materially diverges, shared-context loop is broken, persistent data vanishes or is materially wrong.

### P2 — ship and file
Non-core feature broken with a reasonable fallback, optional integration failure, secondary analytics/reporting issue, cosmetic/UI problem that does not block use.

### P3 — ship and file
Polish, refactor, optimization, copy, optional feature improvement, design preference.

No P2/P3 may delay 1.0.

---

## 6. Release execution order

1. Freeze scope.
2. Build/test current `main`.
3. Deploy production candidate using the existing Cloud Build → migration → no-traffic Cloud Run candidate → smoke → promote pipeline.
4. Configure only required production secrets/accounts.
5. Point/verify `aithos.fit`.
6. Execute G1–G8 against the deployed environment.
7. Fix only reproducible P0/P1 defects.
8. Redeploy and repeat the failed gate only, then run one final G1–G8 pass.
9. Tag the successful commit `v1.0.0`.
10. Open signup / launch.
11. Convert every remaining P2/P3 into post-launch issues.

---

## 7. Agent directive

Any coding/computer-use agent working on this release must follow this instruction:

> Your job is to ship Aithos 1.0, not continue product development. Use the existing architecture and release infrastructure. Do not broaden scope. First deploy the current release candidate. Test G1–G8 in the real deployed environment. When a gate fails, reproduce the exact failure, trace it across the interconnected user-data flow, make the smallest reliable fix, test it, redeploy, and re-run that gate. Do not add features or redesign working systems. Do not perform a new broad audit. Record non-blocking defects as P2/P3 and continue toward launch. Stop only when G1–G8 pass or an external founder-controlled requirement prevents a gate from being executed.

---

## 8. Founder-controlled external requirements

The agent may prepare and navigate these systems, but final founder interaction may be required for:
- GCP billing/project authorization;
- DNS ownership;
- OAuth consent/credentials;
- Stripe identity/business verification;
- Stripe live keys/products;
- bank/tax/business information;
- 2FA/security prompts;
- vendor legal acceptance.

These are execution dependencies, not engineering backlog.

---

## 9. Definition of done

Aithos 1.0 is **DONE** when:
- G1–G8 pass on the production candidate;
- the successful commit is tagged `v1.0.0`;
- production signup is available to real users;
- monitoring is active;
- all remaining known work is classified as post-launch.

"Could still be improved" is not a reason to delay release.
