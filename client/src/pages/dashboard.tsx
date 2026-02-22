import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { Dumbbell, TrendingUp, Scale, Clock, Flame, ChevronRight, Target, Zap, Activity, Heart, LayoutGrid, Beaker, User, Trophy, UtensilsCrossed, ClipboardCheck } from "lucide-react";

interface DashboardData {
  activeProgram: any;
  program: any;
  totalWorkouts: number;
  recentWorkouts: {
    id: number;
    completedAt: string;
    duration: number | null;
    dayLabel: string;
    volume: number;
    totalReps: number;
    totalSets: number;
  }[];
  todayExercises: {
    id: number;
    name: string;
    muscleGroup: string;
    sets: number;
    reps: string;
  }[];
  latestBody: any;
  bodyEntries: any[];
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
  badges: any[];
}

function ProgressRing({ progress, size = 64, strokeWidth = 5 }: {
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

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard"],
  });
  const { data: adherenceData } = useQuery<AdherenceData>({
    queryKey: ["/api/adherence"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-40 w-full rounded-md" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-20 rounded-md" />
          <Skeleton className="h-20 rounded-md" />
          <Skeleton className="h-20 rounded-md" />
        </div>
        <Skeleton className="h-48 w-full rounded-md" />
      </div>
    );
  }

  const hasProgram = data?.activeProgram && data?.program;
  const weekProgress = hasProgram ? data.activeProgram.currentWeek / data.program.totalWeeks : 0;

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="space-y-1 pt-2">
        <p className="text-sm text-muted-foreground" data-testid="text-greeting">Ready to train</p>
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-dashboard-title">
          {hasProgram ? data.program.name : "Your Training"}
        </h1>
      </div>

      {hasProgram ? (
        <>
          <Card data-testid="card-program-hero">
            <CardContent className="p-4">
              <div className="flex items-center gap-4 flex-wrap">
                <div className="relative">
                  <ProgressRing progress={weekProgress} size={72} strokeWidth={5} />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-lg font-bold leading-none" data-testid="text-week-number">{data.activeProgram.currentWeek}</span>
                    <span className="text-[9px] text-muted-foreground uppercase">week</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-muted-foreground">
                      Week {data.activeProgram.currentWeek} of {data.program.totalWeeks}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Day {data.activeProgram.currentDay}
                    </span>
                  </div>
                  <div className="w-full bg-border rounded-full h-1.5">
                    <div
                      className="bg-primary h-1.5 rounded-full transition-all duration-500"
                      style={{ width: `${weekProgress * 100}%` }}
                      data-testid="progress-bar-week"
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {Math.round(weekProgress * 100)}% complete
                  </p>
                </div>
              </div>

              <Button
                className="w-full mt-4"
                size="lg"
                onClick={() => setLocation("/workout")}
                data-testid="button-start-workout"
              >
                <Dumbbell className="mr-2 h-5 w-5" />
                Start Today's Workout
              </Button>
            </CardContent>
          </Card>

          <div className="grid grid-cols-3 gap-3">
            <Card data-testid="card-stat-workouts">
              <CardContent className="p-3 flex flex-col items-center gap-1">
                <Flame className="h-4 w-4 text-primary" />
                <span className="text-xl font-bold tabular-nums" data-testid="text-total-workouts">{data.totalWorkouts}</span>
                <span className="text-[10px] text-muted-foreground">Workouts</span>
              </CardContent>
            </Card>
            <Card data-testid="card-stat-days">
              <CardContent className="p-3 flex flex-col items-center gap-1">
                <Target className="h-4 w-4 text-primary" />
                <span className="text-xl font-bold tabular-nums" data-testid="text-days-per-week">{data.program.daysPerWeek}x</span>
                <span className="text-[10px] text-muted-foreground">Per Week</span>
              </CardContent>
            </Card>
            <Card data-testid="card-stat-type">
              <CardContent className="p-3 flex flex-col items-center gap-1">
                <Zap className="h-4 w-4 text-primary" />
                <span className="text-xl font-bold tabular-nums" data-testid="text-program-weeks">{data.program.totalWeeks}</span>
                <span className="text-[10px] text-muted-foreground">Weeks</span>
              </CardContent>
            </Card>
          </div>

          {adherenceData && adherenceData.totalWorkouts > 0 && (
            <Card data-testid="card-adherence-summary">
              <CardContent className="p-3 flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-primary" />
                  <span className="text-sm font-bold tabular-nums" data-testid="text-dashboard-streak">{adherenceData.currentStreak}</span>
                  <span className="text-xs text-muted-foreground">wk streak</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <ProgressRing progress={adherenceData.completionRate / 100} size={28} strokeWidth={3} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-[7px] font-bold tabular-nums">{adherenceData.completionRate}</span>
                    </div>
                  </div>
                  <span className="text-sm font-bold tabular-nums" data-testid="text-dashboard-completion">{adherenceData.completionRate}%</span>
                  <span className="text-xs text-muted-foreground">completion</span>
                </div>
              </CardContent>
            </Card>
          )}

          {data.todayExercises.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-today-preview-label">Today's Workout</h2>
                <span className="text-xs text-muted-foreground">{data.todayExercises.length} exercises</span>
              </div>
              <Card>
                <CardContent className="p-0">
                  {data.todayExercises.map((ex, i) => (
                    <div
                      key={ex.id}
                      className={`flex items-center gap-3 flex-wrap px-4 py-3 ${
                        i < data.todayExercises.length - 1 ? "border-b border-border" : ""
                      }`}
                      data-testid={`row-today-exercise-${i}`}
                    >
                      <span className="text-xs text-muted-foreground w-5 text-center tabular-nums">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{ex.name}</p>
                        <p className="text-[10px] text-muted-foreground">{ex.sets}x{ex.reps}</p>
                      </div>
                      <Badge variant="secondary" className="text-[9px] uppercase tracking-wider">
                        {ex.muscleGroup.replace(/_/g, " ")}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

          {data.recentWorkouts.length > 0 && (
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-recent-label">Recent Sessions</h2>
              <div className="space-y-2">
                {data.recentWorkouts.map((w) => (
                  <Card key={w.id} data-testid={`card-recent-workout-${w.id}`}>
                    <CardContent className="p-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{w.dayLabel}</p>
                          <p className="text-[10px] text-muted-foreground">{formatDate(w.completedAt)}</p>
                        </div>
                        <div className="flex items-center gap-4 flex-wrap">
                          {w.duration && (
                            <div className="text-right">
                              <p className="text-xs font-bold tabular-nums">{w.duration}m</p>
                              <p className="text-[9px] text-muted-foreground">Duration</p>
                            </div>
                          )}
                          <div className="text-right">
                            <p className="text-xs font-bold tabular-nums">{w.volume.toLocaleString()}</p>
                            <p className="text-[9px] text-muted-foreground">Volume (lb)</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs font-bold tabular-nums">{w.totalSets}</p>
                            <p className="text-[9px] text-muted-foreground">Sets</p>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <Card data-testid="card-no-program">
          <CardContent className="py-12 text-center space-y-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <Dumbbell className="h-8 w-8 text-primary" />
            </div>
            <div>
              <p className="font-semibold text-lg">No Active Program</p>
              <p className="text-sm text-muted-foreground mt-1">Choose a Jeff Nippard program to get started</p>
            </div>
            <Button size="lg" onClick={() => setLocation("/programs")} data-testid="button-choose-program">
              Browse Programs
            </Button>
          </CardContent>
        </Card>
      )}

      {data?.latestBody && (
        <div>
          <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider" data-testid="text-body-label">Body Stats</h2>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground"
              onClick={() => setLocation("/body")}
              data-testid="button-view-body"
            >
              View All
              <ChevronRight className="ml-1 h-3 w-3" />
            </Button>
          </div>
          <Card>
            <CardContent className="p-4">
              <div className="grid grid-cols-3 gap-4">
                {data.latestBody.weight && (
                  <div className="text-center">
                    <Scale className="h-4 w-4 text-primary mx-auto mb-1" />
                    <p className="text-lg font-bold tabular-nums" data-testid="text-latest-weight">{data.latestBody.weight}</p>
                    <p className="text-[10px] text-muted-foreground">lbs</p>
                  </div>
                )}
                {data.latestBody.bodyFatPercent && (
                  <div className="text-center">
                    <TrendingUp className="h-4 w-4 text-primary mx-auto mb-1" />
                    <p className="text-lg font-bold tabular-nums" data-testid="text-latest-bodyfat">{data.latestBody.bodyFatPercent}%</p>
                    <p className="text-[10px] text-muted-foreground">Body Fat</p>
                  </div>
                )}
                {data.latestBody.weight && data.latestBody.bodyFatPercent && (
                  <div className="text-center">
                    <Dumbbell className="h-4 w-4 text-primary mx-auto mb-1" />
                    <p className="text-lg font-bold tabular-nums" data-testid="text-latest-leanmass">
                      {(data.latestBody.weight * (1 - data.latestBody.bodyFatPercent / 100)).toFixed(1)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Lean Mass</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/exercises")} data-testid="card-exercises-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Dumbbell className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Exercise Library</p>
              <p className="text-[10px] text-muted-foreground">103 exercises</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/body")} data-testid="card-body-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Scale className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Body Stats</p>
              <p className="text-[10px] text-muted-foreground">Track progress</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/volume")} data-testid="card-volume-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Target className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Volume Tracker</p>
              <p className="text-[10px] text-muted-foreground">Weekly muscle sets</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/recovery")} data-testid="card-recovery-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Heart className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Recovery</p>
              <p className="text-[10px] text-muted-foreground">Readiness check</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/programs")} data-testid="card-programs-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <LayoutGrid className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Programs</p>
              <p className="text-[10px] text-muted-foreground">Browse training</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/creatine")} data-testid="card-creatine-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Beaker className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Creatine</p>
              <p className="text-[10px] text-muted-foreground">Saturation tracker</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/records")} data-testid="card-records-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Trophy className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">PRs</p>
              <p className="text-[10px] text-muted-foreground">Personal records</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/nutrition")} data-testid="card-nutrition-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <UtensilsCrossed className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Nutrition</p>
              <p className="text-[10px] text-muted-foreground">Daily macros</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/report-card")} data-testid="card-report-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <ClipboardCheck className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Report Card</p>
              <p className="text-[10px] text-muted-foreground">Weekly grades</p>
            </div>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/profile")} data-testid="card-profile-link">
          <CardContent className="p-4 flex items-center gap-3 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <User className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Profile</p>
              <p className="text-[10px] text-muted-foreground">Goals & macros</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
