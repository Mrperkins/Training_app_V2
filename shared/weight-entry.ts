/**
 * Weight entry in the athlete's own unit.
 *
 * The workout logger keeps every set's weight in pounds (the canonical unit:
 * `set_logs.weight`, progression, load caps). An athlete who chose kilograms
 * sees kilograms everywhere else on the screen, so she types kilograms too.
 * These helpers translate at the input boundary only:
 *
 *  - `lbToEntryText` turns a stored/autofilled pound value into what the field
 *    shows (kg: at most one decimal, no trailing ".0");
 *  - `entryTextToLb` turns what she typed into the pound value that is saved.
 *
 * Round trip: 60 typed as kg → 132.277 lb saved → shown as 60 again.
 */

export type EntryWeightUnit = "lb" | "kg";

export const LB_PER_KG = 2.20462262185;

/** One kilogram decimal is finer than any plate; 3 lb decimals keep it exact on the way back. */
function roundTo(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/** Text the weight field shows for a pound value ("" when there is none). */
export function lbToEntryText(lb: string | number | null | undefined, unit: EntryWeightUnit): string {
  if (lb == null) return "";
  const s = String(lb).trim();
  if (s === "") return "";
  if (unit === "lb") return s;
  const n = Number(s);
  if (!Number.isFinite(n)) return "";
  const kg = n / LB_PER_KG;
  // Plate-sized kilograms (61.25, 62.5) show as typed; anything else (a
  // converted pound load) to one decimal, like the rest of the screen.
  const quarter = Math.round(kg * 4) / 4;
  if (Math.abs(kg - quarter) < 0.005) return String(quarter);
  return String(roundTo(kg, 1));
}

/** Pound value (as the logger's string state) for what she typed ("" when blank or not a number). */
export function entryTextToLb(text: string, unit: EntryWeightUnit): string {
  const s = text.trim();
  if (s === "") return "";
  if (unit === "lb") return text;
  const n = Number(s);
  if (!Number.isFinite(n)) return "";
  return String(roundTo(n * LB_PER_KG, 3));
}

/**
 * Whether the field's text already stands for this pound value. The field
 * keeps her own text while she types ("60." or "6") and only takes a new
 * value when the pounds changed from outside (autofill, "Same weight", Redo).
 */
export function entryMatchesLb(text: string, lb: string, unit: EntryWeightUnit): boolean {
  const fromText = entryTextToLb(text, unit);
  const stored = String(lb).trim();
  if (fromText === "" || stored === "") return fromText === "" && stored === "";
  // Compared in pounds, so any precision she types (61.25 kg) is kept.
  return Math.abs(Number(fromText) - Number(stored)) < 0.005;
}

/** Spoken unit for the voice coach. */
export function spokenUnit(unit: EntryWeightUnit): string {
  return unit === "kg" ? "kilograms" : "pounds";
}

/** Spoken weight in her unit ("60 kilograms", "135 pounds"). */
export function spokenWeight(lb: number, unit: EntryWeightUnit): string {
  const v = unit === "kg" ? roundTo(lb / LB_PER_KG, 1) : roundTo(lb, 1);
  return `${v} ${spokenUnit(unit)}`;
}

/**
 * A stored pound load as read-only text in her unit (no unit suffix): kg as
 * the logger field shows it (plate values as typed: 61.25, 62.5), lb to a
 * plate quarter or one decimal. A kilogram load viewed in pounds read
 * "132.277"; it reads 132.3 now, and a plate-sized kg value no longer rounds
 * to a load she can't make (61.25 read "61.3").
 */
export function formatLoad(lb: number | string | null | undefined, unit: EntryWeightUnit): string {
  const n = Number(lb ?? 0);
  if (!Number.isFinite(n)) return "0";
  if (unit === "kg") return lbToEntryText(n, "kg") || "0";
  const quarter = Math.round(n * 4) / 4;
  if (Math.abs(n - quarter) < 0.005) return String(quarter);
  return String(roundTo(n, 1));
}
