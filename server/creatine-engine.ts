/**
 * server/creatine-engine.ts
 *
 * Creatine loading-phase scheduler. Computes daily dosage and current phase from start date + bodyweight per shared/creatine-phase rules.
 */

function clamp(x: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, x));
}

function effectiveK(opts: {
  baseK: number;
  dailyDoseG: number;
  referenceDoseG?: number;
  maxDoseG?: number;
  kScaleCap?: number;
}): number {
  const { baseK, dailyDoseG, referenceDoseG = 20, maxDoseG = 30, kScaleCap = 1.35 } = opts;
  const dose = clamp(dailyDoseG, 0, maxDoseG);
  if (dose <= 0) return 0;
  const scale = clamp(dose / referenceDoseG, 0, kScaleCap);
  return baseK * scale;
}

function stepSaturationPercent(sNow: number, k: number): number {
  const s = clamp(sNow, 0, 100);
  if (k <= 0) return s;
  const next = 100 - (100 - s) * Math.exp(-k);
  return clamp(next, 0, 100);
}

function applyMissedDayDecay(sNow: number, decayFactor: number = 0.97): number {
  const s = clamp(sNow, 0, 100);
  return clamp(s * decayFactor, 0, 100);
}
export interface SaturationPoint {
  day: number;
  date: string;
  doseG: number;
  muscle: number;
  brain: number;
}
export interface SimulationOpts {
  muscleBaseK?: number;
  brainBaseK?: number;
  missedDayDecayFactor?: number;
  enableMissedDayDecay?: boolean;
  referenceDoseG?: number;
  maxDoseG?: number;
  kScaleCap?: number;
  initialMuscle?: number;
  initialBrain?: number;
}
export function simulateCreatineSaturation(
  dailyDoses: { date: string; doseG: number }[],
  opts: SimulationOpts = {}
): SaturationPoint[] {
  const {
    muscleBaseK = 0.70,
    brainBaseK = 0.08,
    missedDayDecayFactor = 0.97,
    enableMissedDayDecay = true,
    referenceDoseG = 20,
    maxDoseG = 30,
    kScaleCap = 1.35,
    initialMuscle = 0,
    initialBrain = 0,
  } = opts;

  let muscle = clamp(initialMuscle, 0, 100);
  let brain = clamp(initialBrain, 0, 100);
  const out: SaturationPoint[] = [];

  for (let i = 0; i < dailyDoses.length; i++) {
    const { date, doseG } = dailyDoses[i];

    const kMuscle = effectiveK({ baseK: muscleBaseK, dailyDoseG: doseG, referenceDoseG, maxDoseG, kScaleCap });
    const kBrain = effectiveK({ baseK: brainBaseK, dailyDoseG: doseG, referenceDoseG, maxDoseG, kScaleCap });

    if (doseG <= 0 && enableMissedDayDecay) {
      muscle = applyMissedDayDecay(muscle, missedDayDecayFactor);
      brain = applyMissedDayDecay(brain, missedDayDecayFactor);
    }

    muscle = stepSaturationPercent(muscle, kMuscle);
    brain = stepSaturationPercent(brain, kBrain);

    out.push({
      day: i + 1,
      date,
      doseG,
      muscle: +muscle.toFixed(2),
      brain: +brain.toFixed(2),
    });
  }

  return out;
}
export function makeLoadingPlan(opts: {
  loadingDays?: number;
  loadingDoseG?: number;
  maintenanceDays?: number;
  maintenanceDoseG?: number;
  startDate?: string;
} = {}): { date: string; doseG: number }[] {
  const {
    loadingDays = 7,
    loadingDoseG = 20,
    maintenanceDays = 21,
    maintenanceDoseG = 5,
    startDate,
  } = opts;

  const start = startDate ? new Date(startDate) : new Date();
  const plan: { date: string; doseG: number }[] = [];

  for (let i = 0; i < loadingDays + maintenanceDays; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().split("T")[0];
    plan.push({
      date: dateStr,
      doseG: i < loadingDays ? loadingDoseG : maintenanceDoseG,
    });
  }

  return plan;
}
export function buildDailyDosesFromLogs(
  logs: { logDate: string; doseG: number }[],
  daysBack: number = 90
): { date: string; doseG: number }[] {
  const logMap = new Map<string, number>();
  for (const log of logs) {
    logMap.set(log.logDate, (logMap.get(log.logDate) || 0) + log.doseG);
  }

  const today = new Date();
  const result: { date: string; doseG: number }[] = [];
  const startDate = new Date(today);
  startDate.setDate(startDate.getDate() - daysBack + 1);

  for (let i = 0; i < daysBack; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().split("T")[0];
    result.push({ date: dateStr, doseG: logMap.get(dateStr) || 0 });
  }

  return result;
}
/**
 * Whether there is anything to report. The saturation model starts every
 * athlete at 0%, so with no dose in the window it would label someone who
 * simply doesn't take creatine "0% · Depleted" — a number about them that
 * nobody measured. With no dose logged in the window, report "not tracking"
 * instead of a percentage.
 */
export function creatineTrackingState(dailyDoses: { doseG: number }[], loggedEver: boolean): {
  tracking: boolean;
  status: { label: string; color: string; description: string } | null;
} {
  if (dailyDoses.some(d => (Number(d.doseG) || 0) > 0)) return { tracking: true, status: null };
  return {
    tracking: false,
    status: loggedEver
      ? { label: "No recent doses", color: "text-muted-foreground", description: "No creatine logged in the last 90 days. Log a dose to resume tracking saturation." }
      : { label: "Not tracking", color: "text-muted-foreground", description: "You haven't logged any creatine. Log a dose if you take it, and saturation tracking starts from there." },
  };
}

export function getCreatineStatus(musclePct: number): { label: string; color: string; description: string } {
  if (musclePct >= 90) return { label: "Fully Saturated", color: "text-green-500", description: "Muscle creatine stores are maximally loaded. Maintain with 3-5g daily." };
  if (musclePct >= 70) return { label: "Well Loaded", color: "text-emerald-500", description: "Approaching full saturation. Continue your current dose." };
  if (musclePct >= 40) return { label: "Partially Loaded", color: "text-yellow-500", description: "Building up stores. Consider a loading phase for faster results." };
  if (musclePct >= 10) return { label: "Low Stores", color: "text-orange-500", description: "Creatine stores are low. Start supplementing to see benefits." };
  return { label: "Depleted", color: "text-red-500", description: "No significant creatine supplementation detected." };
}
