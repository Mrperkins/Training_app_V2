# Deploy readiness — `launch-ready-athlete`

**Date:** 2026-10-19 · **Target:** Cloud Run `strength-metrics` via `cloudbuild.yaml`

This branch makes the athlete side launch-ready: truthful data, one visual
system, and an AI coaching team that shares one brain and one conversation.
This file is the go/no-go checklist for merging and deploying it.

## What ships

- Five athlete tabs (Today, Recovery, Train, Progress, Nutrition) render one
  shared, honest screen set in every skin. No prototype data; empty states
  instead.
- Native meal, water and supplement logging. Duplicate legacy pages redirect
  into the tabs; the Nutritionist's and Recovery Coach's workspaces live at
  `/nutrition/tools` and `/recovery/tools`.
- AI team: `server/team-brain.ts` gives every athlete-facing AI surface the
  same brief (memory, live signals, today's plan, conversation log). One stored
  conversation across the team chat and the specialist workspace chats.
- Hardening: helmet headers, login/signup throttle, API rate limit, per-user
  daily AI quota (`AI_DAILY_LIMIT_PER_USER`, default 60).
- Privacy: production request logs no longer contain response bodies (they
  carried health data). Privacy/Terms updated to the real providers.
- Login screen hides "Continue with Google" unless Google credentials exist.
- Landing page: removed an invented testimonial; example outcome figures are
  labelled as illustrative.

## Database migrations

| File | Change | Reversible? |
|---|---|---|
| `0002_team_chat_specialist.sql` | `ALTER TABLE coach_agent_messages ADD COLUMN specialist text` | Additive, nullable. Old code ignores it. |
| `0003_team_thread_source.sql` | `ALTER TABLE coach_agent_messages ADD COLUMN source text` | Additive, nullable. Old code ignores it. |

Both run in the pipeline's `migrate` step before the new revision deploys.
The pipeline's drift guard passes (`drizzle-kit generate` → "No schema changes").
Because both changes are additive, rolling back the app does **not** require
rolling back the database.

## Verified before merge (2026-10-19, local production rehearsal)

- [x] `npx tsc --noEmit` clean · `npm test` 96/96 · `npm run build` succeeds
- [x] Fresh database migrated from `0000` with `scripts/ci-migrate.mjs`
- [x] Production bundle (`node dist/index.cjs`, `NODE_ENV=production`) boots;
      `/readyz` → 200, `/api/auth/user` → 401 (the pipeline's two smoke probes)
- [x] Bundle's external requires are all in `dependencies` (survive `npm prune --omit=dev`)
- [x] UI sign-up → role pick → 10-step onboarding → deep profile → Today, with
      calorie targets computed from the onboarding answers
- [x] All five tabs, team chat, Coaching Team page, both workspaces, Programs,
      Workout, Settings, Privacy load with no page errors and no 5xx
- [x] Native meal + water logging persist; logout ends the session
- [x] AI endpoints degrade to a friendly message (200), not a 500, when keys are absent
- [x] Security headers present; login throttled after 30 attempts / 15 min
- [x] 66-route athlete crawl: no crashes, consistent shell

**Not verifiable in the sandbox (verify on the candidate revision):**
live AI replies (no API keys), Google sign-in, Stripe checkout/webhooks,
email (Resend), SMS, wearable OAuth, and the coach side.

## Before you merge

- [ ] Secrets exist (see `FOUNDER_CHECKLIST.md` §2): `SESSION_SECRET`,
      `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` at minimum for the athlete launch;
      `GOOGLE_CLIENT_ID/SECRET`, Stripe and `RESEND_API_KEY` if launching those.
- [ ] Review the legal pages (`/privacy`, `/terms`) — written to match the code,
      not reviewed by counsel. Confirm the "providers don't train on your data"
      sentence matches your Anthropic/OpenAI terms.
- [ ] Decide on the landing page's compliance claims, which the code cannot
      back up: "HIPAA-compatible" (pricing + FAQ), "HIPAA-ready · SOC 2 Type II
      (under audit)" (footer), and "Practices have used it for negotiated
      reimbursement" (FAQ). Remove any that aren't true today.

## Deploy

1. Merge to `main`; the Cloud Build trigger runs build → push → migrate →
   deploy (no traffic) → smoke → promote.
2. On the candidate URL (`https://candidate-<sha>---<service-host>`), before or
   right after promotion:
   - [ ] Boot log `[env]` lines show Anthropic and OpenAI **configured**
   - [ ] Sign up with email, finish onboarding, land on Today
   - [ ] Team chat: ask a nutrition question → reply labelled "Nutritionist"
   - [ ] Start and finish a workout → post-workout debrief appears in the team chat
   - [ ] Log a meal and water on Nutrition
   - [ ] Google sign-in (if configured), Stripe test checkout (if launching paid)
3. Watch Cloud Logging for 15 minutes.

## Rollback

**Triggers — roll back if any of these happen in the first hour:**
- 5xx rate above 2% of `/api/*` requests for 5 minutes
- `/readyz` failing on the serving revision
- Sign-up or login failing for any user report you can reproduce
- Any page showing "Something went wrong" on the five athlete tabs

**How:** Cloud Run → `strength-metrics` → Revisions → send 100% traffic to the
previous revision (or `gcloud run services update-traffic strength-metrics
--region=us-central1 --to-revisions=<previous-revision>=100`). No database
rollback is needed (migrations are additive).
