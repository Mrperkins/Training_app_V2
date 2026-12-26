# VOLT on Google Cloud

Everything in this directory deploys VOLT to Google Cloud Platform. It is
the single source of truth for the production architecture: container
build, infra-as-code, CI/CD, and operational runbooks.

This directory was produced by task #439 ("Prep the app for Google Cloud").
No GCP project has been created yet — these files are the *plan*. The
actual cutover is a separate manual launch task; follow `RUNBOOK.md` when
you're ready.

## Architecture at a glance

```
                       +---------------------+
   user → HTTPS  →     |   Cloud Run         |   stateless container, scales 1..N
                       |   (volt-app)        |   listens on $PORT (8080)
                       +----------+----------+
                                  |
                  VPC connector (private egress only)
                                  |
        +-------------------------+-------------------------+
        |                         |                         |
        v                         v                         v
+---------------+        +-----------------+        +----------------+
| Cloud SQL     |        | Secret Manager  |        | Cloud Storage  |
| Postgres 16   |        | DATABASE_URL,   |        | volt-uploads/  |
| private IP +  |        | STRIPE, OPENAI, |        | (private,      |
| /cloudsql sock|        | ANTHROPIC, ...  |        |  signed URLs)  |
+---------------+        +-----------------+        +----------------+

       Artifact Registry  ←  Cloud Build  ←  GitHub push to main
       (volt-images repo)     (cloudbuild.yaml)
```

## Pieces

| Piece | File | What it does |
|---|---|---|
| Container image | `Dockerfile` (+ `.dockerignore` at repo root) | Multi-stage build → slim runtime, non-root, listens on `$PORT`. |
| CI/CD pipeline | `cloudbuild.yaml` | Build → push → `drizzle-kit push` → deploy no-traffic revision → smoke test → promote. |
| Infra-as-code | `terraform/` | Cloud Run, Cloud SQL, Artifact Registry, Secret Manager, GCS bucket, VPC connector, IAM. |
| First deploy guide | `RUNBOOK.md` | Step-by-step from "no GCP project" to "DNS cut over". |
| DB migration plan | `MIGRATION.md` | Move existing Postgres data from Neon/Replit to Cloud SQL. |
| Decisions log | `GCP_DECISIONS.md` | Why each option was picked. Read this before changing terraform. |

## How the pieces fit

1. **A push to `main` triggers Cloud Build.** It builds the image with the
   `Dockerfile`, pushes to Artifact Registry, runs `drizzle-kit push`
   against Cloud SQL via the Cloud SQL Auth Proxy, then deploys a new
   Cloud Run revision with `--no-traffic`.
2. **Cloud Build smoke-tests the new revision** by hitting `/healthz`. If
   200, traffic is shifted to 100%. If not, the previous revision keeps
   serving.
3. **Cloud Run reads secrets from Secret Manager at boot.** Terraform
   declares the secret resources but never the values — the operator
   uploads values manually with `gcloud secrets versions add`.
4. **App talks to Cloud SQL via the unix socket** mounted at
   `/cloudsql/<INSTANCE_CONNECTION_NAME>`. The DATABASE_URL secret is
   built by terraform to point at that socket; `server/db.ts` switches
   to the socket transparently when `CLOUD_SQL_INSTANCE_CONNECTION_NAME`
   is set in the env.
5. **User uploads land in the GCS bucket** when `OBJECT_STORAGE_DRIVER=gcs`.
   The bucket is private — the app mints signed URLs on demand
   (`getSignedReadUrl` in `server/object-storage.ts`).
6. **Background timers and webhooks are still inside the Cloud Run
   container.** From launch on, `min-instances=1` keeps one instance always-warm so the
   schedulers in `server/index.ts` (alert engine, readiness, dunning,
   etc) actually run on the cadence they advertise. If we ever need to
   move them off the request path, Cloud Scheduler can hit a dedicated
   `/cron/<name>` endpoint instead.

## Scope of upload backend changes

`server/object-storage.ts` is the abstraction every upload path should
eventually use. `@google-cloud/storage` is in dependencies and prod
runs with `OBJECT_STORAGE_DRIVER=gcs` (set by `cloudbuild.yaml`), so
the bucket is the active write target for any code path that calls
`putObject()`.

As of this task, the abstraction is wired into the **lab report**
upload + read endpoints (`/api/lab-reports`, `/api/coach/clients/:clientId/lab-reports`)
end-to-end — uploads land in the bucket, reads mint signed URLs via
`resolveReadUrl()`. The other multer-backed endpoints (coach credential
attachments, coach imports, dietitian attachments, future progress
photos) still write data URIs directly into Postgres; they're harmless
under the gcs driver because they never call `putObject()`. Migrating
them is follow-up #448.

Local dev defaults to `OBJECT_STORAGE_DRIVER=data-url` (set nothing or
set it explicitly), so behavior on `npm run dev` is unchanged.

## What this does NOT do

- It does not create the GCP project, run terraform, or upload secrets —
  those are manual steps in `RUNBOOK.md`.
- It does not migrate to GKE, App Engine, or Firebase.
- It does not change behavior in local dev. `npm run dev` still runs
  exactly as before; none of the GCP env vars are required for local.
- It does not buy a domain or change DNS.
- It does not flip uploads to GCS — see "Scope of upload backend
  changes" above.

## Local sanity check

```bash
# Build + run the production image locally against the dev database
docker build -f deploy/gcp/Dockerfile -t volt-local .
docker run --rm -p 8080:8080 \
  -e DATABASE_URL="$DATABASE_URL" \
  -e SESSION_SECRET="dev-only-32-char-secret-aaaaaaaa" \
  -e NODE_ENV=production \
  volt-local

# In another shell:
curl localhost:8080/healthz   # → {"ok":true}
curl localhost:8080/readyz    # → {"ok":true} once the pool warms
```
