// Task #397 — Unit conversion + display helpers driven by user preferences.
// Canonical storage units inside the codebase remain pounds (lb) for weight
// and miles (mi) for distance — these helpers translate at the display
// boundary so existing data math doesn't need to change.

export type WeightUnit = "lb" | "kg";
import { asDate } from "@/lib/dates";
export type DistanceUnit = "mi" | "km";
export type TimeFormat = "12h" | "24h";

const LB_PER_KG = 2.20462262185;
const KM_PER_MI = 1.609344;

export function lbToKg(lb: number): number { return lb / LB_PER_KG; }
export function kgToLb(kg: number): number { return kg * LB_PER_KG; }
export function miToKm(mi: number): number { return mi * KM_PER_MI; }
export function kmToMi(km: number): number { return km / KM_PER_MI; }

export function formatWeight(
  lb: number | null | undefined,
  unit: WeightUnit,
  opts: { decimals?: number; suffix?: boolean } = {},
): string {
  if (lb == null || !Number.isFinite(lb)) return "—";
  const decimals = opts.decimals ?? (unit === "kg" ? 1 : 0);
  const value = unit === "kg" ? lbToKg(lb) : lb;
  const suffix = opts.suffix === false ? "" : ` ${unit}`;
  return `${value.toFixed(decimals)}${suffix}`;
}

export function formatDistance(
  mi: number | null | undefined,
  unit: DistanceUnit,
  opts: { decimals?: number; suffix?: boolean } = {},
): string {
  if (mi == null || !Number.isFinite(mi)) return "—";
  const decimals = opts.decimals ?? 1;
  const value = unit === "km" ? miToKm(mi) : mi;
  const suffix = opts.suffix === false ? "" : ` ${unit}`;
  return `${value.toFixed(decimals)}${suffix}`;
}

export function formatTime(date: Date | string | number, format: TimeFormat): string {
  const d = date instanceof Date ? date : asDate(date);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: format === "12h",
  });
}

export const weightUnitLabel = (u: WeightUnit) => (u === "kg" ? "kg" : "lb");
export const distanceUnitLabel = (u: DistanceUnit) => (u === "km" ? "km" : "mi");
