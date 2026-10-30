/**
 * Plan-change audit trail. Every automatic change the engines make to an
 * athlete's plan is recorded with the rule that fired and the triggering
 * data, so coaches (and debugging) can see exactly why something changed.
 *
 * Best-effort: logging never blocks or fails the change itself. Identical
 * entries (same user, rule and change) within `dedupeHours` are skipped so
 * read paths that recompute a decision don't flood the log.
 */
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "./db";
import { planChangeLog, type PlanChange, type PlanChangeDomain } from "@shared/schema";

export interface PlanChangeEntry {
  userId: string;
  domain: PlanChangeDomain;
  rule: string;
  change: string;
  trigger?: Record<string, unknown>;
  /** Skip if the same rule + change was logged for this user within this window. */
  dedupeHours?: number;
}

export async function logPlanChange(e: PlanChangeEntry): Promise<void> {
  try {
    const hours = e.dedupeHours ?? 0;
    if (hours > 0) {
      const since = new Date(Date.now() - hours * 3_600_000);
      const dup = await db.select({ id: planChangeLog.id }).from(planChangeLog)
        .where(and(eq(planChangeLog.userId, e.userId), eq(planChangeLog.rule, e.rule), eq(planChangeLog.change, e.change), gte(planChangeLog.createdAt, since)))
        .limit(1);
      if (dup.length) return;
    }
    await db.insert(planChangeLog).values({
      userId: e.userId, domain: e.domain, rule: e.rule, change: e.change.slice(0, 500), trigger: e.trigger ?? {},
    });
  } catch (err) {
    console.error("[plan-change-log] write failed:", (err as Error).message);
  }
}

export async function getPlanChanges(userId: string, limit = 50): Promise<PlanChange[]> {
  return db.select().from(planChangeLog).where(eq(planChangeLog.userId, userId))
    .orderBy(desc(planChangeLog.createdAt)).limit(Math.min(200, Math.max(1, limit)));
}
