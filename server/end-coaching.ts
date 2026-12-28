import { and, eq, inArray } from "drizzle-orm";
import { coachAppSubscriptions, userProfiles } from "@shared/schema";
import { LIVE_SUB_STATUSES } from "@shared/white-label";
import { db } from "./db";
import { storage } from "./storage";
import { invalidateTenantCache } from "./white-label";
import { authStorage } from "./replit_integrations/auth/storage";

/**
 * Ends a coaching relationship from either side. While the athlete is paying
 * for the coach's plan it has to be cancelled first, so nobody keeps paying a
 * coach they no longer have.
 */
export async function endCoaching(coachUserId: string, clientUserId: string, by: "athlete" | "coach"): Promise<{ ok: true } | { ok: false; message: string }> {
  const [paying] = await db.select({ id: coachAppSubscriptions.id }).from(coachAppSubscriptions).where(and(
    eq(coachAppSubscriptions.coachUserId, coachUserId),
    eq(coachAppSubscriptions.athleteUserId, clientUserId),
    inArray(coachAppSubscriptions.status, LIVE_SUB_STATUSES),
  )).limit(1);
  if (paying) {
    return { ok: false, message: by === "athlete"
      ? "You're still paying for your coach's plan. Cancel it under Your plan first, then leave."
      : "This client is still paying for your plan. Ask them to cancel it first, or cancel it from your Stripe dashboard." };
  }
  await storage.removeCoachClient(coachUserId, clientUserId);
  // A check-in he sent and she hasn't answered goes too: answering it would
  // send her weight, energy and notes to a coach she no longer has.
  await storage.dismissPendingCheckins(coachUserId, clientUserId);
  // The secondary goal he set stays hers, but her Profile no longer says
  // "Set by your coach": she has no coach now (Session B on #93).
  await db.update(userProfiles).set({ secondaryGoalSetBy: null })
    .where(and(eq(userProfiles.userId, clientUserId), eq(userProfiles.secondaryGoalSetBy, coachUserId)));
  invalidateTenantCache();
  const athlete = await authStorage.getUser(clientUserId).catch(() => undefined);
  await storage.createClientNotification(by === "athlete"
    ? { userId: coachUserId, type: "client_left", message: `${athlete?.firstName ?? "A client"} left your roster. You no longer see their data.`, link: "/coach/roster" }
    : { userId: clientUserId, type: "coach_ended", message: "Your coach ended your coaching. They no longer see your data, and everything you logged is still yours.", link: "/" },
  ).catch((e) => console.error("[end-coaching] notify failed:", e));
  return { ok: true };
}
