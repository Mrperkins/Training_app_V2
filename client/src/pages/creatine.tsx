/**
 * client/src/pages/creatine.tsx
 *
 * Page: Creatine. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { todayKey } from "@/lib/dates";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Pill, Brain, Dumbbell, TrendingUp, Calendar, Trash2, ChevronDown, ChevronUp, Beaker, Info, Zap, Scale } from "lucide-react";
import type { CreatinePhaseResult } from "@shared/creatine-phase";
import { computeDosing } from "@shared/supplement-dosing";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Line, ComposedChart
} from "recharts";

interface SaturationData {
  /** false when no dose is logged in the 90-day window: then there is no modelled percentage. */
  tracking?: boolean;
  current: { day: number; date: string; doseG: number; muscle: number; brain: number } | null;
  status: { label: string; color: string; description: string };
  history: { day: number; date: string; doseG: number; muscle: number; brain: number }[];
  totalDays: number;
}

interface CreatineLog {
  id: number;
  logDate: string;
  doseG: number;
  notes: string | null;
  createdAt: string;
}

function SaturationGauge({ label, value, icon: Icon, color }: {
  label: string;
  value: number;
  icon: typeof Brain;
  color: string;
}) {
  const size = 120;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = Math.PI * radius;
  const offset = circumference * (1 - Math.min(value, 100) / 100);
  const center = size / 2;

  return (
    <div className="flex flex-col items-center gap-2" data-testid={`gauge-${label.toLowerCase()}`}>
      <svg width={size} height={size / 2 + 15} viewBox={`0 0 ${size} ${size / 2 + 15}`}>
        <path
          d={`M ${strokeWidth / 2} ${center} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${center}`}
          fill="none"
          stroke="hsl(var(--border))"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <path
          d={`M ${strokeWidth / 2} ${center} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${center}`}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-1000 ease-out"
        />
        <text x={center} y={center - 8} textAnchor="middle" className="fill-foreground text-lg font-bold">
          {Math.round(value)}%
        </text>
      </svg>
      <div className="flex items-center gap-1.5">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
    </div>
  );
}

function QuickDoseButton({ dose, onLog, isPending }: { dose: number; onLog: (g: number) => void; isPending: boolean }) {
  return (
    <Button
      variant="outline"
      onClick={() => onLog(dose)}
      disabled={isPending}
      data-testid={`button-dose-${dose}`}
    >
      {dose}g
    </Button>
  );
}

export default function Creatine() {
  const { toast } = useToast();
  const [customDose, setCustomDose] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [showPlanPreview, setShowPlanPreview] = useState(false);

  const { data: saturation, isLoading: satLoading } = useQuery<SaturationData>({
    queryKey: ["/api/creatine/saturation"],
  });

  // Task #275 — Live phase classification. When a persisted protocol
  // exists it drives phase + dose; otherwise the classifier falls back
  // to a log-derived heuristic. The endpoint also echoes back the raw
  // protocol so the hero can show "Day 3 of 7" against a clinical band.
  const { data: phase, isLoading: phaseLoading } = useQuery<
    CreatinePhaseResult & {
      protocol: {
        startDate: string;
        loadingDays: number;
        loadingDoseG: number;
        maintenanceDoseG: number;
      } | null;
    }
  >({
    queryKey: ["/api/creatine/phase"],
  });

  // Task #275 — Persist a creatine protocol so the loading/maintenance
  // verdict is anchored to a coach-prescribed (or athlete-elected) plan
  // instead of inferred from logs alone. Defaults match the AIS/ACSM
  // consensus bands surfaced in shared/schema.ts:insertCreatineProtocolSchema.
  const startProtocolMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/creatine/protocol", {
        startDate: todayKey(),
        loadingDays: 7,
        loadingDoseG: 20,
        maintenanceDoseG: 5,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/phase"] });
      toast({
        title: "Protocol started",
        description: "7-day loading at 20g/day, then 5g/day maintenance.",
      });
    },
    onError: (e: Error) =>
      toast({ title: "Could not start protocol", description: e.message, variant: "destructive" }),
  });

  const { data: logs, isLoading: logsLoading } = useQuery<CreatineLog[]>({
    queryKey: ["/api/creatine/logs"],
  });

  // Task #272 — pull body weight so we can compute weight-based ISSN doses
  // (loading 0.3 g/kg, maintenance 0.03 g/kg) instead of the blanket 20 g / 5 g.
  const { data: dosingContext } = useQuery<{
    hasBodyWeight: boolean;
    bodyWeightKg: number | null;
    isTrainingDayToday: boolean;
  }>({
    queryKey: ["/api/supplements/dosing-context"],
  });

  // Both phases of the recommendation, computed from body weight when present.
  // Used by the recommendation card AND to seed the loading-plan generator
  // (so the simulation reflects the athlete's actual body mass).
  const weightBased = useMemo(() => {
    const kg = dosingContext?.bodyWeightKg ?? null;
    if (!kg || kg <= 0) return null;
    const loading = computeDosing({
      supplementKey: "creatine",
      bodyWeightKg: kg,
      loadingDaysElapsed: 0,
    });
    const maintenance = computeDosing({
      supplementKey: "creatine",
      bodyWeightKg: kg,
      loadingDaysElapsed: 7,
    });
    return { kg, loading, maintenance };
  }, [dosingContext?.bodyWeightKg]);

  const logMutation = useMutation({
    mutationFn: async (doseG: number) => {
      const today = todayKey();
      await apiRequest("POST", "/api/creatine/log", { logDate: today, doseG });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/saturation"] });
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/phase"] });
      toast({ title: "Dose logged", description: "Your creatine intake has been recorded." });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to log dose.", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/creatine/logs/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/saturation"] });
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/logs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/creatine/phase"] });
      toast({ title: "Entry removed" });
    },
  });

  const { data: planPreview, isLoading: planLoading } = useQuery<{
    plan: { date: string; doseG: number }[];
    simulation: { day: number; date: string; muscle: number; brain: number }[];
  }>({
    queryKey: ["/api/creatine/loading-plan"],
    enabled: false,
  });

  const generatePlanMutation = useMutation({
    mutationFn: async () => {
      // Task #272 — when we know the athlete's body weight, seed the plan
      // with ISSN-derived loading (0.3 g/kg) and maintenance (0.03 g/kg)
      // doses. Otherwise fall back to the canonical 20 g / 5 g blanket.
      const loadingDoseG = weightBased?.loading?.dailyDoseG ?? 20;
      const maintenanceDoseG = weightBased?.maintenance?.dailyDoseG ?? 5;
      const res = await apiRequest("POST", "/api/creatine/loading-plan", {
        loadingDays: 7,
        loadingDoseG,
        maintenanceDays: 21,
        maintenanceDoseG,
      });
      return res.json();
    },
    onSuccess: (data) => {
      setShowPlanPreview(true);
      queryClient.setQueryData(["/api/creatine/loading-plan"], data);
    },
  });

  const handleCustomDose = () => {
    const g = parseFloat(customDose);
    if (isNaN(g) || g <= 0) {
      toast({ title: "Invalid dose", description: "Please enter a valid number.", variant: "destructive" });
      return;
    }
    logMutation.mutate(g);
    setCustomDose("");
  };

  const todayStr = todayKey();
  const todayLog = logs?.find(l => l.logDate === todayStr);

  const statusColorMap: Record<string, string> = {
    "text-green-500": "hsl(142, 71%, 45%)",
    "text-emerald-500": "hsl(160, 84%, 39%)",
    "text-yellow-500": "hsl(48, 96%, 53%)",
    "text-orange-500": "hsl(25, 95%, 53%)",
    "text-red-500": "hsl(0, 84%, 60%)",
  };

  const muscleColor = saturation?.status ? (statusColorMap[saturation.status.color] || "hsl(var(--primary))") : "hsl(var(--primary))";

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-md bg-primary/10">
          <Beaker className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-lg font-bold" data-testid="text-creatine-title">Creatine Tracker</h1>
          <p className="text-xs text-muted-foreground">Monitor muscle & brain creatine saturation</p>
        </div>
      </div>

      {/* Task #275 — Live phase hero. Replaces the previously static
          "20g/day for 5-7 days" prose with a recommendation derived from
          the user's actual log history. */}
      {phaseLoading ? (
        <Skeleton className="h-28 w-full" data-testid="skeleton-phase-hero" />
      ) : phase ? (
        <Card data-testid="card-phase-hero">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-primary" />
                <Badge
                  variant={phase.phase === "loading" ? "default" : phase.phase === "maintenance" ? "secondary" : "outline"}
                  className="text-[10px] uppercase tracking-wider"
                  data-testid="badge-phase"
                >
                  {phase.phase === "not_started" ? "Not started" : phase.phase}
                </Badge>
                {/* Day X of Y conveys the timing without ambiguity about whether
                    "days left" includes today; we drop the redundant "N left". */}
                {phase.phase === "loading" && phase.daysRemainingInPhase != null && (
                  <span className="text-[10px] text-muted-foreground tabular-nums" data-testid="text-phase-days-remaining">
                    Day {phase.daysIntoPhase}/{phase.protocol?.loadingDays ?? 7} · {phase.daysRemainingInPhase} left
                  </span>
                )}
                {phase.phase === "maintenance" && phase.daysIntoPhase > 0 && (
                  <span className="text-[10px] text-muted-foreground tabular-nums" data-testid="text-phase-days-in">
                    Day {phase.daysIntoPhase} on maintenance
                  </span>
                )}
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Today</p>
                <p className="text-2xl font-bold tabular-nums" data-testid="text-recommended-dose">
                  {phase.recommendedDoseG}<span className="text-xs font-normal text-muted-foreground">g</span>
                </p>
              </div>
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground mb-3" data-testid="text-phase-summary">
              {phase.summary}
            </p>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-muted-foreground">Logged today:</span>
                <Badge
                  variant={phase.todayDoseG >= phase.recommendedDoseG ? "secondary" : "outline"}
                  className="text-[10px] tabular-nums"
                  data-testid="badge-today-logged"
                >
                  {phase.todayDoseG}g
                </Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-muted-foreground">Last 7 days:</span>
                <Badge variant="outline" className="text-[10px] tabular-nums" data-testid="badge-week-adherence">
                  {phase.weekAdherenceCount}/7
                </Badge>
              </div>
            </div>
            {/* Protocol footer — when persisted, show the active plan;
                otherwise offer a one-tap "Start protocol" so the verdict
                stops being purely log-derived. */}
            <div className="flex items-center justify-between gap-3 pt-2 mt-2 border-t border-border">
              {phase.protocol ? (
                <div className="text-[10px] text-muted-foreground" data-testid="text-protocol-active">
                  Active protocol: {phase.protocol.loadingDays}d × {phase.protocol.loadingDoseG}g, then {phase.protocol.maintenanceDoseG}g/d · started {phase.protocol.startDate}
                </div>
              ) : (
                <>
                  <span className="text-[10px] text-muted-foreground">No protocol set — phase is inferred from your logs.</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[10px]"
                    disabled={startProtocolMutation.isPending}
                    onClick={() => startProtocolMutation.mutate()}
                    data-testid="button-start-protocol"
                  >
                    {startProtocolMutation.isPending ? "Starting…" : "Start 7d × 20g loading"}
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {satLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : saturation && (saturation.tracking === false || !saturation.current) ? (
        <Card data-testid="card-saturation-not-tracking">
          <CardContent className="pt-5 pb-4 text-center">
            <Badge variant="secondary" className="text-xs" data-testid="badge-saturation-status">
              {saturation.status?.label ?? "Not tracking"}
            </Badge>
            <p className="text-xs text-muted-foreground mt-2" data-testid="text-status-description">
              {saturation.status?.description ?? "Log a dose if you take creatine, and saturation tracking starts from there."}
            </p>
          </CardContent>
        </Card>
      ) : saturation && saturation.current ? (
        <>
          <Card>
            <CardContent className="pt-5 pb-4">
              <div className="flex justify-around">
                <SaturationGauge
                  label="Muscle"
                  value={saturation.current.muscle}
                  icon={Dumbbell}
                  color={muscleColor}
                />
                <SaturationGauge
                  label="Brain"
                  value={saturation.current.brain}
                  icon={Brain}
                  color="hsl(262, 83%, 58%)"
                />
              </div>
              <div className="mt-4 text-center">
                <Badge
                  variant="secondary"
                  className={`text-xs ${saturation.status.color}`}
                  data-testid="badge-saturation-status"
                >
                  {saturation.status.label}
                </Badge>
                <p className="text-xs text-muted-foreground mt-2" data-testid="text-status-description">
                  {saturation.status.description}
                </p>
              </div>
            </CardContent>
          </Card>

          {saturation.history.length > 1 && (
            <Card>
              <CardContent className="pt-4 pb-2">
                <h3 className="text-sm font-semibold mb-3" data-testid="text-saturation-chart-title">Saturation History (30 days)</h3>
                <ResponsiveContainer width="100%" height={160}>
                  <ComposedChart data={saturation.history}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10 }}
                      stroke="hsl(var(--muted-foreground))"
                      tickFormatter={(v: string) => {
                        const d = new Date(v + "T00:00:00");
                        return `${d.getMonth() + 1}/${d.getDate()}`;
                      }}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 10 }}
                      stroke="hsl(var(--muted-foreground))"
                      tickFormatter={(v: number) => `${v}%`}
                      width={35}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "6px",
                        fontSize: "12px",
                      }}
                      formatter={(value: number, name: string) => [`${value.toFixed(1)}%`, name === "muscle" ? "Muscle" : "Brain"]}
                      labelFormatter={(label: string) => {
                        const d = new Date(label + "T00:00:00");
                        return d.toLocaleDateString();
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="muscle"
                      stroke={muscleColor}
                      fill={muscleColor}
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="brain"
                      stroke="hsl(262, 83%, 58%)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </>
      ) : null}

      {/* Task #272 — weight-based ISSN dose recommendation. Replaces the
          static "5 g/day" copy with a personalised target derived from the
          athlete's current body weight in their profile. */}
      <Card data-testid="card-creatine-recommendation">
        <CardContent className="pt-5 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <Scale className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold" data-testid="text-recommendation-title">
              Your weight-based dose
            </h3>
          </div>
          {weightBased && weightBased.loading && weightBased.maintenance ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-md bg-muted/40 border">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Loading (week 1)</p>
                  <p className="text-lg font-bold" data-testid="text-rec-loading-dose">
                    {weightBased.loading.dailyDoseG} g<span className="text-xs font-medium text-muted-foreground">/day</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">
                    {weightBased.loading.formula}
                  </p>
                </div>
                <div className="p-3 rounded-md bg-muted/40 border">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Maintenance</p>
                  <p className="text-lg font-bold" data-testid="text-rec-maintenance-dose">
                    {weightBased.maintenance.dailyDoseG} g<span className="text-xs font-medium text-muted-foreground">/day</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">
                    {weightBased.maintenance.formula}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Based on your current weight of {weightBased.kg.toFixed(1)} kg.
                {" "}{weightBased.loading.evidenceNote}
              </p>
              {weightBased.loading.warnings.map((w, i) => (
                <p key={i} className="text-[11px] text-orange-500" data-testid={`text-rec-warning-${i}`}>
                  {w}
                </p>
              ))}
            </div>
          ) : dosingContext && !dosingContext.hasBodyWeight ? (
            <div className="p-3 rounded-md bg-orange-500/10 border border-orange-500/30">
              <p className="text-xs text-foreground">
                <strong className="text-orange-500">Add your weight</strong> in your
                profile so we can compute your personalised loading and maintenance
                doses (ISSN: 0.3 g/kg loading, 0.03 g/kg maintenance).
              </p>
            </div>
          ) : (
            <Skeleton className="h-20 w-full" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5 pb-4">
          <h3 className="text-sm font-semibold mb-3" data-testid="text-log-dose-title">Log Today's Dose</h3>
          {todayLog && (
            <div className="mb-3 flex items-center gap-2">
              <Badge variant="outline" className="text-xs" data-testid="badge-today-dose">
                Today: {todayLog.doseG}g logged
              </Badge>
              <span className="text-[10px] text-muted-foreground">(logging again will update)</span>
            </div>
          )}
          <div className="flex gap-2 mb-3 flex-wrap">
            <QuickDoseButton dose={3} onLog={(g) => logMutation.mutate(g)} isPending={logMutation.isPending} />
            <QuickDoseButton dose={5} onLog={(g) => logMutation.mutate(g)} isPending={logMutation.isPending} />
            <QuickDoseButton dose={10} onLog={(g) => logMutation.mutate(g)} isPending={logMutation.isPending} />
            <QuickDoseButton dose={20} onLog={(g) => logMutation.mutate(g)} isPending={logMutation.isPending} />
          </div>
          <div className="flex gap-2">
            <Input
              type="number"
              placeholder="Custom (g)"
              value={customDose}
              onChange={(e) => setCustomDose(e.target.value)}
              className="flex-1"
              data-testid="input-custom-dose"
            />
            <Button
              onClick={handleCustomDose}
              disabled={logMutation.isPending || !customDose}
              data-testid="button-log-custom"
            >
              Log
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5 pb-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold" data-testid="text-loading-plan-title">Loading Protocol</h3>
            <Badge variant="outline" className="text-[10px]">
              <Info className="h-3 w-3 mr-1" />
              Evidence-based
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mb-3">
            {weightBased && weightBased.loading && weightBased.maintenance
              ? `Personalised: ${weightBased.loading.dailyDoseG}g/day for 7 days, then ${weightBased.maintenance.dailyDoseG}g/day maintenance. Saturates muscle stores in about a week.`
              : "Standard loading: 20g/day for 5-7 days, then 3-5g/day maintenance. This saturates muscle stores in about a week."}
          </p>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => generatePlanMutation.mutate()}
            disabled={generatePlanMutation.isPending}
            data-testid="button-generate-plan"
          >
            {generatePlanMutation.isPending ? "Generating..." : "Preview Loading Plan"}
          </Button>

          {showPlanPreview && planPreview && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary" className="text-[10px]" data-testid="badge-loading-phase">
                  Loading: 7 days @ {weightBased?.loading?.dailyDoseG ?? 20}g
                </Badge>
                <Badge variant="secondary" className="text-[10px]" data-testid="badge-maintenance-phase">
                  Maintenance: 21 days @ {weightBased?.maintenance?.dailyDoseG ?? 5}g
                </Badge>
              </div>
              <ResponsiveContainer width="100%" height={140}>
                <AreaChart data={planPreview.simulation}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 10 }}
                    stroke="hsl(var(--muted-foreground))"
                    label={{ value: "Day", position: "insideBottomRight", offset: -5, style: { fontSize: 10 } }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 10 }}
                    stroke="hsl(var(--muted-foreground))"
                    tickFormatter={(v: number) => `${v}%`}
                    width={35}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "6px",
                      fontSize: "12px",
                    }}
                    formatter={(value: number, name: string) => [`${value.toFixed(1)}%`, name === "muscle" ? "Muscle" : "Brain"]}
                  />
                  <Area type="monotone" dataKey="muscle" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.15} strokeWidth={2} />
                  <Area type="monotone" dataKey="brain" stroke="hsl(262, 83%, 58%)" fill="hsl(262, 83%, 58%)" fillOpacity={0.1} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-2 rounded-md bg-muted/50">
                  <p className="text-lg font-bold text-primary" data-testid="text-plan-muscle-final">
                    {planPreview.simulation[planPreview.simulation.length - 1]?.muscle.toFixed(0)}%
                  </p>
                  <p className="text-[10px] text-muted-foreground">Muscle at Day 28</p>
                </div>
                <div className="p-2 rounded-md bg-muted/50">
                  <p className="text-lg font-bold" style={{ color: "hsl(262, 83%, 58%)" }} data-testid="text-plan-brain-final">
                    {planPreview.simulation[planPreview.simulation.length - 1]?.brain.toFixed(0)}%
                  </p>
                  <p className="text-[10px] text-muted-foreground">Brain at Day 28</p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 pb-3">
          <div
            className="flex items-center justify-between gap-2 cursor-pointer"
            onClick={() => setShowHistory(!showHistory)}
            data-testid="button-toggle-history"
          >
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Dose History</h3>
              {logs && (
                <Badge variant="secondary" className="text-[10px]">{logs.length} entries</Badge>
              )}
            </div>
            {showHistory ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </div>

          {showHistory && (
            <div className="mt-3 space-y-1.5 max-h-64 overflow-y-auto">
              {logsLoading ? (
                <Skeleton className="h-20 w-full" />
              ) : logs && logs.length > 0 ? (
                logs.slice(0, 30).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-md bg-muted/30"
                    data-testid={`row-log-${log.id}`}
                  >
                    <div className="flex items-center gap-2">
                      <Pill className="h-3.5 w-3.5 text-primary" />
                      <div>
                        <span className="text-xs font-medium">{log.doseG}g</span>
                        <span className="text-[10px] text-muted-foreground ml-2">
                          {new Date(log.logDate + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </span>
                      </div>
                    </div>
                    <Button aria-label="Delete log"
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(log.id)}
                      disabled={deleteMutation.isPending}
                      data-testid={`button-delete-log-${log.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                ))
              ) : (
                <p className="text-xs text-muted-foreground text-center py-4">No creatine doses logged yet.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 pb-4">
          <div className="flex items-start gap-2">
            <Info className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
            <div className="space-y-1">
              <h4 className="text-xs font-semibold">How This Works</h4>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Muscle creatine saturates quickly (~5-7 days with loading, ~4 weeks with 5g/day).
                Brain creatine loads much more slowly (weeks to months). The model uses exponential
                approach-to-ceiling kinetics with dose-dependent rate constants. Missing days causes
                minimal decay (~3%/day).
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
