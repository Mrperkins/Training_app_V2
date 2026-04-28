# VOLT - Fitness Tracking App

## Overview
A comprehensive fitness tracking app with evidence-based Powerbuilding and Fundamentals programs. Features AI-powered video coaching with real-time form analysis, smart progressive overload, recovery guidance, volume tracking, body composition analysis, nutrition logging, and gamified challenges.

## Recent Changes
- **Apr 28 2026 (Task #270 — Cycle phasing + HRV-based readiness)**:
  - Schema: `userProfiles.cycleTrackingOptIn` + `cycleCoachShareOptIn`; new `menstrualCycleLogs` table (unique per user/day) with flow + symptoms. `MENSTRUAL_SYMPTOMS` and `MENSTRUAL_FLOW_LEVELS` constants exported.
  - Shared logic: `shared/cycle-phase.ts` (phase derivation from latest period start) and `shared/hrv-readiness.ts` (7-day lnRMSSD z-score + ACWR → green/caution/stop verdict). Coach copy is fully neutral — Recovery focus / Build phase / Peak intensity / Maintenance — never references cycle/phase/ovulation.
  - Backend: `server/readiness-engine.ts` computes per-user readiness and emits a coach `pendingDeloadSuggestion` with `suggestionType: "hrv_acwr_deload"` (separate from progression deloads). Storage: `upsertMenstrualCycleLog`, `getMenstrualCycleLogs`, `getLatestMenstrualCycleLog`, `getLatestMenstrualPeriodStart`.
  - Routes: `GET/PATCH /api/cycle/me`, `PATCH /api/cycle/opt-ins` (server enforces share→tracking dependency), `POST /api/cycle/logs`, `GET /api/readiness/me`, plus coach-side `GET /api/coach/clients/:id/training-emphasis`, `GET /api/coach/clients/:id/readiness`, `POST .../recommend-deload`. Coach training-emphasis attribution string is "Platform AI".
  - Athlete UI (`recovery.tsx`): always-on `ReadinessCard` plus opt-in `CycleOptInCard` and (when on) `CycleLogCard` from `client/src/components/cycle-tracking-card.tsx`. Dashboard (`dashboard.tsx`) shows `DashboardCyclePhaseChip` next to the recovery chip — gated on opt-in, returns null otherwise.
  - Coach UI (`coach-client-detail.tsx` biometrics tab): `ClientTrainingEmphasisCard` + `ClientReadinessCard` — fully scrubbed of cycle vocabulary; coach approvals page tags new suggestions as "AI deload".
- **Apr 28 2026 (Task #268 — Anthropometry-aware squat coaching cues)**:
  - Schema (`shared/schema.ts`): added `femurLengthIn`, `torsoLengthIn`, `tibiaLengthIn` (real, inches) to `userProfiles`. Applied via direct `psql ALTER TABLE … ADD COLUMN IF NOT EXISTS` because `npm run db:push` still hangs on the unrelated biometrics-truncate prompt.
  - New `shared/squat-anthropometry.ts`: pure module shared by client/server. Exposes `analyzeSquatAudit(frames, anthro)` which (a) detects rep valleys via `kneeMin` ≤ `min(kneeMin)+15°` with monotone-descent guard so flat noise doesn't generate phantom reps, (b) computes per-rep `peakTrunk` / `peakTibia` / `trunkTibiaRatio` via `buildRepBreakdown`, (c) derives leverage bucket via `bucketForFemurTorso` (≥1.10 = `long_femur`, ≤0.95 = `short_femur`, else `balanced`, missing/zero torso = `unknown`), and (d) calls `buildCoachingNote` whose rule table outputs build-aware cues (e.g. long-femur + high tibia → "wider stance, slight toe-out, drop the hips between the knees" instead of "knees over toes"; short-femur + low trunk lean → high-bar permission). `isSquatPatternExercise(name)` matches squat / front squat / safety bar / hack / goblet / split squat / lunge variants.
  - Form-audit pose pipeline (`client/src/pages/form-audit-upload.tsx`): added `vertAngle(a, b)` (acos of normalized `dy`) and pushed `tibia: max(vertAngle(lKnee,lAnk), vertAngle(rKnee,rAnk))` into each frame sample. Picking the more-forward shin matches what the coach sees in a side-view squat clip; absent from non-squat uploads but the field is non-breaking (server only consumes it when `isSquatPatternExercise` matches).
  - Server (`server/routes.ts` form-audit pipeline): `POST /api/form-audits` now fetches the athlete's profile, runs `analyzeSquatAudit` for squat-pattern lifts, and (a) persists `summary.repBreakdown / peakTrunk / peakTibia / meanTrunkTibiaRatio / femurTorsoRatio / leverageBucket / anthropometryNote` inside `angleSeriesJson` so the coach view never recomputes, (b) injects the coaching note into the Claude prompt under a "do NOT issue a generic 'knees over toes' warning" instruction, and (c) pre-fills `coachReportJson.cues[0]` + `coachReportJson.anthropometryNote` with the rules-based note so the coach's draft is build-specific by default. Non-squat lifts fall through unchanged.
  - Server (`server/routes.ts` AI Spotter / video-coach): `POST /api/video-coach/analyze` (the lighter single-frame OpenAI path that AI Spotter and the in-workout video coach call) now also pulls the athlete's leverage bucket via `buildCoachingNote` and prepends a "do NOT issue a generic 'knees over toes' warning" framing for squat-pattern exercises. We can't compute per-rep angles from a single frame, so the framing uses the `meanTrunk/meanTibia/meanRatio = null` branches of the rules table — long/short/balanced builds get build-specific guidance, and unknown builds get a "record measurements to unlock build-specific cues" nudge.
  - Server (`server/routes.ts` coach intake): added `GET /api/coach/clients/:clientId/anthropometry` (returns measurements + computed femur:torso ratio) and `PATCH …/anthropometry` (Zod-validated, range 8–40 in, accepts `null` to clear). PATCH mirrors the ACL-protocol pattern — re-spreads the existing profile so `upsertUserProfile` (which overwrites every column it receives) does not blank unrelated fields. Both gated by `authorizeCoachForClient`.
  - Coach UI — biometrics tab (`client/src/pages/coach-client-detail.tsx`): new `ClientAnthropometryCard` between biometrics and assessments. Three numeric inputs (femur / torso / tibia in inches) + a Save button (`button-save-anthropometry`); right-aligned chip echoes the leverage bucket + ratio (long_femur amber, short_femur sapphire, balanced emerald). `useEffect` syncs server data into the inputs only when the coach isn't actively editing so a refetch can't clobber typing. Cancel reverts to the last saved values.
  - Coach UI — audit detail (`client/src/pages/coach-form-audits.tsx`): when `repBreakdown` is non-empty, a new "Squat Anthropometry" card appears above the AI Pre-Report with (a) the leverage chip, (b) the prominent rules-based coaching note in an inset panel, (c) a per-rep table of `Peak Trunk` / `Peak Tibia` / `T:Ti`, and (d) a footer summarising set-level peaks + mean trunk:tibia ratio. The card is gated on `repBreakdown.length > 0` so legacy audits without tibia data render exactly as before.
- **Apr 28 2026 (Task #267 — APRE & VBT progression modes)**:
  - Schema (`shared/schema.ts`): `programExercises` gained `progressionMode` (default `"rpe"`, accepts `"rpe" | "apre-3" | "apre-6" | "apre-10" | "vbt"`), `vbtMvtMps` (minimum velocity threshold), and `vbtTargetVelocityMps`. New `velocitySamples` table (per-set bar-speed log keyed by `programExerciseId`/`weightLb`/`velocityMps`) and `loadVelocityProfiles` (per-`(userId, exerciseId)` OLS fit cache: slope/intercept/r²/mvt/e1RmLb plus sample/distinct-load counts). `createInsertSchema` + Insert/Select types exported for both. Boot migration in `server/routes.ts` (~L318) runs idempotent `ALTER TABLE` + `CREATE TABLE IF NOT EXISTS` so the dev DB picks up the columns without `db:push`.
  - Algorithms (`server/algorithms.ts` §21–22): `apreAdjustment(protocol, anchorReps, currentWeightLb, isUpperBody)` returns `{ deltaLb, proposedWeightLb, bucket, reasoning }` using the canonical APRE-3/6/10 reps→delta matrices (upper ±5/±10 lb, lower ±10/±15 lb) and snaps to the nearest 2.5 lb plate. `vbtLoadVelocityProfile(samples, mvtMps)` runs ordinary least squares on `(weight, velocity)` pairs to extrapolate e1RM at MVT (default 0.15 m/s) and labels confidence high/medium/low based on `r²` × distinct-load count. `vbtVelocityDropCheck(currentMps, baselineMps)` flags `stop ≥15%`, `watch ≥10%`, else `ok` with a coach-facing recommendation string.
  - Storage (`server/storage.ts`): added `setProgramExerciseProgressionMode`, `getProgramExercise`, `createVelocitySample`, `getRecentVelocitySamples` (rolling-window query bounded by `programExerciseId` + day count), `upsertLoadVelocityProfile` (insert-or-update on `(userId, exerciseId)`), `getLoadVelocityProfile`. Interface + DatabaseStorage impls; types pulled from `@shared/schema`.
  - Routes (`server/routes.ts`): five new endpoints — `PATCH /api/coach/program-exercises/:id/progression-mode` (coach-only mode/MVT/target-velocity update; **enforces ownership**: walks `programExercise → programWorkout → program` and rejects with 403 unless at least one active client of the calling coach has the program assigned via `userPrograms`), `POST /api/workout/apre/anchor` (computes Set-4 from anchor reps + queues a `progressionSuggestions` row of type `apre_set4_<mode>` with reasoning that names the protocol, anchor reps, delta, and bucket), `POST /api/workout/apre/next-week` (run after Set 4 lands; replaces the open `apre_set4_*` suggestion with a firmer `apre_nextweek_<mode>` proposal so the coach approves a single canonical row), `POST /api/workout/vbt/sample` (logs the velocity sample, refits the LVP, optionally compares the new mean against either `vbtTargetVelocityMps` or a 7-day rolling baseline at the same load ±2.5 lb, and queues a `vbt_fatigue` suggestion when the drop crosses watch/stop). All athlete-side workout endpoints route through a shared `loadProgramExerciseForUser` helper that returns 404 unless the calling user has the program assigned (prevents poking at other athletes' lifts via guessed program-exercise ids). All suggestion writes flow through `findOpenSuggestion` so duplicates collapse; `customProgramSchema` + `/api/custom-program` carry the three new per-exercise fields end-to-end. New storage helper `getActiveUserIdsForProgram(programId)` reads `userPrograms` for the ownership check.
  - UI (program builder + coach approvals): `client/src/pages/program-builder.tsx` adds a per-exercise mode `Select` (RPE / APRE-3/6/10 / VBT) with conditional MVT + target-velocity inputs, persisted on save. `client/src/pages/coach-approvals.tsx` renders an APRE/VBT source badge (using `C.emerald` — the palette has no cyan/teal token) when the suggestion type starts with `apre_set4_` or `vbt_`.
  - UI (workout player): new `client/src/components/workout/autoreg-panel.tsx` exporting `<AutoregPanel/>`. `<ApreBanner/>` watches the completed-set list and auto-fires `/api/workout/apre/anchor` once the anchor (Set 3 of 4 / Set N-1 of N) lands, then displays the coach-queued Set-4 weight + reasoning. When Set 4 is also logged it auto-fires `/api/workout/apre/next-week` and renders a separate "Next session" sub-panel with the firm next-week load. `<VbtBanner/>` shows the latest LVP e1RM + r² and lets the athlete log a velocity sample inline; the response surfaces a colored fatigue chip (emerald/amber/crimson) and a low-confidence-fit hint when applicable. Mutation auto-fires use `useEffect` with a `useRef`-tracked dedupe key (StrictMode-safe), and all `apiRequest()` callers parse responses via `await res.json()`. `workout.tsx` mounts the panel above the active set list only when `currentPE.progressionMode !== "rpe"`, so legacy RPE/double-progression flows render exactly as before. All inputs/buttons carry `data-testid`s (`input-vbt-velocity-${id}`, `button-vbt-log-${id}`, `text-apre-set4-${id}`, `text-apre-nextweek-${id}`, `text-vbt-drop-${id}`, etc.).
- **Apr 27 2026 (Task #226 — Clinician-reviewed pathway flags on exercises)**:
  - Schema (`shared/schema.ts`): added `contraindicated_for text[]` column to `exercises` (applied via direct `psql ALTER TABLE` because `npm run db:push` still hangs on unrelated interactive prompts). Three-state semantics: `null` → unreviewed (UI falls back to keyword scan), `[]` → reviewed safe (clears any keyword false positive), `["postpartum","rehab"]` → flagged for those pathways only.
  - `shared/pathways.ts`: extended `ExerciseLike` with `contraindicatedFor?: string[] | null` and rewrote `exerciseConflictsWithPathway` so curated tags trump the keyword scan when the column is non-null. When a curated row matches, returns the pathway's first contraindication phrase so the existing chip/banner copy stays clinical-correct (e.g. "heavy axial loading" for postpartum); falls back to the legacy keyword scan only when the column is genuinely null.
  - Storage: new `setExerciseContraindications(id, tags)` on `IStorage` / `DatabaseStorage`. Returns the updated row or `undefined` for 404 handling.
  - Routes: `PATCH /api/coach/exercises/:id/pathway-tags` (server/routes.ts, gated by `requireCoach`). Body `{ contraindicatedFor: PathwayKey[] | null }` with Zod-enum validation against `PATHWAY_KEYS`, deduplication of incoming arrays, 400 on bad shape, 404 when the exercise doesn't exist. Verified end-to-end: athlete→403, coach→200 for null/[]/[…] payloads, invalid pathway key→400 (Zod), unknown id→404.
  - Seed (`server/seed.ts`): added idempotent `backfillExerciseContraindications` that only stamps rows whose column is still `null`, so a coach edit never gets stomped by the next deploy. Curated 18 rows across the seed catalogue (Back Squat, Deadlift, Romanian Deadlift, Good Morning, Overhead Press, Military Press, V Sit-Up, Hanging Leg Raise, Cable Crunch, Crunch, Bicycle Crunch, etc.) reflecting the postpartum/rehab contraindication taxonomy in `shared/pathways.ts`. Bodyweight squats / lunges intentionally NOT tagged for postpartum because load is the harm, not the pattern. Backfill runs both for fresh seed and the existing-DB idempotent path. Also added the missing `programs.pathway` ALTER (the column was undeclared in the dev DB, blocking app startup).
  - Coach UI (`client/src/pages/coach-exercise-tags.tsx`, registered at `/coach/exercise-tags` in `client/src/App.tsx`, linked from `client/src/components/coach-slide-menu.tsx` under a new "Library" group): full library list with search, status pills (All / Reviewed / Unreviewed / Flagged), 4-tile KPI strip (Total / Reviewed / Flagged / Keyword-only — the last computed by re-running `exerciseConflictsWithPathway` against the postpartum + rehab pathways for unreviewed rows so coaches see a "still on heuristics" backlog count). Per-row pathway-key toggle chips (color-tinted with the pathway brand color), Save / Cancel buttons that only appear while the row has unsaved edits, and a "Mark unreviewed" affordance to revert a row to keyword-fallback mode. Save invalidates `/api/exercises` so the athlete library + workout banner pick up the new flag immediately.
- **Apr 27 2026 (Task #208 — Supplement adherence streak + history)**:
  - Server (`server/routes.ts` near the existing `/api/supplements*` block): added per-supplement adherence helpers (`computeSupplementStreak`, `countTakenInWindow`, `buildHistoryWindow`) keyed off UTC `logDate` strings to match how `logSupplementTaken` writes rows. `GET /api/supplements` now pulls a 730-day lookup per supplement (`STREAK_LOOKUP_DAYS`) so streaks aren't artificially clipped by the shorter visualization windows, and surfaces `last7Taken` and `currentStreak` alongside the existing `takenToday`. Streak walks back from today, falling back to yesterday so the streak doesn't reset before today's dose is logged. New `GET /api/supplements/:id/history?days=N` (visual window clamped to [7, 365], default 90; streak computed from `max(days, 730)`) returns `{ supplementId, days, windowStart, windowEnd, takenInWindow, currentStreak, last7Taken, last30Taken, history: [{date, taken}] }`, ordered oldest → newest, reusing the existing `storage.getSupplementLogs(id, sinceDate)` query.
  - Client (`client/src/pages/supplements.tsx`): each row now renders an adherence stat line (`Taken X/7 last week · [bolt] N-day streak · View history`, with the bolt rendered via the existing inline `Ico`/`I.bolt` SVG); the row body became a real `<button>` (`button-supplement-open-${id}`) wrapping the existing name/details/insight markup. Tapping it opens a new bottom-sheet `SupplementDetailModal` that fetches `/api/supplements/:id/history`, picks 30/60/90-day range pills, and renders three stat tiles (streak, last 7, window adherence %) plus a GitHub-style calendar grid (week columns, weekday axis, month headers) of taken/missed cells. Scroll-lock `useEffect` extended to cover both modals. Added `data-testid`s for cells (`cell-history-${date}`), stats, range buttons, and the modal itself.
  - Verified end-to-end with seeded data (5-of-7 cycle over 60 days): list endpoint reports `{takenToday:true,last7Taken:6,currentStreak:5}`, history endpoint computes `takenInWindow=45,last30Taken=23,currentStreak=5` for the same window. 404 returned for non-owned supplement ids.
- **Apr 27 2026 (Tap-to-expand for athlete home + coach calendar)**:
  - Athlete dashboard (`client/src/pages/dashboard.tsx`): converted week-strip days, the readiness/streak/protein tiles, the supplement card, and exercise cards into in-place expanders. Each surface uses a chevron toggle (▸/▾) and reveals additional context (recent workouts & training-day status; HRV/sleep/stress/recovery vs longest streak vs target/logs; full dose/timing/schedule/notes/insight; sets×reps/total reps/swap-from). The supplement outer wrapper is now a `role="button"` div with Enter/Space keyboard support so a real `<button>` can nest inside as the chevron — preserves Task #193 tap-to-log + Task #202 swap subtitle behavior. One expanded item per surface; no new API calls.
  - Coach calendar (`client/src/lib/schedule-shared.tsx` + `client/src/pages/coach-schedule.tsx`): added optional `expandedDay`/`onExpandDay`/`renderDayDetail` props to `CalendarGrid`. When wired up, the 6×7 grid renders one CSS grid per week so an inline detail panel can sit directly under the week-row containing the tapped day (showing a compact `EventRow` list). Existing `DayPanel` below the grid is unchanged. Day cells with events show ▸/▾ in the bottom-right corner; tapping an empty day collapses any open panel; month nav / today jump clear `expandedDay` so stale panels don't surface in overflow rows. Athlete schedule still works — new props are optional.
  - Coach roster tiles (`client/src/pages/coach-dashboard.tsx`): replaced the inert `ChevronRight` with a real expand-toggle button that flips orientation 90°. Inline panel reveals program / last workout / total sessions / 14-day adherence % + latest adaptation banner + an "Open profile" button. Card body still navigates to client profile (chevron and panel both stop propagation).
  - Code review: architect verdict PASS; both medium issues (stale `expandedDay` on month nav and empty-day collapse) addressed before completion.
- **Apr 26 2026 (Task #168 — Pre-session reminder notifications)**:
  - Schema: added `reminders_sent text[]` column to `coach_sessions` (applied via direct `ALTER TABLE` because `npm run db:push` still hangs on the unrelated `biometrics_user_date_source` truncate prompt). Stores interval keys (e.g. `{1440,60}`) so each lead-time fires at most once per session.
  - Storage (server/storage.ts): `getUpcomingSessionsForReminder(from,to)` returns only `status='confirmed'` sessions with non-null `scheduledAt` in the window (cancelled / declined / completed / requested intentionally skipped). `markCoachSessionReminderSent(id, intervalKey)` appends to `reminders_sent` in a single `UPDATE … WHERE NOT (intervalKey = ANY(coalesce(...)))` so concurrent ticks can't double-dispatch — undefined return means the marker was already there.
  - New `server/session-reminder-scheduler.ts`: parses `SESSION_REMINDER_INTERVALS_MINUTES` (defaults `1440,60`), `runSessionReminderSweep()` scans `[now, now+maxInterval]`, for each in-window confirmed session and each interval where `minutesUntil <= intervalMin`, claims the dedupe marker and then creates a `session_reminder` client notification (link `/sessions`, payload `{sessionId,type,intervalMinutes,scheduledAt}`) plus a best-effort Resend email when `RESEND_API_KEY` is set (otherwise a preview log). `startSessionReminderScheduler` boots from `server/index.ts` (every 5 min, initial sweep after 45s, no-op in `NODE_ENV=test`).
  - Verified end-to-end against dev DB: confirmed session 30min away → both 24h+1h notifications dispatched once; second sweep returns 0; cancelled/requested sessions skipped; partial-state session (`{1440}` only) correctly fires just the missing 60m reminder.
- **Apr 26 2026 (Task #169 — Block double-booking on coach schedule)**:
  - Storage: new `findCoachSessionConflicts(coachUserId, scheduledAt, durationMinutes, excludeSessionId?)` on `IStorage`/`DatabaseStorage` (server/storage.ts). Pre-filters `coach_sessions` to a ±8h window (max event = 480min) and finely checks the half-open `[start, start+duration)` interval in JS. Excludes status `cancelled` and `declined`, skips rows missing `scheduledAt`, and optionally excludes the row being edited.
  - Routes: POST `/api/coach/sessions` and PATCH `/api/coach/sessions/:id` (server/routes.ts) now run the conflict check and return `409 { message, conflict:true, conflictingSessions:[{id,type,status,scheduledAt,durationMinutes,athleteUserId,athleteDisplayName}] }`. PATCH only re-checks when the time/duration actually change or when a non-live session is being re-activated, so notes-only edits and cancellations still pass.
  - Client (client/src/pages/coach-schedule.tsx): added `parseConflictError`, `ConflictPayload`, and shared `<ConflictBanner>` (crimson tinted card listing each conflicting event's athlete, type, and `Mon, Dec 15 · 3:00–4:00 PM` window). Both the Create modal (`createMutation.onError`) and the Edit form inside `SessionDetailModal` (`editMutation.onError`) detect 409s and render the banner inline above the submit button. Editing the time or duration auto-clears the banner so the next save retries cleanly. `data-testid="banner-schedule-conflict"` and `text-conflict-session-${id}` for each line.
- **Apr 22 2026 (Task #64 — Coach pricing restructure: per-active-client tiers + pooled AI)**:
  - Schema: replaced `TRAINER_TIERS` with `COACH_TIERS` catalogue (`solo` $39/$390, `studio` $99/$990, `pro` $249/$2490, `agency` $599/$5990) carrying `monthlyCents`, `yearlyCents`, `activeClientCap`, `pooledAiCap`, `overageCents`, `extraSeatCents`, `popular`, `blurb`. Added `LEGACY_COACH_TIERS` lookup so existing subscribers keep their old labels. New `COACH_ACTIVE_CLIENT_WINDOW_DAYS=14` constant. `coach_profiles` got `billing_interval`, `ai_usage_cycle_start`, `ai_usage_count`, `ai_overage_count`, `extra_seats`, `grandfathered_pricing` (applied via direct `psql ALTER TABLE`; legacy coaches auto-flagged grandfathered).
  - Storage: `getCoachActiveClientCount` (distinct clients with a `workout_logs` row in trailing 14 days), `getCoachAiPool` (cap/used/remaining/overage for current cycle), atomic `incrementCoachAiPoolIfUnderCap` (single upsert that resets counters when cycle anchor differs and only increments while `count < cap`), `incrementCoachAiOverage` (atomic, with cycle rollover), `currentMonthCycleStart` UTC-anchored helper.
  - Stripe service: `coachPriceIdFor(tier, interval)` reads `STRIPE_PRICE_COACH_<TIER>_<MONTHLY|YEARLY>`, paired with `coachTierFromPriceId` reverse lookup. `createCheckoutSession(tierId, interval)` redirects existing subscribers to billing portal. Webhook now derives both tier and interval from the active price id (falls back to subscription metadata), mirrors `activeClientCap` into legacy `clientSlotLimit` for back-compat, and on `customer.subscription.deleted` preserves the last tier label while clearing the subscription pointer + setting status `canceled` (no reset to "starter"). `recordCoachAiOverage(coachUserId, count)` creates Stripe invoice items at the tier's overage rate.
  - Routes: `/api/coach/billing/tiers` returns the new catalogue + `activeWindowDays`. `/api/coach/billing/status` returns `billingTier`, `billingInterval`, `activeClients`, `activeCap`, `atActiveLimit`, `totalClients`, `pooledAi { cap, used, remaining, overageCount, projectedOverageCents, cycleStart }`, `extraSeats`, `grandfathered` flag + `legacyTier`. `/api/coach/billing/checkout` accepts `interval`. `checkCoachSlotAvailability` short-circuits `ok:true` for new-tier coaches (soft cap → unlimited invites; active cap drives billing pressure in UI), only grandfathered coaches still hit a hard block. `POST /api/video-coach/analyze`: when athlete daily cap is exhausted and the athlete has a coach on a new tier with `pooledAiCap>0` and `billingStatus=active`, the request atomically decrements the coach pool; if pool exhausted, charges coach overage (Stripe invoice item) then increments overage counter — response surfaces `coachPoolUsed`/`coachPoolOverageCents`.
  - Client `coach-billing.tsx` rebuilt: monthly ↔ annual interval toggle (annual shows ≈$/mo equivalent + "save 17%"), 4-metric status card (Plan + interval badge / Active clients in 14d window with progress bar / AI pool usage with overage counter / Renews date + portal link), 4 tier cards with Studio "Popular" badge, per-tier feature list (active-client cap, pooled AI, overage rate, extra seat price), grandfathered banner, dunning card on `past_due`, "Switch billing" affordance when only the interval changes.
  - Code review: architect approved — atomic correctness verified (single SQL upsert for cycle rollover + cap), no SQL injection (Drizzle parameterized), no references to deleted `clientSlots` outside the legacy path, webhook safely handles legacy price ids via metadata fallback, race-safe overage fallback path.
- **Apr 22 2026 (Task #54 — Daily AI form-check usage cap)**:
  - Schema: new `video_coach_usage` table (`user_id`, `usage_date` text YYYY-MM-DD UTC, `count`, unique on user+date) + `VIDEO_COACH_DAILY_LIMITS` (free 30, pro 60, elite/lifetime 200) in `shared/schema.ts`. Applied via direct `psql CREATE TABLE` because `npm run db:push --force` still hangs on the unrelated `biometrics_user_date_source` truncate prompt.
  - Storage: `getVideoCoachUsageCount(userId, date)` and `incrementVideoCoachUsage(userId, date)` (uses Postgres `ON CONFLICT … DO UPDATE SET count = count + 1`) on `IStorage` / `DatabaseStorage`.
  - Server: `GET /api/video-coach/usage` returns `{tier, limit, used, remaining, resetsAt}`. `POST /api/video-coach/analyze` now (1) keeps the existing 10s rate limit, (2) checks `getVideoCoachQuota` and returns 429 with `{dailyLimitReached:true, limit, used, remaining, resetsAt, tier}` when exhausted, (3) increments the counter atomically before calling OpenAI, and (4) attaches `quota` to the success payload. Days are bucketed by UTC midnight.
  - Client: `client/src/pages/video-coach.tsx` queries `/api/video-coach/usage`, surfaces an "AI form checks today: X/Y · N left" line under the Open Camera button (and a red "Daily AI form-check limit reached … resets at midnight UTC" state), invalidates the usage query after each analyze, short-circuits `finishSetRef` with a toast when the limit is exhausted, and detects the `dailyLimitReached` 429 response in the mutation `onError` to refresh the badge.
- **Apr 21 2026 (Task #8 — Pathway selection & adaptive Morning Check-In)**:
  - Schema: added `pathway` enum to `user_profiles` (general / hypertrophy / strength / endurance / postpartum / rehab) and `painLocation` / `adaptedSessionType` / `adaptationReason` to `daily_check_ins` (applied via direct SQL because `npm run db:push` blocks on an unrelated interactive prompt for `coach_profiles_slug_unique`).
  - `shared/pathways.ts`: 6 pathway definitions (label, color, blurb, redFlags, defaultGoalType), `PATHWAY_TO_GOAL` map, `ADAPTED_SESSION_LABELS`, and pure `computeAdaptation()` engine. Engine branches on pathway-specific red-flag keywords matched against pain notes (forces `rest`), then clinical-pathway-with-pain (`mobility`), generic pain (`lighter`), severe sleep (<5h → `mobility`), low sleep + low energy or extreme soreness (`lighter`), else `planned`.
  - Server: `POST /api/check-in/adapt` (persists row + returns adaptation), `GET /api/check-in/today`, streak in `/api/adherence` now also credits days that have an adapted check-in (week-window logic), `/api/coach/clients` and `/api/coach/clients/:id` enriched with `pathway` and `latestAdaptation`.
  - Client: new `MorningCheckInCard` (toggles between input form and `TodayAdaptationBanner` based on `/api/check-in/today`) wired above `WeeklyCheckinCard` on dashboard. Onboarding extended to 6 steps with pathway picker as step 3 (derives `goalType` via `PATHWAY_TO_GOAL`); macro-calc `onSuccess` now advances to step 5. Pathway badge surfaced on profile dashboard, coach roster cards, and coach client detail (with adaptation banner).
- **Apr 21 2026 (Task #7 — VOLT Visual Rebrand)**: Full rebrand from LiftIQ to VOLT.
  - Theme tokens repainted to VOLT palette in `client/src/index.css`: bg `#06060A`, surface `#0C0C12`, surfaceB `#111118`, surfaceC `#16161E`, border `#1C1C26`, primary/volt `#C8FF00`, foreground `#EEEEF3`, muted-foreground `#68687A`. Both `:root` and `.dark` mirror the same VOLT dark values; the experience is dark-only (theme toggle removed from headers, `ThemeProvider` reduced to a no-op for backward compatibility).
  - Typography: Bebas Neue (display/wordmark/stat numbers) + DM Sans (body) loaded in `client/index.html` and `client/src/index.css`. New `--font-display` token and `font-display` Tailwind family + `.font-display` / updated `.stat-number` utility classes.
  - Wordmark: Dumbbell icon swapped to filled `Zap` (bolt) lucide icon for the brand mark; "LiftIQ" → "VOLT" / "VOLT TRAINER" set with `font-display text-xl tracking-wider` in both athlete and coach app shells (`client/src/App.tsx`).
  - All "LiftIQ"/"liftiq" references swept across source via `sed`: pricing tiers, landing/login-choice/coach-landing footers, terms/privacy copy, share-card canvas + hashtag, server seed/auth/routes, manifest.json, sw.js cache name, html title/og/twitter meta, theme-color `#06060A`, plus localStorage keys (`volt_music_pref`, `volt_challenges`, `volt_freezes_*`, `volt_pending_coach_slug`).
  - DB rebrand: existing seeded `coach_profiles.business_name` rows updated from "LiftIQ Demo Coaching" → "VOLT Demo Coaching" via SQL.
  - White-label override path preserved: `branding.tsx` still substitutes the coach's `businessName` / `logoUrl` over the VOLT default in `BrandedHeader`.
  - **Out of scope (left for downstream tasks):** the canonical mockup-pixel-faithful screen rebuilds (athlete v5, trainer v3, workout/post-rating) ship in Tasks #8–#13. Hard-coded amber/yellow accents on individual cards (e.g. coach-dashboard "Add a Client") are intentionally left for those rebuilds.
- **Feb 22 2026 (Session 13 - Exercise Customization)**: Workout plan customization with evidence-based exercise substitutions:
  - Schema: Added exerciseSwaps table (userId, userProgramId, programExerciseId, originalExerciseId, replacementExerciseId, reason)
  - Backend: GET/POST/DELETE /api/user-programs/:id/swaps endpoints for persistent swap management
  - Seed Data: Added 11 new exercises from PDF guidelines, updated alternatives for existing exercises (Lying Leg Curl, Military Press, Cable Flye, etc.)
  - Enhanced ExerciseSwapDialog: "Recommended Substitutions" (evidence-based from PDF) vs "Other Alternatives" (same muscle group), search, swap status indicator, reset button
  - Customize Plan Page: /customize-plan with collapsible workout days, per-exercise swap management, swap count badges
  - Persistent Swaps: Workout page loads swaps from API (replaces local state), swaps persist across sessions
  - Dashboard: Added "Customize Plan" quick link card
  - Files: customize-plan.tsx, updated workout.tsx, seed.ts, storage.ts, routes.ts, schema.ts
- **Feb 22 2026 (Session 12 - Pricing & Tiers)**: Implemented freemium pricing model and weekly AI check-in system:
  - Schema: Added subscriptionTier (free/pro/elite/lifetime), lastFormCheckDate, formCheckCredits to userProfiles table
  - Backend: GET/PATCH /api/subscription endpoints, tier-based feature gating, 7-day cooldown on /api/video-coach/analyze with 429 response
  - Pricing Page: Public /pricing page with Free/Pro ($12.99/mo)/Elite ($24.99/mo)/Lifetime ($149.99) tiers, FAQ section
  - Weekly Check-In Card: Dashboard component with countdown timer (elite), availability indicator, upgrade prompts (free/pro)
  - Feature Gating: UpgradeGate component wrapping Pro features (nutrition, analytics, ai-program, recomp) and Elite features (video-coach, ai-spotter)
  - Profile: Subscription card showing current tier with upgrade/view plans button
  - Files: use-subscription.ts hook, weekly-checkin-card.tsx, upgrade-gate.tsx, pricing.tsx
- **Feb 22 2026 (Session 11 - Launch Prep)**: Major launch preparation with authentication, data isolation, and legal compliance:
  - Replit Auth: Integrated OpenID Connect authentication (Google, GitHub, Apple, email). Users/sessions tables, passport middleware, isAuthenticated route protection.
  - Data Isolation: Added userId column to all user-facing tables (userPrograms, bodyComposition, dailyCheckIns, cardioProfiles, vo2TestResults, cardioPlans, creatineLogs, userProfiles, progressPhotos, recompSnapshots, nutritionLogs). Storage layer filters by userId. All user-data API routes protected with isAuthenticated middleware.
  - Landing Page: Premium marketing landing page for logged-out users with hero image, feature grid, CTAs. Auth gating in App.tsx - shows landing when not authenticated, app when authenticated.
  - IP Removal: Removed all Jeff Nippard references from frontend, API, and descriptions. Programs renamed to generic evidence-based names.
  - Program Import: New /import-program page with JSON/CSV file upload, preview, and import functionality. POST /api/programs/import endpoint.
  - Error Boundaries: ErrorBoundary component wrapping Router for graceful error handling.
  - Mobile Performance: Reduced backdrop-filter blur on mobile, prefers-reduced-motion support.
  - Privacy Policy (/privacy) and Terms of Service (/terms) pages with fitness disclaimer.
  - User avatar and logout button in header for authenticated users.
- **Feb 22 2026 (Session 10)**: Added 6 new features - Custom Program Builder, Recovery & Wellness Score, Gamified Challenges, Dynamic Workout Music, AI Spotter Mode, Progress Comparison
- **Feb 22 2026 (Session 9)**: Added 10 features - Calendar View, Exercise Swap, Workout Notes, Confetti, Streak Freeze, Warm-up/Cool-down, Voice Coach, Form Cues, Workout Share
- **Feb 22 2026 (Session 8)**: Added 8 new features - Rest Timer Enhancement, Personal Records Board, Report Cards, Exercise Library Enhancement, Social Sharing, Superset Support, Nutrition Logging
- **Feb 22 2026 (Session 7)**: Renamed app to VOLT, added AI Program Builder and Analytics page
- **Feb 21 2026 (Session 6)**: Added Body Recomp Quest with gamification and AI photo analysis
- **Feb 21 2026 (Session 5)**: Added Profile page with guided questionnaire and macro calculator
- **Feb 15 2026 (Session 4)**: Added Creatine Saturation Tracker
- **Feb 15 2026 (Session 2)**: Added Smart Progression, Recovery Dashboard, Volume Tracker, Adherence Score

## Project Architecture
- **Frontend**: React + Vite + TanStack Query + Wouter + Shadcn UI
- **Backend**: Express + Drizzle ORM + PostgreSQL
- **Auth**: Replit Auth (OpenID Connect) with passport, express-session, connect-pg-simple
- **AI**: OpenAI GPT-4o via Replit AI Integrations
- **Styling**: Tailwind CSS with dark/light theme via ThemeProvider

### Key Files
- `shared/schema.ts` - Database schema with auth models exported
- `shared/models/auth.ts` - Users and sessions tables for authentication
- `server/replit_integrations/auth/` - Auth integration (setupAuth, isAuthenticated, authStorage)
- `server/routes.ts` - API routes with isAuthenticated middleware, getUserId helper
- `server/storage.ts` - Database storage layer with userId filtering
- `server/seed.ts` - Seeds exercises and 4 training programs
- `client/src/App.tsx` - App layout with auth gating, ErrorBoundary, bottom nav
- `client/src/hooks/use-auth.ts` - React hook for authentication state
- `client/src/pages/landing.tsx` - Marketing landing page for logged-out users
- `client/src/pages/import-program.tsx` - Program import via JSON/CSV
- `client/src/pages/privacy.tsx` - Privacy Policy
- `client/src/pages/terms.tsx` - Terms of Service
- `client/src/components/error-boundary.tsx` - Error boundary component
- `client/src/hooks/use-subscription.ts` - Subscription tier hook with getTierLabel/getTierColor helpers
- `client/src/components/weekly-checkin-card.tsx` - Weekly form check-in card with countdown timer
- `client/src/components/upgrade-gate.tsx` - Feature gating component for Pro/Elite tiers
- `client/src/pages/pricing.tsx` - Public pricing page with tier comparison

### Programs
1. Powerbuilding 4x/Week (10 weeks, 4 days/week)
2. Fundamentals Full Body (8 weeks, 3 days/week)
3. Fundamentals Upper/Lower (8 weeks, 4 days/week)
4. Fundamentals Body Part Split (8 weeks, 5 days/week)
+ Custom programs via Program Builder, AI Generator, or JSON/CSV import

## Affiliate Program (launch wiring)
- Feature flag: `AFFILIATE_PROGRAM_ENABLED` env (default OFF in production,
  ON otherwise). Public probe at `GET /api/affiliate/feature-flag`. When
  off, `/affiliate-program`, `/affiliate`, and the related APIs return
  404; admins on `AFFILIATE_ADMIN_USERS` always retain access.
- Tax compliance: affiliates must submit a W-9 (US) or W-8BEN (non-US)
  before payouts release. Stored in `affiliates.tax_*` columns; TIN is
  AES-256-GCM encrypted at rest with `AFFILIATE_TAX_ENCRYPTION_KEY`,
  only the last 4 are surfaced. `runMonthlyPayouts` skips uncleared
  affiliates with reason `tax form not on file`.
- Transactional emails (Resend; previews logged when no key): welcome on
  enrollment, first-commission on the first paid commission, payout-sent
  on each successful Stripe Connect transfer.
- Discoverable nav: athlete + coach slide menus inject "Affiliate
  Program" into the Account section when the user has an enrolled
  affiliate row and the flag is on.
- Admin Top-10 + funnel: `GET /api/affiliate/admin/insights` powers two
  panels in `/affiliate/admin` — a 30d acquisition funnel
  (clicks→signups→paid→commission $) and a Top-10 leaderboard ranked by
  trailing-window MRR generated.
- Key files: `server/affiliate-service.ts` (flag, tax, emails, insights,
  payout gating), `server/routes.ts` (`/api/affiliate/feature-flag`,
  `/tax`, `/admin/insights`), `client/src/pages/affiliate.tsx` (TaxFormSection),
  `client/src/pages/affiliate-admin.tsx` (Top-10 + funnel panels),
  `client/src/components/volt-client-shell.tsx` + `coach-slide-menu.tsx`
  (conditional nav entry).

## Exercise Library (`/exercises`) — Task #201
- Redesigned to match the VOLT mockup: sticky title block (EXERCISE / LIBRARY
  with `n exercises` count), search input, horizontal muscle filter chips,
  and a 2-column image-led card grid. All filtering logic (search by name /
  muscle / equipment + muscle chip) preserved.
- Each card uses an exercise-specific stock photo (jpg) with a per-muscle
  webp fallback. Stock photos live in `client/src/assets/images/exercises/`;
  per-exercise mappings (`NAME_TO_IMAGE`) and muscle fallbacks live at the
  top of `client/src/pages/exercises.tsx`.
- Tapping a card opens a bottom-sheet detail view (scrim + drag handle).
  Body still renders the GIF demo (`/api/exercises/:id/gif`), description,
  parsed instructions, muscle-aware form-cue badges, alternatives summary,
  notes, watch-form-guide button (when `videoUrl` present), and the lazy
  history fetcher (`/api/exercises/:id/last-sets`). All prior `data-testid`
  values for these blocks are preserved.
- Sticky CTA row in the sheet: "ADD TO WORKOUT" (volt) + "VARIATIONS"
  (secondary). VARIATIONS swaps the sheet body to a list of alternative
  cards (image / name / muscle / equipment); tapping a card jumps the same
  sheet to that exercise's detail.
- Add-to-Workout flow re-uses the existing swap pipeline: in both the
  active-program and no-active-program cases, route to
  `/customize-plan?addExercise=<id>` with an instructional toast.
  Customize Plan reads `?addExercise` and either (a) shows a volt-accent
  banner ("Adding to workout: <name>") that auto-clears once the swap
  mutation succeeds, or (b) when no program is active falls through to
  its own "Browse Programs" empty state. The actual mutation is the
  existing `POST /api/user-programs/:id/swaps`.
- Favourites are local-only (persisted in `localStorage` under
  `volt:exercise-favs`).
- Fixed a pre-existing Rules-of-Hooks violation in `customize-plan.tsx`
  (`useQuery` inside `.map(uniqueDays)`) by switching to `useQueries`.

## User Preferences
- Dark-themed, premium aesthetic for gym use
- Large touch targets for mobile gym use
- Simple navigation with bottom nav bar
