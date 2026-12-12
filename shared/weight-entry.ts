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
  return String(roundTo(n / LB_PER_KG, 1));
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
  const shown = lbToEntryText(lb, unit);
  const typed = text.trim();
  if (typed === "" || shown === "") return typed === "" && shown === "";
  // Compared in her unit at the field's precision: 45.4 kg stands for 100 lb.
  return Math.abs(Number(typed) - Number(shown)) < 1e-9;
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
