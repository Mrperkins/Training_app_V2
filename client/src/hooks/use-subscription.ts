import { useQuery } from "@tanstack/react-query";

export interface SubscriptionData {
  tier: "free" | "pro" | "elite" | "lifetime";
  lastFormCheckDate: string | null;
  formCheckCredits: number;
  nextCheckAvailable: string | null;
  canUseFormCheck: boolean;
  features: {
    workoutLogging: boolean;
    restTimers: boolean;
    exerciseLibrary: boolean;
    oneRepMax: boolean;
    nutritionLogging: boolean;
    analytics: boolean;
    aiProgramGeneration: boolean;
    bodyRecomp: boolean;
    videoCoach: boolean;
    aiSpotter: boolean;
  };
}

export function useSubscription() {
  return useQuery<SubscriptionData>({
    queryKey: ["/api/subscription"],
  });
}

export function getTierLabel(tier: string): string {
  switch (tier) {
    case "free": return "Basic (Free)";
    case "pro": return "LiftIQ Pro";
    case "elite": return "LiftIQ Elite";
    case "lifetime": return "Lifetime Pass";
    default: return "Free";
  }
}

export function getTierColor(tier: string): string {
  switch (tier) {
    case "free": return "text-muted-foreground";
    case "pro": return "text-blue-500";
    case "elite": return "text-purple-500";
    case "lifetime": return "text-amber-500";
    default: return "text-muted-foreground";
  }
}
