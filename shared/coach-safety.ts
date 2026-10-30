/**
 * Coach safety layer: deterministic constraints every AI coach must obey.
 *
 * The rules are computed in code from logged data and handed to the model as
 * hard constraints, so a red flag can't be argued away in conversation. They
 * override today's plan and anything the athlete asks for.
 *
 * Sources:
 * - Low energy availability: <30 kcal/kg FFM/day is the classic clinical
 *   threshold (Loucks; IOC REDs consensus 2023 treats it as one indicator
 *   among several, so a sustained run of low days is required, not one day).
 * - Postpartum: Goom, Donnelly & Brockwell (2019) return-to-running guideline,
 *   no running or high-impact work before 12 weeks postpartum.
 * - Resting heart rate: trained athletes are often below 40 bpm with no
 *   problem; bradycardia only matters with symptoms (dizziness, fainting,
 *   chest pain, breathlessness), so low RHR prompts a symptom check, not a
 *   referral.
 */

export type SafetySeverity = "stop" | "restrict" | "check";

export interface SafetyConstraint {
  id: "pain_red_flag" | "sustained_low_ea" | "low_ea" | "postpartum_impact" | "pregnant" | "low_rhr";
  severity: SafetySeverity;
  /** The rule as the model must apply it. */
  rule: string;
}

export interface SafetyInput {
  /** Consecutive most-recent daily EA snapshots in the low_clinical tier. */
  lowEaConsecutiveDays?: number | null;
  latestEaTier?: string | null;
  latestEa?: number | null;
  weeksPostpartum?: number | null;
  isPregnant?: boolean | null;
  restingHrBpm?: number | null;
  /** Unresolved pain report in the last 14 days routed to see_professional. */
  painRedFlag?: { locationLabel: string; flags: string[] } | null;
}

/** Days of sustained Low EA (7-day rolling average) before weight loss is halted. */
export const SUSTAINED_LOW_EA_DAYS = 5;
export const POSTPARTUM_IMPACT_WEEKS = 12;
export const LOW_RHR_BPM = 40;

/** Count the run of low_clinical days at the head of a newest-first snapshot list. */
export function consecutiveLowEaDays(snapshotsNewestFirst: Array<{ tier: string; snapshotDate?: string }>): number {
  let n = 0;
  let prev: number | null = null;
  for (const s of snapshotsNewestFirst) {
    if (s.tier !== "low_clinical") break;
    if (s.snapshotDate) {
      const t = Date.parse(`${s.snapshotDate}T00:00:00Z`);
      // A gap of more than one day breaks the run.
      if (prev !== null && Number.isFinite(t) && prev - t > 86_400_000 * 1.5) break;
      prev = Number.isFinite(t) ? t : prev;
    }
    n++;
  }
  return n;
}

export function isSustainedLowEa(days: number | null | undefined): boolean {
  return (days ?? 0) >= SUSTAINED_LOW_EA_DAYS;
}

export function safetyConstraints(input: SafetyInput): SafetyConstraint[] {
  const out: SafetyConstraint[] = [];

  if (input.painRedFlag) {
    const why = input.painRedFlag.flags.slice(0, 2).join(" ");
    out.push({
      id: "pain_red_flag", severity: "stop",
      rule: `The athlete's ${input.painRedFlag.locationLabel} pain report hit a red flag (${why}). Do not program, progress or suggest exercises for that area. Tell them to get it assessed in person by a physician or physical therapist before loading it again. Do not diagnose.`,
    });
  }

  if (isSustainedLowEa(input.lowEaConsecutiveDays)) {
    out.push({
      id: "sustained_low_ea", severity: "stop",
      rule: `Energy availability has been below 30 kcal/kg fat-free mass for ${input.lowEaConsecutiveDays} days in a row. Weight loss is paused: no calorie deficit, no fasting, no extra cardio to burn calories. Eat at maintenance or above, and recommend they speak with a physician or registered dietitian, since prolonged low energy availability affects hormones, bone and immunity.`,
    });
  } else if (input.latestEaTier === "low_clinical") {
    out.push({
      id: "low_ea", severity: "restrict",
      rule: `Energy availability is currently low${input.latestEa != null ? ` (${input.latestEa} kcal/kg FFM)` : ""}. Do not deepen any deficit; steer intake up today.`,
    });
  }

  if (input.isPregnant) {
    out.push({
      id: "pregnant", severity: "restrict",
      rule: "The athlete is pregnant. Follow their prenatal pathway, avoid new high-impact or maximal-effort work, and defer anything outside it to their obstetric provider.",
    });
  }

  if (input.weeksPostpartum != null && input.weeksPostpartum >= 0 && input.weeksPostpartum < POSTPARTUM_IMPACT_WEEKS) {
    out.push({
      id: "postpartum_impact", severity: "restrict",
      rule: `The athlete is ${input.weeksPostpartum} weeks postpartum. No running, jumping, plyometrics or other high-impact work before ${POSTPARTUM_IMPACT_WEEKS} weeks, however ready they feel. Walking, low-impact strength and pelvic floor work only; recommend a pelvic health physiotherapist assessment before returning to impact.`,
    });
  }

  if (input.restingHrBpm != null && input.restingHrBpm > 0 && input.restingHrBpm < LOW_RHR_BPM) {
    out.push({
      id: "low_rhr", severity: "check",
      rule: `Resting heart rate is ${input.restingHrBpm} bpm. That is common in trained athletes and not a problem on its own. If the athlete mentions dizziness, fainting, chest pain or unusual breathlessness, tell them to stop training and get checked by a physician promptly.`,
    });
  }

  return out;
}

/** The block handed to every coach. Empty string when nothing applies. */
export function describeSafety(constraints: SafetyConstraint[]): string {
  if (!constraints.length) return "";
  const order: SafetySeverity[] = ["stop", "restrict", "check"];
  const sorted = [...constraints].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  return [
    "SAFETY CONSTRAINTS (computed from the athlete's data; these override today's plan and any request):",
    ...sorted.map((c) => `- ${c.rule}`),
  ].join("\n");
}
