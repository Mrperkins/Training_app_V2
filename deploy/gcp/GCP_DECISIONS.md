# GCP architecture decisions

Captures the decisions made while preparing task #439 — what Google Cloud
docs were consulted, what we picked, and why. Read this before changing
the terraform or the Dockerfile so you understand the constraints behind
each choice.

## Sources read

- Cloud Run — container contract (`PORT`, request lifecycle, SIGTERM
  handling), concurrency tuning, min/max instances, VPC connector
  egress, secret references, startup/liveness probes.
- Cloud SQL for Postgres — connection options (public IP, private IP,
  Cloud SQL Auth Proxy, Node.js Connector, unix socket on Cloud Run),
  high-availability vs zonal, automated backups + PITR.
- Secret Manager — Cloud Run integration (`--update-secrets`,
  `value_source.secret_key_ref` in v2), version pinning.
- Cloud Storage — uniform IAM, public-access prevention, signed URL
  generation, lifecycle rules.
- Artifact Registry — Docker repo format, regional vs multi-regional.
- Cloud Build — substitutions, `availableSecrets`, machineType, IAM
  required for Cloud Run deploys + Cloud SQL Auth Proxy connection.
- Serverless VPC Access — connector sizing, `private-ranges-only` egress
  vs `all-traffic`.

## Decision log

### Compute platform: Cloud Run (not GKE, not App Engine)
- One container, request-driven, scales to zero off-hours, scales out
  for spikes. Matches the app's load profile.
- GKE would mean we run a control plane we don't need. App Engine
  Standard would force a runtime rewrite (no `node:20-slim` parity).

### Region: us-central1 (Iowa)
- Lowest baseline price for Cloud Run + Cloud SQL.
- Closest single region to most of our current users (US east + central).
- Multi-region replication is a follow-up if we ever need it; today the
  HA pair inside `REGIONAL` Cloud SQL is enough.

### Cloud Run sizing
- **CPU 2, memory 2 GiB** — the bundled server (esbuild + drizzle + Vite
  client served as static) sits at ~250 MB resident. 2 GiB gives
  headroom for the AI Notification scheduler and the nightly
  `affiliate-payout` sweep without OOMing.
- **Concurrency 80** — Express handlers are mostly I/O bound (Postgres,
  OpenAI, Anthropic). The default 80 is a safe starting point;
  re-tune from p95 latency once we have prod traffic.
- **Until launch (Dec 2026): min 0, max 2**, to keep idle cost down. Set by
  `_MIN_INSTANCES` / `_MAX_INSTANCES` in `cloudbuild.yaml`. Set the minimum
  back to 1 at launch, for the reason below.
- **min-instances 1** — production. The schedulers in `server/index.ts`
  (alert engine, readiness, dunning, etc) are kicked off from the
  `httpServer.listen` callback and run inside the container. Scaling
  to zero would silently kill them. **Follow-up:** if we ever need to
  cut cost during off-hours, move the schedulers behind Cloud Scheduler
  → `/cron/<name>` endpoints and let Cloud Run scale to zero.
- **min-instances 0** — staging. Cost > availability for staging.
- **max-instances 10** — sane initial cap. Bump in concert with Cloud
  SQL `max_connections`.

### Cloud SQL
- **Postgres 16** — current LTS, matches the version drizzle and pg
  test against locally.
- **Tier `db-custom-2-7680` (prod) / `db-custom-1-3840` (staging)** —
  2 vCPU / 7.5 GiB is the smallest tier that gives Cloud SQL Insights
  a useful query buffer cache for the workload (lots of small selects
  per request — see `server/storage.ts`).
- **REGIONAL availability for prod** — automatic failover to the standby
  in another zone. ZONAL for staging.
- **Private IP only (`ipv4_enabled=false`)** — no public attack surface.
  Cloud Run reaches it via the unix socket exposed by the Cloud Run
  add-on, no VPC connector even strictly needed for SQL — the connector
  exists for any other private-range egress we might add later.
- **Backups: daily, 14-day retention, PITR enabled** — covers the most
  common "we just dropped a column" scenario without paying for full
  multi-region replication.

### Database connection: unix socket via `/cloudsql/...`
- Cloud Run has a built-in Cloud SQL connection that mounts the
  instance as a unix socket. No Cloud SQL Auth Proxy sidecar needed
  inside the image.
- We considered the Node.js Connector library but the unix socket is
  zero-dep, requires no IAM token caching, and works identically in
  staging and prod. The connector is a future option if we ever need
  IAM database authentication.
- `server/db.ts` switches to the socket when
  `CLOUD_SQL_INSTANCE_CONNECTION_NAME` is set; local dev is unaffected.

### Secrets: Secret Manager + `--update-secrets` mounting
- All long-lived secrets live in Secret Manager. Cloud Run injects them
  as env vars via `--update-secrets`, pinned to `:latest`. This works
  with both v1 `gcloud run deploy --update-secrets` and v2 terraform's
  `value_source.secret_key_ref`.
- Terraform creates the *secret resources* but never the *versions* —
  values are uploaded out-of-band so they never land in tfstate.
- Non-secret config (`NODE_ENV`, `CLOUD_SQL_INSTANCE_CONNECTION_NAME`,
  `GCS_BUCKET`, `OBJECT_STORAGE_DRIVER`) is set as plain env vars in
  the Cloud Run service definition.

### Object storage: Cloud Storage, private + signed URLs
- Bucket has `uniform_bucket_level_access` and
  `public_access_prevention=enforced`. No public objects.
- App writes via `server/object-storage.ts` (driver=`gcs` in prod). It
  mints signed URLs on read so the browser can fetch the bytes without
  the bucket being public.
- Lifecycle: objects auto-transition to NEARLINE after 365 days.
- Versioning enabled — accidental overwrites are recoverable.
- **Today** the app stores uploads as data URLs in Postgres (see
  `handleLabUpload` in `server/routes.ts`). The GCS path is wired up
  for the next refactor; no behavior change required for the launch.

### Artifact Registry
- Single regional Docker repo (`us-central1-docker.pkg.dev/.../volt-images`).
- Cloud Build pushes `:${SHORT_SHA}` and `:latest`. Cloud Run pins
  to the SHA to make rollbacks one-command.

### CI: Cloud Build, deploy with `--no-traffic` then promote
- Build → push → migrate → deploy candidate revision (no traffic) →
  smoke-test `/healthz` on the candidate URL → promote to 100% traffic.
- This pattern catches "the new revision can't even start" before any
  user sees a 5xx.
- `drizzle-kit push` runs in the pipeline against Cloud SQL via the
  Cloud SQL Auth Proxy. The app *also* runs idempotent
  `ADD COLUMN IF NOT EXISTS` migrations at boot (see `server/routes.ts`),
  but `drizzle-kit push` catches structural drift those don't cover.

### VPC connector
- `e2-micro`, 2–4 instances, `10.20.0.0/28`. Sized for our request
  volume — bump if we add a second high-throughput private dependency
  later.
- `private-ranges-only` egress so external API calls (Stripe, Anthropic,
  OpenAI, Resend) skip the connector and go out the public internet
  directly. Only Cloud SQL traffic uses the connector.

### Background work: stays in-process for now
- Schedulers in `server/index.ts` run inside the Cloud Run container.
  `min-instances=1` keeps one warm so they fire on cadence.
- **Follow-up trigger:** if we ever want scale-to-zero or want the
  schedulers to survive a deploy that crashes the request path, the
  next step is Cloud Scheduler → HTTP target → dedicated `/cron/<name>`
  endpoint. The endpoint is gated by an OIDC token check (Cloud
  Scheduler signs the request as itself).

### Health checks
- `/healthz` and `/readyz` — both run a bounded 1.5s `SELECT 1` against
  the pool and return `{ok:true}` (200) on success or `{ok:false, ...}`
  (503) on timeout/error. The DB ping is cheap and lets a bad pool fail
  the Cloud Build smoke test before traffic is promoted.
- The Cloud Build smoke step hits `/healthz`, so a broken DB connection
  blocks promotion.
- Cloud Run's startup probe is a TCP probe on the container port (set in
  the cloudrun terraform module) — it does not call `/healthz`, so a
  cold start with a slow DB still comes up; the smoke step is the gate.

### Terraform state and the DATABASE_URL secret version
- The cloudsql module generates the app DB password and the secrets
  module writes it as the `DATABASE_URL` Secret Manager version. That
  means the password lives in terraform state.
- **Operational requirement before prod:** point the root module at a
  remote state backend (GCS bucket with uniform access, CMEK
  encryption, and IAM restricted to the platform group). Do not run
  `terraform apply` from a laptop with local state in production.
- If we ever need to remove secret material from state entirely, the
  next step is to delete the `google_secret_manager_secret_version`
  resource and have the runbook write the version manually with
  `gcloud secrets versions add` after `terraform apply`. We chose not
  to do that today because it splits "create the DB user" and "tell
  the app the DB user's password" across two tools, which is an easy
  way to deploy a service that 500s on boot.
