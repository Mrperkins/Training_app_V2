# Real-backend browser E2E

These Playwright journeys drive the **production build against a real
PostgreSQL database** — not the GitHub Pages preview, which has no server.
They create fresh accounts on every run and must only ever point at an
isolated, throwaway database. `playwright.config.ts` refuses `aithos.fit`.

| Spec | Gate it proves |
|---|---|
| `athlete-journey.spec.ts` | Sign-up UI → 10-step onboarding → equipment-fit recommendation → program from library → workout with persisted sets → program advances → history |
| `coach-roundtrip.spec.ts` | Coach invite → athlete joins → coach assigns program with note → athlete sees it and trains it → coach sees the session on the same athlete; athlete gets 403 on coach routes |
| `cycle-ratchet.spec.ts` | Cycle nudge across cycles on the real backend with backdated sessions: no ~3% loss per cycle, high-volume history, no ~6% jump when a luteal nudge was ignored, conservative clamp without evidence |
| `finish-once.spec.ts` | Finish is a one-way transition: a second, retried or concurrent Finish posts nothing again; the data export's personal records ignore discarded workouts and uncompleted sets |
| `workout-sync.spec.ts` | Two tabs open when the network returns store a queued set once; Finish moves the program to the next day in the same request (a dropped connection after it can't leave her on the day she just trained; a retried finish can't skip a day) |
| `discard-workout.spec.ts` | Discarding an unfinished workout posts nothing to the feed; owner-only, unfinished-only discard endpoint; a creator's live session on it ends |
| `coach-profile-race.spec.ts` | A new coach's concurrent first profile load and first save never 500 |
| `goal-recommendation.spec.ts` | Her goal picks the recommended template (Get Stronger → strength template; rehab → none, Today says why); Profile goal sheet and macro recalculation move or keep the goal correctly, and the recommendation and AI memory follow |
| `profile-server-fields.spec.ts` | Billing, entitlement, safety-gate and engine fields are not writable through the athlete or coach profile endpoints; the Profile goal sheet saves |
| `cross-domain.spec.ts` | Scenario A (poor check-in → fewer sets), B (knee pain → triage, persisted, session reshaped / rest gate), C (pathway change → fat-loss targets, goal follows, recommendation re-picked for the new goal) |

## Run locally

```bash
# 1. Throwaway Postgres (any isolated instance works)
initdb -D /tmp/aithos-pg -A trust -U postgres && pg_ctl -D /tmp/aithos-pg -o "-p 5433" start
createdb -h 127.0.0.1 -p 5433 -U postgres aithos_e2e
export DATABASE_URL=postgresql://postgres:x@127.0.0.1:5433/aithos_e2e

# 2. Schema + build + server (no third-party keys needed; AI/Stripe paths degrade)
npm run db:migrate && npm run build
# every spec signs up fresh accounts from one IP — raise the sign-up throttle for the test server only
# and the per-IP /api ceiling (2400/min): CI runs the suite fast enough to pass it from 127.0.0.1
# AFFILIATE_PROGRAM_ENABLED=true as in CI: logger-ergonomics.spec.ts asserts the affiliate sign-up race
AFFILIATE_PROGRAM_ENABLED=true RATE_LIMIT_AUTH_PER_15MIN=500 RATE_LIMIT_IP_PER_MIN=20000 NODE_ENV=production PORT=5055 SESSION_SECRET=local-e2e-session-secret-0001 node dist/index.cjs &
# production mode refuses a SESSION_SECRET shorter than 16 characters (/readyz reports it)

# 3. Browsers + tests (CHROME_PATH optional: use an installed Chrome instead of downloading)
npx playwright install chromium
# DATABASE_URL must be exported here too: cycle-ratchet.spec.ts backdates its own rows
# in this throwaway DB (it refuses any non-local host)
npm run test:e2e
E2E_EVIDENCE=/tmp/shots npm run test:e2e   # also saves review screenshots
```

The server's session cookie is `secure`; the config sends
`X-Forwarded-Proto: https` so a plain-http local server can issue it.

## Model stand-in (`model-standin.ts`, `ai-runtime.spec.ts`)
The E2E server above has no AI keys, so its AI surfaces only show their
"unavailable" states. `ai-runtime.spec.ts` starts a **second** app server
itself (`node dist/index.cjs` on a free port, same `DATABASE_URL`) whose
OpenAI and Anthropic base URLs point at a local stand-in on 127.0.0.1. The
stand-in records every request (so a spec can assert the prompt), replies with
whatever the spec sets (streamed or not), and can be told to fail (503).
Provider keys and other secrets are stripped from the child's environment; no
real model is ever called. It needs the production build and an exported
`DATABASE_URL`, like the specs above. It is a test double: it verifies the
app's side of each AI call (prompt, parsing, failure handling), never a live
provider.
