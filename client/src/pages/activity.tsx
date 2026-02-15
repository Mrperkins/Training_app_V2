import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Dumbbell, Clock } from "lucide-react";

interface ActivityWorkout {
  id: number;
  completedAt: string;
  duration: number | null;
  dayLabel: string;
  programName: string;
  volume: number;
  totalSets: number;
}

interface ActivityData {
  totalWorkouts: number;
  totalMinutes: number;
  workouts: ActivityWorkout[];
}

function formatDuration(minutes: number | null): string {
  if (!minutes) return "--:--";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}`;
  return `${m}:00`;
}

function groupByMonth(workouts: ActivityWorkout[]): Map<string, { label: string; count: number; minutes: number; workouts: ActivityWorkout[] }> {
  const groups = new Map<string, { label: string; count: number; minutes: number; workouts: ActivityWorkout[] }>();

  for (const w of workouts) {
    const date = new Date(w.completedAt);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const label = date.toLocaleDateString("en-US", { month: "long", year: "numeric" });

    if (!groups.has(key)) {
      groups.set(key, { label, count: 0, minutes: 0, workouts: [] });
    }
    const group = groups.get(key)!;
    group.count++;
    group.minutes += w.duration || 0;
    group.workouts.push(w);
  }

  return groups;
}

function formatWorkoutDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export default function Activity() {
  const { data, isLoading } = useQuery<ActivityData>({
    queryKey: ["/api/activity"],
  });

  if (isLoading) {
    return (
      <div className="max-w-lg mx-auto p-4 space-y-4">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const monthGroups = data ? groupByMonth(data.workouts) : new Map();

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-activity-title">Activity</h1>
      </div>

      <div className="px-4 pb-6">
        <div className="text-center space-y-2 py-8">
          <p className="text-6xl font-bold tracking-tight tabular-nums" data-testid="text-total-workouts">
            {data?.totalWorkouts || 0}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="text-total-workouts-label">Total Workouts</p>

          <div className="pt-2">
            <p className="text-2xl font-bold tabular-nums" data-testid="text-total-minutes">
              {data?.totalMinutes || 0}
            </p>
            <p className="text-sm text-muted-foreground" data-testid="text-total-minutes-label">Total Minutes</p>
          </div>
        </div>
      </div>

      <div className="border-t border-border" />

      <div className="px-4 pt-4">
        <h2 className="text-lg font-bold mb-4" data-testid="text-history-label">Workout History</h2>
      </div>

      {data?.workouts.length === 0 && (
        <div className="px-4 py-12 text-center">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
            <Dumbbell className="h-8 w-8 text-primary" />
          </div>
          <p className="text-muted-foreground text-sm" data-testid="text-empty-activity">No workouts logged yet. Start your first workout!</p>
        </div>
      )}

      {Array.from(monthGroups.entries()).map(([key, group]: [string, { label: string; count: number; minutes: number; workouts: ActivityWorkout[] }]) => (
        <div key={key} className="mb-2">
          <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-base font-bold" data-testid={`text-month-${key}`}>{group.label}</h3>
            <span className="text-xs text-muted-foreground" data-testid={`text-month-summary-${key}`}>
              {group.count} Workout{group.count !== 1 ? "s" : ""}{group.minutes > 0 ? `  ${group.minutes} Mins` : ""}
            </span>
          </div>

          <div className="px-4 space-y-1">
            {group.workouts.map((w) => (
              <div
                key={w.id}
                className="flex items-center gap-3 flex-wrap py-3 border-b border-border last:border-0"
                data-testid={`row-workout-${w.id}`}
              >
                <div className="w-12 h-12 rounded-md bg-card border border-border flex items-center justify-center shrink-0">
                  <Dumbbell className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate" data-testid={`text-workout-label-${w.id}`}>{w.dayLabel}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-muted-foreground" data-testid={`text-workout-date-${w.id}`}>{formatWorkoutDate(w.completedAt)}</span>
                    {w.duration && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(w.duration)}
                      </span>
                    )}
                  </div>
                </div>
                {w.volume > 0 && (
                  <div className="text-right shrink-0">
                    <p className="text-xs font-medium tabular-nums" data-testid={`text-workout-volume-${w.id}`}>{w.volume.toLocaleString()}</p>
                    <p className="text-[9px] text-muted-foreground">vol (lb)</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
