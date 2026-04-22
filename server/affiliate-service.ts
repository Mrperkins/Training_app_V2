import { storage } from "./storage";
import { db } from "./db";
import { log } from "./index";
import { eq, and, lte, isNull, sql, desc, gte, inArray } from "drizzle-orm";
import {
  affiliates,
  attributedSignups,
  commissionEvents,
  affiliatePayouts,
  pendingAttributions,
  referralClicks,
  userProfiles,
  coachProfiles,
  AFFILIATE_TIERS,
  AFFILIATE_COOKIE_DAYS,
  AFFILIATE_CLAWBACK_DAYS,
  AFFILIATE_RECURRING_MONTHS,
  AFFILIATE_COACH_LIFETIME_PCT,
  AFFILIATE_SUBAFFILIATE_PCT,
  AFFILIATE_LIFETIME_BONUS_CENTS,
  AFFILIATE_TRIAL_BONUS_CENTS,
  AFFILIATE_REFERRED_DISCOUNT_PCT,
  AFFILIATE_REFERRED_DURATION_MONTHS,
  AFFILIATE_PAYOUT_MIN_CENTS,
  type Affiliate,
  type AffiliateTierId,
  type CommissionEvent,
  COACH_TIERS,
} from "@shared/schema";
import crypto from "crypto";
import type Stripe from "stripe";

let stripeSingleton: Stripe | null = null;
let stripeInitTried = false;
async function getStripe(): Promise<Stripe | null> {
  if (stripeSingleton) return stripeSingleton;
  if (stripeInitTried) return null;
  stripeInitTried = true;
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const StripeCtor = (await import("stripe")).default;
    stripeSingleton = new StripeCtor(process.env.STRIPE_SECRET_KEY);
    return stripeSingleton;
  } catch {
    return null;
  }
}

// ── Code generation ───────────────────────────────────────────────────────────
// Friendly human codes like VOLT-MIKE / VOLT-MIKE2. Falls back to a random
// suffix if the user has no name.
function slugify(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
}

async function generateUniqueCode(seed: string): Promise<string> {
  const base = slugify(seed) || "USER";
  for (let i = 0; i < 10; i++) {
    const suffix = i === 0 ? "" : String(i + 1);
    const candidate = `VOLT-${base}${suffix}`.slice(0, 24);
    const [existing] = await db.select().from(affiliates).where(eq(affiliates.code, candidate)).limit(1);
    if (!existing) return candidate;
  }
  // Final fallback — random hex suffix.
  return `VOLT-${base}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

// ── Auto-enroll on first paid subscription ────────────────────────────────────
// Idempotent: safe to call from multiple webhook branches.
export async function ensureAffiliate(opts: {
  userId: string;
  displayName?: string | null;
  isCoach?: boolean;
}): Promise<Affiliate> {
  const existing = await storage.getAffiliateByUserId(opts.userId);
  if (existing) {
    // Keep `isCoach` flag fresh so a user who upgrades to coach gets the
    // coach-lifetime override on subsequent referrals.
    if (opts.isCoach && !existing.isCoach) {
      const [updated] = await db.update(affiliates).set({ isCoach: true, updatedAt: new Date() }).where(eq(affiliates.id, existing.id)).returning();
      return updated;
    }
    return existing;
  }
  const code = await generateUniqueCode(opts.displayName || opts.userId);
  // Wire the sub-affiliate relationship: if this user was attributed to a
  // referrer, that referrer becomes their `referredByAffiliateId` so 5%
  // overrides flow upstream automatically.
  const signup = await storage.getAttributedSignupByReferred(opts.userId);
  return storage.createAffiliate({
    userId: opts.userId,
    code,
    tier: "bronze",
    status: "active",
    isCoach: !!opts.isCoach,
    referredByAffiliateId: signup?.affiliateId ?? null,
  });
}

// Admin: flip status (active ↔ disabled). Disabled affiliates can't earn new
// commissions and are hidden from the recruiter override chain.
export async function setAffiliateStatus(affiliateId: number, status: "active" | "disabled"): Promise<Affiliate | null> {
  const [updated] = await db.update(affiliates).set({ status, updatedAt: new Date() }).where(eq(affiliates.id, affiliateId)).returning();
  return updated || null;
}

// Admin: write a manual commission ledger entry — positive (bonus) or
// negative (correction). Status defaults to `pending` so the next sweep
// includes it; pass `paid` to write a paid-out adjustment after-the-fact.
export async function recordManualAdjustment(opts: {
  affiliateId: number;
  amountCents: number;
  note: string;
  status?: "pending" | "paid";
}): Promise<CommissionEvent | null> {
  if (!opts.amountCents) return null;
  const [row] = await db.insert(commissionEvents).values({
    affiliateId: opts.affiliateId,
    kind: "adjustment",
    amountCents: opts.amountCents,
    basisCents: 0,
    ratePct: 0,
    sourceInvoiceId: `manual:${opts.affiliateId}:${Date.now()}`,
    payableAt: new Date(),
    status: opts.status || "pending",
    note: opts.note.slice(0, 500),
  }).returning();
  await refreshAffiliateAggregates(opts.affiliateId);
  return row || null;
}

// Admin: payout export — flat list of every payout with the affiliate code
// and total. Used to drive the "Export CSV" button in the admin panel.
export async function exportPayoutReport(): Promise<Array<{
  payoutId: number;
  affiliateCode: string;
  userId: string;
  amountCents: number;
  status: string;
  periodStart: string;
  periodEnd: string;
  paidAt: string | null;
  stripeTransferId: string | null;
}>> {
  const rows = await db
    .select({
      payoutId: affiliatePayouts.id,
      affiliateCode: affiliates.code,
      userId: affiliates.userId,
      amountCents: affiliatePayouts.amountCents,
      status: affiliatePayouts.status,
      periodStart: affiliatePayouts.periodStart,
      periodEnd: affiliatePayouts.periodEnd,
      paidAt: affiliatePayouts.paidAt,
      stripeTransferId: affiliatePayouts.stripeTransferId,
    })
    .from(affiliatePayouts)
    .leftJoin(affiliates, eq(affiliates.id, affiliatePayouts.affiliateId))
    .orderBy(desc(affiliatePayouts.createdAt))
    .limit(2000);
  return rows.map(r => ({
    ...r,
    periodStart: r.periodStart.toISOString(),
    periodEnd: r.periodEnd.toISOString(),
    paidAt: r.paidAt?.toISOString() || null,
    affiliateCode: r.affiliateCode || "?",
    userId: r.userId || "?",
  }));
}

// ── Attribution ───────────────────────────────────────────────────────────────
export async function recordReferralClick(opts: {
  code: string;
  ipHash?: string;
  userAgent?: string;
  landingPath?: string;
  referer?: string;
}): Promise<{ affiliate: Affiliate | null }> {
  const affiliate = await storage.getAffiliateByCode(opts.code);
  await db.insert(referralClicks).values({
    code: opts.code,
    affiliateId: affiliate?.id || null,
    ipHash: opts.ipHash,
    userAgent: opts.userAgent,
    landingPath: opts.landingPath,
    referer: opts.referer,
  });
  return { affiliate: affiliate || null };
}

export async function setPendingAttribution(sessionId: string, code: string): Promise<void> {
  const affiliate = await storage.getAffiliateByCode(code);
  if (!affiliate || affiliate.status !== "active") return;
  const expiresAt = new Date(Date.now() + AFFILIATE_COOKIE_DAYS * 24 * 60 * 60 * 1000);
  await db
    .insert(pendingAttributions)
    .values({ sessionId, affiliateId: affiliate.id, code: affiliate.code, expiresAt })
    .onConflictDoUpdate({
      target: pendingAttributions.sessionId,
      set: { affiliateId: affiliate.id, code: affiliate.code, expiresAt },
    });
}

/**
 * Resolve pending attribution → attributedSignup. Called on every authed
 * request (cheap path: short-circuits if user already has attribution or has
 * no pending session). Returns the attribution row if newly resolved.
 */
export async function resolvePendingAttribution(opts: {
  userId: string;
  sessionId: string | null;
}): Promise<void> {
  if (!opts.sessionId) return;
  // Already attributed? Done.
  const existing = await storage.getAttributedSignupByReferred(opts.userId);
  if (existing) return;
  const [pending] = await db
    .select()
    .from(pendingAttributions)
    .where(eq(pendingAttributions.sessionId, opts.sessionId))
    .limit(1);
  if (!pending) return;
  if (pending.expiresAt < new Date()) {
    await db.delete(pendingAttributions).where(eq(pendingAttributions.id, pending.id));
    return;
  }
  // Don't self-attribute (can't refer yourself).
  const [refAffiliate] = await db.select().from(affiliates).where(eq(affiliates.id, pending.affiliateId)).limit(1);
  if (!refAffiliate || refAffiliate.userId === opts.userId) {
    await db.delete(pendingAttributions).where(eq(pendingAttributions.id, pending.id));
    return;
  }
  await db
    .insert(attributedSignups)
    .values({
      affiliateId: pending.affiliateId,
      referredUserId: opts.userId,
      sourceCode: pending.code,
      active: true,
    })
    .onConflictDoNothing({ target: attributedSignups.referredUserId });
  await db.delete(pendingAttributions).where(eq(pendingAttributions.id, pending.id));
  await refreshAffiliateAggregates(pending.affiliateId);
}

// Direct attribution for the case where the affiliate code is provided
// explicitly at checkout (no cookie path). Same idempotency rules.
export async function attributeUserToCode(opts: { userId: string; code: string }): Promise<void> {
  const existing = await storage.getAttributedSignupByReferred(opts.userId);
  if (existing) return;
  const affiliate = await storage.getAffiliateByCode(opts.code);
  if (!affiliate || affiliate.status !== "active" || affiliate.userId === opts.userId) return;
  await db
    .insert(attributedSignups)
    .values({
      affiliateId: affiliate.id,
      referredUserId: opts.userId,
      sourceCode: affiliate.code,
      active: true,
    })
    .onConflictDoNothing({ target: attributedSignups.referredUserId });
  await refreshAffiliateAggregates(affiliate.id);
}

// ── Stripe coupon for the referred-user discount ──────────────────────────────
// 20% off first 3 months. Cached by id so we only create-or-fetch once per
// process. Operators can pre-create the coupon in Stripe and set
// STRIPE_COUPON_AFFILIATE to skip the on-the-fly create.
let cachedCouponId: string | null = null;
export async function getReferredDiscountCouponId(): Promise<string | null> {
  if (cachedCouponId) return cachedCouponId;
  const env = process.env.STRIPE_COUPON_AFFILIATE;
  if (env) {
    cachedCouponId = env;
    return env;
  }
  const stripe = await getStripe();
  if (!stripe) return null;
  try {
    const c = await stripe.coupons.create({
      percent_off: AFFILIATE_REFERRED_DISCOUNT_PCT,
      duration: "repeating",
      duration_in_months: AFFILIATE_REFERRED_DURATION_MONTHS,
      name: `VOLT Affiliate — ${AFFILIATE_REFERRED_DISCOUNT_PCT}% off ${AFFILIATE_REFERRED_DURATION_MONTHS} months`,
    });
    cachedCouponId = c.id;
    return c.id;
  } catch (e) {
    log(`affiliate: coupon create failed: ${(e as Error).message}`, "affiliate");
    return null;
  }
}

// ── Commission engine ─────────────────────────────────────────────────────────
function rateForAffiliate(a: Affiliate): number {
  const tier = AFFILIATE_TIERS.find(t => t.id === a.tier as AffiliateTierId) || AFFILIATE_TIERS[0];
  return tier.ratePct;
}

function tierForCount(count: number, vetted: boolean): AffiliateTierId {
  if (vetted) return "platinum";
  let pick: AffiliateTierId = "bronze";
  for (const t of AFFILIATE_TIERS) {
    if (count >= t.minReferrals) pick = t.id as AffiliateTierId;
  }
  return pick;
}

/**
 * Auto-promote affiliate tier from active referral count + recompute cached
 * aggregates (pendingCents / paidCents / totalEarningsCents /
 * activeReferralCount). Run after every commission write + payout sweep.
 */
export async function refreshAffiliateAggregates(affiliateId: number): Promise<void> {
  const [a] = await db.select().from(affiliates).where(eq(affiliates.id, affiliateId)).limit(1);
  if (!a) return;
  // Active = referred user currently has a paid subscription. We derive
  // this from billing state (athlete subscriptionStatus or coach
  // billingStatus = 'active' or 'trialing') rather than the durable
  // attributed_signups.active flag, so tier promotion correctly tracks
  // *currently subscribed* referrals — not lifetime-attributed ones.
  // Attribution itself remains durable (so re-subscriptions still earn
  // commissions); this query only governs the activeReferralCount metric
  // and tier auto-promotion.
  const [{ count: activeCount }] = await db.execute<{ count: number }>(sql`
    SELECT COUNT(DISTINCT s.referred_user_id)::int AS count
    FROM ${attributedSignups} s
    LEFT JOIN ${userProfiles} up ON up.user_id = s.referred_user_id
    LEFT JOIN ${coachProfiles} cp ON cp.user_id = s.referred_user_id
    WHERE s.affiliate_id = ${affiliateId}
      AND (
        up.subscription_status IN ('active', 'trialing')
        OR cp.billing_status IN ('active', 'trialing')
      )
  `).then((r: any) => (r.rows ?? r));
  const [{ pending, paid, total }] = await db
    .select({
      pending: sql<number>`coalesce(sum(case when status = 'pending' then amount_cents else 0 end), 0)::int`,
      paid: sql<number>`coalesce(sum(case when status = 'paid' then amount_cents else 0 end), 0)::int`,
      total: sql<number>`coalesce(sum(case when status in ('pending', 'paid') then amount_cents else 0 end), 0)::int`,
    })
    .from(commissionEvents)
    .where(eq(commissionEvents.affiliateId, affiliateId));
  const newTier = tierForCount(activeCount, a.vetted);
  await db
    .update(affiliates)
    .set({
      tier: newTier,
      activeReferralCount: activeCount,
      pendingCents: pending,
      paidCents: paid,
      totalEarningsCents: total,
      updatedAt: new Date(),
    })
    .where(eq(affiliates.id, affiliateId));
}

interface SubscriptionPaymentEvent {
  invoiceId: string;
  customerId: string | null;
  referredUserId: string;
  amountPaidCents: number;
  isAthlete: boolean;
}

/**
 * Record commissions for a successful subscription invoice. Idempotent via
 * `(source_invoice_id, kind)` unique constraint. Returns true if at least one
 * commission was newly written.
 */
export async function recordSubscriptionCommission(ev: SubscriptionPaymentEvent): Promise<boolean> {
  const signup = await storage.getAttributedSignupByReferred(ev.referredUserId);
  // Attribution is durable: a prior cancellation/clawback does not block
  // future commissions if the referred user resubscribes. We only require
  // the signup row exists.
  if (!signup) return false;
  const affiliate = await storage.getAffiliateById(signup.affiliateId);
  if (!affiliate || affiliate.status !== "active") return false;
  if (ev.amountPaidCents <= 0) return false;

  // Determine month index (1-based) since first paid event. The 12-month
  // recurring window applies only to non-coach affiliates; Studio+ coaches
  // earning on athlete refs are LIFETIME (no cap) at 25%.
  const firstPaidAt = signup.firstPaidAt ?? new Date();
  if (!signup.firstPaidAt) {
    await storage.markAttributedSignupFirstPaid(signup.id, firstPaidAt);
  }
  const monthIndex = Math.max(
    1,
    Math.floor((Date.now() - firstPaidAt.getTime()) / (30 * 24 * 60 * 60 * 1000)) + 1,
  );

  // Coach-on-athlete lifetime override eligibility:
  // - referrer is a coach
  // - referred user is on athlete subscription (not a coach plan)
  // - coach is on Studio or higher
  const coachLifetimeEligible = affiliate.isCoach
    && ev.isAthlete
    && (await coachIsStudioPlus(affiliate.userId));

  let ratePct: number;
  if (coachLifetimeEligible) {
    ratePct = AFFILIATE_COACH_LIFETIME_PCT;
  } else if (monthIndex > AFFILIATE_RECURRING_MONTHS) {
    return false; // standard 12-month window expired
  } else {
    ratePct = rateForAffiliate(affiliate);
  }

  const amountCents = Math.floor((ev.amountPaidCents * ratePct) / 100);
  if (amountCents <= 0) return false;

  const payableAt = new Date(Date.now() + AFFILIATE_CLAWBACK_DAYS * 24 * 60 * 60 * 1000);
  const inserted = await db
    .insert(commissionEvents)
    .values({
      affiliateId: affiliate.id,
      attributedSignupId: signup.id,
      kind: "recurring",
      amountCents,
      basisCents: ev.amountPaidCents,
      ratePct,
      monthIndex,
      sourceInvoiceId: ev.invoiceId,
      sourceCustomerId: ev.customerId,
      payableAt,
      status: "pending",
      note: coachLifetimeEligible ? "coach lifetime override" : null,
    })
    .onConflictDoNothing({ target: [commissionEvents.sourceInvoiceId, commissionEvents.kind] })
    .returning();
  if (inserted.length === 0) return false;

  await writeSubAffiliateOverride({
    childAffiliate: affiliate,
    signupId: signup.id,
    parentCommissionId: inserted[0].id,
    basisCents: amountCents,
    sourceInvoiceId: ev.invoiceId,
    sourceCustomerId: ev.customerId,
    monthIndex,
    payableAt,
  });

  await refreshAffiliateAggregates(affiliate.id);
  return true;
}

/**
 * Write a 5% sub-affiliate override row when the commission earner was
 * themselves recruited by another affiliate. Idempotent on
 * (sourceInvoiceId, kind=override). Used by recurring commissions, the
 * one-time lifetime bonus, and the trial-conversion bonus so all three
 * kinds correctly cascade up the recruiter chain.
 */
async function writeSubAffiliateOverride(opts: {
  childAffiliate: Affiliate;
  signupId: number;
  parentCommissionId: number;
  basisCents: number;
  sourceInvoiceId: string;
  sourceCustomerId: string | null;
  monthIndex?: number | null;
  payableAt: Date;
}): Promise<void> {
  const { childAffiliate } = opts;
  if (!childAffiliate.referredByAffiliateId) return;
  const [parent] = await db
    .select()
    .from(affiliates)
    .where(eq(affiliates.id, childAffiliate.referredByAffiliateId))
    .limit(1);
  if (!parent || parent.status !== "active") return;
  const overrideCents = Math.floor((opts.basisCents * AFFILIATE_SUBAFFILIATE_PCT) / 100);
  if (overrideCents <= 0) return;
  await db
    .insert(commissionEvents)
    .values({
      affiliateId: parent.id,
      attributedSignupId: opts.signupId,
      kind: "override",
      amountCents: overrideCents,
      basisCents: opts.basisCents,
      ratePct: AFFILIATE_SUBAFFILIATE_PCT,
      monthIndex: opts.monthIndex ?? null,
      sourceInvoiceId: opts.sourceInvoiceId,
      sourceCustomerId: opts.sourceCustomerId,
      parentCommissionId: opts.parentCommissionId,
      payableAt: opts.payableAt,
      status: "pending",
      note: "sub-affiliate override",
    })
    .onConflictDoNothing({ target: [commissionEvents.sourceInvoiceId, commissionEvents.kind] });
  await refreshAffiliateAggregates(parent.id);
}

/**
 * One-time $40 commission for a Lifetime Pass referral. Called from the
 * checkout.session.completed branch. Idempotent on the session id.
 */
export async function recordLifetimeBonus(opts: {
  referredUserId: string;
  sessionId: string;
  customerId: string | null;
}): Promise<void> {
  const signup = await storage.getAttributedSignupByReferred(opts.referredUserId);
  if (!signup) return;
  const affiliate = await storage.getAffiliateById(signup.affiliateId);
  if (!affiliate || affiliate.status !== "active") return;
  const payableAt = new Date(Date.now() + AFFILIATE_CLAWBACK_DAYS * 24 * 60 * 60 * 1000);
  const inserted = await db
    .insert(commissionEvents)
    .values({
      affiliateId: affiliate.id,
      attributedSignupId: signup.id,
      kind: "lifetime",
      amountCents: AFFILIATE_LIFETIME_BONUS_CENTS,
      basisCents: 0,
      ratePct: 0,
      sourceInvoiceId: opts.sessionId,
      sourceCustomerId: opts.customerId,
      payableAt,
      status: "pending",
      note: "$40 Lifetime Pass referral bonus",
    })
    .onConflictDoNothing({ target: [commissionEvents.sourceInvoiceId, commissionEvents.kind] })
    .returning();
  if (inserted.length === 0) return;
  if (!signup.firstPaidAt) await storage.markAttributedSignupFirstPaid(signup.id, new Date());
  await writeSubAffiliateOverride({
    childAffiliate: affiliate,
    signupId: signup.id,
    parentCommissionId: inserted[0].id,
    basisCents: AFFILIATE_LIFETIME_BONUS_CENTS,
    sourceInvoiceId: opts.sessionId,
    sourceCustomerId: opts.customerId,
    payableAt,
  });
  await refreshAffiliateAggregates(affiliate.id);
}

/**
 * One-time $10 bonus when a referred trial converts to paid. Anchored on the
 * attributed_signups row so it only ever fires once per signup.
 */
export async function recordTrialConversionBonus(referredUserId: string, invoiceId: string): Promise<void> {
  const signup = await storage.getAttributedSignupByReferred(referredUserId);
  if (!signup || signup.trialBonusPaidAt) return;
  const affiliate = await storage.getAffiliateById(signup.affiliateId);
  if (!affiliate || affiliate.status !== "active") return;
  const payableAt = new Date(Date.now() + AFFILIATE_CLAWBACK_DAYS * 24 * 60 * 60 * 1000);
  const inserted = await db
    .insert(commissionEvents)
    .values({
      affiliateId: affiliate.id,
      attributedSignupId: signup.id,
      kind: "trial_bonus",
      amountCents: AFFILIATE_TRIAL_BONUS_CENTS,
      basisCents: 0,
      ratePct: 0,
      sourceInvoiceId: `trial:${signup.id}:${invoiceId}`,
      payableAt,
      status: "pending",
      note: "$10 trial-conversion bonus",
    })
    .onConflictDoNothing({ target: [commissionEvents.sourceInvoiceId, commissionEvents.kind] })
    .returning();
  if (inserted.length === 0) return;
  await db.update(attributedSignups)
    .set({ trialBonusPaidAt: new Date() })
    .where(eq(attributedSignups.id, signup.id));
  await writeSubAffiliateOverride({
    childAffiliate: affiliate,
    signupId: signup.id,
    parentCommissionId: inserted[0].id,
    basisCents: AFFILIATE_TRIAL_BONUS_CENTS,
    sourceInvoiceId: `trial:${signup.id}:${invoiceId}`,
    sourceCustomerId: null,
    payableAt,
  });
  await refreshAffiliateAggregates(affiliate.id);
}

// On subscription cancel/refund within the clawback window, mark related
// pending commissions as clawed_back so they never get paid out.
export async function clawbackForReferred(referredUserId: string): Promise<number> {
  const signup = await storage.getAttributedSignupByReferred(referredUserId);
  if (!signup) return 0;
  const cutoff = new Date();
  const result = await db
    .update(commissionEvents)
    .set({ status: "clawed_back" })
    .where(and(
      eq(commissionEvents.attributedSignupId, signup.id),
      eq(commissionEvents.status, "pending"),
      gte(commissionEvents.payableAt, cutoff),
    ))
    .returning({ id: commissionEvents.id });
  // Record the churn timestamp for analytics, but DO NOT flip
  // `active = false`. Attribution is durable for the lifetime of the
  // referral relationship — if the referred user later resubscribes,
  // future paid invoices must still accrue commissions per the program
  // spec. The clawback only voids pending events that fell inside the
  // 30-day window above; it does not permanently disable the referral.
  await db.update(attributedSignups)
    .set({ churnedAt: new Date() })
    .where(eq(attributedSignups.id, signup.id));
  await refreshAffiliateAggregates(signup.affiliateId);
  return result.length;
}

async function coachIsStudioPlus(userId: string): Promise<boolean> {
  const profile = await storage.getCoachProfile(userId);
  if (!profile?.billingTier || profile.billingStatus !== "active") return false;
  const STUDIO_PLUS = new Set(["studio", "pro", "agency"]);
  return STUDIO_PLUS.has(profile.billingTier);
}

// ── Stripe Connect Express ────────────────────────────────────────────────────
export async function createConnectOnboardingLink(opts: {
  userId: string;
  affiliateId: number;
  email: string | null;
  origin: string;
}): Promise<{ url: string | null; configured: boolean; message?: string }> {
  const stripe = await getStripe();
  if (!stripe) return { url: null, configured: false, message: "Stripe not configured" };
  try {
    const a = await storage.getAffiliateById(opts.affiliateId);
    if (!a) return { url: null, configured: false, message: "Affiliate not found" };
    let accountId = a.stripeAccountId;
    if (!accountId) {
      const acct = await stripe.accounts.create({
        type: "express",
        email: opts.email || undefined,
        capabilities: { transfers: { requested: true } },
        metadata: { userId: opts.userId, affiliateId: String(opts.affiliateId) },
      });
      accountId = acct.id;
      await db.update(affiliates).set({ stripeAccountId: accountId, updatedAt: new Date() }).where(eq(affiliates.id, opts.affiliateId));
    }
    const link = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${opts.origin}/affiliate?connect=refresh`,
      return_url: `${opts.origin}/affiliate?connect=return`,
      type: "account_onboarding",
    });
    return { url: link.url, configured: true };
  } catch (e: any) {
    return { url: null, configured: false, message: e.message };
  }
}

export async function syncConnectStatus(affiliateId: number): Promise<void> {
  const stripe = await getStripe();
  if (!stripe) return;
  const a = await storage.getAffiliateById(affiliateId);
  if (!a?.stripeAccountId) return;
  try {
    const acct = await stripe.accounts.retrieve(a.stripeAccountId);
    await db.update(affiliates).set({
      payoutsEnabled: !!acct.payouts_enabled,
      detailsSubmitted: !!acct.details_submitted,
      updatedAt: new Date(),
    }).where(eq(affiliates.id, affiliateId));
  } catch (e) {
    log(`affiliate: syncConnectStatus failed for ${affiliateId}: ${(e as Error).message}`, "affiliate");
  }
}

// ── Monthly payout sweep ──────────────────────────────────────────────────────
// For each active affiliate with payouts_enabled:
//   - sum all pending commissions whose payable_at < now
//   - skip if total < $25 minimum
//   - create a Stripe transfer to the connected account, mark events paid,
//     write an affiliate_payouts row, refresh aggregates
export async function runMonthlyPayouts(): Promise<{ processed: number; transferredCents: number; skipped: number; errors: number }> {
  const stripe = await getStripe();
  if (!stripe) return { processed: 0, transferredCents: 0, skipped: 0, errors: 0 };
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const periodEnd = new Date(now.getFullYear(), now.getMonth(), 1);

  // Eligible affiliates: have a Stripe account, payouts enabled, status active.
  const eligible = await db.select().from(affiliates)
    .where(and(eq(affiliates.status, "active"), eq(affiliates.payoutsEnabled, true)));

  let processed = 0, transferredCents = 0, skipped = 0, errors = 0;
  for (const a of eligible) {
    const events = await db.select().from(commissionEvents).where(and(
      eq(commissionEvents.affiliateId, a.id),
      eq(commissionEvents.status, "pending"),
      lte(commissionEvents.payableAt, now),
    ));
    const total = events.reduce((s, e) => s + e.amountCents, 0);
    if (total < AFFILIATE_PAYOUT_MIN_CENTS) {
      skipped += 1;
      continue;
    }
    if (!a.stripeAccountId) {
      skipped += 1;
      continue;
    }
    try {
      const transfer = await stripe.transfers.create({
        amount: total,
        currency: "usd",
        destination: a.stripeAccountId,
        description: `VOLT affiliate payout — ${periodStart.toISOString().slice(0, 7)}`,
        metadata: { affiliateId: String(a.id), userId: a.userId },
      });
      const [payout] = await db.insert(affiliatePayouts).values({
        affiliateId: a.id,
        amountCents: total,
        status: "paid",
        stripeTransferId: transfer.id,
        periodStart,
        periodEnd,
        paidAt: new Date(),
      }).returning();
      await db.update(commissionEvents)
        .set({ status: "paid", paidAt: new Date(), payoutId: payout.id })
        .where(inArray(commissionEvents.id, events.map(e => e.id)));
      await refreshAffiliateAggregates(a.id);
      processed += 1;
      transferredCents += total;
    } catch (e: any) {
      errors += 1;
      await db.insert(affiliatePayouts).values({
        affiliateId: a.id,
        amountCents: total,
        status: "failed",
        periodStart,
        periodEnd,
        failureReason: e.message?.slice(0, 500),
      });
      log(`affiliate: payout failed for ${a.id}: ${e.message}`, "affiliate");
    }
  }
  return { processed, transferredCents, skipped, errors };
}

// Lightweight scheduler: once per 24h check whether we're past the 1st of the
// month and haven't run a payout this cycle.
let payoutHandle: NodeJS.Timeout | null = null;
let lastPayoutMonth: string | null = null;
export function startAffiliatePayoutScheduler(intervalMs: number = 24 * 60 * 60 * 1000): void {
  if (payoutHandle) return;
  if (process.env.NODE_ENV === "test") return;
  log("affiliate: payout scheduler starting (daily)", "affiliate");
  const tick = async () => {
    const monthKey = new Date().toISOString().slice(0, 7);
    // Once per calendar month, on the 1st (UTC). lastPayoutMonth gates
    // re-entry so a daily tick after the 1st is a no-op.
    if (lastPayoutMonth === monthKey) return;
    if (new Date().getUTCDate() !== 1) return;
    try {
      const r = await runMonthlyPayouts();
      lastPayoutMonth = monthKey;
      log(`affiliate: monthly payout swept processed=${r.processed} transferred=${r.transferredCents} skipped=${r.skipped} errors=${r.errors}`, "affiliate");
    } catch (e) {
      log(`affiliate: monthly sweep failed ${(e as Error).message}`, "affiliate");
    }
  };
  setTimeout(() => tick().catch(() => {}), 60 * 1000);
  payoutHandle = setInterval(() => tick().catch(() => {}), intervalMs);
}

// ── Dashboard data ────────────────────────────────────────────────────────────
export async function getAffiliateDashboard(userId: string): Promise<{
  affiliate: Affiliate | null;
  shareUrl: string | null;
  metrics: {
    activeReferrals: number;
    lifetimeReferrals: number;
    mrrGeneratedCents: number;
    pendingCents: number;
    paidCents: number;
    totalEarningsCents: number;
    nextTier: { id: AffiliateTierId; minReferrals: number; ratePct: number } | null;
  };
  subAffiliates: Affiliate[];
  recentCommissions: CommissionEvent[];
  payouts: Awaited<ReturnType<typeof storage.listAffiliatePayouts>>;
} | null> {
  const a = await storage.getAffiliateByUserId(userId);
  if (!a) return null;
  const subs = await db.select().from(affiliates).where(eq(affiliates.referredByAffiliateId, a.id));
  const recent = await db.select().from(commissionEvents)
    .where(eq(commissionEvents.affiliateId, a.id))
    .orderBy(desc(commissionEvents.createdAt))
    .limit(20);
  const payouts = await storage.listAffiliatePayouts(a.id);
  // MRR generated this trailing 30d as the gross basis we've earned commissions on.
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [{ mrr }] = await db
    .select({ mrr: sql<number>`coalesce(sum(basis_cents), 0)::int` })
    .from(commissionEvents)
    .where(and(
      eq(commissionEvents.affiliateId, a.id),
      eq(commissionEvents.kind, "recurring"),
      gte(commissionEvents.createdAt, since),
    ));
  const [{ lifetimeReferrals }] = await db
    .select({ lifetimeReferrals: sql<number>`count(*)::int` })
    .from(attributedSignups)
    .where(eq(attributedSignups.affiliateId, a.id));
  const tierIdx = AFFILIATE_TIERS.findIndex(t => t.id === a.tier);
  const next = tierIdx >= 0 && tierIdx < AFFILIATE_TIERS.length - 1 ? AFFILIATE_TIERS[tierIdx + 1] : null;
  const origin = process.env.PUBLIC_APP_URL || "";
  return {
    affiliate: a,
    shareUrl: origin ? `${origin}/r/${a.code}` : `/r/${a.code}`,
    metrics: {
      activeReferrals: a.activeReferralCount,
      lifetimeReferrals,
      mrrGeneratedCents: mrr,
      pendingCents: a.pendingCents,
      paidCents: a.paidCents,
      totalEarningsCents: a.totalEarningsCents,
      nextTier: next ? { id: next.id as AffiliateTierId, minReferrals: next.minReferrals, ratePct: next.ratePct } : null,
    },
    subAffiliates: subs,
    recentCommissions: recent,
    payouts,
  };
}

// ── Admin helpers ─────────────────────────────────────────────────────────────
const ADMIN_USERS = (process.env.AFFILIATE_ADMIN_USERS || "").split(",").map(s => s.trim()).filter(Boolean);
export function isAffiliateAdmin(userId: string | null | undefined): boolean {
  if (!userId) return false;
  if (process.env.NODE_ENV !== "production" && userId === "dev-test-user") return true;
  return ADMIN_USERS.includes(userId);
}
