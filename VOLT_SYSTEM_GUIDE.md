# VOLT — Comprehensive System Guide

**A plain-English description of the app, every feature, and the background logic and algorithms that power them.**

Audit basis: most recent commit on branch `claude/codebase-audit-docs-GuANf` (`5f98739` — "Close interconnection gaps #5 + #8"). Scope: the entire codebase (`shared/`, `server/`, `client/`) and all documentation. Emphasis, per request, is on the **background logic and algorithms** and how every feature is **interconnected**.

---

## 1. What VOLT Is (the original purpose)

VOLT was built to be a single app that replaces a whole team of specialists: a **strength & conditioning coach**, a **recovery/readiness coach**, a **longevity (healthspan) coach**, a **rehab/physio first responder**, and a **registered dietitian — all in the user's pocket.** It is "evidence-based" by design: nearly every number it shows an athlete is derived from a named formula or a published guideline (Mifflin-St Jeor, Epley/Brzycki, Zourdos RPE, Loucks/IOC RED-S, Gabbett ACWR, Helms protein, ACOG/NICE clinical screens, the WADA Prohibited List, ISSN supplement positions), and the code repeatedly refuses to invent numbers when the inputs aren't there.

It serves two user types from one engine:
- **Athletes** — get a daily plan, a guided workout with an AI video form coach, nutrition and supplement guidance, recovery/sleep coaching, and pathway-specific programming (fat loss, muscle, rehab, pregnancy, postpartum, wedding prep, longevity).
- **Coaches** — get a roster dashboard, auto-generated progression suggestions, alerts (deload, pain, energy crisis, churn risk), AI client reports, billing/affiliate tooling, and a state-machine view of where each client is in their program.

The defining idea is **fusion**: every domain (training, nutrition, recovery, sleep, cycle, circadian, pain) produces a signal, and a central engine fuses them into **one** compound daily recommendation rather than ten disconnected cards. The single most important file to understand the whole app is `shared/daily-synthesis.ts` — the "one plan" engine described in Section 4.

### Scale of the system
- **130 database tables** (`shared/schema.ts`, ~3,800 lines).
- **543 API endpoints** (`server/routes.ts`).
- **~95 athlete/coach pages** (`client/src/pages`).
- **8 training pathways**: Fat Loss, Hypertrophy, Body Recomp, Rehabilitation, Wedding Prep, Intrapartum (Prenatal), Postpartum, Healthspan (longevity).
- **~25 standalone "science" modules** in `shared/` that hold the pure, unit-tested algorithms.

### Engineering philosophy (why the logic is trustworthy)
The math lives in **pure functions** in `shared/` and `server/algorithms.ts` — no database calls, no side effects, inputs in / result out. This means the *same code runs on the phone and the server*, so the athlete's screen and the coach's screen can never disagree, and each algorithm is independently unit-testable (the `test/` suite covers the nutrition, strength, readiness, athletic-testing, rehab, circadian, and WADA engines). The I/O "service" wrappers (e.g. `daily-synthesis-service.ts`) just gather data, call the pure function, and persist the result.

---

## 2. The Coaching Pillars at a Glance

| Pillar | What the user experiences | Core engines |
|---|---|---|
| **Training coach** | A periodized program that auto-progresses load/reps/sets, an AI video form coach, exercise swaps for equipment/injury | `algorithms.ts` (1RM, RPE, double-progression, APRE, VBT, periodization, volume landmarks), `progression-engine.ts` |
| **Readiness/recovery coach** | A daily green/caution/stop verdict, auto-deloads, recovery sessions, sleep optimization | `hrv-readiness.ts`, `sleep-service.ts`, `recovery-modalities.ts`, `circadian.ts` |
| **Dietitian** | Calorie/macro targets that recalibrate, an AI chat dietitian, meal plans, shopping lists, energy-availability (RED-S) safety | `algorithms.ts` (TDEE, macros, fat-loss, recomp, EA, carb-cycling), `energy-availability-service.ts`, AI dietitian route |
| **Supplement advisor** | Weight-scaled dosing, A–D evidence grades, creatine phase tracking, "is it working?" insights | `supplement-dosing.ts`, `supplement-evidence.ts`, `creatine-phase.ts`, `supplement-correlation.ts` |
| **Clean-sport guardian** | Instant screening of any supplement against the WADA banned list | `wada-prohibited.ts` |
| **Rehab/physio first responder** | Structured pain triage, exercise swaps, forced rest, clinical-clearance gates | `pain-triage.ts`, `rehab-protocols.ts`, state-machine gates |
| **Longevity/specialized coach** | Pathways for pregnancy, postpartum, wedding peaking, competition peaking, healthspan | `postpartum.ts`, `cycle-phase.ts`, `wedding-prep.ts`, `competition-peak-service.ts` |
| **Engagement layer** | Achievements/streaks, "ghost mode" wearable credit, AI nudges, commitment contracts | `algorithms.ts` (milestones), `ghost-mode.ts`, `ai-notifications.ts` |

---

## 3. The Daily Synthesis — the spine that connects everything

Before describing each domain, here is the engine that fuses them, because it's what makes VOLT "one coach" instead of ten widgets. (`shared/daily-synthesis.ts`, gathered by `server/daily-synthesis-service.ts`, recomputed for every athlete daily ~90 s after boot and then every 24 h.)

**Inputs (each gathered "best-effort" — if one engine fails, that signal degrades to null instead of breaking the whole plan):**
- Readiness verdict + ACWR (from the HRV/workload engine)
- Energy-availability tier (latest persisted snapshot)
- Active pathway (fatLoss, hypertrophy, …)
- Most-severe active pain outcome + its location + recommended alternative modalities
- Menstrual cycle phase (only if the athlete opted in)
- Circadian severity (from today's check-in)
- Latest sleep score (0–100)
- Whether a forced-deload window is active
- Days since last workout
- Today's hydration as a fraction of goal

**The decision algorithm (highest authority wins):**

1. **Training directive** is chosen by a strict precedence ladder:
   - Pain flagged "see professional" → **REST**, load 0%, priority HIGH.
   - Pain "rest" OR a forced-deload window OR readiness "stop" → **REST or DELOAD** (load 0% or 70%), priority HIGH.
   - Pain "reduce_load" OR readiness "caution" OR severe circadian load OR **menstrual phase** → **REDUCE** to ~85% load, "stop 1–2 reps shy of failure," priority ELEVATED. (Cycle is the *weakest* trigger — it only sets "reduce" if nothing stronger already did, making it soft, athlete-overridable autoregulation.)
   - Otherwise → **FULL** ("clear to train as programmed"). If training-around pain is active, it notes the swaps.

2. **Nutrition directive** is led by energy availability on *every* pathway: low-clinical EA → **+400 kcal** today (priority HIGH, "chronic Low-EA suppresses recovery, hormones, adaptation"); reduced EA → **+200 kcal**; otherwise pathway-aware copy (hold the deficit on fat loss, ease toward maintenance on a deload day). Cycle phase nuances it (follicular/ovulatory = "fuel the harder sessions"; luteal = "small carb bump").

3. **Recovery directive** prescribes concrete modalities → an *ordered recovery session* (e.g. mobility 12 min, breathwork 8 min, Zone-2 25 min, sleep protocol). A sleep score < 50 forces a sleep-hygiene action and raises priority. Severe circadian load adds light management. Menstrual phase adds low-impact movement. This means a "stop" verdict produces an actual to-do list, not just "take it easy."

4. **Hydration** reads actual logged intake: below 40% of goal → flag "under-hydrated" + a concrete nudge; ≥100% → "goal met." Severe circadian load front-loads fluids + electrolytes.

5. **Headline** — a single human sentence ("All systems go — train as programmed," "Train lighter and eat a little more — recovery is the priority," "Green across the board — great day to push for PRs").

Every output also carries `flags` (chips) and `drivers` (the signal keys that fired) for full transparency. **This is the interconnection layer in code form** — the rest of this document explains where each of those input signals comes from.

---

## 4. Readiness & Autoregulation

### 4.1 Daily readiness verdict — `shared/hrv-readiness.ts`
The headline recovery number. It fuses two independent signals into one **Green / Caution / Stop / Unknown** verdict (worst signal wins):

**Signal 1 — Autonomic recovery (HRV).** It takes the natural log of morning HRV (RMSSD), computes the mean (μ) and standard deviation (σ) of `ln(HRV)` over the prior 7 days (excluding today), and z-scores today: `z = (today − μ) / σ`.
- `z ≤ −1.0` → autonomic flag (parasympathetic suppression — incomplete recovery).
- `z ≤ −2.0` → severe autonomic flag.

**Signal 2 — Workload spike (ACWR, Acute:Chronic Workload Ratio, per Gabbett 2016).** Acute = sum of (sets × reps) over the last 7 days. Chronic = the *average of the last four weekly totals*. Ratio = acute ÷ chronic.
- `> 1.5` → spike (injury risk); `> 1.8` → severe spike; `< 0.8` → under-training (informational only).

**Verdict matrix:** severe autonomic OR severe spike → **Stop**; either single flag → **Caution**; both in bounds → **Green**; fewer than the minimum samples → **Unknown**. "Stop" is what triggers the recommend-deload pathway. The engine also returns a **coach-neutral** one-liner ("AI recommends a deload…") so the athlete's private signals (e.g. cycle) are never exposed to the coach.

### 4.2 Composite injury-risk stratifier — `algorithms.ts §20`
A 4-signal additive score (0–10): ACWR (>1.3 → 3 pts, >1.1 → 1), sleep debt (>10 h → 2, >5 h → 1), HRV z-score (<−1.5 → 3, <−1.0 → 1), consecutive training days (>5 → 2). **Score ≥ 7 = mandatory rest.** This is the harder, multi-factor backstop behind the readiness verdict.

### 4.3 Auto-deload trigger — `algorithms.ts §12`, driven by `progression-engine.ts`
A deload is recommended when **either**:
- (a) An ordinary-least-squares linear regression of average reps over ≥3 weeks has a slope worse than **−8%/week** (performance regression) → cut volume **50%**, **or**
- (b) Pre-workout soreness has been **>3/10 for 2+ consecutive days** → cut volume **40%**.

For **healthspan** athletes the cut is bumped +10 percentage points (capped at 60%) to prioritize tissue recovery. When it fires, the coach gets an alert *and* the engine auto-writes reduced-volume suggestions for every recently trained lift (weights held, sets cut).

### 4.4 Sleep debt adjuster — `algorithms.ts §17`
Accumulated debt vs a 7-hour/night target over 7 days. Intensity scale = `max(0.6, 1 − (debt/10) × 0.08)` (10 h debt → 80% intensity, 20 h → the 60% floor). Recovery-priority flag flips on at >5 h debt.

---

## 5. Sleep, Circadian & Recovery

### 5.1 Sleep optimization — `server/sleep-service.ts`
**Composite sleep score (0–100), weighted:**
- **Duration (weight 50)** — a banded curve peaking at 7.5–9 h (100), dropping symmetrically to 15 for <5 h.
- **HRV vs 7-day baseline (weight 25)** — ratio ≥1.05 → 100 down to 25 for <0.75 (rewards above-baseline mornings).
- **Hygiene checklist (weight 15)** — 8 weighted habits (cool/dark room, no screens 60 min before, caffeine/alcohol/late-meal cutoffs, wind-down, consistent bedtime) totalling 100.
- **Manual quality rating 1–5 (weight 10).**

It ingests stage data from Whoop/Oura/Fitbit/Garmin/HealthKit (source priority whoop > garmin > healthkit > manual), preserving athlete-only hygiene data when overwriting from a wearable. **Tonight's Plan** back-computes a bedtime window, caffeine cutoff (−8 h), last-meal cutoff (−3 h), blue-light cutoff (−60 min), wind-down (−45 min), and magnesium/ZMA timing from the athlete's supplement stack, with pathway-specific notes (postpartum, peaking, rehab, menopause, luteal). A **readiness delta** tells the athlete how last night changed today ("+8 vs baseline — cleared for full intensity," "−9 — cap intensity and prioritize tonight").

### 5.2 Circadian / shift-work modulator — `shared/circadian.ts`
For shift workers, on-call staff, and long-haul travelers. It detects disruption severity (none/mild/severe) from sleep-block length (<4 h → severe), hours awake (≥24 h → severe, ≥18 h → mild), recent long-haul travel (<48 h → severe), and the athlete's saved shift schedule (chronic nights/on-call carry baseline load even when off). Outputs two actuators: **swap heavy axial lifts** (squat/deadlift/press get downgraded when CNS is compromised) and **retime macros**. The **shift meal-plan retimer** redistributes the *same daily totals* across 4 anchor slots around the shift (pre-shift 30%, mid-shift stabiliser 25%, mid-shift fuel 20%, post-shift recovery 25%) — front-loaded carbs for stable blood glucose through the wakeful "night," electrolyte cues, caffeine cutoff. This flows into the synthesis as `circadianSeverity` and into nutrition as the auto-applied timing overlay.

### 5.3 Recovery modalities — `shared/recovery-modalities.ts` + synthesis
A catalog of concrete recovery actions (mobility, breathwork, Zone-2 cardio, sleep protocol, low-impact movement, light management, "see a clinician"). The synthesis maps a set of modality keys to an **ordered, prescribed recovery session** with durations and "how-to" copy, so recovery is always actionable.

---

## 6. Training & Progression — the strength science

All of the following live as pure functions in `server/algorithms.ts`; `server/progression-engine.ts` is the orchestrator that reads logged sets and emits coach-approvable suggestions.

### 6.1 One-rep-max estimation — Epley + Brzycki ensemble
`estimated1RM = average( weight×(1+reps/30), weight×36/(37−reps) )`, valid 1–30 reps. Training max = 90% of e1RM. It also emits a full **load-zone table** (60–100% of e1RM with rep-range labels: 90% strength, 80% hypertrophy, 65% endurance).

### 6.2 RPE → load — Zourdos (2016) chart
A validated lookup table mapping RPE (6–10, half-point steps) × reps (1–12) to a %1RM (e.g. RPE 8 @ 5 reps = 81.1%). `rpeToLoad()` converts that into an actual prescribed weight for a known 1RM.

### 6.3 Double progression — the default driver
Push reps to the top of the range across *all* sets, then add weight and reset to the floor. Upper body +5 lb, lower body +10 lb. If any set is below the floor → hold load and build reps first.

### 6.4 The live progression engine — `progression-engine.ts`
Per lift, it aggregates the last 3 sessions and decides **load increase / rep PR / maintain**, with **RPE safety overrides** layered on top of double-progression:
- Last session RPE ≥ 9.5 *with missed reps* → always maintain.
- Sustained avg RPE ≥ 8.5 even while hitting reps → maintain ("consolidate before progressing").
Confidence scales inversely with RPE. Then a stack of pathway-aware overrides is applied **in order**: cycle-phase modifier (luteal/menstrual cut volume ~20%/10% and hold load) → wedding-prep peaking override → **Low-EA volume cap**. Suggestions are idempotent (no duplicates per open lift), honor a 7-day cooldown after a coach dismissal, and auto-dismiss stale Low-EA caps once energy recovers. A roster scan runs hourly for every coach.

### 6.5 APRE — Autoregulatory Progressive Resistance Exercise (Mann/Bryant)
Three protocols (apre-3 strength, apre-6 hybrid, apre-10 hypertrophy). Each uses an AMRAP "anchor set" whose rep count drives the next set's (and next session's) weight via a per-protocol matrix (e.g. apre-10: <5 reps → −10 lb upper / −15 lower; 8–12 = target → hold; ≥18 → +10/+15). Snapped to the nearest 2.5 lb.

### 6.6 VBT — Velocity-Based Training
Fits a per-user, per-exercise **Load-Velocity Profile** by least-squares regression of bar velocity (m/s) on load (lb). e1RM is the load where velocity = the minimum-velocity threshold (default 0.15 m/s). Confidence is graded by r² and sample count; a **freshness gate** (≤14 days, not low-confidence) decides whether to drive prescription off the VBT e1RM or fall back to rep-extrapolation. A real-time **velocity-loss auto-stop** terminates a set when bar speed drops >15% (watch at 10%) below baseline — protecting against junk volume. The state machine's `vbtVelocityLoss` trigger mirrors this for the VBT power sub-program.

### 6.7 Periodization builders
- **Linear Periodization (LP) block builder** — given mesocycle week + goal, returns Accumulation/Intensification/Realization/Transition with target sets, rep range, %1RM, RPE. Week 4 is always a deload (volume −40–50%, intensity held).
- **DUP (Daily Undulating Periodization)** — rotates Hypertrophy/Strength/Power by training age: beginners (<12 wk) all hypertrophy, intermediates alternate hyp/strength, advanced (>52 wk) rotate all three.
- **Volume landmarks (MEV/MAV/MRV)** — per-muscle weekly set thresholds (e.g. back MEV 10 / MAV 14–22 / MRV 25). Soreness ≥7 or stagnation shaves effective MRV by 20%.

### 6.8 Diagnostics & helpers
- **Muscle balance analyzer** — flags anterior dominance when push:pull >1.0 and prescribes corrective pull sets; flags missing leg volume.
- **Weak-point identifier** — lifts gaining at <50% of the athlete's average rate get flagged for accessory focus.
- **Tempo/TUT calculator** — target time-under-tension from a prescribed tempo, with an 80% compliance threshold.
- **Equipment- & injury-aware swap engine** — scores alternative exercises on primary mover (40), plane of motion (20), force curve (20), and joint-action Jaccard overlap (20); hard-filters by available equipment, pathway contraindications, and active injury locations (mapped from pain reports to biomech tokens), and back-computes a recommended load using resistance-profile equivalence factors (dumbbell ≈ 0.8, cable/machine ≈ 0.9, band/bodyweight ≈ 0.65 of barbell).

### 6.9 Athletic testing & power profiling — `shared/athletic-testing.ts`
A field-test battery (vertical/broad jump, RSI, 10m/40yd sprints, four agility drills, Wingate power/fatigue) scored against **sex- and age-graded** norm bands (poor → elite). Age grading applies a decline factor (1.0 at ≤25 down to 0.70 at 60+). It derives **RSI** (jump height ÷ contact time) and **Sayers peak power** from jump height + body mass, weights tests by **sport profile** (10 sports, each with primary/secondary qualities), and tracks GPS/IMU external load with the **same ACWR** logic as internal load.

---

## 7. The Pathway State Machine — how programs adapt over time

`shared/state-machine.ts` (types) + `server/state-machine/*` (engine, triggers, gates, registry, pathway graphs). This is the layer that decides **which sub-program** an athlete is on; the progression engine decides what happens *inside* it.

**Sub-programs** are string keys (e.g. `fl.medBase`, `hyp.vbtPower`, `pp.phase1`, `reh.rotatorCuff`) arranged into a **pathway graph** with an initial key, ordered outbound transitions, and entry gates. `evaluateUser()` runs daily and on every workout-log/check-in/biometric POST. It is **idempotent** (no rows written when nothing changes) and **per-user serialized** (concurrent evaluations chain so no duplicate transitions race).

**Triggers** (the "should we move this athlete?" rules):
- **`pain24h`** — the non-negotiable safety rule, evaluated *unconditionally before everything else*: pain ≤2/10 → advance, 3–5 → hold, **≥6 → force-regress one sub-program back + a 48-hour forced-rest lock** (anchored to the check-in time so it can't be silently re-extended) + a high-severity coach alert. It even overrides a coach "pin."
- **`lowEa`** — calls the energy-availability service; clinical Low EA (<30 kcal/kg FFM) fires a high-severity RED-S guard.
- **`weightLossPlateau`** — wraps the adaptive calorie adjuster (±0.2 kg/14 days rule) so the state machine reaches the same conclusion the dietitian does.
- **`anchorDate`** — wedding/event peaking (maps to accumulation/realization/peak-week blocks).
- **`mesocycleComplete`** — ≥28 days on a sub-program + ~12 workouts/month advances to the next block via a **tier-aware** next-key map (novices loop, advanced unlock VBT power, etc.).
- **`trimester` / `postpartumPhase` / `postOpWeek` / `domingDetected`** — date- and event-driven clinical phase routing.

**Gates** (the "is this athlete *allowed* in?" checks, fail-closed): PAR-Q+ clearance, ACL Limb-Symmetry-Index ≥90% & H:Q ratio ≥60% (return-to-sport), ACOG pregnancy screen, postpartum week windows (0–6 / 6–12 / 12+), **no active doming in 30 days** before return-to-running, and an **experience-tier gate** (always run, so a novice can't enter an advanced-only block even if the pathway author forgot to list it).

**Experience tier** (`shared/experience-tier.ts`) — novice / intermediate / advanced, classified generously from the *better* of self-reported training years (≥3 yr → advanced; ≥1 yr → intermediate) or logged workouts (≥200 → advanced; ≥40 → intermediate). Recomputed daily; "we trust behavior over self-report."

---

## 8. Nutrition — the dietitian in your pocket

The dietitian's math lives in `server/algorithms.ts` (pure) with `energy-availability-service.ts` as the safety wrapper and an AI chat dietitian for meal plans.

### 8.1 BMR & TDEE — Mifflin-St Jeor (+ measured RMR upgrade)
`BMR = 10·kg + 6.25·cm − 5·age + (5 male / −161 female)`. If the athlete uploaded an **indirect-calorimetry RMR** within 365 days (sanity-floored 800–4000 kcal), that replaces Mifflin and the result is tagged `bmrSource: "measured"`. TDEE = BMR × activity multiplier (sedentary 1.2 → extremely active 1.9). Training days add ~6 kcal/min of resistance work; rest days = TDEE × 0.9.

### 8.2 Macro partitioning — evidence-based
Protein is bodyweight-scaled by goal (fat loss/recomp 2.2 g/kg, muscle 2.0, strength 1.8, maintenance/endurance 1.6). Fat = max(0.8 g/kg floor, 25% of calories). Carbs fill the remainder.

### 8.3 Fat-loss dynamic target — `computeFatLossTarget`
The single source of truth for the deficit. It clamps the requested deficit to the **500–1000 kcal/day** band (sub-500 stalls progress; over-1000 drives lean-mass loss + RED-S risk), enforces a **1200 kcal/day floor**, projects weekly weight change (3500 kcal ≈ 1 lb fat), and recalibrates every 14 days as bodyweight (and thus BMR) drops so the deficit doesn't evaporate. It also biases the weekly template toward **4 resistance / 2 cardio** sessions to protect lean tissue.

### 8.4 Adaptive calorie adjuster — plateau breaker
Plateau = 14-day weight change ≤ ±0.2 kg after ≥4 weeks in deficit. Response scales with duration: ≥8 weeks → a **7-day diet break** at ~TDEE (current × 1.3); ≥4 weeks → a **2-day +200 kcal carb refeed** (leptin/glycogen). This same function powers the state machine's plateau trigger.

### 8.5 Body Recomposition — `recompTargets`
Simultaneous fat loss + lean preservation. Weekly-average baseline = TDEE − 10%. Carbs are **cycled by bodyweight** (1.5 g/lb training days, 0.35 g/lb rest days). Protein anchors to bodyweight (1.5 g/lb) or, for very lean athletes, to **lean body mass** (1.0 g/lb LBM, capped at 1.4 g/lb BW). Fat fills the remainder with a 0.4 g/lb floor for hormones. Returns a full 7-day plan.

### 8.6 Energy Availability (EA) / RED-S guard — the dietitian's safety net
`EA = (avg intake − avg exercise energy) / fat-free-mass(kg)` over a rolling 7 days (needs ≥4 logged days; zero-intake days excluded so "didn't log" isn't read as "fasted"). Tiers from Loucks 2007 / IOC RED-S 2018: **≥45 optimal, 30–45 reduced, <30 clinical Low EA (RED-S risk)**. This is one of the most interconnected signals in the app:
- It drives the synthesis nutrition delta (+200 / +400 kcal).
- Clinical Low EA **automatically caps weekly resistance volume** on *every* pathway (25% on recomp, 20% elsewhere) — bypassing coach approval so an energy crisis is contained immediately, and auto-released when EA recovers.
- It fires the state-machine `lowEa` RED-S guard and a coach alert.

### 8.7 Carb cycling & postpartum/lactation nutrition
- **Carb cycling** — training days carbs ×1.4 / fat ×0.7; rest days carbs ×0.6 / fat ×1.3; protein constant; weekly calories preserved.
- **Postpartum/lactation** (`shared/postpartum.ts` + `algorithms.ts §16d`) — a calorie **floor**, not a deficit (BMR × 1.4) plus a lactation add (**+500 kcal 0–6 mo, +400 kcal 6–12 mo, 0 after**) and an elevated protein floor (`max(1.7–1.9 g/kg, baseline + 20 g)` so a recomp athlete isn't stepped down). "Do not diet below the floor — it impairs milk supply and recovery."

### 8.8 AI dietitian, meal plans & shopping lists
A chat surface (server-side Claude with the athlete's dietary prefs/restrictions in the system prompt) that returns parseable meal-plan and shopping-list JSON; the athlete approves a plan, which seeds the **Meal Plan** tab (per-meal items, lock/swap/edit, copy-day) and generates a categorized **Shopping list** (weekly/biweekly/freezer scaling). The **circadian retimer** (§5.2) overlays shift-appropriate meal timing on top of the live targets.

### 8.9 Cycle-aware carbs & micronutrients
The follicular/ovulatory phase adds **+10–30 g carbs** (scaled to the athlete's base) to fuel the highest-capacity window (`cycle-phase.ts`). Micronutrient targets (`shared/micronutrients.ts`) round out the dietitian view.

---

## 9. Supplements & Clean Sport

Five cooperating modules let an athlete (or coach) answer: how much should I take, how strong is the science, where am I in my creatine cycle, will this get me banned, and is it actually working?

### 9.1 Weight-based dosing — `shared/supplement-dosing.ts`
A pure calculator that always **shows its work** (the exact formula string + the scientific source) and refuses to invent doses without bodyweight. Covers six canonical supplements:
- **Creatine** — loading 0.3 g/kg/day (capped 25 g, split into 4 doses) for 7 days, then maintenance 0.03 g/kg/day (floor 3 g).
- **Caffeine** — targets 4 mg/kg (range 3–6), hard-capped at 400 mg, schedule-aware (only on training days, 30–45 min pre-warm-up).
- **Beta-alanine** — fixed 5 g/day split AM/PM (28-day saturation).
- **Citrulline malate** — fixed 8 g pre-training (45–60 min out).
- **Protein** — 2.7 g/kg **LBM** (0.55 g/kg/meal) when lean mass is on file, else 2.0 g/kg BW (0.4 g/kg/meal), across 4 meals.
- **Omega-3** — fixed 2.5 g EPA+DHA (explicitly *not* weight-scaled).

Caffeine/citrulline timing is computed against the athlete's **next scheduled workout** ("Take at 4:15 pm — 45 min before your 5:00 pm session"), and a coach override is always honored (with the underlying formula still shown).

### 9.2 Evidence grading — `shared/supplement-evidence.ts`
A curated catalog of **33 supplements**, each with an A–D evidence grade (A = strong RCT support … D = anecdotal), category, mechanism, dose, contraindications, citations, and a default timing rule. Six entries bridge (`defaultSupplementKey`) into the live weight-based dosing engine; the rest use their static catalog dose.

### 9.3 Creatine phase classifier — `shared/creatine-phase.ts`
Figures out what phase the athlete is *actually* in (not_started / loading / maintenance) from real logs or a coach-set protocol (protocol wins; logs become an adherence input). Loading = 7 days at 20 g; maintenance = 5 g; a single ≥15 g log counts as a loading-strength dose; the slow route reaches ~95% saturation by ~28 days. Tracks trailing-7-day adherence.

### 9.4 WADA clean-sport screen — `shared/wada-prohibited.ts`
The anti-doping safety net — a **deterministic, offline lookup that runs before any LLM call**. Normalizes the name (lowercase, strip ®/™) and substring-matches against a banned table grouped by WADA class (S1 anabolics & SARMs, S2 peptide hormones, S3 beta-2 agonists, S4 hormone modulators, S5 diuretics/masking, S6 stimulants, S7 narcotics, S8 cannabinoids, S9 glucocorticoids) each tagged scope `always` or `in_competition`. Outcomes: **prohibited** (definitive — LLM skipped), **high_risk** (contamination-prone ingredients — non-definitive, "verify a batch-tested lot"), **clean** (NSF/Informed Sport — still "confirm the lot"), **unknown** ("this does NOT mean it's permitted"). It never auto-permits an unrecognized substance.

### 9.5 Supplement-outcome correlation — `server/supplement-correlation.ts`
The "is it actually working?" engine. Over a 28-day window (needing ≥5 taken-days and ≥7 paired-data days), it computes a **Pearson correlation** plus a percentage **lift** between a daily took/didn't series and five outcomes (a recovery composite of soreness+stress+sleep, sleep hours, training volume, energy, program adherence). It reports the strongest signal that clears |r| ≥ 0.25 and |lift| ≥ 5% as a sentence ("+12% recovery score on days you take this") — deliberately worded as association, not causation. Refreshed weekly.

---

## 10. Specialized & Clinical Pathways

### 10.1 Pain triage & rehab handoff — `server/pain-triage.ts`
A structured decision engine that turns an athlete-reported pain incident into one of four outcomes. **Red-flag screen first** (severity ≥9; burning chest/upper-back → cardiac referral; numbness+≥6 → nerve; sudden onset+≥7; night/unrelenting pain per NICE NG59; weakness; bowel/bladder/saddle → cauda equina). If any red flag → **see_professional** (14-day pause + clinician referral). Otherwise by severity: ≥7 → **rest** (7 days, mobility/Zone-2/breathwork), ≥4 → **reduce_load** (−30%, 7 days), <4 → **train_around** (swaps). It then **applies the plan to the live program** — writing exercise swaps for affected muscle groups across the next *N* days, preferring mobility/cardio replacements for rest outcomes and curated alternatives otherwise. This is what feeds the synthesis `painOutcome` driver (the highest-authority training override) and the state machine's pain24h trigger.

### 10.2 Postpartum & doming detection — `shared/postpartum.ts`
A **weeks-0–6 core-block lock** restricts core work to diaphragmatic breathing + deep transverse-abdominis drills (crunches/planks/sit-ups/leg-raises off-limits); loaded compounds stay but fire an in-session **doming self-check** on every set. A **doming regression dictionary** maps any exercise to a safer variant (plank → wall plank, sit-up → heel slide, squat → box squat, etc.). A vision-based (MediaPipe) or self-reported doming flag instantly regresses the athlete to Phase 1 via the state machine and blocks return-to-running until 30 days clear. Lactation nutrition is covered in §8.7.

### 10.3 Menstrual cycle sync — `shared/cycle-phase.ts`
Calendar-only phase detection (no wearables) from the last period start + cycle length (clamped 21–45 days; ovulation anchored at length−14). Per-phase training emphasis: menstrual = deload-friendly, follicular = build/volume, ovulatory = peak intensity/PR window, luteal = maintain/taper. It modulates training (synthesis "reduce" on menstrual; progression volume cuts in luteal/menstrual), nutrition (follicular carb bump), and sleep (luteal room-cooling). Crucially, the coach only ever sees **coach-neutral** copy ("Recovery focus," "Build phase") — never cycle terminology — preserving athlete privacy.

### 10.4 Wedding-prep peaking — `shared/wedding-prep.ts`
A date-anchored peaking mesocycle reverse-engineered from the event date: ≥15 days out cycles Accumulation/Intensification at full volume; days 8–14 = Realization (volume ×0.6, intensity held); days 0–7 = peak week (volume ×0.5, accessories pruned, "arrive fresh"); post-event = Transition (recovery), then a re-onboard prompt. Drives both the state machine (`anchorDate`) and the progression engine's per-suggestion override.

### 10.5 Competition peaking — `server/competition-peak-service.ts`
A full sport-specific periodization plan (powerlifting, weightlifting, bodybuilding, CrossFit, generic) built **backward from competition day** through base → hypertrophy → strength → peaking → peak/taper week, each phase with intensity range, volume descriptor, key exercises, weekly prescription, and **phase-specific nutrition** (e.g. bodybuilding peak-week depletion + carb load; powerlifting water cut + rehydration). A condensed plan handles <4 weeks' notice.

### 10.6 Healthspan / longevity & other pathways
The healthspan pathway tightens deload cadence (+10pp volume reduction) and prioritizes tissue resilience. Rehab protocols (`shared/rehab-protocols.ts`, `server/rehab-progression.ts`) carry structured clinical progressions (e.g. ACL return-to-sport gated on LSI/H:Q, rotator-cuff ERAS phases). Lab/biomarker uploads (`server/lab-report-extractor.ts`) feed the healthspan view.

---

## 11. The Coaching Intelligence Layer

### 11.1 AI memory — `server/coaching-memory-service.ts`
Before *every* AI interaction (dietitian, recovery chat, coach report, briefing), the app builds a compact "ATHLETE CONTEXT" block by auto-deriving semantic memory keys from live data: primary goal, injury summary, **recent pain history** (e.g. "right shoulder ×3, max 7/10"), experience level, performance trend (improving/declining from workout ratings), sleep-quality trend, recovery status, and mental-performance trend. This is what makes the AI surfaces "remember" the athlete instead of starting cold every time.

### 11.2 Coach-facing automation
- **Progression suggestions** (§6.4) — the hourly roster scan that proposes load/rep/set changes with confidence and reasoning, for one-click coach approval.
- **Coach alerts** — deload, pain-rule regression, RED-S, high-severity state transitions, churn risk; idempotent per (coach, client, type).
- **Coach briefings / AI client reports** — narrative summaries built on the memory context.
- **Coach-neutral signal projection** — cycle and other private signals are always abstracted to generic "platform AI" training emphasis for the coach.

### 11.3 Engagement & adherence
- **Achievement/milestone engine** (`algorithms.ts §11`) — streaks (3/7/14…200 days), session counts, weight & rep PRs, first-PR moments, best-volume weeks — emitted with dedupe keys and motivational copy.
- **Ghost Mode** (`shared/ghost-mode.ts`) — reclassifies an otherwise-missed day as `unstructured_high_output` when a connected wearable shows real stimulus (default ≥45 min Zone 2+ AND ≥350 active kcal, OR a logged strength session; conservative 60 min/500 kcal for rehab/postpartum so true rest isn't masked). It credits the streak *and* suppresses the "no sessions in N days" coach alert.
- **AI notifications** (`server/ai-notifications.ts`) — context-aware nudges; **commitment contracts** and charity stakes (`shared/commitment-charities.ts`) add accountability; **affiliate/referral** tooling (`server/affiliate-service.ts`) drives growth.

---

## 12. How It All Connects (the interconnection map)

The whole app is a directed graph of signals feeding the daily plan. Reading it as a flow:

```
Wearables / check-ins / logs / uploads
        │
        ├─ HRV + workload ─────────► Readiness verdict (Green/Caution/Stop)
        │                                    │
        ├─ Sleep stages/duration ──► Sleep score ─┐
        │                                          │
        ├─ Shift/travel data ──────► Circadian severity ─┐
        │                                                 │
        ├─ Nutrition + workout kcal ─► Energy Availability (RED-S) ─┐
        │                                                            │
        ├─ Period start ───────────► Cycle phase (private) ─┐       │
        │                                                    │       │
        └─ Pain report ─► Pain triage ─► outcome + swaps ─┐  │       │
                                                          ▼  ▼  ▼    ▼
                                            ┌──────────────────────────────┐
                                            │   DAILY SYNTHESIS (fusion)    │
                                            │  one training/nutrition/      │
                                            │  recovery/hydration plan      │
                                            └──────────────┬───────────────┘
                                                           │
        ┌──────────────────────────────────────────────────┼───────────────────────────┐
        ▼                          ▼                         ▼                            ▼
  Workout screen            Progression engine        State machine               Coach dashboard
  (load caps, swaps,        (load/rep/set + cycle/    (sub-program routing,       (suggestions, alerts,
   AI form coach)            wedding/Low-EA overrides)  gates, forced rest)         AI reports w/ memory)
```

Concrete examples of the interconnection (the emphasis of this audit):
- A bad night's **sleep** lowers the sleep score → synthesis raises recovery priority and the readiness delta caps today's intensity → the workout screen shows a reduced load.
- A **pain report ≥6/10** → pain triage writes program swaps + sets a 48-h forced-rest lock → the state machine regresses the sub-program and alerts the coach → the synthesis makes today REST and prescribes a recovery session → the swap engine excludes anything loading the injured region → the AI memory now "remembers" the flare on every AI surface.
- A few weeks of **under-eating** drops **EA** below 30 → the synthesis adds +400 kcal → the progression engine and state machine cap weekly volume automatically (no coach needed) → a RED-S coach alert fires → the cap auto-releases when EA recovers.
- An athlete enters **menstrual** phase → synthesis applies the weakest "reduce" trigger (overridable) → progression engine trims luteal/menstrual volume → sleep service cools the room → dietitian adds follicular carbs later in the cycle → the coach sees only "Recovery focus."
- A **wedding/competition date** approaching → the anchor-date trigger routes the peaking sub-program → wedding-prep multipliers override every progression suggestion → peak week prunes accessories and holds intensity.

---

## 13. Cross-Cutting Design Principles

1. **Pure-function science.** Algorithms are dependency-free and shared client/server, so the two never disagree and each is unit-tested.
2. **Fusion over fragmentation.** The synthesis exists so the athlete gets one plan, not ten cards.
3. **Safety overrides authority.** Pain (≥6/10) and clinical Low-EA bypass coach pins and approval flows — the only signals that can act without a human.
4. **Never invent numbers.** Missing bodyweight → no doses; missing FFM → no EA; unrecognized supplement → "unknown," never "permitted"; insufficient HRV samples → "unknown" verdict.
5. **Transparency.** Every recommendation carries its formula, its source, its drivers, and (for dosing) an editable override.
6. **Privacy by projection.** Cycle and other sensitive signals are abstracted to coach-neutral copy.
7. **Idempotency & best-effort.** Schedulers and the state machine never flood tables or break the whole plan when one signal fails.

---

## 14. Quick Reference — key thresholds & formulas

| Domain | Rule |
|---|---|
| Readiness HRV | `z = (ln HRV today − 7d mean)/sd`; ≤−1 caution, ≤−2 stop |
| Readiness ACWR | acute7d ÷ avg(4 weekly); >1.5 caution, >1.8 stop, <0.8 under |
| Injury risk | additive ≥7/10 → mandatory rest |
| Deload | reps slope < −8%/wk → −50% vol; soreness >3 for 2 days → −40% |
| Sleep score | duration 50% / HRV 25% / hygiene 15% / quality 10%, peak 7.5–9 h |
| 1RM | mean(Epley `w(1+r/30)`, Brzycki `w·36/(37−r)`); TM = 90% |
| RPE→load | Zourdos table (RPE 8×5 = 81.1%) |
| Double progression | +5 lb upper / +10 lb lower at top of range |
| APRE | anchor-set reps → per-protocol Δ, snapped to 2.5 lb |
| VBT | LVP regression; stop set at >15% velocity loss; e1RM at MVT 0.15 m/s |
| Volume | per-muscle MEV/MAV/MRV; −20% MRV when fatigued |
| BMR | Mifflin-St Jeor (+5 M / −161 F); measured RMR if ≤365 d |
| TDEE | BMR × 1.2–1.9; training day +6 kcal/min; rest day ×0.9 |
| Protein | 1.6–2.2 g/kg by goal; fat floor 0.8 g/kg |
| Fat loss | deficit clamped 500–1000 kcal, floor 1200; recalibrate 14 d |
| Plateau | ≤±0.2 kg/14 d after ≥4 wk → refeed (4 wk) or diet break (8 wk) |
| Energy availability | (intake−exercise)/FFM kg; ≥45 optimal, 30–45 reduced, <30 RED-S |
| Low-EA volume cap | recomp −25%, others −20% (auto, all pathways) |
| Lactation | +500 kcal (0–6 mo), +400 (6–12 mo); protein max(1.7–1.9 g/kg, base+20) |
| Cycle | menstrual 1–5, follicular 6–(ov−2), ovulatory ±1, luteal→end |
| Creatine | load 0.3 g/kg (cap 25, 7 d); maint 0.03 g/kg (floor 3) |
| Caffeine | 4 mg/kg, cap 400 mg, training days only |
| Pain triage | red-flag→see pro (14 d); ≥7 rest (7 d); ≥4 −30% load; <4 swap |
| Pain24h state rule | ≥6/10 → regress + 48-h forced rest + coach alert |
| Experience tier | adv ≥3 yr or ≥200 workouts; int ≥1 yr or ≥40 |
| Ghost mode | ≥45 min Z2+ AND ≥350 kcal, OR strength logged (rehab/PP: 60/500) |
| Supplement correlation | 28-d window; |r|≥0.25 AND |lift|≥5% |

---

*This guide describes the system as implemented at the audited commit. The authoritative source for any number is the corresponding pure-function module cited in each section.*
