import { useQuery } from "@tanstack/react-query";
import type { PlanFeature } from "@shared/plan-access";

export type AthleteTier = "free" | "starter" | "pro" | "elite" | "lifetime";

export interface SubscriptionData {
  tier: AthleteTier;
  status: "inactive" | "trialing" | "active" | "past_due" | "canceled" | "paused";
  billingInterval: "month" | "year" | "lifetime" | null;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  subscriptionPausedUntil: string | null;
  grandfatheredPricing: boolean;
  hasStripeCustomer: boolean;
  hasActiveSubscription: boolean;
  // Legacy fields kept for back-compat with the weekly Elite form-check UI.
  lastFormCheckDate: string | null;
  formCheckCredits: number;
  nextCheckAvailable: string | null;
  canUseFormCheck: boolean;
  /** Her coach's paid plan covers her, whatever her own tier says. */
  coveredByCoach?: boolean;
  /** Switched off by the coach whose branded app she is in. */
  offByCoach?: PlanFeature[];
  /** Paid features she can use right now (shared/plan-access.ts). */
  planFeatures?: PlanFeature[];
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
    case "free": return "Free";
    case "starter": return "Aithos.Fit Starter";
    case "pro": return "Aithos.Fit Pro";
    case "elite": return "Aithos.Fit Elite";
    case "lifetime": return "Lifetime Pass";
    default: return "Free";
  }
}

export function getTierColor(tier: string): string {
  switch (tier) {
    case "free": return "text-muted-foreground";
    case "starter": return "text-emerald-500";
    case "pro": return "text-blue-500";
    case "elite": return "text-purple-500";
    case "lifetime": return "text-amber-500";
    default: return "text-muted-foreground";
  }
}
