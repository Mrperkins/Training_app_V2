# VOLT — first-deploy runbook

Walkthrough for going from "no GCP project" to "volt.app traffic flowing
through Cloud Run". Aim for a 2–3 hour window.  Each phase has a rollback
note. Run staging first, then prod.

## Prerequisites
- `gcloud` CLI ≥ 470, authenticated as a user with project-create rights
  in your billing org.
- `terraform` ≥ 1.6.
- A Stripe account, OpenAI API key, Anthropic API key, Resend API key,
  and any wearables credentials you actually use.
- A Postgres dump of the current Neon/Replit database. See `MIGRATION.md`
  for how to take it.

## Phase 1 — Create the project and enable billing

```bash
PROJECT_ID="volt-prod-$(date +%s)"
gcloud projects create "$PROJECT_ID" --name="VOLT"
gcloud beta billing projects link "$PROJECT_ID" \
  --billing-account="$BILLING_ACCOUNT_ID"
gcloud config set project "$PROJECT_ID"
```

**Rollback:** delete the project (`gcloud projects delete $PROJECT_ID`).
Free for the first 30 days.

## Phase 2 — Enable APIs

Terraform does this for you, but do it manually first so the initial
`terraform apply` doesn't time out waiting for IAM to propagate.

```bash
gcloud services enable \
  run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
  artifactregistry.googleapis.com cloudbuild.googleapis.com \
  vpcaccess.googleapis.com compute.googleapis.com \
  servicenetworking.googleapis.com storage.googleapis.com
```

## Phase 3 — Run terraform

```bash
cd deploy/gcp/terraform
cp prod.tfvars.example prod.tfvars
# Edit prod.tfvars: set project_id, uploads_bucket_name (globally unique).
terraform init
terraform plan  -var-file=prod.tfvars
terraform apply -var-file=prod.tfvars
```

Save the outputs — you'll use them in the next phases:

```bash
terraform output -json > /tmp/tf-output.json
```

**Rollback:** `terraform destroy -var-file=prod.tfvars`. Cloud SQL has
`deletion_protection = true` — disable it manually in the console first
if you really want to nuke the DB.

## Phase 4 — Upload secrets

Terraform created the secret resources but not the values.

```bash
echo -n "sk_live_xxx"     | gcloud secrets versions add STRIPE_SECRET_KEY     --data-file=-
echo -n "whsec_xxx"       | gcloud secrets versions add STRIPE_WEBHOOK_SECRET --data-file=-
echo -n "sk-..."          | gcloud secrets versions add OPENAI_API_KEY        --data-file=-
echo -n "sk-ant-..."      | gcloud secrets versions add ANTHROPIC_API_KEY     --data-file=-
echo -n "re_..."          | gcloud secrets versions add RESEND_API_KEY        --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add SESSION_SECRET      --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add MAGIC_LINK_SECRET  --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add AFFILIATE_TAX_ENCRYPTION_KEY --data-file=-
# Optional, only if you use them:
echo -n "..."             | gcloud secrets versions add GOOGLE_CLIENT_ID      --data-file=-
echo -n "..."             | gcloud secrets versions add GOOGLE_CLIENT_SECRET  --data-file=-
echo -n "..."             | gcloud secrets versions add TWILIO_ACCOUNT_SID    --data-file=-
echo -n "..."             | gcloud secrets versions add TWILIO_AUTH_TOKEN     --data-file=-
```

DATABASE_URL was already populated by terraform (it knows the password
it generated for the Cloud SQL user).

**Rollback:** secrets keep all versions; `gcloud secrets versions destroy`
drops a bad one without losing history.

## Phase 5 — Migrate the database

Follow `MIGRATION.md` — pg_dump from Neon, restore into Cloud SQL via the
Cloud SQL Auth Proxy. Verify counts match before continuing.

**Rollback:** Cloud SQL keeps automated backups; restore from the latest
snapshot (`gcloud sql backups restore`) or repoint the app at the old
Neon URL by updating the `DATABASE_URL` secret.

## Phase 6 — Wire the Cloud Build trigger

In the Cloud Build console:

1. Connect your GitHub repo (one-time OAuth dance).
2. Create a trigger on `main` branch, build config = `deploy/gcp/cloudbuild.yaml`.
3. Set the trigger's service account to the `*-build` SA terraform created
   (`terraform output build_service_account`).
4. Substitute these values on the trigger:
   - `_REGION`              = e.g. `us-central1`
   - `_SERVICE`             = `volt-app`
   - `_AR_REPO`             = `volt-images`
   - `_CLOUD_SQL_INSTANCE`  = output of `terraform output cloud_sql_connection_name`
   - `_RUN_SERVICE_ACCOUNT` = output of `terraform output run_service_account`
   - `_VPC_CONNECTOR`       = output of `terraform output vpc_connector`
   - `_GCS_BUCKET`          = output of `terraform output uploads_bucket`
5. Push a no-op commit to `main`. The trigger should build, deploy a
   no-traffic revision, smoke-test it, and promote it to 100%.

**Rollback:** `gcloud run services update-traffic volt-app --to-revisions=<previous>=100`.

## Phase 7 — Smoke test the live URL

```bash
URL=$(gcloud run services describe volt-app --region=us-central1 --format='value(status.url)')
curl -sf "$URL/healthz"
curl -sf "$URL/readyz"
# Then click through the app: log in, log a workout, run a check-in.
```

## Phase 8 — DNS cutover

1. In Cloud Run, go to `volt-app` → Manage Custom Domains → add
   `app.volt.com` (or whichever hostname).
2. Add the CNAME / A records GCP gives you to your DNS provider.
3. Wait for the managed cert to provision (5–30 min).
4. Update Stripe webhook URL → `https://app.volt.com/api/stripe/webhook`.
5. Update Google OAuth callback URL → `https://app.volt.com/api/auth/google/callback`.

**Rollback:** point DNS back at the old host. Stripe + OAuth keep working
on the old hostname as long as the old service is still running.

## Phase 9 — Decommission the old host

Wait at least 24h. Verify Cloud SQL backups, GCS bucket lifecycle, and
the alerting webhooks are firing. Only then shut down the Neon DB and
the Replit deployment.
