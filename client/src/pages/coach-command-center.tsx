/**
 * client/src/pages/coach-command-center.tsx
 *
 * Page: Coach Command Center. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { WEARABLES_ENABLED } from "@shared/features";
import { useMemo, useState, useEffect, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import { CoachDataNotice } from "@/components/coach-data-notice";
import { CoachEmptyState } from "@/components/coach-empty-state";
import { asDate } from "@/lib/dates";
import { formatLoad } from "@shared/weight-entry";

interface CoachAlert {
  id: number;
  coachUserId: string;
  clientUserId: string;
  type: string;
  severity: string;
  message: string | null;
  suggestedAction: string | null;
  payload: Record<string, unknown> | null;
  resolved: boolean;
  snoozedUntil: string | null;
  createdAt: string | null;
}

/** The `message` of an `apiRequest` error ("503: {\"message\":…}"), else its text. */
function serverMessage(e: Error): string {
  const m = /^\d{3}: (.*)$/s.exec(e.message);
  if (!m) return e.message;
  try {
    const body = JSON.parse(m[1]) as { message?: unknown };
    return typeof body.message === "string" ? body.message : m[1];
  } catch {
    return m[1];
  }
}

interface CoachBriefing {
  id: number;
  body: string;
  briefingDate: string;
  generatedAt: string | null;
}

interface ChurnRiskSummary {
  level: "low" | "medium" | "high";
  score: number;
  insufficientData: boolean;
  computedAt: string | null;
}

interface CoachClientRow {
  clientUserId: string;
  displayName: string | null;
  totalWorkouts: number;
  lastWorkout: string | null;
  joinedAt: string | null;
  churnRisk?: ChurnRiskSummary | null;
}

// Task #273 — full snapshot returned by /api/coach/churn-risk for the at-risk
// top-3 section. `signals` is the JSON array persisted by the scanner.
interface ChurnRiskSnapshot {
  clientUserId: string;
  displayName: string;
  riskLevel: "low" | "medium" | "high";
  score: number;
  insufficientData: boolean;
  signals: Array<{
    key: string;
    label: string;
    severity: "none" | "moderate" | "severe";
    detail: string;
  }>;
  computedAt: string | null;
}

interface CoachKpis {
  activeClients: number;
  activeCap: number;
  totalClients: number;
  mrrCents: number;
  billingTier: string;
  retention30Pct: number;
  retention60Pct: number;
  retention90Pct: number;
  sessionsLast7Days: number;
  weeklySessionTarget: number;
  weeklySessionUtilizationPct: number;
  // Task #281 — Business Analytics panel data
  churnRate30Pct: number;
  churnRate90Pct: number;
  churnTrend30: number[];
  arpaCents: number;
  grossMarginPct: number;
  ltvCents: number;
}

interface CoachSessionRow {
  id: number;
  athleteUserId: string;
  type: string;
  status: string;
  scheduledAt: string | null;
  durationMinutes: number;
  athleteDisplayName?: string;
}

interface ProgressionSuggestion {
  id: number;
  clientName: string;
  clientUserId: string;
  liftLabel: string;
  suggestionType: string;
  currentWeight: number | null;
  proposedWeight: number | null;
  proposedReps: number | null;
  reasoning: string;
  confidence: number;
  status: string;
  clientUnit?: "lb" | "kg";
}

// ── helpers ────────────────────────────────────────────────────────────────
function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function isSameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}
function daysSince(date: string | Date | null | undefined): number {
  if (!date) return Infinity;
  const t = typeof date === "string" ? asDate(date).getTime() : date.getTime();
  if (!Number.isFinite(t)) return Infinity;
  return Math.floor((Date.now() - t) / 86400000);
}
function getWeekStrip(today: Date): Date[] {
  const days: Date[] = [];
  const base = startOfDay(today);
  for (let i = -3; i <= 3; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    days.push(d);
  }
  return days;
}

// ── Auto-Regulation grouping ───────────────────────────────────────────────
type AlertRow = {
  rowKey: string; // unique within page
  clientUserId: string;
  clientName: string;
  alertId: number | null; // backing alert id, if any
  riskChip: { label: string; color: string };
  subline: string;
};

type AlertGroup = {
  // Task #266 added "biomarker" — surfaces clients whose latest lab panel
  // landed in an alertable Free T:C tier (orange/red/hard_stop).
  // Task #276 added "lowEa" — surfaces clients whose 7-day rolling Energy
  // Availability dropped into the clinical Low band (<30 kcal/kg FFM/day).
  // "medicalClearance": the health screen (PAR-Q+) is flagged and nobody has
  // cleared it, so the athlete's workouts are paused.
  key: "medicalClearance" | "missed" | "never" | "lowReadiness" | "wearableSync" | "biomarker" | "lowEa" | "stateTransitions";
  label: string;
  color: string;
  rows: AlertRow[];
};

// Coach roster wearable-sync status — see /api/coach/wearable-sync-status.
// Surfaced as an alert group so it follows the same select / open-client UX
// as Missed Sessions and Low Readiness.
interface WearableSyncFailingRow {
  clientUserId: string;
  displayName: string | null;
  provider: string;
  deviceLabel: string;
  lastSuccessfulSyncAt: string | null;
  lastError: string | null;
  reason: "error" | "stale";
}

function buildAlertGroups(
  clients: CoachClientRow[],
  alerts: CoachAlert[],
  wearableFailing: WearableSyncFailingRow[] = [],
): AlertGroup[] {
  const now = Date.now();
  const openAlerts = alerts.filter(
    (a) => !a.resolved && (!a.snoozedUntil || new Date(a.snoozedUntil).getTime() < now),
  );

  // Missed Sessions: tiered (Task #257) — yellow at 4-6d (Slipping), orange at
  // 7-8d (At Risk), red at 9d+ (Churn Risk). Mirrors the server-side severity
  // tiers in coach-alert-engine.ts so the chip and engine never disagree.
  // We try to attach the live coach_alert id when one exists for that client
  // so bulk snooze/resolve has something to act on; otherwise the row is a
  // derived view-only signal (no alertId).
  const missedAlertByClient = new Map<string, CoachAlert>();
  for (const a of openAlerts) {
    if (a.type !== "missed") continue;
    if (!missedAlertByClient.has(a.clientUserId)) missedAlertByClient.set(a.clientUserId, a);
  }
  const missed: AlertRow[] = [];
  // Never Started: clients with totalWorkouts === 0
  const never: AlertRow[] = [];
  for (const c of clients) {
    const name = c.displayName || `Client #${c.clientUserId.slice(0, 6)}`;
    if (c.totalWorkouts === 0) {
      const sinceJoin = daysSince(c.joinedAt);
      const subline = sinceJoin === Infinity
        ? "Hasn't logged a workout yet"
        : `Joined ${sinceJoin}d ago · no workouts`;
      never.push({
        rowKey: `never:${c.clientUserId}`,
        clientUserId: c.clientUserId,
        clientName: name,
        alertId: null,
        riskChip: { label: "Onboarding", color: C.amber },
        subline,
      });
      continue;
    }
    const since = daysSince(c.lastWorkout);
    if (since >= 4 && since !== Infinity) {
      const chip =
        since >= 9
          ? { label: "Churn Risk", color: C.crimson }
          : since >= 7
          ? { label: "At Risk", color: C.orange }
          : { label: "Slipping", color: C.amber };
      const backing = missedAlertByClient.get(c.clientUserId);
      missed.push({
        rowKey: `missed:${c.clientUserId}`,
        clientUserId: c.clientUserId,
        clientName: name,
        alertId: backing?.id ?? null,
        riskChip: chip,
        subline: `${since}d since last workout`,
      });
    }
  }

  // Low Readiness: clients flagged by hrv / rough_session alerts
  const lowReadinessSeen = new Set<string>();
  const lowReadiness: AlertRow[] = [];
  for (const a of openAlerts) {
    if (a.type !== "hrv" && a.type !== "rough_session") continue;
    const dedupeKey = `${a.clientUserId}:${a.type}`;
    if (lowReadinessSeen.has(dedupeKey)) continue;
    lowReadinessSeen.add(dedupeKey);
    const client = clients.find((c) => c.clientUserId === a.clientUserId);
    const name = client?.displayName || `Client #${a.clientUserId.slice(0, 6)}`;
    lowReadiness.push({
      rowKey: `low:${a.id}`,
      clientUserId: a.clientUserId,
      clientName: name,
      alertId: a.id,
      riskChip: {
        label: a.type === "hrv" ? "HRV Drop" : "Rough Session",
        color: C.orchid,
      },
      subline: a.message || (a.type === "hrv" ? "Recovery flagged" : "Last session felt rough"),
    });
  }

  // Wearable Sync Failing — Task #262 part (a). One row per athlete whose
  // last sync errored or has gone stale. Subline shows device label + last
  // good sync ("Garmin · last good sync 2d ago") so the coach can decide
  // whether to nudge the client to re-auth or just wait it out.
  const wearableSync: AlertRow[] = [];
  for (const f of wearableFailing) {
    const client = clients.find((c) => c.clientUserId === f.clientUserId);
    const name = f.displayName
      || client?.displayName
      || `Client #${f.clientUserId.slice(0, 6)}`;
    const lastGood = f.lastSuccessfulSyncAt
      ? `${daysSince(f.lastSuccessfulSyncAt)}d ago`
      : "never";
    wearableSync.push({
      rowKey: `wearable:${f.clientUserId}:${f.provider}`,
      clientUserId: f.clientUserId,
      clientName: name,
      alertId: null,
      riskChip: { label: "Sync Failing", color: C.amber },
      subline: `${f.deviceLabel} · last good sync ${lastGood}`,
    });
  }

  // Task #266: Biomarker triage — one row per athlete whose latest lab panel
  // landed in an alertable tier. The alert engine writes these with payload
  // `{ tier, tcRatio, labDate }`; we render the tier as the chip color so the
  // coach can scan severity without opening each row.
  const biomarkerSeen = new Set<string>();
  const biomarker: AlertRow[] = [];
  for (const a of openAlerts) {
    if (a.type !== "biomarker") continue;
    if (biomarkerSeen.has(a.clientUserId)) continue;
    biomarkerSeen.add(a.clientUserId);
    const client = clients.find((c) => c.clientUserId === a.clientUserId);
    const name = client?.displayName || `Client #${a.clientUserId.slice(0, 6)}`;
    const tier = (a.payload as { tier?: string } | null)?.tier ?? null;
    // Hard Stop and Red use crimson; Orange uses amber; everything else
    // (shouldn't happen — these aren't alertable) falls back to amber.
    const chipColor = tier === "hard_stop" || tier === "red" ? C.crimson : C.amber;
    const chipLabel =
      tier === "hard_stop" ? "Hard Stop"
      : tier === "red" ? "Red"
      : tier === "orange" ? "Orange"
      : "Biomarker";
    biomarker.push({
      rowKey: `bio:${a.id}`,
      clientUserId: a.clientUserId,
      clientName: name,
      alertId: a.id,
      riskChip: { label: chipLabel, color: chipColor },
      subline: a.message || "Latest lab panel needs review",
    });
  }

  // Task #276: Low Energy Availability (RED-S) triage. One row per athlete
  // whose 7-day rolling EA dropped below 30 kcal/kg FFM/day. Severity is
  // already encoded on the alert ("high" when EA <25, "medium" otherwise),
  // and the payload carries the volume-cap pct on Recomp pathway so the
  // coach sees the auto-prescription at a glance.
  const lowEaSeen = new Set<string>();
  const lowEa: AlertRow[] = [];
  for (const a of openAlerts) {
    if (a.type !== "low_ea") continue;
    if (lowEaSeen.has(a.clientUserId)) continue;
    lowEaSeen.add(a.clientUserId);
    const client = clients.find((c) => c.clientUserId === a.clientUserId);
    const name = client?.displayName || `Client #${a.clientUserId.slice(0, 6)}`;
    const payload = (a.payload as { ea?: number; volumeCapPct?: number | null } | null) ?? null;
    const eaTxt = typeof payload?.ea === "number" ? `EA ${payload.ea.toFixed(1)} kcal/kg FFM` : "EA below 30 kcal/kg FFM";
    const capTxt = payload?.volumeCapPct ? ` · volume capped ${payload.volumeCapPct}%` : "";
    const chipColor = a.severity === "high" ? C.crimson : C.amber;
    const chipLabel = a.severity === "high" ? "RED-S High" : "Low EA";
    lowEa.push({
      rowKey: `lowea:${a.id}`,
      clientUserId: a.clientUserId,
      clientName: name,
      alertId: a.id,
      riskChip: { label: chipLabel, color: chipColor },
      subline: `${eaTxt}${capTxt}`,
    });
  }

  // Task #299: state-machine-driven alerts. Pain rule regressions and
  // high-severity transitions land here as a unified group so the coach
  // sees the engine's hand-offs alongside the rest of the inbox.
  const stateTransitionsSeen = new Set<number>();
  const stateTransitions: AlertRow[] = [];
  for (const a of openAlerts) {
    if (a.type !== "pain_rule_regression" && a.type !== "state_transition") continue;
    if (stateTransitionsSeen.has(a.id)) continue;
    stateTransitionsSeen.add(a.id);
    const client = clients.find((c) => c.clientUserId === a.clientUserId);
    const name = client?.displayName || `Client #${a.clientUserId.slice(0, 6)}`;
    const isPain = a.type === "pain_rule_regression";
    stateTransitions.push({
      rowKey: `state:${a.id}`,
      clientUserId: a.clientUserId,
      clientName: name,
      alertId: a.id,
      riskChip: {
        label: isPain ? "Forced Rest" : "State Change",
        color: isPain ? C.crimson : C.orchid,
      },
      subline: a.message || (isPain ? "24-h pain rule tripped" : "State machine flagged a transition"),
    });
  }

  const medicalClearance: AlertRow[] = openAlerts
    .filter((a) => a.type === "medical_clearance")
    .map((a) => ({
      rowKey: `clearance:${a.id}`,
      clientUserId: a.clientUserId,
      clientName: clients.find((c) => c.clientUserId === a.clientUserId)?.displayName || `Client #${a.clientUserId.slice(0, 6)}`,
      alertId: a.id,
      riskChip: { label: "Workouts paused", color: C.crimson },
      subline: a.message || "Their health screen needs a doctor's clearance",
    }));

  return [
    { key: "medicalClearance", label: "Medical Clearance Needed", color: C.crimson, rows: medicalClearance },
    { key: "missed", label: "Missed Sessions", color: C.crimson, rows: missed },
    { key: "never", label: "Never Started", color: C.amber, rows: never },
    { key: "lowReadiness", label: "Low Readiness", color: C.orchid, rows: lowReadiness },
    { key: "biomarker", label: "Biomarker Triage", color: C.crimson, rows: biomarker },
    { key: "lowEa", label: "Low Energy Availability", color: C.crimson, rows: lowEa },
    { key: "stateTransitions", label: "State Transitions", color: C.crimson, rows: stateTransitions },
    ...(WEARABLES_ENABLED ? [{ key: "wearableSync" as const, label: "Wearable Sync Failing", color: C.amber, rows: wearableSync }] : []),
  ];
}

// ── Stats ──────────────────────────────────────────────────────────────────
function computeStats(
  clients: CoachClientRow[],
  sessions: CoachSessionRow[],
) {
  const today = new Date();
  // Trained Today: clients whose most recent workout was today
  const trainedToday = clients.filter(
    (c) => c.lastWorkout && isSameDay(new Date(c.lastWorkout), today),
  ).length;

  // Sessions Left Today: confirmed sessions scheduled for today, not in the past
  const now = Date.now();
  const sessionsLeftToday = sessions.filter((s) => {
    if (s.status !== "confirmed" || !s.scheduledAt) return false;
    const t = new Date(s.scheduledAt);
    return isSameDay(t, today) && t.getTime() >= now;
  }).length;

  // Activity is an observed workout count, not subscription retention.
  const retentionPct = clients.length === 0 ? 0 : Math.round(
    clients.filter((c) => daysSince(c.lastWorkout) <= 30).length / clients.length * 100,
  );

  return { trainedToday, sessionsLeftToday, retentionPct };
}

// ── Style tokens ───────────────────────────────────────────────────────────
const cardStyle: CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};
const ctaStyle: CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  fontSize: 12,
  border: "none",
  cursor: "pointer",
};
const ghostStyle: CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "8px 12px",
  fontFamily: "var(--font-sans)",
  fontWeight: 600,
  fontSize: 11,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
};

function formatToday(): string {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  }).toUpperCase();
}

function confidenceColor(c: number): string {
  if (c >= 92) return C.emerald;
  if (c >= 80) return C.volt;
  if (c >= 70) return C.amber;
  return C.t4;
}

// ── Page ───────────────────────────────────────────────────────────────────
export default function CoachCommandCenter() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const briefingQuery = useQuery<CoachBriefing>({ queryKey: ["/api/coach/briefing"] });
  const alertsQuery = useQuery<CoachAlert[]>({ queryKey: ["/api/coach/alerts"], staleTime: 30_000, refetchOnWindowFocus: true });
  // Task #299 — recent state-machine transitions for the coach's roster.
  // Last 30 days, 100 row cap, includes both applied and blocked rows so
  // the coach can audit what the engine wanted to do.
  const transitionsQuery = useQuery<Array<{
    id: number;
    userId: string;
    fromKey: string | null;
    toKey: string;
    trigger: string;
    reason: string | null;
    applied: boolean;
    blockedReason: string | null;
    evaluatedAt: string;
    athleteName: string | null;
    pathway: string | null;
    initialKey: string;
  }>>({ queryKey: ["/api/coach/state-machine/transitions"] });
  const clientsQuery = useQuery<CoachClientRow[]>({ queryKey: ["/api/coach/clients"], staleTime: 30_000, refetchOnWindowFocus: true });
  const sessionsQuery = useQuery<CoachSessionRow[]>({ queryKey: ["/api/coach/sessions"], staleTime: 30_000, refetchOnWindowFocus: true });
  // Task #273 — business KPIs for the strip + persisted churn-risk snapshots
  // for the at-risk top-3 section. Both refresh on the same cadence as the
  // other coach data (no special interval).
  const kpisQuery = useQuery<CoachKpis>({ queryKey: ["/api/coach/kpis"] });
  const churnRiskQuery = useQuery<ChurnRiskSnapshot[]>({ queryKey: ["/api/coach/churn-risk"] });
  const wearableSyncQuery = useQuery<{ failing: WearableSyncFailingRow[] }>({
    queryKey: ["/api/coach/wearable-sync-status"],
    enabled: WEARABLES_ENABLED,
  });
  const suggestionsQuery = useQuery<ProgressionSuggestion[]>({
    queryKey: ["/api/coach/progression/suggestions", "pending", "limit", 5],
    queryFn: async () => {
      const res = await fetch(
        `/api/coach/progression/suggestions?status=pending&limit=5`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Failed to load suggestions");
      return res.json();
    },
  });

  const dataSources = [
    ["Roster", clientsQuery], ["Alerts", alertsQuery], ["Schedule", sessionsQuery],
    ["Briefing", briefingQuery], ["Business overview", kpisQuery],
    ["Client risk", churnRiskQuery], ["Wearable sync", wearableSyncQuery],
    ["Progression approvals", suggestionsQuery], ["Recent transitions", transitionsQuery],
  ] as const;
  const failedSources = dataSources.filter(([, query]) => query.isError);

  // Selection state
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [pendingRowAction, setPendingRowAction] = useState<string | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(true);
  // Tick once a minute so the "X min ago" briefing-freshness pill stays current
  // without forcing a refetch.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Derive groups + stats from real data
  const groups = useMemo(
    () => buildAlertGroups(
      clientsQuery.data ?? [],
      alertsQuery.data ?? [],
      wearableSyncQuery.data?.failing ?? [],
    ),
    [clientsQuery.data, alertsQuery.data, wearableSyncQuery.data],
  );
  const stats = useMemo(
    () => computeStats(clientsQuery.data ?? [], sessionsQuery.data ?? []),
    [clientsQuery.data, sessionsQuery.data],
  );
  const allRowsByKey = useMemo(() => {
    const map = new Map<string, AlertRow>();
    for (const g of groups) for (const r of g.rows) map.set(r.rowKey, r);
    return map;
  }, [groups]);

  // Prune any selected keys that no longer exist (after data refresh)
  useEffect(() => {
    setSelectedRows((prev) => {
      const next = new Set<string>();
      prev.forEach((k) => {
        if (allRowsByKey.has(k)) next.add(k);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [allRowsByKey]);

  const totalRows = allRowsByKey.size;
  const allSelected = totalRows > 0 && selectedRows.size === totalRows;

  // Active / At-risk chips
  const clientCount = clientsQuery.data?.length ?? 0;
  const activeCount = (clientsQuery.data ?? []).filter((c) => daysSince(c.lastWorkout) <= 14).length;
  const atRiskCount = new Set(groups
    .filter((group) => ["missed", "never", "biomarker"].includes(group.key))
    .flatMap((group) => group.rows.map((row) => row.clientUserId))).size;

  // Week strip
  const today = useMemo(() => new Date(), []);
  const weekDays = useMemo(() => getWeekStrip(today), [today]);
  const sessionsByDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sessionsQuery.data ?? []) {
      if (s.status !== "confirmed" || !s.scheduledAt) continue;
      const key = startOfDay(new Date(s.scheduledAt)).toDateString();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return weekDays.map((d) => counts.get(d.toDateString()) ?? 0);
  }, [sessionsQuery.data, weekDays]);
  const peakSessions = Math.max(1, ...sessionsByDay);

  // ── Mutations ────────────────────────────────────────────────────────────
  const regenerateBriefing = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/briefing/regenerate");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/briefing"] });
      toast({ title: "Briefing refreshed" });
    },
    // The server says why (503: nothing was written, the old briefing stands);
    // show its sentence, not "503: {json}".
    onError: (e: Error) =>
      toast({ title: "Couldn't refresh briefing", description: serverMessage(e), variant: "destructive" }),
  });

  const scanProgression = useMutation<{ emitted?: number }, Error, void>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/progression/scan");
      return (await res.json()) as { emitted?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "AI scan complete", description: `${r?.emitted ?? 0} new suggestions` });
      setLocation("/coach/approvals");
    },
    onError: (e) =>
      toast({ title: "Scan failed", description: e.message, variant: "destructive" }),
  });

  // Task #273 — manual rescan trigger from the at-risk section. Refetches
  // both the snapshot list and the per-client roster (which carries the
  // churn-risk badges) so the UI stays in sync immediately on completion.
  const rescanChurnRisk = useMutation<{ scanned: number; high: number }, Error, void>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/churn-risk/scan");
      return (await res.json()) as { scanned: number; high: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/churn-risk"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients"] });
      toast({
        title: "Churn-risk rescan complete",
        description: `${r.scanned} clients scored • ${r.high} high risk`,
      });
    },
    onError: (e) =>
      toast({ title: "Rescan failed", description: e.message, variant: "destructive" }),
  });

  const approveOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Pushed to client" });
    },
    onError: () => toast({ title: "Approval failed", description: "The suggestion was not approved. Try again.", variant: "destructive" }),
  });

  const dismissOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/dismiss`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Dismissed" });
    },
    onError: () => toast({ title: "Dismiss failed", description: "The suggestion is still pending. Try again.", variant: "destructive" }),
  });

  const bulkApprove = useMutation<{ approved?: number }, Error, number[]>({
    mutationFn: async (ids) => {
      const res = await apiRequest("POST", "/api/coach/progression/suggestions/bulk-approve", { ids });
      return (await res.json()) as { approved?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Bulk approved", description: `${r?.approved ?? 0} pushed` });
    },
    onError: () => toast({ title: "Bulk approval failed", description: "Reload approvals to check their current status before retrying.", variant: "destructive" }),
  });

  // Bulk action for floating bar
  const [bulkBusy, setBulkBusy] = useState(false);

  function selectedRowsList(): AlertRow[] {
    const out: AlertRow[] = [];
    selectedRows.forEach((k) => {
      const r = allRowsByKey.get(k);
      if (r) out.push(r);
    });
    return out;
  }

  function toggleRow(rowKey: string) {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  }
  function toggleGroup(group: AlertGroup) {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      const allOn = group.rows.length > 0 && group.rows.every((r) => next.has(r.rowKey));
      if (allOn) {
        for (const r of group.rows) next.delete(r.rowKey);
      } else {
        for (const r of group.rows) next.add(r.rowKey);
      }
      return next;
    });
  }
  function toggleAll() {
    if (allSelected) setSelectedRows(new Set());
    else setSelectedRows(new Set(allRowsByKey.keys()));
  }

  async function bulkMessage() {
    const rows = selectedRowsList();
    const ids = Array.from(new Set(rows.map((r) => r.clientUserId)));
    if (ids.length === 0) return;
    const qs = new URLSearchParams();
    qs.set("audience", "manual");
    qs.set("clientIds", ids.join(","));
    setSelectedRows(new Set());
    setLocation(`/coach/broadcast?${qs.toString()}`);
  }

  async function resolveOne(row: AlertRow) {
    if (row.alertId == null) return;
    setPendingRowAction(row.rowKey);
    try {
      await apiRequest("POST", `/api/coach/alerts/${row.alertId}/resolve`, { resolution: "resolved" });
      toast({ title: "Resolved", description: `${row.clientName}'s alert cleared.` });
      setSelectedRows((prev) => {
        const next = new Set(prev);
        next.delete(row.rowKey);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients"] });
    } catch {
      toast({ title: "Could not resolve", description: "Please try again.", variant: "destructive" });
    } finally {
      setPendingRowAction(null);
    }
  }

  async function snoozeOne(row: AlertRow) {
    if (row.alertId == null) return;
    setPendingRowAction(row.rowKey);
    try {
      await apiRequest("POST", `/api/coach/alerts/${row.alertId}/snooze`, { hours: 24 });
      toast({ title: "Snoozed 24h", description: `${row.clientName}'s alert is paused.` });
      setSelectedRows((prev) => {
        const next = new Set(prev);
        next.delete(row.rowKey);
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients"] });
    } catch {
      toast({ title: "Could not snooze", description: "Please try again.", variant: "destructive" });
    } finally {
      setPendingRowAction(null);
    }
  }

  // Task #257: bulk snooze/resolve now goes through a single transactional
  // endpoint. Either every backed alert is updated or none of them are, so the
  // UI can show a single success/failure toast instead of N partial-failure
  // toasts and a half-applied roster.
  async function bulkAction(action: "snooze" | "resolve") {
    const rows = selectedRowsList();
    const backed = rows.filter((r) => r.alertId != null);
    const ids = backed.map((r) => r.alertId as number);
    const derived = rows.length - backed.length;
    if (ids.length === 0) {
      toast({
        title: action === "snooze" ? "Nothing to snooze" : "Nothing to resolve",
        description: "Selected rows are derived signals without underlying alerts.",
        variant: "destructive",
      });
      return;
    }
    setBulkBusy(true);
    try {
      const body: Record<string, unknown> = { alertIds: ids, action };
      if (action === "snooze") body.hours = 24;
      else body.resolution = "resolved";
      const res = await apiRequest("POST", "/api/coach/alerts/bulk", body);
      const json = (await res.json()) as { updated?: number };
      const count = json.updated ?? ids.length;
      const tail = derived > 0
        ? ` · ${derived} derived row${derived === 1 ? "" : "s"} skipped (no underlying alert)`
        : "";
      toast({
        title: action === "snooze" ? "Snooze complete" : "Resolved",
        description:
          action === "snooze"
            ? `${count} alert${count === 1 ? "" : "s"} snoozed for 24h${tail}`
            : `${count} alert${count === 1 ? "" : "s"} resolved${tail}`,
      });
      setSelectedRows(new Set());
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients"] });
    } catch (err: any) {
      // Transaction rolled back server-side — nothing changed, single toast.
      toast({
        title: action === "snooze" ? "Snooze failed" : "Resolve failed",
        description: err?.message || "No changes were applied. Please try again.",
        variant: "destructive",
      });
    } finally {
      setBulkBusy(false);
    }
  }

  const bulkSnooze = () => bulkAction("snooze");
  const bulkResolve = () => bulkAction("resolve");

  // Quick actions
  const quickActions = [
    {
      label: "Send Broadcast",
      icon: "menu" as const,
      color: C.orchid,
      testId: "quick-broadcast",
      onClick: () => setLocation("/coach/broadcast"),
    },
    {
      label: "Scan Progressions",
      icon: "bolt" as const,
      color: C.volt,
      testId: "quick-scan-progressions",
      onClick: () => scanProgression.mutate(),
      disabled: scanProgression.isPending,
    },
    {
      label: "Form Audit",
      icon: "cpu" as const,
      color: C.sapphire,
      testId: "quick-form-audit",
      onClick: () => setLocation("/coach/form-audit"),
    },
    {
      label: "Add Client",
      icon: "plus" as const,
      color: C.emerald,
      testId: "quick-add-client",
      onClick: () => setLocation("/coach/roster"),
    },
  ];

  const suggestions = (suggestionsQuery.data ?? []).slice(0, 5);

  // Briefing freshness (Task #257). Three states:
  //  • fresh — generated in the last 30 min, no newer client activity
  //  • stale — either older than 30 min OR a client has logged a workout (or
  //    a new alert has fired) since the briefing was generated
  //  • unknown — no briefing yet (loading or first-fetch)
  const briefingFreshness = useMemo(() => {
    const generated = briefingQuery.data?.generatedAt
      ? new Date(briefingQuery.data.generatedAt).getTime()
      : null;
    if (!generated || Number.isNaN(generated)) {
      return { state: "unknown" as const, ageMin: null as number | null, reason: null as string | null };
    }
    const ageMs = Math.max(0, nowTick - generated);
    const ageMin = Math.floor(ageMs / 60_000);

    let newestActivity = 0;
    for (const c of clientsQuery.data ?? []) {
      if (!c.lastWorkout) continue;
      const t = new Date(c.lastWorkout).getTime();
      if (Number.isFinite(t) && t > newestActivity) newestActivity = t;
    }
    for (const a of alertsQuery.data ?? []) {
      if (!a.createdAt) continue;
      const t = new Date(a.createdAt).getTime();
      if (Number.isFinite(t) && t > newestActivity) newestActivity = t;
    }

    const activitySinceBriefing = newestActivity > generated;
    const olderThan30Min = ageMin >= 30;
    const stale = activitySinceBriefing || olderThan30Min;
    return {
      state: stale ? ("stale" as const) : ("fresh" as const),
      ageMin,
      reason: activitySinceBriefing
        ? "New client activity since briefing"
        : olderThan30Min
        ? "More than 30 min old"
        : null,
    };
  }, [briefingQuery.data?.generatedAt, clientsQuery.data, alertsQuery.data, nowTick]);

  function freshnessLabel(): string {
    if (briefingFreshness.state === "unknown") return "—";
    const m = briefingFreshness.ageMin ?? 0;
    if (m < 1) return "just now";
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  }

  return (
    <div style={{ background: C.ink, minHeight: "100%" }}>
      <div
        className="mx-auto px-4 pt-5 pb-28"
        style={{ maxWidth: 1040, display: "flex", flexDirection: "column", gap: 18 }}
      >
        {/* Header */}
        <div data-testid="header-command-center">
          <Label color={C.t4}>{formatToday()}</Label>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 40,
              lineHeight: 0.95,
              letterSpacing: "-0.01em",
              color: C.t1,
              marginTop: 6,
            }}
          >
            COMMAND<br />
            <span style={{ color: C.volt }}>CENTER</span>
          </h1>
        </div>

        {failedSources.length > 0 && <CoachDataNotice testId="error-command-center"
          title="Some coach data couldn't load"
          description={`Unavailable: ${failedSources.map(([name]) => name).join(", ")}. Counts and empty sections may be incomplete.`}
          onRetry={() => { void Promise.allSettled(failedSources.map(([, query]) => query.refetch())); }}
          retrying={failedSources.some(([, query]) => query.isFetching)} />}

        {/* Week Strip */}
        <WeekStrip
          days={weekDays}
          counts={sessionsByDay}
          peak={peakSessions}
          activeCount={activeCount}
          atRiskCount={atRiskCount}
          totalCount={clientCount}
        />

        {/* Stat row — 4 business stats */}
        <div
          data-testid="row-business-stats"
          className="grid grid-cols-2 xl:grid-cols-4 gap-2"
        >
          <StatCard label="Trained Today" value={clientsQuery.isPending || clientsQuery.isError ? "—" : String(stats.trainedToday)} color={C.volt} testId="stat-trained-today" />
          <StatCard label="Sessions Left Today" value={sessionsQuery.isPending || sessionsQuery.isError ? "—" : String(stats.sessionsLeftToday)} color={C.t1} testId="stat-sessions-left" />
          <StatCard label="Active in Last 30d" value={clientsQuery.isPending || clientsQuery.isError || clientCount === 0 ? "—" : `${stats.retentionPct}%`} color={stats.retentionPct >= 70 ? C.emerald : C.amber} testId="stat-retention" />
          <StatCard label="Clients on Roster" value={clientsQuery.isPending || clientsQuery.isError ? "—" : String(clientCount)} color={C.t1} testId="stat-roster-size" />
        </div>

        <details style={{ ...cardStyle, padding: 16 }} data-testid="section-coach-business">
          <summary className="min-h-11 py-3 cursor-pointer text-sm font-semibold" style={{ color: C.t2 }}>Business overview</summary>
          <div className="space-y-3 pt-3">
            {kpisQuery.isError ? <CoachDataNotice title="Business overview unavailable" description="Try again to load the latest metrics." onRetry={() => { void kpisQuery.refetch(); }} retrying={kpisQuery.isFetching} /> : <CoachKpiStrip kpis={kpisQuery.data} loading={kpisQuery.isLoading} />}
            <p className="text-xs" style={{ color: C.t3 }}>Client activity and capacity are separate from payments. View Revenue for recorded client payments.</p>
            <button type="button" onClick={() => setLocation("/coach/revenue")} className="min-h-11 text-sm font-semibold" style={{ color: C.volt }}>View Revenue</button>
          </div>
        </details>

        {/* Task #273 — At-risk top-3 from rule-based churn-risk scoring.
            Hidden when the coach has no scored snapshots yet (e.g., fresh
            install). "Insufficient data" snapshots never surface here. */}
        <AtRiskClientsSection
          snapshots={churnRiskQuery.data ?? []}
          loading={churnRiskQuery.isLoading}
          onOpenClient={(id) => setLocation(`/coach/client/${id}`)}
          onRescan={() => rescanChurnRisk.mutate()}
          rescanning={rescanChurnRisk.isPending}
        />

        {/* AI Morning Briefing */}
        <div
          style={{ ...cardStyle, position: "relative", overflow: "hidden" }}
          data-testid="card-briefing"
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 1.5,
              background: C.volt,
            }}
          />
          <div style={{ padding: 16 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: briefingOpen ? 10 : 0,
              }}
            >
              <button
                type="button"
                onClick={() => setBriefingOpen((v) => !v)}
                aria-expanded={briefingOpen}
                data-testid="button-toggle-briefing"
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  color: C.volt,
                }}
              >
                <Ic n="bolt" sz={14} col={C.volt} />
                <Label color={C.volt}>Aithos AI Morning Briefing</Label>
                <Ic
                  n="chevD"
                  sz={12}
                  col={C.t3}
                  sx={{ transition: "transform 0.2s", transform: briefingOpen ? "none" : "rotate(-90deg)" }}
                />
              </button>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {briefingFreshness.state !== "unknown" && (
                  <span
                    data-testid="badge-briefing-freshness"
                    title={briefingFreshness.reason ?? "Up to date"}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background:
                        briefingFreshness.state === "stale" ? tint(C.amber, 13) : tint(C.emerald, 13),
                      border: `1px solid ${tint(
                        briefingFreshness.state === "stale" ? C.amber : C.emerald,
                        28,
                      )}`,
                      color: briefingFreshness.state === "stale" ? C.amber : C.emerald,
                      borderRadius: 999,
                      padding: "2px 8px",
                      fontFamily: "var(--font-sans)",
                      fontWeight: 700,
                      fontSize: 9,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      lineHeight: 1.2,
                    }}
                  >
                    <span
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: 999,
                        background: briefingFreshness.state === "stale" ? C.amber : C.emerald,
                        boxShadow: `0 0 6px ${tint(
                          briefingFreshness.state === "stale" ? C.amber : C.emerald,
                          50,
                        )}`,
                      }}
                    />
                    {briefingFreshness.state === "stale" ? "Stale" : "Fresh"} · {freshnessLabel()}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => regenerateBriefing.mutate()}
                  disabled={regenerateBriefing.isPending}
                  data-testid="button-regenerate-briefing"
                  title={
                    briefingFreshness.state === "stale"
                      ? `Refresh briefing — ${briefingFreshness.reason ?? "out of date"}`
                      : "Refresh briefing"
                  }
                  style={{
                    background:
                      briefingFreshness.state === "stale" ? tint(C.amber, 13) : "transparent",
                    border:
                      briefingFreshness.state === "stale"
                        ? `1px solid ${tint(C.amber, 38)}`
                        : "none",
                    borderRadius: briefingFreshness.state === "stale" ? 8 : 0,
                    cursor: "pointer",
                    padding: briefingFreshness.state === "stale" ? "4px 8px" : 4,
                    color: briefingFreshness.state === "stale" ? C.amber : C.volt,
                    opacity: regenerateBriefing.isPending ? 0.5 : 1,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                  aria-label="Refresh briefing"
                >
                  {regenerateBriefing.isPending ? (
                    <Dots size={5} />
                  ) : (
                    <Ic
                      n="refresh"
                      sz={13}
                      col={briefingFreshness.state === "stale" ? C.amber : C.volt}
                    />
                  )}
                </button>
              </div>
            </div>
            {briefingOpen && (
              <div
                data-testid="text-briefing-body"
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  lineHeight: 1.55,
                  color: C.t2,
                  whiteSpace: "pre-wrap",
                  maxHeight: 240,
                  overflowY: "auto",
                }}
              >
                {briefingQuery.isLoading || regenerateBriefing.isPending ? (
                  <div style={{ display: "flex", justifyContent: "center", padding: 28 }}>
                    <Dots />
                  </div>
                ) : (
                  briefingQuery.data?.body || "Generating today's briefing…"
                )}
              </div>
            )}
          </div>
        </div>

        {/* Auto-Regulation Alerts */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Ic n="activity" sz={11} col={C.t4} />
              <Label>Auto-Regulation Alerts</Label>
            </div>
            <button
              type="button"
              onClick={toggleAll}
              disabled={totalRows === 0}
              data-testid="button-select-all-alerts"
              style={{
                background: "transparent",
                border: "none",
                cursor: totalRows === 0 ? "default" : "pointer",
                color: totalRows === 0 ? C.t5 : C.volt,
                fontSize: 11,
                fontWeight: 700,
                fontFamily: "var(--font-sans)",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
              }}
            >
              {allSelected ? "Clear All" : "Select All"}
            </button>
          </div>

          {clientsQuery.isLoading || alertsQuery.isLoading ? (
            <div style={{ ...cardStyle, padding: 20, display: "flex", justifyContent: "center" }}>
              <Dots />
            </div>
          ) : totalRows === 0 ? (
            <CoachEmptyState
              testId="empty-alerts"
              icon="check"
              iconColor={C.emerald}
              title="Roster is steady"
              description="No auto-regulation flags right now. We'll surface anything new the moment a client slips."
              compact
            />
          ) : (
            groups.map((g) => (
              <AlertGroupCard
                key={g.key}
                group={g}
                selected={selectedRows}
                onToggleRow={toggleRow}
                onToggleGroup={() => toggleGroup(g)}
                onOpenClient={(id) => setLocation(`/coach/client/${id}`)}
                onResolveOne={resolveOne}
                onSnoozeOne={snoozeOne}
                pendingRowKey={pendingRowAction}
              />
            ))
          )}
        </section>

        {/* Pending AI Approvals */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Ic n="bolt" sz={11} col={C.volt} />
              <Label>Pending AI Approvals</Label>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {suggestions.length > 1 && (
                <button
                  type="button"
                  onClick={() => bulkApprove.mutate(suggestions.map((s) => s.id))}
                  disabled={bulkApprove.isPending}
                  data-testid="button-approve-all-approvals"
                  style={{
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: C.volt,
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: "var(--font-sans)",
                    letterSpacing: "0.12em",
                    textTransform: "uppercase",
                    opacity: bulkApprove.isPending ? 0.5 : 1,
                  }}
                >
                  {bulkApprove.isPending ? <Dots size={4} /> : "Approve All"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLocation("/coach/approvals")}
                data-testid="button-view-all-approvals"
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: C.t3,
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
              >
                View all
              </button>
            </div>
          </div>

          {suggestionsQuery.isLoading ? (
            <div style={{ ...cardStyle, padding: 20, display: "flex", justifyContent: "center" }}>
              <Dots />
            </div>
          ) : suggestions.length === 0 ? (
            <div
              style={{ ...cardStyle, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}
              data-testid="card-approvals-empty"
            >
              <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, fontFamily: "var(--font-sans)" }}>
                No new progression suggestions. Run a scan to evaluate the latest sessions.
              </div>
              <button
                type="button"
                onClick={() => scanProgression.mutate()}
                disabled={scanProgression.isPending}
                data-testid="button-scan-progression"
                style={{ ...ghostStyle, alignSelf: "flex-start", opacity: scanProgression.isPending ? 0.5 : 1 }}
              >
                {scanProgression.isPending ? <Dots size={5} /> : <Ic n="refresh" sz={11} col={C.t2} />}
                {scanProgression.isPending ? "Scanning…" : "Scan progressions"}
              </button>
            </div>
          ) : (
            suggestions.map((s) => (
              <ApprovalCard
                key={s.id}
                s={s}
                onApprove={() => approveOne.mutate(s.id)}
                onSkip={() => dismissOne.mutate(s.id)}
                onOpen={() => setLocation(`/coach/approvals?edit=${s.id}`)}
                approving={approveOne.isPending}
                skipping={dismissOne.isPending}
              />
            ))
          )}
        </section>

        {/* Task #299 — Recent state-machine transitions for the roster.
            Last 30 days, 10 visible. Each row carries an inline override
            toggle so the coach can pin "base" or block transitions for
            an athlete without leaving the command center. */}
        <RecentTransitionsSection
          transitions={transitionsQuery.data ?? []}
          isLoading={transitionsQuery.isLoading}
          onChange={() => {
            queryClient.invalidateQueries({ queryKey: ["/api/coach/state-machine/transitions"] });
            queryClient.invalidateQueries({ queryKey: ["/api/coach/clients"] });
          }}
          onOpenClient={(clientUserId) => setLocation(`/coach/client/${clientUserId}`)}
        />

        {/* Quick Actions */}
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Label>Quick Actions</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
            {quickActions.map((a) => (
              <button
                key={a.label}
                onClick={a.onClick}
                disabled={a.disabled}
                data-testid={a.testId}
                className="hover-elevate active-elevate-2"
                style={{
                  ...cardStyle,
                  padding: "16px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "left",
                  cursor: a.disabled ? "default" : "pointer",
                  opacity: a.disabled ? 0.6 : 1,
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: tint(a.color, 13),
                    border: `1px solid ${tint(a.color, 28)}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {a.disabled ? <Dots size={4} color={a.color} /> : <Ic n={a.icon} sz={16} col={a.color} />}
                </div>
                <span
                  style={{
                    color: C.t1,
                    fontSize: 13,
                    fontWeight: 700,
                    fontFamily: "var(--font-sans)",
                    letterSpacing: "0.02em",
                  }}
                >
                  {a.label}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedRows.size > 0 && (
        <BulkActionBar
          count={selectedRows.size}
          busy={bulkBusy}
          onClear={() => setSelectedRows(new Set())}
          onMessage={bulkMessage}
          onSnooze={bulkSnooze}
          onResolve={bulkResolve}
        />
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────
// Plan keys look like "hyp.accumulation" or "wed.peak_week"; coaches should
// read "Accumulation" / "Peak week".
function phaseName(key: string): string {
  const last = key.split(".").pop() || key;
  const words = last.replace(/[_-]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}
function triggerName(trigger: string): string {
  const map: Record<string, string> = {
    coach_override: "changed by you",
    seed: "plan started",
    self_heal: "plan re-synced",
    pain24h: "pain reported",
    advance: "ready to progress",
    hold: "holding steady",
    regress: "eased back",
  };
  return map[trigger] ?? trigger.replace(/[_-]+/g, " ");
}

// Task #299 — recent transitions list + inline override toggle. Pure
// presentational component; the parent owns the query + invalidations.
function RecentTransitionsSection({
  transitions,
  isLoading,
  onChange,
  onOpenClient,
}: {
  transitions: Array<{
    id: number;
    userId: string;
    fromKey: string | null;
    toKey: string;
    trigger: string;
    reason: string | null;
    applied: boolean;
    blockedReason: string | null;
    evaluatedAt: string;
    athleteName: string | null;
    pathway: string | null;
    initialKey: string;
  }>;
  isLoading: boolean;
  onChange: () => void;
  onOpenClient: (clientUserId: string) => void;
}) {
  const visible = transitions.slice(0, 10);
  const { toast } = useToast();
  const overrideMutation = useMutation({
    mutationFn: async (body: { clientUserId: string; subProgramKey?: string | null; blockTransitions?: boolean }) =>
      apiRequest("POST", "/api/coach/state-machine/override", body),
    onSuccess: () => onChange(),
    // Surface 400/403/500 from the override endpoint (e.g. invalid
    // sub-program key, lost coach-client relationship) directly in the
    // coach feed instead of failing silently.
    onError: (err: unknown) => {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Override failed";
      toast({ title: "Override failed", description: message, variant: "destructive" });
    },
  });

  return (
    <section
      data-testid="section-recent-transitions"
      style={{ display: "flex", flexDirection: "column", gap: 8 }}
    >
      <Label>Training phase changes</Label>
      {isLoading ? (
        <div style={{ ...cardStyle, padding: 14, color: C.t3, fontSize: 12 }}>Loading…</div>
      ) : visible.length === 0 ? (
        <div
          data-testid="empty-recent-transitions"
          style={{ ...cardStyle, padding: 14, color: C.t3, fontSize: 12 }}
        >
          No athlete has changed training phase in the last 30 days.
        </div>
      ) : (
        visible.map((t) => {
          const when = new Date(t.evaluatedAt);
          const ago = (() => {
            const diffH = Math.max(0, Math.round((Date.now() - when.getTime()) / 3_600_000));
            if (diffH < 1) return "just now";
            if (diffH < 24) return `${diffH}h ago`;
            return `${Math.round(diffH / 24)}d ago`;
          })();
          const chipColor = !t.applied ? C.amber : t.trigger === "coach_override" ? C.orchid : C.crimson;
          const chipLabel = !t.applied ? "Blocked" : t.trigger === "coach_override" ? "Override" : "Applied";
          return (
            <div
              key={t.id}
              data-testid={`row-transition-${t.id}`}
              className="hover-elevate"
              style={{
                ...cardStyle,
                padding: "10px 12px",
                display: "flex",
                alignItems: "center",
                gap: 10,
                cursor: "pointer",
              }}
              onClick={() => onOpenClient(t.userId)}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: C.t1, fontWeight: 700, fontSize: 12 }}>
                    {t.athleteName || `Client #${t.userId.slice(0, 6)}`}
                  </span>
                  <span
                    style={{
                      background: tint(chipColor, 13),
                      border: `1px solid ${tint(chipColor, 28)}`,
                      color: chipColor,
                      borderRadius: 4,
                      padding: "1px 6px",
                      fontSize: 9,
                      fontWeight: 800,
                      letterSpacing: 0.6,
                      textTransform: "uppercase",
                    }}
                  >
                    {chipLabel}
                  </span>
                  <span style={{ color: C.t3, fontSize: 10 }}>{ago}</span>
                </div>
                <div style={{ color: C.t2, fontSize: 11.5, marginTop: 2 }}>
                  {t.fromKey ? <>{phaseName(t.fromKey)} → </> : "Started "}
                  <span style={{ color: C.t1, fontWeight: 700 }}>{phaseName(t.toKey)}</span>
                  <span style={{ color: C.t3 }}> · {triggerName(t.trigger)}</span>
                </div>
                {(t.reason || t.blockedReason) && (
                  <div style={{ color: C.t3, fontSize: 10.5, marginTop: 2 }}>
                    {t.blockedReason || t.reason}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 }}>
                {[
                  { id: "hold", label: "Hold phase", title: "Keep this athlete in their current phase until you release it", run: () => overrideMutation.mutate({ clientUserId: t.userId, blockTransitions: true }) },
                  { id: "release", label: "Auto-adjust", title: "Let the plan move phases on its own again", run: async () => {
                    await overrideMutation.mutateAsync({ clientUserId: t.userId, blockTransitions: false });
                    overrideMutation.mutate({ clientUserId: t.userId, subProgramKey: null });
                  } },
                  { id: "restart", label: "Restart plan", title: "Send this athlete back to the first phase of their plan", run: () => overrideMutation.mutate({ clientUserId: t.userId, subProgramKey: t.initialKey }) },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    title={b.title}
                    data-testid={`button-transition-${b.id}-${t.userId}`}
                    disabled={overrideMutation.isPending}
                    onClick={(e) => { e.stopPropagation(); void b.run(); }}
                    style={{
                      background: "transparent", border: `1px solid ${C.seam}`, color: C.t2,
                      fontSize: 10, fontWeight: 600, padding: "4px 8px", borderRadius: 6, cursor: "pointer", whiteSpace: "nowrap",
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}

function WeekStrip({
  days,
  counts,
  peak,
  activeCount,
  atRiskCount,
  totalCount,
}: {
  days: Date[];
  counts: number[];
  peak: number;
  activeCount: number;
  atRiskCount: number;
  totalCount: number;
}) {
  const today = new Date();
  return (
    <div
      data-testid="week-strip"
      style={{
        ...cardStyle,
        padding: "12px 12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 6 }}>
        {days.map((d, i) => {
          const isToday = isSameDay(d, today);
          const c = counts[i];
          const barH = c > 0 ? Math.max(6, Math.round((c / peak) * 22)) : 2;
          const dayLabel = d.toLocaleDateString("en-US", { weekday: "narrow" });
          const dateNum = d.getDate();
          return (
            <div
              key={i}
              data-testid={`week-day-${i}`}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, flex: 1 }}
            >
              <div
                style={{
                  width: 18,
                  height: 24,
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    width: 14,
                    height: barH,
                    background: c === 0 ? tint(C.t5, 60) : isToday ? C.volt : tint(C.t2, 80),
                    borderRadius: 2,
                    boxShadow: isToday && c > 0 ? `0 0 8px ${tint(C.volt, 50)}` : "none",
                    transition: "height .4s ease",
                  }}
                  data-testid={`week-bar-${i}`}
                />
              </div>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: isToday ? C.volt : C.t4,
                  fontFamily: "var(--font-sans)",
                  letterSpacing: "0.06em",
                }}
              >
                {dayLabel}
              </span>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  border: `1px solid ${isToday ? C.volt : C.seam}`,
                  background: isToday ? C.volt : "transparent",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: isToday ? C.ink : C.t3,
                    fontFamily: "var(--font-display)",
                  }}
                >
                  {dateNum}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <RosterChip
          label="Active"
          value={activeCount}
          total={totalCount}
          color={C.volt}
          testId="chip-active"
        />
        <RosterChip
          label="At-Risk"
          value={atRiskCount}
          total={totalCount}
          color={atRiskCount > 0 ? C.crimson : C.t3}
          testId="chip-atrisk"
        />
      </div>
    </div>
  );
}

function RosterChip({
  label,
  value,
  total,
  color,
  testId,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
  testId: string;
}) {
  return (
    <div
      data-testid={testId}
      style={{
        flex: 1,
        background: tint(color, 8),
        border: `1px solid ${tint(color, 22)}`,
        borderRadius: 8,
        padding: "8px 10px",
        display: "flex",
        alignItems: "baseline",
        gap: 6,
      }}
    >
      <span
        style={{
          color,
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: 18,
          lineHeight: 1,
        }}
      >
        {value}
      </span>
      <span
        style={{
          color: C.t4,
          fontSize: 10,
          fontFamily: "var(--font-sans)",
        }}
      >
        / {total}
      </span>
      <span
        style={{
          marginLeft: "auto",
          color,
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.16em",
          textTransform: "uppercase",
          fontFamily: "var(--font-sans)",
        }}
      >
        {label}
      </span>
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
  subnote,
  testId,
}: {
  label: string;
  value: string;
  color: string;
  subnote?: string;
  testId: string;
}) {
  return (
    <div
      data-testid={testId}
      style={{ ...cardStyle, padding: "12px 12px 14px" }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <Num size={26} color={color}>{value}</Num>
        {subnote && (
          <span
            style={{
              color: C.t5,
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
            }}
          >
            {subnote}
          </span>
        )}
      </div>
      <div style={{ marginTop: 8 }}>
        <Label>{label}</Label>
      </div>
    </div>
  );
}

// ── Task #273 components ───────────────────────────────────────────────────
// CoachKpiStrip renders the business KPI row: active-vs-cap, MRR, retention
// at 3 windows, and weekly session utilization. Skeleton-style placeholders
// while loading so the layout doesn't jump on first paint.
function CoachKpiStrip({ kpis, loading }: { kpis: CoachKpis | undefined; loading: boolean }) {
  if (loading || !kpis) {
    return (
      <div
        data-testid="row-kpi-strip-loading"
        style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{ ...cardStyle, padding: "12px 12px 14px", height: 72, opacity: 0.4 }} />
        ))}
      </div>
    );
  }
  const utilColor = kpis.weeklySessionUtilizationPct >= 80
    ? C.emerald
    : kpis.weeklySessionUtilizationPct >= 50
      ? C.volt
      : C.amber;
  const ret30Color = kpis.retention30Pct >= 70 ? C.emerald : kpis.retention30Pct >= 50 ? C.amber : C.crimson;
  return (
    <div
      data-testid="row-kpi-strip"
      style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}
    >
      <StatCard
        label="Active Clients"
        value={`${kpis.activeClients}/${kpis.activeCap}`}
        color={C.t1}
        subnote={`of ${kpis.totalClients}`}
        testId="kpi-active-clients"
      />
      {/* Retention 30/60/90 — collapsed into one card; the 30d figure is the
          headline, with 60/90 as a smaller trailing pair so coaches can read
          the trend without three separate tiles. */}
      <div
        data-testid="kpi-retention-strip"
        style={{ ...cardStyle, padding: "12px 12px 14px" }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
          <Num size={26} color={ret30Color}>{`${kpis.retention30Pct}%`}</Num>
          <span
            style={{
              color: C.t5,
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
            }}
          >30d</span>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
          <span
            data-testid="kpi-retention-60d"
            style={{ color: C.t3, fontSize: 11, fontFamily: "var(--font-sans)" }}
          >
            60d <strong style={{ color: C.t1 }}>{kpis.retention60Pct}%</strong>
          </span>
          <span
            data-testid="kpi-retention-90d"
            style={{ color: C.t3, fontSize: 11, fontFamily: "var(--font-sans)" }}
          >
            90d <strong style={{ color: C.t1 }}>{kpis.retention90Pct}%</strong>
          </span>
        </div>
        <div style={{ marginTop: 8 }}><Label>Retention</Label></div>
      </div>
      <StatCard
        label="Weekly Utilization"
        value={`${kpis.weeklySessionUtilizationPct}%`}
        color={utilColor}
        subnote={`${kpis.sessionsLast7Days}/${kpis.weeklySessionTarget}`}
        testId="kpi-weekly-utilization"
      />
    </div>
  );
}

// ── Task #281 — Business Analytics panel ────────────────────────────────────
// Surfaces Churn (30/90), ARPA, LTV with the gross-margin% input editable
// inline. Renders a 6-period churn sparkline (oldest → newest) so the coach
// reads trend at a glance without opening a separate analytics page.
//
// LTV formula on the server: ARPA × grossMargin% / monthlyChurnRate, capped
// at 36 × margin-adjusted ARPA when churn rounds to 0 so the tile never
// renders ∞. The footer line spells out the formula + the inputs in use so
// the displayed number is auditable.
function ChurnSparkline({ values, accent }: { values: number[]; accent: string }) {
  // Inline SVG sparkline — no chart lib, keeps the panel light and matches
  // the rest of the Aithōs primitives. We render a polyline + faint baseline
  // and a dot on the latest sample so the trend reads cleanly even when
  // every sample is zero.
  const W = 100;
  const H = 28;
  const pad = 2;
  const safe = values.length > 0 ? values : [0];
  const max = Math.max(8, ...safe);
  const stepX = safe.length > 1 ? (W - pad * 2) / (safe.length - 1) : 0;
  const points = safe.map((v, i) => {
    const x = pad + i * stepX;
    const y = H - pad - (v / max) * (H - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = safe[safe.length - 1] ?? 0;
  const lastX = pad + (safe.length - 1) * stepX;
  const lastY = H - pad - (last / max) * (H - pad * 2);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={H}
      preserveAspectRatio="none"
      role="img"
      aria-label="Churn rate trend, last 6 thirty-day windows"
      data-testid="sparkline-churn-30d"
      style={{ display: "block" }}
    >
      <line x1={0} x2={W} y1={H - pad} y2={H - pad} stroke={C.seam} strokeWidth={0.5} />
      <polyline
        fill="none"
        stroke={accent}
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(" ")}
      />
      <circle cx={lastX} cy={lastY} r={1.8} fill={accent} />
    </svg>
  );
}

function BusinessAnalyticsPanel({
  kpis,
  loading,
}: {
  kpis: CoachKpis | undefined;
  loading: boolean;
}) {
  const { toast } = useToast();
  // Local input state so the coach can type freely without thrashing the
  // mutation. We sync from props whenever a fresh KPI payload arrives.
  const [marginInput, setMarginInput] = useState<string>(
    kpis ? String(kpis.grossMarginPct) : "70",
  );
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (kpis && !editing) setMarginInput(String(kpis.grossMarginPct));
  }, [kpis, editing]);

  const saveMargin = useMutation({
    mutationFn: async (pct: number) => {
      const res = await apiRequest("PATCH", "/api/coach/business-analytics/margin", {
        grossMarginPct: pct,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/kpis"] });
      setEditing(false);
      toast({ title: "Gross margin updated", description: "LTV recalculated with the new assumption." });
    },
    onError: (e: Error) => {
      toast({ title: "Couldn't update margin", description: e.message, variant: "destructive" });
    },
  });

  if (loading || !kpis) {
    return (
      <div
        data-testid="card-business-analytics-loading"
        style={{ ...cardStyle, padding: 14, height: 168, opacity: 0.4 }}
      />
    );
  }

  // ARPA isn't meaningful for legacy/flat-fee coaches — server returns 0.
  // We render the panel anyway (churn is still useful) but show "—" for the
  // revenue-derived tiles and explain why in the footer.
  const hasArpa = kpis.arpaCents > 0;
  const arpaDisplay = hasArpa ? `$${(kpis.arpaCents / 100).toFixed(0)}` : "—";
  const ltvDisplay = hasArpa && kpis.ltvCents > 0 ? `$${(kpis.ltvCents / 100).toFixed(0)}` : "—";
  // Color-grade churn: < 5% → emerald (healthy), 5–10% → amber, > 10% → crimson.
  const churnColor = (v: number) => (v <= 5 ? C.emerald : v <= 10 ? C.amber : C.crimson);
  const churn30Color = churnColor(kpis.churnRate30Pct);

  const onSave = () => {
    const num = Number(marginInput);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      toast({
        title: "Enter 0–100",
        description: "Gross margin must be a whole percent between 0 and 100.",
        variant: "destructive",
      });
      return;
    }
    saveMargin.mutate(Math.round(num));
  };

  return (
    <div
      data-testid="card-business-analytics"
      style={{ ...cardStyle, padding: 14 }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Ic n="trend" sz={14} col={C.volt} />
          <Label color={C.volt}>Business Analytics</Label>
        </div>
        <span
          data-testid="text-business-analytics-window"
          style={{
            color: C.t4,
            fontFamily: "var(--font-sans)",
            fontSize: 10,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          Trailing 30 / 90d
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 8,
          marginBottom: 10,
        }}
      >
        {/* Churn tile — headline 30d figure, 90d as a smaller trailing
            comparator below it. Sparkline runs full-width across the bottom
            of the tile so the trend is visually anchored to the number. */}
        <div
          data-testid="tile-churn"
          style={{ ...cardStyle, padding: "10px 12px 12px", display: "flex", flexDirection: "column", gap: 6 }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
            <Num size={22} color={churn30Color}>{`${kpis.churnRate30Pct}%`}</Num>
            <span
              style={{
                color: C.t5,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                fontFamily: "var(--font-sans)",
              }}
            >
              30d
            </span>
          </div>
          <span
            data-testid="text-churn-90d"
            style={{ color: C.t3, fontSize: 11, fontFamily: "var(--font-sans)" }}
          >
            90d <strong style={{ color: C.t1 }}>{kpis.churnRate90Pct}%</strong>
          </span>
          <ChurnSparkline values={kpis.churnTrend30} accent={churn30Color} />
          <Label>Churn Rate</Label>
        </div>

        {/* ARPA tile — average revenue per active account, derived from
            implied MRR ÷ active clients. Greys out for legacy flat-fee
            coaches whose MRR isn't computed. */}
        <div
          data-testid="tile-arpa"
          style={{ ...cardStyle, padding: "10px 12px 12px", display: "flex", flexDirection: "column", gap: 6 }}
        >
          <Num size={22} color={hasArpa ? C.t1 : C.t4}>{arpaDisplay}</Num>
          <span
            style={{ color: C.t3, fontSize: 11, fontFamily: "var(--font-sans)" }}
          >
            per active /mo
          </span>
          <Label>ARPA</Label>
        </div>

        {/* LTV tile — ARPA × margin / monthlyChurn. Volt accent so it
            visually leads in the row (it's the headline business metric). */}
        <div
          data-testid="tile-ltv"
          style={{ ...cardStyle, padding: "10px 12px 12px", display: "flex", flexDirection: "column", gap: 6 }}
        >
          <Num size={22} color={hasArpa ? C.volt : C.t4}>{ltvDisplay}</Num>
          <span
            style={{ color: C.t3, fontSize: 11, fontFamily: "var(--font-sans)" }}
          >
            per client
          </span>
          <Label>LTV</Label>
        </div>
      </div>

      {/* Editable gross-margin% — drives the LTV denominator. Inline edit
          flow (read-only chip → input + save/cancel) keeps the row compact
          while still being one tap to override. */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "8px 4px 0",
          borderTop: `1px solid ${C.seam}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
          <span
            style={{
              color: C.t3,
              fontFamily: "var(--font-sans)",
              fontSize: 11,
              letterSpacing: "0.04em",
            }}
          >
            Gross margin
          </span>
          {editing ? (
            <>
              <input
                data-testid="input-gross-margin"
                type="number"
                min={0}
                max={100}
                step={1}
                value={marginInput}
                onChange={(e) => setMarginInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSave();
                  if (e.key === "Escape") {
                    setEditing(false);
                    setMarginInput(String(kpis.grossMarginPct));
                  }
                }}
                style={{
                  background: C.ink,
                  border: `1px solid ${C.seam}`,
                  borderRadius: 6,
                  color: C.t1,
                  padding: "4px 8px",
                  fontFamily: "var(--font-sans)",
                  fontSize: 12,
                  width: 64,
                }}
              />
              <span style={{ color: C.t3, fontSize: 11 }}>%</span>
            </>
          ) : (
            <span
              data-testid="text-gross-margin"
              style={{
                color: C.t1,
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 14,
                letterSpacing: "0.02em",
              }}
            >
              {kpis.grossMarginPct}%
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {editing ? (
            <>
              <button
                type="button"
                data-testid="button-cancel-gross-margin"
                onClick={() => {
                  setEditing(false);
                  setMarginInput(String(kpis.grossMarginPct));
                }}
                disabled={saveMargin.isPending}
                style={{ ...ghostStyle, padding: "6px 10px" }}
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="button-save-gross-margin"
                onClick={onSave}
                disabled={saveMargin.isPending}
                style={{
                  ...ghostStyle,
                  padding: "6px 10px",
                  background: C.volt,
                  color: C.ink,
                  border: "none",
                  opacity: saveMargin.isPending ? 0.5 : 1,
                  cursor: saveMargin.isPending ? "wait" : "pointer",
                }}
              >
                {saveMargin.isPending ? "Saving…" : "Save"}
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid="button-edit-gross-margin"
              onClick={() => setEditing(true)}
              style={{ ...ghostStyle, padding: "6px 10px" }}
            >
              <Ic n="pencil" sz={11} col={C.t2} />
              Edit
            </button>
          )}
        </div>
      </div>

      <p
        data-testid="text-ltv-formula"
        style={{
          margin: "8px 0 0",
          color: C.t4,
          fontFamily: "var(--font-sans)",
          fontSize: 10,
          lineHeight: 1.4,
        }}
      >
        LTV = ARPA × gross margin ÷ monthly churn rate.{" "}
        {hasArpa
          ? `${arpaDisplay} × ${kpis.grossMarginPct}% ÷ ${kpis.churnRate30Pct || "≈0"}% = ${ltvDisplay}.`
          : "Awaiting active-client revenue."}
      </p>
    </div>
  );
}

// AtRiskClientsSection: top-3 high (then medium) risk snapshots from the
// scheduled scan, with a manual rescan button. Hidden if there are no
// scored snapshots OR no medium/high entries. "insufficient data" snapshots
// never surface — those clients are too new to score reliably.
function AtRiskClientsSection({
  snapshots,
  loading,
  onOpenClient,
  onRescan,
  rescanning,
}: {
  snapshots: ChurnRiskSnapshot[];
  loading: boolean;
  onOpenClient: (id: string) => void;
  onRescan: () => void;
  rescanning: boolean;
}) {
  const sorted = [...snapshots]
    .filter((s) => !s.insufficientData && (s.riskLevel === "high" || s.riskLevel === "medium"))
    .sort((a, b) => {
      if (a.riskLevel !== b.riskLevel) return a.riskLevel === "high" ? -1 : 1;
      return b.score - a.score;
    })
    .slice(0, 3);
  if (loading) return null;
  if (sorted.length === 0) return null;
  return (
    <div
      data-testid="card-at-risk-clients"
      style={{ ...cardStyle, padding: 14 }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            aria-hidden
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              background: C.crimson,
              boxShadow: `0 0 6px ${tint(C.crimson, 50)}`,
              display: "inline-block",
            }}
          />
          <Label color={C.crimson}>At-Risk Clients</Label>
        </div>
        <button
          type="button"
          data-testid="button-rescan-churn"
          onClick={onRescan}
          disabled={rescanning}
          style={{
            ...ghostStyle,
            opacity: rescanning ? 0.5 : 1,
            cursor: rescanning ? "wait" : "pointer",
          }}
        >
          {rescanning ? "Rescanning…" : "Rescan"}
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {sorted.map((s) => {
          const accent = s.riskLevel === "high" ? C.crimson : C.amber;
          const triggers = s.signals
            .filter((sig) => sig.severity === "severe" || sig.severity === "moderate")
            .slice(0, 2)
            .map((sig) => sig.label)
            .join(" · ");
          return (
            <button
              key={s.clientUserId}
              type="button"
              data-testid={`row-at-risk-${s.clientUserId}`}
              onClick={() => onOpenClient(s.clientUserId)}
              style={{
                background: tint(accent, 8),
                border: `1px solid ${tint(accent, 28)}`,
                borderLeft: `3px solid ${accent}`,
                borderRadius: 8,
                padding: "10px 12px",
                cursor: "pointer",
                textAlign: "left",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    color: C.t1,
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 14,
                    letterSpacing: "0.02em",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {s.displayName}
                </div>
                <div
                  data-testid={`text-at-risk-triggers-${s.clientUserId}`}
                  style={{
                    color: C.t3,
                    fontFamily: "var(--font-sans)",
                    fontSize: 11,
                    marginTop: 2,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {triggers || "Multiple signals trending down"}
                </div>
              </div>
              <span
                data-testid={`badge-at-risk-level-${s.clientUserId}`}
                style={{
                  background: accent,
                  color: C.ink,
                  borderRadius: 999,
                  padding: "2px 8px",
                  fontFamily: "var(--font-sans)",
                  fontWeight: 800,
                  fontSize: 9,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  flexShrink: 0,
                }}
              >
                {s.riskLevel} • {s.score}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AlertGroupCard({
  group,
  selected,
  onToggleRow,
  onToggleGroup,
  onOpenClient,
  onResolveOne,
  onSnoozeOne,
  pendingRowKey,
}: {
  group: AlertGroup;
  selected: Set<string>;
  onToggleRow: (rowKey: string) => void;
  onToggleGroup: () => void;
  onOpenClient: (clientUserId: string) => void;
  onResolveOne?: (row: AlertRow) => void;
  onSnoozeOne?: (row: AlertRow) => void;
  pendingRowKey?: string | null;
}) {
  const allOn = group.rows.length > 0 && group.rows.every((r) => selected.has(r.rowKey));
  const partial = !allOn && group.rows.some((r) => selected.has(r.rowKey));
  return (
    <div
      data-testid={`alert-group-${group.key}`}
      style={{
        ...cardStyle,
        borderLeft: `3px solid ${group.color}`,
        padding: 0,
        overflow: "hidden",
      }}
    >
      {/* Group header */}
      <div
        style={{
          padding: "12px 12px 10px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          borderBottom: group.rows.length > 0 ? `1px solid ${C.seam}` : "none",
        }}
      >
        <Checkbox
          checked={allOn}
          partial={partial}
          color={group.color}
          disabled={group.rows.length === 0}
          onChange={onToggleGroup}
          testId={`checkbox-group-${group.key}`}
          ariaLabel={`Select all in ${group.label}`}
        />
        <button
          type="button"
          onClick={onToggleGroup}
          disabled={group.rows.length === 0}
          data-testid={`button-group-header-${group.key}`}
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            margin: 0,
            cursor: group.rows.length === 0 ? "default" : "pointer",
            display: "flex",
            alignItems: "center",
            gap: 8,
            flex: 1,
            textAlign: "left",
          }}
        >
          <span
            style={{
              color: group.color,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
            }}
          >
            {group.label}
          </span>
          <span
            style={{
              color: C.t4,
              fontSize: 11,
              fontFamily: "var(--font-sans)",
            }}
          >
            {group.rows.length}
          </span>
        </button>
      </div>

      {group.rows.length === 0 ? (
        <div
          style={{
            padding: "10px 12px 12px",
            color: C.t5,
            fontSize: 11,
            fontFamily: "var(--font-sans)",
          }}
        >
          None
        </div>
      ) : (
        group.rows.map((r, idx) => (
          <AlertRowItem
            key={r.rowKey}
            row={r}
            checked={selected.has(r.rowKey)}
            onToggle={() => onToggleRow(r.rowKey)}
            onOpenClient={() => onOpenClient(r.clientUserId)}
            onResolveOne={onResolveOne ? () => onResolveOne(r) : undefined}
            onSnoozeOne={onSnoozeOne ? () => onSnoozeOne(r) : undefined}
            pending={pendingRowKey === r.rowKey}
            isLast={idx === group.rows.length - 1}
          />
        ))
      )}
    </div>
  );
}

function AlertRowItem({
  row,
  checked,
  onToggle,
  onOpenClient,
  onResolveOne,
  onSnoozeOne,
  pending,
  isLast,
}: {
  row: AlertRow;
  checked: boolean;
  onToggle: () => void;
  onOpenClient: () => void;
  onResolveOne?: () => void;
  onSnoozeOne?: () => void;
  pending?: boolean;
  isLast: boolean;
}) {
  const hasQuickActions = row.alertId != null && (onResolveOne || onSnoozeOne);
  const quickBtn = (label: string, icon: "check" | "moon", testId: string, onClick: () => void) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (pending) return;
        onClick();
      }}
      data-testid={testId}
      aria-label={label}
      title={label}
      disabled={pending}
      style={{
        background: "transparent",
        border: `1px solid ${C.seam}`,
        borderRadius: 6,
        padding: "5px 6px",
        cursor: pending ? "wait" : "pointer",
        color: C.t3,
        display: "inline-flex",
        opacity: pending ? 0.5 : 1,
      }}
    >
      <Ic n={icon} sz={12} col={C.t3} />
    </button>
  );
  return (
    <div
      data-testid={`alert-row-${row.rowKey}`}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 12px",
        borderBottom: isLast ? "none" : `1px solid ${C.seam}`,
        background: checked ? tint(row.riskChip.color, 6) : "transparent",
        transition: "background 0.15s",
      }}
    >
      {/* Checkbox is also a label that toggles when clicking the entire hit area */}
      <button
        type="button"
        onClick={onToggle}
        data-testid={`checkbox-row-${row.rowKey}`}
        aria-pressed={checked}
        aria-label={`Select ${row.clientName}`}
        style={{
          background: "transparent",
          border: "none",
          padding: 0,
          margin: 0,
          cursor: "pointer",
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 10,
          textAlign: "left",
          minWidth: 0,
        }}
      >
        <Checkbox
          checked={checked}
          color={row.riskChip.color}
          onChange={onToggle}
          testId={`checkbox-row-input-${row.rowKey}`}
          ariaLabel={`Select ${row.clientName}`}
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            data-testid={`text-row-name-${row.rowKey}`}
            style={{
              color: C.t1,
              fontSize: 13,
              fontWeight: 700,
              fontFamily: "var(--font-sans)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {row.clientName}
          </div>
          <div
            data-testid={`text-row-subline-${row.rowKey}`}
            style={{
              color: C.t4,
              fontSize: 11,
              marginTop: 2,
              fontFamily: "var(--font-sans)",
              lineHeight: 1.4,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {row.subline}
          </div>
        </div>
      </button>
      <span
        data-testid={`chip-row-risk-${row.rowKey}`}
        style={{
          background: tint(row.riskChip.color, 13),
          color: row.riskChip.color,
          padding: "3px 8px",
          borderRadius: 4,
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.16em",
          textTransform: "uppercase",
          fontFamily: "var(--font-sans)",
          whiteSpace: "nowrap",
        }}
      >
        {row.riskChip.label}
      </span>
      {hasQuickActions && onSnoozeOne &&
        quickBtn("Snooze 24h", "moon", `button-snooze-row-${row.rowKey}`, onSnoozeOne)}
      {hasQuickActions && onResolveOne &&
        quickBtn("Resolve alert", "check", `button-resolve-row-${row.rowKey}`, onResolveOne)}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenClient();
        }}
        data-testid={`button-open-client-${row.rowKey}`}
        aria-label={`Open ${row.clientName}`}
        style={{
          background: "transparent",
          border: `1px solid ${C.seam}`,
          borderRadius: 6,
          padding: "5px 6px",
          cursor: "pointer",
          color: C.t3,
          display: "inline-flex",
        }}
      >
        <Ic n="chevR" sz={12} col={C.t3} />
      </button>
    </div>
  );
}

function Checkbox({
  checked,
  partial,
  color,
  disabled,
  onChange,
  testId,
  ariaLabel,
}: {
  checked: boolean;
  partial?: boolean;
  color: string;
  disabled?: boolean;
  onChange: () => void;
  testId: string;
  ariaLabel: string;
}) {
  return (
    <span
      role="checkbox"
      aria-checked={partial ? "mixed" : checked}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel}
      tabIndex={disabled ? -1 : 0}
      onClick={(e) => {
        if (disabled) return;
        e.stopPropagation();
        onChange();
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onChange();
        }
      }}
      data-testid={testId}
      style={{
        width: 18,
        height: 18,
        borderRadius: 4,
        border: `1.5px solid ${checked || partial ? color : C.t5}`,
        background: checked ? color : partial ? tint(color, 24) : "transparent",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {checked && <Ic n="check" sz={11} col={C.ink} />}
      {partial && !checked && (
        <span style={{ width: 8, height: 2, background: color, borderRadius: 1 }} />
      )}
    </span>
  );
}

function ApprovalCard({
  s,
  onApprove,
  onSkip,
  onOpen,
  approving,
  skipping,
}: {
  s: ProgressionSuggestion;
  onApprove: () => void;
  onSkip: () => void;
  onOpen: () => void;
  approving: boolean;
  skipping: boolean;
}) {
  const accent = confidenceColor(s.confidence);
  const cardUnit = s.clientUnit === "kg" ? "kg" : "lb";
  return (
    <div
      data-testid={`card-approval-${s.id}`}
      style={{
        ...cardStyle,
        borderLeft: `3px solid ${accent}`,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <button
          type="button"
          onClick={onOpen}
          data-testid={`button-open-approval-${s.id}`}
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
            textAlign: "left",
            color: C.t1,
            fontSize: 13,
            fontWeight: 700,
            fontFamily: "var(--font-sans)",
            flex: 1,
            minWidth: 0,
          }}
        >
          <span
            data-testid={`text-approval-client-${s.id}`}
            style={{
              display: "block",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {s.clientName}
          </span>
          <span
            style={{
              display: "block",
              color: C.t3,
              fontSize: 11,
              fontWeight: 500,
              marginTop: 2,
            }}
          >
            {s.liftLabel}
          </span>
        </button>
        <div
          data-testid={`chip-confidence-${s.id}`}
          style={{
            background: tint(accent, 13),
            border: `1px solid ${tint(accent, 28)}`,
            borderRadius: 6,
            padding: "4px 8px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          <Num size={16} color={accent}>{s.confidence}</Num>
          <span
            style={{
              color: accent,
              fontSize: 8,
              fontWeight: 700,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
              marginTop: 1,
            }}
          >
            Confidence
          </span>
        </div>
      </div>

      {/* Weight pill */}
      <div
        data-testid={`pill-weight-${s.id}`}
        style={{
          display: "inline-flex",
          alignSelf: "flex-start",
          alignItems: "center",
          gap: 8,
          background: C.ink3,
          border: `1px solid ${C.seam}`,
          borderRadius: 999,
          padding: "5px 12px",
          fontFamily: "var(--font-sans)",
          fontSize: 12,
          fontWeight: 700,
          color: C.t1,
        }}
      >
        {/* Her unit: loads are stored in pounds (a kg athlete's card read "49.604 lb"). */}
        <span style={{ color: C.t3 }}>{s.currentWeight == null ? "—" : formatLoad(s.currentWeight, cardUnit)} {cardUnit}</span>
        <Ic n="arrow" sz={11} col={accent} />
        <span style={{ color: accent }}>{s.proposedWeight == null ? "—" : formatLoad(s.proposedWeight, cardUnit)} {cardUnit}</span>
        {s.proposedReps != null && (
          <span style={{ color: C.t4, fontWeight: 500 }}>· {s.proposedReps} reps</span>
        )}
      </div>

      {s.reasoning && (
        <div
          data-testid={`text-rpe-note-${s.id}`}
          style={{
            color: C.t4,
            fontSize: 11,
            fontStyle: "italic",
            fontFamily: "var(--font-sans)",
            lineHeight: 1.4,
          }}
        >
          {s.reasoning}
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          onClick={onApprove}
          disabled={approving}
          data-testid={`button-approve-${s.id}`}
          className="hover-elevate active-elevate-2"
          style={{
            ...ctaStyle,
            flex: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            opacity: approving ? 0.5 : 1,
          }}
        >
          <Ic n="check" sz={12} col={C.ink} /> Approve & Push
        </button>
        <button
          type="button"
          onClick={onSkip}
          disabled={skipping}
          data-testid={`button-skip-${s.id}`}
          style={{ ...ghostStyle, opacity: skipping ? 0.5 : 1 }}
        >
          Skip
        </button>
      </div>
    </div>
  );
}

function BulkActionBar({
  count,
  busy,
  onClear,
  onMessage,
  onSnooze,
  onResolve,
}: {
  count: number;
  busy: boolean;
  onClear: () => void;
  onMessage: () => void;
  onSnooze: () => void;
  onResolve: () => void;
}) {
  return (
    <div
      data-testid="bulk-action-bar"
      style={{
        position: "fixed",
        // Sits above the coach bottom nav (~64px tall) plus the iPhone home
        // indicator so the bar never overlaps the nav or the safe-area inset.
        bottom: "calc(76px + env(safe-area-inset-bottom, 0px))",
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        padding: "0 12px",
        zIndex: 60,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          pointerEvents: "auto",
          width: "100%",
          maxWidth: 406,
          background: tint(C.ink2, 96),
          backdropFilter: "blur(18px) saturate(180%)",
          border: `1px solid ${C.seam}`,
          borderRadius: 12,
          padding: "10px 12px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          boxShadow: `0 12px 32px ${tint("#000", 50)}`,
        }}
      >
        <button
          type="button"
          onClick={onClear}
          data-testid="button-bulk-clear"
          aria-label="Clear selection"
          style={{
            background: "transparent",
            border: "none",
            cursor: "pointer",
            color: C.t3,
            padding: 4,
            display: "inline-flex",
          }}
        >
          <Ic n="close" sz={14} col={C.t3} />
        </button>
        <span
          data-testid="text-bulk-count"
          style={{
            color: C.t1,
            fontSize: 12,
            fontWeight: 700,
            fontFamily: "var(--font-sans)",
            letterSpacing: "0.04em",
            marginRight: "auto",
          }}
        >
          {count} selected
        </span>
        <button
          type="button"
          onClick={onMessage}
          disabled={busy}
          data-testid="button-bulk-message"
          style={{ ...ghostStyle, padding: "7px 10px", opacity: busy ? 0.5 : 1 }}
        >
          <Ic n="menu" sz={11} col={C.t2} /> Message
        </button>
        <button
          type="button"
          onClick={onSnooze}
          disabled={busy}
          data-testid="button-bulk-snooze"
          style={{ ...ghostStyle, padding: "7px 10px", opacity: busy ? 0.5 : 1 }}
        >
          <Ic n="moon" sz={11} col={C.t2} /> Snooze
        </button>
        <button
          type="button"
          onClick={onResolve}
          disabled={busy}
          data-testid="button-bulk-resolve"
          style={{ ...ctaStyle, padding: "7px 12px", fontSize: 11, opacity: busy ? 0.5 : 1 }}
        >
          {busy ? <Dots size={4} color={C.ink} /> : "Resolve"}
        </button>
      </div>
    </div>
  );
}

