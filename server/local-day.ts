import type { Request } from "express";

// The client sends its IANA time zone on every API call (X-Timezone). Use it
// for "today" so an athlete logging at 9pm in Houston writes to their own
// day, not tomorrow's UTC date. Falls back to UTC when the header is absent
// or not a real zone.
const valid = new Map<string, boolean>();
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
