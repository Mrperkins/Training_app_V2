# Aithos — Product Constitution

**Authority order:** explicit founder instructions → `AITHOS_FULL_VISION_COMPLETION.md` (active scope contract) → this file → everything else. `SHIP_AITHOS_1_0.md` is **superseded** (it was a reduced-scope contract; it is kept for history only).

This file does not restate the contract. It records the rules every engineering session works under and the founder decisions that aren't written anywhere else.

## North star
One personal performance operating system: strength coach, recovery coach, nutrition, rehab/PT-support, sports performance and the human-coach business platform — six capabilities on **one longitudinal athlete state**, coordinated by a shared intelligence layer (`buildUserContext()` → Daily Synthesis → team brain / coaching memory). Athlete and coach portals are two views of the same records.

## Non-negotiables (from the contract + master directive)
1. Full original vision. "MVP", "core launch" or "post-launch" never justify leaving a capability disconnected.
2. Truthful UI. No prototype or sample values presented as a user's data; honest empty states instead. The GitHub Pages preview is explicitly labelled sample data and is never evidence of production behaviour.
3. Signals must **actuate**: a Daily Synthesis directive changes the prescription, the nutrition target, or a launchable recovery session — not just a text card.
4. Primary five-tab experience (Today · Recovery · Train · Progress · Nutrition) owns its actions; no `*-classic` detours.
5. Deterministic engines own calculations, clinical constraints, permissions and state changes; language models interpret and communicate. Model output is validated before use.
6. Coach and athlete never diverge: every coach action round-trips through persisted athlete state.
7. Security, privacy, clinical guardrails, ownership isolation and billing integrity are gates, not features.
8. No claim without evidence: a passing build, an existing route or an AI's statement is not verification.

## Founder decisions on record
| Date | Decision | Source |
|---|---|---|
| 2026-10 | Athlete side launches first; coach white-label as a branded web app with Stripe Connect, platform fee, "Powered by Aithos" credit, Pro/Agency coach plans. | Founder direction |
| 2026-10 | AI usage metered with daily/weekly caps plus à-la-carte credits (implemented: `shared/ai-metering.ts`). | Founder direction |
| 2026-10 | No eating-disorder screen (SCOFF) in the AI safety layer. | Founder direction |
| 2026-10 | Glass / stained-glass styling removed; Noir home, Atelier workout screens. | Founder direction |
| 2026-11 | Wants accessible previews without paid GCP running; GitHub Pages preview is the interim showcase. | Founder direction |
| 2026-12-01 | Quick Workout + space scanner + expanded catalog accepted for PR (#32); master directive adopted as the operating brief. | Founder chat |
| 2026-12-01 | **Distinct goal pathways** on shared infrastructure: maximal strength, hypertrophy, athletic performance, power, endurance, body-fat reduction, recomposition, general fitness, healthspan, return to activity. Not relabels of hypertrophy, and not duplicated engines. Each goal drives exercise selection, frequency, volume, intensity, rep ranges, rest, progression, periodization, recovery priorities, nutrition, assessments and progress metrics, identically across onboarding, profile, AI, Daily Synthesis, programming, nutrition, recovery, progress and coach view. Existing records migrate safely. | Founder decisions v2 |
| 2026-12-01 | **Primary + secondary goals** with priority, time horizon, available time, equipment, sport, events, recovery limits and preferences. Conflicts resolve through phase prioritisation, concurrent-training management and minimum-dose maintenance; trade-offs are explained; a goal change cascades and invalidates stale recommendations. | Founder decisions v2 |
| 2026-12-01 | **Personalised wellness**: rolling individual baselines, conservative cold start, communicated uncertainty, outlier/missing-data handling, subjective vs objective weighting, response learning without causal claims, stability so directives don't oscillate. Clinical red flags stay deterministic and are never overridden by a baseline. High-impact rules need professional review before commercial activation. | Founder decisions v2 |
| 2026-12-01 | **Rehab = advanced support tooling only.** No licensed-PT role or credentialing; Aithos is never marketed as a licensed physical therapist. | Founder decisions v2 |
| 2026-12-01 | **Two daily autonomous sessions authorised** — A (engineering) then B (independent evaluation + remediation), never editing concurrently. Routine PRs may merge autonomously after all gates; major product decisions, destructive or irreversible changes, substantial spend, clinical-authority changes and public releases still need the founder. Branch protections and required reviews are never bypassed; tests are never weakened to pass. | Founder decisions v2 |
| 2026-12-01 | AI coaching autonomy is governed by `AI_AUTONOMY_POLICY.md` (typed actions, permission levels, audit, reversal, human-coach authority). | Master directive v2 |

## Open decisions that need the founder
See `DECISION_LOG.md` → "Awaiting founder". The PT persona, pathway identity and scheduling questions were settled on 2026-12-01 (above).
