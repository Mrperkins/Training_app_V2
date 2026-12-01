/**
 * server/ai-meter.ts
 *
 * Database-backed AI usage meter (rules in shared/ai-metering.ts).
 *
 * - `aiMeterMiddleware` guards every athlete-facing AI endpoint: it checks the
 *   athlete's rolling daily/weekly plan allowance (then purchased credits)
 *   BEFORE the AI call, answers 402 with a structured body when AI is paused,
 *   and records the spend only if the request succeeded (failed AI calls are
 *   never charged).
 * - `tryConsume` is for AI that is a nice-to-have inside a non-AI action (the
 *   post-workout debrief inside "rate workout"): it never blocks the action.
 * - `getUsageSummary` powers the Settings meter and the limit sheet.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { aiUsageEvents, aiCreditBalances, aiCreditPurchases } from "@shared/schema";
import {
  AI_FEATURES, CREDIT_PACKS, allowanceFor, evaluateMeter, limitMessage,
  type AiFeature, type AiLimitBody, type MeterDecision,
} from "@shared/ai-metering";

/** Route → metered feature. Body-dependent costs are resolved per request. */
const METERED: Array<{ method: string; path: RegExp; feature: (req: Request) => AiFeature | null }> = [
  { method: "POST", path: /^\/api\/coach-agent\/message$/, feature: () => "team_chat" },
  { method: "POST", path: /^\/api\/coach-agent\/transcribe$/, feature: () => "voice_transcribe" },
  { method: "POST", path: /^\/api\/coach-agent\/realtime\/session$/, feature: () => "voice_live" },
  {
    method: "POST", path: /^\/api\/nutrition\/dietitian\/message$/,
    feature: (req) => (req.body?.requestPlan || req.body?.requestShopping || req.body?.silent ? "meal_plan" : "nutritionist_chat"),
  },
  { method: "POST", path: /^\/api\/recovery\/chat$/, feature: () => "recovery_chat" },
  { method: "POST", path: /^\/api\/workout\/chat$/, feature: () => "workout_chat" },
  { method: "POST", path: /^\/api\/me\/daily-read$/, feature: () => "daily_read" },
  { method: "POST", path: /^\/api\/nutrition\/photo-analyze$/, feature: () => "meal_photo" },
  { method: "POST", path: /^\/api\/progress-photos\/[^/]+\/analyze$/, feature: () => "progress_photo" },
  { method: "POST", path: /^\/api\/lab-reports\/upload$/, feature: () => "lab_read" },
  { method: "POST", path: /^\/api\/form-audits$/, feature: () => "form_audit" },
  { method: "POST", path: /^\/api\/ai-program\/generate$/, feature: () => "program_build" },
  { method: "POST", path: /^\/api\/rehab-program\/generate$/, feature: () => "rehab_build" },
  { method: "POST", path: /^\/api\/cardio\/generate-plan$/, feature: () => "cardio_plan" },
  // Instant (catalog) quick workouts use no AI and are never charged.
  { method: "POST", path: /^\/api\/workouts\/micro-session$/, feature: (req) => (req.body?.mode === "instant" ? null : "micro_session") },
  { method: "POST", path: /^\/api\/equipment\/scan$/, feature: () => "equipment_scan" },
  { method: "POST", path: /^\/api\/programs\/import-document$/, feature: () => "program_import" },
  { method: "POST", path: /^\/api\/supplements\/wada-checks$/, feature: () => "supplement_check" },
];
// Not metered here on purpose: /api/video-coach/analyze keeps its own
// per-day form-check allowance and $0.30 overage; coach-only AI (client
// reports, briefings, broadcasts) is covered by coach plan pools.

export function meteredFeatureFor(req: Request): AiFeature | null {
  const hit = METERED.find((m) => m.method === req.method && m.path.test(req.path));
  return hit ? hit.feature(req) : null;
}

// In development the auth bypass only attaches req.user inside each route's
// isAuthenticated, which runs after this app-level middleware.
const userIdOf = (req: Request): string | null =>
  (req as any).user?.claims?.sub ?? (process.env.NODE_ENV === "development" ? "dev-test-user" : null);

async function planContext(userId: string) {
  const profile = await storage.getUserProfile(userId).catch(() => undefined);
  const isCoach = profile?.role === "coach";
  return { tier: profile?.subscriptionTier ?? "free", isCoach };
}

export async function getMeterDecision(userId: string, cost: number, now = Date.now()): Promise<MeterDecision & { tier: string }> {
  const { tier, isCoach } = await planContext(userId);
  // Ages are computed by the database against its own clock, so the rolling
  // windows are correct whatever timezone the DB session uses.
  const [spends, bal] = await Promise.all([
    db.select({
      ageSec: sql<number>`extract(epoch from (now() - ${aiUsageEvents.createdAt}))`,
      credits: aiUsageEvents.credits,
    })
      .from(aiUsageEvents)
      .where(and(
        eq(aiUsageEvents.userId, userId), eq(aiUsageEvents.source, "plan"),
        sql`${aiUsageEvents.createdAt} > now() - interval '7 days'`,
      )),
    db.select({ credits: aiCreditBalances.credits }).from(aiCreditBalances).where(eq(aiCreditBalances.userId, userId)),
  ]);
  const decision = evaluateMeter({
    allowance: allowanceFor(tier, isCoach),
    planSpends: spends.map((s) => ({ at: now - Number(s.ageSec) * 1000, credits: s.credits })),
    purchasedBalance: bal[0]?.credits ?? 0,
    now,
  }, cost);
  return { ...decision, tier: isCoach ? "coach" : tier };
}

/** Record a spend. Purchased credits are decremented atomically (never below 0). */
export async function recordSpend(userId: string, feature: AiFeature, credits: number, source: "plan" | "purchased"): Promise<void> {
  if (source === "purchased") {
    const dec = await db.update(aiCreditBalances)
      .set({ credits: sql`${aiCreditBalances.credits} - ${credits}`, updatedAt: new Date() })
      .where(and(eq(aiCreditBalances.userId, userId), sql`${aiCreditBalances.credits} >= ${credits}`))
      .returning({ credits: aiCreditBalances.credits });
    // Balance raced to zero between check and finish: charge the plan instead
    // so usage is still recorded (it only ever over-counts the allowance).
    if (!dec.length) source = "plan";
  }
  await db.insert(aiUsageEvents).values({ userId, feature, credits, source });
}

/**
 * For optional AI inside a non-AI action: spend if possible, otherwise tell
 * the caller to skip the AI part. Never throws.
 */
export async function tryConsume(userId: string, feature: AiFeature): Promise<boolean> {
  try {
    const cost = AI_FEATURES[feature].credits;
    const d = await getMeterDecision(userId, cost);
    if (!d.allowed || !d.source) return false;
    await recordSpend(userId, feature, cost, d.source);
    return true;
  } catch (e) {
    console.error("[ai-meter] tryConsume failed:", (e as Error).message);
    return true; // metering failure must never block a user action
  }
}

/** Guard + record. Mount after auth so req.user is populated. */
export function applyAiMeter(app: Express) {
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    const feature = meteredFeatureFor(req);
    if (!feature) return next();
    const userId = userIdOf(req);
    if (!userId) return next(); // isAuthenticated on the route will 401
    const cost = AI_FEATURES[feature].credits;
    let decision: MeterDecision;
    try {
      decision = await getMeterDecision(userId, cost);
    } catch (e) {
      console.error("[ai-meter] check failed, allowing:", (e as Error).message);
      return next();
    }
    if (!decision.allowed || !decision.source) {
      const body: AiLimitBody = {
        code: "ai_limit",
        // Times are formatted on the client in the athlete's own timezone.
        message: limitMessage(decision.blockedBy ?? "daily", null),
        feature, cost,
        blockedBy: decision.blockedBy ?? "daily",
        resetsAt: decision.resetsAt,
        daily: decision.daily, weekly: decision.weekly,
        purchasedBalance: decision.purchasedBalance,
      };
      res.setHeader("X-Aithos-AI-Limit", body.blockedBy);
      return res.status(402).json(body);
    }
    const source = decision.source;
    res.on("finish", () => {
      // Only successful AI work is charged. Routes that answer 200 with a
      // fallback (AI provider down) set res.locals.aiNoCharge.
      if (res.statusCode >= 400 || res.locals.aiNoCharge) return;
      recordSpend(userId, feature, cost, source).catch((e) =>
        console.error("[ai-meter] record failed:", (e as Error).message));
    });
    next();
  });
}

export async function getUsageSummary(userId: string) {
  const d = await getMeterDecision(userId, 1);
  return {
    tier: d.tier,
    daily: d.daily,
    weekly: d.weekly,
    purchasedBalance: d.purchasedBalance,
    paused: !d.allowed,
    blockedBy: d.allowed ? null : d.blockedBy,
    resetsAt: d.allowed ? null : d.resetsAt,
    features: AI_FEATURES,
    packs: CREDIT_PACKS,
  };
}

/** Credit a paid pack exactly once per Stripe Checkout session. */
export async function creditPurchase(args: { userId: string; packId: string; credits: number; amountCents: number; stripeSessionId: string }, tx: any = db): Promise<boolean> {
  const ins = await tx.insert(aiCreditPurchases)
    .values({ ...args, status: "paid" })
    .onConflictDoNothing({ target: aiCreditPurchases.stripeSessionId })
    .returning({ id: aiCreditPurchases.id });
  if (!ins.length) return false;
  await tx.insert(aiCreditBalances)
    .values({ userId: args.userId, credits: args.credits })
    .onConflictDoUpdate({
      target: aiCreditBalances.userId,
      set: { credits: sql`${aiCreditBalances.credits} + ${args.credits}`, updatedAt: new Date() },
    });
  return true;
}
