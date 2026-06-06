// Web Push delivery — wires stored push subscriptions to actual browser
// notifications. Mirrors the app's other integrations (Resend/Twilio): it
// degrades gracefully to a no-op when VAPID keys aren't configured or the
// optional `web-push` dependency isn't installed, so dev never breaks.
//
// Production setup: set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (generate via
// `npx web-push generate-vapid-keys`) and optionally VAPID_SUBJECT
// ("mailto:you@domain"). The client subscribes with the public key from
// GET /api/push/vapid-public-key.

import { db } from "./db";
import { pushSubscriptions } from "@shared/schema";
import { and, eq } from "drizzle-orm";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function webPushConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function getVapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}

let configuredOnce = false;
async function loadWebPush(): Promise<any | null> {
  if (!webPushConfigured()) return null;
  try {
    // Optional dependency — dynamic import so a missing module degrades to a
    // no-op rather than crashing the server at boot.
    const mod: any = await import("web-push" as any).catch(() => null);
    const webpush = mod?.default ?? mod;
    if (!webpush?.sendNotification) return null;
    if (!configuredOnce) {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || "mailto:support@getvolt.app",
        process.env.VAPID_PUBLIC_KEY!,
        process.env.VAPID_PRIVATE_KEY!,
      );
      configuredOnce = true;
    }
    return webpush;
  } catch {
    return null;
  }
}

/** Best-effort push to every device a user has registered. Prunes dead
 * subscriptions (404/410). Never throws — callers can fire-and-forget. */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<{ sent: number; pruned: number; skipped: boolean }> {
  const webpush = await loadWebPush();
  if (!webpush) return { sent: 0, pruned: 0, skipped: true };
  let sent = 0;
  let pruned = 0;
  try {
    const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    const body = JSON.stringify(payload);
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
        sent++;
      } catch (err: any) {
        const code = err?.statusCode;
        if (code === 404 || code === 410) {
          // Subscription is gone — prune it so we stop trying.
          await db.delete(pushSubscriptions)
            .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, s.endpoint)))
            .catch(() => {});
          pruned++;
        }
      }
    }));
  } catch (err) {
    console.warn("[web-push] send failed for", userId, (err as Error).message);
  }
  return { sent, pruned, skipped: false };
}
