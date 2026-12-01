/**
 * shared/equipment.ts
 *
 * Canonical equipment vocabulary shared by the onboarding checklist, the
 * space scanner, saved equipment environments, the quick-workout generator
 * and the equipment-aware swap engine. Tokens are lowercase snake_case and
 * are what gets stored in `user_profiles.equipment_environments[].equipment`
 * and `exercises.required_equipment`.
 *
 * `user_profiles.equipment` predates the token vocabulary and stores the
 * human onboarding labels ("Full Gym", "Dumbbells", …). `tokensFromLabels`
 * and `labelsFromTokens` translate between the two so nothing that already
 * reads the label array has to change.
 */

export const EQUIPMENT_TOKENS = [
  "bodyweight",
  "dumbbells",
  "barbell",
  "rack",
  "bench",
  "pullup_bar",
  "dip_station",
  "kettlebell",
  "bands",
  "cable_machine",
  "machine",
  "smith_machine",
  "leg_press",
  "trap_bar",
  "ez_bar",
  "landmine",
  "trx",
  "medicine_ball",
  "plyo_box",
  "jump_rope",
  "battle_ropes",
  "sled",
  "rower",
  "bike",
  "treadmill",
  "ski_erg",
  "mat",
  "foam_roller",
] as const;

export type EquipmentToken = (typeof EQUIPMENT_TOKENS)[number];

export interface EquipmentInfo {
  token: EquipmentToken;
  label: string;
  group: "free_weights" | "racks_benches" | "machines" | "bodyweight" | "conditioning" | "accessories";
}

export const EQUIPMENT_INFO: Record<EquipmentToken, EquipmentInfo> = {
  bodyweight: { token: "bodyweight", label: "Bodyweight", group: "bodyweight" },
  dumbbells: { token: "dumbbells", label: "Dumbbells", group: "free_weights" },
  barbell: { token: "barbell", label: "Barbell + plates", group: "free_weights" },
  rack: { token: "rack", label: "Squat rack", group: "racks_benches" },
  bench: { token: "bench", label: "Bench", group: "racks_benches" },
  pullup_bar: { token: "pullup_bar", label: "Pull-up bar", group: "bodyweight" },
  dip_station: { token: "dip_station", label: "Dip station", group: "bodyweight" },
  kettlebell: { token: "kettlebell", label: "Kettlebell", group: "free_weights" },
  bands: { token: "bands", label: "Resistance bands", group: "accessories" },
  cable_machine: { token: "cable_machine", label: "Cable machine", group: "machines" },
  machine: { token: "machine", label: "Weight machines", group: "machines" },
  smith_machine: { token: "smith_machine", label: "Smith machine", group: "machines" },
  leg_press: { token: "leg_press", label: "Leg press", group: "machines" },
  trap_bar: { token: "trap_bar", label: "Trap bar", group: "free_weights" },
  ez_bar: { token: "ez_bar", label: "EZ curl bar", group: "free_weights" },
  landmine: { token: "landmine", label: "Landmine", group: "racks_benches" },
  trx: { token: "trx", label: "Suspension trainer", group: "accessories" },
  medicine_ball: { token: "medicine_ball", label: "Med / slam ball", group: "accessories" },
  plyo_box: { token: "plyo_box", label: "Plyo box / step", group: "accessories" },
  jump_rope: { token: "jump_rope", label: "Jump rope", group: "conditioning" },
  battle_ropes: { token: "battle_ropes", label: "Battle ropes", group: "conditioning" },
  sled: { token: "sled", label: "Sled", group: "conditioning" },
  rower: { token: "rower", label: "Rower", group: "conditioning" },
  bike: { token: "bike", label: "Bike / air bike", group: "conditioning" },
  treadmill: { token: "treadmill", label: "Treadmill", group: "conditioning" },
  ski_erg: { token: "ski_erg", label: "Ski erg", group: "conditioning" },
  mat: { token: "mat", label: "Mat / floor space", group: "accessories" },
  foam_roller: { token: "foam_roller", label: "Foam roller", group: "accessories" },
};

export const EQUIPMENT_GROUPS: Array<{ id: EquipmentInfo["group"]; label: string }> = [
  { id: "free_weights", label: "Free weights" },
  { id: "racks_benches", label: "Racks & benches" },
  { id: "machines", label: "Machines" },
  { id: "bodyweight", label: "Bodyweight stations" },
  { id: "conditioning", label: "Conditioning" },
  { id: "accessories", label: "Accessories" },
];

export function isEquipmentToken(t: string): t is EquipmentToken {
  return (EQUIPMENT_TOKENS as readonly string[]).includes(t);
}

/** Every token — what a commercial gym is assumed to have. */
export const FULL_GYM: EquipmentToken[] = EQUIPMENT_TOKENS.filter(t => t !== "foam_roller");

export const HOME_GYM: EquipmentToken[] = [
  "bodyweight", "dumbbells", "barbell", "rack", "bench", "pullup_bar", "bands", "mat",
];

/**
 * Onboarding labels → tokens. Labels are the exact strings stored in
 * `user_profiles.equipment` by the onboarding checklist.
 */
export const LABEL_TO_TOKENS: Record<string, EquipmentToken[]> = {
  "Full Gym": FULL_GYM,
  "Home Gym": HOME_GYM,
  "Dumbbells": ["dumbbells"],
  "Barbell": ["barbell"],
  "Squat Rack": ["rack"],
  "Bench": ["bench"],
  "Pull-up Bar": ["pullup_bar"],
  "Resistance Bands": ["bands"],
  "Kettlebells": ["kettlebell"],
  "Cable Machine": ["cable_machine"],
  "Cardio Machines": ["rower", "bike", "treadmill"],
  "Just Bodyweight": ["bodyweight", "mat"],
  "Weight Machines": ["machine"],
  "Smith Machine": ["smith_machine"],
  "Leg Press": ["leg_press"],
  "Trap Bar": ["trap_bar"],
  "Dip Station": ["dip_station"],
  "Suspension Trainer": ["trx"],
  "Med / Slam Ball": ["medicine_ball"],
  "Plyo Box": ["plyo_box"],
  "Jump Rope": ["jump_rope"],
  "Sled": ["sled"],
};

/** Onboarding checklist, in display order. */
export const ONBOARDING_EQUIPMENT_LABELS = [
  "Full Gym", "Home Gym", "Dumbbells", "Barbell", "Squat Rack",
  "Bench", "Pull-up Bar", "Resistance Bands", "Kettlebells",
  "Cable Machine", "Weight Machines", "Smith Machine", "Leg Press",
  "Trap Bar", "Dip Station", "Suspension Trainer", "Med / Slam Ball",
  "Plyo Box", "Jump Rope", "Sled", "Cardio Machines", "Just Bodyweight",
];

export function tokensFromLabels(labels: readonly string[] | null | undefined): EquipmentToken[] {
  const out = new Set<EquipmentToken>(["bodyweight"]);
  for (const l of labels ?? []) {
    const mapped = LABEL_TO_TOKENS[l];
    if (mapped) mapped.forEach(t => out.add(t));
    else {
      // Tolerate tokens or loosely-typed labels in the array.
      const tok = l.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_");
      if (isEquipmentToken(tok)) out.add(tok);
    }
  }
  return EQUIPMENT_TOKENS.filter(t => out.has(t));
}

/**
 * Tokens → the smallest set of onboarding labels that covers them. Used when
 * a scan is saved back to the profile so label readers (AI program builder,
 * coach views) see the scanned kit.
 */
export function labelsFromTokens(tokens: readonly string[]): string[] {
  const set = new Set(tokens);
  const labels: string[] = [];
  if (FULL_GYM.every(t => set.has(t) || t === "mat")) return ["Full Gym"];
  for (const label of ONBOARDING_EQUIPMENT_LABELS) {
    if (label === "Full Gym" || label === "Home Gym") continue;
    const req = LABEL_TO_TOKENS[label];
    if (label === "Cardio Machines") {
      if (req.some(t => set.has(t))) labels.push(label);
      continue;
    }
    if (label === "Just Bodyweight") continue;
    if (req.every(t => set.has(t))) labels.push(label);
  }
  if (!labels.length) labels.push("Just Bodyweight");
  return labels;
}

/** True when everything in `needs` is available (bodyweight is always available). */
export function hasEquipment(available: ReadonlySet<string>, needs: readonly string[]): boolean {
  return needs.every(n => n === "bodyweight" || available.has(n));
}
