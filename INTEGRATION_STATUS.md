# Integration status

No secret values here — only variable names. "Configured" can be checked at runtime via `integrationStatus()` in `server/env-check.ts`.

| Provider | Env vars | Implementation | Tested | Blocker |
|---|---|---|---|---|
| PostgreSQL (Cloud SQL in prod) | `DATABASE_URL`, `CLOUD_SQL_INSTANCE_CONNECTION_NAME` | Implemented; migrations `migrations/*.sql` via `npm run db:migrate` + boot DDL | **Verified locally** 2026-12-01 (fresh migrate + boot seed on isolated PG 16; `ensureCatalog` on existing DB) | Prod instance unverified |
| Email/password auth + sessions | `SESSION_SECRET` | Implemented | **Verified locally** (E2E sign-up, login, isolation) | — |
| Google OAuth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Implemented | Not tested | Credentials / prod domain |
| Stripe billing, webhooks, Connect | `STRIPE_SECRET_KEY` (+ webhook secret) | Implemented | Not tested | Test-mode keys needed; never live charges in tests |
| Anthropic | `ANTHROPIC_API_KEY` | Implemented (chat, programs, micro-session AI, equipment scan, lab reading, meal photo) | Fallback paths only (no key) | Key for staging |
| OpenAI | `OPENAI_API_KEY` | Implemented (voice/transcription paths) | Not tested | Key |
| Resend email | `RESEND_API_KEY` | Implemented | Not tested | Key + domain |
| Twilio SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Implemented | Not tested | Account |
| Web push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Implemented | Not tested | Keys |
| Cloud Storage | object-storage driver env | Implemented (default `data-url`) | Default driver exercised implicitly | Bucket for prod |
| Wearables: Garmin, WHOOP, Oura, Withings, Strava, Fitbit; HealthKit/manual | per-provider OAuth envs | Implemented (`server/wearables-service.ts`, webhooks) | Not tested | Vendor approvals / developer accounts |
| Food data (USDA FDC, food DB cache) | provider keys | Implemented (`server/food-db-service.ts`) | Not tested | Key |
| wger exercise media | none | Implemented | Not tested (sandbox blocks outbound) | — |
| Telehealth partner | `TELEHEALTH_PARTNER_URL` | Link-out | Not tested | Partner |
