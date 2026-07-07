/**
 * server/rehab-program-service.ts
 *
 * Generates and adjusts rehab programs based on pain reports + DRA flags + clearance status.
 */

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { ExtractedProgram } from "./program-document-extractor";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * Rehab Intake — clinically-validated screening instruments combined for a
 * conservative, regression-first program prescription. This is a screening tool,
 * not a diagnosis. Red flags route the user to a licensed Physical Therapist.
 *
 * Instruments referenced:
 *  - PAR-Q+ (CSEP, 2017) — pre-exercise medical readiness
 *  - NPRS (Hawker et al., Arthritis Care Res 2011) — 0-10 pain rating per region
 *  - Modified Oswestry Disability Index (Fairbank & Pynsent, Spine 2000)
 *    — 5-item functional limitation short-form
 *  - SFMA-style movement self-report (Cook, Burton & Hoogenboom 2014)
 *  - Red-flag screen for cauda equina / unrelenting night pain (NICE NG59)
 */

export const REGIONS = [
  "neck", "shoulder_left", "shoulder_right",
  "back_upper", "back_lower",
  "hip_left", "hip_right",
  "knee_left", "knee_right",
  "ankle_left", "ankle_right",
  "wrist_left", "wrist_right", "elbow_left", "elbow_right",
  "other",
] as const;
export type RehabRegion = typeof REGIONS[number];
export const REHAB_INTAKE_SCHEMA = z.object({
  primaryRegion: z.enum(REGIONS),
  painRegions: z.array(z.object({
    region: z.enum(REGIONS),
    nprs: z.number().int().min(0).max(10),
    onsetWeeks: z.number().int().min(0).max(520),
    aggravatedBy: z.string().max(200).default(""),
    relievedBy: z.string().max(200).default(""),
  })).min(1),
  // Modified Oswestry — 5 short-form items, each scored 0 (no limitation) to 5 (severe)
  odi: z.object({
    painIntensity: z.number().int().min(0).max(5),
    personalCare: z.number().int().min(0).max(5),
    lifting: z.number().int().min(0).max(5),
    walking: z.number().int().min(0).max(5),
    sleeping: z.number().int().min(0).max(5),
  }),
  // SFMA-style self-report movement screen (3-point scale: 0 painless+full, 1 limited or compensated, 2 painful)
  movement: z.object({
    overheadReach: z.number().int().min(0).max(2),
    deepSquat: z.number().int().min(0).max(2),
    forwardBend: z.number().int().min(0).max(2),
    singleLegStance: z.number().int().min(0).max(2),
    rotation: z.number().int().min(0).max(2),
  }),
  // PAR-Q+ short — yes to any of these = clearance gate
  parq: z.object({
    heartCondition: z.boolean(),
    chestPainAtRest: z.boolean(),
    chestPainWithExertion: z.boolean(),
    losesBalance: z.boolean(),
    boneOrJoint: z.boolean(),
    bloodPressureMeds: z.boolean(),
    otherReason: z.boolean(),
  }),
  // Red flags — any "true" routes to PT referral
  redFlags: z.object({
    unrelentingNightPain: z.boolean(),
    bowelOrBladderChange: z.boolean(),
    saddleAnesthesia: z.boolean(),
    progressiveWeakness: z.boolean(),
    unexplainedWeightLoss: z.boolean(),
    recentTrauma: z.boolean(),
    feverWithBackPain: z.boolean(),
  }),
  goal: z.string().min(2).max(280),
  trainingExperience: z.enum(["none", "beginner", "intermediate", "advanced"]),
  daysPerWeek: z.number().int().min(2).max(5),
  underCareOfClinician: z.boolean(),
  clinicianNote: z.string().max(500).default(""),
});
export type RehabIntake = z.infer<typeof REHAB_INTAKE_SCHEMA>;
export interface RehabIntakeReview {
  intake: RehabIntake;
  /** 0-100 pseudo-disability index (Modified ODI scaled). */
  odiScore: number;
  /** Average NPRS across reported regions. */
  avgPain: number;
  /** Triggered red flags — non-empty means: STOP and refer out. */
  redFlagReasons: string[];
  /** PAR-Q+ flags — non-empty means: medical clearance required before starting. */
  parqFlags: string[];
  /** Programming severity tier derived from pain + ODI + movement. */
  tier: "isometric_only" | "regression" | "moderate" | "loaded";
  /** Whether the user is cleared to start the AI program now. */
  cleared: boolean;
  /** Message describing the gate result. */
  gateMessage: string;
}

const PARQ_LABELS: Record<keyof RehabIntake["parq"], string> = {
  heartCondition: "Diagnosed heart condition",
  chestPainAtRest: "Chest pain at rest in past month",
  chestPainWithExertion: "Chest pain with exertion in past month",
  losesBalance: "Loses balance from dizziness or has lost consciousness",
  boneOrJoint: "Bone or joint problem worsened by activity",
  bloodPressureMeds: "Currently on blood pressure or heart medication",
  otherReason: "Other reason that physical activity may be unsafe",
};

const RED_FLAG_LABELS: Record<keyof RehabIntake["redFlags"], string> = {
  unrelentingNightPain: "Unrelenting night pain (not relieved by position change)",
  bowelOrBladderChange: "Recent change in bowel or bladder control",
  saddleAnesthesia: "Numbness in saddle / inner-thigh region",
  progressiveWeakness: "Progressive limb weakness or foot drop",
  unexplainedWeightLoss: "Unexplained weight loss with persistent pain",
  recentTrauma: "Recent significant trauma or fall",
  feverWithBackPain: "Fever or chills with back pain",
};
export function reviewIntake(intake: RehabIntake): RehabIntakeReview {
  const odiSum = intake.odi.painIntensity + intake.odi.personalCare + intake.odi.lifting + intake.odi.walking + intake.odi.sleeping;
  const odiScore = Math.round((odiSum / 25) * 100);
  const avgPain = intake.painRegions.length
    ? intake.painRegions.reduce((s, p) => s + p.nprs, 0) / intake.painRegions.length
    : 0;
  // CORRECTNESS: tier must reflect the WORST painful region, not the average.
  // Otherwise a 10/10 lower-back complaint paired with two 0/10 wrists averages
  // to 3.3 and would falsely classify into a loaded tier.
  const maxPain = intake.painRegions.length
    ? Math.max(...intake.painRegions.map((p) => p.nprs))
    : 0;

  const redFlagReasons = (Object.keys(intake.redFlags) as (keyof RehabIntake["redFlags"])[])
    .filter((k) => intake.redFlags[k])
    .map((k) => RED_FLAG_LABELS[k]);

  const parqFlags = (Object.keys(intake.parq) as (keyof RehabIntake["parq"])[])
    .filter((k) => intake.parq[k])
    .map((k) => PARQ_LABELS[k]);

  const movementSum = Object.values(intake.movement).reduce((s, v) => s + v, 0);

  let tier: RehabIntakeReview["tier"] = "moderate";
  if (maxPain >= 7 || odiScore >= 60 || movementSum >= 8) tier = "isometric_only";
  else if (maxPain >= 5 || odiScore >= 40 || movementSum >= 5) tier = "regression";
  else if (maxPain <= 2 && odiScore <= 20 && movementSum <= 2) tier = "loaded";

  const cleared = redFlagReasons.length === 0 && parqFlags.length === 0;

  let gateMessage = "Rehab plan generated. Progress only when pain stays at or below 3/10 during and 24h after a session.";
  if (redFlagReasons.length > 0) {
    gateMessage = "One or more red flags were reported. Please consult a licensed Physical Therapist or physician before starting any program. Aithos.Fit will not generate a plan until a clinician clears you.";
  } else if (parqFlags.length > 0) {
    gateMessage = "Your PAR-Q+ flagged a medical condition. Please obtain clearance from your physician (or a licensed Physical Therapist) before Aithos.Fit generates a loaded rehab plan.";
  }

  return { intake, odiScore, avgPain, redFlagReasons, parqFlags, tier, cleared, gateMessage };
}

const REHAB_SYSTEM_PROMPT = `You are a sports-medicine-aware strength coach building a 4-week, regression-first rehabilitation program for an injured client.

Hard constraints:
- Pain-gated: every prescription must keep working pain at or below 3/10 (NPRS).
- Always start with isometric or pain-free range-of-motion variants for the painful region in Week 1, then progress conservatively.
- Never prescribe loaded compound lifts that directly stress an acute painful region in Week 1.
- Always include a daily isometric/mobility "non-negotiable" item.
- Always include neutral global work for unaffected regions to maintain conditioning.
- Use accessible equipment by default (bodyweight, bands, light dumbbells).
- Do NOT diagnose. Do NOT promise outcomes. Note that the program is a screening-based educated starting point and the client should defer to their PT/physician.

Return ONE valid JSON object matching this exact TypeScript shape — no markdown, no commentary:

type Program = {
  name: string;
  description: string;
  daysPerWeek: number;
  totalWeeks: 4;
  type: "rehab";
  workouts: Array<{
    dayNumber: number;
    dayLabel: string; // e.g. "Phase 1 — Calm & Activate"
    exercises: Array<{
      name: string;
      muscleGroup: string; // chest|back|shoulders|quads|hamstrings|glutes|biceps|triceps|core|calves|traps|forearms|full_body
      equipment: string;   // Bodyweight|Bands|Dumbbell|Barbell|Cable|Machine
      sets: number;
      reps: string;        // e.g. "30s hold", "10 each side", "8-10"
      rpe: number | null;  // typically 4-6 in week 1
      restTime: string;
      notes: string;       // include regression cue, pain-stop rule, or tempo
    }>;
  }>;
};

The total program is 4 weeks. Provide ONE day-template per training day (the system replicates weekly with progressive intent described in the day notes).`;
export async function generateRehabProgram(
  review: RehabIntakeReview,
): Promise<ExtractedProgram> {
  if (!review.cleared) {
    throw new Error(review.gateMessage);
  }

  const tierGuidance: Record<RehabIntakeReview["tier"], string> = {
    isometric_only: "Week 1-2 should be predominantly isometric holds (15-45s) and pain-free PROM/AROM only for the painful region. No loaded compound work over the painful region until Week 3 at the earliest.",
    regression: "Use band-assisted, partial-ROM, and tempo-controlled regressions. Keep loads light. RPE cap 6.",
    moderate: "Use full-ROM bodyweight and light dumbbell variants. RPE cap 7. Avoid maximal loads.",
    loaded: "Standard hypertrophy structure is acceptable but maintain pain-gating. RPE cap 8. Include daily mobility for affected region.",
  };

  const userMsg = `Build a 4-week rehab program tailored to:
- Primary painful region: ${review.intake.primaryRegion}
- Pain regions (NPRS): ${review.intake.painRegions.map(p => `${p.region}=${p.nprs}/10 onset ${p.onsetWeeks}wk`).join("; ")}
- Modified ODI (functional disability index, 0-100): ${review.odiScore}
- Movement screen totals (0=ok, 2=painful) — overhead:${review.intake.movement.overheadReach} squat:${review.intake.movement.deepSquat} forward-bend:${review.intake.movement.forwardBend} single-leg:${review.intake.movement.singleLegStance} rotation:${review.intake.movement.rotation}
- Goal in client's own words: "${review.intake.goal}"
- Training experience: ${review.intake.trainingExperience}
- Days per week: ${review.intake.daysPerWeek}
- Under care of a clinician: ${review.intake.underCareOfClinician ? `yes — note: ${review.intake.clinicianNote || "(no note)"}` : "no"}
- Programming tier: ${review.tier}

Tier guidance: ${tierGuidance[review.tier]}

Aggravating factors per region: ${review.intake.painRegions.map(p => `${p.region}: ${p.aggravatedBy || "n/a"}`).join("; ")}
Relieving factors per region: ${review.intake.painRegions.map(p => `${p.region}: ${p.relievedBy || "n/a"}`).join("; ")}

Return the Program JSON only.`;

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 4500,
    system: REHAB_SYSTEM_PROMPT,
    messages: [{ role: "user", content: userMsg }],
  });

  const block = response.content.find((c) => c.type === "text");
  if (!block || block.type !== "text") throw new Error("AI returned no text.");
  const raw = block.text.trim();
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenceMatch ? fenceMatch[1].trim() : raw;

  let parsed: ExtractedProgram;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Could not parse the AI rehab program. Please retry.");
  }

  parsed.type = "rehab";
  parsed.totalWeeks = 4;
  parsed.daysPerWeek = parsed.daysPerWeek || review.intake.daysPerWeek;
  parsed.description = parsed.description || `4-week ${review.tier.replace("_", " ")} rehab program — pain-gated.`;
  return parsed;
}

// ── Task #402 — Pain → rehab handoff ────────────────────────────────────
// When the pain triage engine routes to rest or see_professional, the
// athlete needs to enter the rehab intake (PAR-Q+ / ODI / SFMA) before
// any program is generated. This helper is invoked from the pain-reports
// POST route. We deliberately do NOT auto-generate a program here:
// generateRehabProgram() requires a full intake the athlete has not yet
// filled. Instead we (a) classify a provisional tier from the pain
// severity using reviewIntake's own band logic, (b) drop a notification
// linking to the rehab intake flow, and (c) for see_professional, enforce
// the clinician-clearance gate by setting the cleared = false marker in
// the notification payload.
const PAIN_LOCATION_TO_REHAB_REGION: Record<string, RehabRegion> = {
  neck:               "neck",
  upper_back:         "back_upper",
  lower_back:         "back_lower",
  shoulder_left:      "shoulder_left",
  shoulder_right:     "shoulder_right",
  chest:              "other",
  abdomen:            "other",
  elbow_left:         "elbow_left",
  elbow_right:        "elbow_right",
  wrist_hand_left:    "wrist_left",
  wrist_hand_right:   "wrist_right",
  hip_left:           "hip_left",
  hip_right:          "hip_right",
  knee_left:          "knee_left",
  knee_right:         "knee_right",
  ankle_foot_left:    "ankle_left",
  ankle_foot_right:   "ankle_right",
};
export type PainHandoffPayload = {
  userId: string;
  painReportId: number;
  outcome: "rest" | "see_professional" | "train_around" | "reduce_load";
  location: string;
  severity: number;
  redFlags: string[];
  reasoning: string[];
};
export async function notifyRehabHandoffFromPain(payload: PainHandoffPayload): Promise<{
  region: RehabRegion;
  provisionalTier: RehabIntakeReview["tier"];
  cleared: boolean;
}> {
  // Provisional tier — uses the same severity bands reviewIntake uses for
  // its `maxPain` cut-overs so the rehab intake form lands the athlete in
  // the correct starting tier even before they fill ODI/SFMA.
  let tier: RehabIntakeReview["tier"];
  if (payload.severity >= 7) tier = "isometric_only";
  else if (payload.severity >= 5) tier = "regression";
  else if (payload.severity <= 2) tier = "loaded";
  else tier = "moderate";

  const region = PAIN_LOCATION_TO_REHAB_REGION[payload.location] ?? "other";
  const cleared = payload.outcome !== "see_professional" && payload.redFlags.length === 0;

  // Drop a notification that deeplinks to the rehab intake form. We import
  // storage lazily to avoid a circular import (storage → schema → rehab).
  const { storage } = await import("./storage");
  await storage.createClientNotification({
    userId: payload.userId,
    type: "pain_rehab_handoff",
    message: payload.outcome === "see_professional"
      ? "We've paused loaded work and recommend seeing a clinician before the rehab plan generates."
      : (payload.reasoning[0] ?? "We've prescribed a recovery week — open the rehab intake to confirm."),
    link: `/rehab/intake?fromPainReport=${payload.painReportId}&region=${region}&tier=${tier}`,
    payload: {
      painReportId: payload.painReportId,
      outcome: payload.outcome,
      provisionalTier: tier,
      region,
      cleared,
      redFlags: payload.redFlags,
    },
  });

  console.log(`[rehab-handoff] user=${payload.userId} report=${payload.painReportId} ` +
    `outcome=${payload.outcome} region=${region} tier=${tier} cleared=${cleared}`);

  return { region, provisionalTier: tier, cleared };
}
