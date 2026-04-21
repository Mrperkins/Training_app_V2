import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  BarChart3, TrendingUp, TrendingDown, Dumbbell, Activity,
  ChevronDown, ChevronUp, ArrowUpRight, Weight, Layers,
  GitCompare, ArrowLeftRight, Scale, Apple, Trophy, Medal,
  ChevronRight,
} from "lucide-react";
import { C, Ic, Label as VLabel, tint } from "@/lib/volt";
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

function StatCard({ label, value, sub, icon: Icon, trend }: {
  label: string; value: string | number; sub?: string;
  icon: typeof BarChart3; trend?: number;
}) {
  const slug = label.toLowerCase().replace(/\s/g, "-");
  const trendColor = trend !== undefined && trend > 0 ? C.emerald : C.crimson;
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
        <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
          {label}
        </div>
        <div
          data-testid={`text-stat-${slug}`}
          style={{
            color: C.t1, fontFamily: "'Rajdhani',sans-serif",
            fontSize: 26, fontWeight: 700, lineHeight: 1.1, marginTop: 4,
            fontVariantNumeric: "tabular-nums",
          }}
        >{value}</div>
        {sub && (
          <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "'DM Sans',sans-serif" }}>{sub}</div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <div style={{
          width: 28, height: 28, background: tint(C.volt, 8),
          border: `1px solid ${tint(C.volt, 16)}`,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        }}>
          <Icon className="h-3.5 w-3.5" style={{ color: C.volt }} />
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
          <Badge variant="secondary" className={`text-[9px] ${change > 0 ? "text-green-500" : "text-red-500"}`}>
            {change > 0 ? <TrendingUp className="h-2.5 w-2.5 mr-0.5" /> : <TrendingDown className="h-2.5 w-2.5 mr-0.5" />}
            {change > 0 ? "+" : ""}{change}%
          </Badge>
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

  return (
    <div className="space-y-4" data-testid="section-progress-comparison">
      <div className="flex items-center gap-2">
        <GitCompare className="h-4 w-4 text-primary" />
        <h2 className="text-base font-bold" data-testid="text-progress-comparison-title">Progress Comparison</h2>
      </div>

      <div className="flex gap-1.5 flex-wrap" data-testid="tabs-comparison-period">
        {(["week", "month", "30days"] as ComparisonPeriod[]).map(p => (
          <Button
            key={p}
            variant={period === p ? "secondary" : "ghost"}
            size="sm"
            className="text-[10px]"
            onClick={() => setPeriod(p)}
            data-testid={`button-period-${p}`}
          >
            {p === "week" ? "Week" : p === "month" ? "Month" : "30 Days"}
          </Button>
        ))}
      </div>

      <Card data-testid="card-progress-comparison">
        <CardContent className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 mb-3">
            <ArrowLeftRight className="h-3 w-3 text-muted-foreground" />
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium" data-testid="text-comparison-period-label">
              {periodLabels[period]}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="text-center p-3 rounded-lg bg-primary/5 border border-primary/10">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Current Period</p>
              <p className="text-xl font-black tabular-nums mt-1" data-testid="text-current-volume">
                {comparison.current.totalVolume >= 1000
                  ? `${Math.round(comparison.current.totalVolume / 1000)}k`
                  : comparison.current.totalVolume}
              </p>
              <p className="text-[10px] text-muted-foreground">lbs volume</p>
            </div>
            <div className="text-center p-3 rounded-lg bg-muted/50 border border-border">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Prior Period</p>
              <p className="text-xl font-black tabular-nums mt-1" data-testid="text-prior-volume">
                {comparison.prior.totalVolume >= 1000
                  ? `${Math.round(comparison.prior.totalVolume / 1000)}k`
                  : comparison.prior.totalVolume}
              </p>
              <p className="text-[10px] text-muted-foreground">lbs volume</p>
            </div>
          </div>

          <div className="space-y-4">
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
        </CardContent>
      </Card>
    </div>
  );
}

type ViewMode = "volume" | "strength";
type VolumeChartType = "stacked" | "total";

const TRACKING_TOOLS = [
  { href: "/body", icIc: "scale", label: "Body Comp", color: C.emerald },
  { href: "/nutrition", icIc: "drop", label: "Nutrition", color: C.emerald },
  { href: "/volume", icIc: "bar", label: "Volume", color: C.sapphire },
  { href: "/records", icIc: "trophy", label: "Records", color: C.orchid },
];

const PROGRESS_TOOLS = [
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
          <VLabel style={{ marginBottom: 10 }} ><span data-testid="text-section-tracking">Tracking</span></VLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
            {TRACKING_TOOLS.map(renderToolRow)}
          </div>
        </div>
        <div>
          <VLabel style={{ marginBottom: 10 }}><span data-testid="text-section-progress">Progress</span></VLabel>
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
              icon={Dumbbell}
            />
            <StatCard
              label="Avg Volume/Week"
              value={`${Math.round((summaryStats?.avgVolumePerWeek || 0) / 1000)}k`}
              sub="lbs per week"
              icon={Layers}
            />
            <StatCard
              label="Total Volume"
              value={`${Math.round((summaryStats?.totalVolume || 0) / 1000)}k`}
              sub="lbs lifted all-time"
              icon={Weight}
            />
            <StatCard
              label="Progressing"
              value={summaryStats?.progressingExercises || 0}
              sub="exercises trending up"
              icon={ArrowUpRight}
            />
          </div>

          <div className="flex gap-2" data-testid="tabs-analytics-mode">
            <Button
              variant={viewMode === "volume" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewMode("volume")}
              className="flex-1 text-xs"
              data-testid="button-tab-volume"
            >
              <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
              Volume
            </Button>
            <Button
              variant={viewMode === "strength" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewMode("strength")}
              className="flex-1 text-xs"
              data-testid="button-tab-strength"
            >
              <Activity className="h-3.5 w-3.5 mr-1.5" />
              Strength
            </Button>
          </div>

          {viewMode === "volume" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold" data-testid="text-volume-section-title">Volume Progression</h2>
                <div className="flex gap-1">
                  <Button
                    variant={volumeChartType === "stacked" ? "secondary" : "ghost"}
                    size="sm"
                    className="h-7 text-[10px] px-2"
                    onClick={() => setVolumeChartType("stacked")}
                    data-testid="button-chart-stacked"
                  >
                    By Muscle
                  </Button>
                  <Button
                    variant={volumeChartType === "total" ? "secondary" : "ghost"}
                    size="sm"
                    className="h-7 text-[10px] px-2"
                    onClick={() => setVolumeChartType("total")}
                    data-testid="button-chart-total"
                  >
                    Total
                  </Button>
                </div>
              </div>

              {volumeChartType === "stacked" ? (
                <Card data-testid="card-volume-stacked-chart">
                  <CardContent className="p-3 pt-4">
                    <p className="text-[10px] text-muted-foreground mb-3 uppercase tracking-wider font-medium">Weekly Volume by Muscle Group (lbs)</p>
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
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3">
                      {data.muscleGroups.map(mg => (
                        <button
                          key={mg}
                          className={`flex items-center gap-1 text-[9px] transition-opacity ${
                            selectedMuscle && selectedMuscle !== mg ? "opacity-30" : ""
                          }`}
                          onClick={() => setSelectedMuscle(selectedMuscle === mg ? null : mg)}
                          data-testid={`button-legend-${mg}`}
                        >
                          <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: MUSCLE_COLORS[mg] || "#888" }} />
                          <span className="text-muted-foreground">{MUSCLE_LABELS[mg] || mg}</span>
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card data-testid="card-volume-total-chart">
                  <CardContent className="p-3 pt-4">
                    <p className="text-[10px] text-muted-foreground mb-3 uppercase tracking-wider font-medium">Total Weekly Volume (lbs)</p>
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
                  </CardContent>
                </Card>
              )}

              {selectedMuscle && (
                <Card data-testid={`card-muscle-detail-${selectedMuscle}`}>
                  <CardContent className="p-3 pt-4">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-bold">{MUSCLE_LABELS[selectedMuscle] || selectedMuscle} - Weekly Volume</p>
                      <Button variant="ghost" size="sm" className="h-6 text-[10px]" onClick={() => setSelectedMuscle(null)} data-testid="button-close-muscle-detail">
                        Close
                      </Button>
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
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {viewMode === "strength" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold" data-testid="text-strength-section-title">Strength Curves</h2>
                <p className="text-[10px] text-muted-foreground">Estimated 1RM over time</p>
              </div>

              {availableMusclesForStrength.length > 1 && (
                <div className="flex gap-1.5 flex-wrap" data-testid="filter-muscle-group">
                  <Button
                    variant={strengthFilter === "all" ? "secondary" : "ghost"}
                    size="sm"
                    className="h-7 text-[10px] px-2"
                    onClick={() => setStrengthFilter("all")}
                    data-testid="button-filter-all"
                  >
                    All
                  </Button>
                  {availableMusclesForStrength.map(mg => (
                    <Button
                      key={mg}
                      variant={strengthFilter === mg ? "secondary" : "ghost"}
                      size="sm"
                      className="h-7 text-[10px] px-2"
                      onClick={() => setStrengthFilter(mg)}
                      data-testid={`button-filter-${mg}`}
                    >
                      {MUSCLE_LABELS[mg] || mg}
                    </Button>
                  ))}
                </div>
              )}

              {strengthEntries.length === 0 ? (
                <Card data-testid="card-strength-empty">
                  <CardContent className="py-12 text-center">
                    <Activity className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">No strength data available</p>
                    <p className="text-[10px] text-muted-foreground mt-1">Log workouts with weight to see strength curves</p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {strengthEntries.map(curve => {
                    const isExpanded = expandedExercises.has(curve.exerciseName);
                    const color = MUSCLE_COLORS[curve.muscleGroup] || "#6366f1";

                    return (
                      <Card key={curve.exerciseName} data-testid={`card-strength-${curve.exerciseId}`}>
                        <CardContent className="p-0">
                          <button
                            className="w-full text-left p-4 flex items-center justify-between"
                            onClick={() => toggleExercise(curve.exerciseName)}
                            data-testid={`button-toggle-exercise-${curve.exerciseId}`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-1.5 h-10 rounded-full" style={{ backgroundColor: color }} />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate" data-testid={`text-exercise-name-${curve.exerciseId}`}>
                                  {curve.exerciseName}
                                </p>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="text-[10px] text-muted-foreground">{MUSCLE_LABELS[curve.muscleGroup] || curve.muscleGroup}</span>
                                  <span className="text-[10px] text-muted-foreground">{curve.dataPoints.length} sessions</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                <p className="text-lg font-black tabular-nums" data-testid={`text-e1rm-${curve.exerciseId}`}>
                                  {Math.round(curve.bestE1rm)}
                                </p>
                                <p className="text-[9px] text-muted-foreground">best e1RM</p>
                              </div>
                              {curve.progression !== 0 && (
                                <Badge
                                  variant="secondary"
                                  className={`text-[9px] ${curve.progression > 0 ? "text-green-500" : "text-red-500"}`}
                                  data-testid={`badge-progression-${curve.exerciseId}`}
                                >
                                  {curve.progression > 0 ? <TrendingUp className="h-2.5 w-2.5 mr-0.5" /> : <TrendingDown className="h-2.5 w-2.5 mr-0.5" />}
                                  {curve.progression > 0 ? "+" : ""}{curve.progression}%
                                </Badge>
                              )}
                              {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-4">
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
                              <div className="flex items-center justify-between mt-3 px-1">
                                <div className="text-center">
                                  <p className="text-xs font-bold tabular-nums">{Math.round(curve.dataPoints[0].e1rm)}</p>
                                  <p className="text-[9px] text-muted-foreground">First e1RM</p>
                                </div>
                                <div className="flex-1 mx-3 h-px bg-border relative">
                                  <ArrowUpRight className={`h-3 w-3 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 ${
                                    curve.progression >= 0 ? "text-green-500" : "text-red-500"
                                  }`} />
                                </div>
                                <div className="text-center">
                                  <p className="text-xs font-bold tabular-nums">{Math.round(curve.latestE1rm)}</p>
                                  <p className="text-[9px] text-muted-foreground">Latest e1RM</p>
                                </div>
                                <div className="flex-1 mx-3 h-px bg-border" />
                                <div className="text-center">
                                  <p className="text-xs font-bold tabular-nums">{Math.round(curve.bestE1rm)}</p>
                                  <p className="text-[9px] text-muted-foreground">Best e1RM</p>
                                </div>
                              </div>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}

              {summaryStats?.topExercise && summaryStats.topExercise.e1rm > 0 && (
                <Card data-testid="card-top-lift">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center">
                        <TrendingUp className="h-5 w-5 text-amber-500" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Strongest Lift</p>
                        <p className="text-sm font-bold mt-0.5">{summaryStats.topExercise.name}</p>
                        <p className="text-xs text-muted-foreground">{Math.round(summaryStats.topExercise.e1rm)} lbs estimated 1RM</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          <ProgressComparison data={data} />
        </>
      )}
    </div>
  );
}
