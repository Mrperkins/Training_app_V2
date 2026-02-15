import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { DailyCheckIn } from "@shared/schema";
import { Moon, Brain, Activity, Heart, Zap, Plus, Trash2, AlertTriangle, Shield, TrendingUp } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid
} from "recharts";

interface RecoveryStatus {
  readinessScore: number | null;
  recommendation: string | null;
  factors: {
    sleep: { score: number; value: number | null; label: string };
    stress: { score: number; value: number | null; label: string };
    soreness: { score: number; value: number | null; label: string };
    mood: { score: number; value: number | null; label: string };
    energy: { score: number; value: number | null; label: string };
  } | null;
  latestCheckIn: DailyCheckIn | null;
  trend: (DailyCheckIn & { readinessScore: number })[];
}

const STRESS_LABELS = ["None", "Low", "Moderate", "High", "Extreme"];
const SORENESS_LABELS = ["None", "Mild", "Moderate", "Severe", "Extreme"];
const MOOD_LABELS = ["Terrible", "Bad", "Okay", "Good", "Great"];
const ENERGY_LABELS = ["Drained", "Low", "Moderate", "High", "Energized"];

function ScaleSelector({ value, onChange, labels, testIdPrefix }: {
  value: number | null;
  onChange: (v: number | null) => void;
  labels: string[];
  testIdPrefix: string;
}) {
  return (
    <div className="flex items-stretch gap-1 flex-wrap">
      {[1, 2, 3, 4, 5].map((v) => (
        <Button
          key={v}
          type="button"
          variant={value === v ? "secondary" : "ghost"}
          className="flex-1 flex flex-col items-center gap-0.5 min-w-0"
          onClick={() => onChange(value === v ? null : v)}
          data-testid={`${testIdPrefix}-${v}`}
        >
          <span className="text-sm font-bold">{v}</span>
          <span className="text-[9px] text-muted-foreground leading-tight">{labels[v - 1]}</span>
        </Button>
      ))}
    </div>
  );
}

function ReadinessRing({ score, size = 120, strokeWidth = 8 }: {
  score: number;
  size?: number;
  strokeWidth?: number;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(score, 100) / 100;
  const strokeDashoffset = circumference * (1 - progress);
  const center = size / 2;

  let color: string;
  if (score >= 70) {
    color = "hsl(var(--chart-2))";
  } else if (score >= 40) {
    color = "hsl(var(--chart-4))";
  } else {
    color = "hsl(var(--destructive))";
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} data-testid="gauge-readiness">
      <circle
        cx={center} cy={center} r={radius}
        fill="none"
        stroke="hsl(var(--border))"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={center} cy={center} r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
        transform={`rotate(-90 ${center} ${center})`}
        className="transition-all duration-700 ease-out"
      />
    </svg>
  );
}

function getScoreColor(score: number): string {
  if (score >= 70) return "bg-chart-2";
  if (score >= 40) return "bg-chart-4";
  return "bg-destructive";
}

function getScoreTextColor(score: number): string {
  if (score >= 70) return "text-chart-2";
  if (score >= 40) return "text-chart-4";
  return "text-destructive";
}

const FACTOR_ICONS: Record<string, typeof Moon> = {
  sleep: Moon,
  stress: Brain,
  soreness: Activity,
  mood: Heart,
  energy: Zap,
};

function formatShortDate(dateStr: string | Date | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatFullDate(dateStr: string | Date | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function Recovery() {
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [sleepHours, setSleepHours] = useState("");
  const [stressLevel, setStressLevel] = useState<number | null>(null);
  const [sorenessLevel, setSorenessLevel] = useState<number | null>(null);
  const [restingHR, setRestingHR] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [notes, setNotes] = useState("");

  const { data: recoveryStatus, isLoading: statusLoading } = useQuery<RecoveryStatus>({
    queryKey: ["/api/recovery-status"],
  });

  const { data: checkIns, isLoading: checkInsLoading } = useQuery<DailyCheckIn[]>({
    queryKey: ["/api/daily-check-ins"],
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/daily-check-ins", {
        sleepHours: sleepHours ? parseFloat(sleepHours) : null,
        stressLevel,
        sorenessLevel,
        restingHR: restingHR ? parseInt(restingHR) : null,
        mood,
        energy,
        notes: notes || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-check-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery-status"] });
      resetForm();
      setShowForm(false);
      toast({ title: "Check-In Logged", description: "Your daily check-in has been recorded." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/daily-check-ins/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-check-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery-status"] });
    },
  });

  function resetForm() {
    setSleepHours("");
    setStressLevel(null);
    setSorenessLevel(null);
    setRestingHR("");
    setMood(null);
    setEnergy(null);
    setNotes("");
  }

  const isLoading = statusLoading || checkInsLoading;

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-md" />
        <Skeleton className="h-32 w-full rounded-md" />
        <Skeleton className="h-64 w-full rounded-md" />
      </div>
    );
  }

  const hasData = recoveryStatus?.readinessScore != null;
  const score = recoveryStatus?.readinessScore ?? 0;
  const factors = recoveryStatus?.factors;
  const trend = recoveryStatus?.trend ?? [];

  const sleepChartData = trend.map(t => ({
    date: formatShortDate(t.recordedAt),
    sleep: t.sleepHours,
  }));

  const readinessChartData = trend.map(t => ({
    date: formatShortDate(t.recordedAt),
    readiness: t.readinessScore,
  }));

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Fatigue & Recovery</p>
          <h1 className="text-2xl font-bold" data-testid="text-recovery-title">Recovery</h1>
        </div>
        <Button onClick={() => setShowForm(!showForm)} data-testid="button-toggle-checkin">
          <Plus className="h-4 w-4 mr-1" />
          Log Check-In
        </Button>
      </div>

      {hasData ? (
        <div className="px-4 pb-6">
          <Card data-testid="card-readiness-hero">
            <CardContent className="p-6 flex flex-col items-center gap-3">
              <div className="relative">
                <ReadinessRing score={score} />
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-3xl font-bold leading-none ${getScoreTextColor(score)}`} data-testid="text-readiness-score">{score}</span>
                  <span className="text-[9px] text-muted-foreground uppercase">readiness</span>
                </div>
              </div>
              <Badge
                variant="secondary"
                className="text-xs"
                data-testid="badge-recommendation"
              >
                {score >= 70 ? <Shield className="h-3 w-3 mr-1" /> :
                  score >= 40 ? <TrendingUp className="h-3 w-3 mr-1" /> :
                    <AlertTriangle className="h-3 w-3 mr-1" />}
                {recoveryStatus?.recommendation}
              </Badge>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="px-4 pb-6">
          <Card data-testid="card-no-checkins">
            <CardContent className="py-12 text-center space-y-4">
              <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <Shield className="h-8 w-8 text-primary" />
              </div>
              <div>
                <p className="font-semibold text-lg">No Check-Ins Yet</p>
                <p className="text-sm text-muted-foreground mt-1">Log your first daily check-in to see your recovery status</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {showForm && (
        <div className="px-4 pb-4">
          <Card data-testid="card-checkin-form">
            <CardContent className="pt-4 space-y-4">
              <div className="space-y-1">
                <Label htmlFor="sleep-hours" className="flex items-center gap-2">
                  <Moon className="h-3.5 w-3.5" />
                  Sleep Hours
                </Label>
                <Input
                  id="sleep-hours"
                  type="number"
                  step="0.5"
                  inputMode="decimal"
                  placeholder="7.5"
                  value={sleepHours}
                  onChange={e => setSleepHours(e.target.value)}
                  data-testid="input-sleep-hours"
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Brain className="h-3.5 w-3.5" />
                  Stress Level
                </Label>
                <ScaleSelector value={stressLevel} onChange={setStressLevel} labels={STRESS_LABELS} testIdPrefix="button-stress" />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5" />
                  Soreness Level
                </Label>
                <ScaleSelector value={sorenessLevel} onChange={setSorenessLevel} labels={SORENESS_LABELS} testIdPrefix="button-soreness" />
              </div>

              <div className="space-y-1">
                <Label htmlFor="resting-hr" className="flex items-center gap-2">
                  <Heart className="h-3.5 w-3.5" />
                  Resting Heart Rate
                </Label>
                <Input
                  id="resting-hr"
                  type="number"
                  inputMode="numeric"
                  placeholder="62"
                  value={restingHR}
                  onChange={e => setRestingHR(e.target.value)}
                  data-testid="input-resting-hr"
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Heart className="h-3.5 w-3.5" />
                  Mood
                </Label>
                <ScaleSelector value={mood} onChange={setMood} labels={MOOD_LABELS} testIdPrefix="button-mood" />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5" />
                  Energy
                </Label>
                <ScaleSelector value={energy} onChange={setEnergy} labels={ENERGY_LABELS} testIdPrefix="button-energy" />
              </div>

              <div className="space-y-1">
                <Label htmlFor="checkin-notes">Notes</Label>
                <Textarea
                  id="checkin-notes"
                  placeholder="How are you feeling today?"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  data-testid="input-checkin-notes"
                />
              </div>

              <Button
                className="w-full"
                onClick={() => addMutation.mutate()}
                disabled={addMutation.isPending}
                data-testid="button-submit-checkin"
              >
                {addMutation.isPending ? "Saving..." : "Save Check-In"}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {factors && (
        <div className="px-4 pb-4">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-factors-label">Factor Breakdown</h2>
          <Card data-testid="card-factors">
            <CardContent className="p-0">
              {Object.entries(factors).map(([key, factor], i) => {
                const Icon = FACTOR_ICONS[key];
                const colorClass = getScoreColor(factor.score);
                return (
                  <div
                    key={key}
                    className={`flex items-center gap-3 px-4 py-3 flex-wrap ${
                      i < Object.entries(factors).length - 1 ? "border-b border-border" : ""
                    }`}
                    data-testid={`row-factor-${key}`}
                  >
                    <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-sm font-medium">{factor.label}</span>
                        <span className="text-xs text-muted-foreground tabular-nums" data-testid={`text-factor-value-${key}`}>
                          {factor.value != null ? (key === "sleep" ? `${factor.value}h` : `${factor.value}/5`) : "--"}
                        </span>
                      </div>
                      <div className="w-full bg-border rounded-full h-1.5 mt-1">
                        <div
                          className={`${colorClass} h-1.5 rounded-full transition-all duration-500`}
                          style={{ width: `${factor.score}%` }}
                          data-testid={`progress-factor-${key}`}
                        />
                      </div>
                    </div>
                    <span className={`text-xs font-bold tabular-nums ${getScoreTextColor(factor.score)}`} data-testid={`text-factor-score-${key}`}>
                      {factor.score}
                    </span>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {trend.length >= 2 && (
        <div className="px-4 pb-4 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-trends-label">7-Day Trends</h2>

          <Card data-testid="card-chart-sleep">
            <CardContent className="p-3">
              <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
                <Moon className="h-3 w-3" /> Sleep Hours
              </p>
              <ResponsiveContainer width="100%" height={120}>
                <AreaChart data={sleepChartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                  <defs>
                    <linearGradient id="grad-sleep" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "6px",
                      fontSize: "11px",
                    }}
                    labelStyle={{ color: "hsl(var(--muted-foreground))", fontSize: "10px" }}
                    formatter={(value: number) => [`${value}h`, "Sleep"]}
                  />
                  <Area
                    type="monotone"
                    dataKey="sleep"
                    stroke="hsl(var(--chart-1))"
                    strokeWidth={2}
                    fill="url(#grad-sleep)"
                    dot={{ r: 3, fill: "hsl(var(--chart-1))", strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: "hsl(var(--chart-1))" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card data-testid="card-chart-readiness">
            <CardContent className="p-3">
              <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
                <Shield className="h-3 w-3" /> Readiness Score
              </p>
              <ResponsiveContainer width="100%" height={120}>
                <AreaChart data={readinessChartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                  <defs>
                    <linearGradient id="grad-readiness" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--chart-2))" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="hsl(var(--chart-2))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    domain={[0, 100]}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "6px",
                      fontSize: "11px",
                    }}
                    labelStyle={{ color: "hsl(var(--muted-foreground))", fontSize: "10px" }}
                    formatter={(value: number) => [`${value}`, "Readiness"]}
                  />
                  <Area
                    type="monotone"
                    dataKey="readiness"
                    stroke="hsl(var(--chart-2))"
                    strokeWidth={2}
                    fill="url(#grad-readiness)"
                    dot={{ r: 3, fill: "hsl(var(--chart-2))", strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: "hsl(var(--chart-2))" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {checkIns && checkIns.length > 0 && (
        <div className="px-4 pb-4">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-history-label">History</h2>
          <div className="space-y-2">
            {checkIns.map((ci) => (
              <Card key={ci.id} data-testid={`card-checkin-${ci.id}`}>
                <CardContent className="p-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground" data-testid={`text-checkin-date-${ci.id}`}>
                        {formatFullDate(ci.recordedAt)}
                      </p>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        {ci.sleepHours != null && (
                          <div className="flex items-center gap-1">
                            <Moon className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs tabular-nums" data-testid={`text-checkin-sleep-${ci.id}`}>{ci.sleepHours}h</span>
                          </div>
                        )}
                        {ci.stressLevel != null && (
                          <div className="flex items-center gap-1">
                            <Brain className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs tabular-nums" data-testid={`text-checkin-stress-${ci.id}`}>{ci.stressLevel}/5</span>
                          </div>
                        )}
                        {ci.sorenessLevel != null && (
                          <div className="flex items-center gap-1">
                            <Activity className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs tabular-nums" data-testid={`text-checkin-soreness-${ci.id}`}>{ci.sorenessLevel}/5</span>
                          </div>
                        )}
                        {ci.mood != null && (
                          <div className="flex items-center gap-1">
                            <Heart className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs tabular-nums" data-testid={`text-checkin-mood-${ci.id}`}>{ci.mood}/5</span>
                          </div>
                        )}
                        {ci.energy != null && (
                          <div className="flex items-center gap-1">
                            <Zap className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs tabular-nums" data-testid={`text-checkin-energy-${ci.id}`}>{ci.energy}/5</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(ci.id)}
                      disabled={deleteMutation.isPending}
                      data-testid={`button-delete-checkin-${ci.id}`}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
