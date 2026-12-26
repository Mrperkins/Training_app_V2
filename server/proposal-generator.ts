// Task #381 — Connected coaching team. Single entry-point that, given a
// triggering event ("lab_confirmed", "body_comp_saved", "profile_edited",
// "questionnaire_submitted"), recomputes the athlete's nutrition,
// supplement and recovery prescriptions off the existing engines (TDEE,
// computeFatLossTarget, ISSN dosing, biomarker triage), diffs them
// against what's currently persisted, and writes a single
// `plan_proposals` bundle the athlete reviews on /proposed-updates.
//
// Numbers are *never* invented — every "after" value is the result of an
// engine call grounded in profile / lab / body-comp data. The LLM
// summary, when present, is a one-paragraph human-readable wrapper over
// the structured rationales.
import { storage } from "./storage";
import {
  calculateTDEE,
  computeFatLossTarget,
  macroPartitioning,
  FAT_LOSS_DEFICIT_MIN_KCAL,
  FAT_LOSS_DEFICIT_MAX_KCAL,
  muscleGainSurplusKcal,
} from "./algorithms";
import { computeDosing, SUPPLEMENT_CATALOG, type SupplementKey } from "../shared/supplement-dosing";
import { goalLabelOf } from "../shared/training-goals";
import { deficitBlockedByPathway } from "../shared/prenatal-nutrition";
import { buildTriageResult } from "./biomarker-triage";
import type { ProposalChange, PlanProposal } from "../shared/schema";

const LB_TO_KG = 0.453592;
const IN_TO_CM = 2.54;

function nz(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function nextChangeId(prefix: string, i: number): string {
  return `${prefix}_${i}_${Math.random().toString(36).slice(2, 8)}`;
}
export type ProposalTrigger = {
  type: "lab_confirmed" | "body_comp_saved" | "profile_edited" | "questionnaire_submitted" | "coach_override";
  ref?: string | null;
  label?: string | null;
};

// Diff the engine-recomputed nutrition target against the persisted
// recommendedCalories/macros. Emits at most one change row.
async function buildNutritionChanges(userId: string): Promise<ProposalChange[]> {
  const profile = await storage.getUserProfile(userId);
  if (!profile) return [];
  const weightLb = nz(profile.currentWeightLb);
  const heightInches = nz(profile.heightInches);
  const age = nz(profile.age);
  const sex = profile.sex === "male" || profile.sex === "female" ? profile.sex : null;
  const activityLevel = (profile.activityLevel ?? "moderately_active") as
    "sedentary" | "lightly_active" | "moderately_active" | "very_active" | "extremely_active";

  // Surface — rather than silently skip — when the engine can't run
  // because of missing inputs. The athlete sees an info-only card
  // explaining exactly which fields to fill in so the next trigger
  // produces real numbers.
  const missing: string[] = [];
  if (!weightLb) missing.push("current weight");
  if (!heightInches) missing.push("height");
  if (!age) missing.push("age");
  if (!sex) missing.push("biological sex");
  if (missing.length > 0) {
    return [{
      id: nextChangeId("nut_missing", 0),
      domain: "nutrition",
      field: "missingInputs",
      label: "Add missing profile data to compute nutrition target",
      before: null,
      after: missing.join(", "),
      rationale: `We need your ${missing.join(", ")} to work out your daily calorie & macro target. Update your profile and a fresh proposal will appear after the next save.`,
      sourceEngine: "calculateTDEE (input validation)",
      severity: "info",
      apply: { kind: "noop_informational" },
    }];
  }
  if (!weightLb || !heightInches || !age || !sex) return [];

  const measuredRmrKcal = (() => {
    const k = nz(profile.measuredRmrKcal);
    if (k == null) return null;
    // Same staleness rule as effectiveMeasuredRmr — older than 365 days = ignore.
    const dateRaw = profile.measuredRmrDate;
    if (!dateRaw) return k;
    const d = new Date(dateRaw);
    const ageDays = (Date.now() - d.getTime()) / 86400000;
    return ageDays > 365 ? null : k;
  })();

  const isFatLoss =
    profile.pathway === "fatLoss" ||
    profile.goalType === "lose_fat" ||
    profile.goalType === "fat_loss" ||
    (profile.goalSubType ?? "").toLowerCase().includes("fat");

  let computedCalories: number;
  let computedProtein: number;
  let computedCarbs: number;
  let computedFat: number;
  let engineLabel: string;

  // Prenatal pathway: never propose a deficit (Session B 2026-12-20).
  if (isFatLoss && !deficitBlockedByPathway(profile.pathway)) {
    const deficit = Math.min(
      FAT_LOSS_DEFICIT_MAX_KCAL,
      Math.max(FAT_LOSS_DEFICIT_MIN_KCAL, nz(profile.fatLossDeficitKcal) ?? 500),
    );
    const r = computeFatLossTarget({
      weightLb, heightInches, age, sex, activityLevel,
      deficitKcal: deficit, measuredRmrKcal,
    });
    computedCalories = r.calories;
    computedProtein = r.proteinG;
    computedCarbs = r.carbsG;
    computedFat = r.fatG;
    engineLabel = `computeFatLossTarget (TDEE ${r.tdee} − ${r.appliedDeficitKcal} kcal deficit, BMR via ${r.bmrSource})`;
  } else {
    const tdee = calculateTDEE({
      weightKg: weightLb * LB_TO_KG,
      heightCm: heightInches * IN_TO_CM,
      age, sex, activityLevel, measuredRmrKcal,
    });
    // The same surplus sign-up gave her. Leaving it out here suggested 300 kcal
    // less the moment she joined.
    const surplus = profile.goalType === "gain_muscle" || profile.goalType === "muscle_gain" ? muscleGainSurplusKcal(profile.goalAggressiveness) : 0;
    computedCalories = Math.max(1200, Math.round(tdee.tdee + surplus));
    const goal = isFatLoss ? "lose_fat" :
      profile.goalType === "gain_muscle" || profile.goalType === "muscle_gain" ? "gain_muscle" :
      profile.goalType === "recomp" ? "recomp" :
      profile.goalType === "strength" ? "strength" :
      profile.goalType === "endurance" ? "endurance" :
      "maintain";
    const m = macroPartitioning(computedCalories, weightLb * LB_TO_KG, goal);
    computedProtein = m.proteinG;
    computedCarbs = m.carbsG;
    computedFat = m.fatG;
    engineLabel = `calculateTDEE + macroPartitioning(${goal}, BMR via ${tdee.bmrSource})`;
  }

  const beforeCal = nz(profile.recommendedCalories);
  const beforeProt = nz(profile.recommendedProteinG);
  const beforeCarb = nz(profile.recommendedCarbsG);
  const beforeFat = nz(profile.recommendedFatG);

  const calorieDelta = beforeCal == null ? Number.POSITIVE_INFINITY : Math.abs(beforeCal - computedCalories);
  const proteinDelta = beforeProt == null ? Number.POSITIVE_INFINITY : Math.abs(beforeProt - computedProtein);

  // Suppress no-op proposals: the engine round-trips can shift values by
  // a kcal or two due to rounding, so require a meaningful difference.
  if (beforeCal != null && calorieDelta < 25 && proteinDelta < 5) return [];

  // Athlete-facing copy: plain words. The engine id stays in sourceEngine
  // for audit, never in the rationale.
  const basis = engineLabel.startsWith("computeFatLossTarget")
    ? "your estimated daily burn minus a steady fat-loss deficit"
    : "your estimated daily burn and goal";
  const rationale = beforeCal == null
    ? `Based on ${basis}, your daily target is ${computedCalories} kcal with ${computedProtein} g protein.`
    : `Your weight or body composition changed. Based on ${basis}, we suggest ${computedCalories} kcal a day instead of ${beforeCal} (${computedCalories - beforeCal >= 0 ? "+" : ""}${computedCalories - beforeCal} kcal), with ${computedProtein} g protein.`;

  return [{
    id: nextChangeId("nut", 0),
    domain: "nutrition",
    field: "recommendedCalories",
    label: "Daily calorie & macro target",
    before: beforeCal,
    after: computedCalories,
    unit: "kcal",
    rationale,
    sourceEngine: engineLabel,
    severity: "advisory",
    apply: {
      kind: "set_profile_macros",
      calories: computedCalories,
      proteinG: computedProtein,
      carbsG: computedCarbs,
      fatG: computedFat,
    },
  }];
}

// Recompute weight-based supplement doses for every active row that has
// a canonical supplementKey. Surface a change when the engine output
// drifts from any persisted override (or when no override exists and
// body-weight changed enough to move the dose by ≥ 0.5 g/day).
async function buildSupplementChanges(userId: string): Promise<ProposalChange[]> {
  const profile = await storage.getUserProfile(userId);
  if (!profile) return [];
  const weightLb = nz(profile.currentWeightLb);
  if (!weightLb) return [];
  const bodyWeightKg = weightLb * LB_TO_KG;
  const ffmLb = nz(profile.fatFreeMassLb);
  const leanBodyMassKg = ffmLb ? ffmLb * LB_TO_KG : null;

  const items = await storage.getUserSupplements(userId);
  const out: ProposalChange[] = [];
  let i = 0;
  for (const s of items) {
    if (!s.isActive || !s.supplementKey) continue;
    const dosing = computeDosing({
      supplementKey: s.supplementKey as SupplementKey,
      bodyWeightKg, leanBodyMassKg,
      isTrainingDayToday: false,
      overrideDailyDoseG: null, // compute the *engine* value, not the override
    });
    if (!dosing) continue;
    const before = nz(s.overrideDailyDoseG);
    const after = dosing.dailyDoseG;
    const drift = before == null ? Math.abs(after - 0) : Math.abs(after - before);
    // Skip when there's no override and the dose hasn't shifted
    // meaningfully (engine output for the same weight will be stable).
    if (before == null) {
      // Suggest only when the on-file legacy dose text differs noticeably
      // from the engine recommendation. We can't parse free-form `dose`
      // reliably, so we always emit one informational row when the engine
      // could not previously dose against this row (no override). To keep
      // noise down we skip if the engine result is the trivial maintenance
      // value that's already common (e.g. creatine 5g, beta-alanine 4g).
      const trivialDefaults: Record<string, number> = { creatine: 5, beta_alanine: 4, omega_3: 2 };
      if (Math.abs(after - (trivialDefaults[s.supplementKey] ?? -999)) < 0.6) continue;
    } else if (drift < 0.5) {
      continue;
    }
    out.push({
      id: nextChangeId("supp", i++),
      domain: "supplements",
      field: `userSupplement:${s.id}.dailyDoseG`,
      label: `${s.name} — daily dose`,
      before,
      after,
      unit: "g",
      rationale: `${dosing.formula}. ${dosing.evidenceNote}`,
      sourceEngine: "ISSN dosing engine (shared/supplement-dosing.ts)",
      severity: "advisory",
      apply: {
        kind: "set_supplement_override",
        supplementId: s.id,
        dailyDoseG: after,
        reason: "Recomputed from updated body weight",
      },
    });
  }

  // Suggest creatine if not already on the stack and the athlete is on a
  // strength / muscle-gain / recomp pathway.
  const hasCreatine = items.some((s) => s.supplementKey === "creatine" && s.isActive);
  const promoteCreatine = !hasCreatine && (
    profile.goalType === "muscle_gain" ||
    profile.goalType === "strength" ||
    profile.pathway === "muscleGain" ||
    profile.pathway === "recomp"
  );
  if (promoteCreatine) {
    const dosing = computeDosing({
      supplementKey: "creatine",
      bodyWeightKg, leanBodyMassKg,
      isTrainingDayToday: false,
    });
    if (dosing) {
      out.push({
        id: nextChangeId("supp", i++),
        domain: "supplements",
        field: "addSupplement:creatine",
        label: "Add creatine monohydrate",
        before: null,
        after: dosing.dailyDoseG,
        unit: "g",
        rationale: `Training goal: ${goalLabelOf(profile).toLowerCase()}. ${dosing.formula}. ${dosing.evidenceNote}`,
        sourceEngine: "ISSN dosing engine",
        severity: "advisory",
        apply: {
          kind: "add_supplement",
          supplementKey: "creatine",
          name: "Creatine monohydrate",
          dailyDoseG: dosing.dailyDoseG,
          loadingStartDate: null,
        },
      });
    }
  }
  return out;
}

// Recovery suggestions are biomarker-driven for now: high-cortisol or
// low-T:C panels get a contrast-shower / parasympathetic routine
// suggestion. Returns 0..1 changes.
async function buildRecoveryChanges(userId: string): Promise<ProposalChange[]> {
  const panel = await storage.getLatestBiomarkerPanel?.(userId).catch(() => null);
  if (!panel) return [];
  const triage = buildTriageResult(panel);
  if (triage.tier === "green") return [];
  // Don't propose if the routine already exists.
  const routines = await storage.getRecoveryRoutines(userId).catch(() => []);
  const name = "Down-regulation flow";
  if (routines.some((r) => r.name === name)) return [];
  return [{
    id: nextChangeId("rec", 0),
    domain: "recovery",
    field: "recoveryRoutine.add",
    label: `Add "${name}" recovery routine`,
    before: null,
    after: name,
    rationale: `Latest biomarker panel triage tier: ${triage.tierLabel}. ${triage.rationale}`,
    sourceEngine: "biomarker-triage",
    severity: "advisory",
    apply: {
      kind: "add_recovery_routine",
      name,
      modalityIds: ["box_breathing", "contrast_shower", "stretch_cooldown"],
    },
  }];
}

// Workout proposals are informational for now — surface when the energy
// availability cap was hit so the athlete sees the "why" alongside the
// other domains.
async function buildWorkoutChanges(userId: string): Promise<ProposalChange[]> {
  const snap = await storage.getLatestEnergyAvailabilitySnapshot(userId).catch(() => null);
  if (!snap || snap.ea == null) return [];
  // Surface the workout-side implication only when EA actually crossed
  // into a recomp-risking band. The energy-availability service already
  // tags the tier; we mirror it here as informational.
  if (snap.tier !== "low" && snap.tier !== "very_low") return [];
  return [{
    id: nextChangeId("wk", 0),
    domain: "workout",
    field: "energyAvailabilityTier",
    label: "Energy availability flag affects training",
    before: null,
    after: snap.tier,
    rationale: `Over the last 7 days you've eaten too little for how much you're training (${snap.ea.toFixed(1)} kcal per kg of lean mass a day). Keep training volume conservative until intake recovers.`,
    sourceEngine: "energy-availability-service",
    severity: "safety",
    apply: { kind: "noop_informational" },
  }];
}
export async function generateProposalForTrigger(opts: {
  userId: string;
  trigger: ProposalTrigger;
}): Promise<PlanProposal | null> {
  const { userId, trigger } = opts;
  const [nut, supp, rec, wk] = await Promise.all([
    buildNutritionChanges(userId),
    buildSupplementChanges(userId),
    buildRecoveryChanges(userId),
    buildWorkoutChanges(userId),
  ]);
  const changes = [...nut, ...supp, ...rec, ...wk];
  if (changes.length === 0) return null;

  // Two supersede strategies:
  //   • For "globally-relevant" triggers (body-comp save, profile edit)
  //     every other pending bundle is computed off now-stale engine
  //     inputs, so we retire them all and let this fresh bundle replace
  //     them.
  //   • For additive triggers (lab confirm, questionnaire) we only
  //     collapse older bundles that share the same trigger ref so a
  //     re-confirmed DEXA replaces its own prior bundle without
  //     wiping unrelated pending updates.
  const globallyRelevant = trigger.type === "body_comp_saved" || trigger.type === "profile_edited";
  if (globallyRelevant) {
    await storage.supersedeAllPendingProposals(userId);
  } else if (trigger.ref) {
    await storage.supersedePendingProposalsForTrigger(userId, trigger.ref);
  }

  const summary = [
    `${changes.length} update${changes.length === 1 ? "" : "s"} proposed across ${
      Array.from(new Set(changes.map((c) => c.domain))).join(", ")
    }.`,
    nut[0]?.rationale,
  ].filter(Boolean).join(" ");

  const created = await storage.createPlanProposal({
    userId,
    triggerType: trigger.type,
    triggerRef: trigger.ref ?? null,
    triggerLabel: trigger.label ?? null,
    status: "pending",
    changes,
    rationaleSummary: summary,
  });
  return created;
}
