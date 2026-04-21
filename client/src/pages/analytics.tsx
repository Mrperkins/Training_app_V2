import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { C, Ic, Label, Num, tint, type IconName } from "@/lib/volt";
import { useLocation } from "wouter";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";

interface StrengthCurve {
  exerciseId: number;
  exerciseName: string;
  muscleGroup: string;
  dataPoints: Array<{ date: string; weight: number; reps: number; e1rm: number }>;
  bestE1rm: number;
  latestE1rm: number;
  progression: number;
}

interface AnalyticsData {
  volumeHistory: Array<Record<string, any>>;
  totalVolumeHistory: Array<{ week: string; volume: number }>;
  strengthCurves: Record<string, StrengthCurve>;
  muscleGroups: string[];
  totalWorkouts: number;
}

const MUSCLE_COLORS: Record<string, string> = {
  chest: "#ef4444",
  back: "#3b82f6",
  shoulders: "#f59e0b",
  quads: "#10b981",
  hamstrings: "#8b5cf6",
  glutes: "#ec4899",
  biceps: "#06b6d4",
  triceps: "#f97316",
  calves: "#84cc16",
  core: "#6366f1",
  traps: "#14b8a6",
  full_body: "#a855f7",
};

const MUSCLE_LABELS: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  quads: "Quadriceps",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  biceps: "Biceps",
  triceps: "Triceps",
  calves: "Calves",
  core: "Core",
  traps: "Traps",
  full_body: "Full Body",
};

function formatWeek(w: string) {
  const d = new Date(w + "T00:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDate(d: string) {
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function StatCard({ label, value, sub, icon, trend }: {
  label: string; value: string | number; sub?: string;
  icon: IconName; trend?: number;
}) {
  const slug = label.toLowerCase().replace(/\s/g, "-");
  const trendColor = trend !== undefined && trend > 0 ? C.emerald : C.crimson;
  const iconName: IconName = icon;
  return (
    <div
      data-testid={`card-stat-${slug}`}
      style={{
        background: C.ink2, border: `1px solid ${C.seam}`,
        borderLeft: `2px solid ${C.volt}`, padding: 14,
        display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8,
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <Label>{label}</Label>
        <div
          data-testid={`text-stat-${slug}`}
          style={{ marginTop: 6, fontVariantNumeric: "tabular-nums" }}
        >
          <Num size={26}>{value}</Num>
        </div>
        {sub && (
          <div style={{ color: C.t4, fontSize: 10, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>{sub}</div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <div style={{
          width: 28, height: 28, background: tint(C.volt, 8),
          border: `1px solid ${tint(C.volt, 16)}`,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        }}>
          <Ic n={iconName} sz={14} col={C.volt} />
        </div>
        {trend !== undefined && trend !== 0 && (
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 2,
            padding: "1px 5px", border: `1px solid ${tint(trendColor, 24)}`,
            color: trendColor, fontSize: 9, fontWeight: 700,
            fontVariantNumeric: "tabular-nums", fontFamily: "'DM Sans',sans-serif",
          }}>
            {trend > 0 ? "+" : ""}{trend}%
          </span>
        )}
      </div>
    </div>
  );
}

function SegBtn({
  active, onClick, children, testId, flex,
}: { active: boolean; onClick: () => void; children: React.ReactNode; testId?: string; flex?: boolean }) {
  return (
    <button
      onClick={onClick}
      data-testid={testId}
      style={{
        ...(flex ? { flex: 1 } : {}),
        background: active ? tint(C.volt, 8) : C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: active ? `2px solid ${C.volt}` : `1px solid ${C.seam}`,
        color: active ? C.t1 : C.t3,
        padding: "8px 12px",
        fontSize: 11, fontWeight: 700, letterSpacing: 0.6,
        textTransform: "uppercase",
        fontFamily: "'DM Sans',sans-serif",
        cursor: "pointer",
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
      }}
    >
      {children}
    </button>
  );
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-lg text-xs">
      <p className="font-semibold text-foreground mb-1.5">{label}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
          <span className="text-muted-foreground">{p.name}:</span>
          <span className="font-medium text-foreground">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

type ComparisonPeriod = "week" | "month" | "30days";

interface PeriodStats {
  label: string;
  totalVolume: number;
  workouts: number;
  avgSetsPerWorkout: number;
  bestE1rm: number;
}

function getDateRange(period: ComparisonPeriod): { currentStart: Date; currentEnd: Date; priorStart: Date; priorEnd: Date } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (period === "week") {
    const dayOfWeek = today.getDay();
    const currentStart = new Date(today);
    currentStart.setDate(today.getDate() - dayOfWeek);
    const currentEnd = new Date(today);
    const priorEnd = new Date(currentStart);
    priorEnd.setDate(priorEnd.getDate() - 1);
    const priorStart = new Date(priorEnd);
    priorStart.setDate(priorStart.getDate() - 6);
    return { currentStart, currentEnd, priorStart, priorEnd };
  }

  if (period === "month") {
    const currentStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const currentEnd = new Date(today);
    const priorEnd = new Date(currentStart);
    priorEnd.setDate(priorEnd.getDate() - 1);
    const priorStart = new Date(priorEnd.getFullYear(), priorEnd.getMonth(), 1);
    return { currentStart, currentEnd, priorStart, priorEnd };
  }

  const currentEnd = new Date(today);
  const currentStart = new Date(today);
  currentStart.setDate(currentStart.getDate() - 29);
  const priorEnd = new Date(currentStart);
  priorEnd.setDate(priorEnd.getDate() - 1);
  const priorStart = new Date(priorEnd);
  priorStart.setDate(priorStart.getDate() - 29);
  return { currentStart, currentEnd, priorStart, priorEnd };
}

function isDateInRange(dateStr: string, start: Date, end: Date): boolean {
  const d = new Date(dateStr + "T00:00:00");
  return d >= start && d <= end;
}

function computePeriodStats(
  totalVolumeHistory: Array<{ week: string; volume: number }>,
  strengthCurves: Record<string, StrengthCurve>,
  start: Date,
  end: Date,
  label: string
): PeriodStats {
  const matchingWeeks = totalVolumeHistory.filter(w => isDateInRange(w.week, start, end));
  const totalVolume = matchingWeeks.reduce((s, w) => s + w.volume, 0);
  const workouts = matchingWeeks.length;

  let bestE1rm = 0;
  let totalSets = 0;
  let workoutDates = new Set<string>();

  for (const curve of Object.values(strengthCurves)) {
    for (const dp of curve.dataPoints) {
      if (isDateInRange(dp.date, start, end)) {
        if (dp.e1rm > bestE1rm) bestE1rm = dp.e1rm;
        totalSets++;
        workoutDates.add(dp.date);
      }
    }
  }

  const uniqueWorkouts = workoutDates.size || workouts;
  const avgSetsPerWorkout = uniqueWorkouts > 0 ? Math.round((totalSets / uniqueWorkouts) * 10) / 10 : 0;

  return { label, totalVolume, workouts: uniqueWorkouts || workouts, avgSetsPerWorkout, bestE1rm: Math.round(bestE1rm) };
}

function pctChange(current: number, prior: number): number {
  if (prior === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - prior) / prior) * 100);
}

function ComparisonBar({ label, currentVal, priorVal, unit }: {
  label: string; currentVal: number; priorVal: number; unit: string;
}) {
  const max = Math.max(currentVal, priorVal, 1);
  const change = pctChange(currentVal, priorVal);

  return (
    <div className="space-y-2" data-testid={`comparison-bar-${label.toLowerCase().replace(/\s/g, "-")}`}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium">{label}</p>
        {change !== 0 && (
          <span
            className="text-[9px]"
            style={{
              display: "inline-flex", alignItems: "center", gap: 3,
              padding: "2px 6px",
              background: tint(change > 0 ? C.emerald : C.crimson, 12),
              color: change > 0 ? C.emerald : C.crimson,
              fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase",
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            <Ic n="trend" sz={9} col={change > 0 ? C.emerald : C.crimson} sx={change > 0 ? {} : { transform: "scaleY(-1)" }} />
            {change > 0 ? "+" : ""}{change}%
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <div className="text-[10px] text-muted-foreground w-16 shrink-0">Current</div>
          <div className="flex-1 h-4 bg-muted rounded-sm overflow-hidden">
            <div
              className="h-full bg-primary rounded-sm transition-all duration-500"
              style={{ width: `${(currentVal / max) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-semibold tabular-nums w-16 text-right">{currentVal.toLocaleString()} {unit}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-[10px] text-muted-foreground w-16 shrink-0">Prior</div>
          <div className="flex-1 h-4 bg-muted rounded-sm overflow-hidden">
            <div
              className="h-full bg-muted-foreground/30 rounded-sm transition-all duration-500"
              style={{ width: `${(priorVal / max) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-semibold tabular-nums w-16 text-right">{priorVal.toLocaleString()} {unit}</span>
        </div>
      </div>
    </div>
  );
}

function ProgressComparison({ data }: { data: AnalyticsData }) {
  const [period, setPeriod] = useState<ComparisonPeriod>("week");

  const comparison = useMemo(() => {
    const { currentStart, currentEnd, priorStart, priorEnd } = getDateRange(period);
    const current = computePeriodStats(data.totalVolumeHistory, data.strengthCurves, currentStart, currentEnd, "Current");
    const prior = computePeriodStats(data.totalVolumeHistory, data.strengthCurves, priorStart, priorEnd, "Prior");
    return { current, prior };
  }, [data, period]);

  const periodLabels: Record<ComparisonPeriod, string> = {
    week: "This Week vs Last Week",
    month: "This Month vs Last Month",
    "30days": "Last 30 Days vs Prior 30 Days",
  };

  const periodOptions: { id: ComparisonPeriod; label: string }[] = [
    { id: "week", label: "Week" },
    { id: "month", label: "Month" },
    { id: "30days", label: "30 Days" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="section-progress-comparison">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Ic n="trend" sz={14} col={C.volt} />
        <h2
          style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}
          data-testid="text-progress-comparison-title"
        >Progress Comparison</h2>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} data-testid="tabs-comparison-period">
        {periodOptions.map(p => {
          const active = period === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              data-testid={`button-period-${p.id}`}
              style={{
                background: active ? tint(C.volt, 8) : C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: active ? `2px solid ${C.volt}` : `1px solid ${C.seam}`,
                color: active ? C.t1 : C.t3,
                padding: "5px 12px", cursor: "pointer", fontSize: 10,
                fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div
        data-testid="card-progress-comparison"
        style={{
          background: C.ink2, border: `1px solid ${C.seam}`,
          borderLeft: `2px solid ${C.volt}`, padding: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
          <Ic n="arrow" sz={11} col={C.t4} />
          <Label data-testid="text-comparison-period-label">
            {periodLabels[period]}
          </Label>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, background: C.seam, marginBottom: 16 }}>
          <div style={{ background: tint(C.volt, 6), padding: 12, textAlign: "center" }}>
            <Label>Current Period</Label>
            <div data-testid="text-current-volume" style={{ marginTop: 6, display: "flex", justifyContent: "center" }}>
              <Num size={22} color={C.t1}>
                {comparison.current.totalVolume >= 1000
                  ? `${Math.round(comparison.current.totalVolume / 1000)}k`
                  : comparison.current.totalVolume}
              </Num>
            </div>
            <div style={{ color: C.t4, fontSize: 10, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>lbs volume</div>
          </div>
          <div style={{ background: C.ink2, padding: 12, textAlign: "center" }}>
            <Label>Prior Period</Label>
            <div data-testid="text-prior-volume" style={{ marginTop: 6, display: "flex", justifyContent: "center" }}>
              <Num size={22} color={C.t2}>
                {comparison.prior.totalVolume >= 1000
                  ? `${Math.round(comparison.prior.totalVolume / 1000)}k`
                  : comparison.prior.totalVolume}
              </Num>
            </div>
            <div style={{ color: C.t4, fontSize: 10, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>lbs volume</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <ComparisonBar
            label="Total Volume"
            currentVal={comparison.current.totalVolume}
            priorVal={comparison.prior.totalVolume}
            unit="lbs"
          />
          <ComparisonBar
            label="Workouts"
            currentVal={comparison.current.workouts}
            priorVal={comparison.prior.workouts}
            unit=""
          />
          <ComparisonBar
            label="Avg Sets / Workout"
            currentVal={comparison.current.avgSetsPerWorkout}
            priorVal={comparison.prior.avgSetsPerWorkout}
            unit=""
          />
          <ComparisonBar
            label="Best e1RM"
            currentVal={comparison.current.bestE1rm}
            priorVal={comparison.prior.bestE1rm}
            unit="lbs"
          />
        </div>
      </div>
    </div>
  );
}

type ViewMode = "volume" | "strength";
type VolumeChartType = "stacked" | "total";

type ToolItem = { href: string; icIc: string; label: string; color: string };

const TRACKING_TOOLS: ToolItem[] = [
  { href: "/body", icIc: "scale", label: "Body Comp", color: C.emerald },
  { href: "/nutrition", icIc: "drop", label: "Nutrition", color: C.emerald },
  { href: "/volume", icIc: "bar", label: "Volume", color: C.sapphire },
  { href: "/records", icIc: "trophy", label: "Records", color: C.orchid },
];

const PROGRESS_TOOLS: ToolItem[] = [
  { href: "/report-card", icIc: "trophy", label: "Report Card", color: C.volt },
  { href: "/challenges", icIc: "trophy", label: "Challenges", color: C.amber },
  { href: "/recomp", icIc: "activity", label: "Recomp", color: C.emerald },
];

export default function Analytics() {
  const [, setLocation] = useLocation();
  const [viewMode, setViewMode] = useState<ViewMode>("volume");
  const [volumeChartType, setVolumeChartType] = useState<VolumeChartType>("stacked");
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const [expandedExercises, setExpandedExercises] = useState<Set<string>>(new Set());
  const [strengthFilter, setStrengthFilter] = useState<string>("all");

  const { data, isLoading } = useQuery<AnalyticsData>({
    queryKey: ["/api/analytics/overview"],
  });

  const strengthEntries = useMemo(() => {
    if (!data?.strengthCurves) return [];
    return Object.values(data.strengthCurves)
      .filter(c => strengthFilter === "all" || c.muscleGroup === strengthFilter)
      .sort((a, b) => b.bestE1rm - a.bestE1rm);
  }, [data, strengthFilter]);

  const availableMusclesForStrength = useMemo(() => {
    if (!data?.strengthCurves) return [];
    const groups = new Set(Object.values(data.strengthCurves).map(c => c.muscleGroup));
    return Array.from(groups).sort();
  }, [data]);

  const volumeChartData = useMemo(() => {
    if (!data?.volumeHistory) return [];
    return data.volumeHistory.map(entry => ({
      ...entry,
      week: formatWeek(entry.week),
    }));
  }, [data]);

  const totalVolumeChartData = useMemo(() => {
    if (!data?.totalVolumeHistory) return [];
    return data.totalVolumeHistory.map(entry => ({
      ...entry,
      week: formatWeek(entry.week),
      volumeK: Math.round(entry.volume / 1000),
    }));
  }, [data]);

  const summaryStats = useMemo(() => {
    if (!data) return null;
    const totalVolume = data.totalVolumeHistory.reduce((s, w) => s + w.volume, 0);
    const weeks = data.volumeHistory.length;
    const avgVolumePerWeek = weeks > 0 ? Math.round(totalVolume / weeks) : 0;

    let topExercise = { name: "N/A", e1rm: 0 };
    for (const c of Object.values(data.strengthCurves)) {
      if (c.bestE1rm > topExercise.e1rm) {
        topExercise = { name: c.exerciseName, e1rm: c.bestE1rm };
      }
    }

    const progressingExercises = Object.values(data.strengthCurves).filter(c => c.progression > 0).length;

    return { totalVolume, weeks, avgVolumePerWeek, topExercise, progressingExercises };
  }, [data]);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-4 w-64" />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-md" />)}
        </div>
        <Skeleton className="h-64 rounded-md" />
        <Skeleton className="h-64 rounded-md" />
      </div>
    );
  }

  if (!data) return null;

  const hasData = data.totalWorkouts > 0;

  const toggleExercise = (name: string) => {
    setExpandedExercises(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  };

  const renderToolRow = (tool: typeof TRACKING_TOOLS[number]) => (
    <button
      key={tool.href}
      onClick={() => setLocation(tool.href)}
      data-testid={`tool-${tool.label.toLowerCase().replace(/\s+/g, "-")}`}
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: 12,
        padding: "12px 14px", background: C.ink2, border: "none",
        cursor: "pointer", textAlign: "left",
      }}
    >
      <div style={{ width: 3, height: 24, background: tool.color, flexShrink: 0 }} />
      <div style={{
        width: 26, height: 26, background: tint(tool.color, 8),
        border: `1px solid ${tint(tool.color, 16)}`,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      }}>
        <Ic n={tool.icIc} sz={13} col={tool.color} />
      </div>
      <span style={{ flex: 1, color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
        {tool.label}
      </span>
      <Ic n="chevR" sz={12} col={C.t4} />
    </button>
  );

  return (
    <div style={{ padding: "16px 20px 96px", maxWidth: 512, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1
          data-testid="text-analytics-title"
          style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.5 }}
        >Progress</h1>
        <div
          data-testid="text-analytics-subtitle"
          style={{ color: C.t3, fontSize: 13, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}
        >Volume progression &amp; strength curves</div>
      </div>

      <div data-testid="nav-progress-links" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div>
          <Label style={{ marginBottom: 10 }} ><span data-testid="text-section-tracking">Tracking</span></Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
            {TRACKING_TOOLS.map(renderToolRow)}
          </div>
        </div>
        <div>
          <Label style={{ marginBottom: 10 }}><span data-testid="text-section-progress">Progress</span></Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
            {PROGRESS_TOOLS.map(renderToolRow)}
          </div>
        </div>
      </div>

      {!hasData ? (
        <div
          data-testid="card-analytics-empty"
          style={{
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderLeft: `2px solid ${C.volt}`,
            padding: "48px 20px", textAlign: "center",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 14,
          }}
        >
          <div style={{
            width: 48, height: 48, background: tint(C.volt, 8),
            border: `1px solid ${tint(C.volt, 16)}`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Ic n="bar" sz={22} col={C.volt} />
          </div>
          <div>
            <div style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700, lineHeight: 1.1 }}>
              No workout data yet
            </div>
            <div style={{ color: C.t4, fontSize: 12, marginTop: 6, fontFamily: "'DM Sans',sans-serif" }}>
              Complete workouts to see your analytics here
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              label="Total Workouts"
              value={data.totalWorkouts}
              sub={`Over ${summaryStats?.weeks || 0} weeks`}
              icon="trophy"
            />
            <StatCard
              label="Avg Volume/Week"
              value={`${Math.round((summaryStats?.avgVolumePerWeek || 0) / 1000)}k`}
              sub="lbs per week"
              icon="bar"
            />
            <StatCard
              label="Total Volume"
              value={`${Math.round((summaryStats?.totalVolume || 0) / 1000)}k`}
              sub="lbs lifted all-time"
              icon="scale"
            />
            <StatCard
              label="Progressing"
              value={summaryStats?.progressingExercises || 0}
              sub="exercises trending up"
              icon="trend"
            />
          </div>

          <div style={{ display: "flex", gap: 1, background: C.seam }} data-testid="tabs-analytics-mode">
            <SegBtn
              active={viewMode === "volume"}
              onClick={() => setViewMode("volume")}
              testId="button-tab-volume"
              flex
            >
              <Ic n="bar" sz={13} col={viewMode === "volume" ? C.volt : C.t3} />
              Volume
            </SegBtn>
            <SegBtn
              active={viewMode === "strength"}
              onClick={() => setViewMode("strength")}
              testId="button-tab-strength"
              flex
            >
              <Ic n="activity" sz={13} col={viewMode === "strength" ? C.volt : C.t3} />
              Strength
            </SegBtn>
          </div>

          {viewMode === "volume" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <h2
                  data-testid="text-volume-section-title"
                  style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}
                >Volume Progression</h2>
                <div style={{ display: "flex", gap: 1, background: C.seam }}>
                  <SegBtn
                    active={volumeChartType === "stacked"}
                    onClick={() => setVolumeChartType("stacked")}
                    testId="button-chart-stacked"
                  >By Muscle</SegBtn>
                  <SegBtn
                    active={volumeChartType === "total"}
                    onClick={() => setVolumeChartType("total")}
                    testId="button-chart-total"
                  >Total</SegBtn>
                </div>
              </div>

              {volumeChartType === "stacked" ? (
                <div
                  data-testid="card-volume-stacked-chart"
                  style={{
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `2px solid ${C.volt}`, padding: "14px 12px 12px",
                  }}
                >
                    <Label style={{ marginBottom: 12 }}>Weekly Volume by Muscle Group (lbs)</Label>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={volumeChartData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                          <XAxis
                            dataKey="week"
                            tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(v: number) => v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`}
                          />
                          <Tooltip content={<CustomTooltip />} />
                          {data.muscleGroups.map(mg => (
                            <Bar
                              key={mg}
                              dataKey={mg}
                              stackId="volume"
                              fill={MUSCLE_COLORS[mg] || "#888"}
                              name={MUSCLE_LABELS[mg] || mg}
                              radius={mg === data.muscleGroups[data.muscleGroups.length - 1] ? [2, 2, 0, 0] : [0, 0, 0, 0]}
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", columnGap: 12, rowGap: 4, marginTop: 12 }}>
                      {data.muscleGroups.map(mg => (
                        <button
                          key={mg}
                          onClick={() => setSelectedMuscle(selectedMuscle === mg ? null : mg)}
                          data-testid={`button-legend-${mg}`}
                          style={{
                            display: "inline-flex", alignItems: "center", gap: 4,
                            background: "transparent", border: "none", padding: 0, cursor: "pointer",
                            opacity: selectedMuscle && selectedMuscle !== mg ? 0.3 : 1,
                            transition: "opacity 0.2s",
                          }}
                        >
                          <div style={{ width: 8, height: 8, background: MUSCLE_COLORS[mg] || "#888" }} />
                          <span style={{ color: C.t4, fontSize: 9, fontFamily: "'DM Sans',sans-serif" }}>{MUSCLE_LABELS[mg] || mg}</span>
                        </button>
                      ))}
                    </div>
                </div>
              ) : (
                <div
                  data-testid="card-volume-total-chart"
                  style={{
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `2px solid ${C.volt}`, padding: "14px 12px 12px",
                  }}
                >
                    <Label style={{ marginBottom: 12 }}>Total Weekly Volume (lbs)</Label>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={totalVolumeChartData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                          <defs>
                            <linearGradient id="volumeGradient" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                              <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                          <XAxis
                            dataKey="week"
                            tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(v: number) => `${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`}
                          />
                          <Tooltip content={<CustomTooltip />} />
                          <Area
                            type="monotone"
                            dataKey="volume"
                            stroke="hsl(var(--primary))"
                            fill="url(#volumeGradient)"
                            strokeWidth={2}
                            name="Volume (lbs)"
                            dot={{ r: 3, fill: "hsl(var(--primary))" }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                </div>
              )}

              {selectedMuscle && (
                <div
                  data-testid={`card-muscle-detail-${selectedMuscle}`}
                  style={{
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `2px solid ${MUSCLE_COLORS[selectedMuscle] || C.volt}`, padding: "14px 12px 12px",
                  }}
                >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                      <Label color={C.t2}>{MUSCLE_LABELS[selectedMuscle] || selectedMuscle} — Weekly Volume</Label>
                      <button
                        onClick={() => setSelectedMuscle(null)}
                        data-testid="button-close-muscle-detail"
                        style={{
                          background: "transparent", border: "none", cursor: "pointer",
                          color: C.t3, fontSize: 10, fontWeight: 700, letterSpacing: 1,
                          textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
                          display: "inline-flex", alignItems: "center", gap: 4, padding: 0,
                        }}
                      >
                        <Ic n="close" sz={11} col={C.t3} />
                        Close
                      </button>
                    </div>
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={volumeChartData.map(d => ({ week: d.week, volume: (d as any)[selectedMuscle] || 0 }))}
                          margin={{ top: 5, right: 5, left: -15, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                          <XAxis dataKey="week" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} tickFormatter={(v: number) => v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`} />
                          <Tooltip content={<CustomTooltip />} />
                          <Line
                            type="monotone"
                            dataKey="volume"
                            stroke={MUSCLE_COLORS[selectedMuscle] || "#888"}
                            strokeWidth={2}
                            dot={{ r: 4, fill: MUSCLE_COLORS[selectedMuscle] || "#888" }}
                            name="Volume (lbs)"
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                </div>
              )}
            </div>
          )}

          {viewMode === "strength" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <h2
                  data-testid="text-strength-section-title"
                  style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}
                >Strength Curves</h2>
                <p style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>Estimated 1RM over time</p>
              </div>

              {availableMusclesForStrength.length > 1 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} data-testid="filter-muscle-group">
                  <SegBtn
                    active={strengthFilter === "all"}
                    onClick={() => setStrengthFilter("all")}
                    testId="button-filter-all"
                  >All</SegBtn>
                  {availableMusclesForStrength.map(mg => (
                    <SegBtn
                      key={mg}
                      active={strengthFilter === mg}
                      onClick={() => setStrengthFilter(mg)}
                      testId={`button-filter-${mg}`}
                    >{MUSCLE_LABELS[mg] || mg}</SegBtn>
                  ))}
                </div>
              )}

              {strengthEntries.length === 0 ? (
                <div
                  data-testid="card-strength-empty"
                  style={{
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `2px solid ${C.volt}`,
                    padding: "48px 20px", textAlign: "center",
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 12,
                  }}
                >
                  <div style={{
                    width: 40, height: 40, background: tint(C.volt, 8),
                    border: `1px solid ${tint(C.volt, 16)}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Ic n="activity" sz={18} col={C.volt} />
                  </div>
                  <div>
                    <div style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 16, fontWeight: 700, lineHeight: 1.1 }}>
                      No strength data available
                    </div>
                    <div style={{ color: C.t4, fontSize: 11, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
                      Log workouts with weight to see strength curves
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {strengthEntries.map(curve => {
                    const isExpanded = expandedExercises.has(curve.exerciseName);
                    const color = MUSCLE_COLORS[curve.muscleGroup] || "#6366f1";

                    const progColor = curve.progression > 0 ? C.emerald : C.crimson;
                    return (
                      <div
                        key={curve.exerciseName}
                        data-testid={`card-strength-${curve.exerciseId}`}
                        style={{
                          background: C.ink2, border: `1px solid ${C.seam}`,
                          borderLeft: `2px solid ${color}`,
                        }}
                      >
                          <button
                            onClick={() => toggleExercise(curve.exerciseName)}
                            data-testid={`button-toggle-exercise-${curve.exerciseId}`}
                            style={{
                              width: "100%", textAlign: "left", padding: 14,
                              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                              background: "transparent", border: "none", cursor: "pointer",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                              <div style={{ minWidth: 0 }}>
                                <div
                                  data-testid={`text-exercise-name-${curve.exerciseId}`}
                                  style={{ color: C.t1, fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans',sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                                >
                                  {curve.exerciseName}
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                                  <span style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>{MUSCLE_LABELS[curve.muscleGroup] || curve.muscleGroup}</span>
                                  <span style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>{curve.dataPoints.length} sessions</span>
                                </div>
                              </div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                              <div style={{ textAlign: "right" }}>
                                <div data-testid={`text-e1rm-${curve.exerciseId}`} style={{ fontVariantNumeric: "tabular-nums" }}>
                                  <Num size={24} color={color}>{Math.round(curve.bestE1rm)}</Num>
                                </div>
                                <div style={{ color: C.t4, fontSize: 9, fontFamily: "'DM Sans',sans-serif", marginTop: 1 }}>best e1RM</div>
                              </div>
                              {curve.progression !== 0 && (
                                <span
                                  data-testid={`badge-progression-${curve.exerciseId}`}
                                  style={{
                                    display: "inline-flex", alignItems: "center", gap: 2,
                                    padding: "1px 5px", border: `1px solid ${tint(progColor, 24)}`,
                                    color: progColor, fontSize: 9, fontWeight: 700,
                                    fontVariantNumeric: "tabular-nums", fontFamily: "'DM Sans',sans-serif",
                                  }}
                                >
                                  <Ic n="trend" sz={9} col={progColor} sx={curve.progression > 0 ? {} : { transform: "scaleY(-1)" }} />
                                  {curve.progression > 0 ? "+" : ""}{curve.progression}%
                                </span>
                              )}
                              <Ic n="chevD" sz={14} col={C.t4} sx={isExpanded ? { transform: "rotate(180deg)" } : {}} />
                            </div>
                          </button>

                          {isExpanded && (
                            <div style={{ padding: "0 14px 14px" }}>
                              <div className="h-48 mt-1">
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={curve.dataPoints.map(dp => ({
                                    ...dp,
                                    date: formatDate(dp.date),
                                  }))} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                                    <YAxis tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Line
                                      type="monotone"
                                      dataKey="e1rm"
                                      stroke={color}
                                      strokeWidth={2}
                                      dot={{ r: 3, fill: color }}
                                      name="Est. 1RM (lbs)"
                                    />
                                    <Line
                                      type="monotone"
                                      dataKey="weight"
                                      stroke={color}
                                      strokeWidth={1}
                                      strokeDasharray="4 4"
                                      dot={false}
                                      name="Weight (lbs)"
                                      opacity={0.5}
                                    />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, padding: "0 4px" }}>
                                <div style={{ textAlign: "center" }}>
                                  <p style={{ color: C.t2, fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums", fontFamily: "'Rajdhani',sans-serif" }}>{Math.round(curve.dataPoints[0].e1rm)}</p>
                                  <p style={{ color: C.t4, fontSize: 9, fontFamily: "'DM Sans',sans-serif" }}>First e1RM</p>
                                </div>
                                <div style={{ flex: 1, margin: "0 12px", height: 1, background: C.seam, position: "relative" }}>
                                  <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)" }}>
                                    <Ic n="arrow" sz={11} col={curve.progression >= 0 ? C.emerald : C.crimson} />
                                  </div>
                                </div>
                                <div style={{ textAlign: "center" }}>
                                  <p style={{ color: C.t2, fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums", fontFamily: "'Rajdhani',sans-serif" }}>{Math.round(curve.latestE1rm)}</p>
                                  <p style={{ color: C.t4, fontSize: 9, fontFamily: "'DM Sans',sans-serif" }}>Latest e1RM</p>
                                </div>
                                <div style={{ flex: 1, margin: "0 12px", height: 1, background: C.seam }} />
                                <div style={{ textAlign: "center" }}>
                                  <p style={{ color: C.t2, fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums", fontFamily: "'Rajdhani',sans-serif" }}>{Math.round(curve.bestE1rm)}</p>
                                  <p style={{ color: C.t4, fontSize: 9, fontFamily: "'DM Sans',sans-serif" }}>Best e1RM</p>
                                </div>
                              </div>
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
              )}

              {summaryStats?.topExercise && summaryStats.topExercise.e1rm > 0 && (
                <div
                  data-testid="card-top-lift"
                  style={{
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `2px solid ${C.amber}`, padding: 14,
                  }}
                >
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{
                        width: 40, height: 40, background: tint(C.amber, 8),
                        border: `1px solid ${tint(C.amber, 16)}`,
                        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                      }}>
                        <Ic n="trophy" sz={20} col={C.amber} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <Label>Strongest Lift</Label>
                        <p style={{ color: C.t1, fontSize: 13, fontWeight: 700, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>{summaryStats.topExercise.name}</p>
                        <p style={{ color: C.t4, fontSize: 11, marginTop: 2, fontFamily: "'DM Sans',sans-serif" }}>{Math.round(summaryStats.topExercise.e1rm)} lbs estimated 1RM</p>
                      </div>
                    </div>
                </div>
              )}
            </div>
          )}

          <ProgressComparison data={data} />
        </>
      )}
    </div>
  );
}
