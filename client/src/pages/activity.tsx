/**
 * client/src/pages/activity.tsx
 *
 * Page: Activity. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { lbToKg } from "@/lib/units";
import { Dumbbell, Clock, Shield, Award, TrendingUp, Flame, Target, Activity as ActivityIcon, Trophy, ChevronLeft, ChevronRight, Snowflake, ChevronDown, ChevronUp } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { asDate } from "@/lib/dates";

interface ActivityWorkout {
  id: number;
  completedAt: string;
  duration: number | null;
  dayLabel: string;
  programName: string | null;
  isFreeform: boolean;
  volume: number;
  totalSets: number;
}

interface ExerciseSummaryItem {
  exerciseId: number;
  exerciseName: string;
  muscleGroup: string;
  setsCompleted: number;
  setsTotal: number;
  bestWeight: number;
  bestReps: number;
  isSessionPR: boolean;
  volume: number;
}

interface WorkoutSummaryData {
  exercises: ExerciseSummaryItem[];
  setsCompleted: number;
  setsTotal: number;
  volumeByMuscleGroup: { muscleGroup: string; volumeLbs: number; percent: number }[];
  prExercises: string[];
}

function WorkoutSummaryBreakdown({ workoutId }: { workoutId: number }) {
  const { weightUnit } = useUnits();
  const { data, isLoading, isError } = useQuery<WorkoutSummaryData>({
    queryKey: ["/api/workout-logs", workoutId, "summary"],
  });

  if (isLoading) {
    return (
      <div className="pt-2 space-y-2" data-testid={`skeleton-summary-${workoutId}`}>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <p className="text-xs text-muted-foreground pt-2" data-testid={`text-summary-error-${workoutId}`}>
        Could not load breakdown.
      </p>
    );
  }

  const exercises = data.exercises.filter(e => e.setsCompleted > 0 || e.setsTotal > 0);

  if (exercises.length === 0) {
    return (
      <p className="text-xs text-muted-foreground pt-2" data-testid={`text-summary-empty-${workoutId}`}>
        No exercises logged.
      </p>
    );
  }

  return (
    <div className="pt-3 space-y-2" data-testid={`breakdown-${workoutId}`}>
      {exercises.map(ex => (
        <div
          key={ex.exerciseId}
          className="flex items-center justify-between gap-2"
          data-testid={`row-exercise-${workoutId}-${ex.exerciseId}`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-medium truncate" data-testid={`text-exercise-name-${workoutId}-${ex.exerciseId}`}>
                {ex.exerciseName}
              </span>
              {ex.isSessionPR && (
                <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4 bg-amber-500/20 text-amber-600 border-0" data-testid={`badge-pr-${workoutId}-${ex.exerciseId}`}>
                  PR
                </Badge>
              )}
            </div>
            <p className="text-[10px] text-muted-foreground capitalize">
              {ex.muscleGroup.replace(/_/g, " ")}
            </p>
          </div>
          <div className="text-right shrink-0 space-y-0.5">
            <p className="text-xs tabular-nums font-medium" data-testid={`text-sets-${workoutId}-${ex.exerciseId}`}>
              {ex.setsCompleted}/{ex.setsTotal} sets
            </p>
            {ex.bestWeight > 0 && (
              <p className="text-[10px] text-muted-foreground tabular-nums" data-testid={`text-best-${workoutId}-${ex.exerciseId}`}>
                {weightUnit === "kg" ? lbToKg(ex.bestWeight).toFixed(1) : ex.bestWeight} {weightUnit} × {ex.bestReps}
              </p>
            )}
          </div>
        </div>
      ))}
      {data.prExercises.length > 0 && (
        <p className="text-[10px] text-amber-600 font-medium pt-1" data-testid={`text-prs-${workoutId}`}>
          New PRs: {data.prExercises.join(", ")}
        </p>
      )}
    </div>
  );
}

interface ActivityData {
  totalWorkouts: number;
  totalMinutes: number;
  workouts: ActivityWorkout[];
}

interface AdherenceBadge {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  icon: string;
}

interface AdherenceData {
  completionRate: number;
  exerciseCompletionRate: number;
  currentStreak: number;
  longestStreak: number;
  effortScore: number;
  totalWorkouts: number;
  totalSets: number;
  totalVolume: number;
  badges: AdherenceBadge[];
}

const badgeIcons: Record<string, typeof Dumbbell> = {
  Dumbbell,
  Shield,
  Award,
  TrendingUp,
  Flame,
  Target,
  Activity: ActivityIcon,
  Trophy,
};

function ProgressRing({ progress, size = 40, strokeWidth = 3 }: {
  progress: number;
  size?: number;
  strokeWidth?: number;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - Math.min(progress, 1));
  const center = size / 2;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle
        cx={center} cy={center} r={radius}
        fill="none"
        stroke="hsl(var(--border))"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={center} cy={center} r={radius}
        fill="none"
        stroke="hsl(var(--primary))"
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

function formatDuration(minutes: number | null): string {
  if (!minutes) return "--:--";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}`;
  return `${m}:00`;
}

function groupByMonth(workouts: ActivityWorkout[]): Map<string, { label: string; count: number; minutes: number; workouts: ActivityWorkout[] }> {
  const groups = new Map<string, { label: string; count: number; minutes: number; workouts: ActivityWorkout[] }>();

  for (const w of workouts) {
    const date = new Date(w.completedAt);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const label = date.toLocaleDateString("en-US", { month: "long", year: "numeric" });

    if (!groups.has(key)) {
      groups.set(key, { label, count: 0, minutes: 0, workouts: [] });
    }
    const group = groups.get(key)!;
    group.count++;
    group.minutes += w.duration || 0;
    group.workouts.push(w);
  }

  return groups;
}

function formatWorkoutDate(dateStr: string): string {
  const date = asDate(dateStr);
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function WorkoutCalendar({ workouts }: { workouts: ActivityWorkout[] }) {
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const workoutDates = new Set(
    workouts.map((w) => {
      const d = new Date(w.completedAt);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    })
  );

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const today = new Date();
  const isToday = (d: number) =>
    today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;

  const hasWorkout = (d: number) => workoutDates.has(`${year}-${month}-${d}`);

  const monthWorkoutCount = workouts.filter((w) => {
    const d = new Date(w.completedAt);
    return d.getFullYear() === year && d.getMonth() === month;
  }).length;

  const prevMonth = () => setCurrentMonth(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(year, month + 1, 1));

  const monthLabel = currentMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const cells: { day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push({ day: daysInPrevMonth - firstDay + 1 + i, inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, inMonth: true });
  }
  const remaining = 7 - (cells.length % 7);
  if (remaining < 7) {
    for (let i = 1; i <= remaining; i++) {
      cells.push({ day: i, inMonth: false });
    }
  }

  const dayHeaders = ["S", "M", "T", "W", "T", "F", "S"];

  return (
    <Card data-testid="card-workout-calendar">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <Button aria-label="Previous month"
            size="icon"
            variant="ghost"
            onClick={prevMonth}
            data-testid="button-calendar-prev"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-bold" data-testid="text-calendar-month">{monthLabel}</span>
          <Button aria-label="Next month"
            size="icon"
            variant="ghost"
            onClick={nextMonth}
            data-testid="button-calendar-next"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {dayHeaders.map((h, i) => (
            <div key={i} className="text-[10px] text-muted-foreground font-medium py-1">{h}</div>
          ))}

          {cells.map((cell, i) => {
            if (!cell.inMonth) {
              return (
                <div key={i} className="flex items-center justify-center h-8">
                  <span className="text-xs tabular-nums text-muted-foreground">{cell.day}</span>
                </div>
              );
            }

            const workout = hasWorkout(cell.day);
            const todayDay = isToday(cell.day);

            return (
              <div key={i} className="flex items-center justify-center h-8">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center ${
                    workout
                      ? "bg-primary text-primary-foreground"
                      : todayDay
                        ? "ring-2 ring-primary"
                        : ""
                  }`}
                >
                  <span className={`text-xs tabular-nums ${workout ? "font-bold" : ""}`}>{cell.day}</span>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[10px] text-muted-foreground text-center mt-3 tabular-nums">
          {monthWorkoutCount} workout{monthWorkoutCount !== 1 ? "s" : ""} this month
        </p>
      </CardContent>
    </Card>
  );
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function StreakFreezeCard() {
  const { toast } = useToast();
  const monthKey = getCurrentMonthKey();
  const storageKey = `volt_freezes_${monthKey}`;
  const [freezesUsed, setFreezesUsed] = useState<number>(() => {
    const stored = localStorage.getItem(storageKey);
    return stored ? parseInt(stored, 10) : 0;
  });

  useEffect(() => {
    localStorage.setItem(storageKey, String(freezesUsed));
  }, [freezesUsed, storageKey]);

  const remaining = 3 - freezesUsed;

  const handleUseFreeze = async () => {
    if (freezesUsed >= 3) return;
    try {
      await apiRequest("POST", "/api/streak-freeze", {});
      setFreezesUsed(prev => prev + 1);
      toast({ title: "Streak freeze activated! Your streak is protected." });
    } catch {
      toast({ title: "Could not activate streak freeze", variant: "destructive" });
    }
  };

  return (
    <Card data-testid="card-streak-freeze">
      <CardContent className="p-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Snowflake className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold">Streak Freeze</p>
            <p className="text-[10px] text-muted-foreground" data-testid="text-freezes-remaining">
              {remaining}/3 available this month
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={freezesUsed >= 3}
          onClick={handleUseFreeze}
          data-testid="button-use-freeze"
        >
          Use Freeze
        </Button>
      </CardContent>
    </Card>
  );
}

export default function Activity() {
  const { weightUnit } = useUnits();
  const wConv = (lb: number) => weightUnit === "kg" ? lbToKg(lb) : lb;
  const [expandedWorkoutId, setExpandedWorkoutId] = useState<number | null>(null);

  const { data, isLoading } = useQuery<ActivityData>({
    queryKey: ["/api/activity"],
  });

  const { data: adherenceData, isLoading: adherenceLoading } = useQuery<AdherenceData>({
    queryKey: ["/api/adherence"],
  });

  if (isLoading) {
    return (
      <div className="max-w-lg mx-auto p-4 space-y-4">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const monthGroups = data ? groupByMonth(data.workouts) : new Map();

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-activity-title">Activity</h1>
      </div>

      <div className="px-4 pb-4">
        <WorkoutCalendar workouts={data?.workouts || []} />
      </div>

      <div className="px-4 pb-6">
        <div className="text-center space-y-2 py-8">
          <p className="text-6xl font-bold tracking-tight tabular-nums" data-testid="text-total-workouts">
            {data?.totalWorkouts || 0}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="text-total-workouts-label">Total Workouts</p>

          <div className="pt-2">
            <p className="text-2xl font-bold tabular-nums" data-testid="text-total-minutes">
              {data?.totalMinutes || 0}
            </p>
            <p className="text-sm text-muted-foreground" data-testid="text-total-minutes-label">Total Minutes</p>
          </div>
        </div>
      </div>

      <div className="px-4 pb-4">
        {adherenceLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-20 rounded-md" />
              <Skeleton className="h-20 rounded-md" />
              <Skeleton className="h-20 rounded-md" />
              <Skeleton className="h-20 rounded-md" />
            </div>
            <Skeleton className="h-4 w-28 mt-4" />
            <Skeleton className="h-20 w-full rounded-md" />
          </div>
        ) : adherenceData && (adherenceData.totalWorkouts > 0 || adherenceData.badges.length > 0) ? (
          <div className="space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-adherence-label">Adherence</h2>
            <div className="grid grid-cols-2 gap-3">
              <Card data-testid="card-session-completion">
                <CardContent className="p-3 flex items-center gap-3 flex-wrap">
                  <div className="relative shrink-0">
                    <ProgressRing progress={adherenceData.completionRate / 100} size={40} strokeWidth={3} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-[9px] font-bold tabular-nums">{adherenceData.completionRate}</span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold tabular-nums" data-testid="text-session-completion">{adherenceData.completionRate}%</p>
                    <p className="text-[10px] text-muted-foreground">Session Completion</p>
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-exercise-completion">
                <CardContent className="p-3 flex items-center gap-3 flex-wrap">
                  <div className="relative shrink-0">
                    <ProgressRing progress={adherenceData.exerciseCompletionRate / 100} size={40} strokeWidth={3} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-[9px] font-bold tabular-nums">{adherenceData.exerciseCompletionRate}</span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold tabular-nums" data-testid="text-exercise-completion">{adherenceData.exerciseCompletionRate}%</p>
                    <p className="text-[10px] text-muted-foreground">Exercise Completion</p>
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-consistency-streak">
                <CardContent className="p-3 flex items-center gap-3 flex-wrap">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <Flame className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold tabular-nums" data-testid="text-current-streak">{adherenceData.currentStreak}</p>
                    <p className="text-[10px] text-muted-foreground">wk streak</p>
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-effort-score">
                <CardContent className="p-3 flex items-center gap-3 flex-wrap">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <ActivityIcon className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold tabular-nums" data-testid="text-effort-score">{adherenceData.effortScore}</p>
                    <p className="text-[10px] text-muted-foreground">Effort Score</p>
                  </div>
                </CardContent>
              </Card>
            </div>

            <StreakFreezeCard />

            {adherenceData.badges.length > 0 && (
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-achievements-label">Achievements</h2>
                <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4">
                  {adherenceData.badges.map((badge) => {
                    const IconComponent = badgeIcons[badge.icon] || Dumbbell;
                    return (
                      <Card
                        key={badge.id}
                        className={`shrink-0 w-28 ${!badge.unlocked ? "opacity-40" : ""}`}
                        data-testid={`card-badge-${badge.id}`}
                      >
                        <CardContent className="p-3 flex flex-col items-center text-center gap-1.5">
                          <IconComponent className={`h-5 w-5 ${badge.unlocked ? "text-primary" : "text-muted-foreground"}`} />
                          <p className="text-[10px] font-medium leading-tight" data-testid={`text-badge-name-${badge.id}`}>{badge.name}</p>
                          <p className="text-[9px] text-muted-foreground leading-tight" data-testid={`text-badge-desc-${badge.id}`}>{badge.description}</p>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="border-t border-border" />

      <div className="px-4 pt-4">
        <h2 className="text-lg font-bold mb-4" data-testid="text-history-label">Workout History</h2>
      </div>

      {data?.workouts.length === 0 && (
        <div className="px-4 py-12 text-center">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
            <Dumbbell className="h-8 w-8 text-primary" />
          </div>
          <p className="text-muted-foreground text-sm" data-testid="text-empty-activity">No workouts logged yet. Start your first workout!</p>
        </div>
      )}

      {Array.from(monthGroups.entries()).map(([key, group]: [string, { label: string; count: number; minutes: number; workouts: ActivityWorkout[] }]) => (
        <div key={key} className="mb-2">
          <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-base font-bold" data-testid={`text-month-${key}`}>{group.label}</h3>
            <span className="text-xs text-muted-foreground" data-testid={`text-month-summary-${key}`}>
              {group.count} Workout{group.count !== 1 ? "s" : ""}{group.minutes > 0 ? `  ${group.minutes} Mins` : ""}
            </span>
          </div>

          <div className="px-4 space-y-1">
            {group.workouts.map((w) => {
              const isExpanded = expandedWorkoutId === w.id;
              return (
                <div
                  key={w.id}
                  className="py-3 border-b border-border last:border-0"
                  data-testid={`row-workout-${w.id}`}
                >
                  <button
                    className="w-full flex items-center gap-3 text-left"
                    onClick={() => setExpandedWorkoutId(isExpanded ? null : w.id)}
                    data-testid={`button-expand-workout-${w.id}`}
                  >
                    <div className="w-12 h-12 rounded-md bg-card border border-border flex items-center justify-center shrink-0">
                      <Dumbbell className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-medium truncate" data-testid={`text-workout-label-${w.id}`}>{w.dayLabel}</p>
                        {w.isFreeform && (
                          <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4 shrink-0" data-testid={`badge-freeform-${w.id}`}>
                            Freeform
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-muted-foreground" data-testid={`text-workout-date-${w.id}`}>{formatWorkoutDate(w.completedAt)}</span>
                        {w.duration && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDuration(w.duration)}
                          </span>
                        )}
                        {w.programName && (
                          <span className="text-xs text-muted-foreground truncate">{w.programName}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {w.volume > 0 && (
                        <div className="text-right">
                          <p className="text-xs font-medium tabular-nums" data-testid={`text-workout-volume-${w.id}`}>{Math.round(wConv(w.volume)).toLocaleString()}</p>
                          <p className="text-[9px] text-muted-foreground">vol ({weightUnit})</p>
                        </div>
                      )}
                      {isExpanded
                        ? <ChevronUp className="h-4 w-4 text-muted-foreground" />
                        : <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      }
                    </div>
                  </button>
                  {isExpanded && (
                    <div className="mt-2 pl-12 border-t border-border/50 pt-2" data-testid={`section-breakdown-${w.id}`}>
                      <WorkoutSummaryBreakdown workoutId={w.id} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
