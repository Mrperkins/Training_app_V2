// Task #265 / #276 — Shared Energy Availability snapshot service.
//
// Lifted out of routes.ts so the coach-alert-engine can call it directly
// without circular import via the request layer. EA = (intake − exercise) /
// fat-free mass (kg), averaged over a rolling 7-day window. See
// `energyAvailability` in algorithms.ts for the tier classification math.

import { storage } from "./storage";
import { energyAvailability, type EnergyAvailabilityResult } from "./algorithms";

const KCAL_PER_MIN_RESISTANCE = 6;
const LB_TO_KG = 0.453592;

function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Compute the rolling 7-day Energy Availability snapshot for a user.
 * Returns the result object even when there's insufficient data so callers
 * can branch on `tier === "insufficient_data"` without try/catch noise.
 *
 * Side effect: every successful computation upserts a row into
 * `energy_availability_snapshots` keyed on (user_id, today's local date).
 * This gives the alert engine, coach trend chart, and downstream rules a
 * persistent rolling history without re-walking 7 days of nutrition +
 * workout logs on every read. Set `persist: false` for read-only previews.
 */
export async function computeEnergyAvailabilityForUser(
  userId: string,
  opts: { persist?: boolean } = {},
): Promise<EnergyAvailabilityResult> {
  const persist = opts.persist !== false;
  const profile = await storage.getUserProfile(userId);
  const ffmLb = profile?.fatFreeMassLb ?? null;

  const today = new Date();
  const dayMap = new Map<string, { intake: number; exercise: number }>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    dayMap.set(localDateKey(d), { intake: 0, exercise: 0 });
  }

  const allLogs = await storage.getAllNutritionLogs(userId);
  for (const l of allLogs) {
    if (!l.logDate) continue;
    const slot = dayMap.get(l.logDate);
    if (slot) slot.intake += l.calories || 0;
  }

  const workouts = await storage.getAllWorkoutLogs(userId);
  for (const w of workouts) {
    if (!w.completedAt) continue;
    const slot = dayMap.get(localDateKey(new Date(w.completedAt)));
    if (slot) slot.exercise += (w.duration ?? 0) * KCAL_PER_MIN_RESISTANCE;
  }

  const days = Array.from(dayMap.entries()).map(([date, v]) => ({
    date,
    intakeKcal: v.intake,
    exerciseKcal: v.exercise,
  }));

  const result = energyAvailability({
    days,
    fatFreeMassLb: ffmLb ?? 0,
  });

  if (persist) {
    try {
      const daysCounted = days.filter(d => d.intakeKcal > 0).length;
      const totalIntake = days.reduce((s, d) => s + d.intakeKcal, 0);
      const totalExercise = days.reduce((s, d) => s + d.exerciseKcal, 0);
      const ffmKg = ffmLb ? Math.round(ffmLb * LB_TO_KG * 10) / 10 : 0;
      await storage.upsertEnergyAvailabilitySnapshot({
        userId,
        snapshotDate: localDateKey(today),
        ea: result.ea,
        tier: result.tier,
        daysCounted,
        fatFreeMassKg: ffmKg,
        avgIntakeKcal: daysCounted > 0 ? Math.round(totalIntake / daysCounted) : 0,
        avgExerciseKcal: daysCounted > 0 ? Math.round(totalExercise / daysCounted) : 0,
      });
    } catch (err) {
      // Snapshot persistence is best-effort — never block the EA read.
      console.error("[ea] snapshot upsert failed for", userId, err);
    }
  }

  return result;
}

/**
 * Task #276 — Recomp pathway weekly volume cap.
 *
 * When EA enters the clinical Low band (<30 kcal/kg FFM/day) we recommend a
 * 25% reduction in weekly resistance volume to halt the energy-deficit
 * spiral while the athlete and coach restore intake. Only applies on the
 * Recomp pathway — other pathways get the alert + banner but aren't
 * automatically capped (their progression engines handle that themselves).
 *
 * Returns null when the cap doesn't apply.
 */
export const RECOMP_LOW_EA_VOLUME_CAP_PCT = 25;
// Interconnection upgrade: clinical Low-EA is a whole-athlete safety signal,
// not a recomp-only concern. Every pathway now gets an automatic volume cap so
// a fat-loss or hypertrophy athlete in an energy crisis is protected without
// waiting on a coach. Recomp keeps its original 25% (its whole premise is
// running near maintenance, so the deficit is more alarming); other pathways
// use a slightly gentler 20%. rehab/postpartum already prescribe conservative
// volume via their own engines, so the cap stacks but rarely binds.
export const DEFAULT_LOW_EA_VOLUME_CAP_PCT = 20;
export interface RecompVolumeCap {
  pct: number;
  reason: string;
  appliesUntilEaRecovers: true;
}
export function lowEaVolumeCapForPathway(
  pathway: string | null | undefined,
  eaTier: string,
): RecompVolumeCap | null {
  if (eaTier !== "low_clinical") return null;
  const pct = pathway === "recomp" ? RECOMP_LOW_EA_VOLUME_CAP_PCT : DEFAULT_LOW_EA_VOLUME_CAP_PCT;
  return {
    pct,
    reason: `Energy Availability has dropped below 30 kcal/kg FFM/day. Weekly resistance volume is capped ${pct}% until intake comes up — chronic Low EA suppresses recovery, hormones, and adaptation.`,
    appliesUntilEaRecovers: true,
  };
}
// Back-compat alias — older call sites import `recompVolumeCapForLowEa`.
export const recompVolumeCapForLowEa = lowEaVolumeCapForPathway;

/**
 * Task #276 — Athlete-side automatic volume cap lookup.
 *
 * Reads the athlete's pathway + the latest persisted EA snapshot (no
 * recomputation — keeps athlete-facing endpoints fast) and returns the
 * cap when applicable. The athlete's prescribed sets are then reduced by
 * the cap pct (floor 1) before being returned to the UI. This is the
 * "automatic enforcement" path: it bypasses coach approval entirely so
 * the energy crisis is contained the moment EA drops, without waiting on
 * a human to dismiss progression suggestions.
 *
 * Returns null when no cap applies — caller should leave sets untouched.
 */
export async function getActiveLowEaCapForUser(userId: string): Promise<RecompVolumeCap | null> {
  try {
    const profile = await storage.getUserProfile(userId);
    const latest = await storage.getLatestEnergyAvailabilitySnapshot(userId);
    if (!latest) return null;
    return lowEaVolumeCapForPathway(profile?.pathway, latest.tier);
  } catch (err) {
    console.error("[ea] active-cap lookup failed for", userId, err);
    return null;
  }
}

/**
 * Reduce a prescribed set count by the active Low-EA cap. Always returns
 * a non-null `sets` integer (≥1). When `cap` is null, returns the input
 * unchanged. Set-only enforcement protects the load skill the athlete
 * already owns — we cut weekly tonnage, not load.
 */
export function applyLowEaCapToSets(sets: number, cap: RecompVolumeCap | null): number {
  if (!cap || sets <= 0) return sets;
  return Math.max(1, Math.floor(sets * (1 - cap.pct / 100)));
}
