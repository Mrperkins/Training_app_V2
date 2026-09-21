# AITHOS — FULL ORIGINAL-VISION COMPLETION CONTRACT

**Status:** ACTIVE source of truth  
**Supersedes:** the limited-scope Aithos 1.0 ship-now contract  
**Current objective:** complete and ship the product envisioned in the June 2026 multi-persona audit, not a reduced MVP.

---

## 1. Product vision

Aithos is one interconnected performance platform that functions as:

1. Personal trainer / strength coach
2. Recovery coach
3. Dietitian / nutrition system
4. Rehab / physical-therapy support layer
5. Sports-performance coach
6. Coach business / client-management platform

The athlete and coach products are two views of the same longitudinal athlete state.

A feature does not count as complete merely because:
- a route exists;
- a screen renders;
- a demo card shows plausible data;
- an AI can describe the concept;
- a legacy/classic screen contains the real feature while the primary redesign does not;
- a backend engine exists without its output actuating or surfacing in the primary user journey.

The application is complete only when the capability is real, persisted, interconnected, reachable, and verified end-to-end.

---

## 2. No reduced launch scope

Do **not** use "core launch", "MVP", "optional feature", or "post-launch" as permission to leave an original-vision capability disconnected or nonfunctional.

The previous feature freeze is rescinded.

The correct constraint is:

> Finish the original vision without unnecessary redesign or speculative expansion.

This means:
- complete existing intended capabilities;
- connect existing engines to the primary UI;
- finish integrations already represented in the architecture;
- repair broken cross-domain state flow;
- remove production mock/demo behavior;
- preserve security, privacy, clinical guardrails, and ownership boundaries;
- avoid unrelated feature invention that is not part of the original product vision.

---

## 3. Production UI must be truthful and live

The redesigned Aithos athlete surfaces are the primary product, not a visual demo.

### Hard rule: no unlabeled mock data in production

The following prototype/default values in `client/src/aithos/runtime.tsx` must not appear as if they belong to a real athlete:
- HRV trend defaults
- recovery-week values
- adherence heatmap
- sleep stages
- live HR trace
- lift-series defaults
- body-composition defaults
- hydration-day defaults
- micronutrient defaults
- coach messages
- upcoming sessions/workouts
- strength-trajectory defaults
- hard-coded lift values/deltas

If real data is unavailable:
- show an honest empty state;
- show "not enough data yet";
- or explicitly label a demo/preview mode that is impossible to confuse with the user's record.

Never silently substitute prototype values for user data.

### Hard rule: primary screens own their functionality

The designed five-tab athlete experience must natively support its core actions.

Do not require a normal user to leave the redesigned product for `*-classic` routes in order to:
- log meals;
- manage supplements;
- inspect or edit nutrition;
- manage hydration;
- view micronutrients;
- inspect progress details;
- use recovery tools;
- complete normal training actions.

Legacy/classic routes may remain for migration/debugging, but they must not be the functional implementation behind the primary product.

---

## 4. Canonical interconnected athlete state

One authenticated user identity anchors:

- profile and goals;
- pathway;
- subscriptions/entitlements;
- coach relationships;
- programs and coach assignments;
- workouts, sets and form history;
- progression/APRE/VBT;
- readiness;
- sleep;
- pain/injury;
- cycle/postpartum context;
- circadian/shift-work context;
- wearable biometrics;
- external training load;
- hydration;
- nutrition/macros;
- micronutrients;
- supplements;
- recovery prescriptions;
- clinical/rehab assessments;
- athletic testing;
- AI coaching memory;
- Daily Synthesis;
- coach alerts, reports and decisions.

`buildUserContext()`, persisted user-owned records, coaching memory, and Daily Synthesis are the shared context backbone.

No launch capability may create a parallel fake profile or duplicate source of truth.

---

## 5. Interconnection requirements

### Signals → one compound daily decision

Unified Daily Synthesis must consume applicable:
- readiness / HRV / ACWR;
- sleep;
- pain;
- energy availability;
- pathway;
- cycle;
- circadian load;
- hydration;
- recent training;
- forced deload/rest state.

It must emit and persist a coherent:
- training directive and load adjustment;
- nutrition adjustment;
- recovery prescription/session;
- hydration recommendation;
- flags/drivers/headline.

### The synthesis must actuate, not merely describe

Where a Daily Synthesis directive changes training, nutrition, or recovery, the primary product must honor it.

A text card saying "reduce load" while the workout prescription remains unchanged is not complete.

A calorie delta that never reaches the athlete's actionable nutrition target is not complete.

A recovery session that exists only in JSON and is not launchable from the athlete UI is not complete.

### Coach and athlete use the same state

Coach views and actions must operate on the exact athlete state the athlete sees.

Coach actions must round-trip:
coach decision → persisted athlete state → athlete UI/plan → subsequent history/decision engine.

### Pathway changes cascade

A pathway change must re-evaluate all stale state that is pathway-dependent, including as applicable:
- nutrition targets;
- Daily Synthesis;
- coaching memory;
- active program compatibility;
- stale progression suggestions;
- stale swaps/overrides;
- recovery recommendations;
- state-machine/sub-program state.

No old-pathway recommendation may silently survive into an incompatible new pathway.

### Pain is globally available

Recent structured pain history must be available to:
- shared coaching memory;
- Daily Synthesis;
- progression;
- coach view;
- AI coach;
- recovery decisions;
- rehab decisions.

### Low energy availability protection is pathway-wide

Clinical low-EA protection must work wherever clinically applicable rather than only in one body-composition pathway.

---

## 6. Personal trainer / strength system

The primary athlete experience must fully support and verify:

- onboarding → usable plan;
- curated + AI-generated programs;
- pathway-aware program selection;
- workout execution;
- set logging;
- warm-up/cooldown;
- rest timer;
- workout resume;
- exercise swaps;
- pain-aware substitutions;
- equipment-aware substitutions;
- double progression;
- APRE;
- RPE;
- VBT progression;
- readiness/load autoregulation;
- PRs / ensemble 1RM;
- volume analytics;
- body-composition trends;
- form/video coaching;
- voice cues;
- program history;
- progression into the next session.

No major strength feature may exist only on a legacy route while the primary Train/Progress views show static prototype values.

---

## 7. Recovery system

Complete and verify:

- readiness engine;
- HRV/ACWR;
- sleep scoring;
- auto-deload/rest logic;
- recovery hub/tool inventory;
- generated recovery session;
- wearable ingestion;
- wearable conflict resolution;
- Ghost Mode;
- shift/circadian handling;
- recovery AI;
- hydration interaction;
- recovery → training feedback;
- recovery → coach alert/briefing.

Supported wearable/provider integrations represented in the product architecture must be production-configurable and tested rather than simply declared "optional."

---

## 8. Dietitian / nutrition system

Complete and verify in the primary redesign:

- manual food logging;
- photo analysis;
- barcode lookup;
- cached food database;
- text food search;
- macro targets;
- pathway-aware nutrition;
- meal plans;
- shopping lists;
- dietitian AI;
- supplement stack;
- supplement adherence;
- hydration tracking;
- micronutrient roll-up;
- energy availability / RED-S protections;
- training-day/rest-day adjustments;
- Daily Synthesis nutrition adjustment.

Remove the dependency on `/nutrition-classic` for normal redesigned-screen actions.

---

## 9. Sports-performance system

Complete and verify:

- VBT;
- power/load-velocity profile;
- cardio and VO2 testing;
- competition peaking;
- mental-performance tools;
- clean-sport/WADA support with clear limitations;
- vertical jump;
- broad jump;
- RSI;
- 10 m sprint;
- 40 yd sprint;
- 5-0-5;
- T-test;
- 5-10-5;
- Illinois agility;
- Wingate metrics;
- age/sex normative scoring;
- sport-specific interpretation;
- external/GPS load;
- acute:chronic external-load context.

The athlete must be able to reach and use this system from the primary product navigation.

---

## 10. Rehab / PT-support system

Complete and verify:

- pain triage;
- red-flag escalation;
- rehab intake;
- PAR-Q+;
- FMS;
- Y-Balance;
- ROM assessment;
- MediaPipe-assisted assessment where intended;
- coach/qualified-professional acknowledgement trail;
- rehab protocol generation;
- 24-hour pain rule;
- ACL return-to-sport gate;
- postpartum/pelvic-floor/DRA flows;
- biomarker triage;
- structured referral resources;
- clearance/audit notes.

### Original-vision gap that still needs an explicit product decision

The June 2026 audit identified the lack of a dedicated licensed-PT role/sign-off workflow.

If Aithos is to claim a true "physical therapist" persona rather than PT-support/rehab tooling, engineering must provide:
- a distinct professional role/capability boundary;
- credentials/permissions appropriate to that role;
- sign-off / clearance audit trail;
- PT-authored/reviewed templates or workflows;
- clear separation between automated guidance and licensed clinical decisions.

Do not market unsupported licensure.

---

## 11. Coach business platform

Complete and verify:

- coach onboarding;
- coach profile;
- client invitations;
- roster;
- athlete detail;
- shared Daily Synthesis;
- program assignment;
- custom workout assignment;
- progression approvals;
- readiness/pain/nutrition/biomarker alerts;
- form-audit review;
- messaging;
- triage;
- broadcasts;
- scheduling;
- payments;
- Stripe subscriptions;
- Stripe Connect where used;
- dunning;
- overage metering;
- discount codes;
- KPIs;
- churn-risk;
- migration/import;
- calendar;
- AI briefing/report/agent;
- email/SMS/push channels represented in the architecture.

Coach workflows must change the same athlete state that drives the athlete portal.

---

## 12. AI behavior

All AI personas/specialist lenses must share the same current athlete context.

The AI must not:
- rely on prototype data presented as real;
- claim it loaded data that was not loaded;
- preserve stale injury/pathway context after a change;
- silently mutate high-impact state without the designed confirmation gate.

OpenAI/Anthropic failures must degrade safely, but their intended production paths still need to be configured and tested for full-vision completion.

---

## 13. Production integrations

Full completion includes end-to-end verification of applicable configured integrations:

- Google OAuth
- Stripe
- Stripe webhooks
- Stripe Connect
- Resend
- Twilio
- web push/VAPID if retained in the product
- OpenAI
- Anthropic
- Cloud SQL
- Cloud Storage
- Garmin
- WHOOP
- Oura
- Withings
- Strava
- Fitbit
- HealthKit/manual ingestion path
- external food providers / USDA FDC where configured

A provider may be unavailable because of vendor approval/account restrictions, but the Aithos implementation must be complete, truthful, and testable.

---

## 14. Both-side end-to-end gates

### Athlete journey
A fresh athlete must be able to:

sign up → choose role → onboard → choose pathway/goals → obtain program → see real readiness/synthesis → log nutrition/hydration → connect or manually enter recovery data → start workout → log sets → finish workout → see history/progress → receive updated next-session decision.

### Coach journey
A fresh coach must be able to:

sign up → onboard → invite/link athlete → see the same athlete state → review readiness/synthesis/history → assign/change program → approve progression or recovery action → message/schedule/bill as applicable → see athlete response/history.

### Round-trip gate
At least one real test must prove:

coach changes athlete plan → athlete sees it → athlete completes it → coach sees the resulting history → subsequent synthesis/progression incorporates it.

---

## 15. Quality gates

Every completion branch must pass:

- TypeScript
- full automated tests
- production build
- migration drift check
- ownership/IDOR tests
- route-contract tests
- no-production-mock-data tests
- athlete E2E
- coach E2E
- athlete↔coach round-trip E2E
- production smoke tests

Browser E2E coverage should be added for the full-vision gates rather than relying exclusively on source-string architecture guards.

---

## 16. Definition of done

Aithos is fully complete when:

1. The original multi-persona vision is functionally present.
2. The primary redesigned athlete UI uses real data or honest empty states.
3. No core athlete action requires a legacy/classic detour.
4. The coach and athlete portals operate on the same state.
5. Daily Synthesis actuates the intended downstream behavior.
6. All original interconnection gaps are closed or explicitly documented as intentionally out of product scope by the founder.
7. Production integrations are configured/tested where credentials/approvals exist.
8. Both-side E2E and round-trip tests pass.
9. Production deployment passes.
10. The live product matches this contract.

"Good enough for launch" is not the acceptance criterion.

**Full original-vision functionality is.**
