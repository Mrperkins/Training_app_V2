# Founder Launch Checklist — things only you can do

The code side is done: the pipeline is hardened, auth is Google + email/password,
Stripe is wired, and the coach desktop shell shipped. Everything below happens in
consoles you own (GCP, Stripe, Google Cloud OAuth, DNS). Work top to bottom —
each section is ordered by "blocks launch" first.

## 1. Cloud Build trigger (5 min — do this first)

- GCP Console → Cloud Build → Triggers → your trigger → **Configuration**.
- Both `/cloudbuild.yaml` (root) and `/deploy/gcp/cloudbuild.yaml` are now
  identical-in-effect, so either path works — but set it to **`/cloudbuild.yaml`**
  and treat the copy under `deploy/gcp/` as documentation.
- If a build fails after this branch merges, open the failed build's log and
  paste the red step's output into a Claude session — every step now fails
  with a specific, grep-able error message instead of hanging.

## 2. Secret Manager (GCP Console → Security → Secret Manager)

Create these secrets (exact names). The deploy step auto-wires any that exist
and skips any that don't — so create what you have and re-run the build.

**Required for a working app:**

| Secret | Value |
|---|---|
| `DATABASE_URL` | Already exists (socket form: `postgresql://USER:PASS@/DB?host=/cloudsql/volt-fitness-ai:us-central1:strength-metrics-db`). The migrate step now fails loudly if this isn't socket-form. |
| `SESSION_SECRET` | Generate: `openssl rand -base64 48`. **Without it the new revision refuses readiness and will not be promoted** (by design — it previously would have 500'd every logged-in request). |

**Required for Google sign-in:**

| Secret | Value |
|---|---|
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | From Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client. **Authorized redirect URI must be exactly** `https://aithos.fit/api/auth/google/callback` (the `/api/` prefix is the #1 way this breaks). Also add the Cloud Run URL variant while DNS is settling: `https://volt-app-<hash>-uc.a.run.app/api/auth/google/callback`. |

**Required for payments (see §4):** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
plus one `STRIPE_PRICE_*` secret per tier you sell (full list in `.env.example`,
e.g. `STRIPE_PRICE_COACH_SOLO_MONTHLY`). Missing price IDs just hide that tier.

**Required for the AI coaching team:** `ANTHROPIC_API_KEY` **and**
`OPENAI_API_KEY`. The team chat, Nutritionist, Recovery Coach and daily read
run on Anthropic; the in-workout coach, post-workout debrief, AI program
builder and photo/video analysis run on OpenAI. With either missing, part of
the team replies "couldn't be reached". (The deploy aliases both to the
`AI_INTEGRATIONS_*` names some modules read.) The boot log lists both under
`[env]` so you can confirm.

**Optional but recommended:** `RESEND_API_KEY` (email — also needed for
password-reset and invite emails), `MAGIC_LINK_SECRET` (client
invites; falls back to SESSION_SECRET), `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`
(SMS), `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (web push).

After creating each secret, grant the **Cloud Run runtime service account**
`Secret Manager Secret Accessor` on it (or grant at project level once).

## 3. IAM — one common invisible failure

The **Cloud Build service account** needs `roles/cloudsql.client` to run the
migrate step's Cloud SQL proxy. If the migrate step logs
"Cloud SQL proxy never accepted connections", this is why.

## 4. Stripe (start this week — live-mode review takes 3–7 business days)

1. Complete live-mode business verification (tax ID, bank account, identity).
2. Create products/prices for the tiers you're launching; copy each price ID
   into the matching `STRIPE_PRICE_*` secret (names in `.env.example`).
3. Dashboard → Developers → Webhooks → Add endpoint:
   `https://aithos.fit/api/stripe/webhook` → copy the signing secret into
   `STRIPE_WEBHOOK_SECRET`.
4. Put the **live** `sk_live_…` key in `STRIPE_SECRET_KEY`.
5. After launch day 1: check Dashboard → Webhooks for delivery failures, and
   confirm a test subscription shows up in the app.

## 5. DNS / domain (nothing is visible until this is right)

- Confirm `aithos.fit` actually points at the `volt-app` Cloud Run service:
  GCP Console → Cloud Run → volt-app → **Domain mappings** (or your load
  balancer). If DNS still points at the old Replit host, **no green build will
  ever change what you see** — this alone can explain "I can't see my design
  overhaul".
- Quick check from any terminal: `curl -sI https://aithos.fit/readyz` — you
  want `HTTP/2 200`. If you get Replit headers or a 404, DNS is the problem.

## 5b. White-label coach apps (before selling Pro/Agency on it)

Coaches on Pro and Agency can publish their own branded app (Coach portal →
**Your App**). Code is done; these switches are yours:

1. **Stripe Connect:** Stripe Dashboard → Connect → enable **Express**
   accounts and set your platform branding. Coaches onboard from Your App →
   Plans & payouts. Platform fee: 10% (Pro) / 7% (Agency), minimum $3 / $2.50
   per athlete per month — tune in `shared/white-label.ts` (`WL_FEES`).
2. **Webhook events:** add `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`,
   `invoice.payment_failed`, `invoice.payment_succeeded` to the existing
   endpoint (probably already there for athlete billing).
3. **Free subdomains** (`mike.aithos.app`): pick the domain, add a wildcard DNS
   record `*.aithos.app` → the Cloud Run load balancer, and a wildcard TLS
   certificate (Certificate Manager or Cloudflare). Set `WL_BASE_DOMAIN`.
   Cloud Run *domain mappings* don't support wildcards — use a load balancer
   or Cloudflare in front.
4. **Coaches' own domains** (`app.mikestrength.co`): needs per-domain TLS
   issued automatically — easiest is **Cloudflare for SaaS** (custom
   hostnames) in front of Cloud Run, with `WL_CNAME_TARGET` set to the
   fallback origin hostname you configure there. The app verifies each
   coach's CNAME + TXT record before serving their domain.
5. Set `PLATFORM_HOSTS` to every Aithōs host (e.g. `aithos.fit,www.aithos.fit`)
   so none of them is ever treated as a coach's domain.
6. Google sign-in is hidden on coaches' own domains (Google only accepts
   registered callback hosts); athletes use email + password there.

## 6. After the next green build — 5-minute verification

1. Cloud Build history: all 7 steps green (the smoke step now checks
   `/healthz`, `/readyz`, **and** that `/api/auth/user` returns 401).
2. Visit `https://aithos.fit` in a private window: the login page should show
   **Create account / Sign in / Continue with Google** (no Replit button).
3. Create a test account → onboarding includes the **skin picker**
   (VOLT / Atlas / Ember / Clinic) — this is the design overhaul becoming
   visible. Switch skins later in Profile → Appearance.
4. On a laptop, sign in as your coach account: you should get the new
   **desktop sidebar** (≥1024px wide window) instead of the phone column.

## 7. Deferred (post-launch, tracked in LAUNCH_RISKS.md)

- Email deliverability: SPF/DKIM/DMARC records for the Resend sending domain.
- Wearable OAuth app approvals (WHOOP/Garmin) — start applications early.
- Backup-restore drill on Cloud SQL; billing alerts on the GCP project.
- Legal/privacy review of health data storage (HRV, body composition, PAR-Q+).
