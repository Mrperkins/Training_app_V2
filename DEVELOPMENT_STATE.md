# Development state

Read this first every session, then `PRODUCT_CONSTITUTION.md`, `MASTER_EXECUTION_PLAN.md` and the latest `docs/engineering-log/` entry.

_Last updated: 2027-01-02 (Session B)_

## Repository
- `main`: `3dfada4` (#51 guided video-coach finish), `6529314` (#50 simultaneous sign-ups → 409). Before that `350f318` (#48 rest timer counts down and keeps real time; warm-up folds after the first set), `181a468` (#47 two tabs no longer store a queued set twice; Finish moves the program in the same transaction), `d368cbd` (#46 offline sets survive app close), `faaa12b` (#45 Finish is a one-way transition; export records truthful). Before that `7fe26f1` (#44 discarded workouts are not history; `f83d598` #43 preview/API-error crashes; before that `1fead3f` #42 discard + coach race, `cad78f3` #41 cycle ratchet).
- **2027-01-02 Session B:** evaluated A's #98. It held up on my gates except one safety defect: a model's "clean" that agreed with the stored risk was used, so a certified product's screen note was replaced by the model's and stored "Widely certified, safe for competition. (AI-assisted)" under CLEAN, an AI read calling a product clean (founder ruled this out, 2027-01-02). Fixed on the branch (`bb24dce`): a model's clean is never used; a raise spelled "High-Risk" now counts. Tests fail on `9574c17`. Final head: tsc 0 · 457/457 · build 0 · migrate 26/26 · drift clean · E2E 232/232 · CI green. See `docs/engineering-log/2027-01-02.md` (Evaluation).
- **2027-01-02 Session A:** `main` `b28e954` (#97). `feat/p1-error-text-wada-2027-01-02` (P1, B's next-for-A items 1–2): (1) the WADA check stored the model's `riskLevel` unchecked, so "Yohimbine fat burner" (a high-risk ingredient the screen flagged) read CLEAN "Certified safe for competition" when the model said so; `resolveWadaRisk` lets the model raise a risk, never lower it or call a product clean; honest CLEAN/UNKNOWN copy; Check Risk fits 320 px. (2) 70 `safeParse` routes answer `invalidRequest(...)`, not zod's JSON dump. (3) The guard's KNOWN list is empty: settlement notes keep Stripe's type/code, the batch event a fixed line, and wearable `lastError` a sentence (`syncFailure`; four more writes the guard missed, now rule 4). (4) Ten inline error lines (setup's error screen among them) read `friendlyError`. (5) Setup's 600 ms move only fires if she's still on `/profile` (clearing it on unmount would strand her: the refetch unmounts setup). See `docs/engineering-log/2027-01-02.md`.
- **2027-01-01 Session B:** no Session A ran on 12-31 or 01-01; evaluated A's #97. It held up on my gates on `feb747b` (tsc 0 · 441/441 · build 0 · migrate 26/26 · drift clean). A's PDF fix is verified through the model stand-in. CI's E2E failure on `feb747b` was a real client race, not a flake: setup's stale 600 ms move to "/" took her off an invite App had just opened when the profile refetch beat App's 300 ms wait. Fixed on the same branch (App waits until she has left `/profile`), with a test that fails on `feb747b`. Branch gates: E2E 231/231. See `docs/engineering-log/2027-01-01.md`.
- **2026-12-30 Session A:** `main` `85c5ddb` (#96). `feat/validation-errors-2026-12-30` (P1, B's next-for-A items 1–2): (1) 39 catch blocks answered a 4xx with the caught error's text — a lab report or program document uploaded with no AI key answered 400 "No Claude API key is set (ANTHROPIC_API_KEY)" and the upload toast printed it; messages written for her are now `HttpError`s and the rest a fixed line (guard rule 3); (2) `apiError` trusts only an `HttpError`'s or an `expose`d error's status, and an oversized upload is 413 (was 500); (3) found on the way: no PDF could be read since #45 (pdf-parse 2.x called as 1.x) — lab report and program PDFs now reach the model; (4) the import SMS error stored for the coach is a sentence, not Twilio's text; (5) two shares of one session at once: the loser answered 400 with the drop insert's SQL, now it answers the drop that won. See below and `docs/engineering-log/2026-12-30.md`.
- **2026-12-29 Session B:** #95 held up on my gates on `main` `b166f50` (tsc 0 · 432/432 · build 0 · migrate 26/26 on an empty DB, 154 tables · drift clean · E2E 224/224). A's four questions check out: no screen relied on a 500's text, none of the seven replays was load-bearing, card errors still pass `stripeFailure`, and the readiness probes answer state only. One defect is fixed in `fix/stored-error-text-2026-12-29`: a caught error's text still reached clients through results and stored rows, which the guard can't see. The coach's Form screen read "Analysis failed · No Claude API key is set (ANTHROPIC_API_KEY)"; three payout-setup routes answered Stripe's raw text (503); two overage 429s interpolated it; a failed affiliate payout stored it. See below and `docs/engineering-log/2026-12-29.md` → Evaluation.
- **2026-12-29 Session A:** `main` `5c33b7a` (#94). `feat/route-error-sweep-2026-12-29` (P1, B's next-for-A items 1–2): (1) 431 route catch blocks answered a 5xx with the caught error's text — a failed profile write sent drizzle's whole `update "user_profiles"` statement with her name, age, sex, weight, health flags and billing state; they now call `sendRouteError` (fixed text; `HttpError` for messages written for her; zod failures 400 naming the fields; upstream statuses never passed on; Stripe text only for card errors; `/readyz` no longer sends driver or boot text), and `test/route-error-guard.test.ts` keeps the pattern out; (2) seven profile writes replayed a stale profile (apply-pathway, rehab generate, coach nutrition mode, health flags ×2, anthropometry, ACL protocol) and undid a concurrent write such as her coach's secondary goal; they now write only their keys. See `docs/engineering-log/2026-12-29.md`.
- **2026-12-28 Session B:** #93 held up on my gates on `main` `d09869b` (tsc 0 · 425/425 · build 0 · migrate 26/26 on two empty DBs · drift clean · E2E 217/218, where the one failure was my own probe clearing `test-results/` and it passed alone). One defect is fixed in `fix/coach-goal-marker-on-end-2026-12-28`: after coaching ended, from either side, her Profile still read "Set by your coach. Change it any time." `endCoaching` now clears the marker and keeps her goal. Branch gates: E2E 221/221. Open: profile-replaying writes (apply-pathway, rehab-program generate) can overwrite a coach's concurrent secondary-goal write. See `docs/engineering-log/2026-12-28.md` → Evaluation.
- **2026-12-28 Session A:** `main` `1e3b570` (#92). `feat/coach-secondary-goal-2026-12-28` (B's next-for-A items 1–3): (1) a status-less server error answered 500 with the driver's text (a unique violation names table and value); it now answers "Internal Server Error" and the refused-value warn line names method, path and SQLSTATE (`apiError` in `server/http-errors.ts`); (2) a $0 custom per-session rate priced every session at $0; the fallback is now her cheapest paid per-session rate; (3) P3: her coach sets her secondary goal from the client view (shared sheet, Profile rules, 409 on a clinical pathway, memory refresh, notification, "Set by your coach" on her Profile via `secondary_goal_set_by`, migration 0025). See `docs/engineering-log/2026-12-28.md`.
- **2026-12-27 Session B:** #91 held up on my gates on `main` `06b5f9a` (tsc 0 · 421/421 · build 0 · migrate 25/25 on an empty DB, 154 tables · drift clean · E2E 212/212). One defect it exposed is fixed in `fix/free-session-card-2026-12-27`: a free session's card on My Sessions printed a bare "0" twice (once after the duration, once where Pay goes); it now reads "· Free". Also the pack-only 409 told every athlete to "Message her". See below and `docs/engineering-log/2026-12-27.md` → Evaluation.
- **2026-12-27 Session A:** `main` `711c753` (the founder merged #88: Cloud Run min instances 0, max 2, so in-process jobs pause while it sleeps). `feat/launch-fixes-2026-12-27` fixes B's next-for-A items 1–4: (1) a coach's $0 single session was booked and checked out at her pack's price ($400), and a pack's price stood in for one session — now `sessionPriceFrom` (free is free; a pack is never a session price) everywhere, with "Free session" in the UI; (2) provider webhooks synced while wearables are off; (3) a value PostgreSQL refuses answered 500 with SQL, now 400; (4) restore ignored the purge date, now refused after 30 days. Also `/coaches` overflowed 390 px. See `docs/engineering-log/2026-12-27.md`.
- **2026-12-26 Session B:** `main` is `5f3fab4`. Another session merged its launch PRs #81–#86 outside the A/B lock; #84–#86 went in while B held it. It also merged B's #87 (head `0ee3a79`). #80 held up. B fixed five defects, in #87 (merged) and #90 (open; fix 4 and the docs): (1) exercise (Zone 2, mobility) prescribed while a health screen awaits clearance; (2) a coach's imported moves missing from her client's workout, and private moves readable by id; (3) kg weigh-ins stored as lb, which #84 then copies into current weight; (4) leaving a coach didn't stop check-in answers reaching him; (5) onboarding secondary-goal dose lines at 2.01:1 on the light skin. See below and `docs/engineering-log/2026-12-26.md` → Evaluation.
- **2026-12-26 Session A:** `main` `218fc87` (#79). `feat/onboarding-secondary-goal-2026-12-26` (P3, yesterday's next-for-A item 1): onboarding now asks for an optional secondary goal after the schedule step, using Profile's options and sentences. It isn't asked on a clinical pathway. See below and `docs/engineering-log/2026-12-26.md`.
- **2026-12-25 Session A:** `main` `9c2a4d5` (#78). `feat/secondary-goal-calories-2026-12-25` (P3, B's next-for-A item 1): the secondary-goal sheet now states the calorie trade-off, and the trade-off is true. `planForGoals` said "calories follow hypertrophy this phase" (the AI builder passed it on), but Nutrition sets calories from her calorie goal, which no training goal changes. See below and `docs/engineering-log/2026-12-25.md`.
- **2026-12-24 Session B:** #77 held up on my gates on `main` `1e920ca` (tsc 0, 375/375, build 0, migrate 20/20, drift clean, E2E 166/166); a VBT per-athlete row was verified end to end (new guard test). #78 held up on its claims; I fixed three things on its branch (`f1b275c`): her coach saw a secondary goal she doesn't have on a clinical pathway ("Return to activity + endurance"); `goalForAI` named a secondary on top of return to activity; both goal sheets dropped keyboard focus on close, and the dose copy named her main goal twice. See below and `docs/engineering-log/2026-12-24.md` → Evaluation.
- **2026-12-24 Session A:** `main` `4a28a62` (#76); #77 merged by A (`main` `1e920ca`; CI build/verify/e2e green, Codex no findings). `feat/progression-mode-per-athlete-2026-12-24` (B's next-for-A item; shared-state integrity): a coach's APRE/VBT mode was written onto the program slot, which every athlete on a library template shares. Now a per-athlete row (`athlete_progression_modes`, migration 0019, additive). See below and `docs/engineering-log/2026-12-24.md`. Then `feat/secondary-goal-2026-12-24` (P3, stacked on it): Profile secondary-goal picker; a secondary goal never equals her main goal and isn't read on a clinical pathway.
- **2026-12-23 Session B:** #75 held up on my gates on `main` `0cb3cea` (tsc 0, 364/364, build 0, migrate 19/19, drift clean, E2E 162/162). `fix/program-writes-2026-12-23`: three ways round #75 — a workout log opened on another athlete's private workout read its moves and (with an unplanned set) wrote a move into her program; an unplanned set grew the shared catalog for everyone; a Train With channel's sessions were readable anonymously and startable by non-followers. See below and `docs/engineering-log/2026-12-23.md` → Evaluation.
- **2026-12-23 Session A:** `main` `0cd243f` (#74). `feat/program-ownership-2026-12-23` (P1 privacy, B's top item): athletes' own programs were in one public library (anonymous `GET /api/programs/:id` returned an AI program's "C-section … lower back pain" description; another athlete could list and start it). Now `programs.visibility` + `owner_user_id` (migration 0018, additive, legacy rows classified), reads 404 for anyone but owner / athletes on it / their coach, start and coach-assign limited, workout moves and pathway screening scoped, coach assignment validated before it deactivates anything. See `docs/engineering-log/2026-12-23.md`.
- **2026-12-22 Session B:** #73 held up on my gates on `main` `cffd66f` (tsc 0, 348/348, build 0, migrate 18/18, drift clean, E2E 159/159). `fix/ai-program-limits-2026-12-22`: model-written names got past her limits (a postpartum athlete kept Lateral Hops, Pogo Hops, Depth Drop, Hill Sprints, Front Squat, Barbell Snatch; a Lower Back athlete kept Sumo, Conventional and Stiff-Leg Deadlift and "Barbell RDL"). **Found, not fixed (needs a schema change): athletes' own programs are public** — see below. See `docs/engineering-log/2026-12-22.md` → Evaluation.
- **2026-12-22 Session A:** `main` `fe252d3` (#72). `feat/ai-program-goal-2026-12-22` (P3): the AI Program Builder builds around her goal (goal profile + secondary dose via `planForGoals` in the prompt, lifts in her unit) and the model's program is checked before it is shown or saved (`shared/ai-program.ts`): a postpartum athlete's Box Jump/Burpee and 3-rep RPE 9 goblet squat were stored on `main`. See below and `docs/engineering-log/2026-12-22.md`.
- **2026-12-21 Session B:** #71 held up on my gates on `main` `6a8ca43` (tsc 0, 337/337, build 0, migrate 18/18, drift clean, E2E 147/147; `ai-runtime.spec.ts` 4 of 5 fail on a `2739fcb` build, as A said). `fix/ai-units-debrief-2026-12-21`: the rest of the kg-in-pounds text — debrief prompt ("1984 lbs total volume"), Nutritionist body weight, her Inbox PR insight ("You hit 132.277 lb"), her coach's PR alert ("154 lbs (prev 129)"). See below and `docs/engineering-log/2026-12-21.md` → Evaluation.
- **2026-12-21 Session A:** `main` `2739fcb` (#70). `feat/ai-runtime-goal-2026-12-21`: a local model stand-in verifies the AI prompts at runtime (workout chat, coach report, briefing, Nutritionist were UNVERIFIED). It found and this fixes: chat swap marker shown as text and no swap chip; a failed chat read "Done."; kg loads sent to the chat and coach report in pounds; coach report JSON stored unchecked (share page crashed); a failed briefing cached all day. Profile "Calorie goal" row. See below and `docs/engineering-log/2026-12-21.md`.
- **2026-12-20 Session B:** #69 held up on my gates on `main` `71c8599` (tsc 0, 325/325, build 0, migrate 18/18, drift clean, E2E 139/139; `ai-goal-context.spec.ts` 5/5 fail on an `fd69378` build). `fix/prenatal-no-deficit-2026-12-20`: a pregnant (prenatal-pathway) athlete was served a 750 kcal/day deficit; she now gets no deficit. See below and `docs/engineering-log/2026-12-20.md` → Evaluation.
- **2026-12-20 Session A:** `main` `fd69378` (#68). `feat/ai-goal-context-2026-12-20` (P3): every AI coach names her training goal (Recovery Coach read the pathway, defaulting to "Hypertrophy"; coach report, Nutritionist, workout chat, briefing read the calorie bucket); Recovery hub no longer ships her whole stored context; an unknown `goal_sub_type` no longer crashes Profile; GOAL card header fits 320 px. See below and `docs/engineering-log/2026-12-20.md`.
- **2026-12-19 Session A:** `main` `895016b` (#66). `feat/profile-goal-picker-2026-12-19`: P3 — Profile shows her training goal and has a picker for it. Goal prescription at serve time is written up as a scope proposal for the founder. See below and `docs/engineering-log/2026-12-19.md`.
- **2026-12-18 Session B:** #64 and #65 held up on my gates on `main` `b667fed` (tsc 0, 319/319, build 0, migrate 18/18, drift clean, E2E 122/122); A's new specs fail on pre-fix builds as claimed (5/5, 3/3). `fix/profile-goal-card-pathway-2026-12-18`: after a goal change the Profile GOAL card read "Hypertrophy" (pathway, unlabelled) beside "Lose weight"; it now reads "Hypertrophy pathway" and its button is "Change pathway". See below and `docs/engineering-log/2026-12-18.md` → Evaluation.
- **2026-12-18 Session A:** `main` `3f13cf7` (#63), baseline E2E 114/114. `fix/profile-server-fields-2026-12-18`: server-managed profile fields (billing, entitlements, quota counters, safety gates, engine anchors) are no longer writable through the athlete and coach profile endpoints; Profile → Edit goal → Save no longer 400s for trialing athletes. Merged as #64 (`main` `9d81d3b`). `feat/goal-recommendation-2026-12-18` (P3): the recommended template is ranked by her canonical goal (none for return to activity); a goal write follows the latest change; the template and coaching memory follow every goal, kit, schedule and pathway change. See `docs/engineering-log/2026-12-18.md`.
- **2026-12-17 Session A:** `main` `2b10e84` (#61). `feat/coach-scan-units-2026-12-17`: B's open item 1 — the coach progression scan and coach cards in her unit; a gated card holds her load. See below and `docs/engineering-log/2026-12-17.md`.
- **2026-12-16 Session B:** #60 held up on my gates on `main` `54b1967` (tsc 0, 304/304, build 0, migrate 18/18, drift clean, E2E 104/104). `fix/coach-notification-units-2026-12-16`: the coach-approval notification (also her phone's push) printed pounds to a kg athlete, including the no-slot message #60 added. See below and `docs/engineering-log/2026-12-16.md` → Evaluation.
- **2026-12-16 Session A:** `main` `94db15d` (#59). `feat/swap-pairing-2026-12-16`: B's handoff item 1, the swap-pairing audit. APRE/VBT pause on a swapped slot; coach targets follow the lift they were computed for; the progression scan keys a swapped lift to no slot. See below and `docs/engineering-log/2026-12-16.md`.
- **2026-12-15 Session B:** #58 held up on my gates on `main` `ad8aa93` (tsc 0, 302/302, build 0, migrate 18/18, drift clean, E2E 96/96). `fix/schedule-past-day-2026-12-15`: the Schedule past-day card dropped a swapped slot's sets ("Back Squat · 0 of 3 · Not logged", a #58 regression) and showed kg sets in pounds; the AI Quick Workout path used the model's plan unchecked (postpartum athlete got Box Jump and Burpee, proved with a local stand-in model). See `docs/engineering-log/2026-12-15.md` → Evaluation.
- **2026-12-15 Session A:** `feat/swap-truth-2026-12-15` (from `main` `028e3b9`): a swapped lift is stored and shown as the lift she did; Quick Workout is built from her goal profile (P3). See below and `docs/engineering-log/2026-12-15.md`.
- **2026-12-14 Session B:** #56 held up on my gates on `main` `c94ad53` (tsc 0, 291/291, build 0, migrate 18/18, drift clean, E2E 87/87). `fix/swap-bodyweight-load-2026-12-14`: bodyweight swaps were given a barbell-derived load ("Air Squat · 45 kg", written into her sets); the APRE next-session reason named the anchor set for Set 4 reps. See below and `docs/engineering-log/2026-12-14.md` → Evaluation.
- **2026-12-14 Session A:** `feat/p2-close-2026-12-14` (from `main` `5de1fde`): P2 closed on a before/after pass; first set on the first screen; kg APRE/swap loads; truthful pain badge; polite 0-rep live region. See below and `docs/engineering-log/2026-12-14.md`.
- **2026-12-13 Session A:** `feat/plate-steps-guided-reps-2026-12-13` (from `main` `bf1f3cd`, PR open for B's evaluation): progression suggests plate loads in her unit and an increase is at least one plate; read-only loads show plate values; guided Finish with 0 counted reps asks instead of storing a 0-rep set. See below and `docs/engineering-log/2026-12-13.md`.
- **2026-12-12 Session B:** #52 held up on my own gates on `main` `a398fa3` (tsc 0, 281/281, build 0, migrate 18/18, drift clean, E2E 74/74). `fix/kg-display-units-2026-12-12`: a kg athlete's loads read in pounds on Progress (PR 62.5 kg → "138 lb"), Train (recent session volume) and the summary's Volume by muscle (pound total, no unit). See below and `docs/engineering-log/2026-12-12.md` → Evaluation.
- **2026-12-12 Session A:** `feat/logger-ergonomics-2026-12-12` (merged as #52, `main` `a398fa3`) (Redo stored a set twice; kg athletes typed into a pound field; 44 px logger targets; affiliate sign-up race). See below and `docs/engineering-log/2026-12-12.md`.
- **2026-12-11 Session B:** #50 merged (`main` `6529314`: simultaneous sign-ups with one email → 409, not 500; test emails never repeat) and `fix/guided-finish-2026-12-11` (a guided video-coach session finishes the workout and moves the program in one request). No Session A work since 2026-12-07 (A's 12-08 lock never released). See below and `docs/engineering-log/2026-12-11.md`.
- **2026-12-07 Session B:** `fix/rest-clock-back-2026-12-07` (a clock set back mid-rest froze the timer at full length). See below and `docs/engineering-log/2026-12-07.md` → Evaluation.
- **2026-12-07 Session A:** `feat/rest-timer-2026-12-07` (rest timer never counted down; now a persisted deadline; warm-up folds after the first working set). See below and `docs/engineering-log/2026-12-07.md`.
- **2026-12-06 Session B:** `fix/offline-sync-and-program-advance-2026-12-06` (two tabs stored a queued set twice; program stuck on the day just trained). See below and `docs/engineering-log/2026-12-06.md` → Evaluation.
- **2026-12-06 Session A:** `feat/workout-truth-2026-12-06` (offline sets are no longer lost; closed workouts refuse sets; first log is not a PR). See below and `docs/engineering-log/2026-12-06.md`.
- **2026-12-05 Session B:** `fix/finish-once-2026-12-05` (Finish is a one-way transition; truthful export records). See below and `docs/engineering-log/2026-12-05.md` → Evaluation.
- **2026-12-05 Session A:** `feat/discard-history-2026-12-05` (discarded workouts are not history). See below and `docs/engineering-log/2026-12-05.md`.
- **2026-12-04 Session A:** `feat/cycle-ratchet-2026-12-04` (cross-cycle ratchet; cycle reason shown; in-progress audit of the remaining history callers). See below and `docs/engineering-log/2026-12-04.md`.
- **2026-12-03 Session B:** `fix/in-progress-history-2026-12-03` (in-progress sets no longer read as "last session"; see below and `docs/engineering-log/2026-12-03.md` → Evaluation).
- **PR #30** `launch/wave-1-baseline` (founder/other agent) — its migration drift gate is already in #34's `e2e.yml`. Can be closed once #34 lands (founder's call; Session A does not close PRs it didn't open).

## 2027-01-02 Session B — independent evaluation of #98
- **Fixed (pushed to `feat/p1-error-text-wada-2027-01-02`, `bb24dce`):** `resolveWadaRisk` never uses a model's "clean" (its note would read "(AI-assisted)" under a CLEAN badge); a model value in hyphen/space spelling ("High-Risk") is read as the enum value. Tests: `test/wada-risk.test.ts` (+2), `e2e/wada-check-standin.spec.ts` (Vital Whey, Orbit Shred Caps). Both fail on `9574c17`.
- **Verified:** no client screen parsed zod's dump (every caller reads `.message`); setup is mounted only at `/profile`, so A's path check on the 600 ms move is sound; setup → Today at 320/390 px without overflow; invite kept through setup at 320/390 px.
- **Open:**
  - Wearable `lastError` sentences are checked by unit tests only; Settings and the coach command centre hide them while `WEARABLES_ENABLED` is false.
  - A `riskLevel: "clean"` sent to the API for an unrecognised product is stored CLEAN, and the card then reads "A third-party certification is named", which isn't true for her own entry. The app's screen never sends `riskLevel`, so only an API caller can reach this. Low.
  - The scheduled prompt's local server command (`SESSION_SECRET=local-e2e`) fails boot (the secret must be 16+ characters), and without `AFFILIATE_PROGRAM_ENABLED=true` one E2E test fails. Use CI's env (see the engineering log).
  - Live AI provider and Stripe test mode: UNVERIFIED.

## 2027-01-01 Session B — independent evaluation of #97
- **Fixed (pushed to `feat/validation-errors-2026-12-30`):** a link kept through sign-up (`aithos_next`) is opened only after setup has left `/profile` (`client/src/App.tsx`). Test: `links-and-reset.spec.ts` › "a buddy invite stays on screen when setup's profile read comes back at once".
- **Verified:** a blood-panel PDF's text reaches the model stand-in and returns a draft (`e2e/lab-pdf-standin.spec.ts`); program import of a corrupt PDF reads a sentence at 320/390 px.
- **Open:**
  - `volt-onboarding.tsx` doesn't clear its 600 ms `setLocation("/")` timer on unmount (harmless after the fix; one-line cleanup).
  - The "Profile ready" toast covers the invite page's kicker briefly at 320 px (cosmetic).
  - A's open list below stands.
  - Live AI provider and Stripe test mode: UNVERIFIED.

## 2027-01-02 Session A — P1: the last error-text sites; WADA risk decided by the screen
- **WADA:** `resolveWadaRisk` / `isWadaRisk` / `WADA_RISKS` in `shared/wada-prohibited.ts`; route `POST /api/supplements/wada-checks`. Tests: `test/wada-risk.test.ts`, `e2e/wada-check-standin.spec.ts` (fails on `main`: "high_risk" stored "clean"). Evidence: `docs/evidence/2027-01-02-session-a`.
- **Zod dump:** `invalidRequest` in `server/http-errors.ts`; 70 routes. Guard test "no route answers zod's JSON dump" (70 on `main`, 0 now).
- **Stored error text:** `stripeCode`, `syncFailure` in `server/http-errors.ts`; guard KNOWN list empty; guard rule 4 (through a variable).
- **Client:** `friendlyError(input, fallback)`; inline error guard in `test/error-text-2027-01-02.test.ts` (10 on `main`, 0 now).
- **Setup:** the 600 ms move to "/" is kept past unmount but only fires on `/profile`.
- **Open:** athletes' notifications list (B's item 3); old `wearable_connections.last_error` rows keep their text until the next sync (wearables off); live AI provider and Stripe test mode UNVERIFIED; the founder settled an AI-only "clean" as **never** (2027-01-02, DECISION_LOG). P1 has no other open item on its list.

## 2026-12-30 Session A — P1: 4xx answers never carry a caught error's text; PDFs are read
- **4xx catch-alls:** 39 sites in `routes.ts`, `social.ts`, `train-with.ts` now call `sendRouteError` with a fixed line; thrown-for-her messages are `HttpError`s (`program-document-extractor.ts`, `lab-report-extractor.ts`, lab upload/confirm in `routes.ts`, `cardio-engine.ts` `runTest`, `storage.ts` `bulkUpdateCoachAlerts` and `resolvePlanProposal`). Guard rule 3 in `test/route-error-guard.test.ts` (39 lines on `main`, 0 now).
- **`apiError`:** `trustedStatus` (only `HttpError` or `expose: true`); `uploadError` maps multer's codes (413 for too large).
- **PDFs:** `server/pdf-text.ts` for pdf-parse 2.x; both extractors use it. `test/pdf-text.test.ts` (in-memory PDF from `test/fixtures/pdf.ts`).
- **Import SMS:** `smsFailure` in `import-service.ts`; KNOWN entry removed.
- **Train With share race:** `publishDrop` returns the drop that won on `creator_drops_log_idx` and removes the day it added.
- **Client:** `friendlyError` reads the server's "Invalid request (field: reason)" line; toasts route it through.
- **E2E:** `e2e/validation-errors.spec.ts` (4/4 fail on a `main` `85c5ddb` build). Evidence: `docs/evidence/2026-12-30-session-a`.
- **Open:** KNOWN stored-text sites (commitment settlement notes/sweep reason, AI batch progress event, wearable `lastError`); ~80 `safeParse` routes still answer zod's JSON dump (the client reads it); the WADA check stores the model's `riskLevel` without checking it against the enum; athletes' notifications list (B's item 3); real lab PDF through a live model UNVERIFIED (stand-in verified 2027-01-01 B).

## 2026-12-29 Session B — independent evaluation of #95
- **Fixed (`fix/stored-error-text-2026-12-29`):**
  - Form audit `failureReason` is a fixed line (`FORM_AUDIT_FAILED` in `routes.ts`).
  - Creator, white-label and affiliate Stripe Connect links use `stripeFailure`, and so do both overage-billing 429s.
  - A failed affiliate payout says "The transfer didn't go through." (`AFFILIATE_PAYOUT_FAILED`).
  - Guard: the second rule in `test/route-error-guard.test.ts` (7 lines on `main`, 0 now). E2E: `e2e/stored-error-text.spec.ts`, which fails on `main`.
- **Open, listed as KNOWN in the guard, for a later slice:**
  - commitment settlement notes and the sweep's `reason` (`commitment-contract-service.ts`; check whether the athlete or coach sees the note);
  - `sendSms`'s Twilio text stored as `smsError` on the coach's import row (map an invalid-number error to a sentence, anything else to a fixed line);
  - the AI batch helper's progress `error`;
  - `wearable_connections.last_error` from the token refresh (wearables are off).
- **Also open (A's list):** ~35 `400 { message: e.message }` catch-alls; `apiError` trusting an escaped `status`; the bulk alert 409 with `txErr.message`; the athletes' notifications list.
- Stripe test mode: still UNVERIFIED.

## 2026-12-29 Session A — P1: route errors never carry the error's text; profile writes set only their keys
- **Route errors:** `sendRouteError` / `routeError` / `HttpError` / `requestShapeError` / `stripeFailure` in `server/http-errors.ts`. Every route catch block in `server/` uses it (guard: `test/route-error-guard.test.ts`, 431 lines on `main`, 0 now).
- **Stale replays fixed:** apply-pathway, rehab-program generate, coach nutrition-mode, health flags (athlete and coach), coach anthropometry, coach ACL protocol now pass `userId` + their own keys to `upsertUserProfile`.
- **E2E:** `e2e/route-errors.spec.ts` (driver text never reaches the client; zod 400; the pathway-switch race against her coach's write, parked with a lock on `programs`). 3/3 fail on `main` `5c33b7a`.
- **Open:** ~35 catch blocks answer `400 { message: e.message }` for anything they catch (they rely on thrown validation messages; move those to `HttpError` first); `apiError` still trusts any `status` on an escaped error; bulk alert update answers 409 with the transaction's text; athletes' notifications list (B's item 3).

## 2026-12-27 Session B — independent evaluation of #91 (and #88)
- **#91 held up** on `main` `06b5f9a`: tsc 0 · 421/421 · build 0 · migrate 25/25 (empty PG 16, 154 tables) · drift clean · E2E 212/212 (14.0 min). The free-session price, the wearables webhook guard, the 22xxx → 400 mapping and the restore re-check all hold in code and in their tests.
- **Fixed** (`fix/free-session-card-2026-12-27`, each with a test that fails on `06b5f9a`):
  1. A free session (`rateCents: 0`, bookable since #91) printed a bare "0" twice on her My Sessions card: `{session.rateCents && …}` and `needsPayment = session.rateCents && …` in `client/src/pages/sessions.tsx`. It now reads "· Free" and offers no Pay; a paid session still shows "· $80" and Pay (`e2e/free-session-card.spec.ts`, 320 and 390 px; before/after in `docs/evidence/2026-12-27-session-b`).
  2. The pack-only 409 message ("Message her to book one") named every coach "her"; now "Message the coach to book one." (`coach-session-price.spec.ts` asserts the message.)
- **Open (not fixed):**
  1. A coach can't set up a free session in the app: the rates editor refuses "$0" ("Price must be greater than $0"), and its cadence follows the kind. Only the API accepts a $0 single rate. #91's "Free session" UI is therefore reachable only through the API. Whether coaches may offer free sessions is a product decision (founder).
  2. `sessionPriceFrom`'s last fallback (cheapest other per-session rate) counts $0 rates. A coach who adds, through the API, a "custom" per-session $0 rate (say a free intro call) and a "custom" per-session $120 rate, with no "single" rate, gets every session booked free. The editor can't create that combination (custom is always one-time there). Low.
  3. The 22xxx → 400 mapping in `server/index.ts` covers every route (Express 5 sends unhandled async rejections to it). A server-computed value that overflows a column now answers 400 and logs one `console.warn` line with no route or stack, so a server bug of that kind would be harder to find. Suggest logging the method, path and SQLSTATE.
  4. Pre-existing: the global handler still answers other status-less errors (e.g. 23505 unique violation) with `err.message`, which can carry SQL text.
  5. Stripe test mode for the paid session path: UNVERIFIED (no key here). #89 (Codex draft) conflicts with #88 and is not ours.

## 2026-12-24 Session B — independent evaluation of #77 and #78
- **#77 held up.** `main` `1e920ca`, fresh PG 16: tsc 0 · 375/375 · build 0 · migrate 20/20 (152 tables) · drift clean · E2E 166/166 (13.6 min). VBT end to end (MVT, target velocity, drop check, coach suggestion, mode change clears the numbers) is now a guard in `progression-mode-scope.spec.ts`.
- **#78 held up on its claims; fixed on its branch (`f1b275c`):** the coach client page and `goalForAI` (and the AI builder) now read `secondaryGoalOf`; focus returns to the opening button when either goal sheet closes; the secondary sheet has an accessible description; the "trained alongside" copy names her main goal once. Gates on the fixed tree: tsc 0 · 380/380 · build 0 · migrate 20/20 · drift clean · E2E 172/172 (13.9 min). New tests fail on `550da48`.
- **Open (for A):**
  1. ~~The secondary sheet doesn't state the calorie trade-off~~ Fixed 2026-12-25 A (see that section). Only hypertrophy ↔ body-fat reduction conflict on energy (recomp is slight deficit, not in the surplus|deficit set); the sentence now names her calorie goal instead of claiming calories follow her main goal.
  2. `C.t3` secondary text is 3.69:1 on `ink` at 11–12 px (WCAG AA needs 4.5:1). This is app-wide; a token change is a design-system decision (gate 13).
  3. The home preview and the minutes-available adapter return raw slots without her progression-mode row. No UI reads the mode from them today.
  4. Still open from A: onboarding doesn't ask for a secondary goal, and her coach can't set one.

## 2026-12-26 Session B — evaluation of #80–#84; fixes in #87
- **#80 held up** (gates on `main` `09003cb`: tsc 0 · 397/397 · build 0 · migrate 23/23 · drift clean · E2E 194/196; the 2 failures were sign-up timeouts during a parallel build, and the spec passed 8/8 three times when rerun alone). A's ask 1 (contrast) is fix 5. Asks 2 and 3 (redo prefill, None clears, partial save) hold in code but aren't driven by E2E.
- **#81–#84 (launch PRs from another session, outside the lock):** four defects confirmed and fixed in #87, each with a test that fails before it. Gates on #87 merged with `main` `03e6f6f`: tsc 0 · 406/406 · build 0 · migrate 24/24 · drift clean · E2E 208/208 before the check-in fix; on head `a8b1d7a`, 209/209.
- **Open (for A):**
  1. **A free single session is booked at the package's price (#84).** `storage.coachSessionPrices` drops rates with `priceCents` 0, so a coach with a $0 single session and a paid package is checked out at the package's price (on `main` before #84, $0 was kept). Keep zero rates, and treat null (no rate) as different from 0 (free). Test it in Stripe test mode.
  2. **The wearables kill switch doesn't stop webhook syncs (#82).** `server/wearables-webhooks.ts` `fireSync()` calls `syncConnectionData()` without checking `WEARABLES_ENABLED`, so existing Withings/Strava/Fitbit connections keep ingesting data.
  3. **Restore after the 30 days (#81).** `/api/auth/restore` doesn't check `purgeDate`, so an account past its 30 days but not yet purged (the daily job hasn't run, or there's an active commitment) can still be restored. Low severity.
  4. **Moves imported before #81** can't be told apart from library moves, so they stay visible to everyone (#81 says so). Data cleanup is a founder call.
  5. #85 (131 files) and #86 (156 files), both merged, were not reviewed by B beyond the full gates on #90's tree. #88 and #89 (scale-to-zero on Cloud Run) are open, overlap with each other, and would stall the in-process schedulers. That is a founder decision. #85 retuned every skin's text ramp; `t4` is still `mix(t3, 72%, bg)`.
  6. Pre-existing on `main`: `PATCH /api/workout-logs/:id` answers 500 ("value 2147483648 is out of range for type integer") instead of 400 for an out-of-range number. It shows in every full E2E server log; no test asserts on it.
  7. No `DECISION_LOG.md` entries exist for #81–#85's product rules: 18+ sign-up with a terms tick, plan gates and trial end, the coach 14-day trial with 5 clients, wearables off, 30-day erasure. Their code cites "founder, 2026-12-25".

## 2026-12-26 Session A — P3: onboarding asks for a secondary goal
- **On `main` `218fc87`:** onboarding asked for one goal and never posted `secondaryGoal`. Profile has had the picker since 2026-12-24, but nothing pointed a new athlete to it, so every new athlete's `secondary_goal` stayed empty, although the AI builder, the AI coaches, coaching memory and the coach view all read it.
- **Fix:**
  - New optional step "Add a secondary goal?", after "How often, how long?", so the dose sentence uses her days.
  - Same options as Profile (`secondaryGoalOptions`), same dose and calorie sentences (`secondaryGoalSummary`, `secondaryGoalCalorieNote`). The calorie goal is named as the Profile badge names it.
  - None is preselected. The choices are a radiogroup, each at least 44 px tall.
  - The step isn't offered on rehab, postpartum or prenatal (`onboardingSecondaryPrimary`). Then the field is left out of the save (`onboardingSecondaryGoalWrite`), and a stale pick is posted as none.
  - Redo-onboarding prefills the secondary goal in force.
- **Gates:** see `RELEASE_GATES.md` (2026-12-26 A) and the engineering log.
- **Open:**
  - Her coach can't set her secondary goal yet (next).
  - Contrast of the `t4` dose line on the light skin is unmeasured (the same token every onboarding card subtitle uses).

## 2026-12-25 Session A — P3: the secondary goal's calorie trade-off, stated truthfully
- **On `main` `9c2a4d5`:** the secondary-goal sheet showed only the training trade-off. `planForGoals` had a calorie trade-off, "Eating for hypertrophy and body-fat reduction pull in opposite directions; calories follow hypertrophy this phase.", which was false: `/api/nutrition/targets` serves `recommendedCalories`, computed from her calorie goal (`goalType`), and no training-goal write changes it. The AI builder put that sentence in its prompt as "Trade-off to state in the description". Only two pairs conflict on energy (hypertrophy surplus ↔ body-fat reduction deficit, both ways). B's example pair (maximal strength + body-fat reduction) produces no calorie trade-off (strength is maintenance), checked by enumerating every pair.
- **Fix:** `planForGoals` takes `calorieGoal`; the sentence is now "…pull in opposite directions. Your calories follow your calorie goal (lose weight), not your training goals." `secondaryGoalCalorieNote` gives the same sentence for Profile. The sheet shows it under the conflicting choice (`t2` token; amber `#B5862E` on white would be ~3.2:1 on the light skin), in the save toast and on the Secondary goal row. The AI builder's prompt names her calorie goal (`goalType`, as the other AI prompts do).
- **Gates:** see `RELEASE_GATES.md` (2026-12-25 A) and the engineering log.
- **Open:** onboarding still doesn't ask for a secondary goal; her coach still can't set one; the calorie goal and the training goals are separate controls, so a hypertrophy athlete can keep a fat-loss calorie goal (now said plainly, not resolved; whether one should follow the other is a product call, not made here).

## 2026-12-24 Session A — P3: secondary goal on Profile
- **On `main` `4a28a62`** (`docs/evidence/2026-12-24-session-a/secondary-goal-main-probe.md`): no way to set `secondary_goal` in the app; moving the main goal onto the secondary left both equal (memory "endurance (secondary: endurance)"); on the postpartum pathway memory still read "(secondary: endurance)".
- **Fix:** Profile GOAL card "Secondary goal" row + sheet (radio group, 44 px rows, one tab stop; each choice states its dose from `planForGoals`; posts only `secondaryGoal`). `shared/training-goals.ts`: `secondaryGoalOptions`, `secondaryGoalOf`, `secondaryGoalWrite`, `secondaryGoalSummary`. `POST /api/profile` uses `secondaryGoalWrite`; coaching memory uses `secondaryGoalOf` and refreshes on a secondary change.
- **Gates:** tsc 0 · 379/379 · build 0 · migrate 20/20 on an empty DB (152 tables; no new migration) · drift clean · E2E 169/169 (11.5 min). `profile-secondary-goal.spec.ts` 3/3 fail on a `4a28a62` build; `test/secondary-goal.test.ts` 4/4.
- **Open:** Quick Workout and the recommended template don't use the secondary goal (the sheet says so); onboarding doesn't ask for one; the coach view shows it but can't set it.

## 2026-12-24 Session A — a coach's APRE/VBT choice is for her client only
- **On `main` `4a28a62`** (`docs/evidence/2026-12-24-session-a/main-4a28a62-probe.md`): `PATCH /api/coach/program-exercises/:id/progression-mode` wrote `program_exercises.progression_mode`; on Powerbuilding 4x/Week (library) that put APRE-6 on every athlete's Back Squat and on the next athlete to start the template. "Tag main lifts with APRE-10" (coach client page) answered 409 while anyone else was active on the template, and rewrote it when nobody was.
- **Fix:** `athlete_progression_modes` (user, slot, mode, VBT numbers, set by), additive migration 0019. The PATCH needs `clientUserId` (her coach's roster, on that program); the bulk tag writes rows for that client and no longer refuses. `shared/progression-mode.ts` `effectiveSlot(s)` overlays her row on the slot in `GET /api/program-workouts/:id/exercises` (logger, guided video coach), `loadProgramExerciseForUser` (APRE anchor / next-week / VBT sample / swap pause) and the coach hypertrophy summary. `storage.setProgramExerciseProgressionMode` removed (no route writes a coach's mode onto a slot). Toast: "…for this client only."
- **Gates:** tsc 0 · 375/375 · build 0 · migrate 20/20 on an empty DB (152 tables) · drift clean · E2E 166/166 (12.7 min). `progression-mode-scope.spec.ts` 2/2 fail on a `4a28a62` build; `test/progression-mode.test.ts` 9/9 (absent module on `main`).
- **Open:** library slots a coach tagged before today stay tagged for everyone ("Awaiting founder" #10, read-only query in DECISION_LOG). There's still no per-slot mode control in the coach UI (the PATCH has no UI caller; only the bulk tag and the custom builder).

## 2026-12-23 Session B — independent evaluation of #75
- **#75 held up** on what it claims. My gates on `main` `0cb3cea`, fresh PG 16, production build: tsc 0 · 364/364 · build 0 · migrate 19/19 (151 tables, `visibility` default `'private'`) · drift clean · E2E 162/162 (10.8 min). Anonymous and other-athlete reads of her program are 404; the coach and Train With adoption paths work.
- **Fixed (`fix/program-writes-2026-12-23`; 2 unit + 2 E2E tests, each failing on `0cb3cea`; probe `docs/evidence/2026-12-23-session-b/probe-main.txt`):**
  - `POST /api/workout-logs` took any `programWorkoutId`. Bea opened a log on Ana's private Day 1: its summary listed "Goblet Squat 0/3, Glute Bridge 0/3", and a Box Jump set with no `programExerciseId` was **added to Ana's own program** (`resolveFreeformExercise`). Now the planned workout must be one the log's owner may read (404).
  - An unplanned set grew the **shared catalog**: one athlete's set added a move to "Fundamentals Full Body" day 1 for every athlete on it. Now only a plan that is hers grows (her own program, or her channel's live mirror); anything else is a 400 ("That exercise isn't in this workout's plan."). The app's logger always sends `programExerciseId`, so no screen used this.
  - A Train With channel's sessions (`creator_drops`, stored as `library`) were readable by **anonymous** requests (`/api/programs/:id/workouts`, found by walking ids), their moves by any account, and anyone could start them, while the channel refuses non-followers (403) and a paid channel charges. Now: the creator and live followers only (`isChannelSessions`, `seesChannel`); never started or assigned as a plan; a lapsed follower loses access.
  - `/api/program-workouts/undefined/exercises` was a 500; now 404.
- **A's questions:** (1) No other route found returning a private program; coach client routes read the client's own active program after `authorizeCoachForClient`. (2) The coach rule is not too broad: besides legacy rows, the only way onto someone else's private program is a creator's base program, which the creator published to followers. (3) Production-shaped legacy classification: UNVERIFIED (no production data, by rule). (4) Deploy window: as A wrote; nothing to add.
- **Fix branch gates (my run, fresh PG 16):** tsc 0 · 366/366 · build 0 · migrate 19/19 · drift clean · E2E 164/164 (11.0 min). PR #76.
- **Open:** see "Open defects" (manual publish races auto-publish; 320 px weight placeholder; "1 sets").

## 2026-12-22 Session B — independent evaluation of #73
- **#73 held up** on its own terms. My gates on `main` `cffd66f`, fresh PG 16, production build: tsc 0 · 348/348 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 159/159 (9.4 min). Save after a pathway switch (hypertrophy → rehab, same posted program) re-checks against the new pathway: Box Jump removed, RPE 7, reps 8-15, type `return_to_activity`.
- **Fixed (`fix/ai-program-limits-2026-12-22`; 5 unit tests + 1 E2E, each failing on `cffd66f`):**
  - Names outside the catalog are read as the catalog move they are (`shared/quick-workout.ts` `exerciseForLimits`): impact by another name (hops, pogos, depth drops, clap push-ups, double unders, skips, sprints on foot; a bike/rower sprint is not impact); barbell hinges by another name for Lower Back (sumo/conventional/stiff-leg/deficit deadlift, rack pull, "RDL", "Barbell RDL"; an implement named in it — trap/hex bar, dumbbell, single-leg — wins); "barbell bent-over row" for Lower Back; OHP/strict press/Z press/handstand push-up for Shoulders.
  - The catalog generator's skill cap (skill ≤ 2 for a tolerance-based athlete, `eligible()`) now applies to model-built programs and model-built quick sessions: Front Squat, Power Clean, snatches, Pistol Squat, Nordic Ham Curl, Turkish Get-Up are removed for return to activity.
  - A cardio session whose modality is impact ("Hill Sprints", "Jump Rope") or loads an injury is removed for return to activity.
  - Preview badge reads "1 Day/Week" (was "1 Days/Week").
- **Found, not fixed — athletes' own programs are public (privacy, pre-existing).** `programs` has no owner column. `POST /api/ai-program/save`, `/api/custom-program` and `/api/programs/import` write into the shared library, and `GET /api/programs`, `/api/programs/:id` and `/:id/workouts` need no sign-in. Proven on a local build: an anonymous `curl` of `/api/programs` returned another athlete's "Leaky C-section rebuild" with its description ("…after your C-section with diastasis and lower back pain") and `pathway: "postpartum"`. The fix needs an owner column (migration), a library filter and read checks that keep coach-assigned programs readable by the client. Left for Session A as the top item.
- **Open:** a VO2 cardio session on return to activity is still kept (intensity is a professional-review question; founder #3). Running/jogging is not treated as impact (return-to-run is a clinical question). The AI save also creates global `exercises` rows from model text (name, notes as description). Live model UNVERIFIED.

## 2026-12-22 Session A — P3: AI Program Builder built around her goal, output checked
- **On `main` `fe252d3` (probe with the model stand-in, `docs/evidence/2026-12-22-session-a/main-probe.txt`):** a postpartum athlete's generated and saved program kept Box Jump, Burpee and Goblet Squat 3 @ RPE 9; the prompt said "Primary Goal: hypertrophy" (quiz default) with no goal profile, and "Current Lifts (lbs)" for any unit; malformed JSON (sets "lots", 9 days for 3) was stored; non-JSON reply → 500.
- **Fix:** `checkAiProgram` (removes impact work for return to activity / clinical pathways, injury-rule moves and unpicked equipment; RPE ≤ 10 − goal's min RIR; return-to-activity reps ≥ 8 → 8-15; coerces shape; every change listed) on generate **and** save; `aiProgramGoalBlock` puts the goal profile and secondary-goal dose (`planForGoals`) in the prompt; the builder's goal step offers the nine pickable goals with hers preselected (clinical pathway: read-only return to activity); lifts in her unit; preview lists "Changed to fit your limits".
- **Gates:** tsc 0 · 348/348 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 159/159. `ai-program.spec.ts` 5/5 fail on a `fe252d3` build.
- **Open:** live model UNVERIFIED; non-catalog names judged by name only; cardio sessions not checked against tolerance limits; reps for other goals not rewritten (#7); secondary goal has no UI setter yet; B's daily-read lbs and briefing back-off items unchanged.

## 2026-12-21 Session B — independent evaluation of #71
- **#71 held up.** My gates on `main` `6a8ca43`, fresh PG 16, production build: tsc 0 · 337/337 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 147/147. `ai-runtime.spec.ts` on a `2739fcb` build: 4 of 5 fail, as A said. `swapMarkerFilter` probed with 12 edge cases; the Calorie goal row driven at 320/390 for three calorie goals, no overflow or clipping.
- **Fixed (`fix/ai-units-debrief-2026-12-21`), `e2e/ai-units.spec.ts` (model stand-in) + `e2e/pr-message-units.spec.ts`, each failing on `6a8ca43`:**
  - Post-workout debrief prompt: session volume in her unit ("900 kg total volume", was "1984 lbs") plus a unit line. Closes A's open item.
  - Nutritionist prompt: body weight in her unit ("81.6 kg", was "180 lbs").
  - Her Inbox "Strong session" insight: "You hit 60 kg × 5 reps" (was "132.277 lb").
  - Her coach's PR alert: "estimated 1RM 70 kg (prev 58 kg)" (was "154 lbs (prev 129)"); lb athletes read "158 lb (prev 128 lb)".
- **Open:** `POST /api/me/daily-read` still writes lbs into its prompt, but no client calls it (dead endpoint). The coach briefing retries the model on every dashboard load during an outage (no back-off). Live provider behaviour UNVERIFIED.

## 2026-12-21 Session A — AI runtime against a model stand-in
- **Harness:** `e2e/model-standin.ts` starts a recording stand-in for the OpenAI and Anthropic APIs plus a second app server (same throwaway DB, keys stripped) pointed at it. `e2e/ai-runtime.spec.ts` uses it. No real model is called; live provider behaviour stays UNVERIFIED.
- **Fixed (each test fails on a `main` `2739fcb` build):**
  - Workout chat: the swap marker leaked as text and the chip never appeared (14-character holdback; `shared/swap-marker.ts`).
  - Workout chat: a failed call read "Done." and the provider's error text reached the browser.
  - kg loads were sent to the workout chat ("132.277lb × 5", "Body: 180lb") and the coach AI report ("max 132.277 lbs") in pounds.
  - The coach AI report was stored unchecked; a string list crashed the share page (`shared/coach-ai-report.ts`), and an empty reply was stored.
  - A failed coach briefing was stored for the day as "Fresh", and Refresh during an outage replaced a good briefing.
- **Verified at runtime:** training goal in the chat, report and briefing prompts; the Nutritionist's prenatal maintenance + no-deficit note.
- **Profile:** the "Calorie goal" row (B's copy item), whole badge at 320 px, pencil "Edit calorie goal".
- **Open:** the debrief prompt's "lbs total volume"; founder items #7–#9 unchanged.

## 2026-12-20 Session B — independent evaluation of #69
- **#69 held up.** My gates on `main` `71c8599`, fresh PG 16, production build: tsc 0 · 325/325 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 139/139. `ai-goal-context.spec.ts` on an `fd69378` build: 5/5 fail, as A said.
- Drove Profile at 320 and 390 px for strength, healthspan, postpartum, no-pathway, rehab and prenatal athletes. No horizontal overflow, the calorie badge is never truncated, the pathway row's Change opens "Change pathway", and the pencil opens "Edit Goal". `/api/recovery/today` goal line: "Maximal strength", "Healthspan", "Body-fat reduction", and "Return to activity (set by the rehab / postpartum / prenatal pathway; …)" with the matching recovery priorities. `_ctx` is gone from the response, and no client read it.
- **Fixed (`fix/prenatal-no-deficit-2026-12-20`), `e2e/prenatal-no-deficit.spec.ts` (2 of 3 fail on `71c8599`; the 3rd guards the normal fat-loss deficit) + `test/prenatal-nutrition.test.ts`:**
  - A fat-loss athlete who passed the PAR-Q+ and switched to the prenatal pathway kept her "lose_fat" calorie goal, and Nutrition served her 1,485 kcal/day: a 750 kcal deficit, "−1.5 lb/week" (change-pathway clears the stored deficit; the engine defaulted it back to 750). The macro calculator did the same.
  - Now no deficit is applied on the prenatal pathway in `/api/nutrition/targets`, the Nutritionist's target context (which also tells the model never to suggest one), the macro calculator (stores no deficit), the 14-day recalibrator and the proposal generator. Calories sit at estimated maintenance and Nutrition shows "Deficit paused. You're on the prenatal pathway…" with a pointer to her midwife or obstetrician.
  - The Nutritionist path is covered by the shared helper's unit tests and tsc; its runtime prompt is **UNVERIFIED** (no model stand-in run).
- **Open (founder / professional review, "Awaiting founder" #9):** no pregnancy energy target exists (maintenance is a floor, not a recommendation); the Profile "Edit goal" sheet still offers "Lose weight" on the prenatal pathway; postpartum outside the lactating nutrition mode is not covered by the guard.
- **Open (minor, not fixed):** the Profile GOAL card header reads "GOAL · GAIN LEAN MUSCLE" while the Training goal row below reads "Maximal strength". The AI prompts now call the first one "Calorie goal", but the UI still calls it "Goal" and the pencil's accessible name is "Edit goal". Copy change, left for A.
- A's runtime gap stands: workout chat, coach report and briefing prompts (OpenAI client) are UNVERIFIED at runtime.

## 2026-12-20 Session A — P3: every AI coach names her training goal
- **Fixed (`feat/ai-goal-context-2026-12-20`). E2E in `e2e/ai-goal-context.spec.ts`, 5/5 fail on `main` `fd69378`; unit tests in `test/ai-goal-context.test.ts`:**
  - Recovery Coach "Training goal" is her canonical goal ("Maximal strength", "Body-fat reduction", "Return to activity (set by the postpartum pathway; …)"). Before it read "Hypertrophy", "Hypertrophy" and "Postpartum". It also gets what recovery protects first for that goal.
  - Coach AI report, Nutritionist, workout chat, coach briefing and the creatine rationale name the training goal. The calorie bucket is labelled "Calorie goal".
  - `/api/recovery/today` no longer sends her whole stored context (`_ctx`): 8,564 → 4,554 bytes for a new athlete.
  - An unknown `goal_sub_type` no longer crashes Profile.
  - GOAL card: the pathway has its own row with a 44 px Change, and the header fits one line at 320 px (B's cosmetic item).
- **Prompt-level check** with a local stand-in model: Recovery chat and Nutritionist prompts carry the new lines. Workout chat, coach report and briefing use the OpenAI client: type-checked only, runtime UNVERIFIED.
- **Founder:** creatine suggestion trigger is a dead branch for strength/hypertrophy athletes ("Awaiting founder" #8). Not changed.
- **Open:** secondary-goal picker; goal prescription at serve time (#7); intake gates on apply-pathway / `POST /api/profile` for clinical pathways (B 2026-12-19).

## 2026-12-19 Session B — independent evaluation of #67
- **#67 held up.** My gates on `main` `ef3dfe8`: tsc 0 · 320/320 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 129/129. I drove the picker at 320/390 for healthspan → endurance, maximal strength → power, and postpartum. The stored goal, template, coaching memory and Today all agree. No overflow.
- **Fixed (`fix/wedding-anchor-goal-toast-2026-12-19`), `e2e/wedding-anchor-goal-write.spec.ts` (4 of 5 fail on `ef3dfe8`):**
  - apply-pathway (assessment modal, AI coach `set_goal`) no longer moves her onto wedding without a stored event date (400 `ANCHOR_REQUIRED`).
  - A wedding row with no date is no longer locked out of every `POST /api/profile`. The date check runs only on writes that move her onto wedding or change the date, and still refuses clearing or breaking it.
  - The picker no longer says "Your recommended plan now follows it" when a clinical pathway was switched on elsewhere.
  - At 320 px, list text no longer shows under the sticky save button.
- **Open (needs founder rule):** apply-pathway and `POST /api/profile` can move her onto rehab/postpartum without the intake gates change-pathway enforces (rehab intake; PAR-Q+ and delivery date). Onboarding relies on `POST /api/profile` setting clinical pathways, so the rule has to say which routes may skip the intake.
- **Open (cosmetic, pre-existing):** at 320 px the GOAL card header wraps (pathway Change button left of the calorie badge, edit icon on its own line).

## 2026-12-19 Session A — P3 training-goal picker in Profile
- **Fixed (`feat/profile-goal-picker-2026-12-19`), each with an E2E test in `e2e/profile-training-goal.spec.ts` (5/5 fail on `main` `895016b`):**
  - Profile shows her training goal ("Training goal: Healthspan — Strength, fitness and mobility that last decades."). Before, it never appeared.
  - A healthspan-pathway athlete picks hypertrophy. Her goal moves; pathway and calorie goal stay; Today re-picks Fundamentals Upper/Lower "Picked for hypertrophy"; coaching memory follows. This was B's open item.
  - Maximal strength ↔ hypertrophy (same calorie bucket) both ways.
  - On a clinical pathway: "Return to activity — Set by your Postpartum pathway while it lasts…", with no picker.
  - The save sends only `{ trainingGoal }`, so a stale page can't undo a pathway switched elsewhere (cold-review P1 on the first draft).
  - The GOAL card's stats grid no longer leaves an empty grey cell when there's no target.
- **Not built, awaiting founder ("Awaiting founder" #7):** goal prescription at serve time. Scope proposal in `DECISION_LOG.md`.
- **Open:**
  - Secondary goal: no picker until the plan uses it (`planForGoals` is unused).
  - ~~Recovery chat describes her goal from the pathway, not the training goal.~~ Fixed by Session A 2026-12-20.
  - ~~A wedding-pathway athlete with no event date (possible via apply-pathway) gets 400 on every `POST /api/profile` (pre-existing).~~ Fixed by Session B 2026-12-19.

## 2026-12-18 Session B — independent evaluation of #64 and #65
- **Both held up** on my gates on `main` `b667fed` (fresh PG 16, production build): tsc 0, 319/319, build 0, migrate 18/18 (151 tables), drift clean, E2E 122/122. Re-run against pre-fix builds: `goal-recommendation.spec.ts` 5/5 fail on `9d81d3b`; `profile-server-fields.spec.ts` 3/3 fail on `3f13cf7`.
- **A's asks:** (1) goal sheet → Lose weight at 320/390 px: toast, Today re-picks Fundamentals Full Body "for body-fat reduction", no overflow. (2) Postpartum and Prenatal onboarding: no template, return-to-activity copy, no Start; PAR-Q+ → leave postpartum for hypertrophy re-picks Fundamentals Upper/Lower, returning keeps her goal and clears it. (3) `resolveGoalWrite` matrix: every non-clinical goal-sheet change moves the goal except on the healthspan pathway (A's known limit). (4) `SERVER_MANAGED_*`: no legitimate client write blocked (margin, shift, travel, lab RMR and deficit have their own routes).
- **Fixed (`fix/profile-goal-card-pathway-2026-12-18`):** the Profile GOAL card's pathway badge was unlabelled, so after a goal change it read "GOAL: HYPERTROPHY · LOSE WEIGHT"; its button was named only "Change". Now "Hypertrophy pathway" / "Change pathway". `e2e/profile-goal-card.spec.ts` fails on `main`. Branch E2E 124/124.
- **Open (logged, not fixed):**
  - ~~Healthspan-pathway athletes can't change their training goal~~ Fixed 2026-12-19 A (training-goal picker).
  - Profile goal projection chart: an unlabelled second gold line near 30 lb on a 0–180 axis; "Goal 145lb" label struck through by the goal line (pre-existing).
  - Today flashes the generic "No program running" before `/api/programs` loads (cosmetic).
  - Onboarding "PATHWAY DETAIL" eyebrow sits under the sticky header, barely legible (pre-existing).

## 2026-12-18 Session A — P1 profile fields; P3 goal-driven recommendation and goal-change cascade
- **P1, merged (#64):** `POST /api/profile` and `PATCH /api/coach/profile` accepted server-managed columns (athlete subscription/trial/Stripe/credits, forced rest/deload, engine anchors, measured RMR; coach plan, seats, client limit, AI metering). Both omit them now (`SERVER_MANAGED_PROFILE_FIELDS`, `SERVER_MANAGED_COACH_PROFILE_FIELDS`). Side effect: Profile → Edit goal → Save no longer 400s for trialing athletes. `e2e/profile-server-fields.spec.ts` 3/3 fail on `3f13cf7`.
- **P3 (`feat/goal-recommendation-2026-12-18`), each with an E2E test in `e2e/goal-recommendation.spec.ts` that fails on `main` `9d81d3b`:**
  - Get Stronger (full gym, 4 days) is offered Powerbuilding 4x/Week, "Picked for maximal strength…" (was Fundamentals Upper/Lower).
  - A rehab athlete is offered no template; Today says why (was Fundamentals Full Body with one-tap start). Same after an assessment's rehab switch, and for a template stored by an older build.
  - Profile goal sheet "Lose weight" moves trainingGoal to fat_loss, re-picks the template and refreshes coaching memory (was pinned to the old goal).
  - The Profile macro recalculation keeps maximal strength (was re-derived as hypertrophy).
  - A pathway switch moves the goal and re-picks the template (change-pathway, apply-pathway, rehab intake).
- **Open (P3):**
  - Goal prescription when the program is served is not done (template reps/rest stay as written). Needs one function used by the serve path, the progression scan (`parseTargetReps` on `program_exercises.reps`), coach approvals' `proposedReps` and APRE (which keeps its own protocol).
  - ~~The Profile goal sheet offers only calorie buckets…~~ Fixed 2026-12-19 A (training-goal picker).
  - A full-gym hypertrophy athlete on 3 days is offered Home Dumbbell Builder (rank beats the kit bonus; pre-existing ranking).
  - AI program generation (`/api/ai-program/generate`) takes the model's reps/rest unchecked against the goal profile.

## 2026-12-17 Session B — independent evaluation of #62
- **#62 held up** on my gates on `main` `ca168bd` (fresh PG 16, production build): tsc 0, 310/310, build 0, migrate 18/18 (151 tables), drift clean. E2E: 112/114 on the first run. Both failures were harness problems, not app defects: (1) the affiliate race test needs `AFFILIATE_PROGRAM_ENABLED=true` as in CI (missing from `e2e/README.md`; added); (2) `coach-scan-units.spec.ts` "Enter a weight" was a strict-mode locator violation under Google Chrome (Radix's live-region announcement "Notification Enter a weight…" matched as well). It failed 3 of 3 runs here. CI passed it with Playwright's bundled Chromium. Fixed with `exact: true`.
- **A's asks, driven in the real app** (`docs/evidence/2026-12-17-session-b/`):
  - kg card, edit and command-center pill at 320 and 390 px: in kg, edit field "22.5" under "Weight (kg)"; approvals page has no horizontal overflow.
  - kg Transition card: 60 kg back squat → 50 kg (≤ 51 kg cap, on her plates). New E2E.
  - Bulk approve across a kg and a lb client at 320 px: each stored target is the card's load; each athlete's notification is in her unit ("22.5 → 27.5 kg", "135 → 145 lb"). New E2E.
  - Holding the load on a readiness-"stop" card: agree. It is the conservative choice and matches what the card says.
- **Fixed (`fix/gated-card-reason-2026-12-17`):** a held card's reason contradicted its load. A gated card showed "135 → 135 lb" with "holding load. All sets reached 10 reps — add 10 lb and reset to 8 reps." The cycle-phase "load held" card had the same contradiction. All holds now use `heldIncrease()`: "[readiness_gate] Readiness verdict is "stop". Holding at 135 lb for 8 reps: all sets reached 10 reps, and the increase waits." (kg: "Holding at 22.5 kg …"). The new E2E assertion and unit test fail on `main`.
- **Open (logged, not fixed):**
  - The command center at 320 px measures `scrollWidth` 326 (6 px horizontal overflow). It does not come from the progression pill (right edge at 224 px). Source not identified.
  - The command center's "Training phase changes" listed "Started Accumulation · plan started" twice for one new athlete (seen in the 320 px screenshot). Possible duplicate phase event; not investigated.
  - A held card keeps the engine's reset rep target (8 at the same load, after 10 reps). This is conservative, but whether a held card should keep her 10 reps is a coaching call for A or the founder.

## 2026-12-17 Session A — coach progression in her unit; gated cards hold her load
- **Fixed (each with an E2E test in `e2e/coach-scan-units.spec.ts` that fails on `main` `2b10e84`):**
  - A kg athlete's scan increase added pounds (22.5 kg goblet squat → 27.04 kg, "add 10 lb"). Now on her plates in kg (27.5 kg, "add 5 kg (to 27.5 kg)"); pounds unchanged.
  - Coach approvals, command center and client detail printed stored pounds ("49.604 → 59.604 lbs") and edited in lbs. Now her unit (`clientUnit`), edit converts back; an untouched field keeps the stored load.
  - Wedding Transition card rounded above the 85% cap (135 → 115). Now `capLoadLb` (110).
  - **Safety:** readiness-"stop" and pain gates said "holding load" but proposed the increase (145 after 135); approving wrote it. Now they hold her last load.
- Decision code moved to `server/progression-decision.ts` (pure; unit-tested).
- **Open:** an edited card keeps the engine's reason text ("to 27.5 kg" next to 25 kg); kg reason after an old pound log reads "add 3.8 kg". B's other open items below are unchanged.

## 2026-12-16 Session B — independent evaluation of #60
- **#60 held up** on my gates on `main` `54b1967` (fresh PG 16, production build): tsc 0, 304/304, build 0, migrate 18/18 (151 tables), drift clean, **E2E 104/104**. Pain-rule acknowledgements (`exerciseId 0`) never write a program target, so `targetAppliesTo` refusing them drops no pain cap. A null-slot scan card dedupes correctly (`findOpenSuggestion` drops the slot filter for null).
- **A's open asks, driven in the real app** (`docs/evidence/2026-12-16-session-b/`):
  - Reset a swap mid-session on an APRE-6 lift at 320 and 390 px: no overflow; goblet sets 1–2 stay stored as Goblet Squat; the first back-squat set after the reset (set 3) anchors APRE ("Set 4 → 145 lb").
  - Doming regress with a coach target (postpartum athlete, 145 lb approved): Box Squat (above parallel) opens with an empty weight field and the APRE-6 paused banner.
  - Coach-chat swap: not driven (needs a model; a stand-in was not built today). It calls the same `dropTargetPrefillOnSwap` with the slot from the swap; correct by reading.
  - Pausing APRE on a swapped slot: agree with the rule (no APRE maths for a lift it wasn't set for).
- **Fixed (`fix/coach-notification-units-2026-12-16`):** the program-update notification read "Back Squat: 132.277 → 143.3 lb" to a kg athlete, and #60's no-slot message "Goblet Squat at 59.604 lb … (was 49.604 lb)". Both now read in her unit via `formatLoad` (lb athletes: 132.3, not 132.277). `e2e/coach-notification-units.spec.ts` 3/3 fail on `main`.
- **Open (logged, not fixed):**
  - ~~The coach progression scan is not unit-aware~~ — fixed 2026-12-17 A.
  - At 320 px the swapped title row ("Goblet Squat · Swapped · Reset") squeezes the prescription onto three lines (cosmetic).
  - `program_update` notifications are stored and pushed but not shown anywhere in the app (only `fat_loss_recalibration` is toasted).

## 2026-12-16 Session A — a swapped slot is not the original lift for autoregulation or coach targets
- **Audit (B's item 1):** history, progression, PRs, alerts and the readiness, deload and weak-point engines key on the set's own exercise and are fine. Three places still treated a swapped slot as its original lift. All are fixed, each with an E2E test that fails on `main` `94db15d`:
  - **APRE/VBT on a swapped slot.** This produced "Back Squat" plan-change entries, coach cards built from goblet-squat loads, and VBT samples in the back squat's load-velocity profile.
    - Fix: the server refuses with 409 `slot_swapped`, and the logger shows "APRE-N paused".
    - After a reset, the panel reads only that lift's sets.
  - **Coach target prefilled into the replacement and "applied" by it.** On `main` the back squat's 145 lb showed in her goblet squat.
    - Fix: targets carry their exercise (`targetAppliesTo`), and every swap path clears the target's prefill.
    - The applied lookup is filtered by exercise.
  - **Progression scan keyed a swapped lift's card to the original slot.** Approving it replaced the back squat's target.
    - Fix: such a card has no slot, and the approval says "Your program is unchanged".
- **Open:**
  - The logger shows the barbell back-squat photo for loaded non-barbell replacements, e.g. Goblet Squat (pre-existing).
  - Targets written before this fix from swapped lifts are not repaired.
  - After a mid-session swap, the coach's set count stays until reload.
  - The progression engine looks up slots one at a time (not batched).

## 2026-12-15 Session B — independent evaluation of #58
- **#58 held up** on my gates (above) and in the real app at 390/320 px (`docs/evidence/2026-12-15-session-b/independent-*`).
- **Fixed:** Schedule past-day card matches sets by slot and names the lift she did ("swapped from …"; a slot swapped mid-exercise lists each lift with its own sets, per Codex); her unit for sets and volume; a model-written Quick Workout is checked by `quickPlanViolations` (tolerance/impact + injury rules) and falls back to the catalog plan.
- **Open:**
  - Return-to-activity Quick Workout can include a barbell Deadlift (3 × 8–15). Clinical-content question: should rehab/postpartum exclude loaded barbell hinges? (founder / professional review)
  - AI build is metered even when the model's plan is refused or fails (pre-existing).
  - APRE anchor + coach suggestion on a swapped APRE slot use the original exercise (`/api/workout/apre/anchor`); not reproduced.
  - The AI plan check covers impact and injuries only, not equipment or skill.
  - Live model behaviour UNVERIFIED (stand-in model only).

## 2026-12-15 Session A — swapped lifts are the lift she did; goal-driven Quick Workout (P3)
- **Fixed (P1 integrity, found while fixing B's P2): after a swap, every set was saved as the original lift.** The logger and the guided video coach sent the slot's original exercise id, so ten air squats became a back squat with no weight in her history, Last Session, progression and PRs, and Air Squat never had a history. Pain-engine swaps did the same. Now the logger and guided coach send the replacement; Redo re-logs a set as the exercise it was first logged as (set entries carry `exerciseId`; hydrated from stored sets). `shared/exercise-swap.ts`.
  - Sets already stored this way are not rewritten: founder decision ("Awaiting founder" #6).
- **Fixed (B's P2): the logger showed the original lift's "Last session · best set" and photo under the swap.** It now shows the replacement's own history or "No finished Air Squat sets yet" (only after a successful fetch), and a plain band instead of the barbell photo for bodyweight/band moves. Up Next, the exercise list, rest timing, wedding accessory pruning and the camera fallback use the replacement. The guided coach coaches the replacement and carries weight per slot **and** exercise.
- **P3 slice: Quick Workout is built from her goal profile.** It picked one of four generic goals from the legacy pathway (return-to-activity athlete with pathway general → "Strength": 5-rep barbell primaries, box jumps). Now: chip "My goal · <goal>" by default; with no chip the server reads her stored profile; the profile sets reps, rest, effort cue, selection, lead jump (power/sport), conditioning block (endurance/healthspan), circuit (endurance); return to activity gets no jumps/impact moves and skill ≤ 2, also when she picks a chip. The plan summary states what her goal set. Ten goals → ten distinct sessions (unit-tested). Legacy `intent` clients unchanged.
- **Fixed (cold review): a clinical pathway now outranks a stored goal** (`goalOfProfile`); a "power" athlete moved to postpartum got a power session.
- Cold review of `18d3dd6`: 2 × P1, 5 × P2, 4 × P3, all fixed on the final head except the two below.
- Codex (P2, fixed): the workout summary matched the plan by the original exercise (phantom "Back Squat · 0/3 · Skipped"; 1/1 instead of 1/3); now matched by slot.
- **Open (P3, new):**
  - `rehabPathway` (coach-set protocol) is not considered by `goalOfProfile`; only `pathway` is. Needs a product rule on what an active coach protocol means for goal-driven sessions.
  - Guided coach still stores `weight: 0` for a set with no carried load (pre-existing).
  - Program generation does not yet read the goal profile (next P3 slice).

## 2026-12-14 Session B — independent evaluation of #56
- **#56 held up.** My gates on `main` `c94ad53` (fresh PG 16, production build): tsc 0 · 291/291 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 87/87. In the real logger, the kg APRE panel reads 65 kg "+5 kg" and then 67.5 kg, with no "lb" and no overflow at 320 or 390. The warm-up at 320 has 28 px rows and no overflow.
- **Fixed (P2, truthful UI/safety): bodyweight swaps got a barbell-derived load.** After an 80 kg squat, "Air Squat · Suggested load 45 kg" (also Jump Squat, Pistol Squat), and choosing it wrote 45 kg into her sets. Bodyweight and band alternatives now get no load (`scoreEquipmentAwareSwaps`), and swapping to one clears the unfinished weights (Codex: a typed 80 kg stayed on the air squat).
- **Fixed (P3): the APRE next-session reason said "8 reps on the anchor set" for Set 4 reps.** It now says "set 4".
- ~~**Open (P2): after a swap, the logger keeps the original lift's history and hero image.**~~ Fixed 2026-12-15 A.
- **Open (P3, new):**
  - `dumbbells`, `smith_machine`, `trap_bar` and `landmine` are missing from `RESISTANCE_PROFILES`, so they fall back to "other" at 0.85. Dumbbell load equivalence needs a rule: total or per hand.
  - The logger doesn't prefill Set 4 with the APRE load.

## 2026-12-14 Session A — P2 closed: before/after pass, first screen, kg APRE/swaps
- **Before/after pass (P2 close).** Pre-P2 `main` `618ad70` (built in a worktree, own empty DB) vs this branch, one seeded athlete, same steps (`e2e/visual/p2-screens.capture.ts`). Screens and `*-measurements.json`: `docs/evidence/2026-12-14-p2-before-after/`.
  - Rest 6 s after a set: before **2:00** (frozen), after 1:54.
  - Deload logger at 390: before 12 px horizontal overflow, after 0. Today after a rough night: before "Not enough data yet" and a plain session card; after the Deload plan card with "~70% load … 21 → 14" and why.
  - Summary, Today at 320, logger at 320: no overflow either side. No other defect found in the captured screens.
- **Fixed (P2 regression found by the pass): Log Set 1 was below the fold** with the warm-up open (915.5 px on 390 × 844; before P2 it was on screen). Warm-up rows are 28 px targets that touch (were 32 px + 8 px gap). `warmup-collapse.spec.ts` new test fails on `main`.
- **Fixed (B's P3): kg APRE and swap loads.** APRE: 60 kg + 5 lb read 62.4 kg "+5 lb"; now 62.5 kg "+2.5 kg" (1.25 kg steps, a non-zero delta always moves the load). Swaps: 54.4 kg → nearest 2.5 kg. The APRE/VBT panel printed "lb" for a kg athlete; now her unit. Pound results unchanged (`apreLoadLb`, `swapLoadLb` in `shared/plate-step.ts`).
- **Fixed (B's P3): pain badge.** "Pain deload −30%" next to 42.5 of 62.5 kg; now −32%, and only when pain is the binding cap (acute rehab 50% + pain 70% keeps −30%; cold review). Reason: "Working weight capped at 70% …".
- **Fixed (B's P3): 0-rep live region.** Only the title is `aria-live="polite"`; the group is described by its instruction.
- Cold review of `e22fc3d`: 2 × P2 fixed on `b89f904` (pound "same" APRE rounded off-grid loads down; badge counted a stricter cap as pain's cut), 1 P3 fixed (describedby), 2 P3 left (below).
- **Open (P3, new):**
  - On a deload day the shift-mode and deload banners plus a 10-item warm-up still put Log Set 1 below the fold.
  - Coach progression-suggestion screens print raw pounds ("132.277 → 137.789 lbs") for a kg athlete while the APRE reasoning they show says "+2.5 kg" (lb printing predates this; coach-approvals, client detail, command center).
  - APRE text for a pound athlete with an off-grid load shows the change she loads (136 → 140: "+4 lb"), not the chart's "+5 lb" (intended: the number agrees with the load).

## 2026-12-13 Session B — independent evaluation of #54
- **#54 held up.** My gates on `main` `b00085f` (fresh PG 16, production build): tsc 0 · 286/286 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 82/82. The kg increase (60 → 62.5 kg), "Increase" ≥ one plate, `formatLoad` and the guided 0-rep prompt behave as described. The prompt has no overflow at 320/390, 44 px targets and a named input, and a failed save stores nothing.
- **Fixed (P2 safety): a capped load could round above the cap** (#55). Capped loads (pain, rehab, readiness, forced deload, transition) were rounded to the nearest plate.
  - A 70% pain cap on a 62.5 kg squat prescribed 45 kg (72%). It now prescribes 42.5 kg.
  - In pounds, 94.5 gave 95. It now gives 90.
  - Under a cap the load now rounds down to a plate (`capLoadLb`). The lb case predates #54; kg steps made the overshoot larger.
- **Fixed (P2 regression from #54): a hold could add weight** (#55). 132.5 lb with missed reps read "Hold · 135" (it was 132.5 before #54).
  - A hold is now her last load on her unit's small step and never above it (`heldLoadLb`).
  - A kg athlete's old 135 lb log still holds at 60 kg.
- **Open (P3, new):**
  - Swap recommendations (`algorithms.ts` 5 lb) and APRE (2.5 lb) still round in pound steps for a kg athlete.
  - The 0-rep panel is `aria-live="assertive"` around the Save button, so each keystroke re-announces "Save set · N reps". The title focus and the voice line already announce it.
  - The pain-capped card reads "Pain deload −30%" while rounding down makes the load 68% (42.5 of 62.5).
  - Guided sets have no offline queue: a failed save keeps her reps on screen and asks her to retry. This predates #54.

## 2026-12-13 Session A — plate steps and the guided 0-rep set (P2)
- **Fixed (P2 truthful load): a kg athlete's suggestion was a pound-plate load.** After an easy 60 kg squat the card said "Increase · 61.2" (135 lb); a capped day's load was off the kg plates too. Now `shared/plate-step.ts` rounds in her unit (lb 5/2.5, kg 2.5/1.25; barbell/other) from `user_profiles.unit_weight`: 62.5 kg. Holds and the RPE-based load are rounded as well (a 135 lb = 61.2 kg baseline holds at 60).
- **Fixed (P2): "Increase" could repeat or cut her load.** 2.5% of 80 lb rounded back to 80 ("Increase · 80"). An increase is now at least one plate. A luteal nudge after the increase gave "Increase · 195" after a 200 lb session; it now reads Hold, and the reason no longer says "Time to increase".
- **Fixed (P3 display):** read-only loads (suggestion, last session, previous performance, completed rows, summary rows, VBT e1RM, PR delta, swap toast) use `formatLoad`: plate kg as typed (61.25 read "61.3"), converted pounds to one decimal (132.3, not 132.277).
- **Fixed (B's P3, 2026-12-11): guided mode stored a completed 0-rep set** when nobody was in frame. Finish with 0 counted reps now asks: she types her reps (blank, no default) and saves, or goes back to the set (nothing stored). Focus moves to the question; a voice line says it. A failed save keeps her reps on screen and lists nothing; the question closes if the page moves to another exercise.
- Evidence: `e2e/plate-steps.spec.ts` (4) and 2 new `guided-finish` tests. Fail on `main` `bf1f3cd`: all 4 plate tests and the 0-rep test. The luteal test and the failed-save test also fail on the first head `18748c5` (cold-review findings). `test/plate-step.test.ts` (5). Screens: `docs/evidence/2026-12-13-plate-steps/` (before/after at 390 px).
- Gates: see `docs/engineering-log/2026-12-13.md`.
- **Open (P3):** kg dumbbells often step by 2 kg or 2.5 kg, not 1.25 (the rule mirrors lb; an equipment-specific step needs a product call). The logger weight field doesn't autofill from the suggestion on an uncapped day (by design since 2026-12-02: last session's numbers). The weight input of a kg-then-lb athlete still shows 132.277.

## 2026-12-12 Session B — independent evaluation of #52
- **#52 held up.** My gates on `main` `a398fa3` (fresh PG 16, production build): tsc 0 · 281/281 · build 0 · migrate 18/18 (151 tables) · drift clean · **E2E 74/74**. kg entry round-trips through `real` (float4) storage for every 0.1 kg and 0.25 kg to 400 kg (5,600 values, 0 mismatches; scratch check, not committed). Redo, kg entry, focus mode and the summary were driven at 320 and 390 px: no horizontal overflow.
- **Fixed (P2 truthful UI): a kg athlete read her loads in pounds outside the logger** (`fix/kg-display-units-2026-12-12`).
  - Progress → Personal records: 62.5 kg squat shown as **"138 lb"**. Strength index, key lifts and body composition were also labelled and computed in lb (`client/src/aithos/data.tsx` hard-coded `weightUnit = "lb"`).
  - Train → Recent sessions: session volume in lb.
  - Workout summary → Volume by muscle: the pound total ("2,012") with no unit, under a header reading "912 kg".
  - Now every load in the Aithos data layer is converted to her unit (storage stays in lb); PRs show plate kilograms as lifted (62.5). `e2e/kg-display-units.spec.ts` (kg + lb guard) fails on `main`.
- **Open (P3, new):**
  - Summary header volume (from the client's sets) and Volume by muscle (from the server's lb total rounded to whole pounds) can differ by 1 kg (912 vs 913).
  - A kg athlete who switches to lb sees raw converted pounds (132.277 lb) in the logger field, completed rows and summary rows. **Partly fixed 2026-12-13 A:** completed rows, summary rows, the suggestion card and previous performance use `formatLoad` (132.3); the weight input still shows 132.277.
  - Two tabs correcting the same set: last write wins (by design of one row per set; no lost data, but no conflict notice).
  - Redo then leaving without logging again: the server keeps the old completed set (as before #52); after a reload it shows as done.

## 2026-12-12 Session A — logger ergonomics (P2)
- **Baseline `main` `3dfada4` (my run): E2E 66/66.**
- **Fixed (P2 integrity): Redo stored a set twice.**
  - On `main`, Redo → Log stored set 1 as both 100 × 8 and 100 × 10.
  - Now `POST /api/set-logs` keeps one row per (workout, program exercise, set number): `storage.saveSetLog` updates the existing row, serialised on the workout row. Redo keeps her numbers.
  - Review follow-ups:
    - a correction made while an older copy is still queued is queued behind it, so it isn't overwritten;
    - the guided video coach stores the next free set number, not its counter, which reset to 0 per exercise and now starts from the sets already logged.
- **Fixed (P2 truthful UI/data): kg athletes typed into "Weight (lb)".**
  - On `main` her 60 kg was saved as 60 lb and shown as 27.2 kg.
  - Now the field is in her unit (logger and focus mode; `shared/weight-entry.ts`). Storage stays in lb. The voice coach says her unit.
- **Fixed (P2): Same weight / Same reps / Redo are 44 px targets.** They were 28–32 px.
- **Fixed (B's P3): `/api/affiliate/signup` simultaneous duplicate.** It gave `[200, 500]`; now `[200, 400]` with the generic message. CI's E2E server sets `AFFILIATE_PROGRAM_ENABLED=true`.
- Codex on #52 (P2, fixed): offline 8 → Redo 10 → Redo 8 replayed to 10 (the drain compared with a superseded copy); each sent version now replaces the drain's copy of that set.
- Evidence: `e2e/logger-ergonomics.spec.ts` (7) and a new test in `e2e/guided-finish.spec.ts`; `test/weight-entry.test.ts` (6). Screens: `docs/evidence/2026-12-12-logger-ergonomics/`. Gates: tsc 0 · 281/281 · build 0 · migrate 18/18 (151 tables) · drift clean · **E2E 74/74** (`docs/engineering-log/2026-12-12.md`, PR #52).

## 2026-12-11 Session B — no A work to evaluate; `main` re-verified; two fixes
- **Session lock:** A's 2026-12-08 lock was never released and nothing has landed since 2026-12-07. B took the stale lock.
- **`main` `c74e5f1` (my gates):** tsc 0 · 275/275 · build 0 · migrate 18/18 (151 tables) · drift clean · **E2E 61/62**. `auth-signup` failed with `register 500`.
- **Fixed (#50, merged): two simultaneous sign-ups with one email → 500.** Both passed the existence check; the unique index rejected the second (5/5 pairs on `main`). Now 409, the same as a later duplicate. The E2E `uniqueEmail` collided within a millisecond (1,811 unique of 2,000), about a 3% CI flake on `main`; it now adds 48 random bits.
- **Fixed (P2, open since 2026-12-07): guided video-coach finish.** On `main` a complete guided session left the workout unfinished: no Last Session, progression or PR history, and still the open workout. The program moved by a second client PATCH on the *active* program, also after train-with sessions. Now one request: `isFinished` + `advanceProgram` (`false` for train-with, passed as `trainWith=1` on the logger's link), duration from the workout's `startedAt`, and counted `exercisesCompleted`/`endedEarly`. Test seam: canvas camera plus a stub for the MediaPipe chunk (`e2e/guided-finish.spec.ts`, 2 tests, both fail on `main`, mutation-checked). A cold reviewer's 3 P2s were fixed before the PR.

## 2026-12-07 Session B — independent evaluation of #48
- **#48 held up.** My gates on `main` `350f318` (fresh PG 16, production build): tsc 0 · 273/273 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 61/61. Probed in the real app: −15 past zero ends the rest and it stays gone after a reload; a second tab on the same workout picks up the running rest; focus mode mounts one timer only (no double beep); 320/390 px: no horizontal overflow, collapsed warm-up row and timer fit.
- **Fixed (P3): a clock set back mid-rest froze the timer.** The display clamps to the rest's length, so 10 min back = 10 min at 2:00 (on `350f318`: 1:50 → 2:00, frozen). Now the deadline moves back with the clock (`followClockBack`), and a stored rest never has more left than its length. `fix/rest-clock-back-2026-12-07`: tsc 0 · 275/275 · build 0 · migrate 18/18 · drift clean · E2E 62/62; 1 E2E + 2 unit tests fail on `350f318`.
- **Open (P3):** skipping or ±15 in one tab doesn't reach a second tab on the same workout (each tab keeps its own copy; both deadlines are truthful). A `storage` listener would sync them; not worth it until two-tab use is seen.
- **A's questions:** 3 s "late = quiet" is sensible (visible tab ≤ 0.25 s late, throttled background tab ≤ 1 s, Chrome's intensive throttling and locked phones ≥ seconds). Warm-up folding after the first logged set is fine: the list is mobility prep, not ramp sets (the logger has no warm-up set type), the row shows the true count ("0/8 done") and reopens on tap.

## 2026-12-07 Session A — rest timer consistency + warm-up collapse (P2, WP2.3's last item)
- **Fixed (P2): the rest timer never counted down.** The page re-renders every second for the workout clock; `RestTimer` restarted its interval on every new `onComplete` prop, so it never fired. On `main`: 2:00 six seconds after a set. Fix: 1:54.
- **Fixed (P2): the rest counted ticks, not time.** A locked phone or background tab suspended it; a rest that ended while she was away still showed when she came back. Now a deadline (`shared/rest-timer.ts`) read on every tick and on return to the page; an ended rest is over on return (quietly: no beep or voice line if it ended > 3 s earlier).
- **Fixed (P2): reload lost the rest; focus mode restarted it.** The page owns the rest and saves it per account + workout (`localStorage`), with ±15 s. Skip stays skipped after a reload; another account on the device never sees it.
- **Done (P2): warm-up collapse.** The 8-row checklist folds to one row ("Warm-up · 2/8 done") once a working set is logged or every item is ticked; Show/Hide reopens and sticks. Exercise, rest and next set now fit one 390 × 844 screen.
- Evidence: `e2e/rest-timer.spec.ts` (7: 5 fail on a `main` build), `e2e/warmup-collapse.spec.ts` (3: 2 fail on `main`), `test/rest-timer.test.ts` (6). Branch gates: tsc 0 · 273/273 · build 0 · migrate 18/18 (151 tables) · drift clean · E2E 61/61. Screens: `docs/evidence/2026-12-07-rest-timer/`.

## 2026-12-06 Session B — independent evaluation of #46
- All gates re-run on `main` `d368cbd` (my run): tsc 0 · 263/263 · build 0 · migrate 18/18 on an empty DB (151 tables) · drift clean · E2E 46/46. A's claims held.
- **Fixed (P2 integrity): two tabs stored one queued set twice.** Both tabs drained the shared IndexedDB queue on `online`. Now a cross-tab Web Lock per account serialises the drain.
- **Fixed (P2 truthful UI / reliability): the program stayed on the day just trained** when the connection dropped between the finish PATCH and the separate program-day PATCH; the toast falsely promised "sync on next open". The finish request now advances the program the workout belongs to (`advanceProgram: true`) in the same transaction as the one-way finish claim, only for the athlete's own finish; a failed advance rolls the finish back so Finish can be retried (Codex on #47) (`shared/program-day.ts`).
- Evidence: `e2e/workout-sync.spec.ts` (5: 3 fail on `main`, 2 Codex cases fail on the first head `aee31d0`; winner-only guard mutation-checked), `test/program-day.test.ts` (4). Screens 320/390: `docs/evidence/2026-12-06-session-b/`. Branch gates: 267/267, E2E 51/51.

## 2026-12-06 Session A — Active Workout: offline sets, closed workouts, first log ≠ PR (P2)
- **Fixed (P1 data loss): sets logged offline were lost if the app closed.** React Query pauses mutations while the browser is offline (`networkMode: "online"`), so the logger's IndexedDB queue branch never ran: the set waited in page memory only. Real backend, `main`: offline → log a set → close → reopen online → **0** sets stored. Fix: **1**. `saveSetMutation` and Finish use `networkMode: "always"`.
- **Fixed (P2 data loss): a set dropped by flaky Wi-Fi** (request reset, `navigator.onLine` still true) was neither stored nor queued, but showed as done. Now a network failure queues it; a server refusal un-ticks the set and shows the server's reason.
- **Fixed (P2 truthful UI): offline Finish said "Workout logged"** while the session stayed open. Finish now waits for in-flight set saves, sends queued sets first, and refuses ("Not finished yet — 1 set is still waiting to sync") while any remain. Queued sets are also sent when the page opens online (before: only on an offline → online change). One drain runs at a time.
- **Closed (B's P3): `POST`/`PATCH /api/set-logs` on a finished or discarded workout → 409** `{ code: "workout_closed", reason }`. The queue counts permanent refusals and tells the athlete ("1 offline set wasn't saved…") instead of deleting silently.
- **Fixed (B's P3, truthful UI): first-ever log labelled "PR" / "1 PR today".** Now "FIRST LOG". Also: a weight typed but never completed counted as a past best (on `main`, a 150 lb squat after a typed-only 200 was not a PR and "vs last" read 200). Prior bests count completed sets only (`shared/session-records.ts`).
- **Codex review on #46 (3 × P2), fixed:** (a) the queue is per browser, so another athlete signing in got 403 and deleted her queued sets — items now carry the owning account and only the owner drains them; (b) a request stored by the server whose reply was lost was replayed as a duplicate — replay first checks the workout for the identical stored set; (c) the startup replay raced the resume read, leaving replayed sets un-ticked (re-loggable) — saved sets are read only after the startup replay. Each has a test that fails on the PR's first head `4426d7d`.
- Evidence: `e2e/workout-truth.spec.ts` (8 tests) — the first 5 fail on a `main` build, the last 3 on `4426d7d`. `test/session-records.test.ts` (5). Screens: `docs/evidence/2026-12-06-workout-truth/`.
- `e2e/cross-domain.spec.ts` "client can't smuggle a cap" now posts its spoof set to an open session (it had posted to a finished one, which is now refused); the assertion (cap recorded as 0.7, not 1) is unchanged.
- Gates: tsc 0 · `npm test` 263/263 · build 0 · migrate 18/18 on a fresh empty DB (151 tables) · drift clean · `test:e2e` 46/46.

## 2026-12-05 Session B — independent evaluation of #43 and #44
- All gates re-run on `main` `7fe26f1` (my run): tsc 0 · 258/258 · build 0 · migrate 18/18 on an empty DB (151 tables) · drift clean · E2E 35/35. A's claims held for #43 and #44.
- **Fixed (P2 integrity/privacy): a second Finish re-posted the workout.**
  - PATCH `isFinished: true` ran every completion side effect each time: feed post, PR events, AI inbox generation, creator-drop completions.
  - Real UI on `main`: ending the same workout in two tabs posted it to friends twice. A retry or two concurrent requests did the same.
  - Now `storage.closeWorkoutLogOnce` claims the transition atomically. Only that request runs the side effects, and a finished log can't be reopened through PATCH.
  - Discard uses the same claim, so Finish and Discard can't both win.
- **Fixed (P2 truthful data): the export's `personalRecords`** counted discarded workouts (kept in the export since #44) and sets that were never completed. A discarded 140 lb attempt became her squat record.
- Evidence: `e2e/finish-once.spec.ts` (3 tests) fails on `main` and passes on the fix. Both guards were mutation-checked. Screens: `docs/evidence/2026-12-05-finish-once/`. Branch E2E 38/38.
- **Open P3s (new):**
  - `POST`/`PATCH /api/set-logs` accept sets on a finished or discarded log (harmless now, should 409).
  - About 75 hand-written `queryFn` fetches outside #43's six have no enforced `r.ok` check (add a guard).
  - The session summary labels an athlete's first-ever log of an exercise "PR" ("1 PR today").

## 2026-12-05 Session A — a discarded workout is not history
- **Fixed (P2 truthful data / integrity):** "Discard and start today's" closed the log with `isFinished = true`, the same flag as Finish, so every history reader counted the discarded sets.
  - Real backend, `main`: finished 3 × 10 @ 100, then a session abandoned after two sets at 140 and discarded. Today's logger showed "Last session · best set 140 lb" and **suggested 140** (a 40% jump). The coach got a PR alert for the discarded session.
  - Fix: **100**, no PR alert.
- **Now:** discard stamps `workout_logs.discarded_at` (additive migration 0017, nullable). History reads skip it:
  - storage: `getWorkoutLogs`, `getAllWorkoutLogs`, `getWorkoutLogsSince`, `getAllSetLogs`, `getLastSetLogs`, `getExerciseSetHistory`. That covers 77 callers: progression, Last Session, coach alerts and churn, adherence, readiness, NSV, achievements, AI context, synthesis, EA.
  - raw SQL: social streak, weekly rollup, PR feed events, share-card PRs, buddy stats and challenges, goal tracker, state-machine tier counts, coach KPIs, the experience-tier backfill.
- **Kept:** the row and its sets. The athlete's own `/api/me/export` includes it with `discardedAt` (`includeDiscarded`). A discarded log can't be finished (PATCH → 409, which would post it to the feed) or shared (409). `discardedAt` isn't client-settable: the PATCH whitelist omits it, and it's dropped from `insertWorkoutLogSchema`.
- **Product call (logged in `DECISION_LOG.md`, reversible):** partial discarded sets don't count either.
- Evidence: `e2e/discard-history.spec.ts` (2 tests) fails on a `main` build and passes here. Screens: `docs/evidence/2026-12-05-discard-history/`.
- Gates: tsc 0 · `npm test` 258/258 · build 0 · migrate 18/18 on an empty DB (151 tables) · drift clean · `test:e2e` 35/35.

## 2026-12-04 Session B — independent evaluation of #41
- All gates re-run on `main` `cad78f3` (my run): tsc 0 · 258/258 · build 0 · migrate 17/17 (empty DB) · drift clean · E2E 23/23. A's claims held.
- **Committed** the ratchet regression A had only as a scratch script: `e2e/cycle-ratchet.spec.ts` (sessions backdated directly in the throwaway DB, local hosts only). It fails on pre-#41 (200 ≠ 205), on #41-before-Codex (high-volume case), and on an unbounded de-nudge mutation (210).
- **Fixed (P2 truthful data / privacy):** "Discard" on the resume prompt sent the Finish PATCH, so a discarded session posted a public `workout_completed` feed event (volume, top set), AI inbox insights and creator-drop completions. Now `POST /api/workout-logs/:id/discard` (owner only, unfinished only) with no side effects. `e2e/discard-workout.spec.ts`.
- Codex review on #42: discarding also ends a creator's live session on that workout (no drop, no completion).
- **Fixed (P2 reliability):** a new coach's first profile save raced the lazy profile create → 500 (20/36 in a concurrent repro; it also made the coach PR-alert spec flaky). Atomic upsert. `e2e/coach-profile-race.spec.ts`.
- Branch `fix/discard-and-cycle-e2e-2026-12-04`: E2E 31/31. Details: `docs/engineering-log/2026-12-04.md` → Evaluation.

## 2026-12-04 — Pages preview crashes (founder report)
- 17 of 345 role × route preview views crashed (Today, Activity, Buddies, Schedule, Clean sport). Causes: stale fixtures (`/api/buddies`, `/api/adherence`), plus 6 hand-written query functions that fed error bodies to list code. That second cause was a **production** crash on any 401/429/500. Fixed with `fetchJson`, correct fixtures, and a guarded Today strip.
- New guards: `scripts/preview-smoke.mjs` in the Pages workflow (fails before deploy) and `e2e/error-responses.spec.ts`.

## 2026-12-04 Session A — cycle ratchet, cycle reason, in-progress callers
- **Fixed (P1 integrity): the cycle nudge lost ~3% every cycle.** `cycleNudgeFactor` never took a luteal/menstrual baseline fully back up, and every cycle passes menstrual → follicular.
  - Real backend, `main`: follicular 205 lb last cycle, luteal 195 lb → this follicular day prescribed **200**. Fix: **205**.
  - Now the upward de-nudge may go as far as the normal load she has actually shown in full-load sessions in the last 42 days (`demonstratedNormal`), and no further. Ignoring a luteal nudge still can't turn into a ~6% jump.
  - Pure helpers `cycleNudgeOn` / `demonstratedNormal` in `shared/load-cap.ts`; the route only gathers data. Evidence reads this exercise's sets from every finished session in the window, not the 50-set history (Codex review: a 6-sets-every-2-days athlete otherwise still ratcheted, 200 vs 205 on the real backend). A six-cycle simulation (sessions every 2–5 days, with and without plate rounding) holds 103/97 exactly.
- **Fixed (P2 truthful UI):** the nudge changed the number with no reason given ("Hold" at 205 under "Last session 195"). `progressionReason` now ends "Follicular phase: today's weight is set about 3% above your usual working load." (athlete-only endpoint).
- **Callers audit (B's P3):** unfinished logs are at most one per user (single-open invariant; legacy rows backfilled).
  - Coach PR alert read the in-progress session: a mid-workout first set opened a partial "PR" alert, which then blocked the real one (one open alert per type). **Fixed**: newest *finished* session, finished-only priors.
  - AI in-workout coach "last performance" fell back to history incl. today's sets. **Fixed** (`finishedOnly`). Endpoint-level test UNVERIFIED (needs a model key); storage flag is covered by B's E2E.
  - Equipment-swap e1RM: today's completed set is real evidence for today's swap. **Kept**, comment added.
  - NSV: runs at finish and excludes the finishing log, the only unfinished one. **No change.**
- Gates: tsc 0 · `npm test` 258/258 · build 0 · migrate 17/17 on an empty DB (151 tables) · drift clean · `test:e2e` 23/23. New/extended specs fail on a `main` build.

## 2026-12-03 Session A — cycle nudge into the single cap; truthful creatine + workout labels
- **Fixed (P1 integrity):** the ±3% cycle-phase nudge multiplied before the cap and was never taken back out.
  - On `main`, a pain-capped (70%) follicular day prescribed 75 lb to a 100 lb lifter.
  - Same-phase sessions ratcheted 100 → 105 → ….
  - Now `cycleLoadNudge`/`cycleNudgeFactor` in `shared/load-cap.ts`: no nudge on a capped day, a nudged baseline is de-nudged, nudge and cap are applied once and rounded once.
  - The nudge is not written to `set_logs` (that would disclose cycle phase to coaches).
- **Fixed (P2 truthful UI):** Profile/creatine showed "0% · Depleted" for athletes who never logged creatine. Now `tracking: false` gives a "Not tracking" (or "No recent doses") empty state with no percentage.
- **Fixed (P2 workout):**
  - Previous performance now shows the last session's best set, the same session as "Last Session", flagged "lighter day (~70%)" when it was capped. An earlier heavier set is labelled as such.
  - The Deload chip uses a downward icon.
- Gates: tsc 0 · `npm test` 253/253 · build 0 · migrate 17/17 on an empty DB · drift clean · `test:e2e` 21/21. The 3 new E2E specs fail on a `main` build. Details: `docs/engineering-log/2026-12-03.md`.

## 2026-12-02 Session A — load caps (PR #34 review findings)
- **Fixed (P1 integrity):** load caps compounded. A set logged under a cap became the next day's baseline (deload 100 → 70 → 50 lb), and full load never came back. And a pain reduce_load stacked on the synthesis "reduce" caused by the same pain report (server 85%, then the client applied another 30% ≈ 60%, against the prescribed 70%).
- **Now:** `shared/load-cap.ts` is the single cap resolver.
  - Most restrictive of readiness, pain, rehab and forced deload; caps never multiply.
  - `set_logs.load_cap_pct` (server-set, additive migration 0016) records the cap each set was done under.
  - Progression builds from the most recent uncapped sessions.
  - The client no longer multiplies; the per-exercise label shows the same cap ("~70% load (pain)").
- Evidence: `test/load-cap.test.ts` (6). Two E2E specs in `e2e/cross-domain.spec.ts` fail on the pre-fix build (50 vs 70; 85 vs 70) and pass now. Screens: `docs/evidence/2026-12-02-load-caps/`.
- Gates: tsc 0 · `npm test` 242/242 · build 0 · migrate 17/17 on empty DB · drift "No schema changes" · `test:e2e` 12/12. **Merged to main as #34 (`cf263e4`).**
- **Fixed (P2 logger, safety):** on a capped day, "Same weight" (first set) and "Log All Sets" filled last session's uncapped weight, so one tap could log 100 lb under a 30% pain cut. Autofill now uses the server's capped prescription and today's adjusted RPE. The suggestion card now uses the swapped exercise's id, matching the last-set lookup. E2E fails on main (100) and passes on the branch (70 × 3, cap 0.7 recorded). `test:e2e` 13/13. Branch `feat/capped-autofill-2026-12-02` (PR #35).
- **Fixed (P1 auth):** new email sign-ups intermittently landed on the role picker. A session-save race in `/api/auth/register` sat behind the CI flake on #35. Reproduced at 7–11/80; 0/400 after the fix. Spec: `e2e/auth-signup.spec.ts`. `test:e2e` 14/14.

## 2026-12-02 Session B — independent evaluation of #32–#35
- Every gate re-run on `main` `6a8838f`, with my own run and not the PR numbers: tsc 0 · `npm test` 242/242 · build 0 · migrate 17/17 (empty DB) · drift clean · `test:e2e` 14/14. A's claims held.
- **Fixed (P1 integrity), PR #36:** wedding post-event Transition compounded (100 → 85 → 70; 50 with pain). Now a cap source in `shared/load-cap.ts`, recorded on sets.
- **Fixed (P2 mobile/a11y), PR #37:** Profile goal row overflowed at 320px; goal edit, warm-up checkboxes and voice toggle had no accessible names; warm-up rows are now the tap target.
- **Fixed (P2 test reliability), PR #37:** E2E `register()` helper raced the first render (Scenario B 2-minute timeout); now waits for whichever sign-up screen appears. `e2e/harness-register.spec.ts`.
- Details and unfixed findings: `docs/engineering-log/2026-12-02.md` → Evaluation.

## Verified this session (local, isolated PG 16, production build)
- `npx tsc --noEmit` exit 0 · `npm test` 221/221 · `npm run build` exit 0 · `npm run db:migrate` 15/15
- `npm run test:e2e`: 8/8 — athlete journey, coach round trip, Scenarios A/B/C, quick workout, workout reliability, nutrition (Chromium, 390px). Reliability spec repeated 6/6 after the race fix.
- Fresh-DB seed: 12 programs / 242 exercises; `ensureCatalog()` re-adds a deleted program + exercise on an existing DB

## Defects found and fixed this session
1. Daily check-in never influenced readiness or the plan (Scenario A).
2. Synthesis "reduce" was a no-op on 3-set prescriptions; readiness "deload" unenforced.
3. Persisted synthesis went stale after check-in / sleep / pain / pathway change.
4. Dumbbell-only athletes were recommended a barbell/cable program.
5. Onboarding draft shared across accounts on one device; reload at "core complete" restarted onboarding; first name asked twice.
6. Today headline told athletes a workout would unlock readiness (it doesn't).
7. **P1** Reloading mid-workout showed logged sets as undone (two hydration races in `workout.tsx`); re-logging duplicated work.
8. **P1** API rate limit ran before auth, so every athlete behind one IP (gym Wi-Fi, carrier NAT) shared one 600 req/min budget. Now per user after auth (`applyApiRateLimit`).
10. Primary Nutrition tab and nutrition tools page computed **different targets** (tab ignored the synthesis kcal delta and recomp day plan; tools page ignored the fat-loss block). One resolver now: `shared/nutrition-target.ts`; the tab shows today's adjustment.
9. Quick workouts only appeared in history if a program was active, and then were labelled as program day 1; unfinished logs could appear in "recent sessions".

## Open defects / observations (not yet fixed)

- P3 (B, 2026-12-28) stale profile replays: `POST /api/assessments/apply-pathway` (`routes.ts` ~11631, `{ ...profile, … }`) and `POST /api/rehab-program/generate` (~9406, `{ ...rest, … }`) write back a whole profile they read earlier. A coach's secondary-goal write (or any write) that lands in between is overwritten. The same class Codex flagged on #93; these predate it. Fix: write only the changed keys.
- ~~P2 creatine "0% · Depleted"~~, ~~P3 cycle nudge outside the cap~~, ~~P3 "Last Best Set" ambiguity + Deload up-arrow~~: fixed 2026-12-03 (#39).
- ~~P1 mid-workout "last session" was today's own in-progress sets~~: fixed 2026-12-03 Session B (`fix/in-progress-history-2026-12-03`). `GET /api/exercises/:id/last-sets` and `/progression` now read finished workouts only (`finishedOnly`). Remaining callers reviewed 2026-12-04 Session A: coach PR alert and AI coach context fixed; swap e1RM and NSV correct as is.
- ~~P2 cycle-nudge ratchet across cycles~~: fixed 2026-12-04 Session A (evidence-bounded upward de-nudge).
- **P3 (by design, documented)** Cycle phases use UTC calendar days throughout (`computeCyclePhase` does the same for "today"); there is no per-user timezone. An evening session in the Americas can fall on the next UTC day. `completedAt` is the insert (start) time. Fix needs a user timezone field (product change).
- ~~P2 discarded workouts still count as finished history~~: fixed 2026-12-05 Session A (`discarded_at`, migration 0017).
- ~~P3 second Finish re-posts side effects~~: fixed 2026-12-05 Session B (#45).
- ~~P3 set-logs accepted on finished/discarded logs~~, ~~P3 first-ever log labelled PR~~: fixed 2026-12-06 Session A.
- **P3** Replay dedupe is client-side (identical set already stored in that workout). A server idempotency key on `set_logs` (additive column) would be stronger; not needed for the cases tested.
- ~~**P2** guided video-coach finish~~: fixed 2026-12-11 Session B (`fix/guided-finish-2026-12-11`). Old note: Guided video-coach session: never sends `isFinished`, so a guided session is never finished history (finished-only reads such as progression, Last Session and PRs skip it); advances the *active* program with a separate client PATCH (the two-request pattern B fixed for the logger); offline behaviour UNVERIFIED. Not fixed 2026-12-07: the pose model loads from storage.googleapis.com, blocked in the sandbox, so a guided session can't be driven to a failing test. Needs a self-hosted model (`VITE_POSE_MODEL_URL`) or a test seam.
- ~~**P3** (B, 2026-12-11) Guided mode with nobody in frame (0 tracked reps): "Finish Set" stores a completed 0-rep set.~~ Fixed 2026-12-13 A.
- **P3** (B, 2026-12-11) The guided page goes to the summary even when the finish request fails (a toast says so; the workout stays open).
- **P3** (B, 2026-12-11) Google sign-in with an email that already has a password account hits `users_email_unique` (`upsertUser` keyed on the Google id), so that sign-in fails. Account linking is a product and security decision.
- ~~**P3** (B, 2026-12-11) `/api/affiliate/signup` simultaneous-duplicate race~~: fixed 2026-12-12 Session A.
- **P3** (A, 2026-12-12) Duplicate set rows from before 2026-12-12 stay (a re-log updates only the oldest); a dedupe would be destructive (founder approval).
- ~~**P3** (A, 2026-12-12) Progression rounds in pound plate steps, so a kg athlete's suggestion can be an odd kg value (135 lb = 61.2 kg).~~ Fixed 2026-12-13 A (`shared/plate-step.ts`).
- **P3** (A, 2026-12-12) Guided page ignores Finish for 1.5 s after moving to the next exercise (test-only so far).
- **P3** Rest that ends while the phone is locked can't alert her (needs notification permission or push; product decision). Video-coach has its own separate rest countdown, not reviewed (A, 2026-12-07).
- **P3** Offline queue: a set refused for a postpartum core lock (409) is reported as "workout already finished or discarded"; startup drain has no timeout (resume read waits on a hanging connection) (B, 2026-12-06).
- **P3** About 75 hand-written `queryFn` fetches have no enforced `r.ok` check (B, 2026-12-05).
- **Correction to the UTC P3 below:** `user_profiles.time_zone` exists (the social streak already uses it), so a cycle-day fix may not need a schema change.
- **P3** Unknown-phase day (period log > 75 days old): a luteal baseline is still de-nudged up to +3% with no reason shown (`cycleLoadAdjustment` null).
- **P3** `demonstratedNormal` takes the heaviest set regardless of reps; heavy/volume-day athletes can over-credit evidence (bounded by the de-nudge).
- **P3** `/api/workout/chat` "last performance" takes the 5 newest sets, which can mix two sessions; endpoint UNVERIFIED (no model key).
- **P3** `startLive` race can open two live sessions for one workout; the finish hook ends only the newest.
- **P3** (B, 2026-12-23) Train With: with auto-publish on (the default), finishing a session publishes it in a fire-and-forget hook; a manual `POST /api/creators/me/drops` for the same log right after races it and returns 400 "duplicate key value violates unique constraint creator_drops_log_idx", leaving an orphan program workout in the drops program. `publishDrop` should treat the conflict as "already published".
- **P3** (B, 2026-12-23) Workout logger at 320 px: the weight input placeholder clips ("Weight (lb" cut); the prescription reads "1 sets x 10 reps".
- ~~**P3** (B, 2026-12-23) `PATCH /api/coach/program-exercises/:id/progression-mode` lets a coach change a slot of any program one of her clients is on, including a shared catalog program (every athlete on it).~~ Reproduced and fixed 2026-12-24 A (per-athlete `athlete_progression_modes`; the bulk APRE tag had the same write). Existing library tags: "Awaiting founder" #10.
- **P3** Discard prompt body text is low-contrast (axe pass).
- **P3** `/creatine` header says "TODAY 20g" (generic loading) while "Your weight-based dose" says 24.5 g/day loading for the same athlete: two different numbers for today's dose.
- **P3** On a capped day the suggestion reason can read "RPE was high (7.0). Hold weight until RPE comes down" (the day's adjusted target RPE is 5). True, but it reads as criticism of a session done as prescribed.
- **P3** 320px sweep: 1–3 small/unnamed controls each on Recovery, Programs, Quick Workout, Profile, not yet itemised (WP1.3 axe pass).
- **P3** Sets logged before 2026-12-02 have no recorded cap, so capped days in older history still count as baseline.
- **P2** Main client chunk > 500 kB (Vite warning) — perf WP6.2.
- **P3** Workout logger: a set's reps placeholder shows target ("8-12") as the input value hint; fine, but RPE/weight defaults untested on resume.
- Not yet traced: nutrition, recovery, sports performance, rehab UI flows, coach messaging/scheduling/billing, AI surfaces (no keys here).

## Blockers
- Production/staging: GCP billing (founder). No live-integration testing possible without keys (see `INTEGRATION_STATUS.md`).

## Local environment recipe (this sandbox)
```bash
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /home/claude/pg/data -o '-p 5433 -k /tmp' start"
export DATABASE_URL=postgresql://postgres:x@127.0.0.1:5433/aithos_test
npm run build && AFFILIATE_PROGRAM_ENABLED=true NODE_ENV=production PORT=5055 RATE_LIMIT_AUTH_PER_15MIN=500 SESSION_SECRET=local-e2e-session-secret-0001 node dist/index.cjs &
# DATABASE_URL must also be exported for the test process (cycle-ratchet, workout-sync, guided-finish edit the throwaway DB)
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
```

## Next executable task
**P2 closed 2026-12-14** (`feat/p2-close-2026-12-14`). Next: **P3** goal profile driving program generation/quick workout. **WP3.4 Scenario D (low EA)** remains queued under P6.
