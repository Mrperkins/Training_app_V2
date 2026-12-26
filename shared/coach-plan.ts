/**
 * Coach plans as sold on the pricing page. A new coach has a free trial; after
 * it, taking on another client needs a paid plan, and each plan covers the
 * active clients it lists. Clients she already has are never cut off.
 */
export const COACH_TRIAL_DAYS = 14;
export const COACH_TRIAL_CLIENTS = 5;
/** Accounts older than this rule get their trial from the day it began. */
const TRIALS_BEGIN = Date.UTC(2026, 11, 27);
const PAYING = ["active", "trialing", "past_due"];

export interface CoachPlanFacts { billingStatus?: string | null; createdAt?: Date | string | null }

export function coachTrialEnds(coach: CoachPlanFacts | null | undefined): Date {
  const created = coach?.createdAt ? new Date(coach.createdAt).getTime() : Date.now();
  return new Date(Math.max(created, TRIALS_BEGIN) + COACH_TRIAL_DAYS * 86_400_000);
}

export function coachStanding(coach: CoachPlanFacts | null | undefined, now = new Date()): "paying" | "trial" | "ended" {
  if (PAYING.includes(coach?.billingStatus ?? "")) return "paying";
  return now < coachTrialEnds(coach) ? "trial" : "ended";
}

/** Why another client can't join right now, or null when they can. */
export function coachRosterBlock(
  coach: CoachPlanFacts | null | undefined,
  roster: { total: number; active: number; activeCap: number; planName: string },
  now = new Date(),
): string | null {
  const standing = coachStanding(coach, now);
  if (standing === "ended") return "Your free trial has ended. Choose a plan in Billing to add more clients. The ones you have stay with you.";
  if (standing === "trial") {
    return roster.total >= COACH_TRIAL_CLIENTS ? `Your free trial covers ${COACH_TRIAL_CLIENTS} clients. Choose a plan in Billing to add more.` : null;
  }
  return roster.active >= roster.activeCap ? `Your ${roster.planName} plan covers ${roster.activeCap} active clients and you're at ${roster.active}. Move up a plan in Billing to add more.` : null;
}
