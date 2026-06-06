# VOLT — Multi-Persona Capability & Interconnection Audit

**Date:** June 6, 2026
**Question audited:** Does the app actually deliver on its intended vision — a single platform that is a **personal trainer, dietician, recovery coach, physical therapist, sports trainer/coach**, and a **business platform for coaches** — and is *everything interconnected*?
**Method:** Six parallel deep code sweeps (one per persona + one dedicated interconnection sweep), tracing each capability schema → server route → client page. Verified `npx tsc` exits 0 (zero type errors). Spot-checked the highest-leverage claims by reading source directly.

---

## TL;DR Scorecard

| Persona | Verdict | Completeness |
|---|---|---|
| **Personal Trainer** | Production-grade, fully wired end-to-end | ~100% |
| **Recovery Coach** | Production-grade (real wearable OAuth + webhooks) | ~100% |
| **Coach Business Platform** | Production-grade (real Stripe / Stripe Connect / Twilio / Resend) | ~95% |
| **Sports Trainer / Performance** | Strong for strength + endurance; missing field-sport testing | ~80% |
| **Physical Therapist / Rehab** | Clinically sound logic, fully wired; no *licensed-PT* role/sign-off | ~70% |
| **Dietician** | Core complete; gaps in food DB depth, hydration, micronutrients | ~70% |
| **Interconnection ("everything connected")** | Genuinely multi-domain in places; key links still siloed | **6/10** |

**Bottom line:** This is a remarkably mature, genuinely impressive codebase — 125 DB tables, ~22k lines of routes, ~85 client pages, real third-party integrations (Stripe, Stripe Connect, Twilio, Resend, six wearable providers, OpenAI + Anthropic + MediaPipe). The six personas are **all present and overwhelmingly real** (not stubs). The vision is ~85% realized. The remaining 15% is concentrated in **(a)** a handful of per-persona depth gaps and **(b)** the *interconnection layer* — which is where the owner's "everything must be interconnected" bar is only partly met today.

---

## 1. Personal Trainer — ✅ Production-grade

Fully wired, no stubs found. Highlights:

- **AI program generation** (`/api/ai-program/generate`, GPT-4o) respecting PAR-Q+ contraindications, pathway guardrails, healthspan bias; persists to `programs`/`programWorkouts`/`programExercises`.
- **Progressive overload**: double-progression engine (`progression-engine.ts`), **APRE** autoregulation (`/api/workout/apre/anchor` + `/next-week`, Mann/Bryant matrix), RPE, and **VBT** progression modes per exercise.
- **Readiness-based load adjustment**: `forcedDeloadUntil` caps prescribed load up to 30% live on the workout endpoint.
- **Exercise library**: 927 exercises after wger.de backfill; biomechanical metadata; on-demand GIF media.
- **Workout/set logging + smart rest timers + voice cues**.
- **AI video form coaching** (`/api/video-coach/analyze` + `/api/form-audits`): real MediaPipe pose extraction, squat-anthropometry-aware cues, coach review loop, quota + Stripe overage billing.
- **Exercise swaps**, **PRs / ensemble-1RM**, **report card**, **analytics** — all live.

**Gaps:** none material. (`ai-spotter.tsx` is just a marketing redirect to `/video-coach` — intentional.)

---

## 2. Recovery Coach — ✅ Production-grade

- **Readiness** = HRV (ln-RMSSD z-score) × **ACWR** acute:chronic workload, with sleep logs as HRV proxy fallback. Verdict matrix (green/caution/stop).
- **Auto-deload**: daily scheduler triggers a forced 7-day deload when low-HRV **and** high-ACWR *co-occur* (not either alone), with cooldown + coach alert + athlete notification.
- **Sleep hub**: composite score (duration + HRV-vs-baseline + hygiene checklist + quality), "Tonight's Plan" (bedtime window, caffeine/blue-light cutoffs, supplement timing).
- **Recovery hub**: 18 tools × 6 modality categories, tool-gated personalized daily plan, streak tracking, AI recovery chat (real Claude + athlete context).
- **Wearables**: **real** OAuth + token refresh + webhooks for **Garmin, WHOOP, Oura, Withings, Strava, Fitbit** (+ HealthKit push, manual). 6-hour polling safety net. Synthetic data appears **only** in dev when provider keys are absent (clearly flagged `demo:true`).
- **Ghost mode**: wearable activity reclassifies "missed" training days as `unstructured_high_output`, feeding streaks + suppressing false missed-session alerts.

**Gaps:** none material. Recovery-modality *prescription* is not yet auto-driven by the live readiness verdict (see Interconnection #7).

---

## 3. Coach Business Platform — ✅ ~95% Production-grade

- **Roster / client detail / command center / approvals / triage** — fully wired (141 coach routes).
- **Billing — REAL Stripe**: checkout sessions, subscriptions (solo/studio/pro/agency), billing portal, idempotent webhook handler, 3-tier dunning (D0/D3/D7), AI-overage metered usage records, coach discount codes.
- **Scheduling**: sessions, availability, reminders (24h/60m), session payment checkout, **iCalendar (.ics)** export.
- **Messaging / broadcasts**: AI-drafted broadcasts (Claude), audience targeting, delivery + open + reply tracking.
- **Affiliate — REAL Stripe Connect**: auto-enroll, attribution windows, tiered + recurring commissions, clawbacks, monthly payout sweep with Transfers API, encrypted W-9/W-8BEN, $25 min payout.
- **KPIs**: MRR, ARPA, LTV, retention (30/60/90d), churn sparkline, utilization. **Churn-risk** rule-based scoring (15-min scanner). **Coach alert engine** (missed sessions, poor recovery, HRV drop, pain, biomarker tiers, low EA).
- **Onboarding + client migration**: CSV/Excel/Google-Sheets import, **AI column mapping** (Claude) with heuristic fallback, free-form program → JSON translation, 72h magic-link invites, **Twilio SMS** invites.
- **Notifications**: real **Resend** email + real **Twilio** SMS + in-app, all with graceful dev preview-mode.

**Note / corrected finding:** one sweep flagged `gpt-5.1` (used in `coach-briefing-service.ts:54`, `routes.ts:3436/3549`, chat integration) as a "non-existent model / breaking bug." **This is a false positive** — GPT-5.1 is a real OpenAI model (released Nov 2025). No fix needed; the audit agent's training data was simply stale. Verified directly.

**Real gaps:** Ensure prod has `RESEND_API_KEY` / `TWILIO_*` / Stripe price-IDs set (silently degrades to preview otherwise). Web-push token infra exists in schema but isn't fully wired to a route.

---

## 4. Sports Trainer / Performance — 🟡 ~80%

**Works fully:** VBT (real Web Bluetooth pairing to GymAware/Push/Beast-class sensors, camera fallback), power profiling / load-velocity / MPV trends, cardio/VO2max (ACSM equations, VT1/VT2 zones, test battery: Cooper / 1.5-mi / Rockport / Queens-College, cardiometabolic safety caps), competition peaking (sport-specific periodization for PL/WL/BB/CrossFit/generic), clean-sport WADA checker (AI-assisted), mental performance (daily check-in + trends + insights).

**Missing:**
- **Field-sport athletic testing**: no vertical/broad jump, **RSI**, 40-yd / 10-20m sprint splits, agility (5-10-5, T-test, Illinois), Wingate.
- **Normative scoring tables** by age/sex/sport.
- **GPS / accelerometer external-load** (sprint distance, high-speed running, player-load) for team-sport athletes.
- WADA checker is **LLM-reasoned, not a deterministic banned-substance DB lookup** (acceptable as a "starting point," but flag the liability).

---

## 5. Physical Therapist / Rehab — 🟡 ~70%

**Clinically sound and fully wired:**
- **Pain triage** (NICE NG59-style red-flag detection → train_around / reduce_load / rest / see_professional), with exercise swaps applied to the active program.
- **Rehab intake** (red flags + PAR-Q+ + NPRS + modified ODI + SFMA self-report) → **gated** AI program generation (refuses to generate if any red flag / PAR-Q+ ticked), tiered (isometric_only → regression → moderate → loaded).
- **Clinical assessments**: PAR-Q+, NASM-OPT, FMS (7 patterns), Y-Balance, ROM — **real MediaPipe pose** + Claude scoring, versioned history, PAR-Q+ coach-acknowledgment gate.
- **24-hour pain rule** → traffic-light auto-progress/regress in rehab pathway.
- **ACL return-to-sport gate**: LSI ≥90% + H:Q ≥60% with research-grade re-rupture risk multiplier; **jump/run/agility movements locked** until criteria met.
- **Pelvic floor / postpartum / DRA**: symptom check-ins, progressive Kegel protocol, 4-phase DRA progression, doming flags, PT-referral CTA on persistent symptoms.
- **Biomarker triage**: free-T:cortisol ratio + micronutrient flags (ferritin, vit-D, hs-CRP, hemoglobin) → coach alerts.

**The core gap — there is no *licensed PT* in the system:**
- Only `coach` and `athlete` roles exist; **no `physical_therapist` role**, no PT sign-off / clearance signature, no PT template library.
- `see_professional` outcome currently links to a **generic web search**, not real telehealth / PT referral.
- Rehab programs are **AI-generated**, never PT-prescribed or PT-reviewed → liability exposure for true clinical rehab.

---

## 6. Dietician — 🟡 ~70%

**Production-grade core:**
- Nutrition logging (manual + **AI photo analysis** via Claude Vision + barcode via Open Food Facts).
- BMR/TDEE + macro engines with **pathway-aware targets** (standard, recomp carb-cycling, postpartum/lactation, fat-loss with 14-day recalibration).
- **AI Dietitian chat** — real Claude, persistent transcript, generates + persists meal plans and shopping lists (with hard-refresh survival), reads dietary prefs/restrictions + today's consumed macros + pathway context.
- Meal plans + shopping lists (weekly/biweekly/freezer modes, share/export).
- **Supplements**: ISSN weight-based dosing, evidence catalog (A–D grades), adherence, supplement↔recovery correlation.
- **Energy availability (LEA/RED-S)**: 7-day rolling EA, tiered, with RED-S education banner.

**Gaps:**
- **Food database is shallow** — meal-plan macro lookup is a static ~10-food dictionary (`FOOD_MACROS`/`SWAP_DB`); barcode relies entirely on an external API with **no server cache/fallback**.
- **No hydration tracking** (no table, route, or UI) — confirmed absent.
- **No athlete-facing micronutrient tracking** (vitamins/minerals from food); micronutrients exist only as coach-entered lab values.
- **RED-S / low-EA intervention is read-only for the athlete** and auto-enforced **only on the recomp pathway** (see Interconnection #2).

---

## 7. Interconnection — 🟡 6/10 ("everything must be interconnected")

This is the dimension the owner cares most about. **What's genuinely connected today:**

| Link | Status | Enforcement |
|---|---|---|
| Readiness/HRV → Training | ✅ Connected | Auto forced-deload writes `forcedDeloadUntil`; live weight cap |
| Sleep → Readiness | ✅ Connected | Sleep log → HRV proxy in verdict |
| Pain → Training | ✅ Connected | Triage → exercise swaps on active program |
| Wearables → Readiness + Adherence + Body-comp | ✅ Connected | One ingest feeds many domains; ghost-mode |
| Circadian (shift work) → Training | ✅ Connected | Heavy-axial lifts auto-swapped on severe circadian load |
| Shared **coaching-memory** → all AI features | ✅ Connected | Dietitian, briefing, report, micro, recovery AI all read same goal/injury/trend context (prevents contradictory AI) |
| Pathway → state-machine sub-program routing | ✅ Connected | Pathway graph drives transitions/gates |

**The siloed / missing links (the real work):**

1. **Low-EA protection is recomp-only.** `recompVolumeCapForLowEa()` hard-returns `null` unless `pathway === "recomp"` (verified, `energy-availability-service.ts:119`). A fat-loss or hypertrophy athlete in clinical Low-EA gets an alert but **no automatic protection**. → *Generalize the EA cap to all pathways.*
2. **Pain never reaches coaching-memory.** `injury_summary` is derived from the *static profile*, not live pain reports. The AI "doesn't remember" that the athlete reported shoulder pain 3× in 2 weeks. → *Write a `recent_pain_history` memory key from pain check-ins.*
3. **Goal/pathway change doesn't cascade.** Switching Fat-Loss → Recomp rotates the state-machine sub-program but **doesn't re-target nutrition, re-evaluate the active program, or clear stale progression/swaps.** → *Cascade on pathway change.*
4. **Nutrition is largely a one-way sink.** A pain-driven training cut doesn't lower macro targets; training-day vs rest-day carbs are templated, not enforced; supplement correlations are insight-only.
5. **Cycle phase is informational, not actuating.** It tints an emphasis chip and nudges carbs, but doesn't fire a state-machine deload trigger the way pain/readiness do.
6. **Coach view is a daily snapshot, not a live unified synthesis.** The briefing lists training/recovery/nutrition *separately*; nothing synthesizes "Low EA + poor sleep + high volume → deload **and** raise calories." Structured pain outcomes aren't surfaced on the dashboard.
7. **Recovery modalities aren't auto-prescribed from readiness.** A "stop" verdict tells the athlete to take it easy but doesn't generate the mobility/Z2/breathwork session — the athlete must navigate to the hub.
8. **Circadian meal-retime template isn't applied** to live nutrition targets (only shown as a suggestion).

**Biggest single opportunity (named by the interconnection sweep):** a **Unified Daily Synthesis engine** — one nightly/realtime pass that reads *all* signals (readiness, pain, EA, cycle, circadian, sleep, adherence) and emits **one compound recommendation** (training load × nutrition target × recovery protocol × supplement timing) that both the athlete dashboard and the coach command center render from a single source of truth. This is the architectural keystone that would take interconnection from 6/10 → 9/10.

---

## Recommended roadmap to "make the vision real"

**Tier 1 — Interconnection keystone (highest leverage for the owner's bar):**
- **A. Unified Daily Synthesis engine** + a single `daily_synthesis` table both dashboards read from.
- **B. Generalize Low-EA volume cap to all pathways** (small, high-safety-value change).
- **C. Pain → coaching-memory** (`recent_pain_history` key) so all AI shares injury context.
- **D. Pathway-change cascade** (re-target nutrition, re-evaluate program, clear stale suggestions/swaps).

**Tier 2 — Per-persona depth gaps:**
- **E. Dietician:** hydration tracking (table + ring + goal); a real cached food database (e.g., USDA FDC / cache Open Food Facts server-side); athlete micronutrient roll-up from logged foods.
- **F. Physical Therapist:** add a `physical_therapist` role + clearance/sign-off trail + real telehealth/PT-referral wiring for `see_professional`.
- **G. Sports Trainer:** field-athletic testing battery (jump/RSI/sprint/agility) + normative scoring.

**Tier 3 — Polish:**
- Coach unified "all-domain scorecard" view; web-push wiring; WADA deterministic DB; circadian meal-retime auto-apply; cycle-phase state-machine trigger.

---

*All findings traced to source; `npx tsc` clean (0 errors) at audit time. No runtime/black-box QA was performed — recommend smoke-level Playwright coverage on the readiness card, dietitian chat, and the coach command center before launch.*
