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
