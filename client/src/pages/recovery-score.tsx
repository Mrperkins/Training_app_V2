/**
 * client/src/pages/recovery-score.tsx
 *
 * Page: Recovery Score. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useUnits } from "@/hooks/use-units";
import { useToast } from "@/hooks/use-toast";
import type { DailyCheckIn } from "@shared/schema";
import { Heart, Moon, Brain, Activity, Zap, TrendingUp, Battery, Smile } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";
import { asDate } from "@/lib/dates";

function computeReadinessScore(
  sleepQuality: number,
  sleepHours: number,
  soreness: number,
  stress: number,
  energy: number,
  mood: number
): number {
  const sleepHoursNormalized = Math.min(sleepHours / 9, 1) * 10;
  const raw =
    sleepQuality * 0.20 +
    sleepHoursNormalized * 0.15 +
    (10 - soreness) * 0.25 +
    (10 - stress) * 0.15 +
    energy * 0.15 +
    mood * 0.10;
  return Math.round((raw / 10) * 100);
}

function computeScoreFromCheckIn(ci: DailyCheckIn): number {
  const sleepQuality = 7;
  const sleepHours = ci.sleepHours ?? 7;
  const soreness = ci.sorenessLevel ?? 3;
  const stress = ci.stressLevel ?? 3;
  const energy = ci.energy ?? 5;
  const mood = ci.mood ?? 5;
  return computeReadinessScore(sleepQuality, sleepHours, soreness, stress, energy, mood);
}

function getRecommendation(score: number): string {
  if (score > 80) return "Peak readiness! Great day for PRs or high-intensity work.";
  if (score > 60) return "Normal training. You're good to follow your program as planned.";
  if (score >= 40) return "Light training day. Reduce volume by 30-40% and avoid max efforts.";
  return "Rest day recommended. Focus on recovery, stretching, and sleep.";
}

function getScoreColor(score: number): string {
  if (score > 70) return "hsl(var(--chart-2))";
  if (score >= 40) return "hsl(var(--chart-4))";
  return "hsl(var(--destructive))";
}

function getScoreTextClass(score: number): string {
  if (score > 70) return "text-chart-2";
  if (score >= 40) return "text-chart-4";
  return "text-destructive";
}

function ReadinessGauge({ score, size = 160, strokeWidth = 10 }: {
  score: number;
  size?: number;
  strokeWidth?: number;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(score, 100) / 100;
  const strokeDashoffset = circumference * (1 - progress);
  const center = size / 2;
  const color = getScoreColor(score);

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

function formatShortDate(dateStr: string | Date | null): string {
  if (!dateStr) return "";
  const d = asDate(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function RecoveryScore() {
  const { timeFormat } = useUnits();
  const { toast } = useToast();

  const [sleepQuality, setSleepQuality] = useState(7);
  const [sleepHours, setSleepHours] = useState(7.5);
  const [soreness, setSoreness] = useState(3);
  const [stress, setStress] = useState(3);
  const [energy, setEnergy] = useState(7);
  const [mood, setMood] = useState(7);
  const [notes, setNotes] = useState("");

  const score = computeReadinessScore(sleepQuality, sleepHours, soreness, stress, energy, mood);
  const recommendation = getRecommendation(score);

  const { data: checkIns, isLoading } = useQuery<DailyCheckIn[]>({
    queryKey: ["/api/daily-check-ins"],
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/daily-check-ins", {
        sleepHours,
        stressLevel: stress,
        sorenessLevel: soreness,
        restingHR: null,
        mood,
        energy,
        notes: notes || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-check-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery-status"] });
      toast({ title: "Check-In Saved", description: `Readiness score: ${score}/100` });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const chartData = (checkIns ?? [])
    .slice()
    .reverse()
    .slice(-14)
    .map((ci) => ({
      date: formatShortDate(ci.recordedAt),
      score: computeScoreFromCheckIn(ci),
    }));

  const sliderFields: Array<{
    label: string;
    icon: typeof Moon;
    value: number;
    setValue: (v: number) => void;
    min: number;
    max: number;
    step: number;
    testId: string;
    description: string;
  }> = [
    {
      label: "Sleep Quality",
      icon: Moon,
      value: sleepQuality,
      setValue: setSleepQuality,
      min: 1, max: 10, step: 1,
      testId: "slider-sleep-quality",
      description: "1 = terrible, 10 = perfect",
    },
    {
      label: "Sleep Hours",
      icon: Moon,
      value: sleepHours,
      setValue: setSleepHours,
      min: 0, max: 12, step: 0.5,
      testId: "slider-sleep-hours",
      description: "Hours of sleep last night",
    },
    {
      label: "Muscle Soreness",
      icon: Activity,
      value: soreness,
      setValue: setSoreness,
      min: 1, max: 10, step: 1,
      testId: "slider-soreness",
      description: "1 = none, 10 = extreme",
    },
    {
      label: "Stress Level",
      icon: Brain,
      value: stress,
      setValue: setStress,
      min: 1, max: 10, step: 1,
      testId: "slider-stress",
      description: "1 = relaxed, 10 = overwhelmed",
    },
    {
      label: "Energy Level",
      icon: Zap,
      value: energy,
      setValue: setEnergy,
      min: 1, max: 10, step: 1,
      testId: "slider-energy",
      description: "1 = drained, 10 = energized",
    },
    {
      label: "Mood",
      icon: Smile,
      value: mood,
      setValue: setMood,
      min: 1, max: 10, step: 1,
      testId: "slider-mood",
      description: "1 = terrible, 10 = great",
    },
  ];

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Recovery & Wellness</p>
        <h1 className="text-2xl font-bold" data-testid="text-recovery-score-title">Readiness Score</h1>
      </div>

      <div className="px-4 pb-6">
        <Card data-testid="card-readiness-score">
          <CardContent className="p-6 flex flex-col items-center gap-3">
            <div className="relative">
              <ReadinessGauge score={score} />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-4xl font-bold leading-none ${getScoreTextClass(score)}`} data-testid="text-readiness-score">
                  {score}
                </span>
                <span className="text-[10px] text-muted-foreground uppercase tracking-wide mt-0.5">readiness</span>
              </div>
            </div>
            <Badge variant="secondary" className="text-xs max-w-xs text-center" data-testid="badge-recommendation">
              {score > 70 ? <TrendingUp className="h-3 w-3 mr-1 shrink-0" /> :
                score >= 40 ? <Battery className="h-3 w-3 mr-1 shrink-0" /> :
                  <Heart className="h-3 w-3 mr-1 shrink-0" />}
              {recommendation}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <div className="px-4 pb-6">
        <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-checkin-form-label">Daily Wellness Check-In</h2>
        <Card data-testid="card-checkin-form">
          <CardContent className="pt-5 space-y-5">
            {sliderFields.map((field) => {
              const Icon = field.icon;
              return (
                <div key={field.testId} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Label className="flex items-center gap-2 text-sm">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                      {field.label}
                    </Label>
                    <span className="text-sm font-bold tabular-nums" data-testid={`text-${field.testId}-value`}>
                      {field.value}
                    </span>
                  </div>
                  <Slider
                    value={[field.value]}
                    onValueChange={([v]) => field.setValue(v)}
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    data-testid={field.testId}
                  />
                  <p className="text-[10px] text-muted-foreground">{field.description}</p>
                </div>
              );
            })}

            <div className="space-y-1 pt-1">
              <Label htmlFor="recovery-notes" className="text-sm">Notes</Label>
              <Textarea
                id="recovery-notes"
                placeholder="How are you feeling today?"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                data-testid="input-recovery-notes"
              />
            </div>

            <Button
              className="w-full"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
              data-testid="button-submit-checkin"
            >
              {submitMutation.isPending ? "Saving..." : "Save Check-In"}
            </Button>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="px-4 pb-4 space-y-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-48 w-full rounded-md" />
        </div>
      ) : chartData.length >= 2 ? (
        <div className="px-4 pb-6">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-history-chart-label">Score History</h2>
          <Card data-testid="card-score-history">
            <CardContent className="p-3">
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chartData} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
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
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="hsl(var(--chart-2))"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "hsl(var(--chart-2))", strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: "hsl(var(--chart-2))" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {!isLoading && checkIns && checkIns.length > 0 && (
        <div className="px-4 pb-4">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-past-checkins-label">Past Check-Ins</h2>
          <div className="space-y-2">
            {checkIns.slice(0, 10).map((ci) => {
              const ciScore = computeScoreFromCheckIn(ci);
              return (
                <Card key={ci.id} data-testid={`card-checkin-${ci.id}`}>
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground" data-testid={`text-checkin-date-${ci.id}`}>
                          {ci.recordedAt
                            ? new Date(ci.recordedAt).toLocaleDateString("en-US", {
                                month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                                hour12: timeFormat === "12h",
                              })
                            : ""}
                        </p>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          {ci.sleepHours != null && (
                            <span className="text-xs flex items-center gap-1">
                              <Moon className="h-3 w-3 text-muted-foreground" />
                              <span className="tabular-nums">{ci.sleepHours}h</span>
                            </span>
                          )}
                          {ci.energy != null && (
                            <span className="text-xs flex items-center gap-1">
                              <Zap className="h-3 w-3 text-muted-foreground" />
                              <span className="tabular-nums">{ci.energy}</span>
                            </span>
                          )}
                          {ci.sorenessLevel != null && (
                            <span className="text-xs flex items-center gap-1">
                              <Activity className="h-3 w-3 text-muted-foreground" />
                              <span className="tabular-nums">{ci.sorenessLevel}</span>
                            </span>
                          )}
                          {ci.mood != null && (
                            <span className="text-xs flex items-center gap-1">
                              <Smile className="h-3 w-3 text-muted-foreground" />
                              <span className="tabular-nums">{ci.mood}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`text-lg font-bold tabular-nums ${getScoreTextClass(ciScore)}`} data-testid={`text-checkin-score-${ci.id}`}>
                          {ciScore}
                        </span>
                        <p className="text-[9px] text-muted-foreground uppercase">score</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
