import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { Dumbbell, TrendingUp, Scale, Clock, Flame, ChevronRight, Target, Zap, Activity, Heart, LayoutGrid, Beaker, User, Trophy, UtensilsCrossed, ClipboardCheck, Video, Music, Shield, Wrench, Battery, Repeat } from "lucide-react";
import { WeeklyCheckinCard } from "@/components/weekly-checkin-card";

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
        <div className="shimmer-loading h-10 w-48 rounded-lg" />
        <div className="shimmer-loading h-44 w-full rounded-xl" />
        <div className="grid grid-cols-3 gap-3">
          <div className="shimmer-loading h-24 rounded-xl" />
          <div className="shimmer-loading h-24 rounded-xl" />
          <div className="shimmer-loading h-24 rounded-xl" />
        </div>
        <div className="shimmer-loading h-48 w-full rounded-xl" />
      </div>
    );
  }

  const hasProgram = data?.activeProgram && data?.program;
  const weekProgress = hasProgram ? data.activeProgram.currentWeek / data.program.totalWeeks : 0;

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="space-y-1 pt-2 animate-fade-in-up">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest" data-testid="text-greeting">Ready to train</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-dashboard-title">
          {hasProgram ? data.program.name : "Your Training"}
        </h1>
      </div>

      <div className="animate-fade-in-up stagger-1">
        <WeeklyCheckinCard />
      </div>

      {hasProgram ? (
        <>
          <Card className="overflow-hidden animate-fade-in-up stagger-1" data-testid="card-program-hero">
            <div className="relative">
              <div className="absolute inset-0 gradient-hero opacity-5 rounded-xl" />
              <CardContent className="p-5 relative">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="relative">
                    <ProgressRing progress={weekProgress} size={76} strokeWidth={5} />
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-extrabold leading-none stat-number" data-testid="text-week-number">{data.activeProgram.currentWeek}</span>
                      <span className="text-[8px] text-muted-foreground uppercase tracking-widest mt-0.5">week</span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className="text-[9px] uppercase tracking-wider font-semibold">
                        Week {data.activeProgram.currentWeek}/{data.program.totalWeeks}
                      </Badge>
                      <Badge variant="outline" className="text-[9px] uppercase tracking-wider">
                        Day {data.activeProgram.currentDay}
                      </Badge>
                    </div>
                    <div className="w-full bg-border/50 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-primary to-primary/80 h-2 rounded-full transition-all duration-700 ease-out"
                        style={{ width: `${weekProgress * 100}%` }}
                        data-testid="progress-bar-week"
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground font-medium">
                      {Math.round(weekProgress * 100)}% complete
                    </p>
                  </div>
                </div>

                <Button
                  className="w-full mt-5 h-12 text-sm font-bold tracking-wide glow-primary rounded-xl"
                  size="lg"
                  onClick={() => setLocation("/workout")}
                  data-testid="button-start-workout"
                >
                  <Dumbbell className="mr-2 h-5 w-5" />
                  Start Today's Workout
                </Button>
              </CardContent>
            </div>
          </Card>

          <div className="grid grid-cols-3 gap-3 animate-fade-in-up stagger-2">
            <Card className="premium-card" data-testid="card-stat-workouts">
              <CardContent className="p-3.5 flex flex-col items-center gap-1.5">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Flame className="h-4 w-4 text-primary" />
                </div>
                <span className="text-xl font-extrabold stat-number" data-testid="text-total-workouts">{data.totalWorkouts}</span>
                <span className="text-[10px] text-muted-foreground font-medium">Workouts</span>
              </CardContent>
            </Card>
            <Card className="premium-card" data-testid="card-stat-days">
              <CardContent className="p-3.5 flex flex-col items-center gap-1.5">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Target className="h-4 w-4 text-primary" />
                </div>
                <span className="text-xl font-extrabold stat-number" data-testid="text-days-per-week">{data.program.daysPerWeek}x</span>
                <span className="text-[10px] text-muted-foreground font-medium">Per Week</span>
              </CardContent>
            </Card>
            <Card className="premium-card" data-testid="card-stat-type">
              <CardContent className="p-3.5 flex flex-col items-center gap-1.5">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Zap className="h-4 w-4 text-primary" />
                </div>
                <span className="text-xl font-extrabold stat-number" data-testid="text-program-weeks">{data.program.totalWeeks}</span>
                <span className="text-[10px] text-muted-foreground font-medium">Weeks</span>
              </CardContent>
            </Card>
          </div>

          {adherenceData && adherenceData.totalWorkouts > 0 && (
            <Card className="animate-fade-in-up stagger-3" data-testid="card-adherence-summary">
              <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-orange-500/10 flex items-center justify-center">
                    <Flame className="h-4.5 w-4.5 text-orange-500" />
                  </div>
                  <div>
                    <span className="text-lg font-extrabold stat-number" data-testid="text-dashboard-streak">{adherenceData.currentStreak}</span>
                    <p className="text-[10px] text-muted-foreground font-medium -mt-0.5">Week Streak</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <ProgressRing progress={adherenceData.completionRate / 100} size={36} strokeWidth={3} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-[8px] font-bold stat-number">{adherenceData.completionRate}</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-lg font-extrabold stat-number" data-testid="text-dashboard-completion">{adherenceData.completionRate}%</span>
                    <p className="text-[10px] text-muted-foreground font-medium -mt-0.5">Completion</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {data.todayExercises.length > 0 && (
            <div className="animate-fade-in-up stagger-3">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground" data-testid="text-today-preview-label">Today's Workout</h2>
                <Badge variant="secondary" className="text-[9px]">{data.todayExercises.length} exercises</Badge>
              </div>
              <Card>
                <CardContent className="p-0 divide-y divide-border/50">
                  {data.todayExercises.map((ex, i) => (
                    <div
                      key={ex.id}
                      className="flex items-center gap-3 flex-wrap px-4 py-3.5 transition-colors hover:bg-muted/30"
                      data-testid={`row-today-exercise-${i}`}
                    >
                      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold text-primary stat-number">{i + 1}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{ex.name}</p>
                        <p className="text-[10px] text-muted-foreground font-medium">{ex.sets} x {ex.reps}</p>
                      </div>
                      <Badge variant="secondary" className="text-[9px] uppercase tracking-wider font-medium">
                        {ex.muscleGroup.replace(/_/g, " ")}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

          {data.recentWorkouts.length > 0 && (
            <div className="animate-fade-in-up stagger-4">
              <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3" data-testid="text-recent-label">Recent Sessions</h2>
              <div className="space-y-2">
                {data.recentWorkouts.map((w) => (
                  <Card key={w.id} className="premium-card" data-testid={`card-recent-workout-${w.id}`}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{w.dayLabel}</p>
                          <p className="text-[10px] text-muted-foreground font-medium">{formatDate(w.completedAt)}</p>
                        </div>
                        <div className="flex items-center gap-5 flex-wrap">
                          {w.duration && (
                            <div className="text-right">
                              <p className="text-xs font-bold stat-number">{w.duration}m</p>
                              <p className="text-[9px] text-muted-foreground font-medium">Duration</p>
                            </div>
                          )}
                          <div className="text-right">
                            <p className="text-xs font-bold stat-number">{w.volume.toLocaleString()}</p>
                            <p className="text-[9px] text-muted-foreground font-medium">Volume</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs font-bold stat-number">{w.totalSets}</p>
                            <p className="text-[9px] text-muted-foreground font-medium">Sets</p>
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
        <Card className="overflow-hidden animate-fade-in-up stagger-1" data-testid="card-no-program">
          <div className="relative">
            <div className="absolute inset-0 gradient-hero opacity-5 rounded-xl" />
            <CardContent className="py-14 text-center space-y-5 relative">
              <div className="mx-auto w-20 h-20 rounded-2xl gradient-primary flex items-center justify-center shadow-lg">
                <Dumbbell className="h-10 w-10 text-primary-foreground" />
              </div>
              <div>
                <p className="font-extrabold text-xl tracking-tight">No Active Program</p>
                <p className="text-sm text-muted-foreground mt-1.5">Choose a program to get started</p>
              </div>
              <Button size="lg" className="h-12 px-8 rounded-xl font-bold glow-primary" onClick={() => setLocation("/programs")} data-testid="button-choose-program">
                Browse Programs
              </Button>
            </CardContent>
          </div>
        </Card>
      )}

      {data?.latestBody && (
        <div className="animate-fade-in-up stagger-4">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
            <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground" data-testid="text-body-label">Body Stats</h2>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setLocation("/body")}
              data-testid="button-view-body"
            >
              View All
              <ChevronRight className="ml-1 h-3 w-3" />
            </Button>
          </div>
          <Card>
            <CardContent className="p-5">
              <div className="grid grid-cols-3 gap-4">
                {data.latestBody.weight && (
                  <div className="text-center">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center mx-auto mb-2">
                      <Scale className="h-4 w-4 text-blue-500" />
                    </div>
                    <p className="text-lg font-extrabold stat-number" data-testid="text-latest-weight">{data.latestBody.weight}</p>
                    <p className="text-[10px] text-muted-foreground font-medium">lbs</p>
                  </div>
                )}
                {data.latestBody.bodyFatPercent && (
                  <div className="text-center">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center mx-auto mb-2">
                      <TrendingUp className="h-4 w-4 text-emerald-500" />
                    </div>
                    <p className="text-lg font-extrabold stat-number" data-testid="text-latest-bodyfat">{data.latestBody.bodyFatPercent}%</p>
                    <p className="text-[10px] text-muted-foreground font-medium">Body Fat</p>
                  </div>
                )}
                {data.latestBody.weight && data.latestBody.bodyFatPercent && (
                  <div className="text-center">
                    <div className="w-9 h-9 rounded-xl bg-purple-500/10 flex items-center justify-center mx-auto mb-2">
                      <Dumbbell className="h-4 w-4 text-purple-500" />
                    </div>
                    <p className="text-lg font-extrabold stat-number" data-testid="text-latest-leanmass">
                      {(data.latestBody.weight * (1 - data.latestBody.bodyFatPercent / 100)).toFixed(1)}
                    </p>
                    <p className="text-[10px] text-muted-foreground font-medium">Lean Mass</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="animate-fade-in-up stagger-5">
        <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Quick Access</h2>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { href: "/video-coach", icon: Video, label: "Video Coach", desc: "AI form analysis", color: "bg-red-500/10", iconColor: "text-red-500", testId: "card-video-coach-link" },
            { href: "/exercises", icon: Dumbbell, label: "Exercises", desc: "103 exercises", color: "bg-primary/10", iconColor: "text-primary", testId: "card-exercises-link" },
            { href: "/records", icon: Trophy, label: "PRs", desc: "Personal records", color: "bg-amber-500/10", iconColor: "text-amber-500", testId: "card-records-link" },
            { href: "/nutrition", icon: UtensilsCrossed, label: "Nutrition", desc: "Daily macros", color: "bg-emerald-500/10", iconColor: "text-emerald-500", testId: "card-nutrition-link" },
            { href: "/report-card", icon: ClipboardCheck, label: "Report Card", desc: "Weekly grades", color: "bg-indigo-500/10", iconColor: "text-indigo-500", testId: "card-report-link" },
            { href: "/body", icon: Scale, label: "Body Stats", desc: "Track progress", color: "bg-blue-500/10", iconColor: "text-blue-500", testId: "card-body-link" },
            { href: "/volume", icon: Target, label: "Volume", desc: "Muscle tracking", color: "bg-violet-500/10", iconColor: "text-violet-500", testId: "card-volume-link" },
            { href: "/recovery", icon: Heart, label: "Recovery", desc: "Readiness check", color: "bg-pink-500/10", iconColor: "text-pink-500", testId: "card-recovery-link" },
            { href: "/programs", icon: LayoutGrid, label: "Programs", desc: "Browse training", color: "bg-cyan-500/10", iconColor: "text-cyan-500", testId: "card-programs-link" },
            { href: "/creatine", icon: Beaker, label: "Creatine", desc: "Saturation tracker", color: "bg-teal-500/10", iconColor: "text-teal-500", testId: "card-creatine-link" },
            { href: "/cardio", icon: Zap, label: "Cardio", desc: "VO2max training", color: "bg-orange-500/10", iconColor: "text-orange-500", testId: "card-cardio-link" },
            { href: "/challenges", icon: Trophy, label: "Challenges", desc: "Earn badges", color: "bg-yellow-500/10", iconColor: "text-yellow-500", testId: "card-challenges-link" },
            { href: "/recovery-score", icon: Battery, label: "Wellness", desc: "Readiness score", color: "bg-green-500/10", iconColor: "text-green-500", testId: "card-wellness-link" },
            { href: "/workout-music", icon: Music, label: "Music", desc: "Workout playlists", color: "bg-fuchsia-500/10", iconColor: "text-fuchsia-500", testId: "card-music-link" },
            { href: "/ai-spotter", icon: Shield, label: "AI Spotter", desc: "Form guardian", color: "bg-rose-500/10", iconColor: "text-rose-500", testId: "card-spotter-link" },
            { href: "/customize-plan", icon: Repeat, label: "Customize Plan", desc: "Swap exercises", color: "bg-indigo-500/10", iconColor: "text-indigo-500", testId: "card-customize-link" },
            { href: "/program-builder", icon: Wrench, label: "Build Program", desc: "Custom workouts", color: "bg-sky-500/10", iconColor: "text-sky-500", testId: "card-builder-link" },
            { href: "/profile", icon: User, label: "Profile", desc: "Goals & macros", color: "bg-slate-500/10", iconColor: "text-slate-500", testId: "card-profile-link" },
          ].map((item) => (
            <Card key={item.href} className="premium-card hover-elevate cursor-pointer" onClick={() => setLocation(item.href)} data-testid={item.testId}>
              <CardContent className="p-3.5 flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl ${item.color} flex items-center justify-center shrink-0`}>
                  <item.icon className={`h-5 w-5 ${item.iconColor}`} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{item.label}</p>
                  <p className="text-[10px] text-muted-foreground font-medium">{item.desc}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
