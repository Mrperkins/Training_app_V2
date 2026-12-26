import { storage } from "./storage";

/** At most one of these per coach in this window: a busy link shouldn't flood her inbox. */
const EVERY_MS = 24 * 60 * 60 * 1000;
const lastSent = new Map<string, number>();

/** Tells a coach that someone tried to join while her plan had no room. */
export async function notifyCoachRosterFull(coachUserId: string): Promise<void> {
  if (Date.now() - (lastSent.get(coachUserId) ?? 0) < EVERY_MS) return;
  lastSent.set(coachUserId, Date.now());
  await storage.createClientNotification({
    userId: coachUserId,
    type: "coach_roster_full",
    message: "Someone tried to join you, but your plan has no room for another client. Open Billing to choose a plan.",
    link: "/coach/billing",
  });
}
