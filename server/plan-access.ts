/**
 * Enforces shared/plan-access.ts: which plan an athlete is on right now, and
 * the 402 for requests that need a higher one.
 */
import type { Express } from "express";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { signedInUserId } from "./replit_integrations/auth/replitAuth";
import { appForMember } from "./white-label";
import { coachProfiles, coachAppPlans } from "@shared/schema";
import { normalizeFeatures } from "@shared/white-label";
import { COACH_SWITCH, PLAN_FEATURES, effectiveTier, gateFor, planIncludes, type PlanFeature } from "@shared/plan-access";

const PAYING = ["active", "trialing", "past_due"];

const isPaying = async (coachUserId: string) => !!(await db.select({ id: coachProfiles.id }).from(coachProfiles)
  .where(and(eq(coachProfiles.coachUserId, coachUserId), inArray(coachProfiles.billingStatus, PAYING))).limit(1))[0];

/** The coach has plans on sale in the app, so athletes there get what they buy. */
async function sellsPlans(app: { coachUserId: string; chargesEnabled: boolean }): Promise<boolean> {
  if (!app.chargesEnabled) return false;
  return !!(await db.select({ id: coachAppPlans.id }).from(coachAppPlans)
    .where(and(eq(coachAppPlans.coachUserId, app.coachUserId), eq(coachAppPlans.active, true), isNotNull(coachAppPlans.stripePriceId))).limit(1))[0];
}

export interface Access {
  tier: string;
  /** A coach's plan is what opens the paid features. */
  viaCoach: boolean;
  /** Switched off in the branded app this athlete is in, whatever anyone pays. */
  off: PlanFeature[];
}

/**
 * What an athlete can use right now (founder, 2026-12-25):
 * - in a coach's branded app, exactly what that coach set: the switched-on
 *   features, included when the coach sells no plans there, else as bought;
 * - an Aithos user who joins a coach pays for Aithos and for the coach, so the
 *   coach's plan opens nothing;
 * - a coach with a paid plan has the athlete features too.
 * An ended trial counts as Free from the moment it ends.
 */
export async function currentTier(userId: string): Promise<Access> {
  const { reconcileAthleteTier } = await import("./stripe-service");
  await reconcileAthleteTier(userId);
  const own = (await storage.getUserProfile(userId))?.subscriptionTier ?? "free";
  const app = await appForMember(userId);
  if (app) {
    const on = normalizeFeatures(app.features);
    const off = (Object.keys(PLAN_FEATURES) as PlanFeature[]).filter((f) => { const s = COACH_SWITCH[f]; return !!s && !on[s]; });
    const included = (await isPaying(app.coachUserId)) && !(await sellsPlans(app));
    return { tier: effectiveTier(own, included), viaCoach: included, off };
  }
  if (planIncludes(own, "analytics")) return { tier: own, viaCoach: false, off: [] };
  const coach = await isPaying(userId);
  return { tier: effectiveTier(own, coach), viaCoach: coach, off: [] };
}

export async function hasPlanFeature(userId: string, feature: PlanFeature): Promise<boolean> {
  const a = await currentTier(userId);
  return planIncludes(a.tier, feature) && !a.off.includes(feature);
}

/** Mount after sign-in and before the routes. */
export function applyPlanGates(app: Express): void {
  app.use(async (req, res, next) => {
    const feature = gateFor(req.method, req.path);
    if (!feature) return next();
    const userId = signedInUserId(req);
    if (!userId) return next(); // the route answers 401
    try {
      const access = await currentTier(userId);
      const f = PLAN_FEATURES[feature];
      if (access.off.includes(feature)) {
        return res.status(403).json({ code: "feature_off", feature, message: `${f.title} ${/s$/.test(f.title) ? "aren't" : "isn't"} part of this app.` });
      }
      if (planIncludes(access.tier, feature)) return next();
      res.status(402).json({
        code: "PLAN_REQUIRED", feature, plan: f.plan,
        message: `${f.title} ${/s$/.test(f.title) ? "are" : "is"} part of ${f.plan === "starter" ? "Starter" : "Pro"}.`,
      });
    } catch (e) { next(e); }
  });
}
