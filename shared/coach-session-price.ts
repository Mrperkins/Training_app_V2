/**
 * The price of one 1:1 session with a coach: what the marketplace, her page
 * and booking show, and what checkout charges.
 *
 *   - Her active "single session" package (per session) is the price,
 *     including $0: a free session is booked with no checkout.
 *   - Without one, the older profile field (`sessionRateCents`) stands in when
 *     it is set above 0 (the settings form saves an empty rate as null).
 *   - Then her cheapest other *paid* per-session package. Only a package
 *     she calls a single session makes a session free: a $0 custom
 *     per-session rate beside a $120 one priced every session at $0 until
 *     2026-12-28 (Session B on #92).
 *   - Otherwise null: she has no session price, so nothing is bookable or
 *     charged. A pack or a monthly plan is never the price of one session
 *     (a 10-session pack at $500 was charged for a single session).
 *
 * Until 2026-12-27 a $0 single package was skipped, so a free session was
 * checked out at another package's price (Session B on #84).
 */
export type SessionRate = { kind: string; cadence: string; priceCents: number; isActive?: boolean | null };

export function sessionPriceFrom(rates: readonly SessionRate[], legacyCents: number | null | undefined): number | null {
  const perSession = rates.filter((r) => r.isActive !== false && r.cadence === "per_session" && Number.isInteger(r.priceCents) && r.priceCents >= 0);
  const single = perSession.find((r) => r.kind === "single");
  if (single) return single.priceCents;
  if (legacyCents != null && legacyCents > 0) return legacyCents;
  const paid = perSession.filter((r) => r.priceCents > 0);
  return paid.length ? Math.min(...paid.map((r) => r.priceCents)) : null;
}

/**
 * She sells only packs or plans: no session price, but paid packages. A single
 * session can't be booked then (it would be booked with no charge). A coach
 * with no prices at all still takes requests and agrees terms herself, as
 * before. Codex on #91.
 */
export function sellsOnlyPackages(rates: readonly SessionRate[], legacyCents: number | null | undefined): boolean {
  return sessionPriceFrom(rates, legacyCents) === null && rates.some((r) => r.isActive !== false && r.priceCents > 0);
}

/** "Free session", "$80 a session", or null when she has no session price. */
export function sessionPriceLabel(cents: number | null | undefined): string | null {
  if (cents == null) return null;
  if (cents === 0) return "Free session";
  return `$${Math.round(cents / 100)} a session`;
}
