// Muscle groups used by the vendored MuscleMap diagrams (see diagrams.ts).
export type MuscleGroup =
  | "CHEST" | "BACK_UPPER" | "BACK_LOWER" | "TRAPEZIUS" | "RHOMBOIDS" | "LATS"
  | "SHOULDERS_FRONT" | "SHOULDERS_SIDE" | "SHOULDERS_REAR"
  | "BICEPS" | "TRICEPS" | "FOREARMS" | "CORE" | "OBLIQUES"
  | "GLUTES" | "QUADS" | "HAMSTRINGS" | "CALVES" | "HIP_FLEXORS" | "ADDUCTORS" | "ABDUCTORS";

/** One view of one body. `side` on a muscle is the SCREEN side (L = viewer's left). */
export interface MuscleDiagram {
  view: "front" | "back";
  /** x, y, width, height in the 1024 × 1536 source space, cropped to the body. */
  viewBox: number[];
  outline: string[];
  muscles: Array<[MuscleGroup, "L" | "R", string]>;
  /** Joint anchor points keyed by pain location (person's left/right). */
  hotspots: Record<string, number[]>;
}

export type PersonSide = "left" | "right";
