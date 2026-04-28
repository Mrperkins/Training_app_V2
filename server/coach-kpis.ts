import { storage } from "./storage";
import { COACH_TIERS, LEGACY_COACH_TIERS, COACH_ACTIVE_CLIENT_WINDOW_DAYS } from "@shared/schema";

// ──────────────────────────────────────────────────────────────────────────────
// Task #273 — Coach business KPIs
// ──────────────────────────────────────────────────────────────────────────────
// Aggregates the metrics rendered in the Command Center KPI strip from
// existing client / session / billing data. Pure read; no persistence.
//   • activeClients          — distinct clients with a workout in trailing
//                              COACH_ACTIVE_CLIENT_WINDOW_DAYS (matches the
//                              billing-status route so the two stay in sync).
//   • activeCap              — tier active-client cap (incl. agency seats).
//   • mrrCents               — implied MRR = activeClients × per-client rate
//                              derived from the coach's tier.
//   • retentionPct{30,60,90} — % of long-tenured clients who logged a workout
//                              in the trailing N-day window. Long-tenured =
//                              joinedAt ≥ N days ago. Falls back to "all
//                              clients" when no client is yet long-tenured so
//                              new coaches don't render "0%".
//   • weeklySessionUtilization — booked-and-not-cancelled coach_sessions in
//                              the last 7 days divided by 7×roster (a rough
//                              proxy for capacity utilization).

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CoachKpis {
  activeClients: number;
  activeCap: number;
  totalClients: number;
  mrrCents: number;
  billingTier: string;
  retention30Pct: number;
  retention60Pct: number;
  retention90Pct: number;
  /** Sessions booked in the last 7 days. */
  sessionsLast7Days: number;
  /** activeClients * 1 session/wk target — denominator for utilization. */
  weeklySessionTarget: number;
  /** sessionsLast7Days / weeklySessionTarget, capped at 200. */
  weeklySessionUtilizationPct: number;
}

function pctRetention(
  clients: Array<{ joinedAt: Date | null; lastWorkoutTs: number | null }>,
  windowDays: number,
  now: number,
): number {
  const cutoff = now - windowDays * DAY_MS;
  const tenureMs = windowDays * DAY_MS;
  const longTenured = clients.filter(
    (c) => c.joinedAt && now - c.joinedAt.getTime() >= tenureMs,
  );
  const denom = longTenured.length > 0 ? longTenured : clients;
  if (denom.length === 0) return 0;
  const recent = denom.filter((c) => c.lastWorkoutTs !== null && c.lastWorkoutTs >= cutoff).length;
  return Math.round((recent / denom.length) * 100);
}

export async function computeCoachKpis(coachUserId: string): Promise<CoachKpis> {
  const now = Date.now();
  const profile = await storage.getCoachProfile(coachUserId);
  const billingTier = profile?.billingTier || "solo";
  const tier = COACH_TIERS.find((t) => t.id === billingTier);
  const isLegacy = !!LEGACY_COACH_TIERS[billingTier] || !!profile?.grandfatheredPricing;

  const [clients, sessions, activeClientCount, totalClientCount, lastWorkoutMap] = await Promise.all([
    storage.getCoachClients(coachUserId),
    storage.getSessionsForCoach(coachUserId),
    storage.getCoachActiveClientCount(coachUserId, COACH_ACTIVE_CLIENT_WINDOW_DAYS),
    storage.getCoachClientCount(coachUserId),
    storage.getLastWorkoutTimestampsForCoachClients(coachUserId),
  ]);

  // Single grouped query above pulled MAX(completed_at) per client; here we
  // just join it with each client's joinedAt — no per-client log scan.
  const enriched = clients.map((c) => ({
    joinedAt: c.joinedAt ? new Date(c.joinedAt) : null,
    lastWorkoutTs: lastWorkoutMap.get(c.clientUserId) ?? null,
  }));

  const retention30Pct = pctRetention(enriched, 30, now);
  const retention60Pct = pctRetention(enriched, 60, now);
  const retention90Pct = pctRetention(enriched, 90, now);

  // MRR: per-client implied rate × active clients. For grandfathered coaches
  // we don't try to compute it (legacy plans have flat-fee semantics) and
  // return 0 — the UI hides the tile when mrrCents === 0 && legacy.
  let mrrCents = 0;
  if (!isLegacy && tier && tier.activeClientCap > 0) {
    const perClientCents = tier.monthlyCents / tier.activeClientCap;
    mrrCents = Math.round(activeClientCount * perClientCents);
  }

  const activeCap = isLegacy
    ? (profile?.clientSlotLimit ?? 5)
    : ((tier?.activeClientCap ?? 5) + (profile?.extraSeats ?? 0));

  // Weekly session utilization: count booked (non-cancelled) sessions in the
  // last 7 days against a baseline of 1 session/week per active client. This
  // is intentionally a rough capacity proxy — we don't model varying cadences.
  const cutoff = now - 7 * DAY_MS;
  const sessionsLast7Days = sessions.filter((s) => {
    if (!s.scheduledAt) return false;
    const t = new Date(s.scheduledAt).getTime();
    if (t < cutoff || t > now) return false;
    return s.status !== "cancelled" && s.status !== "declined";
  }).length;
  const weeklySessionTarget = activeClientCount > 0 ? activeClientCount : Math.max(1, clients.length);
  const weeklySessionUtilizationPct = weeklySessionTarget > 0
    ? Math.min(200, Math.round((sessionsLast7Days / weeklySessionTarget) * 100))
    : 0;

  return {
    activeClients: activeClientCount,
    activeCap,
    totalClients: totalClientCount,
    mrrCents,
    billingTier,
    retention30Pct,
    retention60Pct,
    retention90Pct,
    sessionsLast7Days,
    weeklySessionTarget,
    weeklySessionUtilizationPct,
  };
}
