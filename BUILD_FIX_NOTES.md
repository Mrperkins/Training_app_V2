# Build fix notes — VOLT (volt-fitness-ai)

_Handed off 2026-07-05. Everything here was verified against your real Cloud Build logs and the live service, not guessed._

## Bottom line
Cloud Build is green again and the latest build is promoted to 100% traffic.
Live: https://volt-app-ts33z325qa-uc.a.run.app (`/readyz` and `/` both return 200).

## What was breaking it (both fixed, on `main`)

1. **Wrong secret name in the deploy.** The pipeline referenced a Secret Manager
   secret called `DATABASE_URL`, but your secrets are all prefixed `SM_`. The real
   one is `SM_DATABASE_URL`. Builds failed with "Secret DATABASE_URL not found."
   Fixed in commit `d9b5e76` (`cloudbuild.yaml`).

2. **Smoke test hit a path Google intercepts.** The post-deploy health check curled
   `/healthz`. Cloud Run's frontend swallows that exact path and returns a 404 before
   it ever reaches the app, so the smoke step failed and the candidate was never
   promoted, even though the container was healthy. Switched the check to the app's
   `/readyz` alias (same DB-ping handler). Fixed in commit `cbbfee2` (`cloudbuild.yaml`).

## Also cleaned up
- Disabled a **redundant second build trigger** (`rmgpgab-volt-app-...`, the Cloud Run
  "deploy from repo" auto-trigger). It hardcoded a root `Dockerfile` when the real path
  is `deploy/gcp/Dockerfile`, so it failed on every push and cluttered your build history.
  Set to `disabled: true` (reversible from the Cloud Build triggers page). The
  `New-build` trigger (uses `cloudbuild.yaml`) is the one to keep.

## One thing worth a look (not blocking, your call)
The `migrate` step connects to the DB but drizzle-kit's schema pull prints a URL parse
error and then exits clean, which means schema migrations may be silently skipping
rather than applying. The running app connects fine over the Cloud SQL socket; it's only
drizzle-kit in CI that chokes on the URL shape. If you ever see schema drift between the
code and the live DB, this is why. To confirm/fix, check the exact format of the
`SM_DATABASE_URL` secret value (socket vs host form) against what the `migrate` step and
`drizzle.config.ts` expect. Left as-is because it doesn't block deploys and touching it
means reading prod DB creds.

## How the pipeline runs now
`cloudbuild.yaml` steps: ensure-registry → build → push → migrate → deploy (no traffic)
→ smoke (`/readyz`) → promote (100% traffic). A push to `main` triggers `New-build`.
