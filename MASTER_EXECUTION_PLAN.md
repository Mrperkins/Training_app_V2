# Master execution plan

Dependency-ordered work packages (WP). Each WP ships a user-facing or engineering outcome with an acceptance test. Status: ☐ todo · ◐ in progress · ☑ done (with evidence in `REQUIREMENTS_TRACEABILITY.md`).

QA, security, accessibility and reliability run in every wave; they are not deferred to Wave 7.

## Wave 0 — Baseline and triage
- ☑ **WP0.1 Reproducible local stack** — isolated PG 16, `db:migrate`, production build, server with local auth. *Accept:* `/readyz` ok, seed counts match catalog. (2026-12-01)
- ☑ **WP0.2 Real-backend E2E harness** — `e2e/`, `npm run test:e2e`, `.github/workflows/e2e.yml`. *Accept:* athlete + round-trip specs green locally; CI job green on PR.
- ◐ **WP0.3 Traceability walk** — fill §7–§13 rows by walking each capability in the browser against the real backend.

## Wave 1 — Product experience foundation
- ☐ **WP1.1 Design system doc → code** — reconcile `DESIGN_SYSTEM.md` with `lib/volt.tsx`, skin tokens and `aithos/honest.tsx` primitives; one Button/Chip/Panel/Section set used by new screens. *Accept:* Quick Workout, Programs, Today use shared primitives; no inline one-off colours outside tokens.
- ☐ **WP1.2 Responsive matrix** — Playwright projects at 320/390/430/768/1024/1440, Chromium + WebKit; screenshot baselines for Today, Train, Programs, Workout, Nutrition, Coach roster. *Accept:* no horizontal overflow; nav reachable; baselines committed.
- ☐ **WP1.3 Accessibility pass** — axe in E2E + manual keyboard/focus on the five tabs and workout logger. *Accept:* zero serious/critical axe violations on primary routes.

## Wave 2 — Athlete core and reliability
- ☑ **WP2.1 Equipment-aware onboarding recommendation** (2026-12-01)
- ☑ **WP2.2 Onboarding resilience** — resume at bridge, per-account draft, name prefill (2026-12-01)
- ☑ **WP2.3 Workout reliability** (2026-12-01: reload resume + double-tap; 2026-12-06: offline queue actually used, survives app close, drained before Finish; 2026-12-07: rest timer is a persisted deadline — it had never counted down; survives lock, reload and focus mode) — duplicate-set prevention, refresh/resume mid-session, offline queue flush, timer consistency. *Accept:* E2E: log sets → reload → resume with sets intact; double-tap logs once.
- ☑ **WP2.4 Quick Workout on real backend** (2026-12-01) — E2E instant generate → run → complete → history + log notes.
- ☐ **WP2.5 Progress truthfulness** — e1RM/PR/volume charts from real sets; honest empty states. *Accept:* E2E after two sessions shows correct e1RM.

## Wave 3 — Cross-domain completion
- ☑ **WP3.1 Scenario A** check-in → reduced session (2026-12-01)
- ☑ **WP3.2 Scenario B** pain → triage → session (2026-12-01)
- ☑ **WP3.3 Scenario C** pathway cascade (2026-12-01; stale swaps/overrides still to assert)
- ☐ **WP3.4 Scenario D** low EA → training + nutrition never contradict.
- ☐ **WP3.5 Scenario E (extended)** coach edits a custom workout → athlete completes → progression suggestion uses it.
- ☐ **WP3.6 Scenario F** conflicting wearable observations → dedupe + attribution.
- ☑ **WP3.7 Nutrition actuation** (2026-12-01; shared resolver; E2E meal/water/supplement on primary tab. Barcode/photo need provider keys) — synthesis kcal delta reaches the target the Nutrition tab shows; log meal/hydration/supplement from the primary tab (E2E).
- ☐ **WP3.8 Recovery session launch** — prescribed session launchable and completable from Recovery.

## Wave 4 — Unified intelligence
- ☐ **WP4.1 AI eval suite** — fixtures of representative athletes; deterministic checks (no invented data, pathway/injury awareness, coherence across specialists), run against a recorded or live model in staging.
- ☐ **WP4.2 Context freshness** — memory invalidation on pain/pathway/coach changes asserted.

## Wave 5 — Coach platform
- ☐ **WP5.1 Coach onboarding UI E2E** (brand → photo → pricing → … → command center).
- ☐ **WP5.2 Messaging, scheduling, approvals** round trips.
- ☐ **WP5.3 Billing in Stripe test mode** (no live charges).

## Wave 6 — Production hardening
- ◐ **WP6.0 Rate limit per user** ☑ (2026-12-01)
- ☐ **WP6.1 IDOR sweep** — table-driven ownership tests over every `:id` route.
- ☐ **WP6.2 Performance budget** — code-split the >500 kB chunk; Lighthouse CI on preview + local prod build.
- ☐ **WP6.3 Staging** — needs founder infra decision (GCP billing). Blocked.

## Waves 7–8 — Refinement and launch certification
Visual critique cycles against `DESIGN_SYSTEM.md` acceptance criteria; production smoke; founder acceptance.

## Founder priority order (2026-12-01, supersedes wave order where they differ)
| P | Work | Status |
|---|---|---|
| P0 | Consolidate PRs onto main (#32 → #33; preserve #30's drift gate) | ☑ 2026-12-02: #34 (all of #33 + later work, review findings fixed) merged to main `cf263e4`; #30's drift gate is on main via `e2e.yml`. #30 itself left for the founder to close |
| P1 | Integrity, safety, auth: explainable session adjustment; pre-auth rate limits | ☑ 2026-12-01 (`shared/session-adjust.ts`, `server/hardening.ts`); 2026-12-02 single non-compounding load cap (`shared/load-cap.ts`); 2026-12-03 cycle-phase nudge brought under it (no stacking on caps, no same-phase compounding); 2026-12-04 no cross-cycle ratchet (evidence-bounded de-nudge), cycle reason shown, coach PR alert and AI "last performance" read finished sessions only; 2026-12-05 discarded workouts are no longer history (`discarded_at`; progression, Last Session, streak, PRs, coach alerts/KPIs, adherence, goals); 2026-12-05 B: Finish is a one-way atomic transition (no duplicate feed/PR posts), export records truthful; 2026-12-15 A: sets logged after an exercise swap are stored as the lift she did (were saved as the original lift); Redo keeps the logged exercise; historic rows await a founder call; 2026-12-16 A: swap-pairing audit closed — APRE/VBT pause on a swapped slot (were run and filed as the original lift), coach targets follow their lift (back squat's target was prefilled into and used up by goblet squats), progression scan keys a swapped lift to no slot (approving it replaced the back squat's target) (docs/evidence/2026-12-16-session-a); 2026-12-17 A: coach progression in her unit — a kg athlete's increase on her plates (22.5 kg goblet squat → 27.5, was 27.04 "add 10 lb"), coach views read/edit her unit, wedding Transition card never above 85%; a pain- or readiness-gated card now holds her load (it said "holding load" and proposed the increase) (docs/evidence/2026-12-17-session-a); account recovery missing (founder: email provider) |
| P2 | Flagship Today + Active Workout, before/after screenshots | ☑ 2026-12-14 A (closed; founder visual acceptance is gate 17). Today plan-first card, check-in prompt, adjustment + why, rest-day path; workout banner overflow fixed (docs/evidence/2026-12-01-today). 2026-12-02: logger autofill respects today's load cap. 2026-12-03: previous performance agrees with Last Session (lighter day flagged), Deload icon points down, creatine honest empty state (docs/evidence/2026-12-03-truthful-loads). 2026-12-06: offline sets survive closing the app (were lost), flaky-Wi-Fi sets queued, Finish sends queued sets first and never claims an open session is saved, closed workouts refuse sets (409), first log is "First log" not PR (docs/evidence/2026-12-06-workout-truth). 2026-12-07: rest timer counts down (it was frozen at the full rest), keeps real time through a locked phone, survives reload and focus mode; warm-up folds after the first working set (docs/evidence/2026-12-07-rest-timer). 2026-12-11 B: a guided video-coach session finishes the workout and moves the program in one request (it was never finished history); camera/pose test seam (docs/evidence/2026-12-11-session-b). 2026-12-12 A: logger ergonomics — Redo corrects the stored set (it stored set N twice; one row per set number now, also for offline replays and guided sets), kg athletes type kg (were typing into a pound field: 60 kg saved as 60 lb), 44 px Same weight/Same reps/Redo (docs/evidence/2026-12-12-logger-ergonomics). 2026-12-13 A: progression suggests plate loads in her unit (kg athlete: 62.5, not 61.2) and an increase is at least one plate (80 lb read "Increase · 80"; a luteal nudge read "Increase · 195" after 200); read-only loads show plate values as typed; guided Finish with 0 counted reps asks for her reps instead of storing a 0-rep set (docs/evidence/2026-12-13-plate-steps). 2026-12-13 B: a capped load never rounds above the cap (a 70% pain cap of 62.5 kg read 45 kg) and a hold never adds weight (132.5 lb read "Hold · 135") (#55, docs/evidence/2026-12-13-session-b). 2026-12-14 A: before/after pass — pre-P2 `618ad70` vs now, same seeded athlete (`e2e/visual/p2-screens.capture.ts`, docs/evidence/2026-12-14-p2-before-after): rest timer 2:00 → 1:54 after 6 s, deload screen overflow 12 px → 0, Today states the plan and why; one regression found and fixed (Log Set 1 at 915 px, below the 844 px fold, with the warm-up open); kg APRE/swap loads on kg plates; pain badge states the cut shown; polite 0-rep live region. Open P3: on a deload day with two banners and a 10-item warm-up, Log Set 1 is below the fold |
| P3 | Distinct goal pathways + primary/secondary goals, migration, coach view | ◐ Identity, profiles, migration + backfill, onboarding, coach view, AI context done (`shared/training-goals.ts`). 2026-12-15 A: Quick Workout is built from the goal profile (reps, rest, effort, selection, lead jump, conditioning, circuit; return-to-activity limits survive a chip; clinical pathway outranks a stored goal) (docs/evidence/2026-12-15-session-a). 2026-12-18 A: the recommended template is ranked by her goal (Get Stronger → Powerbuilding, was Fundamentals Upper/Lower; return to activity and clinical pathways get none — a rehab athlete was offered Fundamentals Full Body); goal-change cascade — a goal write follows the latest change (`resolveGoalWrite`: Profile goal sheet now moves the goal, macro recalculation no longer turns strength into hypertrophy, pathway switches move it), the server re-picks the template on every goal/kit/schedule/pathway change, coaching memory refreshed (docs/evidence/2026-12-18-session-a). Also P1: server-managed billing/entitlement/safety fields no longer writable through profile endpoints (#64). 2026-12-19 A: Profile shows her training goal and has a picker for the nine goals she can pick (healthspan-pathway athletes and strength ↔ hypertrophy were unreachable). It posts only the goal; clinical pathways show return to activity and why, with no picker (docs/evidence/2026-12-19-session-a). 2026-12-20 A: every AI coach names her training goal (`goalForAI`). The Recovery Coach read the pathway, defaulting to "Hypertrophy"; coach report, Nutritionist, workout chat and briefing read the calorie bucket. Recovery Coach gets the goal's recovery priorities; the Recovery hub no longer ships her whole stored context; an unknown goal sub-type no longer crashes Profile; GOAL card header fits 320 px (docs/evidence/2026-12-20-session-a). 2026-12-21 A: AI runtime verified against a local model stand-in (`e2e/model-standin.ts`, a second server whose providers point at a recording stub). The workout chat, coach AI report, coach briefing and Nutritionist prompts were UNVERIFIED and are now asserted at runtime. Defects found and fixed: the swap marker leaked into the chat and the swap chip never appeared; a failed chat read "Done."; kg loads reached the chat and coach report in pounds; model JSON was stored unchecked and crashed the shared report; a failed briefing was cached for the day. Profile "Calorie goal" row (docs/evidence/2026-12-21-session-a). 2026-12-22 A: AI program generation validated against the goal profile — the builder is built for her goal (nine goals, hers preselected; return to activity on a clinical pathway), the prompt carries the goal profile and her secondary goal's dose (`planForGoals`, first use) and lifts in her unit; `checkAiProgram` applies her limits to the model's program on generate and save (a postpartum athlete's Box Jump/Burpee and 3-rep RPE 9 squat were stored on `main`) and lists every change (docs/evidence/2026-12-22-session-a). Next: goal prescription at serve time (#7); nutrition and Progress from the goal profile; a UI to set the secondary goal |
| P4 | Personalised wellness baselines, cold start, anti-oscillation | ☐ |
| P5 | Typed AI action system per `AI_AUTONOMY_POLICY.md` + scenario tests | ☐ (policy written) |
| P6 | Scenario D (low EA) and E-extended, F | ☐ |
| P7 | Browser matrix (Chromium/WebKit/Firefox, 320–1440), a11y (axe), bundle/perf | ☐ |
| P8 | Remaining athlete features | ☐ |
| P9 | Athlete operations readiness (monitoring, backups, support) | ☐ |
| P10 | Coach platform | ☐ |
