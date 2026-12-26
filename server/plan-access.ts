/**
 * Enforces shared/plan-access.ts: which plan an athlete is on right now, and
 * the 402 for requests that need a higher one.
 */
import type { Express } from "express";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { signedInUserId } from "./replit_integrations/auth/replitAuth";
import { coachClients, coachProfiles, coachApps, coachAppPlans } from "@shared/schema";
import { PLAN_FEATURES, effectiveTier, gateFor, planIncludes, type PlanFeature } from "@shared/plan-access";

const PAYING = ["active", "trialing", "past_due"];

/**
 * True when a coach's paid plan covers this account: her own coach plan, or
 * the plan of the coach whose roster she is on. A coach who sells plans in
 * a branded app has chosen that athletes pay, so those athletes need one.
 */
async function coveredByCoach(userId: string): Promise<boolean> {
  const [own] = await db.select({ id: coachProfiles.id }).from(coachProfiles)
    .where(and(eq(coachProfiles.coachUserId, userId), inArray(coachProfiles.billingStatus, PAYING))).limit(1);
  if (own) return true;
  const coaches = await db.select({ id: coachProfiles.coachUserId }).from(coachClients)
    .innerJoin(coachProfiles, eq(coachProfiles.coachUserId, coachClients.coachUserId))
    .where(and(eq(coachClients.clientUserId, userId), inArray(coachProfiles.billingStatus, PAYING)));
  if (!coaches.length) return false;
  const selling = await db.select({ id: coachApps.coachUserId }).from(coachApps)
    .innerJoin(coachAppPlans, and(eq(coachAppPlans.coachUserId, coachApps.coachUserId), eq(coachAppPlans.active, true), isNotNull(coachAppPlans.stripePriceId)))
    .where(and(inArray(coachApps.coachUserId, coaches.map((c) => c.id)), eq(coachApps.published, true), eq(coachApps.chargesEnabled, true)));
  const sells = new Set(selling.map((s) => s.id));
  return coaches.some((c) => !sells.has(c.id));
}

/** The plan in force right now: an ended trial counts as Free from the moment it ends. */
export async function currentTier(userId: string): Promise<{ tier: string; viaCoach: boolean }> {
  const { reconcileAthleteTier } = await import("./stripe-service");
  await reconcileAthleteTier(userId);
  const own = (await storage.getUserProfile(userId))?.subscriptionTier ?? "free";
  if (planIncludes(own, "analytics")) return { tier: own, viaCoach: false };
  const covered = await coveredByCoach(userId);
  return { tier: effectiveTier(own, covered), viaCoach: covered };
}

export async function hasPlanFeature(userId: string, feature: PlanFeature): Promise<boolean> {
  return planIncludes((await currentTier(userId)).tier, feature);
}

/** Mount after sign-in and before the routes. */
export function applyPlanGates(app: Express): void {
  app.use(async (req, res, next) => {
    const feature = gateFor(req.method, req.path);
    if (!feature) return next();
    const userId = signedInUserId(req);
    if (!userId) return next(); // the route answers 401
    try {
      if (await hasPlanFeature(userId, feature)) return next();
      const f = PLAN_FEATURES[feature];
      res.status(402).json({
        code: "PLAN_REQUIRED", feature, plan: f.plan,
        message: `${f.title} ${/s$/.test(f.title) ? "are" : "is"} part of ${f.plan === "starter" ? "Starter" : "Pro"}.`,
      });
    } catch (e) { next(e); }
  });
}
