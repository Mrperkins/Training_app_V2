/**
 * server/coach-kpis.ts
 *
 * Aggregates coach KPIs (revenue, retention, adherence) for the coach dashboard cards.
 */

import { storage } from "./storage";
import { COACH_TIERS, LEGACY_COACH_TIERS, COACH_ACTIVE_CLIENT_WINDOW_DAYS } from "@shared/schema";

// ──────────────────────────────────────────────────────────────────────────────
// Task #273 + #281 — Coach business KPIs
// ──────────────────────────────────────────────────────────────────────────────
// Aggregates the metrics rendered in the Command Center KPI strip + the
// Business Analytics panel from existing client / session / billing data.
// Pure read; no persistence.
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
// Task #281 additions:
//   • churnRate30/90Pct      — `clients lost / clients at start of period`
//                              over the trailing N-day window. "Lost" = a
//                              client tenured at period start whose most
//                              recent workout falls before that start.
//                              (1 − retentionPct, expressed as churn.)
//   • churnTrend30           — last 6 trailing 30-day windows (oldest first,
//                              latest last) so the panel can render a
//                              sparkline without a second round-trip.
//   • arpaCents              — average revenue per active account
//                              (mrrCents / activeClients). 0 when no active
//                              clients OR coach is on a legacy flat-fee plan.
//   • grossMarginPct         — coach-set assumption (default 70). The
//                              denominator in the LTV formula.
//   • ltvCents               — `ARPA × grossMargin% / monthlyChurnRate`,
//                              capped at 36 × ARPA when churn is 0 or near-0
//                              so the tile never renders ∞.

const DAY_MS = 24 * 60 * 60 * 1000;
// LTV cap: when monthly churn → 0 the formula explodes; we clip to 36 months
// of margin-adjusted revenue. 36mo is a defensible upper bound for digital
// coaching subscriptions (well above industry medians) so the tile stays
// numerically sane without misrepresenting low-churn coaches.
const LTV_CAP_MONTHS = 36;
// Sparkline depth — 6 trailing 30-day windows = ~6 months of history.
const CHURN_SPARKLINE_PERIODS = 6;
const CHURN_SPARKLINE_WINDOW_DAYS = 30;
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
  // ── Task #281 — Business Analytics ─────────────────────────────────────
  /** % of long-tenured clients who churned in trailing 30d. */
  churnRate30Pct: number;
  /** % of long-tenured clients who churned in trailing 90d. */
  churnRate90Pct: number;
  /** Last 6 × 30-day churn rates (oldest first → latest last) for sparkline. */
  churnTrend30: number[];
  /** Average revenue per active account (cents/mo). 0 when undefined. */
  arpaCents: number;
  /** Coach-editable gross-margin assumption (0..100). Defaults to 70. */
  grossMarginPct: number;
  /** ARPA × grossMargin% / monthlyChurnRate (cents). Capped at 36 × margin-adjusted ARPA. */
  ltvCents: number;
}

interface ClientRow {
  joinedAt: Date | null;
  // Per-client workout timestamps (ms, ascending NOT required) within the
  // sparkline lookback window. Used by both retention/churn windows + the
  // 6-period sparkline to avoid a second pass over the data.
  workoutTimestamps: number[];
  lastWorkoutTs: number | null;
}

/**
 * Retention % for the trailing `windowDays` window. Long-tenured =
 * joinedAt at least `windowDays` ago. Falls back to all clients when no
 * client is yet long-tenured (so a fresh coach doesn't see 0%).
 */
function pctRetention(clients: ClientRow[], windowDays: number, now: number): number {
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

/**
 * Churn ratio (0–1, NOT rounded) for the window ending at `endMs` and
 * spanning `windowDays`. Numerator = clients who were already on the roster
 * at period start AND have NOT logged a workout within the period.
 * Denominator = clients tenured at period start. Returns 0 when denominator
 * is empty so empty-roster coaches read as "no churn yet" rather than NaN.
 *
 * Callers needing a UI-friendly whole percent should round at the call
 * site. LTV math must use the unrounded ratio — rounding 0.4% → 0 would
 * otherwise collapse to a divide-by-zero and inflate LTV to the cap.
 */
function churnRatioForWindow(
  clients: ClientRow[],
  endMs: number,
  windowDays: number,
): number {
  const startMs = endMs - windowDays * DAY_MS;
  const tenured = clients.filter((c) => c.joinedAt && c.joinedAt.getTime() <= startMs);
  if (tenured.length === 0) return 0;
  const lost = tenured.filter((c) => {
    // "Active in window" = at least one workout completed inside [startMs, endMs].
    // We use the per-client workoutTimestamps already pulled for the
    // sparkline window so this is O(1) per client.
    for (const ts of c.workoutTimestamps) {
      if (ts >= startMs && ts <= endMs) return false;
    }
    return true;
  }).length;
  return lost / tenured.length;
}
export async function computeCoachKpis(coachUserId: string): Promise<CoachKpis> {
  const now = Date.now();
  const profile = await storage.getCoachProfile(coachUserId);
  const billingTier = profile?.billingTier || "solo";
  const tier = COACH_TIERS.find((t) => t.id === billingTier);
  const isLegacy = !!LEGACY_COACH_TIERS[billingTier] || !!profile?.grandfatheredPricing;
  const grossMarginPct = profile?.grossMarginPct ?? 70;

  // The sparkline needs CHURN_SPARKLINE_PERIODS × 30d of history; pulling
  // workouts for that range in one query lets us compute every window
  // (current 30d, current 90d, plus the 6 sparkline buckets) without N+1.
  const sparklineLookbackDays = CHURN_SPARKLINE_PERIODS * CHURN_SPARKLINE_WINDOW_DAYS;
  // 90d churn needs at least 90d of workouts in the per-client list, so
  // we extend the lookback when 90 > sparkline lookback (defensive — today
  // 6 × 30 = 180 already covers it).
  const lookbackDays = Math.max(sparklineLookbackDays, 90);

  const [clients, sessions, activeClientCount, totalClientCount, lastWorkoutMap, workoutTimestampsMap] = await Promise.all([
    storage.getCoachClients(coachUserId),
    storage.getSessionsForCoach(coachUserId),
    storage.getCoachActiveClientCount(coachUserId, COACH_ACTIVE_CLIENT_WINDOW_DAYS),
    storage.getCoachClientCount(coachUserId),
    storage.getLastWorkoutTimestampsForCoachClients(coachUserId),
    storage.getCoachClientWorkoutTimestampsSince(coachUserId, lookbackDays),
  ]);

  const enriched: ClientRow[] = clients.map((c) => ({
    joinedAt: c.joinedAt ? new Date(c.joinedAt) : null,
    workoutTimestamps: workoutTimestampsMap.get(c.clientUserId) ?? [],
    lastWorkoutTs: lastWorkoutMap.get(c.clientUserId) ?? null,
  }));

  const retention30Pct = pctRetention(enriched, 30, now);
  const retention60Pct = pctRetention(enriched, 60, now);
  const retention90Pct = pctRetention(enriched, 90, now);

  // Keep both forms: the unrounded ratio drives LTV math (rounding 0.4% → 0
  // would otherwise inflate LTV to the cap), the rounded percent ships to
  // the UI. 90d churn is display-only so we round directly.
  const churnRatio30 = churnRatioForWindow(enriched, now, 30);
  const churnRate30Pct = Math.round(churnRatio30 * 100);
  const churnRate90Pct = Math.round(churnRatioForWindow(enriched, now, 90) * 100);

  // Sparkline: oldest → newest so the SVG draws left-to-right naturally.
  // Each bucket is an independent rolling-30d churn rate ending at the
  // bucket's right edge. Bucket 0 covers (now - 180d) → (now - 150d), …,
  // bucket 5 covers (now - 30d) → now. Sparkline is display-only — rounded.
  const churnTrend30: number[] = [];
  for (let i = CHURN_SPARKLINE_PERIODS - 1; i >= 0; i--) {
    const endMs = now - i * CHURN_SPARKLINE_WINDOW_DAYS * DAY_MS;
    churnTrend30.push(Math.round(churnRatioForWindow(enriched, endMs, CHURN_SPARKLINE_WINDOW_DAYS) * 100));
  }

  // MRR: per-client implied rate × active clients. For grandfathered coaches
  // we don't try to compute it (legacy plans have flat-fee semantics) and
  // return 0 — the UI hides the tile when mrrCents === 0 && legacy.
  let mrrCents = 0;
  if (!isLegacy && tier && tier.activeClientCap > 0) {
    const perClientCents = tier.monthlyCents / tier.activeClientCap;
    mrrCents = Math.round(activeClientCount * perClientCents);
  }

  // ARPA: per-active-client revenue. When mrrCents is 0 (legacy) ARPA is 0
  // — coaches on flat-fee legacy plans don't have a meaningful per-account
  // revenue figure on this side of the platform.
  const arpaCents = activeClientCount > 0 && mrrCents > 0
    ? Math.round(mrrCents / activeClientCount)
    : 0;

  // LTV = ARPA × grossMargin% / monthlyChurnRate.
  // Use the UNROUNDED 30d churn ratio (0–1) so a true 0.4% churn doesn't
  // collapse to 0 and pin LTV at the cap. When churn truly is 0, cap at
  // LTV_CAP_MONTHS × margin-adjusted ARPA.
  let ltvCents = 0;
  if (arpaCents > 0) {
    const marginAdjusted = arpaCents * (grossMarginPct / 100);
    if (churnRatio30 <= 0) {
      ltvCents = Math.round(marginAdjusted * LTV_CAP_MONTHS);
    } else {
      const raw = marginAdjusted / churnRatio30;
      ltvCents = Math.round(Math.min(raw, marginAdjusted * LTV_CAP_MONTHS));
    }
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
    churnRate30Pct,
    churnRate90Pct,
    churnTrend30,
    arpaCents,
    grossMarginPct,
    ltvCents,
  };
}
