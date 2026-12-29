/**
 * server/affiliate-service.ts
 *
 * Affiliate program logic: enrollment, attribution, payout computation, and the daily Stripe Connect transfer scheduler.
 */

import { storage } from "./storage";
import { db } from "./db";
import { log } from "./index";
import { eq, and, lte, isNull, sql, desc, gte, inArray, isNotNull, ne, gt } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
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
  AFFILIATE_TAX_FORM_TYPES,
  type Affiliate,
  type AffiliateTaxFormType,
  type AffiliateTierId,
  type CommissionEvent,
  COACH_TIERS,
} from "@shared/schema";
import crypto from "crypto";
import type Stripe from "stripe";
import { stripeFailure } from "./http-errors";

/** What a failed payout row says to the affiliate (the error is logged). */
export const AFFILIATE_PAYOUT_FAILED = "The transfer didn't go through.";

// Normalize db.execute result across drivers ({rows} vs T[]).
async function execRows<T>(
  p: Promise<{ rows: T[] } | T[]>,
): Promise<T[]> {
  const r = await p;
  return Array.isArray(r) ? r : (r.rows ?? []);
}

// ── Feature flag ──────────────────────────────────────────────────────────────
// AFFILIATE_PROGRAM_ENABLED: default OFF in prod, ON elsewhere.
export function isAffiliateProgramEnabled(): boolean {
  const raw = process.env.AFFILIATE_PROGRAM_ENABLED;
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return process.env.NODE_ENV !== "production";
}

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
// Friendly human codes like AITHOS-MIKE / AITHOS-MIKE2. Falls back to a random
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
    const candidate = `AITHOS-${base}${suffix}`.slice(0, 24);
    const [existing] = await db.select().from(affiliates).where(eq(affiliates.code, candidate)).limit(1);
    if (!existing) return candidate;
  }
  // Final fallback — random hex suffix.
  return `AITHOS-${base}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

// ── Auto-enroll on first paid subscription ────────────────────────────────────
// Idempotent: safe to call from multiple webhook branches. First-creation
// fires the welcome email so newly-enrolled affiliates get their share link.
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
  // Open enrollment + the boot-time backfill mean two concurrent first-load
  // requests for the same user can race here — both pass the existing-row
  // check, both call createAffiliate, one hits the user_id/code unique
  // index and throws. Catch PG unique-violation (23505) and re-read so the
  // loser of the race still returns a consistent affiliate row instead of
  // 500ing the user's first dashboard visit.
  let created: Affiliate;
  try {
    created = await storage.createAffiliate({
      userId: opts.userId,
      code,
      tier: "bronze",
      status: "active",
      isCoach: !!opts.isCoach,
      referredByAffiliateId: signup?.affiliateId ?? null,
    });
  } catch (e: any) {
    if (e?.code === "23505" || /duplicate key|unique constraint/i.test(e?.message || "")) {
      const fallback = await storage.getAffiliateByUserId(opts.userId);
      if (fallback) return fallback;
    }
    throw e;
  }
  // Welcome email — fire-and-forget so we never block enrollment on mailer.
  sendAffiliateEmail({ kind: "welcome", affiliate: created }).catch(e =>
    log(`affiliate: welcome email failed for ${created.id}: ${(e as Error).message}`, "affiliate"));
  return created;
}

// ── Tax info (W-9 / W-8BEN) ──────────────────────────────────────────────────
// TIN encrypted with AES-256-GCM, key from AFFILIATE_TAX_ENCRYPTION_KEY.
const TAX_ENC_ALGO = "aes-256-gcm";
function getTaxKey(): Buffer | null {
  const raw = process.env.AFFILIATE_TAX_ENCRYPTION_KEY;
  if (raw && raw.length > 0) return crypto.createHash("sha256").update(raw).digest();
  if (process.env.NODE_ENV === "production") {
    throw new Error("AFFILIATE_TAX_ENCRYPTION_KEY is required in production");
  }
  // Dev/preview fallback. Stable so encrypted rows are decryptable across
  // restarts. Never used when the env var is set.
  return crypto.createHash("sha256").update("volt-dev-affiliate-tax-key").digest();
}
export function encryptTaxId(plaintext: string): string | null {
  const key = getTaxKey();
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(TAX_ENC_ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

// Returns the last-4 of the decrypted TIN for display, never the full value.
// Used by the admin tax export. Decryption failures return null instead of
// throwing so a key rotation doesn't crash the admin surface.
export function decryptTaxIdLast4(packed: string | null | undefined): string | null {
  if (!packed) return null;
  // getTaxKey throws in prod when the key is unset; this is a display-only
  // path, so degrade to null instead of 500ing the whole admin roster.
  let key: Buffer | null;
  try {
    key = getTaxKey();
  } catch (e) {
    log(`affiliate: tax decrypt skipped — ${(e as Error).message}`, "affiliate");
    return null;
  }
  if (!key) return null;
  try {
    const [ivB64, tagB64, encB64] = packed.split(":");
    if (!ivB64 || !tagB64 || !encB64) return null;
    const decipher = crypto.createDecipheriv(TAX_ENC_ALGO, key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const dec = Buffer.concat([decipher.update(Buffer.from(encB64, "base64")), decipher.final()]).toString("utf8");
    return dec.length >= 4 ? dec.slice(-4) : dec;
  } catch {
    return null;
  }
}

interface TaxSubmission {
  formType: AffiliateTaxFormType;
  legalName: string;
  address: string;
  country: string;             // ISO 3166-1 alpha-2
  classification: string;      // individual | sole_prop | llc | corp | partnership | foreign_individual | foreign_entity
  taxId?: string;              // W-9 SSN/EIN; W-8BEN foreign TIN (optional per IRS rules)
  certified: boolean;          // affiliate must attest "under penalty of perjury"
}

// Discriminated result so call sites don't need to narrow with `any`.
export type TaxSubmissionResult =
  | { ok: true; affiliate: Affiliate }
  | { ok: false; reason: string };
export async function submitAffiliateTaxInfo(userId: string, sub: TaxSubmission): Promise<TaxSubmissionResult> {
  const a = await storage.getAffiliateByUserId(userId);
  if (!a) return { ok: false, reason: "Affiliate not enrolled" };
  if (!AFFILIATE_TAX_FORM_TYPES.includes(sub.formType)) return { ok: false, reason: "Invalid form type" };
  const country = (sub.country || "").trim().toUpperCase().slice(0, 2);
  if (!/^[A-Z]{2}$/.test(country)) return { ok: false, reason: "Invalid country code" };
  // Form/country agreement — surface a clear message rather than silently
  // accepting the wrong form.
  if (sub.formType === "w9" && country !== "US") {
    return { ok: false, reason: "W-9 is for US payees. Use W-8BEN for non-US." };
  }
  if (sub.formType === "w8ben" && country === "US") {
    return { ok: false, reason: "W-8BEN is for non-US payees. Use W-9 for US." };
  }
  const legalName = (sub.legalName || "").trim().slice(0, 200);
  const address = (sub.address || "").trim().slice(0, 500);
  const classification = (sub.classification || "").trim().slice(0, 40);
  if (!legalName || !address || !classification) {
    return { ok: false, reason: "Legal name, address, and classification are required" };
  }
  // The W-9 (Part II) and the W-8BEN (Part III) both require a perjury
  // certification before the form is legally valid for backup-withholding
  // exemption / treaty benefits. We capture it as a timestamp on the
  // affiliate row and refuse to clear payouts without it.
  if (sub.certified !== true) {
    return { ok: false, reason: "Tax certification is required to submit this form" };
  }
  // W-9 requires a TIN (SSN or EIN). W-8BEN typically requires a foreign TIN
  // but the IRS allows DOB-only for some treaty countries; we collect the
  // TIN if provided, but don't block on it for W-8BEN. Either way, the TIN
  // is encrypted at rest and never logged.
  let encrypted: string | null = null;
  const tin = (sub.taxId || "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 32);
  if (sub.formType === "w9" && (tin.length < 9 || tin.length > 11)) {
    return { ok: false, reason: "Valid SSN or EIN required for W-9" };
  }
  if (tin) {
    encrypted = encryptTaxId(tin);
    if (!encrypted) {
      return { ok: false, reason: "Tax encryption unavailable. Contact support." };
    }
  }
  const now = new Date();
  const [updated] = await db.update(affiliates).set({
    taxFormType: sub.formType,
    taxLegalName: legalName,
    taxAddress: address,
    taxCountry: country,
    taxClassification: classification,
    taxIdEncrypted: encrypted ?? a.taxIdEncrypted, // keep prior TIN if blank
    taxCertifiedAt: now,
    taxClearedAt: now,
    updatedAt: now,
  }).where(eq(affiliates.id, a.id)).returning();
  return { ok: true, affiliate: updated };
}
export interface AffiliateTaxStatus {
  cleared: boolean;
  certified: boolean;
  formType: AffiliateTaxFormType | null;
  legalName: string | null;
  country: string | null;
  classification: string | null;
  taxIdLast4: string | null;
  clearedAt: string | null;
  certifiedAt: string | null;
}
export function getAffiliateTaxStatus(a: Affiliate): AffiliateTaxStatus {
  return {
    cleared: !!a.taxClearedAt && !!a.taxCertifiedAt,
    certified: !!a.taxCertifiedAt,
    formType: (a.taxFormType as AffiliateTaxFormType | null) || null,
    legalName: a.taxLegalName || null,
    country: a.taxCountry || null,
    classification: a.taxClassification || null,
    taxIdLast4: decryptTaxIdLast4(a.taxIdEncrypted),
    clearedAt: a.taxClearedAt ? a.taxClearedAt.toISOString() : null,
    certifiedAt: a.taxCertifiedAt ? a.taxCertifiedAt.toISOString() : null,
  };
}

// ── Transactional emails ─────────────────────────────────────────────────────
// Uses Resend if RESEND_API_KEY is set; otherwise logs a preview.
type AffiliateEmailKind = "welcome" | "first_commission" | "payout_sent";
async function sendAffiliateEmail(opts:
  | { kind: "welcome"; affiliate: Affiliate }
  | { kind: "first_commission"; affiliate: Affiliate; amountCents: number }
  | { kind: "payout_sent"; affiliate: Affiliate; amountCents: number; periodEnd: Date }
): Promise<void> {
  // No `getUser` on storage — pull straight from the canonical users
  // table the same way `stripe-service.notifyDunningContact` does.
  let email: string | null = null;
  try {
    const { users } = await import("@shared/models/auth");
    const [u] = await db.select().from(users).where(eq(users.id, opts.affiliate.userId)).limit(1);
    email = u?.email || null;
  } catch {
    email = null;
  }
  const origin = process.env.PUBLIC_APP_URL || "";
  const shareUrl = origin ? `${origin}/r/${opts.affiliate.code}` : `/r/${opts.affiliate.code}`;
  const dashUrl = origin ? `${origin}/affiliate` : `/affiliate`;

  let subject = "";
  let text = "";
  if (opts.kind === "welcome") {
    subject = "[Aithos.Fit] You're in — start sharing your affiliate link";
    text = [
      `You're enrolled in the Aithos.Fit Affiliate Program.`,
      ``,
      `Your code: ${opts.affiliate.code}`,
      `Your share link: ${shareUrl}`,
      ``,
      `Earn 30–50% recurring commission on everyone you refer. Manage your`,
      `link, payouts, and tax info: ${dashUrl}`,
    ].join("\n");
  } else if (opts.kind === "first_commission") {
    subject = "[Aithos.Fit] Your first affiliate commission just landed";
    text = [
      `Nice — you just earned $${(opts.amountCents / 100).toFixed(2)} on your first Aithos.Fit referral.`,
      ``,
      `Pending balance & history: ${dashUrl}`,
      ``,
      `Payouts run on the 1st of each month for balances $25 and up. Make`,
      `sure your Stripe Connect and tax info are complete to get paid.`,
    ].join("\n");
  } else {
    const period = opts.periodEnd.toISOString().slice(0, 7);
    subject = `[Aithos.Fit] Affiliate payout sent — ${period}`;
    text = [
      `We just sent your Aithos.Fit affiliate payout for ${period}.`,
      ``,
      `Amount: $${(opts.amountCents / 100).toFixed(2)}`,
      `Funds arrive in your linked Stripe payout account per Stripe's schedule.`,
      ``,
      `Receipts & history: ${dashUrl}`,
    ].join("\n");
  }

  if (!email) {
    log(`affiliate: email preview (no email) kind=${opts.kind} affiliate=${opts.affiliate.id}`, "affiliate");
    return;
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    log(`affiliate: email preview to=${email} kind=${opts.kind} subject="${subject}"`, "affiliate");
    return;
  }
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || "Aithos.Fit <affiliates@aithos.fit>",
        to: email,
        subject,
        text,
      }),
    });
  } catch (e) {
    log(`affiliate: email send failed kind=${opts.kind} affiliate=${opts.affiliate.id}: ${(e as Error).message}`, "affiliate");
  }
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

// Sub-ID validation: 1-40 chars, [A-Za-z0-9_-]. Returns null if invalid.
export function sanitizeSubId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(trimmed)) return null;
  return trimmed;
}

// ── Attribution ───────────────────────────────────────────────────────────────
export async function recordReferralClick(opts: {
  code: string;
  ipHash?: string;
  userAgent?: string;
  landingPath?: string;
  referer?: string;
  subId?: string | null;
}): Promise<{ affiliate: Affiliate | null }> {
  const affiliate = await storage.getAffiliateByCode(opts.code);
  await db.insert(referralClicks).values({
    code: opts.code,
    affiliateId: affiliate?.id || null,
    ipHash: opts.ipHash,
    userAgent: opts.userAgent,
    landingPath: opts.landingPath,
    referer: opts.referer,
    subId: sanitizeSubId(opts.subId) ?? null,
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
  subId?: string | null;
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
      subId: sanitizeSubId(opts.subId) ?? null,
      active: true,
    })
    .onConflictDoNothing({ target: attributedSignups.referredUserId });
  await db.delete(pendingAttributions).where(eq(pendingAttributions.id, pending.id));
  await refreshAffiliateAggregates(pending.affiliateId);
}

// Direct attribution for the case where the affiliate code is provided
// explicitly at checkout (no cookie path). Same idempotency rules.
export async function attributeUserToCode(opts: { userId: string; code: string; subId?: string | null }): Promise<void> {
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
      subId: sanitizeSubId(opts.subId) ?? null,
      active: true,
    })
    .onConflictDoNothing({ target: attributedSignups.referredUserId });
  await refreshAffiliateAggregates(affiliate.id);
}

// ── Stripe coupon for the referred-user discount (20% off 3mo) ────────────────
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
      name: `Aithos.Fit Affiliate — ${AFFILIATE_REFERRED_DISCOUNT_PCT}% off ${AFFILIATE_REFERRED_DURATION_MONTHS} months`,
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
  `).then((r) => (Array.isArray(r) ? r : ((r as { rows: { count: number }[] }).rows ?? [])));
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
  await maybeFireFirstCommissionEmail(affiliate, inserted[0].id, amountCents);
  return true;
}

// Fire welcome-style email on the affiliate's first commission only.
async function maybeFireFirstCommissionEmail(
  affiliate: Affiliate,
  insertedId: number,
  amountCents: number,
): Promise<void> {
  try {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(commissionEvents)
      .where(and(
        eq(commissionEvents.affiliateId, affiliate.id),
        ne(commissionEvents.kind, "override"),
        ne(commissionEvents.id, insertedId),
      ));
    if (count > 0) return;
    await sendAffiliateEmail({ kind: "first_commission", affiliate, amountCents });
  } catch (e) {
    log(`affiliate: first-commission email failed for ${affiliate.id}: ${(e as Error).message}`, "affiliate");
  }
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
  await maybeFireFirstCommissionEmail(affiliate, inserted[0].id, AFFILIATE_LIFETIME_BONUS_CENTS);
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
  // Fire the first-commission welcome if this trial-conversion bonus is
  // actually the affiliate's very first commission of any kind. Some
  // affiliates earn the trial bonus before their first MRR commission
  // posts, so the recurring/lifetime call sites alone aren't enough.
  await maybeFireFirstCommissionEmail(affiliate, inserted[0].id, AFFILIATE_TRIAL_BONUS_CENTS);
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
    // Answered to the affiliate as a 503. Stripe's text (an account id, a
    // masked key) and a driver error from the affiliate lookup stay in the
    // log (2026-12-29 B).
    return { url: null, configured: false, message: stripeFailure(e) };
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
export interface PayoutSweepResult {
  processed: number;
  transferredCents: number;
  skipped: number;
  errors: number;
  // Per-affiliate skip reasons surfaced to the admin sweep response so the
  // ops team can see exactly *why* an eligible-looking row didn't pay.
  skippedReasons: { affiliateId: number; code: string; reason: string }[];
}
export async function runMonthlyPayouts(): Promise<PayoutSweepResult> {
  const stripe = await getStripe();
  if (!stripe) return { processed: 0, transferredCents: 0, skipped: 0, errors: 0, skippedReasons: [] };
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const periodEnd = new Date(now.getFullYear(), now.getMonth(), 1);

  // Eligible affiliates: have a Stripe account, payouts enabled, status active.
  const eligible = await db.select().from(affiliates)
    .where(and(eq(affiliates.status, "active"), eq(affiliates.payoutsEnabled, true)));

  let processed = 0, transferredCents = 0, skipped = 0, errors = 0;
  const skippedReasons: { affiliateId: number; code: string; reason: string }[] = [];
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
      skippedReasons.push({ affiliateId: a.id, code: a.code, reason: "no Stripe Connect account" });
      continue;
    }
    // Tax gate: payouts are blocked until the affiliate has cleared a W-9
    // (US) or W-8BEN (non-US). The dashboard prompts them to submit; the
    // admin UI surfaces the skip reason here.
    if (!a.taxClearedAt) {
      skipped += 1;
      skippedReasons.push({ affiliateId: a.id, code: a.code, reason: "tax form not on file" });
      continue;
    }
    try {
      const transfer = await stripe.transfers.create({
        amount: total,
        currency: "usd",
        destination: a.stripeAccountId,
        description: `Aithos.Fit affiliate payout — ${periodStart.toISOString().slice(0, 7)}`,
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
      // Payout-sent email — fire-and-forget; mailer hiccups must not roll
      // back the transfer or affect the next affiliate in the loop.
      sendAffiliateEmail({ kind: "payout_sent", affiliate: a, amountCents: total, periodEnd })
        .catch(e => log(`affiliate: payout email failed for ${a.id}: ${(e as Error).message}`, "affiliate"));
    } catch (e: any) {
      errors += 1;
      await db.insert(affiliatePayouts).values({
        affiliateId: a.id,
        amountCents: total,
        status: "failed",
        periodStart,
        periodEnd,
        // Shown to the affiliate on their payouts list. Stripe's transfer
        // error (platform balance, account ids) stays in the log (2026-12-29 B).
        failureReason: AFFILIATE_PAYOUT_FAILED,
      });
      log(`affiliate: payout failed for ${a.id}: ${e.message}`, "affiliate");
    }
  }
  return { processed, transferredCents, skipped, errors, skippedReasons };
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
export interface LinkClickRow { path: string; clicks: number }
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
    epcCents: number;
    clicks30d: number;
    nextTier: { id: AffiliateTierId; minReferrals: number; ratePct: number } | null;
  };
  subAffiliates: Affiliate[];
  // Per-sub rollups so the SubAffiliatesTab can show "this person made you
  // $X in overrides this quarter" rather than just listing names. Trailing
  // 30d MRR (the basis the override fires on) is paired with the override
  // amount the parent has actually been credited for.
  subAffiliateStats: { id: number; mrrGeneratedCents: number; overrideEarnedCents: number }[];
  recentCommissions: CommissionEvent[];
  payouts: Awaited<ReturnType<typeof storage.listAffiliatePayouts>>;
  payable: { rows: CommissionEvent[]; totalCents: number };
  linkClicks: LinkClickRow[];
} | null> {
  const a = await storage.getAffiliateByUserId(userId);
  if (!a) return null;
  const subs = await db.select().from(affiliates).where(eq(affiliates.referredByAffiliateId, a.id));
  const recent = await db.select().from(commissionEvents)
    .where(eq(commissionEvents.affiliateId, a.id))
    .orderBy(desc(commissionEvents.createdAt))
    .limit(20);
  const payouts = await storage.listAffiliatePayouts(a.id);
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
  const [{ clicks30d }] = await db
    .select({ clicks30d: sql<number>`count(*)::int` })
    .from(referralClicks)
    .where(and(eq(referralClicks.affiliateId, a.id), gte(referralClicks.createdAt, since)));
  const [{ commission30d }] = await db
    .select({ commission30d: sql<number>`coalesce(sum(amount_cents), 0)::int` })
    .from(commissionEvents)
    .where(and(
      eq(commissionEvents.affiliateId, a.id),
      gte(commissionEvents.createdAt, since),
      ne(commissionEvents.status, "clawed_back"),
    ));
  const epcCents = clicks30d > 0 ? Math.round(commission30d / clicks30d) : 0;

  // Pending commissions whose clawback window has cleared — these roll into next payout.
  const payableRows = await db.select().from(commissionEvents)
    .where(and(
      eq(commissionEvents.affiliateId, a.id),
      eq(commissionEvents.status, "pending"),
      lte(commissionEvents.payableAt, new Date()),
    ))
    .orderBy(desc(commissionEvents.createdAt))
    .limit(50);
  const payableTotal = payableRows.reduce((s, r) => s + (r.amountCents ?? 0), 0);

  // Per-landing-path click counts (trailing 30d) for the Links tab.
  const linkClickRows = await db
    .select({
      path: sql<string>`coalesce(${referralClicks.landingPath}, '/')`,
      clicks: sql<number>`count(*)::int`,
    })
    .from(referralClicks)
    .where(and(eq(referralClicks.affiliateId, a.id), gte(referralClicks.createdAt, since)))
    .groupBy(sql`coalesce(${referralClicks.landingPath}, '/')`)
    .orderBy(sql`count(*) desc`)
    .limit(20);

  const tierIdx = AFFILIATE_TIERS.findIndex(t => t.id === a.tier);
  const next = tierIdx >= 0 && tierIdx < AFFILIATE_TIERS.length - 1 ? AFFILIATE_TIERS[tierIdx + 1] : null;
  const origin = process.env.PUBLIC_APP_URL || "";

  // Per-sub rollups. Two parallel queries:
  //   * subMrrRows — basis (the underlying recurring charge) the sub
  //     generated in the trailing 30d. This is what the parent's
  //     override fires against.
  //   * subOverrideRows — actual override commissions credited to the
  //     parent that flow from each sub's signups (lifetime, not just
  //     30d, because override earnings are a relationship-level metric).
  const subIds = subs.map(s => s.id);
  const subMrrMap = new Map<number, number>();
  const subOverrideMap = new Map<number, number>();
  if (subIds.length > 0) {
    const subMrrRows = await db
      .select({
        subId: commissionEvents.affiliateId,
        mrr: sql<number>`coalesce(sum(${commissionEvents.basisCents}), 0)::int`,
      })
      .from(commissionEvents)
      .where(and(
        inArray(commissionEvents.affiliateId, subIds),
        eq(commissionEvents.kind, "recurring"),
        gte(commissionEvents.createdAt, since),
      ))
      .groupBy(commissionEvents.affiliateId);
    for (const r of subMrrRows) subMrrMap.set(r.subId, Number(r.mrr));

    // Override rows credited to the parent (a.id) that originate from a
    // sub's attributed signup. We join via attributed_signups so we don't
    // need a column on commission_events that points back at the sub
    // directly — `attributed_signups.affiliate_id` is the sub.
    const subOverrideRows = await db
      .select({
        subId: attributedSignups.affiliateId,
        earned: sql<number>`coalesce(sum(${commissionEvents.amountCents}), 0)::int`,
      })
      .from(commissionEvents)
      .innerJoin(attributedSignups, eq(commissionEvents.attributedSignupId, attributedSignups.id))
      .where(and(
        eq(commissionEvents.affiliateId, a.id),
        eq(commissionEvents.kind, "override"),
        ne(commissionEvents.status, "clawed_back"),
        inArray(attributedSignups.affiliateId, subIds),
      ))
      .groupBy(attributedSignups.affiliateId);
    for (const r of subOverrideRows) subOverrideMap.set(r.subId, Number(r.earned));
  }
  const subAffiliateStats = subs.map(s => ({
    id: s.id,
    mrrGeneratedCents: subMrrMap.get(s.id) ?? 0,
    overrideEarnedCents: subOverrideMap.get(s.id) ?? 0,
  }));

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
      epcCents,
      clicks30d,
      nextTier: next ? { id: next.id as AffiliateTierId, minReferrals: next.minReferrals, ratePct: next.ratePct } : null,
    },
    subAffiliates: subs,
    subAffiliateStats,
    recentCommissions: recent,
    payouts,
    payable: { rows: payableRows, totalCents: payableTotal },
    linkClicks: linkClickRows.map(r => ({ path: r.path, clicks: Number(r.clicks) })),
  };
}

// ── Admin helpers ─────────────────────────────────────────────────────────────
const ADMIN_USERS = (process.env.AFFILIATE_ADMIN_USERS || "").split(",").map(s => s.trim()).filter(Boolean);
export function isAffiliateAdmin(userId: string | null | undefined): boolean {
  if (!userId) return false;
  if (process.env.NODE_ENV !== "production" && userId === "dev-test-user") return true;
  return ADMIN_USERS.includes(userId);
}

// Top-10 by trailing 30d MRR generated, plus the launch funnel summary
// (clicks → signups → first-paid → total commission). Drives the admin UI
// growth panels.
export interface AdminInsights {
  windowDays: number;
  topByMrr: {
    affiliateId: number;
    code: string;
    userId: string;
    isCoach: boolean;
    tier: string;
    activeReferrals: number;
    mrrGeneratedCents: number;
    commissionCents: number;
  }[];
  funnel: {
    clicks: number;
    signups: number;
    paidSignups: number;
    commissionCents: number;
    clickToSignupPct: number;
    signupToPaidPct: number;
  };
}

// ── Open enrollment + paid floor ──────────────────────────────────────────────
// Paid users (athlete or coach subscription, incl. trialing) → vetted=true → Platinum.
export async function userIsPaid(userId: string): Promise<boolean> {
  const profile = await storage.getUserProfile(userId).catch(() => null);
  if (profile && (profile.subscriptionStatus === "active" || profile.subscriptionStatus === "trialing")) {
    return true;
  }
  const coach = await storage.getCoachProfile(userId).catch(() => null);
  if (coach && (coach.billingStatus === "active" || coach.billingStatus === "trialing")) {
    return true;
  }
  return false;
}

/**
 * Open-enrollment wrapper: ensure the user has an affiliate row, then if
 * they're currently paid, mark them `vetted` so the tier auto-promote
 * pushes them to Platinum. Idempotent and cheap — safe to call on every
 * dashboard load.
 *
 * Returns the (possibly-updated) affiliate row.
 */
export async function ensureAffiliateAndApplyPaidFloor(opts: {
  userId: string;
  displayName?: string | null;
  isCoach?: boolean;
}): Promise<Affiliate> {
  const a = await ensureAffiliate(opts);
  const paid = await userIsPaid(opts.userId);
  if (paid && !a.vetted) {
    const [bumped] = await db.update(affiliates)
      .set({ vetted: true, updatedAt: new Date() })
      .where(eq(affiliates.id, a.id))
      .returning();
    await refreshAffiliateAggregates(bumped.id);
    return bumped;
  }
  return a;
}

// Boot-time backfill: paged sweep of all unvetted affiliates, promoting
// any whose user is currently paid. Idempotent per process.
let paidFloorBackfilled = false;
export async function runPaidFloorBackfill(): Promise<{ promoted: number; scanned: number }> {
  if (paidFloorBackfilled) return { promoted: 0, scanned: 0 };
  paidFloorBackfilled = true;
  const PAGE = 500;
  let scanned = 0;
  let promoted = 0;
  let cursor = 0;
  for (;;) {
    const rows = await db.select({ id: affiliates.id, userId: affiliates.userId })
      .from(affiliates)
      .where(and(eq(affiliates.vetted, false), gt(affiliates.id, cursor)))
      .orderBy(affiliates.id)
      .limit(PAGE);
    if (rows.length === 0) break;
    for (const r of rows) {
      scanned += 1;
      cursor = r.id;
      try {
        const paid = await userIsPaid(r.userId);
        if (!paid) continue;
        await db.update(affiliates).set({ vetted: true, updatedAt: new Date() }).where(eq(affiliates.id, r.id));
        await refreshAffiliateAggregates(r.id);
        promoted += 1;
      } catch (e) {
        log(`affiliate: paid-floor backfill failed for ${r.id}: ${(e as Error).message}`, "affiliate");
      }
    }
    if (rows.length < PAGE) break;
  }
  log(`affiliate: paid-floor backfill scanned=${scanned} promoted=${promoted}`, "affiliate");
  return { promoted, scanned };
}

// ── Activity feed ─────────────────────────────────────────────────────────────
// Cross-table chronological feed: clicks, signups, commissions, payouts.
// One row per event with a stable shape so the UI can render a single list.
export type AffiliateActivityEntry =
  | { type: "click"; ts: string; subId: string | null; landingPath: string | null; referer: string | null }
  | { type: "signup"; ts: string; subId: string | null; sourceCode: string }
  | { type: "first_paid"; ts: string; subId: string | null }
  | { type: "commission"; id: number; ts: string; kind: string; amountCents: number; status: string; note: string | null }
  | { type: "payout"; id: number; ts: string; amountCents: number; status: string };
export interface AffiliateActivityResult {
  entries: AffiliateActivityEntry[];
  capped: boolean;  // true when any per-table query hit its limit (caller may keep cursor unchanged)
}
export async function getAffiliateActivity(affiliateId: number, limit: number = 50, since?: Date): Promise<AffiliateActivityEntry[]> {
  const r = await getAffiliateActivityWithMeta(affiliateId, limit, since);
  return r.entries;
}
export async function getAffiliateActivityWithMeta(affiliateId: number, limit: number = 50, since?: Date): Promise<AffiliateActivityResult> {
  const cap = Math.max(1, Math.min(200, limit));
  // first_paid is queried on first_paid_at (not attributed_at) so a row signed up
  // before `since` but paid after `since` still surfaces.
  const sinceClick = since ? and(eq(referralClicks.affiliateId, affiliateId), gt(referralClicks.createdAt, since)) : eq(referralClicks.affiliateId, affiliateId);
  const sinceSignup = since ? and(eq(attributedSignups.affiliateId, affiliateId), gt(attributedSignups.attributedAt, since)) : eq(attributedSignups.affiliateId, affiliateId);
  const sinceFirstPaid = since
    ? and(eq(attributedSignups.affiliateId, affiliateId), isNotNull(attributedSignups.firstPaidAt), gt(attributedSignups.firstPaidAt, since))
    : and(eq(attributedSignups.affiliateId, affiliateId), isNotNull(attributedSignups.firstPaidAt));
  const sinceCommission = since ? and(eq(commissionEvents.affiliateId, affiliateId), gt(commissionEvents.createdAt, since)) : eq(commissionEvents.affiliateId, affiliateId);
  const sincePayout = since ? and(eq(affiliatePayouts.affiliateId, affiliateId), gt(affiliatePayouts.createdAt, since)) : eq(affiliatePayouts.affiliateId, affiliateId);
  // Polling mode (since defined): order ASC so we walk forward chronologically
  // from the cursor. We then trim the merged result to a "safe window" — only
  // entries whose ts is <= the OLDEST per-table cap-boundary ts. Events strictly
  // beyond that window are NOT returned in this poll because some other table
  // may also have un-fetched events in that range; the client drains via `more`.
  // Initial load (no `since`): DESC + slice cap newest, no window restriction.
  const order = since ? "asc" : "desc";
  const ord = (col: any) => (order === "asc" ? col : desc(col));
  const [clicks, signups, firstPaids, commissions, payouts] = await Promise.all([
    db.select({
      ts: referralClicks.createdAt,
      subId: referralClicks.subId,
      landingPath: referralClicks.landingPath,
      referer: referralClicks.referer,
    }).from(referralClicks).where(sinceClick).orderBy(ord(referralClicks.createdAt)).limit(cap),
    db.select({
      ts: attributedSignups.attributedAt,
      subId: attributedSignups.subId,
      sourceCode: attributedSignups.sourceCode,
    }).from(attributedSignups).where(sinceSignup).orderBy(ord(attributedSignups.attributedAt)).limit(cap),
    db.select({
      ts: attributedSignups.firstPaidAt,
      subId: attributedSignups.subId,
    }).from(attributedSignups).where(sinceFirstPaid).orderBy(ord(attributedSignups.firstPaidAt)).limit(cap),
    db.select({
      id: commissionEvents.id,
      ts: commissionEvents.createdAt,
      kind: commissionEvents.kind,
      amountCents: commissionEvents.amountCents,
      status: commissionEvents.status,
      note: commissionEvents.note,
    }).from(commissionEvents).where(sinceCommission).orderBy(ord(commissionEvents.createdAt)).limit(cap),
    db.select({
      id: affiliatePayouts.id,
      ts: affiliatePayouts.createdAt,
      amountCents: affiliatePayouts.amountCents,
      status: affiliatePayouts.status,
    }).from(affiliatePayouts).where(sincePayout).orderBy(ord(affiliatePayouts.createdAt)).limit(cap),
  ]);

  type Row = { ts: Date | null };
  const tableHitCap = (rows: Row[]) => rows.length === cap;
  const anyCapped = tableHitCap(clicks) || tableHitCap(signups) || tableHitCap(firstPaids) || tableHitCap(commissions) || tableHitCap(payouts);

  // Compute the safe window end (only for polling mode + capped tables).
  // For each capped table, find its newest returned ts (which is the LAST row
  // since rows came back ASC). Window end = MIN of those ts. Anything strictly
  // newer is unsafe to deliver this round. Excluded entries will surface on the
  // next poll using cursor = window-end ts.
  let windowEndMs: number | null = null;
  if (since) {
    const lastTsOf = (rows: Row[]): number | null => {
      if (!tableHitCap(rows)) return null;
      const last = rows[rows.length - 1]?.ts;
      return last ? last.getTime() : null;
    };
    const cappedTs = [lastTsOf(clicks), lastTsOf(signups), lastTsOf(firstPaids), lastTsOf(commissions), lastTsOf(payouts)]
      .filter((v): v is number => v !== null);
    if (cappedTs.length > 0) windowEndMs = Math.min(...cappedTs);
  }
  const inWindow = (ts: Date | null): boolean => {
    if (!ts) return false;
    if (windowEndMs === null) return true;
    return ts.getTime() <= windowEndMs;
  };

  const entries: AffiliateActivityEntry[] = [];
  for (const c of clicks) {
    if (!inWindow(c.ts)) continue;
    entries.push({ type: "click", ts: c.ts!.toISOString(), subId: c.subId, landingPath: c.landingPath, referer: c.referer });
  }
  for (const s of signups) {
    if (!inWindow(s.ts)) continue;
    entries.push({ type: "signup", ts: s.ts!.toISOString(), subId: s.subId, sourceCode: s.sourceCode });
  }
  for (const fp of firstPaids) {
    if (!inWindow(fp.ts)) continue;
    entries.push({ type: "first_paid", ts: fp.ts!.toISOString(), subId: fp.subId });
  }
  for (const ev of commissions) {
    if (!inWindow(ev.ts)) continue;
    entries.push({ type: "commission", id: ev.id, ts: ev.ts!.toISOString(), kind: ev.kind, amountCents: ev.amountCents, status: ev.status, note: ev.note });
  }
  for (const p of payouts) {
    if (!inWindow(p.ts)) continue;
    entries.push({ type: "payout", id: p.id, ts: p.ts!.toISOString(), amountCents: p.amountCents, status: p.status });
  }
  // Return entries newest-first to the client (UI orientation).
  entries.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  // Initial-load (no since): hard cap to `cap` newest.
  // Polling: window guarantees no-loss; do not slice further.
  const out = since ? entries : entries.slice(0, cap);
  // `capped` only meaningful in polling mode — don't trigger a wasted drain on
  // initial load (cursor advances to newest, next poll would return nothing).
  return { entries: out, capped: since ? anyCapped : false };
}

// ── Time series (daily UTC buckets) ───────────────────────────────────────────
export interface AffiliateTimeseriesRow {
  date: string;           // YYYY-MM-DD (UTC)
  clicks: number;
  signups: number;
  paidSignups: number;
  commissionCents: number;
}
export async function getAffiliateTimeseries(affiliateId: number, days: number = 30): Promise<AffiliateTimeseriesRow[]> {
  const span = Math.max(1, Math.min(365, days));
  const today = new Date();
  const startUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const since = new Date(startUtc.getTime() - (span - 1) * 24 * 60 * 60 * 1000);
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);

  type DayCount = { d: string; c: number };
  const [clickRows, signupRows, paidRows, commRows] = await Promise.all([
    execRows<DayCount>(db.execute<DayCount>(sql`
      SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS d, count(*)::int AS c
      FROM ${referralClicks}
      WHERE affiliate_id = ${affiliateId} AND created_at >= ${since}
      GROUP BY 1
    `)),
    execRows<DayCount>(db.execute<DayCount>(sql`
      SELECT to_char(date_trunc('day', attributed_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS d, count(*)::int AS c
      FROM ${attributedSignups}
      WHERE affiliate_id = ${affiliateId} AND attributed_at >= ${since}
      GROUP BY 1
    `)),
    execRows<DayCount>(db.execute<DayCount>(sql`
      SELECT to_char(date_trunc('day', first_paid_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS d, count(*)::int AS c
      FROM ${attributedSignups}
      WHERE affiliate_id = ${affiliateId} AND first_paid_at IS NOT NULL AND first_paid_at >= ${since}
      GROUP BY 1
    `)),
    execRows<DayCount>(db.execute<DayCount>(sql`
      SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS d, coalesce(sum(amount_cents), 0)::int AS c
      FROM ${commissionEvents}
      WHERE affiliate_id = ${affiliateId} AND created_at >= ${since}
      GROUP BY 1
    `)),
  ]);

  const clickMap = new Map(clickRows.map((r) => [r.d, Number(r.c)] as const));
  const signupMap = new Map(signupRows.map((r) => [r.d, Number(r.c)] as const));
  const paidMap = new Map(paidRows.map((r) => [r.d, Number(r.c)] as const));
  const commMap = new Map(commRows.map((r) => [r.d, Number(r.c)] as const));

  const out: AffiliateTimeseriesRow[] = [];
  for (let i = 0; i < span; i++) {
    const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000);
    const key = dayKey(d);
    out.push({
      date: key,
      clicks: clickMap.get(key) || 0,
      signups: signupMap.get(key) || 0,
      paidSignups: paidMap.get(key) || 0,
      commissionCents: commMap.get(key) || 0,
    });
  }
  return out;
}

// ── Campaigns (sub-ID rollup) ─────────────────────────────────────────────────
export interface AffiliateCampaignRow {
  subId: string;       // "(none)" for the null bucket
  clicks: number;
  signups: number;
  paidSignups: number;
  commissionCents: number;
  conversionPct: number;
}
export async function getAffiliateCampaigns(affiliateId: number): Promise<AffiliateCampaignRow[]> {
  type ClickRow = { s: string | null; c: number };
  type SignupRow = { s: string | null; signups: number; paid: number; comm: number };
  const [clicks, signups] = await Promise.all([
    execRows<ClickRow>(db.execute<ClickRow>(sql`
      SELECT sub_id AS s, count(*)::int AS c
      FROM ${referralClicks}
      WHERE affiliate_id = ${affiliateId}
      GROUP BY 1
    `)),
    // IMPORTANT: aggregate signups and commissions in independent subqueries
    // before joining. A naive LEFT JOIN to commission_events multiplies rows
    // for any signup with multiple commission entries (the common case for
    // recurring subscriptions), inflating both `signups` and `paid` counts.
    execRows<SignupRow>(db.execute<SignupRow>(sql`
      WITH sig AS (
        SELECT sub_id AS s,
               count(*)::int                        AS signups,
               count(first_paid_at)::int            AS paid
        FROM ${attributedSignups}
        WHERE affiliate_id = ${affiliateId}
        GROUP BY sub_id
      ),
      comm AS (
        SELECT s.sub_id AS s,
               coalesce(sum(c.amount_cents), 0)::int AS comm
        FROM ${attributedSignups} s
        JOIN ${commissionEvents} c
          ON c.attributed_signup_id = s.id AND c.status IN ('pending','paid')
        WHERE s.affiliate_id = ${affiliateId}
        GROUP BY s.sub_id
      )
      SELECT sig.s AS s,
             sig.signups AS signups,
             sig.paid AS paid,
             coalesce(comm.comm, 0)::int AS comm
      FROM sig
      LEFT JOIN comm ON comm.s IS NOT DISTINCT FROM sig.s
    `)),
  ]);

  const map = new Map<string, AffiliateCampaignRow>();
  const bucket = (s: string | null) => (s && s.trim() ? s : "(none)");
  for (const c of clicks) {
    const key = bucket(c.s);
    map.set(key, { subId: key, clicks: Number(c.c), signups: 0, paidSignups: 0, commissionCents: 0, conversionPct: 0 });
  }
  for (const s of signups) {
    const key = bucket(s.s);
    const cur = map.get(key) ?? { subId: key, clicks: 0, signups: 0, paidSignups: 0, commissionCents: 0, conversionPct: 0 };
    cur.signups = Number(s.signups);
    cur.paidSignups = Number(s.paid);
    cur.commissionCents = Number(s.comm);
    map.set(key, cur);
  }
  const rows = Array.from(map.values()).map(r => ({
    ...r,
    conversionPct: r.clicks > 0 ? Math.round((r.signups / r.clicks) * 1000) / 10 : 0,
  }));
  rows.sort((a, b) => b.commissionCents - a.commissionCents || b.clicks - a.clicks);
  return rows;
}

// ── Creatives manifest (static catalog) ───────────────────────────────────────
export interface AffiliateCreative {
  id: string;
  category: "graphic" | "email" | "social" | "video";
  title: string;
  description: string;
  size?: string;        // "1080×1080", etc — display only
  copy?: string;        // suggested caption / subject / body
  asset?: string;       // data URI or download URL
  asin?: string;        // optional asset identifier
}

// ── Brand kit (single source of truth shared with /api/affiliate/creatives) ──
// Affiliates get the same dark canvas + lime-green wordmark stack the rest
// of the product uses, so anything they post still feels native to Aithos.Fit.
export const VOLT_BRAND_KIT = {
  colors: {
    ink:   "#0a0a0a",
    seam:  "#1f1f1f",
    text:  "#fafafa",
    muted: "#9a9a9a",
    volt:  "#d6ff3d",
  },
  fonts: {
    display: "Rajdhani, sans-serif",
    body:    "DM Sans, sans-serif",
  },
  // Tiny inline Aithos.Fit wordmark glyph — same lockup we use on the splash.
  // Kept as an SVG string (not data URI) so consumers can re-render at
  // any size without DPI loss.
  wordmarkSvg:
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 80" width="360" height="80"><text x="180" y="58" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="38" fill="#d6ff3d" letter-spacing="3">AITHOS.FIT</text><line x1="80" y1="74" x2="280" y2="74" stroke="#d6ff3d" stroke-width="4"/></svg>`,
} as const;

const safeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Personalization stamp: a small ribbon at the bottom of every banner that
// burns in the affiliate's code so people screenshotting the asset can't
// strip the attribution. Empty `code` (the unbranded template path) just
// renders nothing extra.
function codeRibbon(code: string, x: number, y: number, fontSize: number): string {
  if (!code) return "";
  const text = `CODE ${safeXml(code.toUpperCase())}`;
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="600" font-size="${fontSize}" fill="#9a9a9a" letter-spacing="3">${text}</text>`;
}

function brandedSquareSvg(headline: string, sub: string, code: string = ""): string {
  // Self-contained SVG: dark canvas, lime-green wordmark, headline,
  // optional affiliate-code ribbon. Encoded as a data URI so the client
  // just renders <img src=...>.
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080">
  <rect width="1080" height="1080" fill="#0a0a0a"/>
  <rect x="40" y="40" width="1000" height="1000" fill="none" stroke="#1f1f1f" stroke-width="2"/>
  <text x="540" y="180" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="48" fill="#d6ff3d" letter-spacing="6">AITHOS.FIT</text>
  <line x1="380" y1="220" x2="700" y2="220" stroke="#d6ff3d" stroke-width="3"/>
  <text x="540" y="500" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="84" fill="#fafafa">${safeXml(headline)}</text>
  <text x="540" y="600" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="32" fill="#9a9a9a">${safeXml(sub)}</text>
  <rect x="380" y="780" width="320" height="80" fill="#d6ff3d" rx="8"/>
  <text x="540" y="833" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="24" fill="#0a0a0a" letter-spacing="1">JOIN AITHOS.FIT</text>
  ${codeRibbon(code, 540, 1000, 22)}
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// 9:16 IG / TikTok story banner — same brand language, vertical layout.
function brandedStorySvg(headline: string, sub: string, code: string = ""): string {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <rect width="1080" height="1920" fill="#0a0a0a"/>
  <rect x="40" y="40" width="1000" height="1840" fill="none" stroke="#1f1f1f" stroke-width="2"/>
  <text x="540" y="240" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="56" fill="#d6ff3d" letter-spacing="6">AITHOS.FIT</text>
  <line x1="360" y1="290" x2="720" y2="290" stroke="#d6ff3d" stroke-width="4"/>
  <text x="540" y="940" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="110" fill="#fafafa">${safeXml(headline)}</text>
  <text x="540" y="1060" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="40" fill="#9a9a9a">${safeXml(sub)}</text>
  <rect x="340" y="1500" width="400" height="100" fill="#d6ff3d" rx="10"/>
  <text x="540" y="1568" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="34" fill="#0a0a0a" letter-spacing="2">JOIN AITHOS.FIT</text>
  ${codeRibbon(code, 540, 1820, 28)}
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// 1200×628 OG / Facebook / LinkedIn landscape banner.
function brandedLandscapeSvg(headline: string, sub: string, code: string = ""): string {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 628">
  <rect width="1200" height="628" fill="#0a0a0a"/>
  <rect x="32" y="32" width="1136" height="564" fill="none" stroke="#1f1f1f" stroke-width="2"/>
  <text x="80" y="120" font-family="Rajdhani, sans-serif" font-weight="700" font-size="40" fill="#d6ff3d" letter-spacing="4">AITHOS.FIT</text>
  <line x1="80" y1="148" x2="280" y2="148" stroke="#d6ff3d" stroke-width="3"/>
  <text x="80" y="320" font-family="Rajdhani, sans-serif" font-weight="700" font-size="68" fill="#fafafa">${safeXml(headline)}</text>
  <text x="80" y="380" font-family="DM Sans, sans-serif" font-size="26" fill="#9a9a9a">${safeXml(sub)}</text>
  <rect x="80" y="460" width="260" height="68" fill="#d6ff3d" rx="8"/>
  <text x="210" y="506" text-anchor="middle" font-family="Rajdhani, sans-serif" font-weight="700" font-size="18" fill="#0a0a0a" letter-spacing="1">JOIN AITHOS.FIT</text>
  ${code ? `<text x="1120" y="588" text-anchor="end" font-family="Rajdhani, sans-serif" font-weight="600" font-size="20" fill="#9a9a9a" letter-spacing="3">CODE ${safeXml(code.toUpperCase())}</text>` : ""}
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// `buildAffiliateCreatives(code)` returns the same template list with
// banner SVGs server-personalized to stamp the affiliate's code, so the
// downloaded asset itself carries attribution even if the surrounding
// copy gets stripped on the way to the platform. Pass an empty `code`
// for the unbranded template (admin/preview surfaces).
export function buildAffiliateCreatives(code: string = ""): AffiliateCreative[] {
  return [
    {
      id: "graphic-strength-square",
      category: "graphic",
      title: "Strength Square",
      description: "1080×1080 IG / FB feed graphic with wordmark + CTA.",
      size: "1080×1080",
      copy: "Train smarter. Lift heavier. The AI coach that actually programs for you.",
      asset: brandedSquareSvg("TRAIN SMARTER", "AI-built programs that adapt to you", code),
    },
    {
      id: "graphic-recovery-square",
      category: "graphic",
      title: "Recovery Square",
      description: "Soft-launch creative for recovery / wellness audiences.",
      size: "1080×1080",
      copy: "Recovery is the workout. Track readiness, sleep, and load — all in one app.",
      asset: brandedSquareSvg("RECOVERY FIRST", "Readiness, sleep, load — one app", code),
    },
    {
      id: "graphic-coach-square",
      category: "graphic",
      title: "Coach Pitch Square",
      description: "For coach-to-coach pitches in DM groups and forums.",
      size: "1080×1080",
      copy: "Run your coaching business in one app — programs, billing, AI form review.",
      asset: brandedSquareSvg("COACH OS", "Programs · billing · form audits", code),
    },
    {
      id: "graphic-train-story",
      category: "graphic",
      title: "Train Smarter — Story",
      description: "9:16 IG / TikTok story banner. Tap-through ready.",
      size: "1080×1920",
      copy: "Train smarter. Lift heavier. Link in bio.",
      asset: brandedStorySvg("TRAIN SMARTER", "AI-built programs that adapt", code),
    },
    {
      id: "graphic-recovery-story",
      category: "graphic",
      title: "Recovery — Story",
      description: "9:16 vertical banner for recovery / wellness storytellers.",
      size: "1080×1920",
      copy: "Recovery is the workout. Track readiness, sleep, load.",
      asset: brandedStorySvg("RECOVER BETTER", "Readiness · sleep · load", code),
    },
    {
      id: "graphic-train-landscape",
      category: "graphic",
      title: "Train Smarter — Landscape",
      description: "1200×628 OG / Facebook / LinkedIn share card.",
      size: "1200×628",
      copy: "The AI training app that actually programs for you.",
      asset: brandedLandscapeSvg("TRAIN SMARTER", "AI-built programs that adapt to you", code),
    },
    {
      id: "graphic-coach-landscape",
      category: "graphic",
      title: "Coach OS — Landscape",
      description: "1200×628 share card for coach pitches and blog headers.",
      size: "1200×628",
      copy: "Run your coaching business in one app.",
      asset: brandedLandscapeSvg("COACH OS", "Programs · billing · form audits", code),
    },
    ...AFFILIATE_TEXT_CREATIVES,
  ];
}

// Text-only creatives don't need personalization at the asset level —
// the {{shareUrl}} placeholder is swapped client-side. Kept separate so
// the banner builder above stays focused.
const AFFILIATE_TEXT_CREATIVES: AffiliateCreative[] = [
  {
    id: "email-launch",
    category: "email",
    title: "Launch Email",
    description: "First-touch email to your list — explains Aithos.Fit in 90 seconds.",
    copy: [
      "Subject: The training app I won't shut up about",
      "",
      "Hey — quick one. I've been using Aithos.Fit for the last few weeks and it's the first AI training app that actually understands progressive overload.",
      "",
      "It builds you a program from scratch, adjusts it after every session based on your bar speed and RPE, and the recovery score is freakishly accurate.",
      "",
      "Use my link to get 20% off your first 3 months: {{shareUrl}}",
      "",
      "Try it for a week. If you don't notice a difference, cancel — no questions.",
    ].join("\n"),
  },
  {
    id: "email-followup",
    category: "email",
    title: "Followup Email",
    description: "Send 3–5 days after the launch email to non-clickers.",
    copy: [
      "Subject: Did you grab your Aithos.Fit discount?",
      "",
      "Wanted to bump this in case it got buried. The 20%-off-3-months link is still live: {{shareUrl}}",
      "",
      "Couple things people have asked me:",
      "  • Yes, it imports your existing program",
      "  • Yes, the form audit works on phone-shot videos",
      "  • Yes, the coach plan handles billing too",
      "",
      "Worth 10 minutes to set up.",
    ].join("\n"),
  },
  {
    id: "social-tweet-pr",
    category: "social",
    title: "Twitter / X — PR brag",
    description: "Short post for the moment you hit a personal record.",
    copy: "Hit a 5kg PR today. The auto-deload week from Aithos.Fit is doing real work. {{shareUrl}}",
  },
  {
    id: "social-tweet-coach",
    category: "social",
    title: "Twitter / X — Coach pitch",
    description: "Short post aimed at fellow coaches.",
    copy: "Coaches: Aithos.Fit runs my whole roster — programming, billing, form audits, RPE intake. Happy to share my affiliate link if you want to try it: {{shareUrl}}",
  },
  {
    id: "social-tiktok-script",
    category: "social",
    title: "TikTok / Reels — 30s script",
    description: "Short-form video script for first-touch awareness.",
    copy: [
      "Hook (0–3s): \"This AI just programmed me a 12-week peak in 90 seconds.\"",
      "Body (3–20s): Walk through your dashboard / a session — call out the auto-deload, the bar-speed feedback, the recovery score.",
      "CTA (20–30s): \"Link in bio. 20% off your first 3 months.\"",
    ].join("\n"),
  },
];

// ── Commission filtering & export ─────────────────────────────────────────────
export interface CommissionFilter {
  status?: "pending" | "paid" | "clawed_back";
  kind?: "recurring" | "lifetime" | "trial_bonus" | "override" | "adjustment";
  from?: Date;
  to?: Date;
  limit?: number;
  offset?: number;
}
export type CommissionEventWithCustomer = CommissionEvent & { referredCustomer: string | null };
// Stable, non-reversible label so we never leak the actual user id.
function anonymizeCustomerId(userId: string | null | undefined): string | null {
  if (!userId) return null;
  const h = crypto.createHash("sha1").update(userId).digest("hex").slice(0, 6).toUpperCase();
  return `Member #${h}`;
}
export async function listAffiliateCommissions(affiliateId: number, filter: CommissionFilter = {}): Promise<{ rows: CommissionEventWithCustomer[]; total: number }> {
  const conds: SQL[] = [eq(commissionEvents.affiliateId, affiliateId)];
  if (filter.status) conds.push(eq(commissionEvents.status, filter.status));
  if (filter.kind) conds.push(eq(commissionEvents.kind, filter.kind));
  if (filter.from) conds.push(gte(commissionEvents.createdAt, filter.from));
  if (filter.to) conds.push(lte(commissionEvents.createdAt, filter.to));
  const where = and(...conds);
  const limit = Math.max(1, Math.min(500, filter.limit ?? 100));
  const offset = Math.max(0, filter.offset ?? 0);
  const [rows, totalRow] = await Promise.all([
    db.select().from(commissionEvents).where(where).orderBy(desc(commissionEvents.createdAt)).limit(limit).offset(offset),
    db.select({ c: sql<number>`count(*)::int` }).from(commissionEvents).where(where),
  ]);
  const signupIds = Array.from(new Set(rows.map(r => r.attributedSignupId).filter((x): x is number => x != null)));
  const userBySignup = new Map<number, string>();
  if (signupIds.length > 0) {
    const sigRows = await db
      .select({ id: attributedSignups.id, referredUserId: attributedSignups.referredUserId })
      .from(attributedSignups)
      .where(inArray(attributedSignups.id, signupIds));
    for (const s of sigRows) userBySignup.set(s.id, s.referredUserId);
  }
  const labelByUser = new Map<string, string>();
  for (const uid of userBySignup.values()) {
    if (!labelByUser.has(uid)) labelByUser.set(uid, anonymizeCustomerId(uid)!);
  }
  return {
    rows: rows.map(r => {
      const uid = r.attributedSignupId != null ? userBySignup.get(r.attributedSignupId) : undefined;
      const label = uid ? (labelByUser.get(uid) ?? null) : (r.sourceCustomerId ? anonymizeCustomerId(r.sourceCustomerId) : null);
      return { ...r, referredCustomer: label };
    }),
    total: Number(totalRow[0]?.c ?? 0),
  };
}
export function commissionsToCsv(rows: CommissionEventWithCustomer[]): string {
  const header = "id,kind,status,amount_cents,basis_cents,rate_pct,month_index,source_invoice_id,referred_customer,payable_at,paid_at,created_at,note\n";
  const csv = rows.map(r => [
    r.id,
    r.kind,
    r.status,
    r.amountCents,
    r.basisCents,
    r.ratePct,
    r.monthIndex ?? "",
    r.sourceInvoiceId ?? "",
    r.referredCustomer ?? "",
    r.payableAt?.toISOString() ?? "",
    r.paidAt?.toISOString() ?? "",
    r.createdAt?.toISOString() ?? "",
    (r.note ?? "").replace(/[",\n]/g, " "),
  ].map(v => String(v).replace(/[",\n]/g, " ")).join(",")).join("\n");
  return header + csv;
}
export async function getAdminInsights(windowDays: number = 30): Promise<AdminInsights> {
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

  // Top-10 by sum(basis_cents) on recurring commissions in the trailing
  // window — that's the closest analogue to "MRR generated" for the
  // affiliate. We also surface the affiliate's commission earned in the
  // same window so the panel doubles as a leaderboard.
  const topRows = await db
    .select({
      affiliateId: commissionEvents.affiliateId,
      mrrGeneratedCents: sql<number>`coalesce(sum(case when ${commissionEvents.kind} = 'recurring' then ${commissionEvents.basisCents} else 0 end), 0)::int`,
      commissionCents: sql<number>`coalesce(sum(${commissionEvents.amountCents}), 0)::int`,
    })
    .from(commissionEvents)
    .where(gte(commissionEvents.createdAt, since))
    .groupBy(commissionEvents.affiliateId)
    .orderBy(desc(sql`coalesce(sum(case when ${commissionEvents.kind} = 'recurring' then ${commissionEvents.basisCents} else 0 end), 0)`))
    .limit(10);

  const ids = topRows.map(r => r.affiliateId);
  const affiliateRows = ids.length
    ? await db.select().from(affiliates).where(inArray(affiliates.id, ids))
    : [];
  const byId = new Map(affiliateRows.map(a => [a.id, a]));

  const topByMrr = topRows
    .map(r => {
      const a = byId.get(r.affiliateId);
      if (!a) return null;
      return {
        affiliateId: a.id,
        code: a.code,
        userId: a.userId,
        isCoach: a.isCoach,
        tier: a.tier,
        activeReferrals: a.activeReferralCount,
        mrrGeneratedCents: r.mrrGeneratedCents,
        commissionCents: r.commissionCents,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Funnel — counts in the same trailing window.
  const [{ clicks }] = await db
    .select({ clicks: sql<number>`count(*)::int` })
    .from(referralClicks)
    .where(gte(referralClicks.createdAt, since));
  const [{ signups }] = await db
    .select({ signups: sql<number>`count(*)::int` })
    .from(attributedSignups)
    .where(gte(attributedSignups.attributedAt, since));
  const [{ paidSignups }] = await db
    .select({ paidSignups: sql<number>`count(*)::int` })
    .from(attributedSignups)
    .where(and(
      gte(attributedSignups.attributedAt, since),
      isNotNull(attributedSignups.firstPaidAt),
    ));
  const [{ commissionCents }] = await db
    .select({ commissionCents: sql<number>`coalesce(sum(${commissionEvents.amountCents}), 0)::int` })
    .from(commissionEvents)
    .where(gte(commissionEvents.createdAt, since));

  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);
  return {
    windowDays,
    topByMrr,
    funnel: {
      clicks,
      signups,
      paidSignups,
      commissionCents,
      clickToSignupPct: pct(signups, clicks),
      signupToPaidPct: pct(paidSignups, signups),
    },
  };
}
