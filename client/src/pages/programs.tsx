import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Program } from "@shared/schema";
import { Dumbbell, Calendar, Clock, ChevronRight } from "lucide-react";

const PROGRAM_DETAILS: Record<string, { description: string; tags: string[] }> = {
  powerbuilding: {
    description: "Combine strength and hypertrophy across 10 weeks. Build muscle while getting stronger on the big 3 lifts.",
    tags: ["Strength", "Hypertrophy", "Intermediate"],
  },
  fundamentals_fullbody: {
    description: "Hit every muscle 3x per week with efficient full-body sessions. Perfect for beginners building a foundation.",
    tags: ["Full Body", "Beginner", "3x/week"],
  },
  fundamentals_upper_lower: {
    description: "Classic upper/lower split balancing pushing, pulling, and legs across 4 training days per week.",
    tags: ["Upper/Lower", "Beginner", "4x/week"],
  },
  fundamentals_bodypart: {
    description: "Dedicated days for each muscle group. Higher volume per body part with focused isolation work.",
    tags: ["Body Part Split", "Beginner", "5x/week"],
  },
};

export default function Programs() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data: programs, isLoading } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: activeProgram } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  const startProgramMutation = useMutation({
    mutationFn: async (programId: number) => {
      const res = await apiRequest("POST", "/api/user-programs", {
        programId,
        currentWeek: 1,
        currentDay: 1,
        isActive: true,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs"] });
      toast({ title: "Program Started", description: "Your new program is ready. Let's get to work!" });
      setLocation("/");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-48 w-full" />)}
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 space-y-4 max-w-lg mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-programs-title">Programs</h1>
        <p className="text-sm text-muted-foreground">Jeff Nippard's training systems</p>
      </div>

      {programs?.map((program) => {
        const details = PROGRAM_DETAILS[program.type] || { description: program.description || "", tags: [] };
        const isActive = activeProgram?.programId === program.id;

        return (
          <Card key={program.id} data-testid={`card-program-${program.id}`}>
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="text-lg">{program.name}</CardTitle>
                {isActive && <Badge variant="default">Active</Badge>}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">{details.description}</p>
              <div className="flex gap-2 flex-wrap">
                {details.tags.map(tag => (
                  <Badge key={tag} variant="secondary">{tag}</Badge>
                ))}
              </div>
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Calendar className="h-4 w-4" />
                  {program.daysPerWeek}x/week
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="h-4 w-4" />
                  {program.totalWeeks} weeks
                </span>
              </div>
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  variant={isActive ? "secondary" : "default"}
                  onClick={() => startProgramMutation.mutate(program.id)}
                  disabled={startProgramMutation.isPending}
                  data-testid={`button-start-program-${program.id}`}
                >
                  {isActive ? "Restart Program" : "Start Program"}
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setLocation(`/programs/${program.id}`)}
                  data-testid={`button-view-program-${program.id}`}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
