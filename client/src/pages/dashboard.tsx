/**
 * client/src/pages/dashboard.tsx
 *
 * Page: Dashboard. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useUnits } from "@/hooks/use-units";
import type { PublicUser } from "@shared/models/auth";
import type { UserSupplement, Exercise } from "@shared/schema";
import { PATHWAYS, type PathwayKey, ADAPTED_SESSION_LABELS, type AdaptedSessionType } from "@shared/pathways";
import { Silhouette, muscleToSilhouette } from "@/components/dashboard/silhouette";
import { Ring } from "@/components/dashboard/ring";
import { ExerciseSwapDialog } from "@/components/exercise-swap-dialog";
import { SubProgramCard } from "@/components/sub-program-card";
import { TrainingCalendarCard } from "@/components/dashboard/training-calendar-card";
// Task #270 — Cycle phase chip (renders only when athlete has opted in).
import { DashboardCyclePhaseChip } from "@/components/cycle-tracking-card";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

// Task #381 — Connected coaching team. Inline banner that surfaces the
// pending plan_proposals count on the home screen with a deep-link to
// the review page. Self-gates on the query result so it costs nothing
// when there's nothing to review.
/**
 * Task #396 — Dashboard top-insight card. Surfaces the highest-priority
 * unread inbox item (sorted by severity then recency) so athletes see the
 * most urgent AI nudge above the fold without leaving home. Self-hides when
 * the inbox is empty. Tapping opens the deep-link target and marks read.
 */
function TopInsightCard() {
  const [, navigateTo] = useLocation();
  const { data } = useQuery<{
    id: number; category: string; severity: string;
    headline: string; body: string; deepLink: string | null;
    createdAt: string | null;
  }[]>({
    queryKey: ["/api/inbox", "top"],
    queryFn: async () => {
      const r = await fetch("/api/inbox?unread=1&limit=10", { credentials: "include" });
      if (!r.ok) return [];
      return r.json();
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  // Tapping the card opens the deep link AND marks the notification read
  // (mirrors InboxPage behavior). Without this, the badge would stay lit
  // even after the athlete acted on the insight from Home.
  const markReadMut = useMutation({
    mutationFn: async (id: number) => apiRequest("POST", `/api/inbox/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/inbox"] });
      queryClient.invalidateQueries({ queryKey: ["/api/inbox/unread-count"] });
    },
  });
  // Pick the loudest unread insight: highest severity first, then most
  // recent createdAt as the tiebreaker. Explicit so it doesn't depend on
  // sort stability or the order the API returns rows in.
  const top = useMemo(() => {
    if (!data || data.length === 0) return null;
    const order: Record<string, number> = { high: 3, medium: 2, low: 1, info: 0 };
    return [...data].sort((a, b) => {
      const sev = (order[b.severity] ?? 0) - (order[a.severity] ?? 0);
      if (sev !== 0) return sev;
      const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bt - at;
    })[0];
  }, [data]);
  if (!top) return null;
  const accent =
    top.severity === "high" ? "#FF453A"
    : top.severity === "medium" ? "#FF9F0A"
    : "var(--volt)";
  const href = top.deepLink || "/inbox";
  const handleOpen = (e: MouseEvent) => {
    e.preventDefault();
    markReadMut.mutate(top.id);
    navigateTo(href);
  };
  return (
    <a
      href={href}
      onClick={handleOpen}
      data-testid="card-top-insight"
      style={{
        display: "flex",
        margin: "12px 16px 0",
        padding: "12px 14px",
        background: "linear-gradient(135deg, var(--ink-3) 0%, var(--ink) 100%)",
        border: `1px solid ${accent}44`,
        borderLeft: `3px solid ${accent}`,
        color: "#fff",
        gap: 12,
        alignItems: "center",
        textDecoration: "none",
        cursor: "pointer",
      }}
    >
      <div style={{
        width: 32, height: 32, borderRadius: "50%",
        background: `${accent}26`, flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 800, color: accent,
      }}>AI</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: accent }}>
          Top insight · {top.category}
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2, lineHeight: 1.3, color: "#fff" }} data-testid="text-top-insight-headline">
          {top.headline}
        </div>
        <div style={{ fontSize: 11, marginTop: 2, lineHeight: 1.4, color: "rgba(255,255,255,.7)", overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
          {top.body}
        </div>
      </div>
      <span style={{ fontSize: 11, fontWeight: 700, color: accent, letterSpacing: 1, textTransform: "uppercase" }}>
        Open →
      </span>
    </a>
  );
}

// Unified Daily Synthesis — the cross-domain "Today's Plan" card. Fuses
// readiness + energy availability + pain + sleep + cycle + circadian into one
// compound recommendation (train / eat / recover / hydrate). This is the
// "everything is connected" surface: instead of five separate cards the
// athlete reads one fused plan. Self-hides on error / before first compute.
type SynthesisResp = {
  date: string;
  headline: string;
  priority: "normal" | "elevated" | "high";
  training: { directive: string; loadPct: number; note: string };
  nutrition: { kcalDelta: number; note: string };
  recovery: { modalities: string[]; note: string; session?: Array<{ modality: string; label: string; durationMin: number; how: string }> };
  hydration: { note: string };
  flags: string[];
  drivers: string[];
};

function MODALITY_LABEL(id: string): string {
  return id.replace(/_/g, " ");
}

function DailySynthesisCard() {
  const [open, setOpen] = useState(false);
  const { data } = useQuery<SynthesisResp>({
    queryKey: ["/api/daily-synthesis"],
    refetchOnWindowFocus: false,
  });
  if (!data || !data.headline) return null;

  const accent =
    data.priority === "high" ? V.red
    : data.priority === "elevated" ? V.orange
    : V.volt;

  const trainLabel = ((): string => {
    const d = data.training.directive;
    if (d === "rest") return "Rest";
    if (d === "deload") return `Deload · ${data.training.loadPct}%`;
    if (d === "reduce") return `Train · ${data.training.loadPct}%`;
    return "Train · full";
  })();
  const eatLabel = data.nutrition.kcalDelta > 0
    ? `Eat · +${data.nutrition.kcalDelta} kcal`
    : data.nutrition.kcalDelta < 0
      ? `Eat · ${data.nutrition.kcalDelta} kcal`
      : "Eat · on target";
  const recoverLabel = data.recovery.modalities.length
    ? `Recover · ${data.recovery.modalities.slice(0, 2).map(MODALITY_LABEL).join(", ")}`
    : "Recover · standard";

  const Tile = ({ label }: { label: string }) => (
    <div style={{
      flex: "1 1 0", minWidth: 0, padding: "7px 9px", borderRadius: 8,
      background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.07)",
      fontSize: 11, fontWeight: 700, color: V.white, whiteSpace: "nowrap",
      overflow: "hidden", textOverflow: "ellipsis",
    }}>{label}</div>
  );

  return (
    <div
      data-testid="card-daily-synthesis"
      onClick={() => setOpen(o => !o)}
      style={{
        margin: "12px 16px 0", padding: "13px 15px", cursor: "pointer",
        background: "linear-gradient(135deg, color-mix(in srgb, var(--volt) 6%, var(--ink)) 0%, var(--ink) 100%)",
        border: `1px solid ${accent}55`, borderLeft: `3px solid ${accent}`,
        borderRadius: 10, color: V.white,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: accent }}>
          Today's Plan
        </span>
        {data.priority !== "normal" && (
          <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: accent, border: `1px solid ${accent}66`, borderRadius: 999, padding: "1px 6px" }}>
            {data.priority}
          </span>
        )}
        <span style={{ marginLeft: "auto", fontSize: 11, color: V.muted }}>{open ? "▲" : "▼"}</span>
      </div>
      <div data-testid="text-synthesis-headline" style={{ fontSize: 14, fontWeight: 800, marginTop: 5, lineHeight: 1.3 }}>
        {data.headline}
      </div>
      <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
        <Tile label={trainLabel} />
        <Tile label={eatLabel} />
        <Tile label={recoverLabel} />
      </div>
      {data.flags.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 9 }}>
          {data.flags.map((f, i) => (
            <span key={i} style={{ fontSize: 10, fontWeight: 700, color: accent, background: `${accent}1a`, border: `1px solid ${accent}40`, borderRadius: 999, padding: "2px 8px" }}>
              {f}
            </span>
          ))}
        </div>
      )}
      {open && (
        <div style={{ marginTop: 11, display: "grid", gap: 8 }}>
          {[
            { k: "Train", v: data.training.note },
            { k: "Eat", v: data.nutrition.note },
            { k: "Recover", v: data.recovery.note },
            { k: "Hydrate", v: data.hydration.note },
          ].map((row) => (
            <div key={row.k} style={{ fontSize: 12, lineHeight: 1.45, color: "rgba(255,255,255,.82)" }}>
              <span style={{ fontWeight: 800, color: V.white }}>{row.k}: </span>{row.v}
            </div>
          ))}
          {/* Auto-prescribed recovery session (interconnection #7) — concrete
              to-dos generated when readiness warrants active recovery. */}
          {data.recovery.session && data.recovery.session.length > 0 && (
            <div data-testid="synthesis-recovery-session" style={{ marginTop: 4, paddingTop: 8, borderTop: "1px solid rgba(255,255,255,.12)", display: "grid", gap: 6 }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: "rgba(255,255,255,.6)" }}>Today's recovery session</div>
              {data.recovery.session.map((item) => (
                <div key={item.modality} style={{ fontSize: 12, lineHeight: 1.4, color: "rgba(255,255,255,.82)" }}>
                  <span style={{ fontWeight: 800, color: V.white }}>{item.label}{item.durationMin > 0 ? ` · ${item.durationMin} min` : ""}: </span>{item.how}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Task #405 — Closest-to-completion goal surfaced on the home dashboard.
// Self-hides when the athlete has no active goals so first-run users see
// nothing extra. Tapping opens /goals.
function ClosestGoalCard() {
  const { data } = useQuery<{
    goal: { id: number; title: string; metricKey: string; targetValue: number; status: string };
    currentValue: number | null;
    percent: number;
    daysRemaining: number;
    nextMilestoneIdx: number | null;
    milestones: Array<{ id: number; idx: number; label: string; hitAt: string | null }>;
  } | null>({
    queryKey: ["/api/goals/closest"],
    refetchOnWindowFocus: false,
  });
  if (!data || !data.goal) return null;
  const pctInt = Math.round(data.percent * 100);
  const accent = pctInt >= 75 ? V.volt : "#0A84FF";
  const next = data.milestones.find(m => !m.hitAt);
  return (
    <Link
      href="/goals"
      data-testid="card-closest-goal"
      style={{
        display: "block",
        margin: "12px 16px 0",
        padding: "12px 14px",
        background: "linear-gradient(135deg, var(--ink-3) 0%, var(--ink) 100%)",
        border: `1px solid ${accent}44`,
        borderLeft: `3px solid ${accent}`,
        color: V.white,
        textDecoration: "none",
        borderRadius: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          background: `${accent}22`, flexShrink: 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 11, fontWeight: 800, color: accent,
        }}>{pctInt}%</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: accent }}>
            Closest goal
          </div>
          <div data-testid="text-closest-goal-title" style={{ fontSize: 13, fontWeight: 700, marginTop: 2, lineHeight: 1.3 }}>
            {data.goal.title}
          </div>
          {next && (
            <div style={{ fontSize: 11, marginTop: 2, color: "rgba(255,255,255,.7)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              Next: {next.label}
            </div>
          )}
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, color: accent, letterSpacing: 1, textTransform: "uppercase" }}>
          Open →
        </span>
      </div>
      <div style={{ marginTop: 8, height: 6, background: "var(--ink-5)", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${pctInt}%`, height: "100%", background: accent, transition: "width .3s" }} />
      </div>
    </Link>
  );
}

function ProposedUpdatesBanner() {
  const { data } = useQuery<{ id: number }[]>({
    queryKey: ["/api/proposals"],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  if (!data || data.length === 0) return null;
  return (
    <Link
      href="/proposed-updates"
      data-testid="banner-proposed-updates"
      style={{
        display: "flex",
        margin: "12px 16px 0",
        padding: "12px 14px",
        background: "linear-gradient(135deg, color-mix(in srgb, var(--volt) 8%, var(--ink)) 0%, color-mix(in srgb, var(--volt) 4%, var(--ink)) 100%)",
        border: "1px solid #C8FF0044",
        borderLeft: "3px solid #C8FF00",
        color: "#fff",
        gap: 12,
        alignItems: "center",
        textDecoration: "none",
      }}
    >
      <div style={{
        width: 32, height: 32, borderRadius: "50%",
        background: "color-mix(in srgb, var(--volt) 15%, transparent)", flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16,
      }}>✦</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: "#C8FF00" }}>
          {data.length} Proposed update{data.length === 1 ? "" : "s"}
        </div>
        <div style={{ fontSize: 12, marginTop: 2, lineHeight: 1.4, color: "rgba(255,255,255,.85)" }}>
          Your coaching team recomputed your plan from your latest numbers.
        </div>
      </div>
      <span style={{ fontSize: 11, fontWeight: 700, color: "#C8FF00", letterSpacing: 1, textTransform: "uppercase" }}>
        Review →
      </span>
    </Link>
  );
}

const V = {
  volt: "var(--volt)",
  bg: "var(--ink)",
  card: "var(--ink-3)",
  border: "var(--seam)",
  white: "var(--t1)",
  muted: "var(--t4)",
  dim: "var(--t5)",
  red: "#FF453A",
  orange: "#FF9F0A",
  blue: "#0A84FF",
  green: "#30D158",
  display: "var(--font-display)",
  sans: "var(--font-sans)",
};

type DashboardResp = {
  activeProgram: { id: number; currentWeek: number; currentDay: number; programId: number } | null;
  program: { name: string; daysPerWeek: number; type?: string; totalWeeks?: number } | null;
  todayExercises: { id: number; exerciseId: number; originalExerciseId?: number; isSwapped?: boolean; name: string; muscleGroup: string; sets: number; reps: string }[];
  recentWorkouts: { id: number; completedAt: string | null; duration: number | null; dayLabel: string; volume: number; totalReps: number; totalSets: number }[];
  weekdayCountsAllTime?: number[];
  completedThisWeek?: number[];
};
type AdherenceResp = { currentStreak: number; longestStreak: number; totalWorkouts: number; completionRate: number };
type RecoveryResp = {
  readinessScore: number | null;
  recommendation: string | null;
  factors: { sleep: { value: number | null; score: number }; stress: { value: number | null; score: number } } | null;
};
type ProfileResp = {
  name: string | null;
  recommendedProteinG: number | null;
  pathway: PathwayKey | null;
} | null;
type CheckInTodayResp = {
  adaptedSessionType: AdaptedSessionType | null;
  adaptationReason: string | null;
} | null;
type NutritionLog = { proteinG: number | null };
// Task #277 — Rehab pathway response shapes (mirror server/rehab-progression.ts).
type RehabDecisionResp = {
  pathway: string | null;
  isRehab: boolean;
  decision: {
    decision: "advance" | "hold" | "regress";
    loadChangePct: number;
    restDays: number;
    reasoning: string;
    basedOn: { checkinId: number; workoutLogId: number | null; painLevel: number; painDuringSession: boolean; recordedAt: string | null } | null;
  };
  pendingPrompt: { workoutLogId: number; completedAt: string } | null;
};
type AclGateMetric = { value: number | null; threshold: number; pass: boolean; recordedAt: string | null; unit: "%"; label: string };
type AclGateResp = {
  gate: {
    enabled: boolean;
    unlocked: boolean;
    lsi: AclGateMetric;
    hq: AclGateMetric;
    checklist: string[];
    hqRiskNote: string;
    hqRiskMultiplier: number;
  };
  tests: Array<{ id: number; lsiPercent: number | null; hqRatioPercent: number | null; recordedAt: string }>;
};
type Biometric = { recordedDate: string; hrvMs: number | null; sleepHours: number | null };
// Task #278 — Wedding Prep date-anchored peaking timeline. Returned by
// GET /api/wedding-prep/timeline; null whenever the athlete isn't on the
// Wedding pathway or hasn't entered an event date.
type WeddingPrepTimelineResp = {
  eventDate: string;
  block: "Accumulation" | "Intensification" | "Realization" | "Transition";
  daysToEvent: number;
  weeksToEvent: number;
  isPeakWeek: boolean;
  isPostEvent: boolean;
  needsReonboard: boolean;
  volumeMultiplier: number;
  intensityMultiplier: number;
  pruneAccessories: boolean;
  blockSummary: string;
  nextWeekChange: string;
} | null;

const todayISO = () => new Date().toISOString().slice(0, 10);

// ── Helpers ─────────────────────────────────────────────────────────
function parseRepsHigh(reps: string): number {
  // "8-10" → 10, "max" → 10, "6" → 6
  const m = reps?.match(/(\d+)\s*-\s*(\d+)/);
  if (m) return parseInt(m[2], 10);
  const single = reps?.match(/\d+/);
  if (single) return parseInt(single[0], 10);
  return 10;
}

// ── Icons ───────────────────────────────────────────────────────────
const Ico = ({ d, size = 22, color = V.muted, sw = 1.8 }: { d: string; size?: number; color?: string; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const I = {
  swap: "M7 16V4m0 0L3 8m4-4l4 4 M17 8v12m0 0l4-4m-4 4l-4-4",
  bolt: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
};

function Skeleton({
  h,
  w,
  mb = 0,
}: {
  h: number;
  w?: number | string;
  mb?: number;
}) {
  return (
    <div
      aria-hidden
      style={{
        height: h,
        width: w ?? "100%",
        marginBottom: mb,
        borderRadius: 12,
        background: `linear-gradient(90deg, ${V.card} 0%, var(--ink-5) 50%, ${V.card} 100%)`,
        backgroundSize: "200% 100%",
        animation: "voltShimmer 1.4s ease-in-out infinite",
      }}
    />
  );
}

// Task #398 — Compact "last night" sleep widget for the home dashboard.
// Renders only when there's a sleep_log to show. Tapping it opens the
// full Sleep Optimization Hub at /sleep.
function SleepLastNightWidget() {
  const q = useQuery<{ latest: { date: string; score: number | null; durationHours: number | null; hrvMs: number | null; source: string } | null }>({
    queryKey: ["/api/sleep/summary"],
    refetchOnWindowFocus: false,
  });
  const latest = q.data?.latest;
  if (!latest || (latest.score == null && latest.durationHours == null)) return null;
  const score = latest.score ?? 0;
  const color = score >= 80 ? "#10b981" : score >= 60 ? "#a3e635" : score >= 40 ? "#f59e0b" : "#ef4444";
  return (
    <Link
      href="/sleep"
      data-testid="widget-sleep-last-night"
      style={{
        display: "flex", alignItems: "center", gap: 12,
        margin: "12px 16px 0", padding: "12px 14px",
        background: "linear-gradient(135deg, color-mix(in srgb, #0A84FF 12%, var(--ink)) 0%, var(--ink) 100%)",
        border: "1px solid rgba(56,139,253,.25)",
        borderLeft: "3px solid #388bfd",
        textDecoration: "none", color: V.white,
      }}
    >
      <div style={{
        width: 42, height: 42, borderRadius: 21,
        background: "rgba(56,139,253,.12)",
        border: `2px solid ${color}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
      }}>
        <span data-testid="text-widget-sleep-score" style={{
          fontFamily: "var(--font-display)", fontWeight: 700,
          fontSize: 16, color, lineHeight: 1,
        }}>{latest.score ?? "—"}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: 9, fontWeight: 800, letterSpacing: 1.5,
          textTransform: "uppercase", color: "#388bfd",
        }}>Last night</div>
        <div data-testid="text-widget-sleep-duration" style={{
          fontFamily: "var(--font-display)", fontWeight: 700,
          fontSize: 18, marginTop: 2, color: V.white,
        }}>
          {latest.durationHours != null ? `${latest.durationHours.toFixed(1)}h sleep` : "Sleep logged"}
          {latest.hrvMs != null && (
            <span style={{ fontSize: 12, color: V.muted, fontWeight: 500, marginLeft: 8 }}>
              · {Math.round(latest.hrvMs)} ms HRV
            </span>
          )}
        </div>
      </div>
      <div style={{
        fontSize: 10, fontWeight: 800, letterSpacing: 1, color: "#388bfd",
      }}>OPEN ›</div>
    </Link>
  );
}

// Task #414 — Shift-work / Circadian dashboard tile. Athletes use this to
// (a) toggle "On Shift" instantly, (b) log irregular sleep blocks, and
// (c) flag long-haul travel. The tile self-hides for athletes who have
// no default shift schedule AND no active shift state, so non-shift
// athletes see nothing extra in their feed.
function ShiftStatusCard() {
  const { toast } = useToast();
  const q = useQuery<{
    defaultShiftSchedule: { type: string; pattern?: string | null } | null;
    currentShiftType: string | null;
    currentShiftStartedAt: string | null;
    currentShiftEndsAt: string | null;
    lastLongHaulTravelAt: string | null;
    disruption: { severity: "none" | "mild" | "severe"; reasons: string[]; axialSwap: boolean };
  }>({ queryKey: ["/api/shift/status"] });
  const [sleepStart, setSleepStart] = useState("");
  const [sleepEnd, setSleepEnd] = useState("");
  const onShift = !!q.data?.currentShiftType || !!q.data?.currentShiftStartedAt;
  const sev = q.data?.disruption?.severity ?? "none";
  const accent = sev === "severe" ? "#ef4444" : sev === "mild" ? "#f59e0b" : "#a3e635";
  const toggle = useMutation({
    mutationFn: (on: boolean) => apiRequest("POST", "/api/shift/toggle", { on }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shift/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/check-in/today"] });
    },
    onError: (e: any) => toast({ title: "Couldn't update shift", description: e?.message, variant: "destructive" }),
  });
  const logSleep = useMutation({
    mutationFn: () => apiRequest("POST", "/api/shift/sleep-block", {
      startAt: new Date(sleepStart).toISOString(),
      endAt: new Date(sleepEnd).toISOString(),
    }),
    onSuccess: () => {
      setSleepStart(""); setSleepEnd("");
      queryClient.invalidateQueries({ queryKey: ["/api/shift/status"] });
      toast({ title: "Sleep block logged" });
    },
    onError: (e: any) => toast({ title: "Couldn't log sleep", description: e?.message, variant: "destructive" }),
  });
  const flagTravel = useMutation({
    mutationFn: (crossed: boolean) => apiRequest("POST", "/api/shift/travel", { crossedTimezones: crossed }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shift/status"] });
      toast({ title: "Travel status updated" });
    },
  });
  if (!q.data) return null;
  // Hide for non-shift athletes: no saved schedule, no active shift, no
  // current disruption signals — keeps the dashboard quiet for users this
  // modulator doesn't apply to.
  if (!q.data.defaultShiftSchedule && !onShift && sev === "none") return null;
  return (
    <div
      data-testid="card-shift-status"
      style={{
        margin: "12px 20px 0",
        background: "rgba(0,0,0,.55)",
        border: `1px solid ${V.border}`,
        borderLeft: `2px solid ${accent}`,
        borderRadius: 12,
        padding: "12px 14px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: V.display, fontSize: 14, color: accent, letterSpacing: 1.2, textTransform: "uppercase" }}>
          Shift / Circadian
        </span>
        {sev !== "none" && (
          <span data-testid="badge-shift-severity" style={{
            background: `${accent}1f`, color: accent, borderRadius: 4,
            padding: "2px 6px", fontSize: 9, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
          }}>{sev}</span>
        )}
        <button
          type="button"
          data-testid="button-shift-toggle"
          onClick={() => toggle.mutate(!onShift)}
          disabled={toggle.isPending}
          style={{
            marginLeft: "auto",
            background: onShift ? accent : "transparent",
            color: onShift ? "#000" : accent,
            border: `1px solid ${accent}`,
            fontSize: 10, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
            padding: "6px 10px", borderRadius: 8, cursor: "pointer",
          }}
        >
          {onShift ? "On Shift" : "Tap if On Shift"}
        </button>
      </div>
      {q.data.disruption.reasons.length > 0 && (
        <div data-testid="text-shift-reasons" style={{ color: "#aaa", fontSize: 11.5, marginTop: 6, lineHeight: 1.4 }}>
          {q.data.disruption.reasons.join(" ")}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <input
          type="datetime-local"
          value={sleepStart}
          onChange={e => setSleepStart(e.target.value)}
          data-testid="input-shift-sleep-start"
          style={{ background: "rgba(255,255,255,.06)", color: V.white, border: `1px solid ${V.border}`, padding: "4px 6px", fontSize: 11, borderRadius: 6 }}
        />
        <input
          type="datetime-local"
          value={sleepEnd}
          onChange={e => setSleepEnd(e.target.value)}
          data-testid="input-shift-sleep-end"
          style={{ background: "rgba(255,255,255,.06)", color: V.white, border: `1px solid ${V.border}`, padding: "4px 6px", fontSize: 11, borderRadius: 6 }}
        />
        <button
          type="button"
          data-testid="button-shift-log-sleep"
          disabled={!sleepStart || !sleepEnd || logSleep.isPending}
          onClick={() => logSleep.mutate()}
          style={{
            background: "transparent", color: accent, border: `1px solid ${accent}55`,
            fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
            padding: "4px 10px", borderRadius: 6, cursor: "pointer",
          }}
        >
          Log Sleep Block
        </button>
        <button
          type="button"
          data-testid="button-shift-travel"
          onClick={() => flagTravel.mutate(!q.data.lastLongHaulTravelAt)}
          style={{
            background: "transparent",
            color: q.data.lastLongHaulTravelAt ? accent : V.muted,
            border: `1px solid ${q.data.lastLongHaulTravelAt ? accent : V.border}`,
            fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
            padding: "4px 10px", borderRadius: 6, cursor: "pointer",
          }}
        >
          {q.data.lastLongHaulTravelAt ? "Long-Haul ✓" : "Long-Haul Travel"}
        </button>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth() as { user: PublicUser | null | undefined };
  const { timeFormat } = useUnits();

  const dashboardQ = useQuery<DashboardResp>({ queryKey: ["/api/dashboard"] });
  const { data: dashboard } = dashboardQ;
  const { data: adherence } = useQuery<AdherenceResp>({ queryKey: ["/api/adherence"] });
  // Task #412 — Ghost Mode resolutions for the trailing window. Drives
  // the "Counted via wearable" badge in the streak card panel so the
  // athlete sees why their streak survived a day without a logged lift.
  const { data: ghostMode } = useQuery<{
    resolutions: Array<{ id: number; resolutionDate: string; status: string; coachOverridden: boolean; evidence: any }>;
    latest: { resolutionDate: string; evidence: any } | null;
  }>({ queryKey: ["/api/ghost-mode/recent"] });
  const { data: recovery } = useQuery<RecoveryResp>({ queryKey: ["/api/recovery-status"] });
  const profileQ = useQuery<ProfileResp>({ queryKey: ["/api/profile"] });
  const { data: profile } = profileQ;
  const { data: biometrics } = useQuery<Biometric[]>({ queryKey: ["/api/biometrics/me"] });
  const { data: nutritionLogs } = useQuery<NutritionLog[]>({
    queryKey: ["/api/nutrition-logs", { date: todayISO() }],
    queryFn: async () => {
      const r = await fetch(`/api/nutrition-logs?date=${todayISO()}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed nutrition fetch");
      return r.json();
    },
  });
  const { data: supplements } = useQuery<(UserSupplement & { takenToday: boolean })[]>({
    queryKey: ["/api/supplements"],
  });
  // Library of all exercises — needed by the swap dialog so athletes can pick a
  // replacement directly from the home card without leaving the screen.
  const { data: exercisesLib } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  // Today's adaptive check-in result — surfaces the pathway-aware adaptation
  // reason in the dashboard pathway band so athletes see what their pathway
  // changed about today's session at a glance.
  const { data: todayCheckIn } = useQuery<CheckInTodayResp>({ queryKey: ["/api/check-in/today"] });
  // Task #278 — Wedding Prep timeline. Self-gating: server returns null
  // for any athlete not on the wedding pathway or without an event date,
  // so the countdown card renders only when wp is non-null.
  const weddingPrepQ = useQuery<WeddingPrepTimelineResp>({
    queryKey: ["/api/wedding-prep/timeline"],
  });

  // ── Task #277 — Rehab pathway: 24-h pain rule + ACL gate ────────
  // These two queries power the rehab cards (pain prompt, next-session
  // decision, ACL unlock checklist). Cards self-gate to render only
  // when pathway === 'rehab' or aclProtocol is on, so non-rehab
  // athletes see nothing extra in their feed.
  const rehabDecisionQ = useQuery<RehabDecisionResp>({
    queryKey: ["/api/rehab/next-session-decision"],
  });
  const aclGateQ = useQuery<AclGateResp>({
    queryKey: ["/api/rehab/acl-gate"],
  });
  // Task #269 — Postpartum DRA athlete view. The endpoint short-circuits
  // and returns `enrolled: false` for non-DRA pathways, so this query
  // costs ~nothing for the 95% of athletes who aren't postpartum.
  const draPhaseAthleteQ = useQuery<{
    enrolled: boolean;
    draPhase: number | null;
    label: string | null;
    entryGoal: string | null;
    allowedFamilies: string[];
    avoidFamilies: string[];
  }>({
    queryKey: ["/api/rehab/dra-phase"],
  });

  // Task #279 — Postpartum core-block lock state. Returns weeks PP +
  // allowed drills + explainer; when there's no postpartum start date the
  // server returns `locked: false` with a prompt-style explainer so this
  // query is cheap to call for every athlete (we only render when locked).
  const coreBlockQ = useQuery<{
    weeksPostpartum: number | null;
    locked: boolean;
    allowedDrills: string[];
    explainer: string;
    monthsPostpartum: number | null;
    postpartumStartDate: string | null;
    isBreastfeeding: boolean | null;
  }>({
    queryKey: ["/api/postpartum/core-block"],
  });
  const [painLevelInput, setPainLevelInput] = useState<number>(0);
  const [painDuringInput, setPainDuringInput] = useState<boolean>(false);
  const submitPain = useMutation({
    mutationFn: async (body: { workoutLogId: number; painLevel: number; painDuringSession: boolean }) => {
      return await apiRequest("POST", "/api/rehab/pain-checkin", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/rehab/next-session-decision"] });
      queryClient.invalidateQueries({ queryKey: ["/api/rehab/pain-checkins"] });
      toast({ title: "Pain check-in saved", description: "Next session updated." });
    },
    onError: (e: any) => {
      toast({ title: "Could not save check-in", description: e?.message || "Please try again.", variant: "destructive" });
    },
  });

  // Surface a medical-clearance banner whenever the athlete has completed a
  // PAR-Q+ that flagged risk and a coach hasn't yet acknowledged it. Sits at
  // the very top of the home feed because pathway changes shouldn't run
  // until clearance is on file. Once a coach records clearance we flip the
  // same slot to a green confirmation that the athlete can dismiss locally
  // (per-clearance event keyed on `acknowledgedAt`) so the same coach action
  // doesn't keep bothering them after they've seen it.
  // Poll while an unresolved PAR-Q+ disqualifier is sitting on the row so that
  // when the coach records clearance the banner flips from red to green
  // without requiring the athlete to refresh. We only poll while pending —
  // once cleared (or no disqualifier) the query falls back to the global
  // staleTime: Infinity so we don't keep hammering the API. We also enable
  // refetchOnWindowFocus so the moment the athlete tabs back to the app the
  // state is reconciled.
  const assessmentsQuery = useQuery<Array<{
    assessmentType: string; hasDisqualifier: boolean; acknowledgedByCoach: boolean;
    acknowledgedAt: string | null; clearanceNote: string | null;
  }>>({
    queryKey: ["/api/assessments"],
    refetchOnWindowFocus: true,
    refetchInterval: (query) => {
      const rows = query.state.data ?? [];
      const parq = rows.find((a) => a.assessmentType === "parq_plus");
      return parq && parq.hasDisqualifier && !parq.acknowledgedByCoach ? 15_000 : false;
    },
  });
  const assessmentsList = assessmentsQuery.data;
  const parqRow = (assessmentsList ?? []).find((a) => a.assessmentType === "parq_plus");
  const showMedicalBanner = !!(parqRow?.hasDisqualifier && !parqRow?.acknowledgedByCoach);

  // Wearables backfill banner — Task #262 part (c). Tells the athlete that we
  // are pulling their last 7 days from a freshly-connected device so they
  // know their charts will populate shortly and aren't broken.
  // Task #299 — state-machine snapshot. Drives the Active block chip and
  // the Forced Rest banner above the pathway band. Tolerant of nulls so
  // brand-new accounts (no engine evaluation yet) render the existing
  // pathway band unchanged.
  const { data: stateMachine } = useQuery<{
    experienceTier: "novice" | "intermediate" | "advanced" | null;
    activeSubProgramKey: string | null;
    activeSubProgramLabel: string | null;
    // Task #300 — rich UI metadata embedded in /me response.
    activeSubProgramRationale: string | null;
    activeSubProgramLockedExercises: string[];
    activeSubProgramIntensityBand: string | null;
    activeSubProgramVolumeBand: string | null;
    activeSubProgramGates: string[];
    activeSubProgramTags: string[];
    subProgramStartedAt: string | null;
    subProgramTrigger: string | null;
    coachOverrideSubProgramKey: string | null;
    coachBlockedTransitions: boolean;
    forcedRestUntil: string | null;
  }>({ queryKey: ["/api/state-machine/me"] });

  const { data: wearablesData } = useQuery<{ providers: Array<{
    id: string; label: string; deviceLabel: string | null;
    backfillStatus: "running" | "complete" | "failed" | null;
  }> }>({ queryKey: ["/api/wearables/connections"] });
  const backfillingProviders = (wearablesData?.providers ?? []).filter(
    (p) => p.backfillStatus === "running",
  );
  const showBackfillBanner = backfillingProviders.length > 0;

  // Per-clearance dismiss key. Using the acknowledgedAt timestamp means a
  // *new* clearance event (e.g. athlete re-submitted PAR-Q+ and was cleared
  // again) shows the banner again, while the previously dismissed one stays
  // dismissed across reloads.
  const clearedDismissKey = parqRow?.acknowledgedAt
    ? `parq_cleared_dismissed:${parqRow.acknowledgedAt}`
    : null;
  const [clearedDismissed, setClearedDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined" || !clearedDismissKey) return false;
    return window.localStorage.getItem(clearedDismissKey) === "1";
  });
  // Re-sync local dismissal when the clearance event changes (e.g. athlete
  // re-submitted PAR-Q+ and a coach re-acknowledged a brand new event).
  useEffect(() => {
    if (typeof window === "undefined" || !clearedDismissKey) {
      setClearedDismissed(false);
      return;
    }
    setClearedDismissed(window.localStorage.getItem(clearedDismissKey) === "1");
  }, [clearedDismissKey]);
  const showClearedBanner = !!(
    parqRow?.hasDisqualifier &&
    parqRow?.acknowledgedByCoach &&
    parqRow?.acknowledgedAt &&
    !clearedDismissed
  );
  const dismissClearedBanner = () => {
    if (typeof window !== "undefined" && clearedDismissKey) {
      window.localStorage.setItem(clearedDismissKey, "1");
    }
    setClearedDismissed(true);
  };
  const { toast } = useToast();
  const userProgramId = dashboardQ.data?.activeProgram?.id ?? null;
  const logSupplementMutation = useMutation({
    mutationFn: async (supplementId: number) => {
      const res = await apiRequest("POST", `/api/supplements/${supplementId}/log`, {});
      return (await res.json()) as { logged: boolean; alreadyLogged?: boolean; message?: string };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
      if (data.alreadyLogged) {
        // Surface the already-logged case as an inline toast — same plumbing
        // as swap/revert below — instead of leaving a persistent error string
        // wedged under the Today's Stack card.
        toast({ title: "Already logged today", description: "This supplement is already in your log for today." });
      } else {
        toast({ title: "Logged" });
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "Could not log supplement";
      toast({ title: "Could not log supplement", description: msg, variant: "destructive" });
    },
  });

  const swapMutation = useMutation({
    mutationFn: async (vars: {
      programExerciseId: number;
      originalExerciseId: number;
      replacementExerciseId: number;
      reason?: string;
    }) => {
      if (!userProgramId) throw new Error("No active program");
      return apiRequest("POST", `/api/user-programs/${userProgramId}/swaps`, vars);
    },
    onSuccess: () => {
      // In-place refresh of the home preview + customize-plan + active program
      // swap history so all surfaces reflect the new lift immediately.
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      if (userProgramId) {
        queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
      }
      toast({ title: "Exercise swapped", description: "Your next session preview is updated." });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Could not swap exercise";
      toast({ title: "Swap failed", description: msg, variant: "destructive" });
    },
  });

  // Revert mutation — clears the swap for a single program exercise so the
  // home preview falls back to the program-default lift. Driven by tapping
  // the "Swapped" badge directly (one-tap revert).
  const revertSwapMutation = useMutation({
    mutationFn: async (vars: { programExerciseId: number; originalName: string }) => {
      if (!userProgramId) throw new Error("No active program");
      return apiRequest(
        "DELETE",
        `/api/user-programs/${userProgramId}/swaps/${vars.programExerciseId}`,
      );
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      if (userProgramId) {
        queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
      }
      toast({ title: `Reverted to ${vars.originalName}` });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Could not revert swap";
      toast({ title: "Revert failed", description: msg, variant: "destructive" });
    },
  });

  // ── Derived values ───────────────────────────────────────────────
  // Derive a friendly first name with progressive fallbacks: profile name →
  // auth firstName → email local-part (sans dots/digits, title-cased) → "there".
  // The literal "Athlete" was a placeholder that read as cold and impersonal
  // when an account didn't have a profile name yet.
  const firstName = useMemo(() => {
    const fromProfile = profile?.name?.trim().split(/\s+/)[0];
    if (fromProfile) return fromProfile;
    if (user?.firstName) return user.firstName;
    const email = user?.email;
    if (email && typeof email === "string") {
      const local = email.split("@")[0] || "";
      const cleaned = local.replace(/[._\d]+/g, " ").trim().split(/\s+/)[0];
      if (cleaned) return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
    }
    return "there";
  }, [profile?.name, user?.firstName, user?.email]);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  const dateLabel = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  const readiness = recovery?.readinessScore ?? null;
  const sleepHours = recovery?.factors?.sleep?.value
    ?? (biometrics || []).find(b => b.sleepHours != null)?.sleepHours ?? null;
  const hrvMs = (biometrics || []).find(b => b.hrvMs != null)?.hrvMs ?? null;

  const recoveryColor = readiness == null
    ? V.muted
    : readiness < 40 ? V.red : readiness < 65 ? V.orange : V.green;
  const recoveryLabel = readiness == null
    ? "—"
    : readiness < 40 ? "Low" : readiness < 65 ? "Moderate" : "Optimal";

  const program = dashboard?.program || null;
  const activeProgram = dashboard?.activeProgram || null;
  const todayExercises = dashboard?.todayExercises || [];
  const hasProgram = !!activeProgram;
  const hasWorkoutToday = todayExercises.length > 0;

  // Task #357 — Resume CTA. Polled lightly (no window-focus refetch noise)
  // so the dashboard reflects an unfinished session whether the athlete
  // bounces back here from /workout or from a different tab. Truthy result
  // flips the START label to RESUME.
  const { data: inProgressLog } = useQuery<{ id: number } | null>({
    queryKey: ["/api/workout-logs/in-progress"],
    refetchOnWindowFocus: false,
  });
  const hasInProgressWorkout = !!inProgressLog;

  // Two-line program title — split on space closest to middle if it fits.
  const programTitle = useMemo(() => {
    if (!program?.name) return ["BUILD", "YOUR PLAN"];
    const upper = program.name.toUpperCase();
    if (upper.length <= 8) return [upper, ""];
    const mid = Math.floor(upper.length / 2);
    let split = upper.indexOf(" ", mid);
    if (split === -1) split = upper.lastIndexOf(" ", mid);
    if (split === -1) return [upper, ""];
    return [upper.slice(0, split).trim(), upper.slice(split + 1).trim()];
  }, [program?.name]);

  // Hero stats from today's exercises (estimated duration & calories).
  // Compounds (large muscle groups) take longer per set and burn more
  // calories per minute than isolation work. Cardio/conditioning is a
  // separate bucket because the time/calorie profile is unrelated to set
  // count. Numbers below are intentionally conservative reference values
  // that match common training-load tables — better than the previous
  // flat 3 min/set & 7 cal/min that under-counted leg/back days and
  // over-counted arm/calf days.
  const totalSets = todayExercises.reduce((sum, e) => sum + (e.sets || 0), 0);
  const lifts = todayExercises.length;
  const COMPOUND_GROUPS = new Set(["chest", "back", "legs", "quads", "hamstrings", "glutes", "shoulders"]);
  const CARDIO_GROUPS = new Set(["cardio", "conditioning", "hiit", "endurance"]);
  const { durationMin, calories } = useMemo(() => {
    if (lifts === 0) return { durationMin: 0, calories: 0 };
    let mins = 0;
    let cals = 0;
    for (const ex of todayExercises) {
      const sets = ex.sets || 0;
      const group = (ex.muscleGroup || "").toLowerCase();
      if (CARDIO_GROUPS.has(group)) {
        // Treat one "set" of cardio as ~5 min at ~10 cal/min (steady-state baseline).
        mins += sets * 5;
        cals += sets * 5 * 10;
      } else if (COMPOUND_GROUPS.has(group)) {
        // Heavier loads, longer rest, higher caloric draw.
        mins += sets * 4;
        cals += sets * 4 * 8;
      } else {
        // Isolation / accessory (arms, calves, core, forearms, etc.).
        mins += sets * 2.5;
        cals += sets * 2.5 * 5;
      }
    }
    // Add a small fixed warm-up + transition overhead so single-lift days
    // don't render absurdly short.
    mins += 5;
    return { durationMin: Math.max(15, Math.round(mins)), calories: Math.round(cals) };
  }, [todayExercises, lifts]);

  const phaseTag = useMemo(() => {
    if (!program || !activeProgram) return "Get started · Open a program";
    const type = (program.type || "Strength").replace(/^\w/, c => c.toUpperCase());
    const wk = activeProgram.currentWeek;
    const total = program.totalWeeks || 0;
    const isDeload = total > 0 && wk === total;
    const phase = isDeload ? "Deload" : "Load";
    return total > 0 ? `${type} · Wk ${wk}/${total} · ${phase}` : `${type} · Wk ${wk}`;
  }, [program, activeProgram]);

  const isDeloadWeek = !!(program?.totalWeeks && activeProgram
    && activeProgram.currentWeek === program.totalWeeks);

  // ── Status row: streak + protein ─────────────────────────────────
  const streak = adherence?.currentStreak ?? 0;
  const proteinG = (nutritionLogs || []).reduce((sum, l) => sum + (l.proteinG || 0), 0);
  const proteinTarget = profile?.recommendedProteinG ?? 0;

  // ── Featured supplement (highest-priority active row) ────────────
  const featuredSupp = useMemo(() => {
    const list = (supplements || []).filter(s => s.isActive !== false);
    if (!list.length) return null;
    const notTaken = list.find(s => !s.takenToday);
    return notTaken || list[0];
  }, [supplements]);

  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const stagger = (i: number) => ({
    opacity: on ? 1 : 0,
    transform: on ? "none" : "translateY(18px)",
    transition: `opacity .5s ease ${i * 0.08}s, transform .5s ease ${i * 0.08}s`,
  });

  const [, navigate] = useLocation();
  const openMenu = () => window.dispatchEvent(new Event("volt:open-menu"));

  // ── Tap-to-expand state ──────────────────────────────────────────
  // Each surface has its own expanded-id so users can have one tile
  // expanded per row without colliding. Tapping the same target again
  // collapses it. Keeping the state local (not URL/router) so navigating
  // away and back doesn't leave anything stuck open.
  const [expandedTile, setExpandedTile] =
    useState<"readiness" | "streak" | "protein" | null>(null);
  const [expandedExId, setExpandedExId] = useState<number | null>(null);
  const [suppExpanded, setSuppExpanded] = useState(false);

  const initialLoading = (dashboardQ.isLoading && !dashboard)
    || (profileQ.isLoading && !profile);
  if (initialLoading) {
    return (
      <div data-testid="page-home-loading" style={{
        maxWidth: 430, margin: "0 auto", minHeight: "100vh",
        background: V.bg, fontFamily: V.sans, color: V.white, padding: 20,
      }}>
        <Skeleton h={24} w={140} mb={10} />
        <Skeleton h={56} w={220} mb={28} />
        <Skeleton h={20} w={180} mb={10} />
        <Skeleton h={68} w="90%" mb={18} />
        <Skeleton h={52} mb={28} />
        <div style={{ display: "flex", gap: 8, marginBottom: 28 }}>
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} h={56} w={36} />
          ))}
        </div>
        <Skeleton h={22} w={120} mb={12} />
        <div style={{ display: "flex", gap: 12 }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} h={200} w={210} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        .volt-home *{box-sizing:border-box;}
        .volt-home .hscroll{display:flex;gap:12px;overflow-x:auto;padding:0 20px 2px;-ms-overflow-style:none;scrollbar-width:none;}
        .volt-home .hscroll::-webkit-scrollbar{display:none;}
        @keyframes pulseGlow{0%,100%{box-shadow:0 4px 24px color-mix(in srgb, ${V.volt} 21%, transparent);}50%{box-shadow:0 4px 32px color-mix(in srgb, ${V.volt} 40%, transparent);}}
        @keyframes blink{0%,100%{opacity:1;}50%{opacity:.3;}}
        @keyframes voltShimmer{0%{background-position:200% 0;}100%{background-position:-200% 0;}}
      `}</style>

      <div
        className="volt-home"
        style={{
          maxWidth: 430, margin: "0 auto", minHeight: "100vh",
          background: V.bg, fontFamily: V.sans, color: V.white, overflowX: "hidden",
        }}
        data-testid="page-home"
      >
        <DailySynthesisCard />
        <TopInsightCard />
        {/* Task #398 — Last-night sleep widget. Compact entry to /sleep,
            hidden when there's no log to show so it doesn't add empty
            chrome to first-run dashboards. */}
        <SleepLastNightWidget />
        <ProposedUpdatesBanner />
        <ClosestGoalCard />
        {showMedicalBanner && (
          <Link
            href="/assessments"
            data-testid="banner-medical-clearance-home"
            style={{
              display: "block",
              margin: "12px 16px 0",
              padding: "12px 14px",
              background: "linear-gradient(135deg, color-mix(in srgb, #FF453A 16%, var(--ink)) 0%, color-mix(in srgb, #FF453A 7%, var(--ink)) 100%)",
              border: `1px solid #dc2626`,
              borderLeft: `3px solid #f59e0b`,
              color: V.white,
              textDecoration: "none",
              gap: 12,
              alignItems: "center",
            }}
          >
            <div style={{
              width: 32, height: 32, borderRadius: "50%",
              background: "rgba(245,158,11,.15)", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ fontSize: 16 }}>⚠</span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: "#f59e0b" }}>
                Medical clearance pending
              </div>
              <div style={{ fontSize: 12, marginTop: 2, lineHeight: 1.4, color: "rgba(255,255,255,.85)" }}>
                Your PAR-Q+ flagged a risk — coach acknowledgement required before plan changes.
              </div>
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#f59e0b", letterSpacing: 1, textTransform: "uppercase" }}>
              Review →
            </span>
          </Link>
        )}
        {showBackfillBanner && (
          <div
            data-testid="banner-wearable-backfill-home"
            style={{
              display: "flex",
              margin: "12px 16px 0",
              padding: "12px 14px",
              background: "linear-gradient(135deg, color-mix(in srgb, #0A84FF 10%, var(--ink)) 0%, var(--ink) 100%)",
              border: "1px solid #1e3a5f",
              borderLeft: "3px solid #3b82f6",
              color: V.white,
              gap: 12,
              alignItems: "center",
            }}
          >
            <div style={{
              width: 32, height: 32, borderRadius: "50%",
              background: "rgba(59,130,246,.15)", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 16,
            }}>⏳</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: "#3b82f6" }}>
                Backfilling last 7 days
              </div>
              <div style={{ fontSize: 12, marginTop: 2, lineHeight: 1.4, color: "rgba(255,255,255,.85)" }}>
                Pulling history from {backfillingProviders.map(p => p.deviceLabel || p.label).join(", ")} —
                your recovery and sleep charts will fill in shortly.
              </div>
            </div>
          </div>
        )}
        {showClearedBanner && (
          <div
            data-testid="banner-medical-clearance-cleared"
            style={{
              display: "flex",
              margin: "12px 16px 0",
              padding: "12px 14px",
              background: "linear-gradient(135deg, color-mix(in srgb, #30D158 16%, var(--ink)) 0%, color-mix(in srgb, #30D158 9%, var(--ink)) 100%)",
              border: `1px solid #16a34a`,
              borderLeft: `3px solid #22c55e`,
              color: V.white,
              gap: 12,
              alignItems: "center",
            }}
          >
            <div style={{
              width: 32, height: 32, borderRadius: "50%",
              background: "rgba(34,197,94,.15)", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ fontSize: 16 }}>✓</span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: "#22c55e" }}>
                Cleared to train
              </div>
              <div
                style={{ fontSize: 12, marginTop: 2, lineHeight: 1.4, color: "rgba(255,255,255,.9)" }}
                data-testid="text-medical-clearance-cleared-message"
              >
                Your coach has reviewed your PAR-Q+ and cleared you to train.
              </div>
              {parqRow?.clearanceNote && (
                <div
                  style={{ fontSize: 11, marginTop: 6, lineHeight: 1.4, color: "rgba(255,255,255,.75)", whiteSpace: "pre-wrap" }}
                  data-testid="text-medical-clearance-coach-note"
                >
                  <span style={{ color: "rgba(255,255,255,.55)", fontWeight: 700, marginRight: 4 }}>Note:</span>
                  {parqRow.clearanceNote}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={dismissClearedBanner}
              data-testid="button-dismiss-cleared-banner"
              style={{
                background: "transparent",
                border: `1px solid rgba(34,197,94,.5)`,
                color: "#22c55e",
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: 1,
                textTransform: "uppercase",
                padding: "6px 10px",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              Got it
            </button>
          </div>
        )}
        {/* ─── HERO ───────────────────────────────────────────── */}
        <div style={{ ...stagger(0), position: "relative", height: 420, overflow: "hidden" }}>
          {/* atmospheric gradient */}
          <div style={{
            position: "absolute", inset: 0,
            background: `
              radial-gradient(ellipse at 25% 0%, color-mix(in srgb, ${V.volt} 10%, ${V.bg}) 0%, transparent 55%),
              radial-gradient(ellipse at 80% 60%, color-mix(in srgb, ${V.volt} 5%, ${V.bg}) 0%, transparent 50%),
              linear-gradient(160deg, color-mix(in srgb, ${V.volt} 7%, ${V.bg}) 0%, ${V.bg} 100%)`,
          }} />
          {/* diagonal rule lines */}
          <svg style={{ position: "absolute", inset: 0, opacity: 0.04 }} width="100%" height="100%" viewBox="0 0 430 420" preserveAspectRatio="none">
            {Array.from({ length: 14 }).map((_, i) => (
              <line key={i} x1={i * 35 - 200} y1={0} x2={i * 35 + 220} y2={420} stroke={V.volt} strokeWidth="1" />
            ))}
          </svg>
          {/* large bolt watermark */}
          <svg style={{ position: "absolute", right: -20, top: 40, opacity: 0.04 }} width="260" height="260" viewBox="0 0 24 24">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill={V.volt} />
          </svg>
          {/* left accent */}
          <div style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
            background: `linear-gradient(180deg,transparent,${V.volt},transparent)`,
          }} />

          {/* top: hamburger + greeting + recovery chip */}
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, padding: "14px 20px 0",
            display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10,
          }}>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", minWidth: 0 }}>
              <button
                type="button"
                onClick={openMenu}
                aria-label="Open menu"
                data-testid="button-open-menu"
                style={{
                  marginTop: 2, width: 38, height: 38, borderRadius: 11,
                  background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,.08)", color: V.white,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", flexShrink: 0,
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.4" strokeLinecap="round">
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="14" y2="17" />
                </svg>
              </button>
              <div style={{ minWidth: 0 }}>
                <div data-testid="text-greeting" style={{
                  fontSize: 11, fontWeight: 600, color: "#444",
                  letterSpacing: 1.8, textTransform: "uppercase",
                }}>
                  {greeting} · {dateLabel}
                </div>
                <div data-testid="text-firstname" style={{
                  fontFamily: V.display, fontSize: 42, color: V.white,
                  letterSpacing: 1, lineHeight: 1, marginTop: 2,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                }}>
                  {firstName}.<span style={{ color: V.volt }}>_</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end", marginTop: 8, flexShrink: 0 }}>
              <div data-testid="chip-recovery" style={{
                background: "rgba(0,0,0,.6)", backdropFilter: "blur(12px)",
                border: `1px solid ${recoveryColor}35`, borderRadius: 22,
                padding: "6px 14px", display: "flex", alignItems: "center", gap: 8,
              }}>
                <div style={{
                  width: 7, height: 7, borderRadius: "50%",
                  background: recoveryColor, animation: "blink 1.8s infinite",
                }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: recoveryColor, letterSpacing: 0.5 }}>
                  RECOVERY {readiness ?? "—"}
                </span>
              </div>
              <DashboardCyclePhaseChip />
            </div>
          </div>

          {/* bottom: program title + stats + CTA — or empty state */}
          <div style={{
            position: "absolute", bottom: 0, left: 0, right: 0, padding: "0 20px 22px",
            background: "linear-gradient(180deg,transparent,rgba(9,9,9,.95) 80%)",
          }}>
            {hasProgram ? (
              <>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <span data-testid="badge-phase" style={{
                    background: `color-mix(in srgb, ${V.volt} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${V.volt} 21%, transparent)`, borderRadius: 20,
                    padding: "3px 12px", fontSize: 10, fontWeight: 700, color: V.volt,
                    letterSpacing: 1.2, textTransform: "uppercase",
                  }}>{phaseTag}</span>
                  {isDeloadWeek && (
                    <span data-testid="badge-deload" style={{
                      background: `${V.red}18`, border: `1px solid ${V.red}40`, borderRadius: 20,
                      padding: "3px 12px", fontSize: 10, fontWeight: 700, color: V.red,
                      letterSpacing: 1.2, textTransform: "uppercase",
                    }}>Deload week</span>
                  )}
                </div>
                <div data-testid="text-program-line1" style={{
                  fontFamily: V.display, fontSize: 60, color: V.white,
                  letterSpacing: 2, lineHeight: 0.88,
                }}>{programTitle[0]}</div>
                {programTitle[1] && (
                  <div data-testid="text-program-line2" style={{
                    fontFamily: V.display, fontSize: 60, color: V.volt,
                    letterSpacing: 2, lineHeight: 0.88, marginBottom: 14,
                  }}>{programTitle[1]}</div>
                )}
                {!programTitle[1] && <div style={{ marginBottom: 14 }} />}
                <div style={{ display: "flex", gap: 24, marginBottom: 18 }}>
                  {[
                    [String(lifts), "LIFTS", "stat-lifts"],
                    [String(totalSets), "SETS", "stat-sets"],
                    [`${durationMin} MIN`, "DURATION", "stat-duration"],
                    [`~${calories}`, "CALORIES", "stat-calories"],
                  ].map(([v, l, tid]) => (
                    <div key={l} data-testid={tid}>
                      <div style={{ fontFamily: V.display, fontSize: 24, color: V.white, lineHeight: 1 }}>{v}</div>
                      <div style={{ fontSize: 9, fontWeight: 700, color: "#444", letterSpacing: 1, textTransform: "uppercase" }}>{l}</div>
                    </div>
                  ))}
                </div>
                <Link href="/workout">
                  <button
                    data-testid="button-start-workout"
                    style={{
                      width: "100%", height: 52, borderRadius: 14,
                      background: V.volt, border: "none", cursor: "pointer",
                      fontFamily: V.display, fontSize: 22, letterSpacing: 2.5, color: V.bg,
                      animation: (hasWorkoutToday || hasInProgressWorkout) ? "pulseGlow 2.5s ease-in-out infinite" : "none",
                    }}
                  >
                    {/* Task #357 — When the in-progress lookup returns an
                        unfinished log, the CTA flips to RESUME so the
                        athlete knows tapping it picks up where they left
                        off rather than starting fresh. Falls back to the
                        existing labels otherwise. */}
                    {hasInProgressWorkout ? "RESUME WORKOUT" : (hasWorkoutToday ? "START WORKOUT" : "OPEN WORKOUT")}
                  </button>
                </Link>
              </>
            ) : (
              <div data-testid="empty-no-program">
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <span style={{
                    background: `color-mix(in srgb, ${V.volt} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${V.volt} 21%, transparent)`, borderRadius: 20,
                    padding: "3px 12px", fontSize: 10, fontWeight: 700, color: V.volt,
                    letterSpacing: 1.2, textTransform: "uppercase",
                  }}>Get started</span>
                </div>
                <div style={{
                  fontFamily: V.display, fontSize: 56, color: V.white,
                  letterSpacing: 2, lineHeight: 0.9,
                }}>NO PROGRAM</div>
                <div style={{
                  fontFamily: V.display, fontSize: 56, color: V.volt,
                  letterSpacing: 2, lineHeight: 0.9, marginBottom: 12,
                }}>YET</div>
                <div style={{
                  fontSize: 13, color: V.muted, marginBottom: 18, lineHeight: 1.5, maxWidth: 320,
                }}>
                  Pick a program from the library, or generate one tailored to your goals.
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <Link href="/programs" style={{ flex: 1 }}>
                    <button
                      data-testid="button-browse-programs"
                      style={{
                        width: "100%", height: 50, borderRadius: 14,
                        background: V.volt, border: "none", cursor: "pointer",
                        fontFamily: V.display, fontSize: 16, letterSpacing: 2, color: V.bg,
                      }}
                    >BROWSE PROGRAMS</button>
                  </Link>
                  <Link href="/ai-program" style={{ flex: 1 }}>
                    <button
                      data-testid="button-ai-program"
                      style={{
                        width: "100%", height: 50, borderRadius: 14,
                        background: "transparent", border: `1.5px solid ${V.volt}`, cursor: "pointer",
                        fontFamily: V.display, fontSize: 16, letterSpacing: 2, color: V.volt,
                      }}
                    >GENERATE WITH AI</button>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Task #299 — Forced rest banner. Shown when the 24-h pain rule
            tripped at ≥6/10 and the engine pinned a regression for 48h.
            Coach is already alerted server-side; this is the athlete's
            mirror so they don't try to log a workout and fail silently. */}
        {stateMachine?.forcedRestUntil && new Date(stateMachine.forcedRestUntil).getTime() > Date.now() && (
          <div
            data-testid="banner-forced-rest"
            style={{
              margin: "12px 20px 0",
              background: "rgba(220,38,38,.12)",
              border: "1px solid rgba(220,38,38,.45)",
              borderRadius: 12,
              padding: "10px 14px",
              color: "#fca5a5",
              fontSize: 12,
              lineHeight: 1.4,
            }}
          >
            <div style={{ fontWeight: 800, letterSpacing: 0.4, marginBottom: 2 }}>FORCED REST IN EFFECT</div>
            <div>
              Your last pain check-in was high. Training is on hold until{" "}
              {new Date(stateMachine.forcedRestUntil).toLocaleString(undefined, {
                weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                hour12: timeFormat === "12h",
              })}
              . Your coach has been notified.
            </div>
          </div>
        )}

        {/* Task #299 + #300 — Active sub-program card. Replaces the
            slim chip with a richer card carrying the rationale, intensity
            / volume bands, locked-out exercises, and the last engine
            transition. Renders for every active key (including "base")
            so the athlete always knows where the engine has placed them. */}
        {stateMachine?.activeSubProgramKey && (
          <div style={{ margin: "12px 20px 0" }}>
            <SubProgramCard snapshot={stateMachine} />
          </div>
        )}

        {/* ─── PATHWAY BAND ───────────────────────────────────── */}
        {profile?.pathway && PATHWAYS[profile.pathway] && (() => {
          const def = PATHWAYS[profile.pathway];
          const adapted = todayCheckIn?.adaptedSessionType ?? null;
          const adaptedLabel = adapted ? ADAPTED_SESSION_LABELS[adapted] : null;
          const reason = todayCheckIn?.adaptationReason ?? null;
          return (
            <div
              data-testid="band-pathway-dashboard"
              style={{
                margin: "12px 20px 0",
                background: "rgba(0,0,0,.55)",
                border: `1px solid ${V.border}`,
                borderLeft: `2px solid ${def.color}`,
                borderRadius: 12,
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div style={{
                width: 6, height: 36, borderRadius: 3,
                background: `linear-gradient(180deg, ${def.color}, ${def.color}55)`,
                flexShrink: 0,
              }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span
                    data-testid="text-pathway-band-label"
                    style={{
                      fontFamily: V.display, fontSize: 16, color: def.color,
                      letterSpacing: 1.2, textTransform: "uppercase",
                    }}
                  >
                    {def.label}
                  </span>
                  {def.badge && (
                    <span style={{
                      background: `${def.color}1f`, color: def.color, borderRadius: 4,
                      padding: "2px 6px", fontSize: 9, fontWeight: 800,
                      letterSpacing: 1, textTransform: "uppercase",
                    }}>{def.badge}</span>
                  )}
                  {adaptedLabel && (
                    <span
                      data-testid="text-pathway-band-adapted"
                      style={{
                        marginLeft: "auto",
                        background: `color-mix(in srgb, ${V.volt} 9%, transparent)`, color: V.volt, borderRadius: 4,
                        padding: "2px 6px", fontSize: 9, fontWeight: 800,
                        letterSpacing: 1, textTransform: "uppercase",
                      }}
                    >{adaptedLabel}</span>
                  )}
                </div>
                <div
                  data-testid="text-pathway-band-tagline"
                  style={{
                    color: reason ? "#aaa" : V.muted,
                    fontSize: 11.5, lineHeight: 1.4, marginTop: 3,
                    overflow: "hidden", textOverflow: "ellipsis",
                    display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2,
                  }}
                >
                  {reason || def.tagline}
                </div>
              </div>
              <Link
                href="/profile"
                data-testid="button-pathway-band-details"
                style={{
                  background: "transparent", border: `1px solid ${def.color}55`,
                  color: def.color, fontSize: 10, fontWeight: 700,
                  letterSpacing: 1, textTransform: "uppercase",
                  padding: "6px 10px", borderRadius: 8, cursor: "pointer",
                  flexShrink: 0, textDecoration: "none",
                  display: "inline-flex", alignItems: "center",
                }}
              >
                Details
              </Link>
            </div>
          );
        })()}

        {/* ─── SHIFT-WORK / CIRCADIAN MODULATOR (Task #414) ───── */}
        <ShiftStatusCard />

        {/* ─── WEDDING PREP COUNTDOWN (Task #278) ──────────────── */}
        {(() => {
          const wp = weddingPrepQ.data;
          if (!wp) return null;
          const def = PATHWAYS.wedding;
          const days = wp.daysToEvent;
          const headline = wp.isPostEvent
            ? (days === 0
                ? "Today is your day."
                : `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} since your day`)
            : (days === 0
                ? "Today is your day."
                : `${days} day${days === 1 ? "" : "s"} to your day`);
          const subline = wp.isPostEvent
            ? (wp.needsReonboard
                ? "Pick a new pathway to resume progression."
                : "Recovery block — light volume, regression-friendly.")
            : `${wp.weeksToEvent} week${wp.weeksToEvent === 1 ? "" : "s"} out · ${wp.block}`;
          return (
            <div
              data-testid="card-wedding-countdown"
              style={{
                margin: "12px 20px 0",
                background: "rgba(0,0,0,.55)",
                border: `1px solid ${V.border}`,
                borderLeft: `2px solid ${def.color}`,
                borderRadius: 12,
                padding: "12px 14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <span
                  data-testid="text-wedding-countdown-days"
                  style={{
                    fontFamily: V.display,
                    fontSize: 18,
                    color: def.color,
                    letterSpacing: 0.5,
                  }}
                >
                  {headline}
                </span>
                <span
                  data-testid="text-wedding-block-label"
                  style={{
                    marginLeft: "auto",
                    background: `${def.color}1f`,
                    color: def.color,
                    borderRadius: 4,
                    padding: "2px 6px",
                    fontSize: 9,
                    fontWeight: 800,
                    letterSpacing: 1,
                    textTransform: "uppercase",
                  }}
                >
                  {wp.isPeakWeek ? "PEAK" : wp.block}
                </span>
              </div>
              <div
                data-testid="text-wedding-block-summary"
                style={{
                  color: V.muted,
                  fontSize: 11.5,
                  lineHeight: 1.4,
                  marginTop: 4,
                }}
              >
                {subline}
              </div>
              <div
                data-testid="text-wedding-block-detail"
                style={{
                  color: "#bbb",
                  fontSize: 11,
                  lineHeight: 1.4,
                  marginTop: 6,
                }}
              >
                {wp.blockSummary}
              </div>
              <div
                data-testid="text-wedding-next-week"
                style={{
                  color: V.muted,
                  fontSize: 10.5,
                  lineHeight: 1.4,
                  marginTop: 6,
                  fontStyle: "italic",
                }}
              >
                Next week: {wp.nextWeekChange}
              </div>
            </div>
          );
        })()}

        {/* ─── REHAB PATHWAY CARDS (Task #277) ─────────────────── */}
        {(() => {
          const decision = rehabDecisionQ.data;
          const gate = aclGateQ.data?.gate;
          const dra = draPhaseAthleteQ.data;
          const cb = coreBlockQ.data;
          const isRehab = decision?.isRehab;
          const aclEnabled = !!gate?.enabled;
          const draEnrolled = !!dra?.enrolled;
          // Task #279 — Show the core-block card whenever the athlete is
          // inside the protected 0-6 week postpartum window (server returns
          // locked: true). Pathway gating happens at the engine level.
          const coreBlockLocked = !!cb?.locked;
          if (!isRehab && !aclEnabled && !draEnrolled && !coreBlockLocked) return null;

          const cardBase = {
            margin: "12px 20px 0",
            background: "rgba(0,0,0,.55)",
            border: `1px solid ${V.border}`,
            borderRadius: 12,
            padding: "12px 14px",
          } as const;
          const labelStyle = {
            fontFamily: V.display, fontSize: 12, color: V.muted,
            letterSpacing: 1.4, textTransform: "uppercase" as const,
          };

          return (
            <>
              {/* Task #402 — Always-on "Report pain" entry from the morning
                  area. Sits above the rehab-only 24-h check-in card so any
                  athlete (rehab or not) can enter the structured flow. */}
              <button
                type="button"
                data-testid="button-report-pain-dashboard"
                onClick={() => navigate("/pain-report")}
                style={{
                  ...cardBase,
                  borderLeft: `2px solid ${V.red ?? "#ef4444"}`,
                  cursor: "pointer", textAlign: "left",
                  display: "flex", alignItems: "center", gap: 10,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ ...labelStyle, color: V.red ?? "#ef4444" }}>Report pain</div>
                  <div style={{ color: V.white, fontSize: 13, marginTop: 4 }}>
                    Train around it, reduce load, rest, or see a pro — get a plan in 30 seconds.
                  </div>
                </div>
                <span style={{ fontSize: 11, color: V.muted, letterSpacing: 1, textTransform: "uppercase" }}>Open ›</span>
              </button>

              {/* 24-hour pain prompt — only when a recent rehab session is
                  18-48h old and the athlete hasn't logged a score yet. */}
              {isRehab && decision?.pendingPrompt && (
                <div data-testid="card-rehab-pain-prompt" style={{ ...cardBase, borderLeft: `2px solid ${V.orange}` }}>
                  <div style={{ ...labelStyle, color: V.orange }}>24-hour pain check-in</div>
                  <div style={{ color: V.white, fontSize: 14, marginTop: 6 }}>
                    How did the area feel today, 24 hours after your last session?
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                    {Array.from({ length: 11 }, (_, i) => i).map(n => (
                      <button
                        key={n}
                        type="button"
                        data-testid={`button-pain-level-${n}`}
                        onClick={() => setPainLevelInput(n)}
                        style={{
                          width: 32, height: 32, borderRadius: 8, fontSize: 13, fontWeight: 700,
                          background: painLevelInput === n ? V.volt : "transparent",
                          color: painLevelInput === n ? "#000" : V.white,
                          border: `1px solid ${painLevelInput === n ? V.volt : V.dim}`,
                          cursor: "pointer",
                        }}
                      >{n}</button>
                    ))}
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, color: "#aaa", fontSize: 12 }}>
                    <input
                      type="checkbox"
                      data-testid="checkbox-pain-during-session"
                      checked={painDuringInput}
                      onChange={(e) => setPainDuringInput(e.target.checked)}
                    />
                    I had pain during the session itself
                  </label>
                  <button
                    type="button"
                    data-testid="button-submit-pain-checkin"
                    disabled={submitPain.isPending}
                    onClick={() => submitPain.mutate({
                      workoutLogId: decision.pendingPrompt!.workoutLogId,
                      painLevel: painLevelInput,
                      painDuringSession: painDuringInput,
                    })}
                    style={{
                      marginTop: 12, padding: "8px 14px", borderRadius: 8,
                      background: V.volt, color: "#000", border: "none",
                      fontWeight: 700, fontSize: 12, letterSpacing: 1, textTransform: "uppercase",
                      cursor: submitPain.isPending ? "wait" : "pointer", opacity: submitPain.isPending ? 0.6 : 1,
                    }}
                  >
                    {submitPain.isPending ? "Saving…" : "Save check-in"}
                  </button>
                </div>
              )}

              {/* Next-session decision card — always visible to rehab
                  athletes; explains what the engine will do based on the
                  most recent 24-h pain check-in. */}
              {isRehab && decision && (() => {
                const d = decision.decision;
                const accent = d.decision === "advance" ? V.green : d.decision === "regress" ? V.red : V.muted;
                const sign = d.loadChangePct > 0 ? "+" : "";
                return (
                  <div data-testid="card-rehab-next-session" style={{ ...cardBase, borderLeft: `2px solid ${accent}` }}>
                    <div style={labelStyle}>Next session</div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
                      <span data-testid="text-rehab-decision" style={{ fontFamily: V.display, fontSize: 22, color: accent, letterSpacing: 1, textTransform: "uppercase" }}>
                        {d.decision}
                      </span>
                      {d.loadChangePct !== 0 && (
                        <span data-testid="text-rehab-load-change" style={{ color: V.white, fontSize: 14 }}>
                          {sign}{d.loadChangePct}% load
                        </span>
                      )}
                      {d.restDays > 0 && (
                        <span data-testid="text-rehab-rest-days" style={{ color: V.orange, fontSize: 12, fontWeight: 700 }}>
                          {d.restDays} rest day{d.restDays === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    <div data-testid="text-rehab-reasoning" style={{ color: "#bbb", fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>
                      {d.reasoning}
                    </div>
                  </div>
                );
              })()}

              {/* Task #269 — Postpartum DRA athlete card. Shows the
                  current phase, an entry-level "what we're working on"
                  goal, and the do/don't movement-family lists so the
                  athlete knows what to look for in their plan today. */}
              {draEnrolled && (
                <div data-testid="card-dra-phase" style={{ ...cardBase, borderLeft: `2px solid ${V.volt}` }}>
                  <div style={{ ...labelStyle, color: V.volt }}>
                    Postpartum DRA · {dra?.label ?? `Phase ${dra?.draPhase ?? "—"}`}
                  </div>
                  {dra?.entryGoal && (
                    <div data-testid="text-dra-entry-goal" style={{ color: V.white, fontSize: 13, marginTop: 6, lineHeight: 1.5 }}>
                      {dra.entryGoal}
                    </div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
                    <div data-testid="dra-allowed-families">
                      <div style={{ ...labelStyle, fontSize: 9, color: V.green }}>Do</div>
                      <ul style={{ marginTop: 4, paddingLeft: 16, color: "#ddd", fontSize: 12, lineHeight: 1.5 }}>
                        {(dra?.allowedFamilies ?? []).map((f, i) => (
                          <li key={i} data-testid={`text-dra-allowed-${i}`}>{f}</li>
                        ))}
                      </ul>
                    </div>
                    <div data-testid="dra-avoid-families">
                      <div style={{ ...labelStyle, fontSize: 9, color: V.orange }}>Avoid</div>
                      <ul style={{ marginTop: 4, paddingLeft: 16, color: "#ddd", fontSize: 12, lineHeight: 1.5 }}>
                        {(dra?.avoidFamilies ?? []).map((f, i) => (
                          <li key={i} data-testid={`text-dra-avoid-${i}`}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* Task #279 — Postpartum core-block lock (weeks 0-6).
                  Renders the diaphragmatic + deep-TrA drill list and
                  explains why standard crunches/planks/loaded compounds
                  are locked. The lock state is derived server-side from
                  the postpartum start date. */}
              {coreBlockLocked && (
                <div data-testid="card-postpartum-core-block" style={{ ...cardBase, borderLeft: `2px solid ${V.volt}` }}>
                  <div style={{ ...labelStyle, color: V.volt }}>
                    Postpartum core block · Week {cb?.weeksPostpartum ?? "—"} of 6
                  </div>
                  <div data-testid="text-core-block-explainer" style={{ color: V.white, fontSize: 13, marginTop: 6, lineHeight: 1.5 }}>
                    {cb?.explainer}
                  </div>
                  {(cb?.allowedDrills?.length ?? 0) > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ ...labelStyle, fontSize: 9, color: V.green }}>Do only</div>
                      <ul data-testid="list-core-block-drills" style={{ marginTop: 4, paddingLeft: 16, color: "#ddd", fontSize: 12, lineHeight: 1.5 }}>
                        {cb!.allowedDrills.map((d, i) => (
                          <li key={i} data-testid={`text-core-block-drill-${i}`}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* ACL Return-to-Sport unlock checklist — only when the
                  athlete is on ACL protocol AND the gate is not yet met. */}
              {aclEnabled && !gate?.unlocked && (
                <div data-testid="card-acl-unlock" style={{ ...cardBase, borderLeft: `2px solid ${V.volt}` }}>
                  <div style={{ ...labelStyle, color: V.volt }}>ACL Return-to-Sport gate</div>
                  <div style={{ color: V.white, fontSize: 13, marginTop: 6 }}>
                    Jump, run and agility movements stay locked until you clear both:
                  </div>
                  <ul data-testid="list-acl-checklist" style={{ marginTop: 8, paddingLeft: 18, color: "#bbb", fontSize: 12, lineHeight: 1.6 }}>
                    {gate?.checklist.map((line, i) => (
                      <li key={i} data-testid={`text-acl-checklist-${i}`}>{line}</li>
                    ))}
                  </ul>
                  <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap" }}>
                    <div data-testid="metric-acl-lsi">
                      <div style={{ ...labelStyle, fontSize: 9 }}>LSI</div>
                      <div style={{ color: gate?.lsi.pass ? V.green : V.muted, fontFamily: V.display, fontSize: 18 }}>
                        {gate?.lsi.value != null ? `${gate.lsi.value.toFixed(0)}%` : "—"}
                        <span style={{ color: V.muted, fontSize: 10, marginLeft: 4 }}>/ ≥{gate?.lsi.threshold}%</span>
                      </div>
                    </div>
                    <div data-testid="metric-acl-hq">
                      <div style={{ ...labelStyle, fontSize: 9 }}>H:Q ratio</div>
                      <div style={{ color: gate?.hq.pass ? V.green : V.muted, fontFamily: V.display, fontSize: 18 }}>
                        {gate?.hq.value != null ? `${gate.hq.value.toFixed(0)}%` : "—"}
                        <span style={{ color: V.muted, fontSize: 10, marginLeft: 4 }}>/ ≥{gate?.hq.threshold}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          );
        })()}

        {/* ─── TRAINING CALENDAR CARD (task #385) ─────────────── */}
        {/* Expandable program-aware calendar — collapsed view shows the
            current week's session strip; expanded view shows the full
            month grid. Replaces nothing; the legacy WEEK STRIP below
            still renders the dashboard's training-flavor signals. */}
        <div style={stagger(1)}>
          <TrainingCalendarCard />
        </div>


        {/* ─── EXERCISES ──────────────────────────────────────── */}
        {hasWorkoutToday && (
          <>
            <div style={{
              ...stagger(2), padding: "22px 20px 10px",
              display: "flex", justifyContent: "space-between", alignItems: "baseline",
            }}>
              <span style={{ fontFamily: V.display, fontSize: 22, letterSpacing: 1 }}>EXERCISES</span>
              <span data-testid="text-lift-count" style={{ fontSize: 12, fontWeight: 600, color: V.volt }}>
                {lifts} {lifts === 1 ? "lift" : "lifts"}
              </span>
            </div>
            <div className="hscroll" style={{ ...stagger(3), paddingBottom: 18 }} data-testid="list-exercises">
              {todayExercises.map((ex, i) => {
                const sil = muscleToSilhouette(ex.muscleGroup);
                const reps = parseRepsHigh(ex.reps);
                // Cards only render when hasWorkoutToday is true, but be
                // explicit in case server ever returns exercises without an
                // active program (e.g. preview/demo data) — fall back to /programs.
                const cardHref = hasProgram ? "/workout" : "/programs";
                // The dialog needs the *original* program exercise as the
                // anchor (so its `alternatives` list and muscleGroup drive the
                // recommendations), even when the home preview already shows
                // a swapped lift.
                const originalExerciseId = ex.originalExerciseId ?? ex.exerciseId;
                const originalEx = exercisesLib?.find(e => e.id === originalExerciseId);
                // The swap dialog requires the library exercise + an active
                // program. If either is missing (rare: lib still loading or
                // demo/no-program data), fall back to a deep-link so the
                // affordance never goes inert.
                const canSwapInPlace = !!originalEx && !!userProgramId && !!exercisesLib;
                return (
                  <div
                    key={ex.id}
                    data-testid={`card-exercise-${ex.id}`}
                    onClick={() => navigate(cardHref)}
                    role="link"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter") navigate(cardHref); }}
                    style={{
                      width: 210, height: 200, borderRadius: 18, overflow: "hidden",
                      position: "relative", flexShrink: 0, cursor: "pointer",
                      boxShadow: "0 8px 32px rgba(0,0,0,.7)",
                    }}
                  >
                    <Silhouette type={sil.type} />
                    <div style={{
                      position: "absolute", top: 12, left: 12,
                      background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                      border: `1px solid ${sil.accent}30`, borderRadius: 20,
                      padding: "3px 10px", fontSize: 10, fontWeight: 700,
                      color: sil.accent, letterSpacing: 1, textTransform: "uppercase",
                    }}>
                      {ex.muscleGroup}
                    </div>
                    {/* "Swapped" indicator — tap to revert to the
                        program-default lift in one action. Stops event
                        propagation so the parent card-tap doesn't navigate
                        to /workout and so the swap dialog never opens.
                        Pending state is scoped to the badge that was
                        actually tapped (via `variables.programExerciseId`)
                        so other swapped badges stay tappable. */}
                    {ex.isSwapped && (() => {
                      const isThisReverting =
                        revertSwapMutation.isPending &&
                        revertSwapMutation.variables?.programExerciseId === ex.id;
                      return (
                        <button
                          type="button"
                          aria-label={`Revert to ${originalEx?.name ?? "original lift"}`}
                          title={originalEx?.name ? `Tap to revert to ${originalEx.name}` : "Tap to revert"}
                          data-testid={`badge-swapped-${ex.id}`}
                          disabled={isThisReverting}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (isThisReverting) return;
                            revertSwapMutation.mutate({
                              programExerciseId: ex.id,
                              originalName: originalEx?.name ?? "original lift",
                            });
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{
                            position: "absolute",
                            top: 48, right: 10,
                            background: "rgba(0,0,0,.55)",
                            backdropFilter: "blur(8px)",
                            border: `1px solid color-mix(in srgb, ${V.volt} 25%, transparent)`,
                            borderRadius: 14,
                            padding: "2px 8px",
                            fontSize: 9,
                            fontWeight: 700,
                            color: V.volt,
                            letterSpacing: 1,
                            textTransform: "uppercase",
                            cursor: isThisReverting ? "default" : "pointer",
                            opacity: isThisReverting ? 0.6 : 1,
                            fontFamily: "inherit",
                          }}
                        >
                          {isThisReverting ? "Reverting…" : "Swapped"}
                        </button>
                      );
                    })()}
                    {/* Swap affordance — clickable area is wrapped in a div
                        that swallows propagation so the parent card-tap doesn't
                        navigate to /workout when the dialog opens. */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      style={{ position: "absolute", top: 10, right: 10 }}
                    >
                      {canSwapInPlace && originalEx ? (
                        <ExerciseSwapDialog
                          programExerciseId={ex.id}
                          originalExercise={originalEx}
                          allExercises={exercisesLib!}
                          isSwapped={!!ex.isSwapped}
                          onSwap={(newId, reason) => {
                            swapMutation.mutate({
                              programExerciseId: ex.id,
                              originalExerciseId: originalExerciseId,
                              replacementExerciseId: newId,
                              reason,
                            });
                          }}
                          trigger={
                            <button
                              type="button"
                              aria-label="Swap exercise"
                              data-testid={`button-swap-${ex.id}`}
                              style={{
                                width: 30, height: 30, borderRadius: 9,
                                background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                                border: "1px solid rgba(255,255,255,.1)", padding: 0,
                                display: "flex", alignItems: "center", justifyContent: "center",
                                cursor: "pointer", color: V.white,
                              }}
                            >
                              <Ico d={I.swap} size={14} color={V.white} />
                            </button>
                          }
                        />
                      ) : (
                        <button
                          type="button"
                          aria-label="Swap exercise"
                          data-testid={`button-swap-${ex.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate(`/customize-plan?swap=${ex.id}`);
                          }}
                          style={{
                            width: 30, height: 30, borderRadius: 9,
                            background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                            border: "1px solid rgba(255,255,255,.1)", padding: 0,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            cursor: "pointer", color: V.white,
                          }}
                        >
                          <Ico d={I.swap} size={14} color={V.white} />
                        </button>
                      )}
                    </div>
                      <div style={{
                        position: "absolute", top: 46, left: 12,
                        width: 26, height: 26, borderRadius: 7, background: sil.accent,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <span style={{ fontFamily: V.display, fontSize: 15, color: V.bg, lineHeight: 1 }}>{i + 1}</span>
                      </div>
                      {/* Expand chevron — toggles inline detail panel below
                          the scroll row. Stops propagation so card-tap to
                          /workout still works and the swap dialog can't
                          accidentally open from this affordance. */}
                      <button
                        type="button"
                        aria-label={expandedExId === ex.id ? "Hide exercise details" : "Show exercise details"}
                        aria-expanded={expandedExId === ex.id}
                        data-testid={`button-expand-exercise-${ex.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setExpandedExId(expandedExId === ex.id ? null : ex.id);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        style={{
                          position: "absolute", bottom: 12, right: 10,
                          width: 26, height: 26, borderRadius: 7,
                          background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                          border: `1px solid ${expandedExId === ex.id ? `${sil.accent}80` : "rgba(255,255,255,.1)"}`,
                          padding: 0, display: "flex", alignItems: "center", justifyContent: "center",
                          cursor: "pointer", fontFamily: "inherit",
                          color: expandedExId === ex.id ? sil.accent : V.white,
                          fontSize: 12, lineHeight: 1,
                        }}
                      >
                        {expandedExId === ex.id ? "▾" : "▸"}
                      </button>
                      <div style={{ position: "absolute", bottom: 12, left: 14, right: 44 }}>
                        <div style={{
                          fontFamily: V.display, fontSize: 20, color: V.white,
                          letterSpacing: 0.5, lineHeight: 1.1,
                          overflow: "hidden", textOverflow: "ellipsis",
                          display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                        }}>
                          {ex.name}
                        </div>
                        {/* Original lift label — only renders when swapped and
                            the original library entry differs in name from the
                            current lift, so un-swapped cards reserve no space
                            and the subtitle never echoes the active name. */}
                        {ex.isSwapped && originalEx && originalEx.name !== ex.name && (
                          <div
                            data-testid={`text-swapped-from-${ex.id}`}
                            style={{
                              fontSize: 10, color: "rgba(255,255,255,.5)",
                              marginTop: 2, fontWeight: 500, fontStyle: "italic",
                              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                            }}
                          >
                            Swapped from {originalEx.name}
                          </div>
                        )}
                        <div style={{ fontSize: 12, color: "rgba(255,255,255,.55)", marginTop: 3, fontWeight: 500 }}>
                          {ex.sets} × {reps}
                        </div>
                      </div>
                    </div>
                );
              })}
            </div>
            {/* Expanded exercise panel — shows the tapped card's full
                detail without a new fetch. Renders below the horizontal
                scroll so the card row stays at its natural height. */}
            {expandedExId != null && (() => {
              const ex = todayExercises.find(e => e.id === expandedExId);
              if (!ex) return null;
              const reps = parseRepsHigh(ex.reps);
              const sil = muscleToSilhouette(ex.muscleGroup);
              const originalExerciseId = ex.originalExerciseId ?? ex.exerciseId;
              const originalEx = exercisesLib?.find(e => e.id === originalExerciseId);
              const totalReps = ex.sets * reps;
              return (
                <div
                  data-testid={`panel-exercise-${ex.id}`}
                  style={{
                    margin: "0 20px 18px", background: V.card,
                    border: `1px solid ${sil.accent}40`, borderRadius: 14,
                    padding: "14px 16px",
                  }}
                >
                  <div style={{
                    display: "flex", justifyContent: "space-between",
                    alignItems: "baseline", marginBottom: 10, gap: 12,
                  }}>
                    <div style={{
                      fontFamily: V.display, fontSize: 18, color: V.white,
                      letterSpacing: 0.5, lineHeight: 1.1,
                    }}>
                      {ex.name.toUpperCase()}
                    </div>
                    <div style={{
                      fontSize: 9, fontWeight: 700, color: sil.accent,
                      textTransform: "uppercase", letterSpacing: 1.2,
                      whiteSpace: "nowrap",
                    }}>
                      {ex.muscleGroup}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 11, color: V.muted }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>Sets × reps</span>
                      <span style={{ color: V.white, fontWeight: 600 }}>
                        {ex.sets} × {ex.reps}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>Top-end reps</span>
                      <span style={{ color: V.white, fontWeight: 600 }}>
                        ~{totalReps} total
                      </span>
                    </div>
                    {ex.isSwapped && originalEx && originalEx.name !== ex.name && (
                      <div
                        data-testid={`panel-exercise-swapfrom-${ex.id}`}
                        style={{ display: "flex", justifyContent: "space-between" }}
                      >
                        <span>Swapped from</span>
                        <span style={{ color: V.white, fontWeight: 600, fontStyle: "italic" }}>
                          {originalEx.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {/* ─── TODAY'S STATUS ─────────────────────────────────── */}
        <div style={{
          ...stagger(4), padding: "4px 20px 0",
          display: "flex", justifyContent: "space-between", alignItems: "baseline",
        }}>
          <span style={{ fontFamily: V.display, fontSize: 22, letterSpacing: 1 }}>TODAY'S STATUS</span>
        </div>

        <div style={{ ...stagger(5), display: "flex", gap: 10, padding: "12px 20px 0", alignItems: "flex-start" }}>
          {/* readiness card — tap to expand HRV/sleep/stress/recommendation */}
          {(() => {
            const open = expandedTile === "readiness";
            const stressScore = recovery?.factors?.stress?.score ?? null;
            const stressVal = recovery?.factors?.stress?.value ?? null;
            return (
              <button
                type="button"
                data-testid="card-readiness"
                aria-expanded={open}
                onClick={() => setExpandedTile(open ? null : "readiness")}
                style={{
                  flex: 1.5, background: V.card,
                  border: `1px solid ${open ? `${recoveryColor}55` : V.border}`,
                  borderRadius: 18, padding: 16, position: "relative", overflow: "hidden",
                  textAlign: "left", cursor: "pointer", color: "inherit",
                  font: "inherit", display: "block", width: "100%",
                  transition: "border-color .2s ease",
                }}
              >
                <div style={{
                  position: "absolute", top: 0, left: 0, right: 0, height: 2,
                  background: `linear-gradient(90deg,${recoveryColor}80,transparent)`,
                }} />
                <div style={{
                  fontSize: 10, fontWeight: 700, color: V.muted,
                  textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 12,
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                }}>
                  <span>Readiness</span>
                  <span style={{ color: recoveryColor, fontSize: 12, lineHeight: 1 }}>
                    {open ? "▾" : "▸"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ position: "relative", width: 72, height: 72, flexShrink: 0 }}>
                    <Ring value={readiness} />
                    <div style={{
                      position: "absolute", top: "50%", left: "50%",
                      transform: "translate(-50%,-42%)", textAlign: "center",
                    }}>
                      <div data-testid="text-readiness-score" style={{ fontFamily: V.display, fontSize: 22, color: recoveryColor, lineHeight: 1 }}>
                        {readiness ?? "—"}
                      </div>
                      <div style={{ fontSize: 9, color: V.dim }}>/ 100</div>
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: V.white, lineHeight: 1.2 }}>{recoveryLabel}</div>
                    <div style={{ fontSize: 11, color: V.muted, marginTop: 4, lineHeight: 1.5 }}>
                      {hrvMs != null ? `HRV ${Math.round(hrvMs)} ms` : "HRV —"}<br />
                      {sleepHours != null ? `Sleep ${sleepHours.toFixed(1)} h` : "Sleep —"}
                    </div>
                  </div>
                </div>
                {open && (
                  <div
                    data-testid="panel-readiness"
                    style={{
                      marginTop: 14, paddingTop: 12,
                      borderTop: `1px solid ${V.border}`,
                      display: "flex", flexDirection: "column", gap: 6,
                      fontSize: 11, color: V.muted,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>HRV</span>
                      <span style={{ color: V.white, fontWeight: 600 }}>
                        {hrvMs != null ? `${Math.round(hrvMs)} ms` : "—"}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>Sleep</span>
                      <span style={{ color: V.white, fontWeight: 600 }}>
                        {sleepHours != null ? `${sleepHours.toFixed(1)} h` : "—"}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>Stress</span>
                      <span style={{ color: V.white, fontWeight: 600 }}>
                        {stressVal != null ? `${stressVal}/10` : stressScore != null ? `${stressScore}/100` : "—"}
                      </span>
                    </div>
                    {recovery?.recommendation && (
                      <div style={{
                        marginTop: 6, padding: "8px 10px",
                        background: `${recoveryColor}10`, borderRadius: 8,
                        color: V.white, lineHeight: 1.4,
                      }}>
                        {recovery.recommendation}
                      </div>
                    )}
                  </div>
                )}
              </button>
            );
          })()}

          {/* streak + protein column */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
            {(() => {
              const open = expandedTile === "streak";
              const longest = adherence?.longestStreak ?? 0;
              const total = adherence?.totalWorkouts ?? 0;
              const rate = adherence?.completionRate ?? null;
              return (
                <button
                  type="button"
                  data-testid="card-streak"
                  aria-expanded={open}
                  onClick={() => setExpandedTile(open ? null : "streak")}
                  style={{
                    flex: 1, background: V.card,
                    border: `1px solid ${open ? `${V.orange}55` : V.border}`,
                    borderRadius: 18, padding: 14, position: "relative", overflow: "hidden",
                    textAlign: "left", cursor: "pointer", color: "inherit",
                    font: "inherit", display: "block", width: "100%",
                    transition: "border-color .2s ease",
                  }}
                >
                  <div style={{
                    position: "absolute", top: 0, left: 0, right: 0, height: 2,
                    background: `linear-gradient(90deg,${V.orange}80,transparent)`,
                  }} />
                  <div style={{
                    fontSize: 9, fontWeight: 700, color: V.muted,
                    textTransform: "uppercase", letterSpacing: 1.1, marginBottom: 4,
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                  }}>
                    <span>Streak</span>
                    <span style={{ color: V.orange, fontSize: 11, lineHeight: 1 }}>
                      {open ? "▾" : "▸"}
                    </span>
                  </div>
                  <div style={{ fontFamily: V.display, fontSize: 32, color: V.orange, lineHeight: 1 }}>{streak}</div>
                  <div style={{ fontSize: 11, color: V.muted }}>{streak === 1 ? "day" : "days"}</div>
                  {(() => {
                    // Task #412 — When the most recent resolution date matches
                    // yesterday or today, surface a compact "Counted via
                    // wearable" badge so the athlete sees the streak was saved
                    // by their wearable activity, not a phantom calculation.
                    const latest = ghostMode?.latest;
                    if (!latest) return null;
                    const ev = (latest.evidence as any) || {};
                    const dt = new Date(latest.resolutionDate + "T12:00:00Z");
                    const ageDays = Math.floor((Date.now() - dt.getTime()) / 86400000);
                    if (ageDays > 3) return null;
                    const chips: string[] = [];
                    if (ev.zone2PlusMinutes) chips.push(`${ev.zone2PlusMinutes} min Z2+`);
                    if (ev.activeKcal) chips.push(`${ev.activeKcal} kcal`);
                    if (ev.strengthSessionLogged) chips.push("Strength logged");
                    return (
                      <div
                        data-testid="badge-ghost-mode"
                        style={{
                          marginTop: 8, padding: "6px 8px", borderRadius: 8,
                          background: `${V.orange}15`, border: `1px solid ${V.orange}40`,
                          fontSize: 10, color: V.orange, fontWeight: 600,
                          letterSpacing: 0.3,
                        }}
                      >
                        ✦ Counted via wearable
                        {chips.length > 0 && (
                          <div style={{ marginTop: 2, fontSize: 9, color: V.muted, fontWeight: 500, letterSpacing: 0 }}>
                            {chips.join(" · ")}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {(() => {
                    // Task #412 (review fix) — Athlete-facing daily summary
                    // sentence directly under the badge so the athlete
                    // understands *why* the streak held — not just that it
                    // did. Uses the most recent ghost resolution and reads
                    // like "Yesterday's wearable activity (48 min Z2+ ·
                    // 480 kcal) counted as a session."
                    const latest = ghostMode?.latest;
                    if (!latest) return null;
                    const ev = (latest.evidence as any) || {};
                    const dt = new Date(latest.resolutionDate + "T12:00:00Z");
                    const ageDays = Math.floor((Date.now() - dt.getTime()) / 86400000);
                    if (ageDays > 3) return null;
                    const when = ageDays <= 0 ? "Today's"
                      : ageDays === 1 ? "Yesterday's"
                      : `${ageDays} days ago,`;
                    const parts: string[] = [];
                    if (ev.zone2PlusMinutes) parts.push(`${ev.zone2PlusMinutes} min Z2+`);
                    if (ev.activeKcal) parts.push(`${ev.activeKcal} kcal`);
                    if (ev.strengthSessionLogged) parts.push("strength session");
                    const detail = parts.length ? ` (${parts.join(" · ")})` : "";
                    return (
                      <div
                        data-testid="text-ghost-summary"
                        style={{
                          marginTop: 6, fontSize: 10, color: V.muted,
                          fontStyle: "italic", lineHeight: 1.35,
                        }}
                      >
                        {when} wearable activity{detail} counted as a session.
                      </div>
                    );
                  })()}
                  {open && (
                    <div
                      data-testid="panel-streak"
                      style={{
                        marginTop: 10, paddingTop: 10,
                        borderTop: `1px solid ${V.border}`,
                        display: "flex", flexDirection: "column", gap: 5,
                        fontSize: 11, color: V.muted,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Longest</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>{longest}d</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Total</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>{total}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Adherence</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>
                          {rate != null ? `${Math.round(rate * 100)}%` : "—"}
                        </span>
                      </div>
                      {ghostMode && ghostMode.resolutions.filter(r => !r.coachOverridden).length > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between" }} data-testid="text-ghost-count">
                          <span>Wearable-counted</span>
                          <span style={{ color: V.orange, fontWeight: 600 }}>
                            {ghostMode.resolutions.filter(r => !r.coachOverridden).length} day{ghostMode.resolutions.filter(r => !r.coachOverridden).length === 1 ? "" : "s"}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })()}
            {(() => {
              const open = expandedTile === "protein";
              const pct = proteinTarget > 0 ? Math.round((proteinG / proteinTarget) * 100) : null;
              const logs = (nutritionLogs || []).length;
              return (
                <button
                  type="button"
                  data-testid="card-protein"
                  aria-expanded={open}
                  onClick={() => setExpandedTile(open ? null : "protein")}
                  style={{
                    flex: 1, background: V.card,
                    border: `1px solid ${open ? `${V.blue}55` : V.border}`,
                    borderRadius: 18, padding: 14, position: "relative", overflow: "hidden",
                    textAlign: "left", cursor: "pointer", color: "inherit",
                    font: "inherit", display: "block", width: "100%",
                    transition: "border-color .2s ease",
                  }}
                >
                  <div style={{
                    position: "absolute", top: 0, left: 0, right: 0, height: 2,
                    background: `linear-gradient(90deg,${V.blue}80,transparent)`,
                  }} />
                  <div style={{
                    fontSize: 9, fontWeight: 700, color: V.muted,
                    textTransform: "uppercase", letterSpacing: 1.1, marginBottom: 4,
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                  }}>
                    <span>Protein</span>
                    <span style={{ color: V.blue, fontSize: 11, lineHeight: 1 }}>
                      {open ? "▾" : "▸"}
                    </span>
                  </div>
                  <div style={{ fontFamily: V.display, fontSize: 32, color: V.blue, lineHeight: 1 }}>
                    {Math.round(proteinG)}
                  </div>
                  <div style={{ fontSize: 11, color: V.muted }}>
                    {proteinTarget > 0 ? `of ${proteinTarget}g` : "g today"}
                  </div>
                  {open && (
                    <div
                      data-testid="panel-protein"
                      style={{
                        marginTop: 10, paddingTop: 10,
                        borderTop: `1px solid ${V.border}`,
                        display: "flex", flexDirection: "column", gap: 5,
                        fontSize: 11, color: V.muted,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Today</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>{Math.round(proteinG)}g</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Target</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>
                          {proteinTarget > 0 ? `${proteinTarget}g` : "—"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Progress</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>
                          {pct != null ? `${pct}%` : "—"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Logs</span>
                        <span style={{ color: V.white, fontWeight: 600 }}>{logs}</span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })()}
          </div>
        </div>

        {/* ─── SUPPLEMENT ─────────────────────────────────────── */}
        {featuredSupp && (() => {
          const taken = featuredSupp.takenToday;
          const timing = featuredSupp.timing?.trim() || "";
          const headline = taken
            ? "Taken today"
            : timing
              ? `Take ${timing.toLowerCase()}`
              : "Take today";
          const detailParts = [
            featuredSupp.dose,
            featuredSupp.schedule,
            featuredSupp.notes,
          ].filter((s): s is string => !!s && s.trim().length > 0);
          const accent = taken ? V.green : V.blue;
          const pending = logSupplementMutation.isPending;
          const headlineText = taken
            ? "Taken today ✓"
            : pending
              ? "Logging…"
              : headline;
          const handleTap = () => {
            if (taken || pending) return;
            logSupplementMutation.mutate(featuredSupp.id);
          };
          // Outer is a clickable container (role=button) so we can nest
          // a real <button> for the expand chevron — nesting a <button>
          // inside another <button> is invalid HTML. Tap-to-log behavior
          // from Task #193 is preserved on the container's onClick; the
          // chevron stops propagation so it never logs by accident.
          const handleKey = (e: React.KeyboardEvent) => {
            if (taken || pending) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleTap();
            }
          };
          const longDetail = [
            featuredSupp.dose ? { label: "Dose", value: featuredSupp.dose } : null,
            timing ? { label: "Timing", value: timing } : null,
            featuredSupp.schedule ? { label: "Schedule", value: featuredSupp.schedule } : null,
            featuredSupp.notes ? { label: "Notes", value: featuredSupp.notes } : null,
          ].filter((v): v is { label: string; value: string } => !!v);
          return (
            <div style={{ margin: "12px 20px 24px" }}>
              {/* Three nested affordances on the same card:
                  • The outer container is a link to the Supplements tab on
                    Nutrition (Task #204, re-routed in #369) — the management
                    surface.
                  • The "Tap to log" pill on the right is a real <button> that
                    logs today's dose (preserves the Home-card gesture) and
                    stops propagation so it never navigates.
                  • The expand chevron toggles an inline detail panel
                    (Base-branch quick-view) without leaving the dashboard.
                  Both inner buttons must stopPropagation/preventDefault on
                  click and keydown so they don't trigger the navigate. */}
              <div style={{ position: "relative" }}>
                <div
                  role="link"
                  tabIndex={0}
                  onClick={() => navigate("/nutrition-classic?tab=supplements")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      navigate("/nutrition-classic?tab=supplements");
                    }
                  }}
                  data-testid={`card-supplement-${featuredSupp.id}`}
                  aria-label={`Manage supplements (${featuredSupp.name} highlighted)`}
                  style={{
                    ...stagger(6),
                    width: "100%",
                    textAlign: "left",
                    background: "#0c0c16", border: `1px solid ${accent}20`, borderRadius: 18,
                    padding: "16px 18px", display: "flex", alignItems: "center", gap: 14,
                    cursor: "pointer",
                    font: "inherit", color: "inherit",
                  }}
                >
                  <div style={{
                    width: 42, height: 42, borderRadius: 12, flexShrink: 0,
                    background: `${accent}15`, border: `1px solid ${accent}30`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Ico d={I.bolt} size={18} color={accent} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: 10, fontWeight: 700, color: accent,
                      textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 3,
                    }}>{featuredSupp.name}</div>
                    <div
                      data-testid={`text-supplement-headline-${featuredSupp.id}`}
                      style={{ fontSize: 14, fontWeight: 600, color: V.white }}
                    >
                      {headlineText}
                    </div>
                    {detailParts.length > 0 && (
                      <div
                        data-testid={`text-supplement-detail-${featuredSupp.id}`}
                        style={{
                          fontSize: 11, color: V.muted, marginTop: 2,
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}
                      >
                        {detailParts.join(" · ")}
                      </div>
                    )}
                    {featuredSupp.insightText && (
                      <div
                        data-testid={`text-supplement-insight-${featuredSupp.id}`}
                        style={{
                          fontSize: 11, color: accent, marginTop: 4, fontWeight: 600,
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}
                      >
                        {featuredSupp.insightText}
                      </div>
                    )}
                  </div>
                  {/* Right-side cluster: log pill (Task #204) on top, expand
                      chevron (base) below. Both stop propagation so they
                      never trigger the container's navigate. */}
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleTap(); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      disabled={taken || pending}
                      data-testid={`button-supplement-tap-log-${featuredSupp.id}`}
                      aria-label={taken
                        ? `${featuredSupp.name} taken today`
                        : `Mark ${featuredSupp.name} as taken`}
                      style={{
                        display: "flex", alignItems: "center", gap: 6,
                        background: taken ? `${accent}18` : "transparent",
                        border: `1px solid ${accent}${taken ? "40" : "60"}`,
                        borderRadius: 999,
                        padding: taken ? "6px 8px" : "6px 10px",
                        cursor: taken ? "default" : pending ? "progress" : "pointer",
                        opacity: pending ? 0.7 : 1,
                        color: accent,
                      }}
                    >
                      {taken ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                          stroke={accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                      ) : (
                        <span style={{
                          fontSize: 10, fontWeight: 700, color: accent,
                          textTransform: "uppercase", letterSpacing: 1, whiteSpace: "nowrap",
                        }}>
                          {pending ? "…" : "Tap to log"}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={suppExpanded ? "Hide supplement details" : "Show supplement details"}
                      aria-expanded={suppExpanded}
                      data-testid={`button-expand-supplement-${featuredSupp.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSuppExpanded(v => !v);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      style={{
                        width: 24, height: 24, borderRadius: 6,
                        background: "transparent",
                        border: `1px solid ${suppExpanded ? `${accent}80` : `${accent}30`}`,
                        color: accent, padding: 0,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        cursor: "pointer", fontFamily: "inherit",
                        fontSize: 11, lineHeight: 1,
                      }}
                    >
                      {suppExpanded ? "▾" : "▸"}
                    </button>
                  </div>
                </div>
                {suppExpanded && (
                  <div
                    data-testid={`panel-supplement-${featuredSupp.id}`}
                    style={{
                      marginTop: 8, background: "#0c0c16",
                      border: `1px solid ${accent}30`, borderRadius: 14,
                      padding: "12px 16px",
                      display: "flex", flexDirection: "column", gap: 6,
                      fontSize: 11, color: V.muted,
                    }}
                  >
                    {longDetail.length === 0 && !featuredSupp.insightText && (
                      <div style={{ color: V.muted }}>No additional notes.</div>
                    )}
                    {longDetail.map(d => (
                      <div key={d.label} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <span style={{ flexShrink: 0 }}>{d.label}</span>
                        <span style={{ color: V.white, fontWeight: 600, textAlign: "right" }}>
                          {d.value}
                        </span>
                      </div>
                    ))}
                    {featuredSupp.insightText && (
                      <div style={{
                        marginTop: longDetail.length > 0 ? 4 : 0,
                        padding: "8px 10px",
                        background: `${accent}12`, borderRadius: 8,
                        color: V.white, lineHeight: 1.4,
                      }}>
                        {featuredSupp.insightText}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ─── ACHIEVEMENT MILESTONE ─────────────────────────── */}
        <AchievementDashWidget />

        {/* ─── MENTAL PERFORMANCE TREND ─────────────────────── */}
        <MentalPerfDashWidget />

        {/* ─── TELEHEALTH REFERRAL ──────────────────────────── */}
        <TelehealthDashBanner />

        {/* spacer so global bottom nav doesn't overlap last card */}
        <div style={{ height: 12 }} />
      </div>
    </>
  );
}

function AchievementDashWidget() {
  const [, nav] = useLocation();
  const { data } = useQuery<{ id: number; achievementKey: string; earnedAt: string }[]>({
    queryKey: ["/api/achievements"],
    staleTime: 60_000,
  });
  if (!data || data.length === 0) return null;
  const thisMonth = data.filter(a => {
    const d = new Date(a.earnedAt);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
  const latest = data[0];
  return (
    <button
      type="button"
      onClick={() => nav("/achievements")}
      data-testid="widget-achievements"
      style={{
        display: "flex", alignItems: "center", gap: 14,
        margin: "12px 20px 0", padding: "14px 18px",
        background: V.card, border: `1px solid color-mix(in srgb, ${V.volt} 13%, transparent)`,
        borderLeft: `3px solid ${V.volt}`,
        cursor: "pointer", width: "calc(100% - 40px)", textAlign: "left",
        font: "inherit", color: "inherit",
      }}
    >
      <div style={{
        width: 40, height: 40, background: `color-mix(in srgb, ${V.volt} 7%, transparent)`, border: `1px solid color-mix(in srgb, ${V.volt} 19%, transparent)`,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        fontSize: 20,
      }}>🏆</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: V.volt, textTransform: "uppercase", letterSpacing: 1.2 }}>
          Achievements · {thisMonth.length} this month
        </div>
        <div style={{ fontSize: 13, color: V.white, marginTop: 2, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {latest.achievementKey.replace(/_/g, " ")}
        </div>
      </div>
      <div style={{ fontSize: 11, color: V.muted }}>View all ›</div>
    </button>
  );
}

function MentalPerfDashWidget() {
  const [, nav] = useLocation();
  const { data } = useQuery<{ confidence: number | null; focus: number | null; motivation: number | null; anxiety: number | null; logDate: string }[]>({
    queryKey: ["/api/mental-performance"],
    queryFn: async () => {
      const r = await fetch("/api/mental-performance?limit=7", { credentials: "include" });
      if (!r.ok) return [];
      return r.json();
    },
    staleTime: 60_000,
  });
  if (!data || data.length === 0) return null;
  const avg = (field: "confidence" | "focus" | "motivation" | "anxiety") => {
    const vals = data.map(d => d[field]).filter(v => v != null) as number[];
    return vals.length ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(1) : null;
  };
  const metrics = [
    { label: "Confidence", val: avg("confidence"), color: V.blue },
    { label: "Focus", val: avg("focus"), color: V.volt },
    { label: "Motivation", val: avg("motivation"), color: V.orange },
    { label: "Anxiety", val: avg("anxiety"), color: V.red },
  ].filter(m => m.val !== null);
  if (metrics.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => nav("/mental-performance")}
      data-testid="widget-mental-performance"
      style={{
        display: "block", margin: "12px 20px 0", padding: "14px 18px", width: "calc(100% - 40px)",
        background: V.card, border: `1px solid ${V.blue}22`,
        borderLeft: `3px solid ${V.blue}`,
        cursor: "pointer", textAlign: "left", font: "inherit", color: "inherit",
      }}
    >
      <div style={{ fontSize: 10, fontWeight: 700, color: V.blue, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 10 }}>
        Mental Performance · 7-day avg
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {metrics.map(m => (
          <div key={m.label} style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 60 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: m.color, fontFamily: V.display }}>{m.val}</div>
            <div style={{ fontSize: 9, color: V.muted, textTransform: "uppercase", letterSpacing: 0.8 }}>{m.label}</div>
          </div>
        ))}
      </div>
    </button>
  );
}

function TelehealthDashBanner() {
  const [, nav] = useLocation();
  const { data } = useQuery<{ shouldRefer: boolean; reason?: string }>({
    queryKey: ["/api/telehealth/referral-status"],
    staleTime: 5 * 60_000,
  });
  if (!data?.shouldRefer) return null;
  return (
    <button
      type="button"
      onClick={() => nav("/pain-report")}
      data-testid="banner-telehealth-referral-dashboard"
      style={{
        display: "flex", alignItems: "center", gap: 12,
        margin: "12px 20px 0", padding: "12px 14px", width: "calc(100% - 40px)",
        background: "rgba(245,158,11,.08)", border: "1px solid rgba(245,158,11,.4)",
        borderLeft: "3px solid #f59e0b",
        cursor: "pointer", textAlign: "left", font: "inherit", color: "inherit",
      }}
    >
      <span style={{ fontSize: 18, flexShrink: 0 }}>⚕️</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#f59e0b" }}>Talk to a Sports Med Specialist</div>
        <div style={{ fontSize: 11, color: V.muted, marginTop: 2 }}>{data.reason || "Your recent pain reports may benefit from professional review."}</div>
      </div>
      <span style={{ color: V.muted, fontSize: 11 }}>›</span>
    </button>
  );
}
