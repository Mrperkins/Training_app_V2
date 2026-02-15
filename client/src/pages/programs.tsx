import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import type { Program } from "@shared/schema";
import { ChevronRight } from "lucide-react";

import programPowerbuilding from "../assets/images/program-powerbuilding.png";
import programFullbody from "../assets/images/program-fullbody.png";
import programUpperlower from "../assets/images/program-upperlower.png";
import programBodypart from "../assets/images/program-bodypart.png";

const PROGRAM_IMAGES: Record<string, string> = {
  powerbuilding: programPowerbuilding,
  fundamentals_fullbody: programFullbody,
  fundamentals_upper_lower: programUpperlower,
  fundamentals_bodypart: programBodypart,
};

const PROGRAM_SUBTITLE: Record<string, string> = {
  powerbuilding: "Strength meets size",
  fundamentals_fullbody: "Train every muscle, every session",
  fundamentals_upper_lower: "Classic push-pull-legs balance",
  fundamentals_bodypart: "Maximum volume per muscle",
};

export default function Programs() {
  const [, setLocation] = useLocation();

  const { data: programs, isLoading } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: activeProgram } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-56 w-full rounded-md" />)}
      </div>
    );
  }

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-programs-title">Programs</h1>
        <p className="text-sm text-muted-foreground" data-testid="text-programs-subtitle">Jeff Nippard's training systems</p>
      </div>

      <div className="space-y-3 px-4">
        {programs?.map((program) => {
          const isActive = activeProgram?.programId === program.id;
          const heroImage = PROGRAM_IMAGES[program.type];
          const subtitle = PROGRAM_SUBTITLE[program.type] || program.description || "";

          return (
            <button
              key={program.id}
              className="relative rounded-md overflow-hidden cursor-pointer group w-full text-left"
              onClick={() => setLocation(`/programs/${program.id}`)}
              data-testid={`card-program-${program.id}`}
            >
              <div className="aspect-[4/3] relative">
                {heroImage && (
                  <img
                    src={heroImage}
                    alt={program.name}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/10" />

                {isActive && (
                  <div className="absolute top-3 left-3">
                    <Badge variant="default" className="text-[10px] uppercase tracking-wider">Active</Badge>
                  </div>
                )}

                <div className="absolute top-3 right-3" data-testid={`button-view-program-${program.id}`}>
                  <div className="w-8 h-8 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center">
                    <ChevronRight className="h-4 w-4 text-white" />
                  </div>
                </div>

                <div className="absolute bottom-0 left-0 right-0 p-4 space-y-2">
                  <h2 className="text-xl font-bold text-white leading-tight" data-testid={`text-program-name-${program.id}`}>
                    {program.name}
                  </h2>
                  <p className="text-sm text-white/70" data-testid={`text-program-subtitle-${program.id}`}>{subtitle}</p>
                  <p className="text-xs text-white/50" data-testid={`text-program-meta-${program.id}`}>
                    {program.totalWeeks} weeks, {program.daysPerWeek}x per week
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
