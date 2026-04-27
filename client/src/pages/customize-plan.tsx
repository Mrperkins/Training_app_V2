import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ProgramWorkout, ProgramExercise, Exercise, ExerciseSwap, Program } from "@shared/schema";
import { ArrowLeft, Repeat, RotateCcw, ChevronDown, ChevronUp, Search, Dumbbell, Check, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

function SwapDialog({ exercise, originalExercise, allExercises, onSwap, isSwapped, autoOpen }: {
  exercise: Exercise;
  originalExercise: Exercise;
  allExercises: Exercise[];
  onSwap: (newExerciseId: number, reason?: string) => void;
  isSwapped: boolean;
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);

  const recommendedNames = originalExercise.alternatives || [];
  const recommended = allExercises.filter(
    e => recommendedNames.some(alt => alt.toLowerCase() === e.name.toLowerCase()) && e.id !== originalExercise.id
  );
  const otherAlts = allExercises.filter(
    e => e.muscleGroup === originalExercise.muscleGroup && e.id !== originalExercise.id && !recommended.some(r => r.id === e.id)
  );

  const filteredRec = search ? recommended.filter(e => e.name.toLowerCase().includes(search.toLowerCase())) : recommended;
  const filteredOther = search ? otherAlts.filter(e => e.name.toLowerCase().includes(search.toLowerCase())) : otherAlts;

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSearch(""); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className={`text-xs gap-1.5 ${isSwapped ? "border-blue-500/50 text-blue-400" : ""}`} data-testid={`button-customize-swap-${exercise.id}`}>
          <Repeat className="h-3 w-3" />
          {isSwapped ? "Change" : "Swap"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Swap Exercise</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Replace <span className="font-medium text-foreground">{originalExercise.name}</span>
        </p>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search exercises..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" data-testid="input-customize-swap-search" />
        </div>
        {filteredRec.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2 flex items-center gap-1">
              <Sparkles className="h-3 w-3" />
              Recommended Substitutions
            </p>
            <div className="space-y-2">
              {filteredRec.map(alt => (
                <div key={alt.id} className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{alt.name}</p>
                    <p className="text-xs text-muted-foreground">{alt.equipment} · Similar movement pattern</p>
                  </div>
                  <Button size="sm" variant="outline" className="border-emerald-500/50 hover:bg-emerald-500/10 shrink-0" onClick={() => { onSwap(alt.id, "Recommended substitution"); setOpen(false); setSearch(""); }} data-testid={`button-customize-select-rec-${alt.id}`}>
                    Select
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        {filteredOther.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              Other {originalExercise.muscleGroup.replace(/_/g, " ")} exercises
            </p>
            <div className="space-y-2">
              {filteredOther.map(alt => (
                <div key={alt.id} className="flex items-center justify-between gap-2 rounded-md border border-border p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{alt.name}</p>
                    <p className="text-xs text-muted-foreground">{alt.equipment}</p>
                  </div>
                  <Button size="sm" className="shrink-0" onClick={() => { onSwap(alt.id, "User preference"); setOpen(false); setSearch(""); }} data-testid={`button-customize-select-${alt.id}`}>
                    Select
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        {filteredRec.length === 0 && filteredOther.length === 0 && (
          <p className="text-sm text-muted-foreground italic mt-2">No alternatives found.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function CustomizePlan() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [expandedDays, setExpandedDays] = useState<Set<number>>(new Set([1]));

  // Deep-link: /customize-plan?swap={programExerciseId} auto-expands the
  // matching day and opens the swap dialog for that exercise.
  const swapTargetId = useMemo(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("swap");
    const n = raw ? parseInt(raw, 10) : NaN;
    return Number.isFinite(n) ? n : null;
  }, [location]);

  const { data: activeProgram, isLoading: loadingActive } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const { data: programs } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const programId = activeProgram?.programId;
  const userProgramId = activeProgram?.id;
  const program = programs?.find(p => p.id === programId);

  const { data: workouts } = useQuery<ProgramWorkout[]>({
    queryKey: ["/api/programs", programId, "workouts"],
    enabled: !!programId,
  });

  const { data: persistedSwaps } = useQuery<ExerciseSwap[]>({
    queryKey: ["/api/user-programs", userProgramId, "swaps"],
    enabled: !!userProgramId,
  });

  const swapMap = useMemo(() => {
    const map: Record<number, ExerciseSwap> = {};
    persistedSwaps?.forEach(s => { map[s.programExerciseId] = s; });
    return map;
  }, [persistedSwaps]);

  const currentWeek = activeProgram?.currentWeek || 1;
  const uniqueDays = useMemo(() => {
    if (!workouts) return [];
    const availableWeeks = Array.from(new Set(workouts.map(w => w.weekNumber))).sort((a, b) => a - b);
    let templateWeek = availableWeeks[0];
    for (const aw of availableWeeks) {
      if (aw <= currentWeek) templateWeek = aw;
    }
    return workouts.filter(w => w.weekNumber === templateWeek).sort((a, b) => a.dayNumber - b.dayNumber);
  }, [workouts, currentWeek]);

  const dayWorkoutIds = uniqueDays.map(d => d.id);

  const allProgramExercisesQueries = uniqueDays.map(day => {
    return useQuery<ProgramExercise[]>({
      queryKey: ["/api/program-workouts", day.id, "exercises"],
      enabled: !!day.id,
    });
  });

  // Stable cache-version signature for the per-day exercise queries.
  // dataUpdatedAt is a monotonically increasing timestamp on each query, so
  // summing them gives a fingerprint that only changes when *any* query's data
  // is refreshed — without paying the cost of stringifying every list.
  const programExercisesVersion = allProgramExercisesQueries
    .reduce((acc, q) => acc + (q.dataUpdatedAt || 0), 0);

  // Once exercises load, if the URL pointed to a specific programExerciseId,
  // auto-expand the day that contains it so the swap dialog can take over.
  useEffect(() => {
    if (swapTargetId == null) return;
    for (let i = 0; i < uniqueDays.length; i++) {
      const list = allProgramExercisesQueries[i]?.data;
      if (list?.some(pe => pe.id === swapTargetId)) {
        setExpandedDays(prev => {
          if (prev.has(uniqueDays[i].dayNumber)) return prev;
          const next = new Set(prev);
          next.add(uniqueDays[i].dayNumber);
          return next;
        });
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapTargetId, uniqueDays, programExercisesVersion]);

  const exerciseMap = new Map<number, Exercise>();
  exercises?.forEach(e => exerciseMap.set(e.id, e));

  const swapMutation = useMutation({
    mutationFn: async (data: { programExerciseId: number; originalExerciseId: number; replacementExerciseId: number; reason?: string }) => {
      return apiRequest("POST", `/api/user-programs/${userProgramId}/swaps`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
      toast({ title: "Exercise swapped", description: "Your customization has been saved." });
    },
  });

  const resetSwapMutation = useMutation({
    mutationFn: async (programExerciseId: number) => {
      return apiRequest("DELETE", `/api/user-programs/${userProgramId}/swaps/${programExerciseId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
      toast({ title: "Exercise reset", description: "Reverted to original exercise." });
    },
  });

  const toggleDay = (dayNumber: number) => {
    setExpandedDays(prev => {
      const next = new Set(prev);
      if (next.has(dayNumber)) next.delete(dayNumber);
      else next.add(dayNumber);
      return next;
    });
  };

  const totalSwaps = persistedSwaps?.length || 0;

  if (loadingActive) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b border-border flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back-customize"><ArrowLeft className="h-5 w-5" /></Button>
          <h1 className="text-lg font-bold">Customize Plan</h1>
        </div>
        <div className="p-4 space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      </div>
    );
  }

  if (!activeProgram) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b border-border flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back-customize"><ArrowLeft className="h-5 w-5" /></Button>
          <h1 className="text-lg font-bold">Customize Plan</h1>
        </div>
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center space-y-3">
            <Dumbbell className="h-12 w-12 mx-auto text-muted-foreground" />
            <p className="text-muted-foreground">No active program. Start a program first to customize exercises.</p>
            <Button onClick={() => setLocation("/programs")} data-testid="button-browse-programs">Browse Programs</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full" data-testid="page-customize-plan">
      <div className="px-4 py-3 border-b border-border flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back-customize">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0">
          <h1 className="text-lg font-bold truncate">Customize Plan</h1>
          {program && <p className="text-xs text-muted-foreground truncate">{program.name}</p>}
        </div>
        {totalSwaps > 0 && (
          <Badge variant="secondary" className="ml-auto text-xs" data-testid="badge-total-swaps">
            {totalSwaps} swap{totalSwaps !== 1 ? "s" : ""}
          </Badge>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="p-4">
          <Card className="mb-4 bg-[var(--ink-2)] border-blue-500/20">
            <CardContent className="p-4">
              <p className="text-sm">
                Swap exercises based on your equipment, preferences, or injury needs. Recommended substitutions are evidence-based alternatives that target the same muscles with similar movement patterns.
              </p>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {uniqueDays.map((day, dayIdx) => {
              const peQuery = allProgramExercisesQueries[dayIdx];
              const programExercises = peQuery?.data?.sort((a, b) => a.orderIndex - b.orderIndex) || [];
              const isExpanded = expandedDays.has(day.dayNumber);
              const daySwapCount = programExercises.filter(pe => !!swapMap[pe.id]).length;

              return (
                <Card key={day.id} data-testid={`card-day-${day.dayNumber}`}>
                  <CardContent className="p-0">
                    <button
                      className="w-full flex items-center justify-between p-4 text-left"
                      onClick={() => toggleDay(day.dayNumber)}
                      data-testid={`button-toggle-day-${day.dayNumber}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <span className="text-sm font-bold text-primary">{day.dayNumber}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{day.dayLabel}</p>
                          <p className="text-xs text-muted-foreground">{programExercises.length} exercises</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {daySwapCount > 0 && (
                          <Badge variant="secondary" className="text-[10px] text-blue-400">
                            {daySwapCount} swapped
                          </Badge>
                        )}
                        {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border">
                        {peQuery?.isLoading ? (
                          <div className="p-4 space-y-2">
                            <Skeleton className="h-12 w-full" />
                            <Skeleton className="h-12 w-full" />
                          </div>
                        ) : (
                          <div className="divide-y divide-border">
                            {programExercises.map(pe => {
                              const swap = swapMap[pe.id];
                              const originalExercise = exerciseMap.get(pe.exerciseId);
                              const currentExercise = swap ? exerciseMap.get(swap.replacementExerciseId) : originalExercise;
                              const isSwapped = !!swap;

                              if (!originalExercise || !currentExercise) return null;

                              return (
                                <div key={pe.id} className="p-3 flex items-center gap-3" data-testid={`row-exercise-${pe.id}`}>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <p className={`text-sm font-medium truncate ${isSwapped ? "text-blue-400" : ""}`}>
                                        {currentExercise.name}
                                      </p>
                                      {isSwapped && (
                                        <Badge variant="outline" className="text-[10px] border-blue-500/30 text-blue-400 shrink-0">
                                          <Repeat className="h-2.5 w-2.5 mr-0.5" />
                                          Swapped
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      <p className="text-xs text-muted-foreground">
                                        {pe.sets}x{pe.reps} {pe.rpe ? `@ RPE ${pe.rpe}` : ""}
                                      </p>
                                      {isSwapped && (
                                        <p className="text-[10px] text-muted-foreground/70 truncate">
                                          was: {originalExercise.name}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {exercises && (
                                      <SwapDialog
                                        exercise={currentExercise}
                                        originalExercise={originalExercise}
                                        allExercises={exercises}
                                        isSwapped={isSwapped}
                                        autoOpen={swapTargetId === pe.id}
                                        onSwap={(newId, reason) => {
                                          swapMutation.mutate({
                                            programExerciseId: pe.id,
                                            originalExerciseId: pe.exerciseId,
                                            replacementExerciseId: newId,
                                            reason,
                                          });
                                        }}
                                      />
                                    )}
                                    {isSwapped && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="text-xs gap-1 text-muted-foreground hover:text-foreground"
                                        onClick={() => resetSwapMutation.mutate(pe.id)}
                                        data-testid={`button-reset-swap-${pe.id}`}
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
