# AI Autonomy Policy

Status: **adopted as policy 2026-12-01; enforcement code is work item P5** (see `MASTER_EXECUTION_PLAN.md`). Until the typed action system ships, the AI may only *recommend*; every state change still goes through existing deterministic endpoints that the athlete or coach triggers.

Authority order: founder → `PRODUCT_CONSTITUTION.md` → this file. Clinical red flags and deterministic safety engines outrank every level below.

## 1. Principles
1. **Deterministic engines decide; models interpret.** The model proposes a typed action. A validator decides whether it is allowed, and an engine executes it.
2. **Every autonomous change is typed, permissioned, audited, explainable and reversible.**
3. **Human coach authority wins.** When a coach is attached, coach-set constraints and approvals override the AI. The AI never silently undoes a coach decision.
4. **No clinical authority.** The AI never diagnoses (including RED-S), never clears return-to-play, and never relaxes a clinical red flag.
5. **Least data.** An action handler receives only the fields it needs, never raw health records or other users' data.
6. **No money movement and no arbitrary DB writes.** The AI cannot initiate charges, refunds or payouts, or run free-form queries.

## 2. Autonomy levels
| Level | Name | What the AI may do | Examples |
|---|---|---|---|
| 0 | Inform | Explain, summarise, answer | "Why is today lighter?" |
| 1 | Auto-apply, low impact | Apply within today's session, reversible, inside engine bounds; athlete is told what changed | Swap an exercise for available equipment; reorder accessories; apply the Daily Synthesis reduce/deload adjustment; suggest a rest-timer change |
| 2 | Propose → athlete approves | Multi-day or plan-level changes; athlete taps approve | Move a training day; change the weekly split; shift the nutrition target within the pathway's band; start a deload week early |
| 3 | Propose → coach/founder approves | Changes that alter goals, safety posture or another person's work | Change primary goal; extend a rehab phase; override a coach's programme; anything touching a minor's account |
| — | **Restricted** (never autonomous) | — | Diagnoses; relaxing pain/red-flag gates; deleting data; billing actions; changing permissions; contacting third parties; actions on other users |

An athlete may lower their own ceiling (e.g. "always ask me"), never raise it above the level for that action type. A coach may lower it for their athletes.

## 3. Typed action contract
Every action is a record:

```
{ id (uuid, idempotency key), type, level, actor: "ai"|"athlete"|"coach",
  subjectUserId, params (validated by the type's schema),
  reason (athlete-facing), evidence (signal ids, not raw values),
  status: proposed|approved|applied|rejected|expired|reverted,
  createdAt, decidedBy, appliedAt, revertOf?, expiresAt }
```

Execution rules:
- **Idempotent**: replaying an action id is a no-op.
- **Validated at execution time**, not only at proposal time. If readiness, pain or a coach constraint changed since proposal, the action is re-checked and may expire.
- **Bounded**: each type declares numeric bounds (e.g. a load change ≤ 15% per day), enforced by the engine rather than the prompt.
- **Reversible**: each type declares its inverse. "Undo" creates a `reverted` record and restores the prior state.
- **Audited**: every transition is appended to `plan_change_log`, visible to athlete and coach.
- **Stale-safe**: a goal or pathway change invalidates open proposals that depend on it.

## 4. Required scenario tests (before any Level 1+ action ships)
1. A Level 1 action is applied, shown and undone; the state equals the original.
2. A Level 2 action without approval never changes state; it expires.
3. A Level 3 action proposed by the AI cannot be approved by the athlete.
4. Replaying the same action id twice applies once.
5. A proposal that becomes unsafe (new pain report) is rejected at execution.
6. Restricted actions are refused even when the model emits them.
7. A coach constraint blocks a conflicting AI action, and the coach sees the attempt in the audit.
8. An action for user A can never touch user B (IDOR).

## 5. Engineering autonomy (scheduled sessions)
Authorised by the founder on 2026-12-01.
- **Session A (engineering)** and **Session B (independent evaluation and remediation)** run daily, B after A. They coordinate through a lock comment on control issue #21 (`<!-- aithos-session-lock -->`). If the lock is held, the other session does read-only review only.
- Routine PRs may be merged after **all** gates pass. Never bypass branch protection or required reviews. Never weaken a test to pass. If a merge is blocked, report it.
- Founder approval is still required for major product decisions, destructive or irreversible changes (including destructive migrations), substantial spend, clinical-governance changes and public releases.
- Every session reports with evidence: what improved, visual and functional evidence, reliability, AI changes, remaining deficiencies, real founder dependencies, and the next step.
