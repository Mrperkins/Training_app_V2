// AI usage metering — the pure rules (no I/O), shared by server and client.
//
// Model: every AI feature costs a number of CREDITS (1 credit ≈ one coaching
// chat message, the most common call). Each athlete plan includes a DAILY and
// a WEEKLY allowance, measured over rolling windows (last 24 h / last 7 days),
// like Claude's usage limits. The plan allowance is spent first; once either
// window is used up, purchased credits (bought à la carte, never expire) are
// spent instead. With neither, AI features pause until the window rolls —
// the rest of the app (logging, plan, progress, the deterministic daily
// plan) keeps working.
//
// Tune allowances and packs here; the server, Settings meter and limit sheet
// all read from this file.

export type AiFeature =
  | "team_chat" | "nutritionist_chat" | "recovery_chat" | "workout_chat"
  | "meal_plan" | "daily_read" | "workout_debrief"
  | "voice_transcribe" | "voice_live"
  | "meal_photo" | "progress_photo" | "lab_read" | "form_audit"
  | "program_build" | "rehab_build" | "cardio_plan" | "micro_session"
  | "program_import" | "supplement_check" | "equipment_scan";

export const AI_FEATURES: Record<AiFeature, { label: string; credits: number }> = {
  team_chat: { label: "Team chat message", credits: 1 },
  nutritionist_chat: { label: "Nutritionist message", credits: 1 },
  recovery_chat: { label: "Recovery Coach message", credits: 1 },
  workout_chat: { label: "In-workout coach", credits: 1 },
  meal_plan: { label: "Meal plan or shopping list", credits: 4 },
  daily_read: { label: "Daily read", credits: 1 },
  workout_debrief: { label: "Post-workout debrief", credits: 1 },
  voice_transcribe: { label: "Voice message", credits: 1 },
  voice_live: { label: "Live voice session", credits: 5 },
  meal_photo: { label: "Meal photo analysis", credits: 2 },
  progress_photo: { label: "Progress photo analysis", credits: 3 },
  lab_read: { label: "Lab report reading", credits: 4 },
  form_audit: { label: "Form audit", credits: 3 },
  program_build: { label: "AI program build", credits: 8 },
  rehab_build: { label: "Rehab program build", credits: 6 },
  cardio_plan: { label: "Cardio plan", credits: 4 },
  micro_session: { label: "AI quick workout", credits: 2 },
  program_import: { label: "Program import (document)", credits: 4 },
  supplement_check: { label: "Supplement risk check", credits: 1 },
  equipment_scan: { label: "Space / equipment scan", credits: 2 },
};

export interface Allowance { daily: number; weekly: number }

// Per athlete plan. Weekly caps bound the worst-case monthly AI cost per
// subscriber; daily caps stop a single day burning the whole week.
export const AI_ALLOWANCES: Record<string, Allowance> = {
  free: { daily: 5, weekly: 15 },
  starter: { daily: 20, weekly: 60 },
  pro: { daily: 40, weekly: 150 },
  elite: { daily: 80, weekly: 300 },
  // One-time payment but ongoing AI cost, so a lighter allowance than Pro.
  lifetime: { daily: 25, weekly: 100 },
  // Coaches using the athlete AI surfaces themselves.
  coach: { daily: 80, weekly: 300 },
};

export function allowanceFor(tier: string | null | undefined, isCoach = false): Allowance {
  if (isCoach) return AI_ALLOWANCES.coach;
  return AI_ALLOWANCES[tier ?? "free"] ?? AI_ALLOWANCES.free;
}

// À-la-carte packs. Purchased credits never expire and are only spent once
// the plan allowance for the day or week is used up.
export const CREDIT_PACKS = [
  { id: "pack_50", credits: 50, priceCents: 299, label: "50 credits" },
  { id: "pack_200", credits: 200, priceCents: 999, label: "200 credits", best: true },
  { id: "pack_500", credits: 500, priceCents: 1999, label: "500 credits" },
] as const;
export type CreditPackId = typeof CREDIT_PACKS[number]["id"];
export const packById = (id: string) => CREDIT_PACKS.find((p) => p.id === id) ?? null;

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;

/** One past plan-allowance spend (purchased spends don't count toward windows). */
export interface PlanSpend { at: number; credits: number }

export interface MeterState {
  allowance: Allowance;
  /** Plan-allowance spends in the last 7 days (any order). */
  planSpends: PlanSpend[];
  purchasedBalance: number;
  now?: number;
}

export interface WindowUsage { used: number; limit: number; remaining: number; resetsAt: string | null }

export interface MeterDecision {
  allowed: boolean;
  source: "plan" | "purchased" | null;
  /** Which window blocks the plan allowance (when it's exhausted). */
  blockedBy: "daily" | "weekly" | null;
  /** When enough plan allowance frees up to afford this cost again. */
  resetsAt: string | null;
  daily: WindowUsage;
  weekly: WindowUsage;
  purchasedBalance: number;
}

/**
 * Earliest time at which `limit - used + freed >= cost` within a rolling
 * window — i.e. when enough of the oldest spends age out.
 */
function freesUpAt(spends: PlanSpend[], windowMs: number, used: number, limit: number, cost: number, now: number): number | null {
  if (used + cost <= limit) return null;
  const sorted = spends.filter((s) => s.at > now - windowMs).sort((a, b) => a.at - b.at);
  let freed = 0;
  for (const s of sorted) {
    freed += s.credits;
    if (used - freed + cost <= limit) return s.at + windowMs;
  }
  // Cost larger than the whole allowance: frees up when everything ages out.
  return sorted.length ? sorted[sorted.length - 1].at + windowMs : null;
}

export function evaluateMeter(state: MeterState, cost: number): MeterDecision {
  const now = state.now ?? Date.now();
  const { allowance, planSpends, purchasedBalance } = state;
  const inDay = planSpends.filter((s) => s.at > now - DAY_MS);
  const inWeek = planSpends.filter((s) => s.at > now - WEEK_MS);
  const usedDay = inDay.reduce((a, s) => a + s.credits, 0);
  const usedWeek = inWeek.reduce((a, s) => a + s.credits, 0);

  const dayFree = freesUpAt(inDay, DAY_MS, usedDay, allowance.daily, Math.max(cost, 1), now);
  const weekFree = freesUpAt(inWeek, WEEK_MS, usedWeek, allowance.weekly, Math.max(cost, 1), now);
  const iso = (t: number | null) => (t == null ? null : new Date(t).toISOString());
  const daily: WindowUsage = {
    used: usedDay, limit: allowance.daily, remaining: Math.max(0, allowance.daily - usedDay),
    resetsAt: iso(usedDay > 0 ? (inDay.reduce((m, s) => Math.min(m, s.at), Infinity) + DAY_MS) : null),
  };
  const weekly: WindowUsage = {
    used: usedWeek, limit: allowance.weekly, remaining: Math.max(0, allowance.weekly - usedWeek),
    resetsAt: iso(usedWeek > 0 ? (inWeek.reduce((m, s) => Math.min(m, s.at), Infinity) + WEEK_MS) : null),
  };

  const planOk = usedDay + cost <= allowance.daily && usedWeek + cost <= allowance.weekly;
  if (planOk) {
    return { allowed: true, source: "plan", blockedBy: null, resetsAt: null, daily, weekly, purchasedBalance };
  }
  const blockedBy: "daily" | "weekly" = usedWeek + cost > allowance.weekly ? "weekly" : "daily";
  const resetsAt = iso(Math.max(dayFree ?? 0, weekFree ?? 0) || null);
  if (purchasedBalance >= cost) {
    return { allowed: true, source: "purchased", blockedBy, resetsAt, daily, weekly, purchasedBalance };
  }
  return { allowed: false, source: null, blockedBy, resetsAt, daily, weekly, purchasedBalance };
}

/** The 402 body the server sends when AI is paused; the client limit sheet reads it. */
export interface AiLimitBody {
  code: "ai_limit";
  message: string;
  feature: AiFeature;
  cost: number;
  blockedBy: "daily" | "weekly";
  resetsAt: string | null;
  daily: WindowUsage;
  weekly: WindowUsage;
  purchasedBalance: number;
}

export function limitMessage(blockedBy: "daily" | "weekly", resetsAt: string | null): string {
  const when = resetsAt
    ? new Date(resetsAt).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })
    : null;
  return blockedBy === "weekly"
    ? `You've used this week's AI coaching allowance.${when ? ` More frees up ${when}.` : ""} Everything else in the app keeps working.`
    : `You've used today's AI coaching allowance.${when ? ` More frees up ${when}.` : ""} Everything else in the app keeps working.`;
}
