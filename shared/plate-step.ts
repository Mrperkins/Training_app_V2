/**
 * Plate steps for prescribed loads, in the athlete's own unit.
 *
 * Loads are stored and computed in pounds (`set_logs.weight`, progression,
 * caps). A suggestion is only useful if she can load it, so it is rounded to
 * a step she can make with the plates in her gym:
 *
 *  - pounds: 5 lb on a barbell (2.5 lb a side), 2.5 lb otherwise;
 *  - kilograms: 2.5 kg on a barbell (1.25 kg a side), 1.25 kg otherwise.
 *
 * Before 2026-12-13 a kilogram athlete's loads were rounded in pound steps,
 * so 135 lb became a suggestion of 61.2 kg, which no plates make.
 *
 * A kilogram result is returned in pounds to 3 decimals, the same precision
 * the logger saves what she types (`shared/weight-entry.ts`), so a suggested
 * 62.5 kg reads back as 62.5 and logs as the same number.
 */

import { LB_PER_KG, type EntryWeightUnit } from "./weight-entry";

export type PlateUnit = EntryWeightUnit;

export function isBarbellEquipment(equipment: string | null | undefined): boolean {
  return !!equipment && equipment.toLowerCase().includes("barbell");
}

/** The plate step in the athlete's unit (5/2.5 lb, 2.5/1.25 kg). */
export function plateStep(equipment: string | null | undefined, unit: PlateUnit): number {
  const barbell = isBarbellEquipment(equipment);
  if (unit === "kg") return barbell ? 2.5 : 1.25;
  return barbell ? 5 : 2.5;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** A pound load rounded to the nearest plate step in her unit, in pounds. */
export function roundLoadLb(lb: number, equipment: string | null | undefined, unit: PlateUnit): number {
  if (!Number.isFinite(lb) || lb <= 0) return 0;
  const step = plateStep(equipment, unit);
  if (unit === "kg") {
    const kg = Math.round(lb / LB_PER_KG / step) * step;
    return round3(kg * LB_PER_KG);
  }
  return Math.round(lb / step) * step;
}

/**
 * The heaviest load on `step` (in her unit) that is not above `lb`, in pounds.
 * A small tolerance absorbs storage precision (a kg load is kept to 3 lb
 * decimals), so 62.5 kg stored as 137.789 lb floors to 62.5, not 61.25.
 * Returns 0 when not even one step fits under `lb`.
 */
function floorToStepLb(lb: number, step: number, unit: PlateUnit): number {
  const perUnit = unit === "kg" ? LB_PER_KG : 1;
  const steps = Math.floor(lb / perUnit / step + 1e-3);
  const v = steps * step;
  if (v <= 0) return 0;
  return unit === "kg" ? round3(v * perUnit) : v;
}

/**
 * A capped load (pain, rehab, readiness, forced deload, transition) on her
 * plates, never above the cap: the cap is a ceiling (`shared/load-cap.ts`).
 * Nearest-plate rounding could put a pain-capped 43.75 kg at 45 kg, about 72%
 * of her 62.5 kg instead of 70%. Lighter than one plate step, the nearest
 * plate is used (there is nothing lighter to load).
 */
export function capLoadLb(lb: number, equipment: string | null | undefined, unit: PlateUnit): number {
  if (!Number.isFinite(lb) || lb <= 0) return 0;
  const floored = floorToStepLb(lb, plateStep(equipment, unit), unit);
  return floored > 0 ? floored : roundLoadLb(lb, equipment, unit);
}

/**
 * A "hold" of what she last lifted: never heavier than that load. Rounded on
 * the small step of her unit (2.5 lb, 1.25 kg), so a load she made with
 * change plates (132.5 lb on a barbell) holds as itself rather than rounding
 * up to 135 after she missed reps, and a kilogram athlete's old pound log
 * (135 lb = 61.23 kg) holds at a kg load (60 kg).
 */
export function heldLoadLb(lastLb: number, equipment: string | null | undefined, unit: PlateUnit): number {
  if (!Number.isFinite(lastLb) || lastLb <= 0) return 0;
  const floored = floorToStepLb(lastLb, plateStep(null, unit), unit);
  return floored > 0 ? floored : roundLoadLb(lastLb, equipment, unit);
}

/**
 * An "increase" from `lastLb`: about 2.5%, at least one plate step, on a
 * plate. Rounding 2.5% of a light load to the nearest step can land back on
 * the same weight (80 lb → 82 → 80), which read "Time to increase" next to an
 * unchanged number.
 */
export function increasedLoadLb(lastLb: number, equipment: string | null | undefined, unit: PlateUnit, pct = 0.025): number {
  if (!Number.isFinite(lastLb) || lastLb <= 0) return 0;
  const step = plateStep(equipment, unit);
  const perUnit = unit === "kg" ? LB_PER_KG : 1;
  const toLb = (v: number) => (unit === "kg" ? round3(v * perUnit) : v);
  // In her unit, on a plate.
  let next = Math.round((lastLb * (1 + pct)) / perUnit / step) * step;
  // Strictly above what she lifted (her last load may sit between plates).
  while (toLb(next) <= lastLb + 0.001) next += step;
  return toLb(next);
}
