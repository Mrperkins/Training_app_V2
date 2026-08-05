# Aithos.Fit Wave 0 — Repository Truth and Baseline

## Status

Wave 0 is active. This document records only evidence verified against the repository; unverified areas remain explicitly pending.

## Verified base

- Repository: `Mrperkins/Training_app_V2`
- Default branch: `main`
- Verified base SHA: `b38f7c379af1d76d5a2cfe118341c7e1613b8f4e`
- Base commit: merge of PR #19 (`claude/pwa-screen-cutoff-efprn2`)
- Open pull requests at kickoff: none
- Wave branch: `gpt/wave-0-repository-truth`

## Program structure

The transformation is a ten-stage program: Wave 0 plus Waves 1–9. Wave 0 establishes repository truth, measurable baselines, risk registers, and narrowly scoped containment for any discovered P0/P1 defect. Broad redesign and architecture refactors are out of scope until this baseline is reviewed.

## Initial verified architecture facts

- TypeScript monorepository with an Express server and React/Vite client.
- PostgreSQL persistence through Drizzle ORM.
- Shared database schema is centralized in `shared/schema.ts`.
- Authentication dependencies include Passport, local auth, Google OAuth, Express sessions, JWT, bcrypt, and PostgreSQL-backed sessions.
- AI dependencies currently include OpenAI and Anthropic SDKs.
- Commercial integrations include Stripe.
- Communications include Twilio, web push, WebSocket support, and calendar/notification-related packages.
- PWA/offline behavior exists and recent main changes addressed iOS safe-area handling and workout-screen behavior.
- Current package scripts expose build, TypeScript checking, Node test execution, Drizzle generation/push, and a CI migration command.

## Immediate risk hypotheses requiring direct verification

These are hypotheses, not findings:

1. Centralized schema and route modules may create cross-domain coupling and unsafe migration paths.
2. Multiple authentication mechanisms may have inconsistent resource-authorization behavior.
3. Direct OpenAI and Anthropic dependencies may indicate provider calls outside a governed gateway.
4. Health-sensitive adaptation logic may be distributed across routes and services.
5. Existing tests may cover calculations while missing real authorization, database, offline-sync, webhook, and AI boundaries.
6. Runtime or boot-time DDL may coexist with formal Drizzle migrations.
7. Billing, coach-athlete access, and automatic program changes may lack complete audit and idempotency guarantees.

## Required Wave 0 deliverables

- `SYSTEM_INVENTORY.md`
- `PRODUCT_SURFACE_MAP.md`
- `AUTHORIZATION_MATRIX.md`
- `AI_CALLSITE_REGISTER.md`
- `HEALTH_FEATURE_RISK_REGISTER.md`
- `LEGACY_AND_DUPLICATION_REGISTER.md`
- `QUALITY_BASELINE.md`
- `OWNER_ACTION_REQUIRED.md`
- `MASTER_ROADMAP.md`

## Baseline evidence rules

Every assertion must identify a source file, route, schema object, test, workflow, configuration file, or exact commit. Existing documentation and commit messages are treated as claims until reconciled with current code.

For each category, the inventory must distinguish:

- implemented and verified
- implemented but incompletely tested
- partially implemented
- duplicated or conflicting
- legacy but reachable
- feature-flagged or experimental
- documented but not found
- found in code but undocumented
- owner action required

## P0/P1 containment rule

Wave 0 may include a narrowly scoped corrective patch only when direct inspection establishes one of the following:

- unauthorized cross-user or cross-role access
- exposed secret or unsafe credential handling
- reproducible data loss or corruption
- billing or entitlement corruption
- unsafe health recommendation bypass
- production-blocking build, migration, or startup defect

Any containment change must receive its own evidence, regression tests, migration/rollback analysis, and explicit scope boundary. It must not become a disguised product or architecture wave.

## Validation baseline to capture

At minimum:

```text
npm ci
npm run check
npm test
npm run build
npm audit --production
```

The final Wave 0 report must also identify and run any repository-specific integration, PostgreSQL, E2E, accessibility, migration, security, and performance workflows found during inventory.

## Current exclusions

Until the baseline is reviewed, do not begin:

- canonical navigation replacement
- broad route consolidation
- visual redesign
- adaptation-engine replacement
- coach Command Center rebuild
- AI-provider migration
- domain-wide backend decomposition
- billing redesign
- destructive legacy cleanup
- production deployment

## Exit gate

Wave 0 is not merge-ready until every route and table is accounted for, privileged actions have identified authorization gates, all AI call sites and automatic program changes are registered, specialty pathways are safety-classified, baseline validation is tied to an exact SHA, and all unresolved P0/P1 findings are corrected or explicitly block progression.
