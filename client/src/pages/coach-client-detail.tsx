import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLocation, useParams } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Dumbbell, Moon, Flame, Heart, BarChart2, Users,
  Plus, Trash2, ClipboardList, CheckCircle2, X, type LucideIcon
} from "lucide-react";
import type { Program } from "@shared/schema";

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

interface EnrichedAssignment {
  id: number;
  coachUserId: string;
  clientUserId: string;
  programId: number | null;
  programName: string | null;
  customWorkoutJson: { exercises: CustomExercise[] } | null;
  note: string | null;
  isActive: boolean;
  seenByClient: boolean;
  assignedAt: string | null;
}

interface CustomExercise {
  name: string;
  sets: number;
  reps: string;
  rpe: number;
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

const EMPTY_EXERCISE: CustomExercise = { name: "", sets: 3, reps: "8-10", rpe: 7 };

export default function CoachClientDetail() {
  const [, setLocation] = useLocation();
  const params = useParams<{ clientId: string }>();
  const clientId = params.clientId;
  const { toast } = useToast();

  const [showProgramDialog, setShowProgramDialog] = useState(false);
  const [showCustomDialog, setShowCustomDialog] = useState(false);
  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(null);
  const [assignNote, setAssignNote] = useState("");
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([{ ...EMPTY_EXERCISE }]);
  const [customNote, setCustomNote] = useState("");

  const { data, isLoading, error } = useQuery<ClientDetail>({
    queryKey: ["/api/coach/clients", clientId],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const { data: programs } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: assignments, refetch: refetchAssignments } = useQuery<EnrichedAssignment[]>({
    queryKey: ["/api/coach/clients", clientId, "assignments"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/assignments`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const assignProgramMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assignments`, {
        programId: selectedProgramId,
        note: assignNote || null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Program assigned!" });
      setShowProgramDialog(false);
      setSelectedProgramId(null);
      setAssignNote("");
      refetchAssignments();
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to assign", variant: "destructive" }),
  });

  const assignCustomMutation = useMutation({
    mutationFn: async () => {
      const validExercises = customExercises.filter(e => e.name.trim());
      if (!validExercises.length) throw new Error("Add at least one exercise");
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assignments`, {
        customWorkoutJson: { exercises: validExercises },
        note: customNote || null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Custom workout assigned!" });
      setShowCustomDialog(false);
      setCustomExercises([{ ...EMPTY_EXERCISE }]);
      setCustomNote("");
      refetchAssignments();
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to assign", variant: "destructive" }),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/coach/clients/${clientId}/assignments/${id}`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Assignment removed" });
      refetchAssignments();
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const updateCustomExercise = (i: number, field: keyof CustomExercise, value: string | number) => {
    setCustomExercises(prev => prev.map((ex, idx) => idx === i ? { ...ex, [field]: value } : ex));
  };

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

  const activeAssignments = assignments?.filter(a => a.isActive) ?? [];
  const pastAssignments = assignments?.filter(a => !a.isActive) ?? [];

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

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Assignments</h3>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowCustomDialog(true)} data-testid="button-assign-custom">
              <Plus className="h-3 w-3" /> Custom
            </Button>
            <Button size="sm" className="h-7 text-xs gap-1 bg-primary text-primary-foreground" onClick={() => setShowProgramDialog(true)} data-testid="button-assign-program">
              <Dumbbell className="h-3 w-3" /> Assign Program
            </Button>
          </div>
        </div>

        {activeAssignments.length > 0 ? (
          <div className="space-y-2">
            {activeAssignments.map(a => (
              <Card key={a.id} className="border-primary/20 bg-primary/5" data-testid={`card-assignment-${a.id}`}>
                <CardContent className="p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        {a.programId ? (
                          <Dumbbell className="h-3.5 w-3.5 text-primary shrink-0" />
                        ) : (
                          <ClipboardList className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        )}
                        <p className="text-sm font-semibold truncate" data-testid={`text-assignment-name-${a.id}`}>
                          {a.programName || "Custom Workout"}
                        </p>
                      </div>
                      {a.note && <p className="text-[10px] text-muted-foreground italic">"{a.note}"</p>}
                      {a.customWorkoutJson?.exercises && (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {a.customWorkoutJson.exercises.length} exercise{a.customWorkoutJson.exercises.length !== 1 ? "s" : ""}
                        </p>
                      )}
                      <p className="text-[9px] text-muted-foreground mt-1">Assigned {formatDate(a.assignedAt)}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                      onClick={() => deactivateMutation.mutate(a.id)}
                      disabled={deactivateMutation.isPending}
                      data-testid={`button-remove-assignment-${a.id}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground text-center py-3" data-testid="text-no-assignments">No active assignments — use the buttons above to assign a program or custom workout.</p>
        )}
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

      {pastAssignments.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Assignment History</h3>
          <div className="space-y-2">
            {pastAssignments.slice(0, 5).map(a => (
              <Card key={a.id} className="opacity-70" data-testid={`card-past-assignment-${a.id}`}>
                <CardContent className="p-3 flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center shrink-0">
                    {a.programId ? <Dumbbell className="h-3 w-3 text-muted-foreground" /> : <ClipboardList className="h-3 w-3 text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{a.programName || "Custom Workout"}</p>
                    {a.note && <p className="text-[10px] text-muted-foreground italic truncate">"{a.note}"</p>}
                  </div>
                  <p className="text-[9px] text-muted-foreground shrink-0">{formatDate(a.assignedAt)}</p>
                </CardContent>
              </Card>
            ))}
          </div>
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

      <Dialog open={showProgramDialog} onOpenChange={setShowProgramDialog}>
        <DialogContent className="max-w-sm mx-auto max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assign Program</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              {programs?.map(p => (
                <button
                  key={p.id}
                  onClick={() => setSelectedProgramId(selectedProgramId === p.id ? null : p.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${selectedProgramId === p.id ? "border-primary bg-primary/10" : "border-border/50 hover:border-border"}`}
                  data-testid={`button-select-program-${p.id}`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{p.name}</p>
                      <p className="text-[10px] text-muted-foreground">{p.totalWeeks} weeks · {p.daysPerWeek}x/week</p>
                    </div>
                    {selectedProgramId === p.id && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                  </div>
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-note" className="text-xs">Coach Note (optional)</Label>
              <Textarea
                id="assign-note"
                value={assignNote}
                onChange={e => setAssignNote(e.target.value)}
                placeholder="e.g. Focus on form this week, keep RPE under 7"
                className="text-sm resize-none"
                rows={3}
                data-testid="input-assign-note"
              />
            </div>
            <Button
              className="w-full bg-primary text-primary-foreground font-bold"
              onClick={() => assignProgramMutation.mutate()}
              disabled={!selectedProgramId || assignProgramMutation.isPending}
              data-testid="button-confirm-assign-program"
            >
              {assignProgramMutation.isPending ? "Assigning..." : "Assign Program"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showCustomDialog} onOpenChange={setShowCustomDialog}>
        <DialogContent className="max-w-sm mx-auto max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assign Custom Workout</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-3">
              {customExercises.map((ex, i) => (
                <div key={i} className="p-3 rounded-xl border border-border/50 space-y-2" data-testid={`form-exercise-${i}`}>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Exercise {i + 1}</Label>
                    {customExercises.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground"
                        onClick={() => setCustomExercises(prev => prev.filter((_, idx) => idx !== i))}
                        data-testid={`button-remove-exercise-${i}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                  <Input
                    value={ex.name}
                    onChange={e => updateCustomExercise(i, "name", e.target.value)}
                    placeholder="Exercise name"
                    className="text-sm h-8"
                    data-testid={`input-exercise-name-${i}`}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-[10px] text-muted-foreground">Sets</Label>
                      <Input
                        type="number"
                        value={ex.sets}
                        onChange={e => updateCustomExercise(i, "sets", Number(e.target.value))}
                        className="text-sm h-8"
                        min={1}
                        max={20}
                        data-testid={`input-exercise-sets-${i}`}
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-muted-foreground">Reps</Label>
                      <Input
                        value={ex.reps}
                        onChange={e => updateCustomExercise(i, "reps", e.target.value)}
                        placeholder="8-10"
                        className="text-sm h-8"
                        data-testid={`input-exercise-reps-${i}`}
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] text-muted-foreground">RPE</Label>
                      <Input
                        type="number"
                        value={ex.rpe}
                        onChange={e => updateCustomExercise(i, "rpe", Number(e.target.value))}
                        className="text-sm h-8"
                        min={1}
                        max={10}
                        data-testid={`input-exercise-rpe-${i}`}
                      />
                    </div>
                  </div>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setCustomExercises(prev => [...prev, { ...EMPTY_EXERCISE }])}
                data-testid="button-add-exercise"
              >
                <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Exercise
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custom-note" className="text-xs">Coach Note (optional)</Label>
              <Textarea
                id="custom-note"
                value={customNote}
                onChange={e => setCustomNote(e.target.value)}
                placeholder="e.g. Focus on eccentric tempo, 3-second lowering"
                className="text-sm resize-none"
                rows={3}
                data-testid="input-custom-note"
              />
            </div>
            <Button
              className="w-full bg-primary text-primary-foreground font-bold"
              onClick={() => assignCustomMutation.mutate()}
              disabled={assignCustomMutation.isPending || !customExercises.some(e => e.name.trim())}
              data-testid="button-confirm-assign-custom"
            >
              {assignCustomMutation.isPending ? "Assigning..." : "Assign Workout"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
