// Date-only strings ("2026-10-19") are calendar days, not instants.
// `new Date("2026-10-19")` parses as UTC midnight, which is the evening of
// Oct 18 anywhere west of Greenwich, so every such date rendered a day early.
// asDate() reads a bare YYYY-MM-DD as local noon and passes anything else
// (timestamps, Date objects, epoch numbers) straight to `new Date`.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function asDate(v: string | number | Date | null | undefined): Date {
  if (typeof v === "string" && DATE_ONLY.test(v)) return new Date(`${v}T12:00:00`);
  return new Date(v as any);
}

// Calendar-day key (YYYY-MM-DD) in the user's local time. Use this instead of
// `new Date().toISOString().slice(0, 10)`, which is the UTC day and flips to
// tomorrow every evening in the Americas.
export function dateKey(d: Date = new Date()): string {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
export const todayKey = (): string => dateKey();

/** The browser's IANA time zone, sent to the API so the server's "today" matches. */
export function timeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; }
}
