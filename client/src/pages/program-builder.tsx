/**
 * client/src/pages/program-builder.tsx
 *
 * Page: Program Builder. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import type { Exercise } from "@shared/schema";
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Search,
  Dumbbell,
  Save,
  Loader2,
  ArrowLeft,
  GripVertical,
  Layers,
} from "lucide-react";

// Task #267: per-exercise opt-in progression mode. "rpe" (default) keeps
// the existing RPE + double-progression engine; "apre-3/6/10" run the
// Mann/Bryant matrix on anchor reps; "vbt" enables Velocity-Based Training
// with manual mean concentric velocity entry.
type ProgressionMode = "rpe" | "apre-3" | "apre-6" | "apre-10" | "vbt";

interface DayExercise {
  exerciseId: number;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  sets: number;
  reps: string;
  rpe: number;
  restTime: string;
  orderIndex: number;
  progressionMode?: ProgressionMode;
  vbtMvtMps?: number | null;
  vbtTargetVelocityMps?: number | null;
}

interface ProgramDay {
  dayNumber: number;
  dayLabel: string;
  exercises: DayExercise[];
}

function ExerciseSearchDialog({
  onSelect,
  trigger,
}: {
  onSelect: (exercise: Exercise) => void;
  trigger: JSX.Element;
}) {
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [muscleFilter, setMuscleFilter] = useState("all");

  const { data: exercises } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const muscleGroups = Array.from(
    new Set(exercises?.map((e) => e.muscleGroup) || [])
  ).sort();

  const filtered = (exercises || []).filter((e) => {
    const matchesSearch =
      !searchText ||
      e.name.toLowerCase().includes(searchText.toLowerCase()) ||
      e.equipment.toLowerCase().includes(searchText.toLowerCase());
    const matchesMuscle =
      muscleFilter === "all" || e.muscleGroup === muscleFilter;
    return matchesSearch && matchesMuscle;
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className="max-h-[80vh] overflow-hidden flex flex-col"
        data-testid="dialog-exercise-search"
      >
        <DialogHeader>
          <DialogTitle>Add Exercise</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search exercises..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="pl-9"
              data-testid="input-exercise-search"
            />
          </div>
          <Select value={muscleFilter} onValueChange={setMuscleFilter}>
            <SelectTrigger aria-label="Muscle filter" data-testid="select-muscle-filter">
              <SelectValue placeholder="All Muscle Groups" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Muscle Groups</SelectItem>
              {muscleGroups.map((mg) => (
                <SelectItem key={mg} value={mg}>
                  {mg.replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="overflow-y-auto flex-1 space-y-1 mt-2 max-h-[50vh]">
          {filtered.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">
              No exercises found
            </p>
          )}
          {filtered.map((exercise) => (
            <button
              key={exercise.id}
              className="w-full text-left p-3 rounded-md border border-border transition-colors hover-elevate"
              onClick={() => {
                onSelect(exercise);
                setOpen(false);
                setSearchText("");
                setMuscleFilter("all");
              }}
              data-testid={`button-select-exercise-${exercise.id}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {exercise.name}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-muted-foreground">
                      {exercise.muscleGroup.replace(/_/g, " ")}
                    </span>
                    {exercise.equipment && (
                      <Badge variant="outline" className="text-[10px]">
                        {exercise.equipment}
                      </Badge>
                    )}
                  </div>
                </div>
                <Plus className="h-4 w-4 text-muted-foreground shrink-0" />
              </div>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DayCard({
  day,
  onUpdate,
  onRemove,
}: {
  day: ProgramDay;
  onUpdate: (day: ProgramDay) => void;
  onRemove?: () => void;
}) {
  const addExercise = (exercise: Exercise) => {
    const newExercise: DayExercise = {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      equipment: exercise.equipment,
      sets: 3,
      reps: "8-12",
      rpe: 7,
      restTime: "2 min",
      orderIndex: day.exercises.length,
    };
    onUpdate({
      ...day,
      exercises: [...day.exercises, newExercise],
    });
  };

  const updateExercise = (index: number, updates: Partial<DayExercise>) => {
    const updated = [...day.exercises];
    updated[index] = { ...updated[index], ...updates };
    onUpdate({ ...day, exercises: updated });
  };

  const removeExercise = (index: number) => {
    const updated = day.exercises
      .filter((_, i) => i !== index)
      .map((e, i) => ({ ...e, orderIndex: i }));
    onUpdate({ ...day, exercises: updated });
  };

  const moveExercise = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= day.exercises.length) return;
    const updated = [...day.exercises];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    const reindexed = updated.map((e, i) => ({ ...e, orderIndex: i }));
    onUpdate({ ...day, exercises: reindexed });
  };

  return (
    <Card
      className="border-0 bg-[var(--ink-2)]"
      data-testid={`card-day-${day.dayNumber}`}
    >
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="h-4 w-4 text-purple-400 shrink-0" />
            <Input
              value={day.dayLabel}
              onChange={(e) => onUpdate({ ...day, dayLabel: e.target.value })}
              className="bg-transparent border-0 p-0 h-auto text-sm font-bold focus-visible:ring-0 focus-visible:ring-offset-0"
              data-testid={`input-day-label-${day.dayNumber}`}
            />
          </div>
          <div className="flex items-center gap-1">
            <ExerciseSearchDialog
              onSelect={addExercise}
              trigger={
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1"
                  data-testid={`button-add-exercise-day-${day.dayNumber}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              }
            />
          </div>
        </div>

        {day.exercises.length === 0 && (
          <div className="text-center py-6 text-muted-foreground">
            <Dumbbell className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p className="text-xs">No exercises yet. Tap "Add" above.</p>
          </div>
        )}

        <div className="space-y-2">
          {day.exercises.map((exercise, idx) => (
            <div
              key={`${exercise.exerciseId}-${idx}`}
              className="bg-white/5 rounded-md p-3 space-y-2"
              data-testid={`exercise-card-${day.dayNumber}-${idx}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <GripVertical className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {exercise.exerciseName}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] text-muted-foreground">
                        {exercise.muscleGroup.replace(/_/g, " ")}
                      </span>
                      {exercise.equipment && (
                        <Badge
                          variant="outline"
                          className="text-[8px] px-1.5 py-0 h-4"
                        >
                          {exercise.equipment}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <Button aria-label="Move up"
                    variant="ghost"
                    size="icon"
                    onClick={() => moveExercise(idx, "up")}
                    disabled={idx === 0}
                    data-testid={`button-move-up-${day.dayNumber}-${idx}`}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button aria-label="Move down"
                    variant="ghost"
                    size="icon"
                    onClick={() => moveExercise(idx, "down")}
                    disabled={idx === day.exercises.length - 1}
                    data-testid={`button-move-down-${day.dayNumber}-${idx}`}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <Button aria-label="Remove exercise"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeExercise(idx)}
                    data-testid={`button-remove-exercise-${day.dayNumber}-${idx}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                    Sets
                  </label>
                  <Select
                    value={String(exercise.sets)}
                    onValueChange={(v) =>
                      updateExercise(idx, { sets: parseInt(v) })
                    }
                  >
                    <SelectTrigger aria-label="Sets"
                      data-testid={`select-sets-${day.dayNumber}-${idx}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                    Reps
                  </label>
                  <Input
                    value={exercise.reps}
                    onChange={(e) =>
                      updateExercise(idx, { reps: e.target.value })
                    }
                    placeholder="8-12"
                    data-testid={`input-reps-${day.dayNumber}-${idx}`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                    RPE
                  </label>
                  <Select
                    value={String(exercise.rpe)}
                    onValueChange={(v) =>
                      updateExercise(idx, { rpe: parseFloat(v) })
                    }
                  >
                    <SelectTrigger aria-label="Effort (RPE)"
                      data-testid={`select-rpe-${day.dayNumber}-${idx}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 11 }, (_, i) => i).map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                    Rest
                  </label>
                  <Input
                    value={exercise.restTime}
                    onChange={(e) =>
                      updateExercise(idx, { restTime: e.target.value })
                    }
                    placeholder="2 min"
                    data-testid={`input-rest-${day.dayNumber}-${idx}`}
                  />
                </div>
              </div>

              {/* Task #267 — Per-exercise progression mode opt-in */}
              <div className="grid grid-cols-1 gap-2 pt-1">
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                    Progression mode
                  </label>
                  <Select
                    value={exercise.progressionMode || "rpe"}
                    onValueChange={(v) =>
                      updateExercise(idx, { progressionMode: v as ProgressionMode })
                    }
                  >
                    <SelectTrigger aria-label="Progression mode"
                      data-testid={`select-progression-mode-${day.dayNumber}-${idx}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rpe">RPE + Double Progression (default)</SelectItem>
                      <SelectItem value="apre-3">APRE-3 (max strength)</SelectItem>
                      <SelectItem value="apre-6">APRE-6 (strength/hyp)</SelectItem>
                      <SelectItem value="apre-10">APRE-10 (hypertrophy)</SelectItem>
                      <SelectItem value="vbt">VBT (Velocity-Based, manual entry)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {exercise.progressionMode === "vbt" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        MVT (m/s)
                      </label>
                      <Input
                        value={exercise.vbtMvtMps != null ? String(exercise.vbtMvtMps) : ""}
                        onChange={(e) => {
                          const n = parseFloat(e.target.value);
                          updateExercise(idx, { vbtMvtMps: Number.isFinite(n) ? n : null });
                        }}
                        placeholder="0.15"
                        inputMode="decimal"
                        data-testid={`input-vbt-mvt-${day.dayNumber}-${idx}`}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Target v (m/s)
                      </label>
                      <Input
                        value={exercise.vbtTargetVelocityMps != null ? String(exercise.vbtTargetVelocityMps) : ""}
                        onChange={(e) => {
                          const n = parseFloat(e.target.value);
                          updateExercise(idx, { vbtTargetVelocityMps: Number.isFinite(n) ? n : null });
                        }}
                        placeholder="auto"
                        inputMode="decimal"
                        data-testid={`input-vbt-target-vel-${day.dayNumber}-${idx}`}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export default function ProgramBuilder() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [programName, setProgramName] = useState("");
  const [description, setDescription] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState(4);
  const [totalWeeks, setTotalWeeks] = useState(8);
  const [days, setDays] = useState<ProgramDay[]>(() =>
    Array.from({ length: 4 }, (_, i) => ({
      dayNumber: i + 1,
      dayLabel: `Day ${i + 1}`,
      exercises: [],
    }))
  );
  const [activeDay, setActiveDay] = useState(0);

  const updateDaysPerWeek = (count: number) => {
    setDaysPerWeek(count);
    setDays((prev) => {
      if (count > prev.length) {
        return [
          ...prev,
          ...Array.from({ length: count - prev.length }, (_, i) => ({
            dayNumber: prev.length + i + 1,
            dayLabel: `Day ${prev.length + i + 1}`,
            exercises: [],
          })),
        ];
      }
      return prev.slice(0, count);
    });
    if (activeDay >= count) setActiveDay(count - 1);
  };

  const updateDay = (index: number, updatedDay: ProgramDay) => {
    setDays((prev) => {
      const updated = [...prev];
      updated[index] = updatedDay;
      return updated;
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: programName || "My Custom Program",
        description: description || "Custom program",
        daysPerWeek,
        totalWeeks,
        days: days.map((d) => ({
          dayNumber: d.dayNumber,
          dayLabel: d.dayLabel,
          exercises: d.exercises.map((e, i) => ({
            exerciseId: e.exerciseId,
            sets: e.sets,
            reps: e.reps,
            rpe: e.rpe,
            restTime: e.restTime,
            orderIndex: i,
            // Task #267 — only persist non-default mode so old programs
            // stay null in the column (RPE engine remains the implicit default).
            progressionMode: e.progressionMode && e.progressionMode !== "rpe" ? e.progressionMode : null,
            vbtMvtMps: e.progressionMode === "vbt" ? (e.vbtMvtMps ?? null) : null,
            vbtTargetVelocityMps: e.progressionMode === "vbt" ? (e.vbtTargetVelocityMps ?? null) : null,
          })),
        })),
      };
      await apiRequest("POST", "/api/custom-program", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/programs"] });
      toast({
        title: "Program Created!",
        description: "Your custom program has been saved successfully.",
      });
      setLocation("/programs");
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to save program. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    if (!programName.trim()) {
      toast({
        title: "Name Required",
        description: "Please enter a program name.",
        variant: "destructive",
      });
      return;
    }
    const hasExercises = days.some((d) => d.exercises.length > 0);
    if (!hasExercises) {
      toast({
        title: "Add Exercises",
        description: "Add at least one exercise to a day.",
        variant: "destructive",
      });
      return;
    }
    saveMutation.mutate();
  };

  const totalExercises = days.reduce((sum, d) => sum + d.exercises.length, 0);

  return (
    <div className="max-w-lg mx-auto p-4 pb-24 space-y-4">
      <div className="flex items-center gap-3">
        <Button aria-label="Back"
          variant="ghost"
          size="icon"
          onClick={() => setLocation("/programs")}
          data-testid="button-back"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1
            className="text-lg font-black tracking-tight"
            data-testid="text-page-title"
          >
            Program Builder
          </h1>
          <p className="text-xs text-muted-foreground">
            Create your custom training program
          </p>
        </div>
      </div>

      <Card className="border-0 bg-[var(--ink-2)]">
        <CardContent className="p-4 space-y-4">
          <div>
            <label className="text-[10px] text-[var(--t3)] uppercase tracking-wider">
              Program Name
            </label>
            <Input
              value={programName}
              onChange={(e) => setProgramName(e.target.value)}
              placeholder="e.g. Upper/Lower Hypertrophy"
              className="bg-white/5 border-[var(--ink-5)] mt-1"
              data-testid="input-program-name"
            />
          </div>
          <div>
            <label className="text-[10px] text-[var(--t3)] uppercase tracking-wider">
              Description (optional)
            </label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description..."
              className="bg-white/5 border-[var(--ink-5)] mt-1"
              data-testid="input-program-description"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-[var(--t3)] uppercase tracking-wider">
                Days / Week
              </label>
              <Select
                value={String(daysPerWeek)}
                onValueChange={(v) => updateDaysPerWeek(parseInt(v))}
              >
                <SelectTrigger aria-label="Days per week"
                  className="bg-white/5 border-[var(--ink-5)] mt-1"
                  data-testid="select-days-per-week"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 7 }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} day{n > 1 ? "s" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[10px] text-[var(--t3)] uppercase tracking-wider">
                Total Weeks
              </label>
              <Select
                value={String(totalWeeks)}
                onValueChange={(v) => setTotalWeeks(parseInt(v))}
              >
                <SelectTrigger aria-label="Total weeks"
                  className="bg-white/5 border-[var(--ink-5)] mt-1"
                  data-testid="select-total-weeks"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} week{n > 1 ? "s" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {days.map((day, idx) => (
          <button
            key={day.dayNumber}
            className={`px-3 py-2 rounded-md text-xs font-bold whitespace-nowrap transition-all ${
              activeDay === idx
                ? "bg-purple-500/20 border border-purple-500/50 text-purple-300"
                : "bg-white/5 border border-border text-muted-foreground"
            }`}
            onClick={() => setActiveDay(idx)}
            data-testid={`button-tab-day-${day.dayNumber}`}
          >
            {day.dayLabel}
            {day.exercises.length > 0 && (
              <Badge
                variant="secondary"
                className="ml-1.5 text-[9px] px-1 py-0 h-4"
              >
                {day.exercises.length}
              </Badge>
            )}
          </button>
        ))}
      </div>

      {days[activeDay] && (
        <DayCard
          day={days[activeDay]}
          onUpdate={(updatedDay) => updateDay(activeDay, updatedDay)}
        />
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap pt-2">
        <div className="text-xs text-muted-foreground">
          {totalExercises} exercise{totalExercises !== 1 ? "s" : ""} across{" "}
          {daysPerWeek} day{daysPerWeek !== 1 ? "s" : ""}
        </div>
        <Button
          className="bg-[var(--ink-2)] text-foreground font-bold gap-2"
          onClick={handleSave}
          disabled={saveMutation.isPending}
          data-testid="button-save-program"
        >
          {saveMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Save Program
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
