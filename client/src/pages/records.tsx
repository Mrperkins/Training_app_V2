/**
 * client/src/pages/records.tsx
 *
 * Page: Records. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { asDate } from "@/lib/dates";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Trophy, Crown, Medal, Dumbbell, Weight, Repeat, Calendar,
  Flame, Target,
} from "lucide-react";
import { C } from "@/lib/volt";
import { getMuscleGroupLabel } from "@shared/muscle-groups";
import { CelebrateBurst } from "@/components/celebrate-burst";
import { useUnits } from "@/hooks/use-units";

interface PRRecord {
  weight: number;
  reps: number;
  e1rm?: number;
  volume?: number;
  date: string;
}

interface PersonalRecord {
  exercise: {
    id: number;
    name: string;
    muscleGroup: string;
    equipment: string;
  };
  best1RM: PRRecord | null;
  best3RM: PRRecord | null;
  best5RM: PRRecord | null;
  bestVolume: PRRecord | null;
}

// Muscle-group display labels are sourced from `@shared/muscle-groups`
// (see `getMuscleGroupLabel`) so server and client agree on naming.

function formatDate(d: string) {
  const dt = asDate(d);
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" });
}

function PRCategory({
  label,
  icon: Icon,
  record,
  isBest,
  testIdPrefix,
}: {
  label: string;
  icon: typeof Trophy;
  record: PRRecord | null;
  isBest?: boolean;
  testIdPrefix: string;
}) {
  const { weightUnit, formatWeight } = useUnits();
  if (!record) {
    return (
      <div className="flex-1 min-w-0 p-2.5 rounded-md bg-muted/30" data-testid={`${testIdPrefix}-empty`}>
        <div className="flex items-center gap-1.5 mb-1">
          <Icon className="h-3 w-3 text-muted-foreground" />
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{label}</span>
        </div>
        <p className="text-xs text-muted-foreground">No data</p>
      </div>
    );
  }

  return (
    <div
      className={`flex-1 min-w-0 p-2.5 rounded-md ${isBest ? "bg-primary/10 pr-glow" : "bg-muted/30"}`}
      data-testid={`${testIdPrefix}`}
    >
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className={`h-3 w-3 ${isBest ? "text-primary" : "text-muted-foreground"}`} />
        <span className={`text-[10px] uppercase tracking-wider font-medium ${isBest ? "text-primary" : "text-muted-foreground"}`}>
          {label}
        </span>
        {isBest && <Crown className="h-3 w-3 text-yellow-500 pr-pulse" />}
      </div>
      <p className="text-base font-black tabular-nums" data-testid={`${testIdPrefix}-weight`}>
        {formatWeight(record.weight, { decimals: 0, suffix: false })}
        <span className="text-[10px] font-normal text-muted-foreground ml-0.5">{weightUnit}</span>
      </p>
      <div className="flex items-center gap-2 mt-0.5">
        <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
          <Repeat className="h-2.5 w-2.5" />
          {record.reps} rep{record.reps !== 1 ? "s" : ""}
        </span>
        {record.e1rm && (
          <span className="text-[10px] text-muted-foreground">
            e1RM: {Math.round(record.e1rm)}
          </span>
        )}
        {record.volume && (
          <span className="text-[10px] text-muted-foreground">
            {Math.round(record.volume).toLocaleString()} vol
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 mt-1">
        <Calendar className="h-2.5 w-2.5 text-muted-foreground" />
        <span className="text-[9px] text-muted-foreground">{formatDate(record.date)}</span>
      </div>
    </div>
  );
}

export default function RecordsPage() {
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);

  const { data: records, isLoading } = useQuery<PersonalRecord[]>({
    queryKey: ["/api/personal-records"],
  });

  const muscleGroups = useMemo(() => {
    if (!records) return [];
    const groups = Array.from(new Set(records.map(r => r.exercise.muscleGroup))).sort();
    return groups;
  }, [records]);

  const filtered = useMemo(() => {
    if (!records) return [];
    let result = records.filter(
      r => r.best1RM || r.best3RM || r.best5RM || r.bestVolume
    );
    if (selectedMuscle) {
      result = result.filter(r => r.exercise.muscleGroup === selectedMuscle);
    }
    return result.sort((a, b) => {
      const aMax = a.best1RM?.e1rm || 0;
      const bMax = b.best1RM?.e1rm || 0;
      return bMax - aMax;
    });
  }, [records, selectedMuscle]);

  const totalPRs = useMemo(() => {
    if (!records) return 0;
    return records.reduce((count, r) => {
      return count + (r.best1RM ? 1 : 0) + (r.best3RM ? 1 : 0) + (r.best5RM ? 1 : 0) + (r.bestVolume ? 1 : 0);
    }, 0);
  }, [records]);

  const topE1RM = useMemo(() => {
    if (!filtered.length) return 0;
    return Math.max(...filtered.map(r => r.best1RM?.e1rm || 0));
  }, [filtered]);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-32 w-full rounded-md" data-testid="skeleton-hero" />
        <div className="flex gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-16 rounded-md" />
          ))}
        </div>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-48 w-full rounded-md" data-testid={`skeleton-card-${i}`} />
        ))}
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div
        className="relative overflow-hidden p-5 volt-pr-glow"
        style={{
          background: C.ink2,
          borderTop: `2px solid ${C.volt}`,
          borderBottom: `1px solid ${C.seam}`,
        }}
        data-testid="section-hero"
      >
        <CelebrateBurst size={180} color={C.volt} particles={10} testId="burst-records" />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2">
            <Trophy className="h-5 w-5" style={{ color: C.volt }} />
            <h1 className="font-display text-2xl tracking-widest uppercase" style={{ color: C.volt }} data-testid="text-records-title">
              Personal Records
            </h1>
          </div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground" data-testid="text-records-subtitle">
            All-time best lifts
          </p>
          <div className="flex items-center gap-4 mt-4">
            <div>
              <p
                key={totalPRs}
                className="text-3xl font-black tabular-nums volt-count-pop"
                style={{ color: C.volt }}
                data-testid="text-total-prs"
              >
                {totalPRs}
              </p>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground mt-0.5">Total PRs</p>
            </div>
            <div style={{ width: 1, height: 36, background: C.seam }} />
            <div>
              <p
                key={`ex-${filtered.length}`}
                className="text-3xl font-black tabular-nums volt-count-pop text-foreground"
                data-testid="text-exercises-with-prs"
              >
                {filtered.length}
              </p>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground mt-0.5">Exercises</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-1.5 flex-wrap" data-testid="filter-muscle-group">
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
            {getMuscleGroupLabel(mg)}
          </Button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card data-testid="card-records-empty">
          <CardContent className="py-16 text-center space-y-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <Trophy className="h-8 w-8 text-primary" />
            </div>
            <div>
              <p className="font-semibold text-lg">No personal records yet</p>
              <p className="text-sm text-muted-foreground mt-1">
                Complete workouts with logged sets to start tracking PRs
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((pr) => {
            const isBestOverall = pr.best1RM?.e1rm === topE1RM && topE1RM > 0;

            return (
              <Card
                key={pr.exercise.id}
                className={isBestOverall ? "border-primary/30" : ""}
                data-testid={`card-pr-${pr.exercise.id}`}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <Dumbbell className="h-4 w-4 text-primary shrink-0" />
                      <CardTitle className="text-sm" data-testid={`text-exercise-name-${pr.exercise.id}`}>
                        {pr.exercise.name}
                      </CardTitle>
                      {isBestOverall && (
                        <Medal className="h-4 w-4 text-yellow-500 shrink-0 pr-pulse" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <Badge variant="secondary" data-testid={`badge-muscle-${pr.exercise.id}`}>
                        {getMuscleGroupLabel(pr.exercise.muscleGroup)}
                      </Badge>
                      <Badge variant="outline" data-testid={`badge-equipment-${pr.exercise.id}`}>
                        {pr.exercise.equipment}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="grid grid-cols-2 gap-2">
                    <PRCategory
                      label="e1RM"
                      icon={Trophy}
                      record={pr.best1RM}
                      isBest={isBestOverall}
                      testIdPrefix={`pr-e1rm-${pr.exercise.id}`}
                    />
                    <PRCategory
                      label="3RM"
                      icon={Target}
                      record={pr.best3RM}
                      testIdPrefix={`pr-3rm-${pr.exercise.id}`}
                    />
                    <PRCategory
                      label="5RM"
                      icon={Flame}
                      record={pr.best5RM}
                      testIdPrefix={`pr-5rm-${pr.exercise.id}`}
                    />
                    <PRCategory
                      label="Best Volume"
                      icon={Weight}
                      record={pr.bestVolume}
                      testIdPrefix={`pr-volume-${pr.exercise.id}`}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
