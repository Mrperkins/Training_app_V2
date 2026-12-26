/**
 * server/stripe-service.ts
 *
 * Stripe webhook handler + subscription state machine. Wraps Stripe SDK calls in a transaction so a flaky email provider can never roll back a billing state change.
 */

import { storage } from "./storage";
import { db } from "./db";
import { log } from "./index";
import {
  COACH_TIERS,
  type CoachTierId,
  LEGACY_COACH_TIERS,
  ATHLETE_TIERS,
  type AthleteTierId,
  VIDEO_COACH_OVERAGE_CENTS,
  coachProfiles,
  userProfiles,
  stripeProcessedEvents,
  billingDunningEvents,
  coachSessions,
  coachDiscountCodes,
  commitmentContracts,
  coachAppPlans,
  coachAppSubscriptions,
  creatorFollows,
} from "@shared/schema";
import { tierAfterCoachPlanChange, type AccessLevel } from "@shared/white-label";
import { eq, sql, and } from "drizzle-orm";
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
  return COACH_TIERS.find(t => t.id === tierId);
}

// Re-export under the legacy name for callers that still import `TrainerTierId`.
export type TrainerTierId = CoachTierId;

/**
 * Stripe price id lookup for a coach tier + interval. Env var pattern:
 *   STRIPE_PRICE_COACH_<TIER>_<MONTHLY|YEARLY>
 * Returns undefined if the secret isn't wired (so the UI can render a
 * "billing not configured" message instead of redirecting to a broken
 * checkout).
 */
export function coachPriceIdFor(tier: CoachTierId, interval: "month" | "year"): string | undefined {
  const key = `STRIPE_PRICE_COACH_${tier.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"}`;
  return process.env[key];
}

/**
 * Reverse-lookup: derive (tier, interval) from a Stripe subscription's
 * active price id. Webhooks rely on this so plan swaps via the Billing
 * Portal stay in sync without trusting metadata.
 */
export function coachTierFromPriceId(priceId: string): { tier: CoachTierId; interval: "month" | "year" } | null {
  for (const t of COACH_TIERS) {
    if (process.env[`STRIPE_PRICE_COACH_${t.id.toUpperCase()}_MONTHLY`] === priceId) return { tier: t.id, interval: "month" };
    if (process.env[`STRIPE_PRICE_COACH_${t.id.toUpperCase()}_YEARLY`] === priceId) return { tier: t.id, interval: "year" };
  }
  return null;
}

// Legacy alias retained for any caller still importing `priceIdFor`.
export function priceIdFor(tier: CoachTierId): string | undefined {
  return coachPriceIdFor(tier, "month");
}
export interface CheckoutResult {
  configured: boolean;
  url?: string;
  checkoutSessionId?: string;
  message?: string;
  /** "not_configured" = Stripe key/price missing; "stripe_error" = Stripe API failure */
  reason?: "not_configured" | "stripe_error";
}
export async function createCheckoutSession(
  coachUserId: string,
  tierId: CoachTierId,
  interval: "month" | "year",
  origin: string,
): Promise<CheckoutResult> {
  const tier = tierById(tierId);
  if (!tier) return { configured: false, message: "Unknown tier" };

  const stripe = await getStripe();
  const priceId = coachPriceIdFor(tierId, interval);
  if (!stripe || !priceId) {
    return {
      configured: false,
      message: `Stripe price id missing for ${tierId} (${interval}). Add STRIPE_SECRET_KEY and STRIPE_PRICE_COACH_${tierId.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"} to enable this tier.`,
    };
  }

  try {
    const profile = await storage.getCoachProfile(coachUserId);
    // Already on a live subscription? Send them to the Billing Portal where
    // Stripe will handle plan swap with proration — opening a second
    // checkout would create a duplicate sub and double-bill.
    if (
      profile?.stripeSubscriptionId
      && profile.billingStatus
      && ["active", "trialing", "past_due"].includes(profile.billingStatus)
    ) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: profile.stripeCustomerId!,
        return_url: `${origin}/coach/billing`,
      });
      return { configured: true, url: portal.url };
    }
    let customerId = profile?.stripeCustomerId || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({ metadata: { coachUserId } });
      customerId = customer.id;
      await storage.updateCoachBilling(coachUserId, { stripeCustomerId: customerId });
    }
    // If this coach has an attributed referral, apply the same 20%-off-3-mo
    // affiliate coupon used on the athlete checkout. Lookup is best-effort —
    // a missing/misconfigured coupon must never block checkout.
    let discounts: { coupon: string }[] | undefined;
    try {
      const aff = await import("./affiliate-service");
      const signup = await storage.getAttributedSignupByReferred(coachUserId);
      if (signup) {
        const couponId = await aff.getReferredDiscountCouponId();
        if (couponId) discounts = [{ coupon: couponId }];
      }
    } catch (e) {
      log(`stripe: coach affiliate coupon lookup failed: ${(e as Error).message}`, "stripe");
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/coach/billing?status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/coach/billing?status=cancelled`,
      metadata: { coachUserId, tierId, billingInterval: interval },
      subscription_data: { metadata: { coachUserId, tierId, billingInterval: interval } },
      ...(discounts ? { discounts } : {}),
    });
    return { configured: true, url: session.url || undefined };
  } catch (e: any) {
    log(`stripe: checkout error: ${e.message}`, "stripe");
    return { configured: false, message: e.message };
  }
}

/**
 * Record a single AI Video Coach overage charge for a coach whose pooled
 * monthly usage has exceeded their tier cap. Tier-specific cents per
 * analysis (Studio $0.40 / Pro $0.30 / Agency $0.20) are read from
 * `COACH_TIERS`. Solo has cap=0 and overage=0, so we never charge them — UI
 * blocks AI Video Coach entirely for Solo clients.
 */
export async function recordCoachAiOverage(
  coachUserId: string,
  customerId: string,
  tierId: CoachTierId,
): Promise<{ amountCents: number; method: "metered" | "invoice_item" }> {
  const stripe = await getStripe();
  if (!stripe) throw new Error("Stripe not configured for coach overage billing");
  const tier = tierById(tierId);
  if (!tier || tier.overageCents <= 0) {
    throw new Error(`Coach tier ${tierId} does not support AI overage billing`);
  }
  // Preferred path: report a Stripe metered usage record on the coach's
  // metered overage subscription item. This requires a metered Price ID
  // (env var `STRIPE_PRICE_COACH_<TIER>_OVERAGE_METER`) attached as a
  // subscription item on the coach's active subscription. Invoiced amounts
  // are derived by Stripe from the metered price (per-unit overageCents),
  // giving accurate revenue attribution and proration.
  const meteredEnv = `STRIPE_PRICE_COACH_${tierId.toUpperCase()}_OVERAGE_METER`;
  const meteredPriceId = process.env[meteredEnv];
  if (meteredPriceId) {
    try {
      const profile = await storage.getCoachProfile(coachUserId);
      if (profile?.stripeSubscriptionId) {
        const sub = await stripe.subscriptions.retrieve(profile.stripeSubscriptionId);
        const meteredItem = sub.items.data.find((it) => it.price?.id === meteredPriceId);
        if (meteredItem) {
          // SDK ≥18 moved usage records under the v1/billing namespace; the
          // legacy method is still present at runtime but no longer typed,
          // so cast to access it. Wrapped in try/catch above so a future
          // SDK that genuinely removes it falls back to invoice items.
          await (stripe.subscriptionItems as any).createUsageRecord(meteredItem.id, {
            quantity: 1,
            timestamp: Math.floor(Date.now() / 1000),
            action: "increment",
          });
          return { amountCents: tier.overageCents, method: "metered" };
        }
      }
    } catch (err) {
      // Fall through to invoice item fallback so a misconfigured metered
      // item never blocks billing — overage still gets charged.
      log(
        `stripe: metered usage record failed for coach ${coachUserId} (${tierId}), falling back to invoice item: ${(err as Error).message}`,
        "stripe",
      );
    }
  }
  // Fallback: one-off invoice item (used when metered price is not yet
  // wired up in Stripe Dashboard, or while migrating tiers).
  await stripe.invoiceItems.create({
    customer: customerId,
    amount: tier.overageCents,
    currency: "usd",
    description: `AI Video Coach analysis (overage, ${tier.name})`,
    metadata: { coachUserId, kind: "coach_ai_overage", tier: tierId },
  });
  return { amountCents: tier.overageCents, method: "invoice_item" };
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

/**
 * Create a Stripe Checkout Session so an athlete can pay for a 1:1 coaching
 * session. The Checkout session uses `mode: "payment"` (one-time charge).
 * Metadata carries `kind: "coach_session"` and `coachSessionId` so the
 * webhook can identify and mark the booking as paid.
 */
export async function createSessionPaymentCheckout(opts: {
  athleteUserId: string;
  coachUserId: string;
  sessionId: number;
  rateCents: number;
  sessionLabel: string;
  origin: string;
  // Task #195: optional discount code id passed through to webhook metadata
  // so we can increment the redemption counter only when payment clears.
  discountCodeId?: number | null;
}): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) return { configured: false, reason: "not_configured", message: "Stripe not configured" };

  const { athleteUserId, coachUserId, sessionId, rateCents, sessionLabel, origin, discountCodeId } = opts;

  try {
    // Always create a fresh one-time Stripe customer for this checkout.
    // Athletes don't have a stripeCustomerId on their profile (that belongs
    // to their subscription billing), so we create an anonymous customer
    // keyed by metadata for refund/dispute lookups.
    const customer = await stripe.customers.create({ metadata: { athleteUserId } });
    const customerId = customer.id;

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{
        price_data: {
          currency: "usd",
          unit_amount: rateCents,
          product_data: { name: sessionLabel },
        },
        quantity: 1,
      }],
      success_url: `${origin}/sessions?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/sessions?payment=cancelled`,
      metadata: {
        kind: "coach_session",
        coachSessionId: String(sessionId),
        athleteUserId,
        coachUserId,
        ...(discountCodeId ? { discountCodeId: String(discountCodeId) } : {}),
      },
    });

    return { configured: true, url: session.url || undefined, checkoutSessionId: session.id };
  } catch (e: any) {
    log(`stripe: session payment checkout error: ${e.message}`, "stripe");
    return { configured: false, reason: "stripe_error", message: e.message };
  }
}

// In-proc cache for already-applied Stripe event ids. DB table is authoritative.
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
    billingInterval: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: Date | null;
    clientSlotLimit: number;
    grandfatheredPricing: boolean;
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
  // Typed loosely to allow assignment from various branch closures inside
  // the tx without TS narrowing it to `never` after `null` initialization.
  let postCommit: (() => Promise<void>) | null = null as any;
  const postCommitExtra: Array<() => Promise<void>> = [];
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
          // White-label coach app plans (athlete pays the coach via Connect).
          if (sub.metadata?.kind === "coach_app") { await applyCoachAppSubscriptionTx(tx, sub, false); break; }
          if (sub.metadata?.kind === "creator_follow") { await applyCreatorFollowTx(tx, sub, false); break; }
          // Athlete subscriptions carry `athleteUserId` in metadata; coach
          // subscriptions carry `coachUserId`. Route by which key is present.
          const athleteUserId = sub.metadata?.athleteUserId;
          if (athleteUserId) {
            // Authoritative source for tier + interval is the subscription's
            // active price id (not metadata) — Billing Portal plan swaps
            // update the price item but do NOT mutate metadata, so deriving
            // entitlements from price ids keeps local tier in sync after a
            // user upgrades / downgrades / switches monthly↔yearly.
            const items = sub.items?.data ?? [];
            const activePriceId = items[0]?.price?.id;
            const fromPrice = activePriceId ? athleteTierFromPriceId(activePriceId) : null;
            const athleteTier: AthleteTierId | undefined =
              fromPrice?.tier
              ?? (sub.metadata?.athleteTier as AthleteTierId | undefined);
            const billingInterval =
              fromPrice?.interval
              ?? ((sub.metadata?.billingInterval as string | undefined) || "month");
            // Pause is authoritative from `pause_collection` (Stripe leaves
            // sub.status as "active" while pause_collection is set, so we
            // must derive paused-ness explicitly to avoid overwriting our
            // local "paused" status with "active" on the next webhook).
            const pauseCollection = sub.pause_collection;
            const isPaused = !!pauseCollection;
            const resumesAt = pauseCollection?.resumes_at ? new Date(pauseCollection.resumes_at * 1000) : null;
            const effectiveStatus = isPaused ? "paused" : sub.status;
            await updateAthleteBillingTx(tx, athleteUserId, {
              stripeSubscriptionId: sub.id,
              stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer?.id || null,
              subscriptionStatus: effectiveStatus,
              subscriptionTier: athleteTier || undefined,
              billingInterval,
              currentPeriodEnd: (sub as any).current_period_end ? new Date((sub as any).current_period_end * 1000) : null,
              subscriptionPausedUntil: isPaused ? resumesAt : null,
            });
            break;
          }
          const coachUserId = sub.metadata?.coachUserId;
          if (!coachUserId) return;
          // Authoritative source for tier + interval is the active price id,
          // not metadata. Billing Portal plan swaps mutate the price item but
          // leave the original metadata intact, so deriving from price ids
          // keeps local state in sync after coach upgrades / downgrades.
          const items = sub.items?.data ?? [];
          const activePriceId = items[0]?.price?.id;
          const fromPrice = activePriceId ? coachTierFromPriceId(activePriceId) : null;
          const tierId = (fromPrice?.tier
            ?? (sub.metadata?.tierId as CoachTierId | undefined)) as CoachTierId | undefined;
          const billingInterval = fromPrice?.interval
            ?? ((sub.metadata?.billingInterval as string | undefined) || "month");
          const tier = tierId ? tierById(tierId) : undefined;
          await updateCoachBillingTx(tx, coachUserId, {
            stripeSubscriptionId: sub.id,
            stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
            billingStatus: sub.status,
            billingTier: tierId || undefined,
            billingInterval,
            // Persist renewal anchor so the billing dashboard's "Renews" card
            // stays in sync after upgrades / downgrades / interval swaps.
            currentPeriodEnd: (sub as any).current_period_end
              ? new Date((sub as any).current_period_end * 1000)
              : null,
            // For new-tier coaches we mirror the active-client cap into the
            // legacy `client_slot_limit` column for back-compat display. The
            // real enforcement uses `getCoachActiveClientCount` against this
            // tier's `activeClientCap`. Grandfathered coaches who upgrade are
            // moved off the legacy plan, so we also clear the flag.
            clientSlotLimit: tier?.activeClientCap,
            grandfatheredPricing: tierId ? false : undefined,
          });
          break;
        }
        case "customer.subscription.deleted": {
          const sub = event.data.object;
          if (sub.metadata?.kind === "coach_app") { await applyCoachAppSubscriptionTx(tx, sub, true); break; }
          if (sub.metadata?.kind === "creator_follow") { await applyCreatorFollowTx(tx, sub, true); break; }
          const athleteUserId = sub.metadata?.athleteUserId;
          if (athleteUserId) {
            await updateAthleteBillingTx(tx, athleteUserId, {
              subscriptionTier: "free",
              subscriptionStatus: "canceled",
              stripeSubscriptionId: null,
              currentPeriodEnd: null,
              subscriptionPausedUntil: null,
            });
            // Affiliate clawback: void any pending commissions still inside
            // the 30-day window for this referred athlete.
            postCommitExtra.push(async () => {
              const { clawbackForReferred } = await import("./affiliate-service");
              await clawbackForReferred(athleteUserId);
            });
            break;
          }
          const coachUserId = sub.metadata?.coachUserId
            || (typeof sub.customer === "string" ? await lookupCoachIdByCustomerTx(tx, sub.customer) : null);
          if (!coachUserId) return;
          // No "free" coach tier on the new pricing — cancellation just
          // clears the subscription pointer and flips billingStatus. The
          // coach keeps their last paid tier label so the UI can surface
          // "subscription canceled, reactivate?" without losing context.
          await updateCoachBillingTx(tx, coachUserId, {
            billingStatus: "canceled",
            stripeSubscriptionId: null,
            currentPeriodEnd: null,
          });
          // Clawback any commissions paid on this referred coach that are
          // still inside the 30-day window (mirrors athlete cancellation
          // path). Refunds also flow here via Stripe's
          // cancellation_details.reason='payment_failed' / refunded paths.
          postCommitExtra.push(async () => {
            const { clawbackForReferred } = await import("./affiliate-service");
            await clawbackForReferred(coachUserId);
          });
          break;
        }
        case "charge.refunded": {
          // Direct refund path — claw back commissions for the affected
          // referred user (athlete or coach). We resolve the user via
          // customer id since refund events don't carry our metadata.
          const charge = event.data.object as Stripe.Charge;
          const customerId = typeof charge.customer === "string" ? charge.customer : (charge.customer as Stripe.Customer | null)?.id || null;

          // If the refunded charge is linked to a coach session payment intent,
          // mark that session as refunded for data consistency.
          const chargePaymentIntent = typeof charge.payment_intent === "string"
            ? charge.payment_intent
            : (charge.payment_intent as Stripe.PaymentIntent | null)?.id || null;
          if (chargePaymentIntent) {
            await tx
              .update(coachSessions)
              .set({ paymentStatus: "refunded" })
              .where(eq(coachSessions.stripePaymentIntentId, chargePaymentIntent));
          }

          if (!customerId) break;
          const athleteId = await lookupAthleteIdByCustomerTx(tx, customerId);
          const coachId = athleteId ? null : await lookupCoachIdByCustomerTx(tx, customerId);
          const referredUserId = athleteId || coachId;
          if (referredUserId) {
            postCommitExtra.push(async () => {
              const { clawbackForReferred } = await import("./affiliate-service");
              await clawbackForReferred(referredUserId);
            });
          }
          break;
        }
        case "checkout.session.completed": {
          const session = event.data.object;
          if (session.mode !== "payment") break;

          // ── AI credit pack (à la carte) ────────────────────────────────
          if (session.metadata?.kind === "ai_credits" && session.payment_status === "paid") {
            const { packById } = await import("@shared/ai-metering");
            const pack = packById(session.metadata.packId ?? "");
            const userId = session.metadata.athleteUserId;
            if (pack && userId) {
              const { creditPurchase } = await import("./ai-meter");
              await creditPurchase({
                userId, packId: pack.id, credits: pack.credits,
                amountCents: session.amount_total ?? pack.priceCents, stripeSessionId: session.id,
              }, tx);
            }
            break;
          }

          // ── Branch A: 1:1 coaching session payment ──────────────────────
          if (session.metadata?.kind === "coach_session") {
            // payment_intent on a Checkout session is string | Stripe.PaymentIntent | null
            const pi = session.payment_intent;
            const paymentIntentId = !pi ? null : typeof pi === "string" ? pi : pi.id;

            // Primary reconciliation: look up booking by the checkout session ID
            // persisted at checkout creation — authoritative Stripe identifier.
            // Fall back to metadata.coachSessionId for resilience if the DB write
            // failed before the user was redirected.
            const [coachSessionByCheckout] = await tx
              .select()
              .from(coachSessions)
              .where(eq(coachSessions.stripeCheckoutSessionId, session.id))
              .limit(1);

            const coachSessionId = coachSessionByCheckout?.id
              ?? (session.metadata.coachSessionId ? parseInt(session.metadata.coachSessionId, 10) : null);

            if (!coachSessionId || isNaN(Number(coachSessionId))) break;

            // Task #195: only mark "paid" if not already paid, and capture
            // whether THIS event was the one that flipped the status. Used
            // below to gate the discount redemption increment so duplicate
            // webhook deliveries (already de-duped via stripeProcessedEvents,
            // but defense-in-depth) cannot inflate the counter.
            const flipped = await tx
              .update(coachSessions)
              .set({ paymentStatus: "paid", stripePaymentIntentId: paymentIntentId })
              .where(and(
                eq(coachSessions.id, Number(coachSessionId)),
                sql`${coachSessions.paymentStatus} <> 'paid'`,
              ))
              .returning({ id: coachSessions.id });

            // Task #195: bump the discount code redemption counter inside
            // the same transaction so the increment is exactly-once with
            // the payment-status flip. Conditional max_redemptions guard
            // ensures concurrent redemptions can never overshoot the cap.
            if (flipped.length > 0) {
              const dcIdRaw = session.metadata?.discountCodeId;
              const dcId = dcIdRaw ? parseInt(dcIdRaw, 10) : NaN;
              if (!isNaN(dcId)) {
                await tx
                  .update(coachDiscountCodes)
                  .set({ redemptionCount: sql`${coachDiscountCodes.redemptionCount} + 1` })
                  .where(and(
                    eq(coachDiscountCodes.id, dcId),
                    sql`(${coachDiscountCodes.maxRedemptions} IS NULL OR ${coachDiscountCodes.redemptionCount} < ${coachDiscountCodes.maxRedemptions})`,
                  ));
              }
            }
            break;
          }

          // ── Branch C: Commitment Contract stake (Task #419) ─────────────
          if (session.metadata?.kind === "commitment_contract") {
            const contractId = session.metadata?.contractId
              ? parseInt(session.metadata.contractId, 10)
              : NaN;
            if (isNaN(contractId)) break;
            const pi = session.payment_intent;
            const paymentIntentId = !pi ? null : typeof pi === "string" ? pi : pi.id;
            // Conditional update: only flip pending_payment → active so a
            // duplicate webhook delivery (or a manual re-send) cannot
            // resurrect a cancelled or already-settled contract.
            await tx
              .update(commitmentContracts)
              .set({ status: "active", stripePaymentIntentId: paymentIntentId })
              .where(and(
                eq(commitmentContracts.id, contractId),
                eq(commitmentContracts.status, "pending_payment"),
              ));
            break;
          }

          // ── Branch B: Lifetime athlete pass ─────────────────────────────
          const athleteUserId = session.metadata?.athleteUserId;
          const athleteTier = session.metadata?.athleteTier as AthleteTierId | undefined;
          if (!athleteUserId || athleteTier !== "lifetime") break;
          await updateAthleteBillingTx(tx, athleteUserId, {
            subscriptionTier: "lifetime",
            subscriptionStatus: "active",
            billingInterval: "lifetime",
            stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id || null,
          });
          // Affiliate $40 one-time lifetime bonus.
          const sessionId = session.id;
          const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id || null;
          postCommitExtra.push(async () => {
            const { recordLifetimeBonus, ensureAffiliateAndApplyPaidFloor } = await import("./affiliate-service");
            // Auto-enroll the buyer as an affiliate too — every paying user
            // gets their own referral code on first purchase. Lifetime is a
            // paid plan, so the paid-floor helper bumps them to Platinum
            // (vetted=true → 50% recurring) immediately, no waiting on the
            // boot-time backfill or the next /affiliate dashboard visit.
            await ensureAffiliateAndApplyPaidFloor({ userId: athleteUserId });
            await recordLifetimeBonus({ referredUserId: athleteUserId, sessionId, customerId });
          });
          break;
        }
        case "invoice.payment_failed": {
          const inv = event.data.object as any;
          const sub = inv.subscription;
          if (!sub) return;
          if (inv.subscription_details?.metadata?.kind === "creator_follow") {
            await tx.update(creatorFollows).set({ status: "past_due", updatedAt: new Date() })
              .where(eq(creatorFollows.stripeSubscriptionId, typeof sub === "string" ? sub : sub.id));
            break;
          }
          if (inv.subscription_details?.metadata?.kind === "coach_app") {
            await tx.update(coachAppSubscriptions).set({ status: "past_due", updatedAt: new Date() })
              .where(eq(coachAppSubscriptions.stripeSubscriptionId, typeof sub === "string" ? sub : sub.id));
            break;
          }
          // Athlete invoices: surface past_due locally. We don't run dunning
          // for athletes (Stripe's built-in retries cover them). Fall back to
          // customer-id lookup since Stripe's automatic retry invoices don't
          // always carry subscription metadata.
          const athleteUserId = inv.subscription_details?.metadata?.athleteUserId
            || (typeof inv.customer === "string" ? await lookupAthleteIdByCustomerTx(tx, inv.customer) : null);
          if (athleteUserId) {
            await updateAthleteBillingTx(tx, athleteUserId, { subscriptionStatus: "past_due" });
            break;
          }
          const coachUserId = inv.subscription_details?.metadata?.coachUserId
            || (typeof inv.customer === "string" ? await lookupCoachIdByCustomerTx(tx, inv.customer) : null);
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
          const inv = event.data.object as any;
          // Coach app invoices: status is kept in sync by subscription events.
          if (inv.subscription_details?.metadata?.kind === "coach_app") break;
          if (inv.subscription_details?.metadata?.kind === "creator_follow") break;
          // Athlete first: clears `past_due` once Stripe collects.
          const athleteUserId = inv.subscription_details?.metadata?.athleteUserId
            || (typeof inv.customer === "string" ? await lookupAthleteIdByCustomerTx(tx, inv.customer) : null);
          if (athleteUserId) {
            await updateAthleteBillingTx(tx, athleteUserId, { subscriptionStatus: "active" });
            // Affiliate recurring commission + trial-conversion bonus.
            const invoiceId = inv.id;
            const customerIdRef = typeof inv.customer === "string" ? inv.customer : inv.customer?.id || null;
            const amountPaidCents = inv.amount_paid ?? 0;
            const subId = typeof inv.subscription === "string"
              ? inv.subscription
              : (inv.subscription as any)?.id || null;
            postCommitExtra.push(async () => {
              const svc = await import("./affiliate-service");
              // First-paid-invoice path: enrol AND apply Platinum floor in
              // one shot. Without the paid-floor call the buyer would stay
              // at Bronze (30%) until either the boot-time backfill runs or
              // they happen to load /affiliate themselves.
              await svc.ensureAffiliateAndApplyPaidFloor({ userId: athleteUserId });
              const wrote = await svc.recordSubscriptionCommission({
                invoiceId,
                customerId: customerIdRef,
                referredUserId: athleteUserId,
                amountPaidCents,
                isAthlete: true,
              });
              // Trial conversion bonus is only paid when the subscription
              // actually had a trial that ended at-or-before this invoice.
              // We retrieve the subscription from Stripe and check
              // `trial_end` (epoch seconds, in the past) — this is the only
              // authoritative signal. The downstream
              // `recordTrialConversionBonus` is itself idempotent on
              // `attributed_signups.trialBonusPaidAt`, so even if a renewal
              // somehow slipped through, it would be paid at most once.
              if (wrote && subId && inv.amount_paid > 0) {
                try {
                  const stripe = await getStripe();
                  if (stripe) {
                    const sub = await stripe.subscriptions.retrieve(subId);
                    const trialEnd = (sub as any).trial_end as number | null;
                    const nowSec = Math.floor(Date.now() / 1000);
                    if (trialEnd && trialEnd <= nowSec) {
                      await svc.recordTrialConversionBonus(athleteUserId, invoiceId);
                    }
                  }
                } catch (e) {
                  log(`stripe: trial-conversion lookup failed: ${(e as Error).message}`, "stripe");
                }
              }
            });
            break;
          }
          const coachUserId = inv.subscription_details?.metadata?.coachUserId
            || (typeof inv.customer === "string" ? await lookupCoachIdByCustomerTx(tx, inv.customer) : null);
          if (!coachUserId) return;
          await updateCoachBillingTx(tx, coachUserId, { billingStatus: "active" });
          // Coach recurring commission (if this coach was referred). Coaches
          // get the standard 12-month window — no coach-on-coach lifetime
          // override.
          const coachInvoiceId = inv.id;
          const coachCustomerId = typeof inv.customer === "string" ? inv.customer : inv.customer?.id || null;
          const coachAmount = inv.amount_paid ?? 0;
          postCommitExtra.push(async () => {
            const svc = await import("./affiliate-service");
            // Coach billing went active — same paid-floor promotion as
            // athletes. Coach flag is sticky on the affiliate row so any
            // pre-existing free-tier coach also gets bumped to Platinum.
            await svc.ensureAffiliateAndApplyPaidFloor({ userId: coachUserId, isCoach: true });
            await svc.recordSubscriptionCommission({
              invoiceId: coachInvoiceId,
              customerId: coachCustomerId,
              referredUserId: coachUserId,
              amountPaidCents: coachAmount,
              isAthlete: false,
            });
          });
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
  if (claimed) {
    for (const cb of postCommitExtra) {
      try { await cb(); } catch (e) {
        log(`stripe: post-commit hook failed for ${event.id}: ${(e as Error).message}`, "stripe");
      }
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
  const subject = `[Aithos.Fit] Trainer billing — Day ${dayOffset} notice`;
  const body = `${msg}\n\nManage payment: ${process.env.PUBLIC_APP_URL || ""}/coach/billing`;

  if (contact.phone) {
    try {
      const { sendSms } = await import("./import-service");
      await sendSms(contact.phone, `[Aithos.Fit D${dayOffset}] ${msg}`);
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
            from: process.env.RESEND_FROM || "Aithos.Fit <billing@aithos.fit>",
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

// ===========================================================================
// Athlete-side billing (Free / Starter / Pro / Elite + Lifetime one-time)
// ===========================================================================

export function athletePriceIdFor(tier: AthleteTierId, interval: "month" | "year"): string | undefined {
  if (tier === "free" || tier === "lifetime") return undefined;
  // STRIPE_PRICE_ATHLETE_<TIER>_MONTHLY / _YEARLY
  const key = `STRIPE_PRICE_ATHLETE_${tier.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"}`;
  return process.env[key];
}

/**
 * Reverse-lookup: given a Stripe price id, return the (tier, interval) pair
 * it corresponds to. Used by webhook handlers to derive entitlements from
 * the authoritative Stripe subscription items rather than trusting the
 * metadata, which can go stale after a Billing Portal plan swap.
 */
export function athleteTierFromPriceId(priceId: string): { tier: AthleteTierId; interval: "month" | "year" } | null {
  const candidates: AthleteTierId[] = ["starter", "pro", "elite"];
  for (const tier of candidates) {
    if (process.env[`STRIPE_PRICE_ATHLETE_${tier.toUpperCase()}_MONTHLY`] === priceId) return { tier, interval: "month" };
    if (process.env[`STRIPE_PRICE_ATHLETE_${tier.toUpperCase()}_YEARLY`] === priceId) return { tier, interval: "year" };
  }
  return null;
}
export function athleteLifetimePriceId(): string | undefined {
  return process.env.STRIPE_PRICE_ATHLETE_LIFETIME;
}
export function athleteTierById(id: string) {
  return ATHLETE_TIERS.find(t => t.id === id);
}

/**
 * Create a Stripe Checkout session for an athlete upgrade. Lifetime is a
 * one-time `mode: payment` charge; everything else is a recurring
 * subscription. Returns `{ configured: false, message }` if Stripe / price
 * ids aren't wired so the UI can fall back to a "billing not yet enabled"
 * notice instead of crashing.
 */
export async function createAthleteCheckoutSession(
  userId: string,
  tierId: AthleteTierId,
  interval: "month" | "year",
  origin: string,
): Promise<CheckoutResult> {
  const tier = athleteTierById(tierId);
  if (!tier || tier.id === "free") return { configured: false, message: "Invalid tier" };

  const stripe = await getStripe();
  if (!stripe) {
    return {
      configured: false,
      message: "Stripe is not yet configured. Add STRIPE_SECRET_KEY and STRIPE_PRICE_ATHLETE_* secrets to enable athlete billing.",
    };
  }

  const isLifetime = tierId === "lifetime";
  const priceId = isLifetime ? athleteLifetimePriceId() : athletePriceIdFor(tierId, interval);
  if (!priceId) {
    return {
      configured: false,
      message: `Stripe price id missing for ${tierId} (${interval}). Set the STRIPE_PRICE_ATHLETE_* env var to enable this tier.`,
    };
  }

  try {
    const profile = await storage.getUserProfile(userId);
    // Existing subscription? Don't open a second checkout — that would create
    // a duplicate subscription and double-bill. Send the user through the
    // billing portal where they can swap plans (Stripe handles proration).
    // Lifetime is exempt because it's a one-time purchase that can be added
    // on top of an active subscription (it'll permanently grandfather them).
    if (
      !isLifetime
      && profile?.stripeSubscriptionId
      && profile.subscriptionStatus
      && ["active", "trialing", "past_due", "paused"].includes(profile.subscriptionStatus)
    ) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: profile.stripeCustomerId!,
        return_url: `${origin}/profile`,
      });
      return { configured: true, url: portal.url };
    }
    let customerId = profile?.stripeCustomerId || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({ metadata: { athleteUserId: userId } });
      // Re-read profile after the (slow) Stripe round-trip; if a concurrent
      // request beat us we keep their customer and let Stripe garbage-collect
      // the unused one (no successful charges = no risk).
      const fresh = await storage.getUserProfile(userId);
      if (fresh?.stripeCustomerId && fresh.stripeCustomerId !== customer.id) {
        customerId = fresh.stripeCustomerId;
      } else {
        customerId = customer.id;
        await storage.updateAthleteBilling(userId, { stripeCustomerId: customerId });
      }
    }

    // Affiliate referred-user discount: 20% off first 3 months for
    // subscription tiers (no discount on the one-time Lifetime price).
    let discounts: { coupon: string }[] | undefined;
    if (!isLifetime) {
      try {
        const aff = await import("./affiliate-service");
        const signup = await storage.getAttributedSignupByReferred(userId);
        if (signup) {
          const couponId = await aff.getReferredDiscountCouponId();
          if (couponId) discounts = [{ coupon: couponId }];
        }
      } catch (e) {
        log(`stripe: affiliate coupon lookup failed: ${(e as Error).message}`, "stripe");
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: isLifetime ? "payment" : "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/profile?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?billing=cancelled`,
      metadata: { athleteUserId: userId, athleteTier: tierId, billingInterval: interval },
      ...(discounts ? { discounts } : {}),
      ...(isLifetime
        ? { payment_intent_data: { metadata: { athleteUserId: userId, athleteTier: tierId } } }
        : { subscription_data: { metadata: { athleteUserId: userId, athleteTier: tierId, billingInterval: interval } } }),
    });
    return { configured: true, url: session.url || undefined };
  } catch (e: any) {
    log(`stripe: athlete checkout error: ${e.message}`, "stripe");
    return { configured: false, message: e.message };
  }
}

// ===========================================================================
// Task #419 — Commitment Contract Staking
// ===========================================================================

/**
 * Create a Stripe Checkout session for an athlete's commitment-contract
 * stake. Uses `mode: payment` with `payment_intent_data.capture_method =
 * "automatic"` so the funds are immediately captured (we hold them in the
 * platform balance until settlement). True escrow / pre-auth would need
 * Connect; the spec authorizes the upfront-charge fallback as long as the
 * athlete-facing terms make it explicit, which the wizard does.
 *
 * Stores the new contract row (status=pending_payment) and stamps the
 * checkout session id so the webhook can flip it to active.
 */
export async function createCommitmentContractCheckout(args: {
  userId: string;
  contractId: number;
  stakeCents: number;
  blockWeeks: number;
  targetPct: number;
  origin: string;
}): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) {
    return {
      configured: false,
      message: "Stripe is not configured. Add STRIPE_SECRET_KEY to enable commitment-contract staking.",
      reason: "not_configured",
    };
  }
  try {
    const profile = await storage.getUserProfile(args.userId);
    let customerId = profile?.stripeCustomerId || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({ metadata: { athleteUserId: args.userId } });
      const fresh = await storage.getUserProfile(args.userId);
      if (fresh?.stripeCustomerId && fresh.stripeCustomerId !== customer.id) {
        customerId = fresh.stripeCustomerId;
      } else {
        customerId = customer.id;
        await storage.updateAthleteBilling(args.userId, { stripeCustomerId: customerId });
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{
        price_data: {
          currency: "usd",
          product_data: {
            name: `Aithos.Fit Commitment Contract — ${args.blockWeeks}-week stake`,
            description: `Refunded in full if you hit ${args.targetPct}% adherence on workouts + macros over ${args.blockWeeks} weeks. Forfeited otherwise.`,
          },
          unit_amount: args.stakeCents,
        },
        quantity: 1,
      }],
      success_url: `${args.origin}/commitment-contract?status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${args.origin}/commitment-contract?status=cancelled`,
      metadata: {
        kind: "commitment_contract",
        athleteUserId: args.userId,
        contractId: String(args.contractId),
      },
      payment_intent_data: {
        metadata: {
          kind: "commitment_contract",
          athleteUserId: args.userId,
          contractId: String(args.contractId),
        },
        description: `Aithos.Fit Commitment Contract #${args.contractId} — ${args.blockWeeks}wk stake`,
      },
    });

    await storage.updateCommitmentContract(args.contractId, {
      stripeCheckoutSessionId: session.id,
    });

    return { configured: true, url: session.url || undefined, checkoutSessionId: session.id };
  } catch (e: any) {
    log(`stripe: commitment checkout error: ${e.message}`, "stripe");
    return { configured: false, message: e.message, reason: "stripe_error" };
  }
}

/**
 * Refund a commitment-contract stake. Called by the settlement scheduler
 * when adherence ≥ target. Returns { refundId: null } when Stripe isn't
 * configured or the contract has no captured payment intent (dev/test
 * paths) so the caller can still mark the contract succeeded with a note.
 */
/** One-time Checkout for an à-la-carte AI credit pack (shared/ai-metering.ts). */
export async function createAiCreditCheckout(args: {
  userId: string; packId: string; credits: number; priceCents: number; label: string; origin: string; returnPath?: string;
}): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) {
    return { configured: false, message: "Payments aren't set up on this server yet.", reason: "not_configured" } as CheckoutResult;
  }
  try {
    const profile = await storage.getUserProfile(args.userId);
    let customerId = profile?.stripeCustomerId || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({ metadata: { athleteUserId: args.userId } });
      customerId = customer.id;
      await storage.updateAthleteBilling(args.userId, { stripeCustomerId: customerId });
    }
    const back = args.returnPath && args.returnPath.startsWith("/") ? args.returnPath : "/settings";
    const sep = back.includes("?") ? "&" : "?";
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{
        price_data: {
          currency: "usd",
          product_data: {
            name: `Aithōs AI credits — ${args.label}`,
            description: "Extra AI coaching credits. Used only after your plan's daily or weekly allowance runs out. Never expire.",
          },
          unit_amount: args.priceCents,
        },
        quantity: 1,
      }],
      success_url: `${args.origin}${back}${sep}credits=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${args.origin}${back}${sep}credits=cancelled`,
      metadata: { kind: "ai_credits", athleteUserId: args.userId, packId: args.packId, credits: String(args.credits) },
      payment_intent_data: {
        metadata: { kind: "ai_credits", athleteUserId: args.userId, packId: args.packId, credits: String(args.credits) },
        description: `Aithōs AI credits — ${args.label}`,
      },
    });
    return { configured: true, url: session.url || undefined, checkoutSessionId: session.id } as CheckoutResult;
  } catch (e: any) {
    log(`stripe: ai credit checkout error: ${e.message}`, "stripe");
    return { configured: false, message: e.message, reason: "stripe_error" } as CheckoutResult;
  }
}

export async function refundCommitmentStake(contract: { id: number; stripePaymentIntentId: string | null; stakeCents: number }): Promise<{ refundId: string | null; message?: string }> {
  const stripe = await getStripe();
  if (!stripe) return { refundId: null, message: "Stripe not configured" };
  if (!contract.stripePaymentIntentId) return { refundId: null, message: "No payment intent on contract" };
  const refund = await stripe.refunds.create({
    payment_intent: contract.stripePaymentIntentId,
    metadata: { kind: "commitment_contract_refund", contractId: String(contract.id) },
  });
  return { refundId: refund.id };
}

/**
 * Fetch a Checkout Session by id. Returns null when Stripe isn't
 * configured. Used by the cancel race-fix and the post-checkout
 * reconciliation route — both of which must trust Stripe (not local
 * status) to decide whether the athlete has actually paid.
 */
export async function retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  const stripe = await getStripe();
  if (!stripe) return null;
  return stripe.checkout.sessions.retrieve(sessionId);
}

/**
 * Forward a forfeited stake to the coach's Stripe Connect account, if
 * one is on file (via the affiliates record — same Connect account a
 * coach uses for affiliate payouts). When the coach has no Connect
 * account, we leave the funds in the platform balance and return null
 * so the caller can record a manual-disbursement note. We never block
 * settlement on a missing Connect account — losing the loss-aversion
 * effect would be worse than a small ops backlog.
 */
export async function transferForfeitToCoach(args: {
  contractId: number;
  coachUserId: string;
  amountCents: number;
}): Promise<{ transferId: string | null; message?: string }> {
  const stripe = await getStripe();
  if (!stripe) return { transferId: null, message: "Stripe not configured" };
  const affiliate = await storage.getAffiliateByUserId(args.coachUserId);
  if (!affiliate?.stripeAccountId) {
    return { transferId: null, message: "Coach has no Stripe Connect account; manual disbursement required." };
  }
  const transfer = await stripe.transfers.create({
    amount: args.amountCents,
    currency: "usd",
    destination: affiliate.stripeAccountId,
    description: `Aithos.Fit commitment-contract forfeit #${args.contractId}`,
    metadata: {
      kind: "commitment_contract_forfeit",
      contractId: String(args.contractId),
      coachUserId: args.coachUserId,
    },
  });
  return { transferId: transfer.id };
}

/**
 * Cancel a contract that hasn't yet been paid for. If a checkout session
 * exists, expire it so the user can't complete payment after the cancel
 * action (Stripe will not charge an expired session). No-op when Stripe
 * isn't configured.
 */
export async function expireCommitmentCheckout(sessionId: string | null): Promise<void> {
  if (!sessionId) return;
  const stripe = await getStripe();
  if (!stripe) return;
  try {
    await stripe.checkout.sessions.expire(sessionId);
  } catch (e: any) {
    // Session may already be expired/completed — non-fatal.
    log(`stripe: expire commitment session ${sessionId} failed: ${e.message}`, "stripe");
  }
}
export async function createAthleteBillingPortalSession(userId: string, origin: string): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) return { configured: false, message: "Stripe not configured" };
  const profile = await storage.getUserProfile(userId);
  if (!profile?.stripeCustomerId) return { configured: false, message: "No active subscription" };
  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: profile.stripeCustomerId,
      return_url: `${origin}/profile`,
    });
    return { configured: true, url: portal.url };
  } catch (e: any) {
    return { configured: false, message: e.message };
  }
}

/**
 * Pause an athlete's active subscription via Stripe `pause_collection`. We
 * pause invoicing (not access) for `months` months, mirroring competitor
 * "snooze" UX. The local `subscriptionPausedUntil` column drives the UI
 * banner; the webhook keeps Stripe state authoritative.
 */
export async function pauseAthleteSubscription(userId: string, months: 1 | 2 | 3): Promise<{ ok: boolean; message?: string; pausedUntil?: Date }> {
  const stripe = await getStripe();
  const profile = await storage.getUserProfile(userId);
  const subId = profile?.stripeSubscriptionId;
  const pausedUntil = new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000);
  if (stripe && subId) {
    try {
      await stripe.subscriptions.update(subId, {
        pause_collection: { behavior: "void", resumes_at: Math.floor(pausedUntil.getTime() / 1000) },
      });
    } catch (e: any) {
      return { ok: false, message: e.message };
    }
  }
  await storage.updateAthleteBilling(userId, {
    subscriptionStatus: "paused",
    subscriptionPausedUntil: pausedUntil,
  });
  return { ok: true, pausedUntil };
}
export async function resumeAthleteSubscription(userId: string): Promise<{ ok: boolean; message?: string }> {
  const stripe = await getStripe();
  const profile = await storage.getUserProfile(userId);
  const subId = profile?.stripeSubscriptionId;
  if (stripe && subId) {
    try {
      // Passing `null` for `pause_collection` clears the pause and resumes
      // invoicing immediately. Stripe's TS types accept `Stripe.Emptyable`.
      await stripe.subscriptions.update(subId, { pause_collection: null });
    } catch (e: any) {
      return { ok: false, message: e.message };
    }
  }
  await storage.updateAthleteBilling(userId, {
    subscriptionStatus: profile?.stripeSubscriptionId ? "active" : "inactive",
    subscriptionPausedUntil: null,
  });
  return { ok: true };
}

/**
 * Apply a 50%-off-2-months retention coupon to an athlete subscription as
 * the last step of the cancel flow. If `STRIPE_RETENTION_COUPON` is set we
 * use that pre-created coupon (idempotent). Otherwise we create a one-shot
 * coupon on the fly so the flow still works in dev/test.
 */
export async function applyAthleteRetentionDiscount(userId: string): Promise<{ ok: boolean; message?: string }> {
  const stripe = await getStripe();
  const profile = await storage.getUserProfile(userId);
  if (!stripe || !profile?.stripeSubscriptionId) {
    return { ok: false, message: "No active subscription to discount" };
  }
  try {
    let couponId = process.env.STRIPE_RETENTION_COUPON;
    if (!couponId) {
      const c = await stripe.coupons.create({
        percent_off: 50, duration: "repeating", duration_in_months: 2,
        name: "Aithos.Fit 50% off — 2 months",
      });
      couponId = c.id;
    }
    // The modern Stripe API expects discounts as an array of {coupon} objects
    // on subscription update; this is the typed replacement for the legacy
    // top-level `coupon` field.
    await stripe.subscriptions.update(profile.stripeSubscriptionId, {
      discounts: [{ coupon: couponId }],
    });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, message: e.message };
  }
}

/**
 * Start a 14-day Pro trial without collecting a card. Local-only — we don't
 * create a Stripe subscription until the trial ends or the user upgrades.
 * Returns the new trial expiration so the UI can render a countdown.
 */
export async function startAthleteTrial(userId: string): Promise<{ ok: boolean; message?: string; trialEndsAt?: Date }> {
  const profile = await storage.getUserProfile(userId);
  // One trial per account — anyone with a prior trial / paid subscription
  // can't reset to claim another 14 days.
  if (profile?.trialEndsAt) return { ok: false, message: "Trial already used" };
  if (profile?.subscriptionTier && profile.subscriptionTier !== "free") {
    return { ok: false, message: "Already on a paid plan" };
  }
  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  await storage.updateAthleteBilling(userId, {
    subscriptionTier: "pro",
    subscriptionStatus: "trialing",
    trialEndsAt,
  });
  return { ok: true, trialEndsAt };
}

/**
 * Record a single AI Video Coach overage charge ($0.30) for an Elite or
 * Lifetime user who exceeded their daily cap. We add a one-off invoice item
 * to the customer; for Elite (subscription) it's swept onto the next monthly
 * invoice automatically, and for Lifetime users (no subscription) the item
 * accumulates on the customer for end-of-month manual invoicing.
 *
 * Throws on failure so the caller can short-circuit the analysis request
 * rather than silently giving away free inferences.
 */
export async function recordVideoCoachOverage(userId: string, customerId: string): Promise<void> {
  const stripe = await getStripe();
  if (!stripe) throw new Error("Stripe not configured for overage billing");
  await stripe.invoiceItems.create({
    customer: customerId,
    amount: VIDEO_COACH_OVERAGE_CENTS,
    currency: "usd",
    description: "AI Video Coach analysis (overage)",
    metadata: { athleteUserId: userId, kind: "video_coach_overage" },
  });
}

/**
 * Lazy-resolve the effective athlete tier. Called from the GET
 * /api/subscription handler so an expired trial or pause auto-downgrades on
 * the next request without needing a background job.
 */
export async function reconcileAthleteTier(userId: string): Promise<void> {
  const p = await storage.getUserProfile(userId);
  if (!p) return;
  const now = Date.now();
  // Trial expired with no Stripe sub → drop to free.
  if (p.subscriptionStatus === "trialing" && p.trialEndsAt && p.trialEndsAt.getTime() < now && !p.stripeSubscriptionId) {
    await storage.updateAthleteBilling(userId, {
      subscriptionTier: "free",
      subscriptionStatus: "inactive",
    });
    return;
  }
  // Pause window elapsed: do NOT auto-flip to active locally — the
  // subscription may have been canceled mid-pause. We just clear the local
  // `subscriptionPausedUntil` marker and wait for Stripe's resume webhook
  // (customer.subscription.updated) to set the authoritative status.
  if (p.subscriptionStatus === "paused" && p.subscriptionPausedUntil && p.subscriptionPausedUntil.getTime() < now) {
    await storage.updateAthleteBilling(userId, {
      subscriptionPausedUntil: null,
    });
  }
}

// Internal: apply athlete subscription/payment events inside the same
// idempotent transaction wrapper used by `applyStripeEvent` for coaches.
async function updateAthleteBillingTx(tx: Tx, userId: string, data: Partial<{
  subscriptionTier: string;
  subscriptionStatus: string;
  billingInterval: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
  subscriptionPausedUntil: Date | null;
}>): Promise<void> {
  const [existing] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  if (existing) {
    await tx.update(userProfiles).set({ ...data, updatedAt: new Date() }).where(eq(userProfiles.id, existing.id));
    return;
  }
  await tx.insert(userProfiles).values({ userId, ...data });
}

async function lookupAthleteIdByCustomerTx(tx: Tx, customerId: string): Promise<string | null> {
  const [row] = await tx.select().from(userProfiles).where(eq(userProfiles.stripeCustomerId, customerId)).limit(1);
  return row?.userId || null;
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


// ── White-label coach apps: Stripe Connect ───────────────────────────────────
// Athletes subscribe to a coach's plan. The charge is made on behalf of the
// coach's Express account (they're the merchant athletes see) and Aithōs
// keeps an application fee percentage fixed when the plan's price was set.
// Metadata deliberately avoids the `athleteUserId`/`coachUserId` keys the
// Aithōs billing handlers above route on.

export async function createCoachAppConnectLink(opts: {
  coachUserId: string; email: string | null; accountId: string | null; returnUrl: string; refreshUrl: string;
}): Promise<{ url: string; accountId: string } | { error: string }> {
  const stripe = await getStripe();
  if (!stripe) return { error: "Payments aren't configured yet." };
  try {
    let accountId = opts.accountId;
    if (!accountId) {
      const acct = await stripe.accounts.create({
        type: "express",
        email: opts.email || undefined,
        capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
        metadata: { kind: "coach_app", appCoachId: opts.coachUserId },
      });
      accountId = acct.id;
    }
    const link = await stripe.accountLinks.create({
      account: accountId, refresh_url: opts.refreshUrl, return_url: opts.returnUrl, type: "account_onboarding",
    });
    return { url: link.url, accountId };
  } catch (e: any) {
    return { error: e.message || "Couldn't start payout setup." };
  }
}

export async function retrieveConnectStatus(accountId: string): Promise<{ chargesEnabled: boolean; detailsSubmitted: boolean } | null> {
  const stripe = await getStripe();
  if (!stripe) return null;
  try {
    const a = await stripe.accounts.retrieve(accountId);
    return { chargesEnabled: !!a.charges_enabled, detailsSubmitted: !!a.details_submitted };
  } catch {
    return null;
  }
}

export async function createConnectDashboardLink(accountId: string): Promise<string | null> {
  const stripe = await getStripe();
  if (!stripe) return null;
  try { return (await stripe.accounts.createLoginLink(accountId)).url; } catch { return null; }
}

/** Create (or reuse the product and add) a price for a coach plan. Prices are immutable in Stripe. */
export async function createCoachAppPrice(opts: {
  coachUserId: string; appName: string; planName: string; priceCents: number; interval: "month" | "year"; productId: string | null;
}): Promise<{ productId: string; priceId: string } | null> {
  const stripe = await getStripe();
  if (!stripe) return null;
  let productId = opts.productId;
  if (!productId) {
    const prod = await stripe.products.create({
      name: `${opts.appName} — ${opts.planName}`,
      metadata: { kind: "coach_app", appCoachId: opts.coachUserId },
    });
    productId = prod.id;
  } else {
    await stripe.products.update(productId, { name: `${opts.appName} — ${opts.planName}` }).catch(() => {});
  }
  const price = await stripe.prices.create({
    product: productId, currency: "usd", unit_amount: opts.priceCents, recurring: { interval: opts.interval },
    metadata: { kind: "coach_app", appCoachId: opts.coachUserId },
  });
  return { productId, priceId: price.id };
}

export async function archiveStripePrice(priceId: string | null): Promise<void> {
  if (!priceId) return;
  const stripe = await getStripe();
  if (!stripe) return;
  await stripe.prices.update(priceId, { active: false }).catch(() => {});
}

export async function createCoachAppCheckout(opts: {
  athleteUserId: string; email: string | null; coachUserId: string; planId: number; priceId: string;
  destinationAccountId: string; feePercent: number; customerId: string | null; successUrl: string; cancelUrl: string;
}): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) return { configured: false, message: "Payments aren't configured yet." };
  try {
    const meta = { kind: "coach_app", appCoachId: opts.coachUserId, appAthleteId: opts.athleteUserId, planId: String(opts.planId) };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: opts.priceId, quantity: 1 }],
      ...(opts.customerId ? { customer: opts.customerId } : { customer_email: opts.email || undefined }),
      success_url: opts.successUrl,
      cancel_url: opts.cancelUrl,
      allow_promotion_codes: true,
      metadata: meta,
      subscription_data: {
        application_fee_percent: opts.feePercent,
        on_behalf_of: opts.destinationAccountId,
        transfer_data: { destination: opts.destinationAccountId },
        metadata: meta,
      },
    });
    return { url: session.url ?? undefined, checkoutSessionId: session.id, configured: true };
  } catch (e: any) {
    return { configured: true, message: e.message };
  }
}

export async function createCoachAppPortal(customerId: string, returnUrl: string): Promise<string | null> {
  const stripe = await getStripe();
  if (!stripe) return null;
  try { return (await stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl })).url; } catch { return null; }
}

async function applyCoachAppSubscriptionTx(tx: Tx, sub: Stripe.Subscription, deleted: boolean): Promise<void> {
  const coachUserId = sub.metadata?.appCoachId;
  const athleteUserId = sub.metadata?.appAthleteId;
  const planId = parseInt(sub.metadata?.planId ?? "", 10);
  if (!coachUserId || !athleteUserId || !Number.isFinite(planId)) return;
  const status = deleted ? "canceled" : sub.status;
  const periodEnd = (sub as any).current_period_end ?? (sub as any).items?.data?.[0]?.current_period_end;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
  await tx.insert(coachAppSubscriptions).values({
    coachUserId, athleteUserId, planId, stripeSubscriptionId: sub.id, stripeCustomerId: customerId, status,
    currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
  }).onConflictDoUpdate({
    target: coachAppSubscriptions.stripeSubscriptionId,
    set: { status, planId, currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null, updatedAt: new Date() },
  });

  const [plan] = await tx.select().from(coachAppPlans).where(eq(coachAppPlans.id, planId)).limit(1);
  const [profile] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, athleteUserId)).limit(1);
  // If the athlete has another live plan with this coach, its access stands.
  const others = await tx.select().from(coachAppSubscriptions).where(and(
    eq(coachAppSubscriptions.athleteUserId, athleteUserId),
    sql`${coachAppSubscriptions.stripeSubscriptionId} <> ${sub.id}`,
    sql`${coachAppSubscriptions.status} in ('active','trialing','past_due')`,
  ));
  if (!deleted || others.length === 0) {
    const next = tierAfterCoachPlanChange({
      currentTier: profile?.subscriptionTier,
      hasOwnAithosSubscription: !!profile?.stripeSubscriptionId,
      planLevel: ((plan?.accessLevel as AccessLevel) ?? "pro"),
      status,
    });
    if (next) {
      await updateAthleteBillingTx(tx, athleteUserId, {
        subscriptionTier: next,
        subscriptionStatus: next === "free" ? "canceled" : "active",
      });
    }
  }
  // Paying for a coach's plan puts the athlete on their roster.
  if (!deleted && ["active", "trialing"].includes(status)) {
    const { storage: st } = await import("./storage");
    const rel = await st.getClientCoach(athleteUserId).catch(() => undefined);
    if (!rel) await st.addCoachClient({ coachUserId, clientUserId: athleteUserId } as any).catch(() => {});
  }
}


// ── Train With creator channels ────────────────────────────────────────────
// Fans pay a creator's monthly add-on. The charge is made on behalf of the
// creator's Express account; Aithōs keeps PLATFORM_FEE_PERCENT as the
// application fee (shared/train-with.ts). Metadata kind "creator_follow".

export async function createCreatorConnectLink(opts: {
  creatorUserId: string; email: string | null; accountId: string | null; returnUrl: string; refreshUrl: string;
}): Promise<{ url: string; accountId: string } | { error: string }> {
  const stripe = await getStripe();
  if (!stripe) return { error: "Payments aren't configured yet." };
  try {
    let accountId = opts.accountId;
    if (!accountId) {
      const acct = await stripe.accounts.create({
        type: "express",
        email: opts.email || undefined,
        capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
        metadata: { kind: "creator", creatorUserId: opts.creatorUserId },
      });
      accountId = acct.id;
    }
    const link = await stripe.accountLinks.create({
      account: accountId, refresh_url: opts.refreshUrl, return_url: opts.returnUrl, type: "account_onboarding",
    });
    return { url: link.url, accountId };
  } catch (e: any) {
    return { error: e.message || "Couldn't start payout setup." };
  }
}

export async function createCreatorPrice(opts: {
  creatorId: number; channelName: string; priceCents: number; productId: string | null;
}): Promise<{ productId: string; priceId: string } | null> {
  const stripe = await getStripe();
  if (!stripe) return null;
  let productId = opts.productId;
  const name = `Train with ${opts.channelName}`;
  if (!productId) {
    productId = (await stripe.products.create({ name, metadata: { kind: "creator_follow", creatorId: String(opts.creatorId) } })).id;
  } else {
    await stripe.products.update(productId, { name }).catch(() => {});
  }
  const price = await stripe.prices.create({
    product: productId, currency: "usd", unit_amount: opts.priceCents, recurring: { interval: "month" },
    metadata: { kind: "creator_follow", creatorId: String(opts.creatorId) },
  });
  return { productId, priceId: price.id };
}

export async function createCreatorCheckout(opts: {
  followerUserId: string; email: string | null; creatorId: number; priceId: string;
  destinationAccountId: string; feePercent: number; successUrl: string; cancelUrl: string;
}): Promise<CheckoutResult> {
  const stripe = await getStripe();
  if (!stripe) return { configured: false, message: "Payments aren't configured yet." };
  try {
    const meta = { kind: "creator_follow", creatorId: String(opts.creatorId), followerUserId: opts.followerUserId };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: opts.priceId, quantity: 1 }],
      customer_email: opts.email || undefined,
      success_url: opts.successUrl,
      cancel_url: opts.cancelUrl,
      metadata: meta,
      subscription_data: {
        application_fee_percent: opts.feePercent,
        on_behalf_of: opts.destinationAccountId,
        transfer_data: { destination: opts.destinationAccountId },
        metadata: meta,
      },
    });
    return { url: session.url ?? undefined, checkoutSessionId: session.id, configured: true };
  } catch (e: any) {
    return { configured: true, message: e.message };
  }
}

/**
 * Stops a subscription renewing; access runs to the end of what's paid.
 * False only when Stripe still has it renewing: one that already ended, or
 * that Stripe has never heard of, counts as stopped.
 */
export async function stopSubscriptionRenewal(subscriptionId: string): Promise<boolean> {
  const stripe = await getStripe();
  if (!stripe) return false;
  try {
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    if (sub.status === "canceled" || sub.status === "incomplete_expired" || sub.cancel_at_period_end) return true;
    await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
    return true;
  } catch (e: any) {
    if (e?.code === "resource_missing") return true;
    log(`stripe: could not stop ${subscriptionId}: ${e.message}`, "stripe");
    return false;
  }
}

/** Stops renewal; access continues to the end of the paid month. */
export async function cancelCreatorSubscription(subscriptionId: string): Promise<boolean> {
  const stripe = await getStripe();
  if (!stripe) return false;
  try { await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true }); return true; } catch { return false; }
}

async function applyCreatorFollowTx(tx: Tx, sub: Stripe.Subscription, deleted: boolean): Promise<void> {
  const creatorId = parseInt(sub.metadata?.creatorId ?? "", 10);
  const followerUserId = sub.metadata?.followerUserId;
  if (!Number.isFinite(creatorId) || !followerUserId) return;
  const status = deleted ? "canceled" : sub.status;
  const periodEnd = (sub as any).current_period_end ?? (sub as any).items?.data?.[0]?.current_period_end;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
  await tx.insert(creatorFollows).values({
    creatorId, followerUserId, status, stripeSubscriptionId: sub.id, stripeCustomerId: customerId,
    currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
  }).onConflictDoUpdate({
    target: [creatorFollows.creatorId, creatorFollows.followerUserId],
    set: {
      status, stripeSubscriptionId: sub.id, stripeCustomerId: customerId,
      currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null, updatedAt: new Date(),
    },
  });
}
