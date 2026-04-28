// Task #299 — State-machine scheduler.
//
// Once-per-24h sweep over every athlete with an active user-program. For
// each, calls `evaluateUser` so anchor-date pathways (wedding peak week
// roll-over, etc.), plateau detection, and tier recomputation all advance
// even when the athlete isn't actively logging.
//
// Event-driven evaluations (workout-log POST, check-in POST, biometrics
// POST) are wired separately from server/routes.ts — this scheduler is
// the safety net that covers athletes who haven't logged anything but
// whose calendar moved.

import { db } from "../db";
import { eq } from "drizzle-orm";
import { userPrograms } from "@shared/schema";
import { evaluateUser } from "./engine";

let timer: NodeJS.Timeout | null = null;
const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Fire-and-forget evaluator used by the event hooks. Swallows errors so a
// single athlete's evaluation never crashes the request that scheduled
// it. All errors are logged.
export function scheduleEvaluation(userId: string): void {
  setImmediate(async () => {
    try {
      await evaluateUser(userId);
    } catch (e) {
      console.error(
        `[state-machine] evaluateUser(${userId}) failed:`,
        e instanceof Error ? e.message : String(e),
      );
    }
  });
}

async function sweep(): Promise<void> {
  try {
    const programs = await db
      .select({ userId: userPrograms.userId })
      .from(userPrograms)
      .where(eq(userPrograms.isActive, true));
    const distinct = Array.from(new Set(programs.map((p) => p.userId).filter(Boolean) as string[]));
    let count = 0;
    let errors = 0;
    for (const uid of distinct) {
      try {
        await evaluateUser(uid);
        count++;
      } catch (e) {
        errors++;
        console.error(
          `[state-machine] sweep evaluateUser(${uid}) failed:`,
          e instanceof Error ? e.message : String(e),
        );
      }
    }
    console.log(
      `[state-machine] sweep complete: ${count}/${distinct.length} evaluated · ${errors} errors`,
    );
  } catch (e) {
    console.error(
      "[state-machine] sweep query failed:",
      e instanceof Error ? e.message : String(e),
    );
  }
}

export function startScheduler(): void {
  // Skip in test mode to avoid ghost timers stalling Vitest's exit. Same
  // pattern used elsewhere in the codebase (see server/index.ts boot).
  if (process.env.NODE_ENV === "test") return;
  if (timer) return; // idempotent — safe to call from multiple boot paths
  console.log(
    `[state-machine] scheduler starting (every ${Math.round(SWEEP_INTERVAL_MS / 3_600_000)}h)`,
  );
  // Run a sweep on next tick so boot logs aren't held up by the first
  // walkover of the roster.
  setImmediate(sweep);
  timer = setInterval(sweep, SWEEP_INTERVAL_MS);
}

export function stopScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
