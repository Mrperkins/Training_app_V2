# VOLT — 60-Day Manual Launch Checklist

> **Audience:** you, the founder. Written assuming you are not a developer.
> **Goal:** take VOLT from "works on Replit" to "live on your own domain on Google Cloud" in 60 days.
> **How to use:** work through the weeks in order. Tick the boxes as you go. If a step needs help from a developer or a lawyer, it is marked **[need a pro]**.
>
> Companion documents (produced by the GCP migration task — see them for technical detail you can hand to a developer):
> - `deploy/gcp/RUNBOOK.md` — what to do when something breaks in production.
> - `deploy/gcp/MIGRATION.md` — the database / data migration plan.
> - `deploy/gcp/README.md` and `deploy/gcp/GCP_DECISIONS.md` — overview of the deploy infra and the reasoning behind it.
> - `deploy/gcp/terraform/variables.tf` and `deploy/gcp/cloudbuild.yaml` — the source of truth for resource names and Secret Manager IDs. **If anything below disagrees with these files, the files win — they are what actually runs in production.**
> - `AUDIT_REPORT.md` — the security & code audit findings that must be fixed before launch.
> - `LAUNCH_RISKS.md` — top 10 risks for launch with a one-line mitigation each.
>
> **Glossary** (terms used below):
> - **GCP** — Google Cloud Platform. Where the app will run.
> - **Cloud Run** — Google's service for running web apps. This is what serves volt.app.
> - **Cloud SQL** — Google's hosted PostgreSQL database.
> - **Secret Manager** — Google's vault for passwords and API keys.
> - **Artifact Registry** — Google's storage for the built app image.
> - **Terraform** — a script that creates all the cloud resources at once.
> - **DNS** — the system that points your domain at the server.
> - **DMARC / SPF / DKIM** — three email settings that stop spammers from impersonating you.
> - **DPA** — Data Processing Agreement. Required by GDPR for every vendor handling user data.
> - **HIPAA** — US health-data law. May apply because VOLT stores health metrics.
> - **GDPR** — EU privacy law. Applies if any EU user signs up.

---

## Critical path (the absolute minimum)

If you read nothing else, do these. Everything else in this document either supports one of these or hardens the launch:

1. **Week 1** — buy the domain, create the GCP account (and accept billing), submit Stripe live-mode verification, submit the WHOOP and Garmin developer applications, brief a lawyer on privacy/ToS.
2. **Week 2** — close every Critical-severity item in `AUDIT_REPORT.md`; verify your domain in Resend so welcome emails work; sign DPAs.
3. **Week 3** — run terraform; get `https://staging.volt.app` serving the app over HTTPS; push every Secret Manager value listed in the table below.
4. **Week 5** — do at least one full data-migration dry run against staging.
5. **Week 6** — personally walk through every athlete and coach flow on staging.
6. **Week 7** — soft launch on production with 10–25 friendly users using **Stripe live keys**.
7. **Week 8 / launch day** — execute the day-of-launch runbook; monitor for the first seven days using the table at the bottom.

If any of those seven slip, the launch slips. Everything else is a nice-to-have.

> **Note on optional integrations:** WHOOP, Garmin, Twilio (SMS), RapidAPI (ExerciseDB GIFs), and wger (exercise catalog) are all **opt-in**. Skip any of them if you don't want that feature at launch — the app boots and the rest of the product works without them. Anything labeled "optional" in the secrets table or in the accounts list falls into this bucket.
>
> **Note on opinion vs requirement:** specific numbers in this document (quotas, thresholds, insurance price ranges, exact launch hour) are reasonable defaults, not hard constraints from the codebase. Treat them as starting points and adjust to your situation.
>
> **Note on legal content:** the legal/compliance items are an *execution checklist*, not legal advice. A qualified lawyer must sign off on the actual policy text and on whether HIPAA/GDPR apply.

---

## Timeline at a glance

| Week | Theme | Done by end of week |
|------|-------|---------------------|
| 1 | Accounts & legal foundations | Every account exists. Domain purchased. Lawyer briefed. |
| 2 | Audit fixes & business setup | Critical audit items closed. Business entity & insurance sorted. |
| 3 | GCP staging stood up | Staging URL responds. Staging DB has dummy data. |
| 4 | Integrations connected to staging | Stripe test mode, AI, email, SMS, wearables all work in staging. |
| 5 | Data migration dry run | Production data copied to staging twice without errors. |
| 6 | End-to-end testing | You personally walk through every flow on staging. Bugs filed and closed. |
| 7 | Soft launch | 10–25 friendly users on the real production stack. Daily monitoring. |
| 8 | Public launch | Open signup. Monitor first 7 days closely. |

---

## Week 1 — Accounts & legal foundations

### Accounts to create

For each: open the link, sign up with the **business** email (not your personal one), enable two-factor auth, and write the login into your password manager.

- [ ] **Google Cloud Platform** — https://console.cloud.google.com — sign up, accept billing terms, add a credit card. **Business verification can take 24–72h** if Google asks for it.
- [ ] **Domain registrar** — pick one (Cloudflare Registrar, Namecheap, or Google Domains successor Squarespace). Buy `volt.app` (or your chosen domain) and any common typos. **[need a pro?]** No — you can do this yourself.
- [ ] **Google Workspace** — https://workspace.google.com — gets you `you@volt.app` email. Required before you can set up DMARC/SPF/DKIM and before Stripe will trust your business.
- [ ] **Stripe** — https://dashboard.stripe.com — sign up, request **live mode** activation. **Stripe will ask for tax ID, bank account, and identity docs. Allow 3–7 business days.**
- [ ] **Anthropic** — https://console.anthropic.com — sign up, add billing, request a usage tier increase if you expect >$1k/month.
- [ ] **OpenAI** — https://platform.openai.com — sign up, add billing, set a monthly hard limit so a runaway bug can't drain your card.
- [ ] **Resend** (transactional email) — https://resend.com — sign up, verify your domain (this is what unlocks DKIM).
- [ ] **Twilio** (SMS, optional but used for session reminders) — https://twilio.com — sign up, buy a phone number, complete A2P 10DLC registration. **Allow 1–3 weeks for US SMS approval.**
- [ ] **WHOOP developer program** — https://developer.whoop.com — apply for production OAuth credentials. **Approval takes 1–4 weeks; do this in week 1.**
- [ ] **Garmin Connect Developer Program** — https://developer.garmin.com — apply for production credentials. **Same 1–4 week approval window.**
- [ ] **Apple Developer Program** ($99/yr) — only if you plan to ship a native iOS app or use Apple Push Notifications. Skip for a web-only launch.
- [ ] **Google Play Console** ($25 one-time) — only if you plan to ship a native Android app. Skip for a web-only launch.
- [ ] **Sentry** or equivalent error tracker — https://sentry.io — free tier is fine for launch.
- [ ] **UptimeRobot** or equivalent uptime monitor — https://uptimerobot.com — free tier is fine.

### Legal foundations

- [ ] **[need a pro — lawyer]** Engage a lawyer who knows SaaS + health data. Ask them for:
  - Privacy Policy
  - Terms of Service
  - Cookie Banner copy
  - Data Processing Addendum template (you'll give this to enterprise customers)
  - Opinion: does VOLT need to be HIPAA-compliant given how it's positioned?
- [ ] **[need a pro — accountant]** Confirm your business entity is set up (LLC, Inc., Ltd., depending on country). If not, start the paperwork now — it can take 2–4 weeks.
- [ ] Decide your privacy posture in writing (one paragraph each):
  - Where user data is stored (Google Cloud, region X).
  - How long you keep data after account deletion.
  - Which third parties see user data (Stripe, Anthropic, OpenAI, Resend, Twilio, WHOOP, Garmin).
- [ ] Sign **Data Processing Agreements** (DPAs) with every AI/data vendor. Each provider's dashboard has a "Sign DPA" link, usually under Settings → Legal:
  - [ ] Anthropic DPA
  - [ ] OpenAI DPA (also sign their Zero Data Retention addendum if you handle health data)
  - [ ] Stripe DPA
  - [ ] Resend DPA
  - [ ] Twilio DPA
  - [ ] Google Cloud DPA (auto-included for paid accounts but verify)

---

## Week 2 — Audit fixes & business setup

- [ ] Read `AUDIT_REPORT.md` end to end. For every item marked **Critical** or **High**, decide: fix now, or accept the risk in writing.
- [ ] Hand the audit fixes to a developer (or the agent) and track them to closure. **Do not move to week 3 until critical items are resolved.**
- [ ] **[need a pro — insurance broker]** Get a quote for: general liability + professional liability + cyber liability. Health-data startups should expect cyber liability premiums in the $1.5k–5k/yr range.
- [ ] Open a dedicated business bank account if you haven't. Stripe payouts must land here, not your personal account.
- [ ] Set up your business email properly:
  - [ ] In your domain registrar's DNS panel, add the **MX records** Google Workspace gives you.
  - [ ] Add the **SPF** TXT record: `v=spf1 include:_spf.google.com include:resend.com ~all`
  - [ ] Add the **DKIM** record Resend shows you under "Verify domain".
  - [ ] Add the **DMARC** TXT record at `_dmarc.<yourdomain>`: `v=DMARC1; p=quarantine; rua=mailto:postmaster@<yourdomain>`
  - [ ] Wait 24h, then test at https://www.mail-tester.com (target: 9/10 or higher).

---

## Week 3 — GCP staging stood up

This is the most technical week. If you are not comfortable on a command line, sit with a developer for these steps. The companion `deploy/gcp/RUNBOOK.md` has the exact commands.

### One-time GCP setup (do once, ever)

- [ ] In the GCP Console, **create two projects**. Project IDs are globally unique across all of Google Cloud, so pick suffixed IDs (e.g. `volt-prod-7421` and `volt-staging-7421` — use any short suffix). You can set the human-readable display names to `VOLT Prod` / `VOLT Staging`. Write both project IDs into your password manager — they go into terraform's `project_id` variable.
- [ ] **Link a billing account** to both projects. (Billing → Link a billing account.)
- [ ] **Enable APIs** (APIs & Services → Enable APIs). Enable, in this order:
  - Cloud Run, Cloud SQL Admin, Artifact Registry, Cloud Build, Secret Manager, Compute Engine, Cloud DNS, Certificate Manager, Cloud Logging, Cloud Monitoring.
- [ ] **Request quota increases** if you expect more than 100 concurrent users at launch:
  - Cloud Run → max instances per region (default 100, request 300).
  - Cloud SQL → max connections (default 100, request 200 if you go bigger than the terraform default `db-custom-2-7680` ≈ 2 vCPU / 7.5 GB).
  - These take 1–2 business days. **Do them now, not the week of launch.**
- [ ] **Create the Artifact Registry repo** named `volt-images` in your chosen region (e.g. `us-central1`). This name must match `ar_repo_name` in `deploy/gcp/terraform/variables.tf` and `_AR_REPO` in `deploy/gcp/cloudbuild.yaml` — don't rename it.
- [ ] **Run terraform** from `deploy/gcp/terraform/` (see `deploy/gcp/RUNBOOK.md` for the exact commands). This creates Cloud SQL, the Cloud Run service (`volt-app`), the load balancer, and the GCS uploads bucket.

### Push secrets into Secret Manager

For each secret below: open the source dashboard, copy the value, then in GCP go to **Security → Secret Manager → Create secret**, name it **exactly** as shown in the first column, paste the value, and grant the Cloud Run service account access.

> **Source of truth:** the secret IDs below match the `secret_names` list in `deploy/gcp/terraform/variables.tf`. Do not invent or rename them — terraform creates the secrets with these exact IDs and Cloud Run mounts them by ID. If you rename one here, the deploy will fail at boot with a "secret not found" error.

| Secret ID in Secret Manager | Required? | Where to get the value |
|------|-----------|--------|
| `DATABASE_URL` | required | **Auto-created by terraform** when Cloud SQL is provisioned (see `deploy/gcp/terraform/modules/secrets/main.tf`). You don't paste this one yourself — terraform writes it. Format: `postgresql://volt_app:<password>@/volt?host=/cloudsql/<connection-name>` |
| `SESSION_SECRET` | required | Generate a random 64-char string: `openssl rand -hex 32` |
| `MAGIC_LINK_SECRET` | required | Generate another: `openssl rand -hex 32` |
| `STRIPE_SECRET_KEY` | required for billing | Stripe → Developers → API keys → **Reveal live key** (starts `sk_live_...`) |
| `STRIPE_WEBHOOK_SECRET` | required for billing | Stripe → Developers → Webhooks → click your endpoint → **Reveal signing secret** (starts `whsec_...`) |
| `OPENAI_API_KEY` | required for AI | OpenAI → Settings → API keys → Create new. (At runtime Cloud Run maps this to the `AI_INTEGRATIONS_OPENAI_API_KEY` env var the app reads — you only manage the Secret Manager ID.) |
| `ANTHROPIC_API_KEY` | required for AI | Anthropic → Settings → API keys → Create new. (Mapped to `AI_INTEGRATIONS_ANTHROPIC_API_KEY` at runtime, same pattern as above.) |
| `RESEND_API_KEY` | required for email | Resend → API keys → Create. Domain must be verified first (see Week 2). |
| `TWILIO_ACCOUNT_SID` | required for SMS | Twilio Console homepage |
| `TWILIO_AUTH_TOKEN` | required for SMS | Twilio Console homepage (next to the SID) |
| `GOOGLE_CLIENT_ID` | required for Google sign-in | GCP → APIs & Services → Credentials → OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | required for Google sign-in | Same OAuth client. **Add both `https://staging.volt.app/api/auth/google/callback` and `https://volt.app/api/auth/google/callback` as authorized redirect URIs** (the path is `/api/auth/google/callback` — verified against `server/replit_integrations/auth/replitAuth.ts`). Forgetting the `/api/` prefix is the #1 way to break Google sign-in at launch. |
| `WHOOP_CLIENT_ID` | required if Whoop sync is on | WHOOP developer dashboard once they approve you |
| `WHOOP_CLIENT_SECRET` | required if Whoop sync is on | WHOOP developer dashboard, same OAuth app as the client ID. The server-side token exchange (`server/wearables-service.ts`) refuses to mark Whoop "configured" unless **both** the ID and the secret are present, so creating one without the other silently disables Whoop. Add this name to `secret_names` in `deploy/gcp/terraform/variables.tf` if you need Whoop sync at launch. |
| `GARMIN_CLIENT_ID` | required if Garmin sync is on | Garmin developer dashboard once they approve you |
| `GARMIN_CLIENT_SECRET` | required if Garmin sync is on | Garmin developer dashboard, same OAuth app as the client ID. Same "ID + secret both required" rule as Whoop above. Add this name to `secret_names` in `deploy/gcp/terraform/variables.tf` if you need Garmin sync at launch. |
| `OURA_CLIENT_ID` | required if Oura sync is on | Oura Cloud developer portal — https://cloud.ouraring.com/oauth/applications — create an application, set the redirect URI to `https://volt.app/api/wearables/oura/callback` (and the staging equivalent), and copy the client ID. Free, self-serve, usually instant — no partner approval window like Whoop / Garmin. |
| `OURA_CLIENT_SECRET` | required if Oura sync is on | Same Oura application as the client ID. Same "ID + secret both required" rule as Whoop / Garmin — the server marks Oura "configured" only when both are present. |
| `WITHINGS_CLIENT_ID` | required if Withings sync is on | Withings developer portal — https://developer.withings.com — create a public-cloud application, set the redirect URI to `https://volt.app/api/wearables/withings/callback` (and the staging equivalent), and copy the client ID. Free, self-serve, usually approved within a day. Withings provides the weight / body-fat / lean mass / fat mass / blood-pressure feed that the body-comp page reads, plus nightly total sleep into biometrics. |
| `WITHINGS_CLIENT_SECRET` | required if Withings sync is on | Same Withings application as the client ID. Same "ID + secret both required" rule — `server/wearables-service.ts` marks Withings "configured" only when both are present. |
| `STRAVA_CLIENT_ID` | required if Strava sync is on | Strava developer portal — https://developers.strava.com — create an API application, set the Authorization Callback Domain to `volt.app` (and `staging.volt.app`), copy the Client ID. Free, instant, no approval window. Strava activities land in the activity feed as freeform workout logs (one row per ride / run / swim, deduped by activity ID). |
| `STRAVA_CLIENT_SECRET` | required if Strava sync is on | Same Strava application as the client ID. Same "ID + secret both required" rule. |
| `FITBIT_CLIENT_ID` | required if Fitbit sync is on | Fitbit developer portal — https://dev.fitbit.com — register a "Server" application type with redirect URI `https://volt.app/api/wearables/fitbit/callback` (and staging equivalent). Free, self-serve, instant. Fitbit provides per-day steps, resting heart rate, HRV (RMSSD on Charge 5+ / Sense / Versa 3+), and nightly sleep + stage breakdown. Premium-only fields (SpO2, skin temp) are intentionally not requested. |
| `FITBIT_CLIENT_SECRET` | required if Fitbit sync is on | Same Fitbit application as the client ID. Same "ID + secret both required" rule. The Fitbit token endpoint requires Basic auth (handled inside `server/wearables-service.ts`), so leaving the secret blank breaks the OAuth callback. |
| `AFFILIATE_TAX_ENCRYPTION_KEY` | required if affiliate program is on | Generate: `openssl rand -hex 32` (must be ≥32 hex chars) |
| `RAPIDAPI_KEY` | optional | RapidAPI dashboard. Enables the ExerciseDB GIF backfill — without it the catalog falls back to the static placeholder. |
| `WGER_API_KEY` | optional | wger.de account → API key. Enables the wger exercise-catalog matcher. Skip if you don't import wger data. |

**Terraform creates an empty secret container for every ID in `secret_names` — you must paste the value into each one** before the deploy will succeed (except `DATABASE_URL`, which terraform also fills in). Use `gcloud secrets versions add <ID> --data-file=-` (see `deploy/gcp/RUNBOOK.md` for the exact one-liner).

**If you add a brand-new secret** (e.g. `WHOOP_CLIENT_SECRET`, `GARMIN_CLIENT_SECRET`) that wasn't in the original `secret_names` list, you must do **three** things — creating the Secret Manager entry alone is not enough:
1. Add the ID to `secret_names` in `deploy/gcp/terraform/variables.tf` and re-apply terraform so the secret container exists.
2. Wire it into the live deploy pipeline by appending it to the `--update-secrets=...` flag in the `deploy` step of `deploy/gcp/cloudbuild.yaml`. That flag is what tells Cloud Run to inject the secret as an env var on every new revision — if it's not listed there, the running container will never see it. (For the very first terraform-managed revision, the equivalent wiring lives in `deploy/gcp/terraform/modules/cloudrun/main.tf`, but day-to-day deploys go through Cloud Build.)
3. Push a value with `gcloud secrets versions add <ID> --data-file=-`.
A common silent-failure pattern is doing only step 3 — the dashboard shows the secret exists, but Cloud Run never injects it and the integration just stays "not configured."

**Final verification step before launch:** open `deploy/gcp/cloudbuild.yaml` and find the `--update-secrets=...` flag in the `deploy` step — that comma-separated list is the **exact set of secrets the running container will see**. Every ID in that list must have a value in Secret Manager, or the deploy will fail at boot. Optional secrets that aren't in the `--update-secrets` flag (e.g. wearables IDs, RapidAPI, wger) only need a value if you also added them to that flag; otherwise the related feature simply stays "not configured" and the app still boots.

Non-secret config (set as plain Cloud Run env vars, not in Secret Manager — examples only; the actual values come from terraform outputs and Cloud Build substitutions, **don't hardcode**):
`NODE_ENV=production`, `APP_URL=https://staging.volt.app` (week 3) and `https://volt.app` (week 8), `OBJECT_STORAGE_DRIVER=gcs`, `GCS_BUCKET=<your-bucket-name>` (you set the actual name via the `uploads_bucket_name` terraform variable; the Cloud Build substitution is `_GCS_BUCKET`), `CLOUD_SQL_INSTANCE_CONNECTION_NAME=<project>:<region>:<instance>` (read this from the terraform output after apply; the Cloud Build substitution is `_CLOUD_SQL_INSTANCE`).

### First deploy to staging

- [ ] Trigger the first build (Cloud Build → Triggers → Run, or `gcloud run deploy` — see `deploy/gcp/RUNBOOK.md`).
- [ ] Wait for green build. Open the Cloud Run URL Google gives you (looks like `https://volt-xxxx-uc.a.run.app`).
- [ ] Confirm `/healthz` returns `{"ok":true}`. If it doesn't, check Cloud Run logs and fix before continuing.

### Point a staging subdomain at it

- [ ] In Cloud Run → **Manage Custom Domains** → Add Mapping, map `staging.volt.app` to the service. Cloud Run will then show you the **exact DNS records** (typically a set of A/AAAA records, or a CNAME to `ghs.googlehosted.com` — never the raw `*.run.app` URL itself). Copy those records verbatim into your DNS registrar. Full step-by-step lives in `deploy/gcp/RUNBOOK.md`.
- [ ] Wait for the managed SSL cert to provision (15–60 min). The Custom Domains page shows status `ACTIVE` when ready.
- [ ] Open `https://staging.volt.app` in a browser. You should see the VOLT login page over HTTPS.

---

## Week 4 — Integrations connected to staging

For each integration below, switch the staging environment to use the real (test-mode) credentials and verify a single end-to-end flow.

- [ ] **Stripe test mode** — use the test secret key in staging. Run a $0.50 test purchase using card `4242 4242 4242 4242`. Verify the webhook fires (Stripe → Developers → Webhooks → Recent deliveries shows a 200).
- [ ] **OpenAI** — trigger one AI feature in staging (e.g. AI form check). Verify the call shows up in the OpenAI dashboard.
- [ ] **Anthropic** — same for any Claude-powered feature. Confirm usage shows up.
- [ ] **Resend email** — sign up a new test user on staging, confirm the welcome email arrives. Check the SPF/DKIM/DMARC pass at https://www.mail-tester.com.
- [ ] **Twilio SMS** — schedule a test session that triggers a reminder SMS. Confirm delivery.
- [ ] **WHOOP** — connect your own WHOOP account to a staging test user, confirm sleep + recovery data syncs.
- [ ] **Garmin** — same.
- [ ] **Google sign-in** — log in with Google on staging. Confirm a user row is created.
- [ ] **Object storage (GCS)** — upload a progress photo on staging. Confirm the file appears in the GCS bucket and is served back.

---

## Week 5 — Data migration dry run

If you have existing users on Replit, you need to move their data. If not, skip to "End-to-end testing" in week 6.

- [ ] Read `deploy/gcp/MIGRATION.md` carefully.
- [ ] Take a backup of the current Replit Postgres database. Save it to two places (your laptop + a Google Drive folder).
- [ ] Run the migration script against **staging**. Time how long it takes — this is your launch-day downtime estimate.
- [ ] Spot-check 10 random user accounts in staging: do their workouts, programs, and Stripe IDs all look correct?
- [ ] Run the migration **a second time** end-to-end. The second run is the one that matters — the first one is always rough.
- [ ] Write a one-page "migration day" timeline: when you'll put the app in maintenance mode, when you'll start the dump, when you'll switch DNS.

---

## Week 6 — Personally test every flow on staging

You are the QA team. Open `https://staging.volt.app` and walk through each of these. Mark a flow ✅ only when it works without you needing to refresh, restart, or look at logs.

### Athlete flows
- [ ] Sign up as a new athlete (email + password).
- [ ] Sign up as a new athlete (Google).
- [ ] Complete the onboarding wizard (goals, equipment, PAR-Q+).
- [ ] Get assigned a program; view today's workout.
- [ ] Start a workout, log a few sets, finish it.
- [ ] Run an AI form check on a video.
- [ ] Log a meal; verify macros update.
- [ ] Trigger the readiness check (sleep / soreness / stress).
- [ ] Connect WHOOP, see HRV come through.
- [ ] Buy the lifetime upgrade with a Stripe test card.
- [ ] Cancel the subscription; verify the retention coupon flow.
- [ ] Delete the account; verify data is removed.

### Coach flows
- [ ] Sign up as a coach.
- [ ] Complete coach onboarding.
- [ ] Invite an athlete; the invite email arrives.
- [ ] Approve the athlete; see them on the roster.
- [ ] See the AI Daily Briefing.
- [ ] Approve a progression suggestion.
- [ ] Resolve a coach alert.
- [ ] View coach billing; verify pooled AI cap math is right.

### System flows
- [ ] Background schedulers fire (check Cloud Run logs for `[scheduler]` lines after 24h).
- [ ] Stripe webhook for a renewal succeeds.
- [ ] Hourly cron-style jobs (alerts, dunning, wearables polling) leave audit trails in the right tables.

### Performance & resilience
- [ ] Force-kill the Cloud Run revision; confirm the next request triggers a healthy cold start in <5s.
- [ ] Restore the Cloud SQL backup into a throwaway instance to confirm backups are real and restorable.

---

## Week 7 — Soft launch (10–25 friendly users)

- [ ] Cut the soft-launch group over to the **production** environment (`https://volt.app`) with **Stripe live keys** — staging keeps Stripe **test keys** so you can keep using it for QA without polluting real charges. Only invite a small group (friends, family, beta testers).
- [ ] Send each tester a one-page intro: how to sign up, what to test, how to report bugs.
- [ ] Set Sentry to email you on every error.
- [ ] Each evening, check: error count, signup count, Stripe charges, support inbox.
- [ ] At end of week, decide: green-light public launch, or extend soft launch by another week.

---

## Week 8 — Public launch + monitoring

This week is the actual launch and the first seven days after it. Treat it as a single block — the day-of-launch runbook below is the centerpiece, and the first-week monitoring table is what you'll be living in for the rest of the week.

- [ ] **Mon** — final pre-flight: review every soft-launch bug; confirm all critical-severity items are closed.
- [ ] **Mon** — lower the apex DNS TTL on `volt.app` to 60 seconds so the launch-day cutover propagates fast.
- [ ] **Mon** — drop a "we're launching Tue/Wed at 10am" note to your mailing list, beta testers, and anywhere you'll announce.
- [ ] **Tue or Wed morning** — execute the **Day-of-launch runbook** below, step by step. Don't skip the rollback-trigger review.
- [ ] **Wed–Fri** — work the **First-week-after-launch checklist** every day: error rate, uptime, signups, Stripe disputes, payment failures, server cost, support inbox, Cloud SQL CPU, AI provider spend.
- [ ] **Fri** — write a one-paragraph "how launch went" note in `replit.md` for future-you and any future hires.
- [ ] **Sat–Sun** — keep the on-call pager nearby but rest. If you can't rest, you didn't recruit a helper in week 7 — fix that next week.
- [ ] End of week 8 — retrospective: what broke, what surprised you, what to change before week 9.

---

## Day-of-launch runbook

Pick a **low-traffic day** (Tuesday or Wednesday morning is ideal — never Friday afternoon).

1. **T-24h**: post a "we're launching tomorrow at 10am" note to your mailing list and any social channels.
2. **T-2h**: take a fresh Cloud SQL backup. Copy it locally.
3. **T-1h**: silence non-critical alerts so your phone isn't on fire from noise.
4. **T-30m**: do one final deploy of the latest known-good build to production.
5. **T-15m**: open these tabs and keep them open all day:
   - Cloud Run logs (filter: severity ≥ ERROR)
   - Stripe → Recent payments
   - Sentry → Issues
   - UptimeRobot → status page
   - Your support inbox (or `support@volt.app`)
   - Cloud Monitoring → CPU, memory, request rate, p95 latency
6. **T-0**: switch the apex DNS record (`volt.app`) from the old host to the new Cloud Run load balancer IP. **Lower the TTL to 60 seconds the day before so this propagates fast.**
7. **T+15m**: do the smoke test yourself: sign up a brand-new account, log a workout, buy something with a real card, confirm the email arrives.
8. **T+1h**: post the launch announcement publicly.
9. **T+4h**: first review checkpoint. Compare error rate vs soft-launch baseline. If error rate is >2× baseline → roll back (see below).
10. **End of day**: write a one-paragraph "how launch went" note in `replit.md` for future-you.

### Rollback trigger

Roll back if **any** of these happen:
- p95 latency > 3 seconds for 10 consecutive minutes.
- Error rate > 5% of requests.
- Stripe webhook failure rate > 5%.
- Login is broken for more than 5 minutes.
- Database connection pool exhausted.

**How to roll back:** in Cloud Run, "Manage traffic" → send 100% of traffic to the previous revision. This takes ~30 seconds. If the database itself is the problem, restore the T-2h backup (see `deploy/gcp/RUNBOOK.md`).

---

## First-week-after-launch checklist

Do these every day for the first 7 days. Cut to weekly after that.

| What | How often | Where to look | Action threshold |
|------|-----------|---------------|------------------|
| Error rate | every 4h day 1–3, then 2× daily | Sentry | >50 new errors/day → investigate |
| Uptime | continuous | UptimeRobot (it'll text you) | any downtime → check Cloud Run |
| New signups | daily | your own admin or DB query | flat = marketing problem; spiking = capacity check |
| Stripe disputes / refunds | daily | Stripe → Disputes | any dispute → respond within 48h |
| Stripe payment failures | daily | Stripe → Payments → failed | >5% failure rate → check webhooks |
| Server cost | daily for week 1, then weekly | GCP → Billing | set a budget alert at 1.5× your forecast |
| Support inbox | 2× daily | `support@volt.app` | reply within 24h or you'll lose them |
| Cloud SQL CPU | daily | Cloud Monitoring | sustained >70% → bump instance size |
| AI provider spend | daily | OpenAI + Anthropic dashboards | spike → check for runaway loop |

---

## Final sanity questions before you flip the switch

- [ ] Can you, with no notice, restore the database from a backup?
- [ ] Do you know exactly who to call if Cloud Run goes down at 2am?
- [ ] Is there a public status page (or at least a Twitter you'll post to) so users know when something's broken?
- [ ] Have you signed every DPA?
- [ ] Have you slept in the last 24 hours? **If no, delay the launch by a day.**

---

*Companion documents: `LAUNCH_RISKS.md` · `deploy/gcp/RUNBOOK.md` · `deploy/gcp/MIGRATION.md` · `AUDIT_REPORT.md`*
