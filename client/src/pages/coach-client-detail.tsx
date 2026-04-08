import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation, useParams } from "wouter";
import {
  ArrowLeft, Dumbbell, Moon, Activity, Scale,
  Apple, TrendingUp, Flame, ChevronRight,
  Heart, BarChart2, Users, type LucideIcon
} from "lucide-react";

interface SetLogEntry {
  id: number;
  exerciseId: number | null;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  completed: boolean | null;
}

interface WorkoutSetGroup {
  workoutLogId: number;
  completedAt: string | null;
  sets: SetLogEntry[];
}

interface ClientDetail {
  rel: { coachUserId: string; clientUserId: string; joinedAt: string | null; notes: string | null };
  profile: {
    name?: string; age?: number; sex?: string; currentWeightLb?: number;
    goalType?: string; recommendedCalories?: number; role?: string;
  } | null;
  displayName: string | null;
  avatarUrl: string | null;
  recentWorkouts: Array<{ id: number; completedAt: string | null; duration: number | null; notes: string | null }>;
  recentSetLogs: WorkoutSetGroup[];
  recentCheckIns: Array<{ id: number; recordedAt: string | null; sleepHours: number | null; mood: number | null; stressLevel: number | null; sorenessLevel: number | null; energy: number | null }>;
  recentBodyComp: Array<{ id: number; recordedAt: string | null; weight: number | null; bodyFatPercent: number | null }>;
  recentNutrition: Array<{ id: number; logDate: string; foodName: string; calories: number; proteinG: number | null }>;
  activeProgram: { id: number; programId: number; programName: string | null; currentWeek: number; currentDay: number } | null;
  stats: { totalWorkouts: number; lastWorkout: string | null; avgSleep: number | null; avgMood: number | null };
}

function StatBox({ label, value, unit, icon: Icon, color }: { label: string; value: string | number | null; unit?: string; icon: LucideIcon; color: string }) {
  return (
    <div className="text-center p-3 rounded-xl bg-muted/20 border border-border/30">
      <Icon className={`h-4 w-4 mx-auto mb-1 ${color}`} />
      <p className="text-base font-bold tabular-nums">{value ?? "—"}{unit && value ? unit : ""}</p>
      <p className="text-[9px] text-muted-foreground leading-tight">{label}</p>
    </div>
  );
}

function formatDate(date: string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function moodLabel(v: number | null): string {
  if (!v) return "—";
  return ["", "😞", "😕", "😐", "🙂", "😄"][Math.min(5, Math.round(v))] || "—";
}

export default function CoachClientDetail() {
  const [, setLocation] = useLocation();
  const params = useParams<{ clientId: string }>();
  const clientId = params.clientId;

  const { data, isLoading, error } = useQuery<ClientDetail>({
    queryKey: ["/api/coach/clients", clientId],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 max-w-lg mx-auto text-center pt-16">
        <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
        <p className="text-sm text-muted-foreground mb-4">Client not found or not in your roster.</p>
        <Button onClick={() => setLocation("/coach")} data-testid="button-back-coach">Back to Dashboard</Button>
      </div>
    );
  }

  const { profile, displayName, avatarUrl, recentWorkouts, recentSetLogs, recentCheckIns, recentBodyComp, recentNutrition, activeProgram, stats } = data;

  const totalCaloriesToday = recentNutrition
    .filter(n => n.logDate === new Date().toISOString().split("T")[0])
    .reduce((s, n) => s + n.calories, 0);

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="flex items-center gap-3 pt-2">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/coach")} data-testid="button-back-coach">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0 overflow-hidden">
          {avatarUrl ? (
            <img src={avatarUrl} alt={displayName || "Client"} className="w-10 h-10 object-cover" loading="lazy" />
          ) : (
            <Users className="h-5 w-5 text-primary" />
          )}
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-black tracking-tight" data-testid="text-client-name">
            {displayName || profile?.name || "Client"}
          </h1>
          <p className="text-xs text-muted-foreground">
            {profile?.age && `${profile.age} yrs · `}
            {profile?.goalType?.replace("_", " ")}
          </p>
        </div>
        {activeProgram?.programName && (
          <Badge variant="secondary" className="text-[10px]">
            <Dumbbell className="h-3 w-3 mr-1" />
            {activeProgram.programName}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2" data-testid="grid-client-stats">
        <StatBox label="Sessions" value={stats.totalWorkouts} icon={Dumbbell} color="text-primary" />
        <StatBox label="Avg Sleep" value={stats.avgSleep ? stats.avgSleep.toFixed(1) : null} unit="h" icon={Moon} color="text-indigo-400" />
        <StatBox label="Avg Mood" value={stats.avgMood ? moodLabel(Math.round(stats.avgMood)) : null} icon={Heart} color="text-pink-400" />
        <StatBox label="Calories" value={totalCaloriesToday || null} unit="cal" icon={Flame} color="text-orange-400" />
      </div>

      {activeProgram && (
        <Card data-testid="card-active-program">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Dumbbell className="h-3.5 w-3.5 text-primary" /> Active Program
              </h3>
            </div>
            <p className="text-base font-semibold" data-testid="text-program-name">{activeProgram.programName}</p>
            <p className="text-xs text-muted-foreground">Week {activeProgram.currentWeek} · Day {activeProgram.currentDay}</p>
          </CardContent>
        </Card>
      )}

      {recentWorkouts.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Recent Workouts</h3>
          <div className="space-y-2">
            {recentWorkouts.slice(0, 5).map((w) => {
              const setGroup = recentSetLogs.find(sg => sg.workoutLogId === w.id);
              const completedSets = setGroup?.sets.filter(s => s.completed) ?? [];
              return (
                <Card key={w.id} data-testid={`card-workout-${w.id}`}>
                  <CardContent className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Dumbbell className="h-4 w-4 text-primary" />
                        <div>
                          <p className="text-sm font-medium">{formatDate(w.completedAt)}</p>
                          {w.duration && <p className="text-[10px] text-muted-foreground">{Math.round(w.duration / 60)} min</p>}
                        </div>
                      </div>
                      {completedSets.length > 0 && (
                        <span className="text-[10px] text-muted-foreground tabular-nums" data-testid={`text-sets-${w.id}`}>
                          {completedSets.length} sets
                        </span>
                      )}
                    </div>
                    {completedSets.length > 0 && (
                      <div className="space-y-1 pl-6">
                        {completedSets.slice(0, 4).map((s, i) => (
                          <div key={s.id} className="flex items-center gap-2 text-[11px]" data-testid={`row-set-${s.id}`}>
                            <span className="text-muted-foreground w-4 text-right tabular-nums">{i + 1}.</span>
                            <span className="font-medium tabular-nums">
                              {s.weight ? `${s.weight} lbs` : "BW"} × {s.reps ?? "—"} reps
                            </span>
                            {s.rpe && <span className="text-muted-foreground">RPE {s.rpe}</span>}
                          </div>
                        ))}
                        {completedSets.length > 4 && (
                          <p className="text-[10px] text-muted-foreground pl-4">+{completedSets.length - 4} more sets</p>
                        )}
                      </div>
                    )}
                    {w.notes && <p className="text-[10px] text-muted-foreground pl-6 italic">{w.notes}</p>}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {recentCheckIns.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Recovery Check-ins</h3>
          <div className="space-y-2">
            {recentCheckIns.slice(0, 5).map((c) => (
              <Card key={c.id} data-testid={`card-checkin-${c.id}`}>
                <CardContent className="p-3.5">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs text-muted-foreground">{formatDate(c.recordedAt)}</p>
                    {c.mood && <span className="text-base">{moodLabel(c.mood)}</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {c.sleepHours != null && (
                      <div>
                        <p className="text-sm font-bold tabular-nums">{c.sleepHours}h</p>
                        <p className="text-[9px] text-muted-foreground">Sleep</p>
                      </div>
                    )}
                    {c.stressLevel != null && (
                      <div>
                        <p className="text-sm font-bold tabular-nums">{c.stressLevel}/10</p>
                        <p className="text-[9px] text-muted-foreground">Stress</p>
                      </div>
                    )}
                    {c.sorenessLevel != null && (
                      <div>
                        <p className="text-sm font-bold tabular-nums">{c.sorenessLevel}/10</p>
                        <p className="text-[9px] text-muted-foreground">Soreness</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {recentBodyComp.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Body Composition</h3>
          <Card>
            <CardContent className="p-4">
              <div className="space-y-2">
                {recentBodyComp.slice(0, 3).map((b) => (
                  <div key={b.id} className="flex items-center justify-between" data-testid={`row-bodycomp-${b.id}`}>
                    <p className="text-xs text-muted-foreground">{formatDate(b.recordedAt)}</p>
                    <div className="flex gap-4">
                      {b.weight && (
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums">{b.weight} lbs</p>
                        </div>
                      )}
                      {b.bodyFatPercent && (
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums">{b.bodyFatPercent}%</p>
                          <p className="text-[9px] text-muted-foreground">BF%</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {recentNutrition.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Recent Nutrition</h3>
          <Card>
            <CardContent className="p-4">
              <div className="space-y-2">
                {recentNutrition.slice(0, 5).map((n) => (
                  <div key={n.id} className="flex items-center justify-between" data-testid={`row-nutrition-${n.id}`}>
                    <div>
                      <p className="text-xs font-medium">{n.foodName}</p>
                      <p className="text-[10px] text-muted-foreground">{n.logDate}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold tabular-nums">{n.calories} kcal</p>
                      {n.proteinG && <p className="text-[9px] text-muted-foreground">{n.proteinG}g protein</p>}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {recentWorkouts.length === 0 && recentCheckIns.length === 0 && recentBodyComp.length === 0 && (
        <Card data-testid="card-no-data">
          <CardContent className="p-8 text-center">
            <BarChart2 className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium mb-1">No data yet</p>
            <p className="text-xs text-muted-foreground">This client hasn't logged any activity yet. Share the app with them to get started.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
