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
