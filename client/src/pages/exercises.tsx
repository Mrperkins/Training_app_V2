import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { Exercise } from "@shared/schema";
import { Dumbbell, Search, ChevronDown, ChevronUp, X } from "lucide-react";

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

export default function ExercisesPage() {
  const [search, setSearch] = useState("");
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data: exercises, isLoading } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const muscleGroups = useMemo(() => {
    if (!exercises) return [];
    const groups = Array.from(new Set(exercises.map(e => e.muscleGroup))).sort();
    return groups;
  }, [exercises]);

  const filtered = useMemo(() => {
    if (!exercises) return [];
    let result = exercises;
    if (selectedMuscle) {
      result = result.filter(e => e.muscleGroup === selectedMuscle);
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
        <h1 className="text-2xl font-bold" data-testid="text-exercises-title">Exercise Library</h1>
        <p className="text-sm text-muted-foreground">{exercises?.length || 0} exercises from Jeff Nippard's programs</p>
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
                  <div className="flex items-center gap-2 min-w-0">
                    <Dumbbell className="h-4 w-4 text-primary shrink-0" />
                    <CardTitle className="text-sm truncate">{exercise.name}</CardTitle>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="secondary" className="text-xs">
                      {MUSCLE_GROUP_LABELS[exercise.muscleGroup] || exercise.muscleGroup}
                    </Badge>
                    {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </div>
                </div>
              </CardHeader>
              {isExpanded && (
                <CardContent className="pt-0 space-y-3">
                  <div className="flex gap-2 flex-wrap">
                    <Badge variant="outline">{exercise.equipment}</Badge>
                  </div>
                  {exercise.description && (
                    <p className="text-sm text-muted-foreground" data-testid={`text-description-${exercise.id}`}>{exercise.description}</p>
                  )}
                  {exercise.instructions && (
                    <div>
                      <p className="text-xs font-medium mb-1.5">How to Perform</p>
                      <div className="space-y-1.5">
                        {exercise.instructions.split("\n").map((step, i) => (
                          <p key={i} className="text-sm text-muted-foreground leading-relaxed" data-testid={`text-step-${exercise.id}-${i}`}>{step}</p>
                        ))}
                      </div>
                    </div>
                  )}
                  {exercise.notes && (
                    <p className="text-sm text-muted-foreground">{exercise.notes}</p>
                  )}
                  {exercise.alternatives && exercise.alternatives.length > 0 && (
                    <div>
                      <p className="text-xs font-medium mb-1.5">Alternatives</p>
                      <div className="space-y-1">
                        {exercise.alternatives.map((alt, i) => (
                          <div key={i} className="flex items-center gap-2 py-1 border-b border-border last:border-0">
                            <Dumbbell className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span className="text-sm">{alt}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
