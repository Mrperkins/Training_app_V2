# Aithos.Fit Wave 0 — System Inventory

## Scope and evidence standard

This inventory is anchored to `main` at `b38f7c379af1d76d5a2cfe118341c7e1613b8f4e`. It records only directly inspected repository evidence. Large modules that could not be returned completely remain marked incomplete rather than inferred.

## Runtime architecture

### Client

- React 18 application built with Vite.
- Wouter routing.
- TanStack Query for server state.
- Radix UI primitives and multiple application skins.
- Progressive-web-app and offline-oriented behavior are present in the product history and shipping client.

### Server

- Express 5 application.
- Node HTTP server created in `server/index.ts`.
- Production server binds before migrations and route registration complete, then gates non-health traffic until boot reaches `ready`.
- `/healthz` checks process/database liveness.
- `/readyz` requires completed boot and a successful database ping.
- Production refuses readiness when `SESSION_SECRET` is absent.

### Persistence

- PostgreSQL through `pg` and Drizzle ORM.
- Central schema in `shared/schema.ts`.
- Central storage abstraction in `server/storage.ts`.
- PostgreSQL-backed Express sessions through `connect-pg-simple`.
- Committed SQL migrations in `migrations/` executed by `scripts/ci-migrate.mjs`.

### Deployment

- Google Cloud Build.
- Artifact Registry image build and push.
- Cloud SQL Auth Proxy for migrations.
- Cloud Run candidate revision with no traffic.
- Candidate smoke tests before promotion.
- Cloud Run service: `strength-metrics` in `us-central1`.
- Runtime image uses Node 20, `tini`, a non-root user and graceful shutdown handling.

## Identity and access

### Authentication methods verified

- Local email/password through Passport LocalStrategy.
- Google OAuth through Passport GoogleStrategy when credentials exist.
- Magic-link sessions are recognized by authentication middleware.
- PostgreSQL session persistence.
- Development-only authentication bypass guarded by both `NODE_ENV` and `assertDevOnly`.

### Authorization boundary status

Authentication middleware is verified. Resource-level authorization is not yet fully inventoried because `server/routes.ts` is too large for complete connector retrieval. Every route accepting a user, coach, client, program, billing or health-record identifier remains subject to route-by-route authorization classification.

## Core application domains directly evidenced

### Athlete experience

- Home / Today
- Recovery Hub and readiness
- Training and active workout execution
- Progress and records
- Nutrition and supplements
- Sleep
- Healthspan and biomarker surfaces
- Goals and pathways
- Labs and document uploads
- Inbox and notifications
- AI coaching and specialist views

### Coach experience

- Coach Command Center
- Client roster and client detail
- Coach alerts
- Program and progression management
- Billing and subscription management
- AI Video Coach usage and overage handling
- Approvals and progression suggestions

### Health and adaptation engines

- Unified user-context builder
- HRV × ACWR readiness engine
- Pain-based training gates
- Cycle-context modifiers
- Sleep-derived readiness input
- Stimulant annotations
- Progression engine
- Energy-availability volume cap
- Forced rest and forced deload windows
- Daily synthesis
- State-machine pathway evaluation
- Coach alert generation

### Communications and external services

- Stripe billing
- Twilio SMS
- Web Push / VAPID
- Google Cloud Storage support
- WebSocket support
- Google OAuth
- OpenAI SDK
- Anthropic SDK
- Telehealth partner URL integration marker

## Background execution

`server/index.ts` starts background work inside the web process.

Verified scheduler/bootstrap domains:

- wearable polling
- supplement-correlation analysis
- session reminders
- paid affiliate backfill
- Stripe dunning
- affiliate payouts
- commitment-contract settlement
- AI notifications
- state-machine evaluation
- daily synthesis
- progression evaluation
- coach alerts
- readiness auto-deload

### Reliability classification

Status: **implemented but durability not yet demonstrated**.

Wave 0 must still establish:

- whether each scheduler uses a distributed lease or advisory lock
- whether multiple Cloud Run instances may execute the same sweep
- whether work is idempotent
- whether partial completion has checkpoints
- whether retries are bounded
- whether dead-letter or owner-visible failure handling exists
- whether process restart loses scheduled work

## Billing architecture

Directly inspected `server/stripe-service.ts` includes:

- lazy Stripe initialization
- environment-based price lookup
- prevention of duplicate subscription checkout for already-subscribed coaches
- Stripe Billing Portal routing
- affiliate discount handling
- overage billing support
- processed-event and dunning-related schema references
- transaction-aware webhook state handling described in the source header

Status: **substantial implementation; route and webhook test evidence incomplete**.

## AI architecture

Verified dependencies and AI-adjacent systems include OpenAI, Anthropic, unified user context, AI notifications, daily synthesis, coach alerts and progression/readiness recommendation flows.

Status: **distributed and incompletely governed**.

The repository has not yet demonstrated one mandatory gateway that enforces:

- provider selection
- prompt/version registration
- structured output validation
- safety policy
- timeout/retry budget
- token/cost controls
- privacy filtering
- trace correlation
- fallback behavior
- evaluation hooks

## Migration architecture

Positive evidence:

- committed migration files
- production migration runner
- baseline support for databases created before formal migrations
- drift guard in Cloud Build
- database URL parsing designed not to expose credentials in parser errors

Open inventory item:

- enumerate all runtime `CREATE TABLE`, `ALTER TABLE`, `CREATE INDEX`, extension creation and `createTableIfMissing` behavior
- reconcile those operations with formal migration ownership

## Structural concentration risks

The following central files are known concentration points:

- `server/routes.ts`
- `server/storage.ts`
- `shared/schema.ts`
- `client/src/App.tsx`

This is not automatically a defect. It is a change-risk indicator requiring dependency mapping and tests before broad decomposition.

## Inventory gaps blocking Wave 0 closure

- Complete server route list with middleware and handler ownership
- Complete client route/screen list
- Complete table/index/constraint list
- Complete AI provider call-site list
- Complete privileged-action authorization matrix
- Complete automatic program-change register
- Complete test and workflow inventory
- Complete offline queue/synchronization inventory
- Complete feature-flag and legacy-route inventory
