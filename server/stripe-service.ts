import { storage } from "./storage";
import { db } from "./db";
import { log } from "./index";
import {
  TRAINER_TIERS,
  type TrainerTierId,
  coachProfiles,
  stripeProcessedEvents,
  billingDunningEvents,
} from "@shared/schema";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

let stripeSingleton: Stripe | null = null;
let stripeInitTried = false;

async function getStripe(): Promise<Stripe | null> {
  if (stripeSingleton) return stripeSingleton;
  if (stripeInitTried) return null;
  stripeInitTried = true;
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const StripeCtor = (await import("stripe")).default;
    // Omit apiVersion so the SDK pins to its own default for the installed
    // version — avoids drift if the spec string ever changes.
    stripeSingleton = new StripeCtor(process.env.STRIPE_SECRET_KEY);
    return stripeSingleton;
  } catch (e) {
    log(`stripe: package not installed (${(e as Error).message})`, "stripe");
    return null;
  }
}

export function isStripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

export function tierById(tierId: string) {
  return TRAINER_TIERS.find(t => t.id === tierId);
}

export function priceIdFor(tier: TrainerTierId): string | undefined {
  if (tier === "starter") return undefined;
  return process.env[`STRIPE_PRICE_${tier.toUpperCase()}`];
}

export interface CheckoutResult {
  configured: boolean;
  url?: string;
  message?: string;
}

export async function createCheckoutSession(
  coachUserId: string,
  tierId: TrainerTierId,
  origin: string,
): Promise<CheckoutResult> {
  const tier = tierById(tierId);
  if (!tier) return { configured: false, message: "Unknown tier" };

  // Downgrade to starter: must cancel any active Stripe subscription so we
  // stop charging the customer. We schedule cancel-at-period-end so they keep
  // access until the paid period expires; the webhook
  // (`customer.subscription.deleted`) is the source of truth that flips local
  // state to starter once Stripe confirms cancellation.
  if (tierId === "starter") {
    const profile = await storage.getCoachProfile(coachUserId);
    const subId = profile?.stripeSubscriptionId;
    if (subId) {
      const stripe = await getStripe();
      if (!stripe) {
        return {
          configured: false,
          message: "Cannot downgrade — Stripe is not configured but you have an active subscription. Add STRIPE_SECRET_KEY to cancel it.",
        };
      }
      try {
        await stripe.subscriptions.update(subId, { cancel_at_period_end: true });
        // Reflect the pending cancellation locally so the UI shows the change
        // immediately. Tier/slots stay on the paid plan until period end —
        // the webhook will downgrade them to starter when Stripe finalizes.
        await storage.updateCoachBilling(coachUserId, { billingStatus: "canceled" });
        return { configured: true, url: `${origin}/coach/billing?downgrade_pending=1` };
      } catch (e: any) {
        log(`stripe: downgrade cancel error: ${e.message}`, "stripe");
        return { configured: false, message: e.message };
      }
    }
    // No active Stripe subscription — safe to update locally.
    await storage.updateCoachBilling(coachUserId, {
      billingTier: "starter",
      billingStatus: "active",
      clientSlotLimit: tier.clientSlots,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
    });
    return { configured: true, url: `${origin}/coach/billing?downgraded=1` };
  }

  const stripe = await getStripe();
  const priceId = priceIdFor(tierId);
  if (!stripe || !priceId) {
    return {
      configured: false,
      message: "Stripe is not yet configured for this environment. Add STRIPE_SECRET_KEY and STRIPE_PRICE_* secrets to enable trainer billing.",
    };
  }

  try {
    const profile = await storage.getCoachProfile(coachUserId);
    let customerId = profile?.stripeCustomerId || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { coachUserId },
      });
      customerId = customer.id;
      await storage.updateCoachBilling(coachUserId, { stripeCustomerId: customerId });
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/coach/billing?status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/coach/billing?status=cancelled`,
      metadata: { coachUserId, tierId },
      subscription_data: { metadata: { coachUserId, tierId } },
    });
    return { configured: true, url: session.url || undefined };
  } catch (e: any) {
    log(`stripe: checkout error: ${e.message}`, "stripe");
    return { configured: false, message: e.message };
  }
}

export async function createBillingPortalSession(coachUserId: string, origin: string): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) return { configured: false, message: "Stripe not configured" };
  const profile = await storage.getCoachProfile(coachUserId);
  if (!profile?.stripeCustomerId) return { configured: false, message: "No active subscription" };
  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: profile.stripeCustomerId,
      return_url: `${origin}/coach/billing`,
    });
    return { configured: true, url: portal.url };
  } catch (e: any) {
    return { configured: false, message: e.message };
  }
}

// In-process fast-path cache for Stripe event ids we've already applied this
// runtime. Bounded so it cannot grow unbounded under heavy load. The
// authoritative dedupe lives in the `stripe_processed_events` table — this
// cache only avoids a DB round-trip for the very next retry of the same id.
const PROCESSED_EVENT_IDS = new Set<string>();
const PROCESSED_EVENT_LIMIT = 1000;

function rememberProcessed(eventId: string): void {
  PROCESSED_EVENT_IDS.add(eventId);
  if (PROCESSED_EVENT_IDS.size > PROCESSED_EVENT_LIMIT) {
    const it = PROCESSED_EVENT_IDS.values();
    for (let i = 0; i < 200; i++) PROCESSED_EVENT_IDS.delete(it.next().value as string);
  }
}

/**
 * Upsert coach billing fields using a transaction handle. Mirrors
 * storage.updateCoachBilling but operates inside the caller's tx so the
 * billing mutation commits atomically with the Stripe event id claim.
 */
async function updateCoachBillingTx(
  tx: Tx,
  coachUserId: string,
  data: Partial<{
    billingTier: string;
    billingStatus: string;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: Date | null;
    clientSlotLimit: number;
  }>,
): Promise<void> {
  const [existing] = await tx
    .select()
    .from(coachProfiles)
    .where(eq(coachProfiles.coachUserId, coachUserId))
    .limit(1);
  if (existing) {
    await tx
      .update(coachProfiles)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(coachProfiles.id, existing.id));
    return;
  }
  await tx.insert(coachProfiles).values({ coachUserId, ...data });
}

async function lookupCoachIdByCustomerTx(tx: Tx, customerId: string): Promise<string | null> {
  const [row] = await tx
    .select()
    .from(coachProfiles)
    .where(eq(coachProfiles.stripeCustomerId, customerId))
    .limit(1);
  return row?.coachUserId || null;
}

/**
 * Maps a Stripe subscription event to local coach profile fields.
 * Handles: customer.subscription.created/updated/deleted, invoice.payment_failed, invoice.payment_succeeded.
 *
 * Idempotency contract: dedupes by event.id using the persistent
 * `stripe_processed_events` table (PK on event_id with ON CONFLICT DO NOTHING).
 * The claim insert AND the downstream billing mutation run inside a single
 * `db.transaction`, so either both commit together or neither does. This
 * guarantees:
 *   - Concurrent retries / replicas / post-restart redeliveries never
 *     double-apply (only one tx wins the PK insert).
 *   - If the billing mutation throws, the tx rolls back and the event id is
 *     released, so Stripe's next retry will reprocess and converge — no
 *     "claimed but unapplied" stuck state.
 *
 * Notifications (Command Center alert + email/SMS dunning dispatch) run
 * AFTER the tx commits. They are best-effort; their failure must not roll
 * back the billing state change.
 */
export async function applyStripeEvent(event: Stripe.Event): Promise<void> {
  if (!event) return;
  if (event.id && PROCESSED_EVENT_IDS.has(event.id)) return;

  // Side-effects to fire after the tx commits successfully. Populated inside
  // the tx by branches that need to notify the coach. Kept outside the tx so
  // a flaky email provider can never roll back a billing state change.
  let postCommit: (() => Promise<void>) | null = null;
  let claimed = false;

  try {
    await db.transaction(async (tx) => {
      if (event.id) {
        const ins = await tx
          .insert(stripeProcessedEvents)
          .values({ eventId: event.id, type: event.type })
          .onConflictDoNothing({ target: stripeProcessedEvents.eventId })
          .returning({ eventId: stripeProcessedEvents.eventId });
        if (ins.length === 0) {
          // Another delivery / replica already applied this event. Bail
          // without touching billing state.
          return;
        }
        claimed = true;
      } else {
        // Events without ids (shouldn't happen in practice) bypass dedupe.
        claimed = true;
      }

      switch (event.type) {
        case "customer.subscription.created":
        case "customer.subscription.updated": {
          const sub = event.data.object;
          const coachUserId = sub.metadata?.coachUserId;
          const tierId = sub.metadata?.tierId as TrainerTierId | undefined;
          if (!coachUserId) return;
          const tier = tierId ? tierById(tierId) : undefined;
          await updateCoachBillingTx(tx, coachUserId, {
            stripeSubscriptionId: sub.id,
            stripeCustomerId: sub.customer,
            billingStatus: sub.status,
            billingTier: tierId || undefined,
            clientSlotLimit: tier?.clientSlots,
            currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end * 1000) : null,
          });
          break;
        }
        case "customer.subscription.deleted": {
          const sub = event.data.object;
          const coachUserId = sub.metadata?.coachUserId;
          if (!coachUserId) return;
          const starter = tierById("starter")!;
          await updateCoachBillingTx(tx, coachUserId, {
            billingStatus: "canceled",
            billingTier: "starter",
            clientSlotLimit: starter.clientSlots,
            stripeSubscriptionId: null,
            currentPeriodEnd: null,
          });
          break;
        }
        case "invoice.payment_failed": {
          const inv = event.data.object;
          const sub = inv.subscription;
          if (!sub) return;
          const coachUserId = inv.subscription_details?.metadata?.coachUserId
            || (await lookupCoachIdByCustomerTx(tx, inv.customer));
          if (!coachUserId) return;
          await updateCoachBillingTx(tx, coachUserId, { billingStatus: "past_due" });
          // D0 dunning record + Command Center alert so the coach sees the
          // failure the moment Stripe reports it. Anchor the dunning cycle on
          // the subscription id so the periodic sweep's D3/D7 lookups align
          // with the D0 record we write here. Using inv.id here would desync.
          const dunningKey = typeof sub === "string" ? sub : (sub?.id || `unknown-${coachUserId}`);
          const dunningInserted = await tx
            .insert(billingDunningEvents)
            .values({ coachUserId, stripeInvoiceId: dunningKey, dayOffset: 0 })
            .onConflictDoNothing({ target: [billingDunningEvents.coachUserId, billingDunningEvents.stripeInvoiceId, billingDunningEvents.dayOffset] })
            .returning({ id: billingDunningEvents.id });
          if (dunningInserted.length > 0) {
            const msg = "We couldn't process your latest payment. Update your card to avoid service interruption.";
            postCommit = async () => {
              await emitBillingAlert(coachUserId, 0, msg);
              await dispatchDunningNotification(coachUserId, 0, msg);
            };
          }
          break;
        }
        case "invoice.payment_succeeded": {
          const inv = event.data.object;
          const coachUserId = inv.subscription_details?.metadata?.coachUserId
            || (await lookupCoachIdByCustomerTx(tx, inv.customer));
          if (!coachUserId) return;
          await updateCoachBillingTx(tx, coachUserId, { billingStatus: "active" });
          break;
        }
      }
    });
  } catch (e) {
    // Tx rolled back — the event id was NOT committed, so we must surface a
    // failure to the webhook handler so it returns non-2xx and Stripe retries
    // the delivery. Swallowing here would silently drop billing updates.
    log(`stripe: applyStripeEvent tx failed for ${event.id || "<no id>"}: ${(e as Error).message}`, "stripe");
    throw e;
  }

  if (event.id) rememberProcessed(event.id);
  if (claimed && postCommit) {
    try {
      await postCommit();
    } catch (e) {
      log(`stripe: post-commit notify failed for ${event.id}: ${(e as Error).message}`, "stripe");
    }
  }
}

/**
 * Run dunning escalation: for any past_due coach, emit D3 / D7 notifications
 * and a Command Center billing alert. Persists each notice via
 * recordDunningEvent (unique per coach+invoice+day) so it doesn't repeat.
 *
 * Notification dispatch: writes a high-severity coach alert keyed to the coach
 * themselves (clientUserId === coachUserId). The Command Center surfaces these
 * in the existing alert feed; an email/SMS bridge can subscribe later via the
 * same alert table without changing the dunning trigger logic.
 */
export async function runDunningSweep(): Promise<{ scanned: number; emitted: number }> {
  const { db } = await import("./db");
  const { coachProfiles, billingDunningEvents } = await import("@shared/schema");
  const { eq, and, asc } = await import("drizzle-orm");
  const coaches = await db.select().from(coachProfiles);
  const pastDue = coaches.filter(c => c.billingStatus === "past_due");
  let emitted = 0;
  const now = Date.now();
  for (const c of pastDue) {
    const invoiceKey = c.stripeSubscriptionId || `unknown-${c.coachUserId}`;
    // Earliest D0 record acts as the failure clock for this dunning cycle.
    // If we never recorded a D0 (e.g. webhook missed), seed it now using the
    // current sweep time — D3/D7 will then trigger relative to that anchor.
    const [d0] = await db.select().from(billingDunningEvents)
      .where(and(
        eq(billingDunningEvents.coachUserId, c.coachUserId),
        eq(billingDunningEvents.stripeInvoiceId, invoiceKey),
        eq(billingDunningEvents.dayOffset, 0),
      ))
      .orderBy(asc(billingDunningEvents.notifiedAt))
      .limit(1);
    let anchor: Date;
    if (d0?.notifiedAt) {
      anchor = new Date(d0.notifiedAt);
    } else {
      await storage.recordDunningEvent({ coachUserId: c.coachUserId, stripeInvoiceId: invoiceKey, dayOffset: 0 });
      anchor = new Date(now);
    }
    const elapsedDays = (now - anchor.getTime()) / (24 * 60 * 60 * 1000);
    // Only emit the highest stage that's both due and not yet recorded — never
    // both at once. D7 supersedes D3 if both are due (e.g. after a long gap).
    let dueStage: 3 | 7 | null = null;
    if (elapsedDays >= 7) dueStage = 7;
    else if (elapsedDays >= 3) dueStage = 3;
    if (dueStage === null) continue;
    const written = await storage.recordDunningEvent({
      coachUserId: c.coachUserId,
      stripeInvoiceId: invoiceKey,
      dayOffset: dueStage,
    });
    if (written) {
      emitted += 1;
      const msg = dueStage >= 7
        ? "Payment still failing after a week — your roster will be paused soon. Update your card now."
        : "Payment still failing after 3 days — please update your card to avoid losing roster access.";
      await emitBillingAlert(c.coachUserId, dueStage, msg);
      await dispatchDunningNotification(c.coachUserId, dueStage, msg);
    }
  }
  return { scanned: pastDue.length, emitted };
}

/**
 * Lookup the coach's email + phone for dunning notifications. Falls back to
 * empty strings so dispatch can still log a preview when contact info is
 * missing (Replit dev users often have only one of the two).
 */
async function getCoachContact(coachUserId: string): Promise<{ email: string | null; phone: string | null; name: string | null }> {
  try {
    const { db } = await import("./db");
    const { users } = await import("@shared/models/auth");
    const { eq } = await import("drizzle-orm");
    const [u] = await db.select().from(users).where(eq(users.id, coachUserId)).limit(1);
    if (!u) return { email: null, phone: null, name: null };
    // Phone isn't tracked on the canonical users table; coaches enter it via
    // their profile if/when SMS dunning becomes a paid feature. Email is
    // sufficient for the D0/D3/D7 dispatch contract.
    return {
      email: u.email ?? null,
      phone: null,
      name: u.firstName ?? u.email ?? null,
    };
  } catch {
    return { email: null, phone: null, name: null };
  }
}

/**
 * Dispatch the dunning notification across available channels (SMS + email).
 * - SMS uses the existing Twilio integration (preview-mode if Twilio creds
 *   are missing, so dev environments don't blow up).
 * - Email uses Resend if RESEND_API_KEY is set; otherwise logs a preview.
 * Failures in one channel never block the other or the alert pipeline.
 */
async function dispatchDunningNotification(coachUserId: string, dayOffset: number, msg: string): Promise<void> {
  const contact = await getCoachContact(coachUserId);
  const subject = `[VOLT] Trainer billing — Day ${dayOffset} notice`;
  const body = `${msg}\n\nManage payment: ${process.env.PUBLIC_APP_URL || ""}/coach/billing`;

  if (contact.phone) {
    try {
      const { sendSms } = await import("./import-service");
      await sendSms(contact.phone, `[VOLT D${dayOffset}] ${msg}`);
    } catch (e) {
      log(`stripe: dunning SMS failed (${(e as Error).message})`, "stripe");
    }
  } else {
    log(`stripe: dunning SMS preview (no phone) coach=${coachUserId} d=${dayOffset}`, "stripe");
  }

  if (contact.email) {
    const apiKey = process.env.RESEND_API_KEY;
    if (apiKey) {
      try {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.RESEND_FROM || "VOLT <billing@volt.app>",
            to: contact.email,
            subject,
            text: body,
          }),
        });
      } catch (e) {
        log(`stripe: dunning email failed (${(e as Error).message})`, "stripe");
      }
    } else {
      log(`stripe: dunning email preview to=${contact.email} subject="${subject}"`, "stripe");
    }
  } else {
    log(`stripe: dunning email preview (no email) coach=${coachUserId} d=${dayOffset}`, "stripe");
  }
}

async function emitBillingAlert(coachUserId: string, dayOffset: number, msg: string): Promise<void> {
  try {
    // Reuse the open-alert dedupe so we don't pile up duplicates between sweeps.
    const existing = await storage.findOpenAlertByTypeClient(coachUserId, coachUserId, "billing");
    if (existing) return;
    await storage.createCoachAlert({
      coachUserId,
      clientUserId: coachUserId,
      type: "billing",
      severity: dayOffset >= 7 ? "high" : "medium",
      message: `Trainer billing past due (D${dayOffset}): ${msg}`,
      suggestedAction: "Update payment method in /coach/billing",
      // target: "trainer" disambiguates from per-client billing alerts emitted
      // by ruleBilling, so the Command Center can route trainer-billing
      // separately to /coach/billing.
      payload: { dayOffset, target: "trainer" as const },
      resolved: false,
    });
  } catch (e) {
    log(`stripe: failed to emit billing alert: ${(e as Error).message}`, "stripe");
  }
}

let dunningHandle: NodeJS.Timeout | null = null;
export function startDunningScheduler(intervalMs: number = 12 * 60 * 60 * 1000): void {
  if (dunningHandle) return;
  if (process.env.NODE_ENV === "test") return;
  log(`stripe: dunning sweep scheduling every ${Math.round(intervalMs / 60000)}m`, "stripe");
  setTimeout(() => runDunningSweep().catch(e => log(`stripe: initial dunning failed ${e.message}`, "stripe")), 90 * 1000);
  dunningHandle = setInterval(() => {
    runDunningSweep().catch(e => log(`stripe: dunning failed ${e.message}`, "stripe"));
  }, intervalMs);
}

export async function verifyWebhookSignature(rawBody: Buffer, signature: string): Promise<any | null> {
  const stripe = await getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return null;
  try {
    return stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch (e: any) {
    log(`stripe: webhook signature failed: ${e.message}`, "stripe");
    return null;
  }
}
