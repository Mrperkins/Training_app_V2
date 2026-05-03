/**
 * client/src/pages/volume.tsx
 *
 * Page: Volume. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dumbbell, TrendingUp, TrendingDown, Minus, Target } from "lucide-react";

interface VolumeData {
  currentWeek: Record<string, number>;
  lastWeek: Record<string, number>;
  targets: Record<string, { min: number; max: number; label: string }>;
}

function getStatus(sets: number, min: number, max: number): { text: string; color: string; barColor: string } {
  if (sets < min) return { text: "Under-trained", color: "text-red-500 dark:text-red-400", barColor: "bg-red-500 dark:bg-red-400" };
  if (sets <= max) return { text: "Optimal", color: "text-green-500 dark:text-green-400", barColor: "bg-green-500 dark:bg-green-400" };
  return { text: "Over-trained", color: "text-amber-500 dark:text-amber-400", barColor: "bg-amber-500 dark:bg-amber-400" };
}

function DeltaBadge({ current, previous }: { current: number; previous: number }) {
  const delta = current - previous;
  if (delta === 0) return <Badge variant="secondary" className="text-[10px]" data-testid="badge-delta-neutral"><Minus className="h-3 w-3 mr-0.5" />0</Badge>;
  if (delta > 0) return <Badge variant="secondary" className="text-[10px] text-green-600 dark:text-green-400" data-testid="badge-delta-up"><TrendingUp className="h-3 w-3 mr-0.5" />+{delta}</Badge>;
  return <Badge variant="secondary" className="text-[10px] text-red-600 dark:text-red-400" data-testid="badge-delta-down"><TrendingDown className="h-3 w-3 mr-0.5" />{delta}</Badge>;
}

export default function Volume() {
  const { data, isLoading } = useQuery<VolumeData>({
    queryKey: ["/api/volume-analytics"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-24 w-full rounded-md" />
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (!data) return null;

  const totalCurrent = Object.values(data.currentWeek).reduce((s, v) => s + v, 0);
  const totalLast = Object.values(data.lastWeek).reduce((s, v) => s + v, 0);
  const hasWorkouts = totalCurrent > 0;

  const muscleGroups = Object.entries(data.targets)
    .map(([key, target]) => ({
      key,
      label: target.label,
      min: target.min,
      max: target.max,
      current: data.currentWeek[key] || 0,
      previous: data.lastWeek[key] || 0,
    }))
    .sort((a, b) => {
      if (a.current > 0 && b.current === 0) return -1;
      if (a.current === 0 && b.current > 0) return 1;
      return b.current - a.current;
    });

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="space-y-1 pt-2">
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-volume-title">Volume Tracker</h1>
        <p className="text-sm text-muted-foreground" data-testid="text-volume-subtitle">Weekly sets per muscle group</p>
      </div>

      <Card data-testid="card-volume-summary">
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Target className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums" data-testid="text-total-sets">{totalCurrent}</p>
                <p className="text-[10px] text-muted-foreground">Total sets this week</p>
              </div>
            </div>
            <DeltaBadge current={totalCurrent} previous={totalLast} />
          </div>
        </CardContent>
      </Card>

      {!hasWorkouts ? (
        <Card data-testid="card-volume-empty">
          <CardContent className="py-12 text-center space-y-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <Dumbbell className="h-8 w-8 text-primary" />
            </div>
            <div>
              <p className="font-semibold text-lg">No workouts this week</p>
              <p className="text-sm text-muted-foreground mt-1">Complete a workout to see your volume breakdown</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {muscleGroups.map((mg) => {
            const status = getStatus(mg.current, mg.min, mg.max);
            const fillPercent = mg.max > 0 ? Math.min((mg.current / mg.max) * 100, 120) : 0;
            const minPercent = mg.max > 0 ? (mg.min / mg.max) * 100 : 0;

            return (
              <Card key={mg.key} data-testid={`card-muscle-${mg.key}`}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold" data-testid={`text-muscle-name-${mg.key}`}>{mg.label}</p>
                      <span className={`text-[10px] font-medium ${status.color}`} data-testid={`text-status-${mg.key}`}>{status.text}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <DeltaBadge current={mg.current} previous={mg.previous} />
                    </div>
                  </div>

                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl font-bold tabular-nums" data-testid={`text-sets-${mg.key}`}>{mg.current}</span>
                    <span className="text-xs text-muted-foreground">/ {mg.min}-{mg.max} sets</span>
                  </div>

                  <div className="relative" data-testid={`progress-bar-${mg.key}`}>
                    <div className="w-full bg-border rounded-full h-2.5 overflow-hidden">
                      <div
                        className={`h-2.5 rounded-full transition-all duration-500 ${status.barColor}`}
                        style={{ width: `${Math.min(fillPercent, 100)}%` }}
                      />
                    </div>
                    {mg.max > 0 && (
                      <>
                        <div
                          className="absolute top-0 w-0.5 h-2.5 bg-foreground/30"
                          style={{ left: `${minPercent}%` }}
                        />
                        <div
                          className="absolute top-0 w-0.5 h-2.5 bg-foreground/30"
                          style={{ left: "100%" }}
                        />
                      </>
                    )}
                    <div className="flex justify-between mt-1">
                      <span className="text-[9px] text-muted-foreground">{mg.min}</span>
                      <span className="text-[9px] text-muted-foreground">{mg.max}</span>
                    </div>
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
