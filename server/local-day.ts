import type { Request } from "express";

// The client sends its IANA time zone on every API call (X-Timezone). Use it
// for "today" so an athlete logging at 9pm in Houston writes to their own
// day, not tomorrow's UTC date. Falls back to UTC when the header is absent
// or not a real zone.
const valid = new Map<string, boolean>();
export function isTimeZone(tz: string): boolean { return isZone(tz); }
function isZone(tz: string): boolean {
  if (valid.has(tz)) return valid.get(tz)!;
  let ok = false;
  try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); ok = true; } catch { ok = false; }
  if (valid.size < 1000) valid.set(tz, ok);
  return ok;
}

export function tzOf(req: Request): string {
  const tz = String(req.get("x-timezone") || "").trim();
  return tz && tz.length < 64 && isZone(tz) ? tz : "UTC";
}

/** YYYY-MM-DD for `at` (default now) in the requester's time zone. */
export function dayKeyFor(req: Request, at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tzOf(req), year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** YYYY-MM-DD for `at` in a given IANA zone (UTC when missing/invalid). */
export function dayKeyIn(tz: string | null | undefined, at: Date = new Date()): string {
  const zone = tz && isZone(tz) ? tz : "UTC";
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

// ── Remember each user's zone for background jobs ──────────────────────
// Writes at most once per user per process when the reported zone changes.
const seen = new Map<string, string>();
let dbMod: Promise<{ db: any; userProfiles: any; eq: any }> | null = null;
const loadDb = () => (dbMod ??= Promise.all([import("./db"), import("@shared/schema"), import("drizzle-orm")])
  .then(([d, s, o]) => ({ db: (d as any).db, userProfiles: (s as any).userProfiles, eq: (o as any).eq })));

export function rememberTimeZone(req: Request, _res: unknown, next: () => void) {
  next();
  const userId: string | undefined = (req as any).user?.claims?.sub;
  const raw = String(req.get("x-timezone") || "").trim();
  if (!userId || !raw || raw.length >= 64 || !isZone(raw) || seen.get(userId) === raw) return;
  seen.set(userId, raw);
  if (seen.size > 50_000) seen.clear();
  loadDb().then(({ db, userProfiles, eq }) =>
    db.update(userProfiles).set({ timeZone: raw }).where(eq(userProfiles.userId, userId)),
  ).catch(() => seen.delete(userId));
}

/** The user's local day, from their stored zone (UTC if never reported). */
export async function userDayKey(userId: string, at: Date = new Date()): Promise<string> {
  try {
    const { db, userProfiles, eq } = await loadDb();
    const [row] = await db.select({ tz: userProfiles.timeZone }).from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
    return dayKeyIn(row?.tz ?? seen.get(userId), at);
  } catch {
    return dayKeyIn(seen.get(userId), at);
  }
}
