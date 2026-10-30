/**
 * Sleep efficiency and the screened sleep-window protocol.
 *
 * Sleep efficiency (SE) = total sleep time / time in bed x 100.
 *
 * The window adjustment is the sleep restriction / compression step of
 * CBT-I (AASM 2021 behavioural treatment guideline). It is a treatment for
 * insomnia, so it only runs for someone who says they have trouble sleeping
 * and passes a safety screen. Restricting time in bed is not recommended
 * with untreated sleep apnea, bipolar disorder or seizure disorders, or for
 * people who drive or work safety-critical shifts while sleepy; those people
 * are pointed to a clinician instead.
 *
 * Weekly rule on the 7-night average SE:
 *   > 90%     → add 15 min in bed
 *   85-90%    → keep the window
 *   < 85%     → remove 15 min, never below 5.5 h in bed
 */

export interface SleepNight {
  /** YYYY-MM-DD night-of date. */
  date: string;
  /** Total sleep time in hours. */
  durationHours: number | null;
  /** HH:MM local bedtime and wake time (time in bed). */
  bedtime: string | null;
  waketime: string | null;
}

export interface SleepPlanScreen {
  /** "I have trouble falling or staying asleep" (most nights, for weeks). */
  insomnia: boolean;
  sleepApnea: boolean;
  bipolar: boolean;
  seizures: boolean;
  /** Drives or works safety-critical / shift work while sleepy. */
  drowsyAtWheelOrWork: boolean;
  answeredAt?: string;
}

export const SE_EXPAND = 90;
export const SE_COMPRESS = 85;
export const WINDOW_STEP_MIN = 15;
export const MIN_TIME_IN_BED_MIN = 330; // 5.5 h
export const MIN_NIGHTS = 5;

function toMin(hhmm: string | null): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]); const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

/** Minutes in bed from bedtime to wake time (wraps past midnight). */
export function timeInBedMin(bedtime: string | null, waketime: string | null): number | null {
  const b = toMin(bedtime); const w = toMin(waketime);
  if (b == null || w == null) return null;
  const d = (w - b + 1440) % 1440;
  return d === 0 ? null : d;
}

/** Sleep efficiency for one night, 0-100, or null when it can't be computed. */
export function sleepEfficiency(n: SleepNight): number | null {
  const tib = timeInBedMin(n.bedtime, n.waketime);
  if (tib == null || n.durationHours == null || n.durationHours <= 0) return null;
  const tst = n.durationHours * 60;
  if (tst > tib + 5) return null; // sleep longer than time in bed: bad data
  return Math.min(100, (tst / tib) * 100);
}

export interface SleepEfficiencySummary {
  avgSe: number | null;
  nights: number;
  avgTimeInBedMin: number | null;
}

/** Average SE over the last 7 nights with usable data. */
export function sevenNightSe(nights: SleepNight[]): SleepEfficiencySummary {
  const usable = [...nights]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7)
    .map((n) => ({ se: sleepEfficiency(n), tib: timeInBedMin(n.bedtime, n.waketime) }))
    .filter((x) => x.se != null && x.tib != null) as Array<{ se: number; tib: number }>;
  if (!usable.length) return { avgSe: null, nights: 0, avgTimeInBedMin: null };
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    avgSe: Math.round(avg(usable.map((u) => u.se)) * 10) / 10,
    nights: usable.length,
    avgTimeInBedMin: Math.round(avg(usable.map((u) => u.tib))),
  };
}

export type WindowAction = "expand" | "hold" | "compress" | "at_floor" | "not_eligible" | "refer" | "insufficient_data";

export interface WindowAdvice {
  action: WindowAction;
  /** Recommended minutes in bed for the coming week, when applicable. */
  timeInBedMin: number | null;
  reason: string;
}

export function screenBlocks(screen: SleepPlanScreen | null | undefined): string[] {
  if (!screen) return [];
  const out: string[] = [];
  if (screen.sleepApnea) out.push("sleep apnea");
  if (screen.bipolar) out.push("bipolar disorder");
  if (screen.seizures) out.push("a seizure disorder");
  if (screen.drowsyAtWheelOrWork) out.push("driving or safety-critical work while sleepy");
  return out;
}

export function sleepWindowAdvice(summary: SleepEfficiencySummary, screen: SleepPlanScreen | null | undefined): WindowAdvice {
  if (!screen || !screen.insomnia) {
    return { action: "not_eligible", timeInBedMin: null, reason: "The sleep-window plan is for people with ongoing trouble sleeping. Keep a consistent wake time and a regular wind-down." };
  }
  const blocks = screenBlocks(screen);
  if (blocks.length) {
    return { action: "refer", timeInBedMin: null, reason: `Cutting time in bed isn't safe with ${blocks.join(", ")}. Talk to a physician or sleep specialist about insomnia treatment (CBT-I) instead.` };
  }
  if (summary.avgSe == null || summary.avgTimeInBedMin == null || summary.nights < MIN_NIGHTS) {
    return { action: "insufficient_data", timeInBedMin: null, reason: `Log bedtime, wake time and how long you slept for at least ${MIN_NIGHTS} nights to start the plan.` };
  }
  const tib = summary.avgTimeInBedMin;
  const se = summary.avgSe;
  if (se > SE_EXPAND) {
    return { action: "expand", timeInBedMin: tib + WINDOW_STEP_MIN, reason: `Sleep efficiency ${se}% is above ${SE_EXPAND}%: add ${WINDOW_STEP_MIN} minutes in bed this week.` };
  }
  if (se >= SE_COMPRESS) {
    return { action: "hold", timeInBedMin: tib, reason: `Sleep efficiency ${se}% is in the ${SE_COMPRESS}-${SE_EXPAND}% range: keep the same window.` };
  }
  const next = Math.max(MIN_TIME_IN_BED_MIN, tib - WINDOW_STEP_MIN);
  if (next >= tib) {
    return { action: "at_floor", timeInBedMin: MIN_TIME_IN_BED_MIN, reason: `Sleep efficiency ${se}% is below ${SE_COMPRESS}%, but your window is already at the 5.5-hour minimum. Keep it, and if sleep doesn't improve in two weeks, see a clinician.` };
  }
  return { action: "compress", timeInBedMin: next, reason: `Sleep efficiency ${se}% is below ${SE_COMPRESS}%: remove ${WINDOW_STEP_MIN} minutes in bed this week (keep your wake time fixed, go to bed later). Skip naps, and don't drive if you feel drowsy.` };
}
