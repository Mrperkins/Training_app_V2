import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { and, desc, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { siteStats } from "@shared/schema";
import { SITE_EVENTS } from "@shared/site-events";
import { reportError } from "./error-report";

/**
 * How many people get from the landing page to a first workout, counted by day
 * and by where they came from. Only totals are kept: no visitor id, cookie, IP
 * address or account, so there is nothing to ask consent for.
 */
const trackBody = z.object({
  event: z.enum(SITE_EVENTS),
  source: z.string().trim().toLowerCase().max(40).regex(/^[a-z0-9._-]*$/).optional().catch(undefined),
});
const errorBody = z.object({
  message: z.string().max(1000),
  stack: z.string().max(6000).optional(),
  page: z.string().max(200).optional(),
});

export function registerSiteStats(app: Express, requireAdmin: (req: any, res: any) => Promise<string | null>) {
  const limiter = (limit: number) => rateLimit({ windowMs: 60_000, limit, standardHeaders: false, legacyHeaders: false, handler: (_req: Request, res: Response) => { res.status(204).end(); } });

  app.post("/api/track", limiter(60), async (req, res) => {
    res.status(204).end(); // never slows the page or shows an error
    const p = trackBody.safeParse(req.body);
    if (!p.success || /bot|crawl|spider|preview|headless/i.test(req.get("user-agent") ?? "")) return;
    const day = new Date().toISOString().slice(0, 10);
    await db.insert(siteStats).values({ day, event: p.data.event, source: p.data.source || "direct", count: 1 })
      .onConflictDoUpdate({ target: [siteStats.day, siteStats.event, siteStats.source], set: { count: sql`${siteStats.count} + 1` } })
      .catch((e) => console.error("[site-stats]", (e as Error).message));
  });

  app.post("/api/client-errors", limiter(20), (req, res) => {
    res.status(204).end();
    const p = errorBody.safeParse(req.body);
    if (!p.success) return;
    const err = new Error(p.data.message);
    err.stack = p.data.stack ?? "";
    reportError(err, { service: "browser", at: p.data.page });
  });

  app.get("/api/admin/funnel", async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const visits = await db.select({ event: siteStats.event, source: siteStats.source, count: sql<number>`sum(${siteStats.count})::int` })
      .from(siteStats).where(and(gte(siteStats.day, from))).groupBy(siteStats.event, siteStats.source).orderBy(desc(sql`sum(${siteStats.count})`));
    // The rest comes from the accounts themselves.
    const [accounts] = (await db.execute(sql`
      SELECT count(*)::int AS "signedUp",
             count(*) FILTER (WHERE p.onboarding_completed)::int AS "setUp",
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM workout_logs w WHERE w.user_id = u.id AND w.is_finished))::int AS "trained",
             count(*) FILTER (WHERE p.subscription_status = 'active')::int AS "paying"
      FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE u.created_at >= ${from}::date`)).rows as Array<Record<string, number>>;
    res.json({ days, visits, accounts });
  });
}
