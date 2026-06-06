// Micronutrient reference — keys, labels, units, and adult RDAs by sex.
// Used by the nutrition micros roll-up (server) and the panel UI (client).
//
// RDA values are adult reference intakes (NIH ODS / DRI). They're a coaching
// reference, not a clinical target — surfaced so an athlete can see whether a
// day of logged food is broadly covering key micros, with explicit honesty
// that only foods logged via the food database contribute.

export const MICRONUTRIENT_KEYS = [
  "iron",
  "calcium",
  "magnesium",
  "potassium",
  "sodium",
  "zinc",
  "vitaminD",
  "vitaminB12",
  "vitaminC",
  "fiber",
] as const;
export type MicronutrientKey = typeof MICRONUTRIENT_KEYS[number];

export interface MicronutrientDef {
  key: MicronutrientKey;
  label: string;
  unit: string;
  /** Adult RDA — { male, female }. */
  rda: { male: number; female: number };
}

export const MICRONUTRIENTS: Record<MicronutrientKey, MicronutrientDef> = {
  iron:       { key: "iron",       label: "Iron",        unit: "mg",  rda: { male: 8,    female: 18   } },
  calcium:    { key: "calcium",    label: "Calcium",     unit: "mg",  rda: { male: 1000, female: 1000 } },
  magnesium:  { key: "magnesium",  label: "Magnesium",   unit: "mg",  rda: { male: 400,  female: 310  } },
  potassium:  { key: "potassium",  label: "Potassium",   unit: "mg",  rda: { male: 3400, female: 2600 } },
  sodium:     { key: "sodium",     label: "Sodium",      unit: "mg",  rda: { male: 1500, female: 1500 } },
  zinc:       { key: "zinc",       label: "Zinc",        unit: "mg",  rda: { male: 11,   female: 8    } },
  vitaminD:   { key: "vitaminD",   label: "Vitamin D",   unit: "mcg", rda: { male: 15,   female: 15   } },
  vitaminB12: { key: "vitaminB12", label: "Vitamin B12", unit: "mcg", rda: { male: 2.4,  female: 2.4  } },
  vitaminC:   { key: "vitaminC",   label: "Vitamin C",   unit: "mg",  rda: { male: 90,   female: 75   } },
  fiber:      { key: "fiber",      label: "Fiber",       unit: "g",   rda: { male: 38,   female: 25   } },
};

/** RDA for a given micro + sex, defaulting to the female (more conservative
 * for iron) value when sex is unknown. */
export function rdaFor(key: MicronutrientKey, sex: string | null | undefined): number {
  const def = MICRONUTRIENTS[key];
  return sex === "male" ? def.rda.male : def.rda.female;
}
