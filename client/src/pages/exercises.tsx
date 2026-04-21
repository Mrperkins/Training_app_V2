import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { Exercise, SetLog } from "@shared/schema";
import { Dumbbell, Search, ChevronDown, ChevronUp, X, Video, Info, ArrowRight, ExternalLink } from "lucide-react";

import imgChest from "@/assets/images/exercise-chest.webp";
import imgBack from "@/assets/images/exercise-back.webp";
import imgShoulders from "@/assets/images/exercise-shoulders.webp";
import imgQuads from "@/assets/images/exercise-quads.webp";
import imgHamstrings from "@/assets/images/exercise-hamstrings.webp";
import imgGlutes from "@/assets/images/exercise-glutes.webp";
import imgBiceps from "@/assets/images/exercise-biceps.webp";
import imgTriceps from "@/assets/images/exercise-triceps.webp";
import imgCore from "@/assets/images/exercise-core.webp";
import imgCalves from "@/assets/images/exercise-calves.webp";
import imgTraps from "@/assets/images/exercise-traps.webp";
import imgDefault from "@/assets/images/exercise-default.webp";

const MUSCLE_IMAGES: Record<string, string> = {
  chest: imgChest, back: imgBack, shoulders: imgShoulders,
  quads: imgQuads, hamstrings: imgHamstrings, glutes: imgGlutes,
  biceps: imgBiceps, triceps: imgTriceps, core: imgCore,
  calves: imgCalves, traps: imgTraps, full_body: imgDefault,
};

const MUSCLE_GROUP_LABELS: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  biceps: "Biceps",
  triceps: "Triceps",
  core: "Core",
  calves: "Calves",
  traps: "Traps",
  forearms: "Forearms",
  full_body: "Full Body",
};

const MUSCLE_GROUP_COLORS: Record<string, string> = {
  chest: "bg-red-500",
  back: "bg-[var(--volt)] text-black",
  shoulders: "bg-orange-500",
  quads: "bg-emerald-500",
  hamstrings: "bg-teal-500",
  glutes: "bg-pink-500",
  biceps: "bg-violet-500",
  triceps: "bg-indigo-500",
  core: "bg-yellow-500",
  calves: "bg-lime-500",
  traps: "bg-cyan-500",
  forearms: "bg-amber-500",
  full_body: "bg-fuchsia-500",
};

const MUSCLE_GROUP_TEXT_COLORS: Record<string, string> = {
  chest: "text-red-500",
  back: "text-blue-500",
  shoulders: "text-orange-500",
  quads: "text-emerald-500",
  hamstrings: "text-teal-500",
  glutes: "text-pink-500",
  biceps: "text-violet-500",
  triceps: "text-indigo-500",
  core: "text-yellow-500",
  calves: "text-lime-500",
  traps: "text-cyan-500",
  forearms: "text-amber-500",
  full_body: "text-fuchsia-500",
};

function MuscleGroupDot({ muscleGroup }: { muscleGroup: string }) {
  const colorClass = MUSCLE_GROUP_COLORS[muscleGroup] || "bg-gray-500";
  return (
    <span
      className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${colorClass}`}
      data-testid={`dot-muscle-${muscleGroup}`}
    />
  );
}

function MuscleGroupIndicator({ muscleGroup }: { muscleGroup: string }) {
  const colorClass = MUSCLE_GROUP_TEXT_COLORS[muscleGroup] || "text-gray-500";
  const bgClass = MUSCLE_GROUP_COLORS[muscleGroup] || "bg-gray-500";
  const label = MUSCLE_GROUP_LABELS[muscleGroup] || muscleGroup;

  return (
    <div className="flex items-center gap-2" data-testid={`indicator-muscle-${muscleGroup}`}>
      <svg width="32" height="32" viewBox="0 0 32 32" className={`shrink-0 ${colorClass}`}>
        <circle cx="16" cy="8" r="4" fill="currentColor" opacity="0.3" />
        <rect x="12" y="12" width="8" height="10" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="7" y="13" width="5" height="8" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="20" y="13" width="5" height="8" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="11" y="22" width="4" height="8" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="17" y="22" width="4" height="8" rx="2" fill="currentColor" opacity="0.3" />
        {(muscleGroup === "chest") && <rect x="12" y="12" width="8" height="4" rx="1" fill="currentColor" />}
        {(muscleGroup === "back") && <rect x="12" y="14" width="8" height="6" rx="1" fill="currentColor" />}
        {(muscleGroup === "shoulders") && <><rect x="7" y="12" width="5" height="4" rx="2" fill="currentColor" /><rect x="20" y="12" width="5" height="4" rx="2" fill="currentColor" /></>}
        {(muscleGroup === "biceps" || muscleGroup === "triceps" || muscleGroup === "forearms") && <><rect x="7" y="14" width="5" height="7" rx="2" fill="currentColor" /><rect x="20" y="14" width="5" height="7" rx="2" fill="currentColor" /></>}
        {(muscleGroup === "quads") && <><rect x="11" y="22" width="4" height="5" rx="1" fill="currentColor" /><rect x="17" y="22" width="4" height="5" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "hamstrings") && <><rect x="11" y="25" width="4" height="5" rx="1" fill="currentColor" /><rect x="17" y="25" width="4" height="5" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "glutes") && <rect x="11" y="19" width="10" height="4" rx="2" fill="currentColor" />}
        {(muscleGroup === "calves") && <><rect x="11" y="27" width="4" height="3" rx="1" fill="currentColor" /><rect x="17" y="27" width="4" height="3" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "core") && <rect x="13" y="16" width="6" height="6" rx="1" fill="currentColor" />}
        {(muscleGroup === "traps") && <><rect x="10" y="10" width="5" height="4" rx="1" fill="currentColor" /><rect x="17" y="10" width="5" height="4" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "full_body") && <>
          <circle cx="16" cy="8" r="4" fill="currentColor" />
          <rect x="12" y="12" width="8" height="10" rx="2" fill="currentColor" />
          <rect x="7" y="13" width="5" height="8" rx="2" fill="currentColor" />
          <rect x="20" y="13" width="5" height="8" rx="2" fill="currentColor" />
          <rect x="11" y="22" width="4" height="8" rx="2" fill="currentColor" />
          <rect x="17" y="22" width="4" height="8" rx="2" fill="currentColor" />
        </>}
      </svg>
      <div className="flex items-center gap-1.5">
        <span className={`inline-block w-2 h-2 rounded-full ${bgClass}`} />
        <span className="text-xs text-muted-foreground">Targets: {label}</span>
      </div>
    </div>
  );
}

function ExerciseHistory({ exerciseId }: { exerciseId: number }) {
  const [showHistory, setShowHistory] = useState(false);

  const { data: lastSets, isLoading } = useQuery<SetLog[]>({
    queryKey: ["/api/exercises", exerciseId, "last-sets"],
    enabled: showHistory,
  });

  if (!showHistory) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          setShowHistory(true);
        }}
        data-testid={`button-view-history-${exerciseId}`}
      >
        <Info className="h-3.5 w-3.5 mr-1.5" />
        View History
      </Button>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-1.5" data-testid={`history-loading-${exerciseId}`}>
        <p className="text-xs font-medium">Recent Sets</p>
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-5 w-full" />)}
      </div>
    );
  }

  if (!lastSets || lastSets.length === 0) {
    return (
      <div data-testid={`history-empty-${exerciseId}`}>
        <p className="text-xs font-medium mb-1">Recent Sets</p>
        <p className="text-xs text-muted-foreground">No logged sets yet</p>
      </div>
    );
  }

  return (
    <div data-testid={`history-sets-${exerciseId}`}>
      <p className="text-xs font-medium mb-1.5">Recent Sets</p>
      <div className="space-y-1">
        {lastSets.slice(0, 5).map((set, i) => (
          <div
            key={set.id || i}
            className="flex items-center gap-3 text-xs text-muted-foreground py-1 border-b border-border last:border-0"
            data-testid={`history-set-${exerciseId}-${i}`}
          >
            <span className="font-medium text-foreground">Set {set.setNumber}</span>
            <span>{set.weight ? `${set.weight} lbs` : "--"}</span>
            <span>{set.reps ? `${set.reps} reps` : "--"}</span>
            {set.rpe ? <span>RPE {set.rpe}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const MUSCLE_GROUP_FORM_CUES: Record<string, string[]> = {
  chest: ["Retract shoulder blades", "Control the eccentric", "Drive through the floor"],
  back: ["Initiate with shoulder blades", "Squeeze at contraction", "Avoid momentum"],
  shoulders: ["Keep core tight", "Control the negative", "Don't arch excessively"],
  quads: ["Push knees out", "Keep chest up", "Full depth below parallel"],
  hamstrings: ["Push knees out", "Keep chest up", "Full depth below parallel"],
  glutes: ["Push knees out", "Keep chest up", "Full depth below parallel"],
  biceps: ["Keep elbows pinned", "Full extension at bottom", "Squeeze at top"],
  triceps: ["Lock out fully", "Keep elbows stable", "Control the negative"],
};

const DEFAULT_FORM_CUES = ["Maintain control", "Full range of motion", "Breathe rhythmically"];

function getFormCuesForMuscle(muscleGroup: string): string[] {
  return MUSCLE_GROUP_FORM_CUES[muscleGroup] || DEFAULT_FORM_CUES;
}

function parseFormCues(instructions: string): string[] {
  const lines = instructions.split("\n").flatMap(line => {
    if (line.includes(". ")) {
      return line.split(". ").filter(s => s.trim().length > 0).map(s => s.trim().replace(/\.$/, ""));
    }
    return [line.trim()];
  }).filter(s => s.length > 0);
  return lines;
}

export default function ExercisesPage() {
  const [search, setSearch] = useState("");
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data: exercises, isLoading } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const muscleGroups = useMemo(() => {
    if (!exercises) return [];
    const groups = Array.from(
      new Set(exercises.map(e => e.muscleGroup.toLowerCase().replace(/\s+/g, "_")))
    ).sort();
    return groups;
  }, [exercises]);

  const filtered = useMemo(() => {
    if (!exercises) return [];
    let result = exercises;
    if (selectedMuscle) {
      result = result.filter(e => e.muscleGroup.toLowerCase().replace(/\s+/g, "_") === selectedMuscle);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.muscleGroup.toLowerCase().includes(q) ||
        e.equipment.toLowerCase().includes(q)
      );
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, selectedMuscle, search]);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-10 w-full" />
        {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-16 w-full" />)}
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 space-y-4 max-w-lg mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-exercises-title">Exercises</h1>
        <p className="text-sm text-muted-foreground">{exercises?.length || 0} exercises in the library</p>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search exercises..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-search-exercises"
        />
        {search && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
            onClick={() => setSearch("")}
            data-testid="button-clear-search"
          >
            <X className="h-3 w-3" />
          </Button>
        )}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide flex-wrap">
        <Button
          variant={selectedMuscle === null ? "default" : "outline"}
          size="sm"
          onClick={() => setSelectedMuscle(null)}
          data-testid="button-filter-all"
        >
          All
        </Button>
        {muscleGroups.map(mg => (
          <Button
            key={mg}
            variant={selectedMuscle === mg ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedMuscle(mg === selectedMuscle ? null : mg)}
            data-testid={`button-filter-${mg}`}
          >
            <MuscleGroupDot muscleGroup={mg} />
            {MUSCLE_GROUP_LABELS[mg] || mg}
          </Button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">{filtered.length} exercise{filtered.length !== 1 ? "s" : ""}</p>

      <div className="space-y-2">
        {filtered.map(exercise => {
          const isExpanded = expandedId === exercise.id;
          return (
            <Card
              key={exercise.id}
              className="cursor-pointer hover-elevate"
              onClick={() => setExpandedId(isExpanded ? null : exercise.id)}
              data-testid={`card-exercise-${exercise.id}`}
            >
              <CardHeader className="py-3 pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                      <img
                        src={MUSCLE_IMAGES[exercise.muscleGroup] || imgDefault}
                        alt={exercise.muscleGroup}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-sm truncate">{exercise.name}</CardTitle>
                      <p className="text-[10px] text-muted-foreground capitalize">{exercise.muscleGroup.replace(/_/g, " ")}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </div>
                </div>
              </CardHeader>
              <div
                className="overflow-hidden transition-all duration-300 ease-in-out"
                style={{
                  maxHeight: isExpanded ? "1000px" : "0px",
                  opacity: isExpanded ? 1 : 0,
                }}
              >
                <CardContent className="pt-0 space-y-3">
                  <div className="flex gap-2 flex-wrap">
                    <Badge variant="outline" data-testid={`badge-equipment-${exercise.id}`}>
                      <Dumbbell className="h-3 w-3 mr-1" />
                      {exercise.equipment}
                    </Badge>
                  </div>

                  <MuscleGroupIndicator muscleGroup={exercise.muscleGroup} />

                  {exercise.description && (
                    <p className="text-sm text-muted-foreground" data-testid={`text-description-${exercise.id}`}>{exercise.description}</p>
                  )}

                  {exercise.instructions && (
                    <div data-testid={`section-form-cues-${exercise.id}`}>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <Info className="h-3.5 w-3.5 text-muted-foreground" />
                        <p className="text-xs font-medium">Form Cues</p>
                      </div>
                      <ul className="space-y-1 list-disc list-inside">
                        {parseFormCues(exercise.instructions).map((cue, i) => (
                          <li
                            key={i}
                            className="text-sm text-muted-foreground leading-relaxed"
                            data-testid={`text-cue-${exercise.id}-${i}`}
                          >
                            {cue}
                          </li>
                        ))}
                      </ul>
                      <div className="flex gap-1.5 flex-wrap mt-2">
                        {getFormCuesForMuscle(exercise.muscleGroup).map((cue, i) => (
                          <Badge key={i} variant="outline" className="text-[10px]" data-testid={`badge-form-cue-${exercise.id}-${i}`}>
                            {cue}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {!exercise.instructions && (
                    <div data-testid={`section-form-cues-${exercise.id}`}>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <Info className="h-3.5 w-3.5 text-muted-foreground" />
                        <p className="text-xs font-medium">Form Cues</p>
                      </div>
                      <div className="flex gap-1.5 flex-wrap">
                        {getFormCuesForMuscle(exercise.muscleGroup).map((cue, i) => (
                          <Badge key={i} variant="outline" className="text-[10px]" data-testid={`badge-form-cue-${exercise.id}-${i}`}>
                            {cue}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {exercise.notes && (
                    <p className="text-sm text-muted-foreground" data-testid={`text-notes-${exercise.id}`}>{exercise.notes}</p>
                  )}

                  {exercise.alternatives && exercise.alternatives.length > 0 && (
                    <div data-testid={`section-alternatives-${exercise.id}`}>
                      <p className="text-xs font-medium mb-1.5">Alternative Exercises</p>
                      <div className="space-y-1">
                        {exercise.alternatives.map((alt, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-2 py-1 border-b border-border last:border-0"
                            data-testid={`alt-exercise-${exercise.id}-${i}`}
                          >
                            <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span className="text-sm">{alt}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {exercise.videoUrl && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className="text-[10px]" data-testid={`badge-demo-${exercise.id}`}>
                        <Video className="h-3 w-3 mr-1" />
                        Demo
                      </Badge>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open(exercise.videoUrl!, "_blank", "noopener,noreferrer");
                        }}
                        data-testid={`button-video-${exercise.id}`}
                      >
                        <Video className="h-3.5 w-3.5 mr-1.5" />
                        Watch Form Guide
                        <ExternalLink className="h-3 w-3 ml-1" />
                      </Button>
                    </div>
                  )}

                  <ExerciseHistory exerciseId={exercise.id} />
                </CardContent>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
