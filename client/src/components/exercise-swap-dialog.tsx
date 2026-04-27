import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Repeat, Search, Sparkles } from "lucide-react";
import type { Exercise } from "@shared/schema";

export type ExerciseSwapDialogProps = {
  programExerciseId: number;
  originalExercise: Exercise;
  allExercises: Exercise[];
  onSwap: (newExerciseId: number, reason?: string) => void;
  isSwapped: boolean;
  autoOpen?: boolean;
  trigger?: ReactNode;
};

export function ExerciseSwapDialog({
  programExerciseId,
  originalExercise,
  allExercises,
  onSwap,
  isSwapped,
  autoOpen,
  trigger,
}: ExerciseSwapDialogProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);

  const recommendedNames = originalExercise.alternatives || [];
  const recommended = allExercises.filter(
    (e) =>
      recommendedNames.some((alt) => alt.toLowerCase() === e.name.toLowerCase()) &&
      e.id !== originalExercise.id,
  );
  const otherAlts = allExercises.filter(
    (e) =>
      e.muscleGroup === originalExercise.muscleGroup &&
      e.id !== originalExercise.id &&
      !recommended.some((r) => r.id === e.id),
  );

  const filteredRec = search
    ? recommended.filter((e) => e.name.toLowerCase().includes(search.toLowerCase()))
    : recommended;
  const filteredOther = search
    ? otherAlts.filter((e) => e.name.toLowerCase().includes(search.toLowerCase()))
    : otherAlts;

  const defaultTrigger = (
    <Button
      variant="outline"
      size="sm"
      className={`text-xs gap-1.5 ${isSwapped ? "border-blue-500/50 text-blue-400" : ""}`}
      data-testid={`button-customize-swap-${programExerciseId}`}
    >
      <Repeat className="h-3 w-3" />
      {isSwapped ? "Change" : "Swap"}
    </Button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setSearch("");
      }}
    >
      <DialogTrigger asChild>{trigger ?? defaultTrigger}</DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Swap Exercise</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Replace <span className="font-medium text-foreground">{originalExercise.name}</span>
        </p>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search exercises..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-customize-swap-search"
          />
        </div>
        {filteredRec.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2 flex items-center gap-1">
              <Sparkles className="h-3 w-3" />
              Recommended Substitutions
            </p>
            <div className="space-y-2">
              {filteredRec.map((alt) => (
                <div
                  key={alt.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{alt.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {alt.equipment} · Similar movement pattern
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-emerald-500/50 hover:bg-emerald-500/10 shrink-0"
                    onClick={() => {
                      onSwap(alt.id, "Recommended substitution");
                      setOpen(false);
                      setSearch("");
                    }}
                    data-testid={`button-customize-select-rec-${alt.id}`}
                  >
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
              {filteredOther.map((alt) => (
                <div
                  key={alt.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{alt.name}</p>
                    <p className="text-xs text-muted-foreground">{alt.equipment}</p>
                  </div>
                  <Button
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      onSwap(alt.id, "User preference");
                      setOpen(false);
                      setSearch("");
                    }}
                    data-testid={`button-customize-select-${alt.id}`}
                  >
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
