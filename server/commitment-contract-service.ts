// Task #419 — Commitment Contract Staking.
// Adherence calculator + idempotent settlement scheduler. Stripe-side
// charge / refund creation lives in stripe-service.ts; this module owns
// the "did the athlete hit their target?" math and the daily sweep that
// transitions ended contracts into succeeded/failed.

import { storage } from "./storage";
import { stripeCode } from "./http-errors";
import { log } from "./index";
import type { CommitmentContract } from "@shared/schema";
import { getCommitmentCharity } from "@shared/commitment-charities";

/**
 * Settlement receipt email — fire-and-forget. Mirrors the Resend-or-log
 * pattern used elsewhere (affiliate-service, coach welcome) so we never
 * pull in a separate mailer dependency or block settlement on a flaky
 * mailer. When RESEND_API_KEY isn't configured we log a preview line so
 * the receipt is still auditable in dev.
 */
async function sendSettlementReceipt(args: {
  userId: string;
  contract: CommitmentContract;
  adherencePct: number;
  outcome: "succeeded" | "failed";
  destinationLabel: string;
  refundId: string | null;
  transferId: string | null;
}): Promise<void> {
  let email: string | null = null;
  let firstName: string | null = null;
  try {
    const { authStorage } = await import("./replit_integrations/auth/storage");
    const u = await authStorage.getUser(args.userId);
    email = u?.email ?? null;
    firstName = u?.firstName ?? null;
  } catch { /* non-fatal */ }

  const dollars = `$${(args.contract.stakeCents / 100).toFixed(2)}`;
  const adh = Math.round(args.adherencePct);
  const subject = args.outcome === "succeeded"
    ? `[Aithos.Fit] Commitment contract settled — ${dollars} refunded`
    : `[Aithos.Fit] Commitment contract settled — ${dollars} forfeited`;
  const body = [
    `Hi ${firstName || "there"},`,
    ``,
    `Your ${args.contract.blockWeeks}-week commitment contract has settled.`,
    ``,
    `  Stake:        ${dollars}`,
    `  Target:       ${args.contract.targetPct}%`,
    `  Final adherence: ${adh}%`,
    `  Outcome:      ${args.outcome === "succeeded" ? "PASSED — full refund" : "MISSED — funds forfeited"}`,
    `  Destination:  ${args.destinationLabel}`,
    args.refundId ? `  Stripe refund: ${args.refundId}` : null,
    args.transferId ? `  Stripe transfer: ${args.transferId}` : null,
    ``,
    args.outcome === "succeeded"
      ? `Your refund will appear on the original card in 5–10 business days.`
      : `Thanks for putting your money where your training is — start another block any time.`,
    ``,
    `— Team Aithos.Fit`,
  ].filter(l => l !== null).join("\n");

  if (!email) {
    log(`commitment: receipt preview-only (no email) contract=${args.contract.id} subject="${subject}"`, "commitment");
    return;
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    log(`commitment: receipt preview to=${email} subject="${subject}"`, "commitment");
    return;
  }
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || "Aithos.Fit <coaches@aithos.fit>",
        to: email,
        subject,
        text: body,
      }),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      log(`commitment: receipt send failed status=${resp.status} ${txt.slice(0, 200)}`, "commitment");
    }
  } catch (e: any) {
    log(`commitment: receipt threw ${e.message}`, "commitment");
  }
}
export interface ContractAdherence {
  workoutsCompleted: number;
  workoutsExpected: number;
  workoutsAdherencePct: number;
  macroDaysOnTarget: number;
  macroDaysExpected: number;
  macrosAdherencePct: number;
  // Combined = simple mean of the two component pcts so a single bad
  // dimension can't entirely tank a strong block (and vice-versa). If
  // macros aren't being tracked at all, the workouts pct stands alone.
  combinedAdherencePct: number;
  daysElapsed: number;
  daysTotal: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function daysBetween(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`).getTime();
  const e = new Date(`${endDate}T00:00:00Z`).getTime();
  return Math.max(1, Math.round((e - s) / MS_PER_DAY) + 1);
}

/**
 * Compute current (or final) adherence for a contract.
 *
 * Workouts: count of distinct YYYY-MM-DD dates with a completed
 * workout_log inside the window, divided by expected sessions in the
 * window. Expected is derived from the user's active program
 * `daysPerWeek` × elapsed weeks (rounded up to the nearest day so we
 * don't penalize partial weeks). When no active program is set, we fall
 * back to the spec default of 4 sessions/week.
 *
 * Macros: count of YYYY-MM-DD dates inside the window where total
 * logged calories landed within ±10% of the user's
 * `recommendedCalories`. Days with zero logged calories are NOT
 * counted as on-target — they count as missed. If the user has no
 * `recommendedCalories` set we skip the macro dimension entirely (the
 * combined pct then equals the workouts pct).
 *
 * Forward-looking: when the contract is still in-flight we compare
 * actual completions against the *elapsed* portion of the block, not
 * the full block, so the live dashboard surfaces "on-pace" feedback
 * rather than a permanent failure projection from day 1.
 */
export async function computeContractAdherence(
  contract: CommitmentContract,
  asOf: Date = new Date(),
): Promise<ContractAdherence> {
  const userId = contract.userId;
  const startDate = contract.startDate;
  const endDate = contract.endDate;
  const today = ymd(asOf);
  // Clamp the evaluation window to [start, min(today, end)] so a final
  // settlement on the end-date uses the full window, while a mid-block
  // dashboard only counts elapsed days.
  const windowEnd = today < startDate ? startDate : (today > endDate ? endDate : today);
  const daysTotal = daysBetween(startDate, endDate);
  const daysElapsed = daysBetween(startDate, windowEnd);
  const elapsedWeeks = Math.max(1, daysElapsed / 7);

  // ── Workouts ──────────────────────────────────────────────────────────
  const allLogs = await storage.getAllWorkoutLogs(userId);
  const completedDates = new Set<string>();
  for (const lg of allLogs) {
    if (!lg.completedAt) continue;
    if (lg.isFinished === false) continue; // skip in-progress sessions
    const d = ymd(new Date(lg.completedAt));
    if (d >= startDate && d <= windowEnd) completedDates.add(d);
  }
  const workoutsCompleted = completedDates.size;

  let daysPerWeek = 4;
  try {
    const activeProgram = await storage.getActiveUserProgram(userId);
    if (activeProgram?.programId) {
      const prog = await storage.getProgram(activeProgram.programId);
      if (prog?.daysPerWeek && prog.daysPerWeek > 0) {
        daysPerWeek = prog.daysPerWeek;
      }
    }
  } catch {
    // Fallback to default — never block adherence calc on program lookup.
  }
  const workoutsExpected = Math.max(1, Math.ceil(elapsedWeeks * daysPerWeek));
  const workoutsAdherencePct = Math.min(100, (workoutsCompleted / workoutsExpected) * 100);

  // ── Macros ────────────────────────────────────────────────────────────
  const profile = await storage.getUserProfile(userId);
  const targetCals = profile?.recommendedCalories || 0;
  let macroDaysOnTarget = 0;
  let macrosAdherencePct = workoutsAdherencePct; // default: macros not tracked → mirror workouts
  let trackingMacros = false;
  if (targetCals > 0) {
    trackingMacros = true;
    const lo = targetCals * 0.9;
    const hi = targetCals * 1.1;
    const nutrition = await storage.getNutritionLogsBetween(userId, startDate, windowEnd);
    const byDate = new Map<string, number>();
    for (const n of nutrition) {
      byDate.set(n.logDate, (byDate.get(n.logDate) || 0) + (n.calories || 0));
    }
    for (const cals of Array.from(byDate.values())) {
      if (cals >= lo && cals <= hi) macroDaysOnTarget += 1;
    }
    macrosAdherencePct = Math.min(100, (macroDaysOnTarget / daysElapsed) * 100);
  }

  const combinedAdherencePct = trackingMacros
    ? (workoutsAdherencePct + macrosAdherencePct) / 2
    : workoutsAdherencePct;

  return {
    workoutsCompleted,
    workoutsExpected,
    workoutsAdherencePct: round1(workoutsAdherencePct),
    macroDaysOnTarget,
    macroDaysExpected: trackingMacros ? daysElapsed : 0,
    macrosAdherencePct: round1(macrosAdherencePct),
    combinedAdherencePct: round1(combinedAdherencePct),
    daysElapsed,
    daysTotal,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Settle one contract: compute final adherence, transition status, and
 * trigger Stripe refund (success) or forfeit recording (failure). Safe
 * to call repeatedly — the unique partial index on the settlement audit
 * row prevents double-refund / double-forfeit, and the contract status
 * check short-circuits if another worker already settled it.
 */
export async function settleCommitmentContract(contractId: number): Promise<{
  settled: boolean;
  status: "succeeded" | "failed" | "skipped";
  reason?: string;
}> {
  const contract = await storage.getCommitmentContract(contractId);
  if (!contract) return { settled: false, status: "skipped", reason: "not found" };
  if (contract.status !== "active") {
    return { settled: false, status: "skipped", reason: `status=${contract.status}` };
  }

  const adherence = await computeContractAdherence(contract);
  const passed = adherence.combinedAdherencePct >= contract.targetPct;
  const stripeSvc = await import("./stripe-service");

  if (passed) {
    // Refund the captured stake. If Stripe isn't configured (dev / test)
    // we still mark the contract succeeded and write an audit row with
    // a note explaining no real refund was issued.
    let refundId: string | null = null;
    let note: string | null = null;
    try {
      const r = await stripeSvc.refundCommitmentStake(contract);
      refundId = r.refundId;
      if (!r.refundId) note = r.message || "no refund issued (stripe not configured or no payment intent)";
    } catch (e: any) {
      // Refund failed — we DO NOT flip the contract to succeeded. We
      // record an error settlement row (kind=error, allowed by the
      // partial unique index) and leave the contract active so the
      // next sweep retries.
      await storage.createCommitmentContractSettlement({
        contractId: contract.id,
        kind: "error",
        adherencePct: adherence.combinedAdherencePct,
        workoutsAdherencePct: adherence.workoutsAdherencePct,
        macrosAdherencePct: adherence.macrosAdherencePct,
        amountCents: 0,
        note: `refund failed (${stripeCode(e)}); the full error is in the server log. The next sweep retries.`,
      });
      log(`commitment: refund failed contract=${contract.id} ${e?.type ?? ""} ${e?.code ?? ""} ${e?.message ?? e}`, "commitment");
      return { settled: false, status: "skipped", reason: `refund error (${stripeCode(e)})` };
    }

    const settlement = await storage.createCommitmentContractSettlement({
      contractId: contract.id,
      kind: "refund",
      adherencePct: adherence.combinedAdherencePct,
      workoutsAdherencePct: adherence.workoutsAdherencePct,
      macrosAdherencePct: adherence.macrosAdherencePct,
      amountCents: contract.stakeCents,
      stripeRefundId: refundId,
      note,
    });
    if (!settlement) {
      // Lost the idempotency race — another worker already settled this
      // contract. Don't double-update the contract row either.
      return { settled: false, status: "skipped", reason: "already settled (race)" };
    }
    await storage.updateCommitmentContract(contract.id, {
      status: "succeeded",
      settledAt: new Date(),
      finalAdherencePct: adherence.combinedAdherencePct,
      stripeRefundId: refundId,
    });
    // Receipt email — fire-and-forget so a flaky mailer can't undo a
    // committed refund. We send AFTER the contract row flips so a
    // crash between insert and update can't double-send.
    sendSettlementReceipt({
      userId: contract.userId,
      contract,
      adherencePct: adherence.combinedAdherencePct,
      outcome: "succeeded",
      destinationLabel: "Refunded to original card",
      refundId,
      transferId: null,
    }).catch(e => log(`commitment: receipt failed contract=${contract.id} ${e.message}`, "commitment"));
    return { settled: true, status: "succeeded" };
  }

  // ── Failure path: forfeit ────────────────────────────────────────────
  const kind = contract.forfeitDestination === "coach" ? "forfeit_coach" : "forfeit_charity";
  let note: string | null = null;
  let transferId: string | null = null;
  let destinationLabel: string;

  if (kind === "forfeit_coach") {
    if (!contract.coachUserId) {
      destinationLabel = "Coach (no coach linked — funds retained by platform)";
      note = "Forfeit destination=coach but no coach linked at contract creation; funds retained by platform.";
    } else {
      // Attempt automatic Stripe Connect transfer to the coach. If the
      // coach has no Connect account on file we fall back to a manual-
      // disbursement note so settlement still completes — withholding
      // the contract status flip would punish the athlete twice.
      try {
        const t = await stripeSvc.transferForfeitToCoach({
          contractId: contract.id,
          coachUserId: contract.coachUserId,
          amountCents: contract.stakeCents,
        });
        transferId = t.transferId;
        if (t.transferId) {
          destinationLabel = `Coach (Stripe transfer ${t.transferId})`;
          note = `Auto-transferred to coach ${contract.coachUserId} via Stripe Connect.`;
        } else {
          destinationLabel = "Coach (manual disbursement pending)";
          note = `Forfeited to coach ${contract.coachUserId}. ${t.message || "Connect account missing"} — ops settles manually against the audit log.`;
        }
      } catch (e: any) {
        // Non-fatal: log error and fall back to manual disbursement
        // note rather than leaving the contract in an unsettled state.
        destinationLabel = "Coach (transfer failed — manual disbursement pending)";
        note = `Stripe transfer to coach ${contract.coachUserId} failed (${stripeCode(e)}); the full error is in the server log. Settle manually.`;
        log(`commitment: transfer failed contract=${contract.id} ${e?.type ?? ""} ${e?.code ?? ""} ${e?.message ?? e}`, "commitment");
      }
    }
  } else {
    // Charity disbursement: Stripe doesn't expose a 1-click programmatic
    // donation primitive for arbitrary 501(c)(3)s, so we record an
    // auditable pledge here and ops batches actual donations monthly
    // against this audit log. The athlete still sees a clear receipt.
    const charity = contract.charityKey ? getCommitmentCharity(contract.charityKey) : null;
    if (charity) {
      destinationLabel = `${charity.name} (donation pledged)`;
      note = `Donation pledged to ${charity.name} (${charity.key}). Ops aggregates and disburses monthly against this audit row.`;
    } else {
      destinationLabel = "Charity (key unrecognized — funds retained by platform)";
      note = `Forfeit destination=charity but charityKey "${contract.charityKey}" not recognized; funds retained by platform.`;
    }
  }

  const settlement = await storage.createCommitmentContractSettlement({
    contractId: contract.id,
    kind,
    adherencePct: adherence.combinedAdherencePct,
    workoutsAdherencePct: adherence.workoutsAdherencePct,
    macrosAdherencePct: adherence.macrosAdherencePct,
    amountCents: contract.stakeCents,
    stripeRefundId: transferId, // reuse field for the Stripe txn id
    note,
  });
  if (!settlement) return { settled: false, status: "skipped", reason: "already settled (race)" };
  await storage.updateCommitmentContract(contract.id, {
    status: "failed",
    settledAt: new Date(),
    finalAdherencePct: adherence.combinedAdherencePct,
  });
  sendSettlementReceipt({
    userId: contract.userId,
    contract,
    adherencePct: adherence.combinedAdherencePct,
    outcome: "failed",
    destinationLabel,
    refundId: null,
    transferId,
  }).catch(e => log(`commitment: receipt failed contract=${contract.id} ${e.message}`, "commitment"));
  return { settled: true, status: "failed" };
}
export async function runCommitmentSettlementSweep(now: Date = new Date()): Promise<{ scanned: number; settled: number }> {
  const due = await storage.getCommitmentContractsDueForSettlement(now);
  let settled = 0;
  for (const c of due) {
    try {
      const r = await settleCommitmentContract(c.id);
      if (r.settled) settled += 1;
    } catch (e: any) {
      log(`commitment: settle ${c.id} failed: ${e?.message}`, "commitment");
    }
  }
  return { scanned: due.length, settled };
}

let sweepHandle: NodeJS.Timeout | null = null;
export function startCommitmentSettlementScheduler(intervalMs: number = 12 * 60 * 60 * 1000): void {
  if (process.env.NODE_ENV === "test") return;
  if (sweepHandle) return;
  setTimeout(() => {
    runCommitmentSettlementSweep()
      .then(r => log(`commitment: initial sweep ${r.settled}/${r.scanned} settled`, "commitment"))
      .catch(e => log(`commitment: initial sweep failed ${e.message}`, "commitment"));
  }, 90_000);
  sweepHandle = setInterval(() => {
    runCommitmentSettlementSweep()
      .then(r => log(`commitment: sweep ${r.settled}/${r.scanned} settled`, "commitment"))
      .catch(e => log(`commitment: sweep failed ${e.message}`, "commitment"));
  }, intervalMs);
  log(`commitment: settlement scheduler started (every ${Math.round(intervalMs / 3600000)}h)`, "commitment");
}
