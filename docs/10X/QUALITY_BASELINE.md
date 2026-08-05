# Aithos.Fit Wave 0 — Quality Baseline

## Evidence boundary

This baseline is tied to `main` at `b38f7c379af1d76d5a2cfe118341c7e1613b8f4e`. It distinguishes repository evidence from claims in prior pull requests. Commands have not been reported as passing on the Wave 0 branch unless a current workflow or exact-head run proves them.

## Available validation commands

`package.json` exposes:

- `npm run check` — TypeScript compiler
- `npm test` — Node test runner over `test/*.test.ts`
- `npm run build` — client and server production build
- `npm run db:generate` — Drizzle migration generation
- `npm run db:migrate` — committed migration execution through `scripts/ci-migrate.mjs`

## Current deployment gate

Production delivery is controlled by `cloudbuild.yaml` and the Cloud Run deployment pipeline.

Verified pipeline stages:

1. Container build
2. Artifact push
3. Migration drift check and committed migration execution
4. No-traffic Cloud Run deployment
5. `/readyz` database/readiness smoke test
6. `/api/auth/user` unauthenticated-session smoke test
7. Traffic promotion

The production Docker build runs `npm run build`. The inspected Cloud Build pipeline does not separately run `npm run check` or `npm test` before promotion.

## Current exact-head CI evidence

- GitHub combined status for the kickoff `main` SHA: no status contexts returned.
- GitHub workflow runs associated with the kickoff `main` SHA: none returned.
- Therefore, Wave 0 must not describe the current head as protected by GitHub Actions checks.
- Prior PR descriptions report successful builds and tests, but those reports are historical claims until reconciled with current source and rerun against the Wave 0 head.

## Test evidence inspected

`test/readiness-engine.test.ts` provides pure-logic coverage for the HRV × ACWR readiness model, including insufficient data, stable readiness, HRV suppression and workload spikes.

The following were not demonstrated by the files inspected so far and remain open inventory items:

- PostgreSQL-backed API tests
- Resource-level coach/athlete authorization tests
- Stripe webhook signature and idempotency tests
- Offline workout synchronization tests
- Durable-job restart and duplicate-worker tests
- AI provider contract and schema-validation tests
- Prompt-injection and hallucination evaluations
- Browser E2E journeys
- Automated accessibility checks
- Visual-regression checks
- Performance budgets
- Backup restore exercises

This list means “not yet demonstrated,” not “confirmed absent.”

## Architecture-related quality risks

### Large central modules

Direct inspection established that major behavior is concentrated in central files, including `server/routes.ts`, `server/storage.ts` and `shared/schema.ts`. The connector could not safely return the complete `server/routes.ts` contents because of its size. A deterministic repository-side route/table/call-site inventory is required before Wave 0 can close.

### In-process schedulers

`server/index.ts` starts multiple schedulers inside the web process, including wearables, supplement correlation, session reminders, dunning, affiliate payouts, commitment settlement, AI notifications, state-machine evaluation, daily synthesis, progression, coach alerts and readiness auto-deload.

The current inspection has not yet proven distributed leases, single-run ownership, durable checkpoints or dead-letter recovery across multiple Cloud Run instances. This is a P1 reliability hypothesis, not yet a confirmed incident.

### Health-sensitive real paths

Pure deterministic readiness tests exist, but the production readiness service also incorporates database reads, sleep-derived proxies, pain gates, cycle context, stimulant annotations and automatic deload scheduling. Real-path integration tests must exercise those composed paths rather than only hand-supplying the final state.

## Migration baseline

Positive controls verified:

- Production uses committed SQL migrations rather than an interactive production schema push.
- `scripts/ci-migrate.mjs` supports the pre-migration production baseline and avoids logging raw credentials on URL parse errors.
- Cloud Build includes a schema-drift guard intended to fail when `shared/schema.ts` changes without a committed migration.

Open risks:

- Runtime or boot-time DDL described in source comments must be enumerated and reconciled with formal migrations.
- Migration rollback and forward-recovery procedures are not yet proven.
- Restore verification has not yet been demonstrated.

## Current merge gate

Wave 0 is **not merge-ready**. Required evidence still includes:

- exact route and table inventories
- authorization classification for privileged routes
- complete AI provider/call-site register
- full test-file and workflow inventory
- current branch runs of install, typecheck, tests and build
- dependency audit results
- migration reconciliation
- owner-action confirmation for external deployment, billing and professional health review
