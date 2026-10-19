// Task #398 — Sleep Optimization Hub server module.
//
// Builds the canonical "last night" view, computes a composite sleep score
// from duration / HRV / hygiene, and resolves Tonight's Plan recommendations
// (target bedtime window, last-meal / caffeine / blue-light cutoffs,
// magnesium-ZMA timing) from the athlete's profile, pathway and supplement
// stack. The /sleep page is a thin renderer over the shapes returned here.

import { storage } from "./storage";
import { db } from "./db";
import { eq, desc, and, sql } from "drizzle-orm";
import { sleepLogs, biometrics, userSupplements, userProfiles } from "@shared/schema";
import type { SleepLog, SleepStages, SleepHygieneChecklist, SupplementTimingRule } from "@shared/schema";

const DAY_MS = 24 * 60 * 60 * 1000;
export const HYGIENE_ITEMS: { id: string; label: string; weight: number }[] = [
  { id: "cool_room",      label: "Room cool (≤ 19 °C / 66 °F)",   weight: 12 },
  { id: "dark_room",      label: "Room fully dark (no LEDs)",     weight: 12 },
  { id: "no_screens",     label: "No screens 60 min before bed",  weight: 16 },
  { id: "no_caffeine",    label: "No caffeine after cutoff",      weight: 14 },
  { id: "no_late_meal",   label: "Last meal ≥ 3 h before bed",    weight: 12 },
  { id: "wind_down",      label: "Wind-down routine (stretch/read)", weight: 10 },
  { id: "consistent_time", label: "Bedtime within 30 min of target", weight: 12 },
  { id: "no_alcohol",     label: "No alcohol within 4 h of bed",  weight: 12 },
];

const TOTAL_HYGIENE_WEIGHT = HYGIENE_ITEMS.reduce((s, h) => s + h.weight, 0);
export function computeHygieneScore(hygiene: SleepHygieneChecklist | null | undefined): number {
  if (!hygiene) return 0;
  let earned = 0;
  for (const item of HYGIENE_ITEMS) {
    if (hygiene[item.id]) earned += item.weight;
  }
  return Math.round((earned / TOTAL_HYGIENE_WEIGHT) * 100);
}

/** Pure: composite 0–100 score from duration + HRV-vs-baseline + hygiene. */
export function computeSleepScore(input: {
  durationHours: number | null;
  hrvMs: number | null;
  hrvBaseline: number | null;
  hygieneScore: number | null;
  qualityRating: number | null;
}): number {
  const parts: { value: number; weight: number }[] = [];

  // Duration: peak at 7.5–9h, drops symmetrically.
  if (input.durationHours != null) {
    const d = input.durationHours;
    let dScore: number;
    if (d >= 7.5 && d <= 9) dScore = 100;
    else if (d >= 7 && d < 7.5) dScore = 90;
    else if (d > 9 && d <= 9.5) dScore = 90;
    else if (d >= 6.5 && d < 7) dScore = 75;
    else if (d > 9.5 && d <= 10) dScore = 75;
    else if (d >= 6) dScore = 55;
    else if (d >= 5) dScore = 35;
    else dScore = 15;
    parts.push({ value: dScore, weight: 50 });
  }

  // HRV vs 7-day baseline. Reward "above baseline" mornings.
  if (input.hrvMs != null && input.hrvBaseline != null && input.hrvBaseline > 0) {
    const ratio = input.hrvMs / input.hrvBaseline;
    let hScore: number;
    if (ratio >= 1.05) hScore = 100;
    else if (ratio >= 0.95) hScore = 85;
    else if (ratio >= 0.85) hScore = 65;
    else if (ratio >= 0.75) hScore = 45;
    else hScore = 25;
    parts.push({ value: hScore, weight: 25 });
  }

  if (input.hygieneScore != null) {
    parts.push({ value: input.hygieneScore, weight: 15 });
  }

  // Manual quality 1–5 rating (only present on manual logs).
  if (input.qualityRating != null) {
    parts.push({ value: (input.qualityRating - 1) * 25, weight: 10 });
  }

  if (parts.length === 0) return 0;
  const totalWeight = parts.reduce((s, p) => s + p.weight, 0);
  const weighted = parts.reduce((s, p) => s + p.value * p.weight, 0);
  return Math.round(weighted / totalWeight);
}

function isoDay(d: Date): string {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    .toISOString().slice(0, 10);
}

/** Fetch trailing N days of sleep logs for trend charting. */
export async function getSleepTrend(userId: string, days: number): Promise<SleepLog[]> {
  const since = isoDay(new Date(Date.now() - days * DAY_MS));
  return db.select().from(sleepLogs)
    .where(and(eq(sleepLogs.userId, userId), sql`${sleepLogs.date} >= ${since}`))
    .orderBy(sleepLogs.date);
}

/** Returns the most recent sleep log for the user, or null. */
export async function getLatestSleepLog(userId: string): Promise<SleepLog | null> {
  const [row] = await db.select().from(sleepLogs)
    .where(eq(sleepLogs.userId, userId))
    .orderBy(desc(sleepLogs.date))
    .limit(1);
  return row ?? null;
}

/** Compute 7-day mean HRV (excluding today) for score baselining. */
export async function get7dHrvBaseline(userId: string, today: Date): Promise<number | null> {
  const since = isoDay(new Date(today.getTime() - 8 * DAY_MS));
  const todayStr = isoDay(today);
  const rows = await storage.getBiometricsForUser(userId, since);
  const seen = new Set<string>();
  const samples: number[] = [];
  for (const r of rows) {
    if (!r.hrvMs || !r.recordedDate) continue;
    if (r.recordedDate === todayStr) continue;
    if (seen.has(r.recordedDate)) continue;
    seen.add(r.recordedDate);
    samples.push(r.hrvMs);
  }
  if (samples.length === 0) return null;
  return samples.reduce((s, x) => s + x, 0) / samples.length;
}

/** Backfill / refresh a sleep_logs row from the wearable biometrics for a date. */
export async function syncSleepFromBiometrics(userId: string, date: string): Promise<SleepLog | null> {
  const all = await storage.getBiometricsForUser(userId, date);
  const onDate = all.filter(b => b.recordedDate === date && b.sleepHours);
  if (onDate.length === 0) return null;
  // Prefer non-manual sources (whoop > garmin > healthkit > manual).
  const order = ["whoop", "garmin", "healthkit", "manual"];
  onDate.sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source));
  const best = onDate[0];

  const stages = extractStagesFromRaw(best.raw);
  const baseline = await get7dHrvBaseline(userId, new Date(date));
  const existing = await storage.getSleepLog(userId, date);

  // Preserve hygiene (athlete-only data) when overwriting from wearable.
  const hygiene = existing?.hygiene ?? null;
  const hygieneScore = hygiene ? computeHygieneScore(hygiene) : null;

  const score = computeSleepScore({
    durationHours: best.sleepHours,
    hrvMs: best.hrvMs,
    hrvBaseline: baseline,
    hygieneScore,
    qualityRating: existing?.qualityRating ?? null,
  });

  return storage.upsertSleepLog({
    userId,
    date,
    // A manually entered biometric row is not a wearable sync.
    source: best.source === "manual" ? "manual" : "wearable",
    durationHours: best.sleepHours,
    hrvMs: best.hrvMs,
    stages,
    hygiene,
    hygieneScore,
    score,
    bedtime: existing?.bedtime ?? null,
    waketime: existing?.waketime ?? null,
    qualityRating: existing?.qualityRating ?? null,
    notes: existing?.notes ?? null,
  });
}

function extractStagesFromRaw(raw: unknown): SleepStages | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  // Fitbit /1.2/sleep — we stash `summary.stages` (already in minutes) on
  // `raw.sleepStages` from server/wearables-service.ts. Keys: deep / light
  // / rem / wake. Map directly without unit conversion.
  const fitbitStages = r.sleepStages as Record<string, unknown> | undefined;
  if (fitbitStages && typeof fitbitStages === "object") {
    const min = (k: string): number | undefined => {
      const v = fitbitStages[k];
      return typeof v === "number" ? Math.round(v) : undefined;
    };
    const out: SleepStages = {};
    const deep = min("deep");
    const light = min("light");
    const rem = min("rem");
    const wake = min("wake");
    if (deep != null) out.deepMin = deep;
    if (light != null) out.lightMin = light;
    if (rem != null) out.remMin = rem;
    if (wake != null) out.awakeMin = wake;
    if (Object.keys(out).length) return out;
  }

  // Oura v2 sleep shape (raw.sleep.{deep,rem,light,awake}_*_duration in
  // seconds). Checked first because the Oura payload also has a top-level
  // shape that the WHOOP branch below would silently no-op on.
  const ouraSleep = r.sleep as Record<string, unknown> | undefined;
  if (ouraSleep && typeof ouraSleep === "object") {
    const sec = (k: string): number | undefined => {
      const v = ouraSleep[k];
      return typeof v === "number" ? Math.round(v / 60) : undefined;
    };
    const out: SleepStages = {};
    const deep = sec("deep_sleep_duration");
    const rem = sec("rem_sleep_duration");
    const light = sec("light_sleep_duration");
    const awake = sec("awake_time");
    if (deep != null) out.deepMin = deep;
    if (rem != null) out.remMin = rem;
    if (light != null) out.lightMin = light;
    if (awake != null) out.awakeMin = awake;
    if (Object.keys(out).length) return out;
  }

  // Whoop sleep_summary shape (from /v1/cycle/.../sleep).
  const score = (r.score ?? r.sleep ?? r) as Record<string, unknown> | undefined;
  const stages = (score?.stage_summary ?? r.stages ?? r.stage_summary) as Record<string, unknown> | undefined;
  if (!stages || typeof stages !== "object") return null;
  const num = (k: string): number | undefined => {
    const v = (stages as Record<string, unknown>)[k];
    if (typeof v === "number") return Math.round(v / 60_000);
    return undefined;
  };
  const out: SleepStages = {};
  const deep = num("total_slow_wave_sleep_time_milli") ?? num("deep");
  const rem = num("total_rem_sleep_time_milli") ?? num("rem");
  const light = num("total_light_sleep_time_milli") ?? num("light");
  const awake = num("total_awake_time_milli") ?? num("awake");
  if (deep != null) out.deepMin = deep;
  if (rem != null) out.remMin = rem;
  if (light != null) out.lightMin = light;
  if (awake != null) out.awakeMin = awake;
  return Object.keys(out).length ? out : null;
}

// ── Tonight's Plan ──────────────────────────────────────────────────────────

export interface TonightsPlan {
  bedtimeTarget: string;     // HH:MM
  bedtimeWindow: [string, string]; // [earliest, latest]
  caffeineCutoff: string;
  lastMealCutoff: string;
  blueLightCutoff: string;
  windDownStart: string;
  magnesiumTime: string | null;
  zmaTime: string | null;
  pathwayNotes: string[];
  supplementCues: { name: string; time: string; rule: string }[];
}

function parseHHMM(s: string): { h: number; m: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mn = Number(m[2]);
  if (isNaN(h) || isNaN(mn) || h < 0 || h > 23 || mn < 0 || mn > 59) return null;
  return { h, m: mn };
}

function formatHHMM(totalMinFromMidnight: number): string {
  const wrapped = ((totalMinFromMidnight % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function offsetTime(hhmm: string, offsetMin: number): string {
  const p = parseHHMM(hhmm) ?? { h: 22, m: 30 };
  return formatHHMM(p.h * 60 + p.m + offsetMin);
}
export async function buildTonightsPlan(userId: string): Promise<TonightsPlan> {
  const profile = await storage.getUserProfile(userId);
  // Anchor bedtime: use athlete's typical sleep window if we can derive one,
  // else default 22:30. We don't have a free-form "preferred bedtime" field,
  // so we use a sensible default and let the manual log capture variance.
  const bedtime = "22:30";

  const bedtimeWindow: [string, string] = [
    offsetTime(bedtime, -30),
    offsetTime(bedtime, +30),
  ];

  const supplements = await storage.getUserSupplements(userId);
  const supplementCues: TonightsPlan["supplementCues"] = [];
  let magnesiumTime: string | null = null;
  let zmaTime: string | null = null;
  for (const s of supplements) {
    if (!s.isActive) continue;
    const rule = (s.timingRule ?? null) as SupplementTimingRule | null;
    if (!rule || rule.type !== "preSleep") continue;
    const t = offsetTime(bedtime, -(rule.offsetMin ?? 30));
    const lower = (s.name || "").toLowerCase();
    const cue = { name: s.name, time: t, rule: `${rule.offsetMin ?? 30} min before bed` };
    supplementCues.push(cue);
    if (lower.includes("magnesium") && !magnesiumTime) magnesiumTime = t;
    if (lower.includes("zma") && !zmaTime) zmaTime = t;
  }
  // Fallbacks so the card has something to show even when supplements are
  // not yet on the stack — these are recommendations, not commitments.
  if (!magnesiumTime) magnesiumTime = offsetTime(bedtime, -30);

  // Pathway-specific notes. Read from the existing profile.pathway field.
  const pathwayNotes: string[] = [];
  const pw = (profile?.pathway || "").toLowerCase();
  if (pw === "postpartum") {
    pathwayNotes.push("Postpartum: prioritize fragmented-sleep recovery — naps count.");
  } else if (pw === "wedding" || pw === "wedding_prep" || pw === "wedding-prep") {
    pathwayNotes.push("Peaking block: protect 8 h sleep window. Sleep debt directly hits peak-week output.");
  } else if (pw === "rehab") {
    pathwayNotes.push("Rehab: sleep is the primary driver of tissue repair — protect 8+ h.");
  } else if (pw === "menopause" || pw === "perimenopause") {
    pathwayNotes.push("Cool the room aggressively (≤ 18 °C). Magnesium glycinate at -30 min helps overnight thermoregulation.");
  }
  // Cycle phase note (luteal high → temp regulation matters more).
  // Self-gates: if the cycle feature isn't wired for this athlete the
  // helper returns null and we skip the note.
  try {
    const cycleAny = (storage as unknown as { getCycleStatus?: (u: string) => Promise<unknown> });
    if (typeof cycleAny.getCycleStatus === "function") {
      const phase = await cycleAny.getCycleStatus(userId) as { phase?: string } | null;
      if (phase?.phase === "luteal") {
        pathwayNotes.push("Luteal phase: body temp runs ~0.4 °C higher — keep the room cooler tonight.");
      }
    }
  } catch { /* feature may be off; ignore */ }

  return {
    bedtimeTarget: bedtime,
    bedtimeWindow,
    caffeineCutoff: offsetTime(bedtime, -8 * 60),
    lastMealCutoff: offsetTime(bedtime, -3 * 60),
    blueLightCutoff: offsetTime(bedtime, -60),
    windDownStart: offsetTime(bedtime, -45),
    magnesiumTime,
    zmaTime,
    pathwayNotes,
    supplementCues,
  };
}

// ── Readiness delta — "How sleep affected today" ────────────────────────────

export interface SleepReadinessDelta {
  todayScore: number | null;
  baselineScore: number | null;
  delta: number | null;
  message: string;
}
export async function getSleepReadinessDelta(userId: string): Promise<SleepReadinessDelta> {
  const trend = await getSleepTrend(userId, 30);
  const today = trend[trend.length - 1] ?? null;
  if (!today || today.score == null) {
    return { todayScore: null, baselineScore: null, delta: null,
      message: "Log last night to see how sleep changed today's readiness." };
  }
  const others = trend.slice(0, -1).filter(r => r.score != null).map(r => r.score!);
  if (others.length === 0) {
    return { todayScore: today.score, baselineScore: null, delta: null,
      message: "Tracking your first night — keep logging to build a baseline." };
  }
  const baseline = Math.round(others.reduce((s, x) => s + x, 0) / others.length);
  const delta = today.score - baseline;
  let message: string;
  if (delta >= 8) message = `+${delta} vs baseline — strong recovery boost. Cleared for full intensity today.`;
  else if (delta >= 3) message = `+${delta} vs baseline — slight tailwind. Stick to the plan.`;
  else if (delta >= -2) message = `Around your baseline. Train as planned.`;
  else if (delta >= -8) message = `${delta} vs baseline — pull intensity back ~10% today.`;
  else message = `${delta} vs baseline — significant deficit. Cap intensity and prioritize tonight's sleep.`;
  return { todayScore: today.score, baselineScore: baseline, delta, message };
}
