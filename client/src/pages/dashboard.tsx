import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { Dumbbell, TrendingUp, Scale, Calendar } from "lucide-react";

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { data, isLoading } = useQuery<{
    activeProgram: any;
    program: any;
    totalWorkouts: number;
    latestBody: any;
    bodyEntries: any[];
  }>({ queryKey: ["/api/dashboard"] });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const hasProgram = data?.activeProgram && data?.program;

  return (
    <div className="p-4 pb-24 space-y-4 max-w-lg mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-dashboard-title">Your Training</h1>
        <p className="text-sm text-muted-foreground">Personal trainer in your pocket</p>
      </div>

      {hasProgram ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-base font-semibold">{data.program.name}</CardTitle>
            <Dumbbell className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-4 flex-wrap">
              <div>
                <p className="text-xs text-muted-foreground">Week</p>
                <p className="text-lg font-bold" data-testid="text-current-week">{data.activeProgram.currentWeek} / {data.program.totalWeeks}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Day</p>
                <p className="text-lg font-bold" data-testid="text-current-day">{data.activeProgram.currentDay} / {data.program.daysPerWeek}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Workouts Done</p>
                <p className="text-lg font-bold" data-testid="text-total-workouts">{data.totalWorkouts}</p>
              </div>
            </div>
            <Button
              className="w-full"
              size="lg"
              onClick={() => setLocation("/workout")}
              data-testid="button-start-workout"
            >
              <Dumbbell className="mr-2 h-5 w-5" />
              Start Today's Workout
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-8 text-center space-y-4">
            <Dumbbell className="h-12 w-12 mx-auto text-muted-foreground" />
            <div>
              <p className="font-semibold">No Active Program</p>
              <p className="text-sm text-muted-foreground">Choose a program to get started</p>
            </div>
            <Button onClick={() => setLocation("/programs")} data-testid="button-choose-program">
              Browse Programs
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/programs")} data-testid="card-programs">
          <CardContent className="py-4 flex flex-col items-center gap-2 text-center">
            <Calendar className="h-6 w-6 text-primary" />
            <span className="text-sm font-medium">Programs</span>
          </CardContent>
        </Card>
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/body")} data-testid="card-body">
          <CardContent className="py-4 flex flex-col items-center gap-2 text-center">
            <Scale className="h-6 w-6 text-primary" />
            <span className="text-sm font-medium">Body Stats</span>
          </CardContent>
        </Card>
      </div>

      {data?.latestBody && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-base font-semibold">Latest Body Stats</CardTitle>
            <TrendingUp className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 flex-wrap">
              {data.latestBody.weight && (
                <div>
                  <p className="text-xs text-muted-foreground">Weight</p>
                  <p className="text-lg font-bold" data-testid="text-latest-weight">{data.latestBody.weight} lbs</p>
                </div>
              )}
              {data.latestBody.bodyFatPercent && (
                <div>
                  <p className="text-xs text-muted-foreground">Body Fat</p>
                  <p className="text-lg font-bold" data-testid="text-latest-bodyfat">{data.latestBody.bodyFatPercent}%</p>
                </div>
              )}
              {data.latestBody.weight && data.latestBody.bodyFatPercent && (
                <div>
                  <p className="text-xs text-muted-foreground">Lean Mass</p>
                  <p className="text-lg font-bold" data-testid="text-latest-leanmass">
                    {(data.latestBody.weight * (1 - data.latestBody.bodyFatPercent / 100)).toFixed(1)} lbs
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
