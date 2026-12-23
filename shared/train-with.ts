// Train With (creator channels) and Battle Buddies — the pure rules, no I/O.
// Shared by server/train-with.ts and the client so prices, scaling and scores
// are computed the same way everywhere.

// ── Creator add-on pricing and revenue share ────────────────────────────────

/** Monthly add-on price bounds a creator may set, in cents. */
export const ADDON_MIN_CENTS = 299;
export const ADDON_MAX_CENTS = 1999;
export const ADDON_DEFAULT_CENTS = 799;
/** Aithōs's share of each add-on payment. The creator keeps the rest. */
export const PLATFORM_FEE_PERCENT = 30;

export function clampAddonPrice(cents: number): number {
  if (!Number.isFinite(cents)) return ADDON_DEFAULT_CENTS;
  return Math.min(ADDON_MAX_CENTS, Math.max(ADDON_MIN_CENTS, Math.round(cents)));
}

/**
 * What one add-on payment splits into. Stripe's card fee (2.9% + 30¢) is
 * taken from Aithōs's application fee on a destination charge, so the
 * creator receives exactly their percentage of the price.
 */
export function addonSplit(priceCents: number, feePercent = PLATFORM_FEE_PERCENT): {
  creatorCents: number; platformCents: number; processingCents: number; platformNetCents: number;
} {
  const platformCents = Math.round(priceCents * feePercent / 100);
  const creatorCents = priceCents - platformCents;
  const processingCents = Math.round(priceCents * 0.029) + 30;
  return { creatorCents, platformCents, processingCents, platformNetCents: platformCents - processingCents };
}

export function formatCents(cents: number): string {
  const d = cents / 100;
  return `$${d % 1 === 0 ? d.toFixed(0) : d.toFixed(2)}`;
}

// ── Load scaling: follow the plan, not the weights ──────────────────────────

/** Epley estimated one-rep max. */
export function estimate1rm(weight: number, reps: number): number {
  if (!(weight > 0) || !(reps > 0)) return 0;
  if (reps === 1) return weight;
  return weight * (1 + Math.min(reps, 15) / 30);
}

export function roundToPlate(kgOrLb: number, step = 2.5): number {
  return Math.max(0, Math.round(kgOrLb / step) * step);
}

/**
 * The follower's load for one of the creator's sets: same relative intensity
 * (creator's set as a share of the creator's estimated max), applied to the
 * follower's own estimated max. Returns null when either max is unknown, so
 * the UI falls back to an effort target instead of a guessed number.
 */
export function scaleLoad(opts: {
  creatorWeight: number; creatorE1rm: number | null; followerE1rm: number | null; step?: number;
}): { weight: number; percent: number } | null {
  const { creatorWeight, creatorE1rm, followerE1rm } = opts;
  if (!(creatorWeight > 0) || !creatorE1rm || !followerE1rm) return null;
  const pct = Math.min(1, Math.max(0.3, creatorWeight / creatorE1rm));
  return { weight: roundToPlate(pct * followerE1rm, opts.step ?? 2.5), percent: Math.round(pct * 100) };
}

/** Today's readiness trims the creator's volume for this follower. */
export function readinessAdjustSets(sets: number, readiness: number | null): { sets: number; note: string | null } {
  if (readiness == null || !Number.isFinite(readiness)) return { sets, note: null };
  if (readiness < 40) return { sets: Math.max(1, Math.round(sets * 0.5)), note: "Low readiness today: half the sets, keep it light." };
  if (readiness < 60) return { sets: Math.max(1, sets - 1), note: "Readiness is below your normal: one set fewer per exercise." };
  return { sets, note: null };
}

// ── Battle buddies ──────────────────────────────────────────────────────────

/** Most buddies one person can have at once (a squad). */
export const MAX_BUDDIES = 5;
/** Sessions a week that count as "on plan" when someone has no program. */
export const DEFAULT_WEEKLY_PLAN = 3;

/** Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
export function weekKey(d: Date): string {
  const day = d.getUTCDay();
  const diff = (day + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff)).toISOString().slice(0, 10);
}

function prevWeekKey(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  return new Date(d.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
}

/** Share of this week's planned sessions done, 0–100. */
export function planCompletion(sessions: number, planned: number | null | undefined): number {
  const p = planned && planned > 0 ? planned : DEFAULT_WEEKLY_PLAN;
  return Math.min(100, Math.round((sessions / p) * 100));
}

/**
 * Consecutive weeks in which BOTH buddies hit their own plan. The current
 * week counts once both have hit it; until then the streak runs to last week.
 */
export function buddyStreakWeeks(opts: {
  a: Record<string, number>; aPlanned: number | null;
  b: Record<string, number>; bPlanned: number | null;
  now?: Date; maxWeeks?: number;
}): number {
  const hit = (sessions: Record<string, number>, planned: number | null, key: string) =>
    planCompletion(sessions[key] ?? 0, planned) >= 100;
  let key = weekKey(opts.now ?? new Date());
  if (!(hit(opts.a, opts.aPlanned, key) && hit(opts.b, opts.bPlanned, key))) key = prevWeekKey(key);
  let streak = 0;
  for (let i = 0; i < (opts.maxWeeks ?? 52); i++) {
    if (hit(opts.a, opts.aPlanned, key) && hit(opts.b, opts.bPlanned, key)) { streak++; key = prevWeekKey(key); }
    else break;
  }
  return streak;
}

/**
 * Weekly head-to-head. Scored on each person's own plan, so a beginner can
 * beat a heavier lifter: plan completion (0–100) plus 10 per personal record
 * this week (PR bonus capped at 30).
 */
export function headToHeadScore(completionPct: number, prsThisWeek: number): number {
  return Math.round(Math.min(100, Math.max(0, completionPct)) + Math.min(30, Math.max(0, prsThisWeek) * 10));
}

export type ShareLevel = "sessions" | "lifts";

// ── Nutrition follow-along ──────────────────────────────────────────────────

/** Nobody is scaled to a day below this, whatever the creator eats. */
export const CALORIE_FLOOR = 1200;
export const NUTRITION_MIN_AGE = 18;

/**
 * Portion multiplier for a creator's day of meals: the follower eats the same
 * meals sized to their own target. Clamped so portions stay recognisable.
 */
export function portionFactor(creatorDayCalories: number, followerTargetCalories: number | null | undefined): number {
  if (!(creatorDayCalories > 0)) return 1;
  const target = Math.max(CALORIE_FLOOR, followerTargetCalories && followerTargetCalories > 0 ? followerTargetCalories : 2000);
  return Math.min(2, Math.max(0.5, Math.round((target / creatorDayCalories) * 20) / 20));
}

export function nutritionAllowed(age: number | null | undefined): boolean {
  return age == null || age >= NUTRITION_MIN_AGE;
}

// ── Creator channels ────────────────────────────────────────────────────────

export const CREATOR_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;
export const RESERVED_SLUGS = new Set(["new", "studio", "me", "admin", "api", "search", "top", "live", "following"]);

export function normalizeSlug(input: string): string {
  return input.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
}

export function isValidSlug(slug: string): boolean {
  return CREATOR_SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** A channel can go live once it has a name, a slug and a fallback program. */
export function channelReadiness(c: { displayName?: string | null; slug?: string | null; programId?: number | null }): string[] {
  const missing: string[] = [];
  if (!c.displayName?.trim()) missing.push("Channel name");
  if (!c.slug || !isValidSlug(c.slug)) missing.push("Channel link");
  if (!c.programId) missing.push("A base program followers can run any day you don't post");
  return missing;
}

/** Follow statuses that grant access to a channel. */
export const LIVE_FOLLOW_STATUSES = ["active", "trialing", "past_due", "comp"] as const;
export function followIsLive(status: string | null | undefined): boolean {
  return (LIVE_FOLLOW_STATUSES as readonly string[]).includes(status ?? "");
}

// ── Live sessions ───────────────────────────────────────────────────────────

/** A live session nobody ended is treated as over after this long. */
export const LIVE_MAX_HOURS = 4;

export function liveIsActive(l: { startedAt: Date | string; endedAt: Date | string | null } | null | undefined, now = new Date()): boolean {
  if (!l || l.endedAt) return false;
  return now.getTime() - new Date(l.startedAt).getTime() < LIVE_MAX_HOURS * 3_600_000;
}
