/**
 * client/src/pages/today.tsx
 *
 * "Today" — the athlete home from the Claude Design handoff (AtlasHome /
 * EmberHome / ClinicHome structure). Direction-agnostic: all color and
 * type comes from the skin CSS vars, so Atlas/Ember/Clinic (light or
 * dark) all render this one page.
 */
import { useQuery } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { AV, APanel, ALabel, AMetric, ARing, AHeader, AWeekBars, ASplitActions, AIcon } from "@/components/aithos/atoms";

type DashboardResp = {
  activeProgram: { id: number; currentWeek: number; currentDay: number; programId: number } | null;
  program: { name: string; daysPerWeek: number; type?: string; totalWeeks?: number } | null;
  todayExercises: { id: number; name: string; muscleGroup: string; sets: number; reps: string }[];
  recentWorkouts: { id: number; completedAt: string | null; duration: number | null; dayLabel: string; volume: number }[];
  completedThisWeek?: number[];
};
type AdherenceResp = { currentStreak: number; longestStreak: number; totalWorkouts: number; completionRate: number };
type RecoveryTodayResp = {
  context?: {
    readiness: number | null;
    readinessLevel?: string | null;
    hrv: number | null;
    sleep: number | null;
    trainingGoal?: string | null;
  };
};
type SynthesisResp = {
  headline?: string | null;
  training?: { note?: string | null } | null;
  note?: string | null;
} | null;

const WEEK_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

function timeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function kickerDate(): string {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export default function TodayPage() {
  const [, setLocation] = useLocation();

  const { data: dashboard } = useQuery<DashboardResp>({ queryKey: ["/api/dashboard"] });
  const { data: adherence } = useQuery<AdherenceResp>({ queryKey: ["/api/adherence"] });
  const { data: recovery } = useQuery<RecoveryTodayResp>({ queryKey: ["/api/recovery/today"] });
  const { data: synthesis } = useQuery<SynthesisResp>({ queryKey: ["/api/daily-synthesis"] });
  const { data: profile } = useQuery<{ name: string | null } | null>({ queryKey: ["/api/profile"] });
  const { data: unread } = useQuery<{ count: number }>({ queryKey: ["/api/inbox/unread-count"] });
  const { data: supplements } = useQuery<Array<{ id: number; takenToday: boolean }>>({ queryKey: ["/api/supplements"] });

  const ctx = recovery?.context;
  const readiness = ctx?.readiness ?? null;
  const readinessLabel = ctx?.readinessLevel
    ? ctx.readinessLevel.charAt(0).toUpperCase() + ctx.readinessLevel.slice(1)
    : readiness != null ? (readiness >= 70 ? "Primed" : readiness >= 45 ? "Steady" : "Guarded") : null;

  const firstName = profile?.name?.split(" ")[0] ?? "athlete";
  const readNote = synthesis?.training?.note ?? synthesis?.headline ?? synthesis?.note ?? null;

  const session = dashboard?.activeProgram && dashboard.program
    ? {
        name: dashboard.program.name,
        meta: `Week ${dashboard.activeProgram.currentWeek} · Day ${dashboard.activeProgram.currentDay} · ${dashboard.todayExercises?.length ?? 0} exercises`,
      }
    : null;

  // Trailing-7-day load from recent workouts (volume by day, today last).
  const loadByDay: (number | null)[] = (() => {
    const out = new Array<number>(7).fill(0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (const w of dashboard?.recentWorkouts ?? []) {
      if (!w.completedAt) continue;
      const d = new Date(w.completedAt); d.setHours(0, 0, 0, 0);
      const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
      if (diff >= 0 && diff < 7) out[6 - diff] += w.volume || 1;
    }
    return out;
  })();
  const dayLabels = (() => {
    const labels: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      labels.push(WEEK_LABELS[(d.getDay() + 6) % 7]);
    }
    return labels;
  })();

  const suppsDue = (supplements ?? []).filter(s => !s.takenToday).length;

  return (
    <div style={{ background: AV.bg, minHeight: "100vh", paddingBottom: 96 }} data-testid="page-today">
      <AHeader
        kicker={kickerDate()}
        title={`${timeGreeting()}, ${firstName}.`}
        sub={readNote ?? (session ? `${readinessLabel ?? "Recovery"} — ${session.name} on deck.` : null)}
      />

      <div style={{ padding: "0 22px", display: "flex", flexDirection: "column", gap: 12 }}>
        {/* Recovery hero */}
        <APanel pad={20} testId="panel-recovery-hero">
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <ARing value={readiness} size={108} label={readinessLabel} testId="ring-readiness" />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
              <AMetric label="HRV" value={ctx?.hrv != null ? Math.round(ctx.hrv) : "—"} unit="ms" testId="metric-hrv" />
              <AMetric label="Sleep" value={ctx?.sleep != null ? ctx.sleep.toFixed(1) : "—"} unit="h" testId="metric-sleep" />
              <AMetric label="Streak" value={adherence?.currentStreak ?? "—"} unit="days" testId="metric-streak" />
            </div>
          </div>
        </APanel>

        {/* Today's session */}
        <APanel pad={0} style={{ overflow: "hidden" }} testId="panel-session">
          <div style={{ padding: "18px 18px 14px" }}>
            <ALabel>{session ? "Today's session" : "No program assigned"}</ALabel>
            <div style={{
              fontFamily: AV.display,
              fontStyle: "var(--font-display-style, normal)" as React.CSSProperties["fontStyle"],
              fontSize: 20, color: AV.t1, marginTop: 6, letterSpacing: "-0.01em",
            }} data-testid="text-session-name">
              {session ? session.name : "Browse programs to begin"}
            </div>
            <div style={{ fontFamily: AV.data, fontSize: 11, color: AV.t2, marginTop: 4 }}>
              {session ? session.meta : "Pick a plan from the library, or generate one tailored to your goals."}
            </div>
            {session && dashboard!.todayExercises.length > 0 && (
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
                {dashboard!.todayExercises.slice(0, 3).map((ex, i, arr) => (
                  <div key={ex.id} style={{
                    display: "flex", justifyContent: "space-between", padding: "8px 0",
                    borderBottom: i < arr.length - 1 ? `1px solid ${AV.line}` : "none",
                  }}>
                    <span style={{ fontFamily: AV.body, fontSize: 13, color: AV.t1 }}>{ex.name}</span>
                    <span style={{ fontFamily: AV.data, fontSize: 11, color: AV.t3 }}>{ex.sets} × {ex.reps}</span>
                  </div>
                ))}
                {dashboard!.todayExercises.length > 3 && (
                  <div style={{ fontFamily: AV.data, fontSize: 10, color: AV.t3, paddingTop: 8 }}>
                    +{dashboard!.todayExercises.length - 3} more
                  </div>
                )}
              </div>
            )}
          </div>
          <ASplitActions
            secondaryLabel={session ? "Preview" : undefined}
            onSecondary={() => setLocation("/customize-plan")}
            primaryLabel={session ? "Begin session" : "Browse programs"}
            onPrimary={() => setLocation(session ? "/workout" : "/programs")}
            primaryTestId="button-begin-session"
          />
        </APanel>

        {/* Today's read */}
        {readNote && (
          <APanel pad={18} testId="panel-todays-read">
            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ width: 28, height: 28, borderRadius: 8, background: AV.chip, display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 28px" }}>
                <AIcon name="sparkle" size={14} color={AV.accent} />
              </div>
              <div style={{ flex: 1 }}>
                <ALabel>Today's read</ALabel>
                <div style={{ fontFamily: AV.body, fontSize: 13, color: AV.t1, marginTop: 6, lineHeight: 1.5 }}>
                  {readNote}
                </div>
              </div>
            </div>
          </APanel>
        )}

        {/* Training load */}
        <APanel pad={18} testId="panel-training-load">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <ALabel>Training load · 7-day</ALabel>
            <span style={{ fontFamily: AV.data, fontSize: 11, color: AV.t3 }}>
              {adherence ? `${adherence.totalWorkouts} sessions total` : ""}
            </span>
          </div>
          <div style={{ marginTop: 16 }}>
            <AWeekBars values={loadByDay} labels={dayLabels} />
          </div>
        </APanel>

        {/* Inbox + Supplements row */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Link href="/inbox">
            <APanel pad={16} style={{ cursor: "pointer", height: "100%" }} testId="panel-inbox">
              <ALabel>Inbox</ALabel>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 8 }}>
                <span style={{ fontFamily: AV.data, fontSize: 22, color: AV.t1, fontWeight: 500 }}>{unread?.count ?? 0}</span>
                <span style={{ fontFamily: AV.data, fontSize: 11, color: AV.t3 }}>unread</span>
              </div>
            </APanel>
          </Link>
          <Link href="/nutrition-classic?tab=supplements">
            <APanel pad={16} style={{ cursor: "pointer", height: "100%" }} testId="panel-supplements">
              <ALabel>Supplements</ALabel>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 8 }}>
                <span style={{ fontFamily: AV.data, fontSize: 22, color: suppsDue > 0 ? AV.warn : AV.t1, fontWeight: 500 }}>{suppsDue}</span>
                <span style={{ fontFamily: AV.data, fontSize: 11, color: AV.t3 }}>due today</span>
              </div>
            </APanel>
          </Link>
        </div>
      </div>
    </div>
  );
}
