/**
 * Which muscle-map regions an exercise works, and how much.
 *
 * Maps the app's exercise data (primary muscleGroup, secondaryMovers and the
 * exercise name) onto the regions drawn by the MuscleMap body diagrams.
 * Primary movers count as a full set per set performed; secondary movers as
 * half a set, the common "fractional sets" convention for counting volume.
 */

export type MapGroup =
  | "CHEST" | "BACK_LOWER" | "TRAPEZIUS" | "RHOMBOIDS" | "LATS"
  | "SHOULDERS_FRONT" | "SHOULDERS_SIDE" | "SHOULDERS_REAR"
  | "BICEPS" | "TRICEPS" | "FOREARMS" | "CORE" | "OBLIQUES"
  | "GLUTES" | "QUADS" | "HAMSTRINGS" | "CALVES" | "ADDUCTORS" | "ABDUCTORS";

export type MuscleWeights = Partial<Record<MapGroup, number>>;

const PRIMARY = 1;
const SECONDARY = 0.5;

/** Secondary-mover tokens (seed vocabulary) → map regions. */
const TOKEN: Record<string, MapGroup[]> = {
  pectoralis_major: ["CHEST"], chest: ["CHEST"],
  anterior_deltoid: ["SHOULDERS_FRONT"], lateral_deltoid: ["SHOULDERS_SIDE"], rear_deltoid: ["SHOULDERS_REAR"], deltoid: ["SHOULDERS_FRONT", "SHOULDERS_SIDE"],
  triceps_brachii: ["TRICEPS"], triceps: ["TRICEPS"], anconeus: ["TRICEPS"],
  biceps_brachii: ["BICEPS"], biceps: ["BICEPS"], brachialis: ["BICEPS"], brachioradialis: ["FOREARMS"], forearms: ["FOREARMS"],
  latissimus_dorsi: ["LATS"], lats: ["LATS"], rhomboids: ["RHOMBOIDS"], trapezius: ["TRAPEZIUS"], traps: ["TRAPEZIUS"],
  erector_spinae: ["BACK_LOWER"], lower_back: ["BACK_LOWER"],
  glutes: ["GLUTES"], gluteus_maximus: ["GLUTES"], hamstrings: ["HAMSTRINGS"], quadriceps: ["QUADS"], quads: ["QUADS"],
  adductors: ["ADDUCTORS"], abductors: ["ABDUCTORS"], gluteus_medius: ["ABDUCTORS"],
  gastrocnemius: ["CALVES"], soleus: ["CALVES"], calves: ["CALVES"],
  rectus_abdominis: ["CORE"], transverse_abdominis: ["CORE"], obliques: ["OBLIQUES"], core: ["CORE"],
};

function add(w: MuscleWeights, groups: MapGroup[], amount: number) {
  for (const g of groups) w[g] = Math.max(w[g] ?? 0, amount);
}

/** Map regions an exercise works, weighted 1 (primary) or 0.5 (secondary). */
export function musclesForExercise(name: string, muscleGroup: string | null | undefined, secondaryMovers?: string[] | null): MuscleWeights {
  const n = (name || "").toLowerCase();
  const mg = (muscleGroup || "").toLowerCase().replace(/\s+/g, "_");
  const w: MuscleWeights = {};

  switch (mg) {
    case "chest": add(w, ["CHEST"], PRIMARY); add(w, ["SHOULDERS_FRONT", "TRICEPS"], SECONDARY); break;
    case "triceps": add(w, ["TRICEPS"], PRIMARY); if (/close[- ]grip|dip/.test(n)) add(w, ["CHEST", "SHOULDERS_FRONT"], SECONDARY); break;
    case "biceps": add(w, ["BICEPS"], PRIMARY); add(w, ["FOREARMS"], SECONDARY); break;
    case "forearms": add(w, ["FOREARMS"], PRIMARY); break;
    case "shoulders":
      if (/lateral|upright|y[- ]raise/.test(n)) add(w, ["SHOULDERS_SIDE"], PRIMARY);
      else if (/rear|reverse|face pull|pull[- ]apart/.test(n)) { add(w, ["SHOULDERS_REAR"], PRIMARY); add(w, ["RHOMBOIDS", "TRAPEZIUS"], SECONDARY); }
      else { add(w, ["SHOULDERS_FRONT"], PRIMARY); add(w, ["SHOULDERS_SIDE", "TRICEPS"], SECONDARY); }
      if (/upright/.test(n)) add(w, ["TRAPEZIUS"], SECONDARY);
      break;
    case "traps": add(w, ["TRAPEZIUS"], PRIMARY); break;
    case "back":
      if (/shrug/.test(n)) add(w, ["TRAPEZIUS"], PRIMARY);
      else if (/pull[- ]?up|chin|pulldown|pullover/.test(n)) { add(w, ["LATS"], PRIMARY); add(w, ["RHOMBOIDS", "BICEPS", "SHOULDERS_REAR"], SECONDARY); }
      else if (/block pull|rack pull|deadlift/.test(n)) { add(w, ["BACK_LOWER", "TRAPEZIUS", "GLUTES"], PRIMARY); add(w, ["HAMSTRINGS", "FOREARMS", "LATS"], SECONDARY); }
      else { add(w, ["LATS", "RHOMBOIDS"], PRIMARY); add(w, ["TRAPEZIUS", "SHOULDERS_REAR", "BICEPS"], SECONDARY); }
      break;
    case "quads": add(w, ["QUADS"], PRIMARY); if (!/extension/.test(n)) add(w, ["GLUTES", "ADDUCTORS"], SECONDARY); break;
    case "hamstrings":
      add(w, ["HAMSTRINGS"], PRIMARY);
      if (/romanian|rdl|good morning|stiff/.test(n)) add(w, ["GLUTES", "BACK_LOWER"], SECONDARY);
      break;
    case "glutes":
      if (/abduction|lateral walk|clam/.test(n)) add(w, ["ABDUCTORS"], PRIMARY);
      else { add(w, ["GLUTES"], PRIMARY); add(w, ["HAMSTRINGS"], SECONDARY); }
      if (/hyperextension|back extension|pull[- ]through/.test(n)) add(w, ["BACK_LOWER"], SECONDARY);
      break;
    case "calves": add(w, ["CALVES"], PRIMARY); break;
    case "core": case "abs":
      add(w, ["CORE"], PRIMARY);
      if (/oblique|twist|woodchop|pallof|side plank|bicycle/.test(n)) add(w, ["OBLIQUES"], PRIMARY);
      else add(w, ["OBLIQUES"], SECONDARY);
      break;
    case "legs": add(w, ["QUADS", "GLUTES"], PRIMARY); add(w, ["HAMSTRINGS", "ADDUCTORS"], SECONDARY); break;
    case "full_body":
      if (/deadlift|clean|snatch|pull/.test(n)) { add(w, ["GLUTES", "HAMSTRINGS", "BACK_LOWER"], PRIMARY); add(w, ["QUADS", "TRAPEZIUS", "FOREARMS", "LATS"], SECONDARY); }
      else if (/thruster|burpee/.test(n)) { add(w, ["QUADS", "GLUTES", "SHOULDERS_FRONT"], PRIMARY); add(w, ["TRICEPS", "CORE"], SECONDARY); }
      else { add(w, ["QUADS", "GLUTES", "HAMSTRINGS"], PRIMARY); add(w, ["CORE", "BACK_LOWER"], SECONDARY); }
      break;
    default: {
      const g = TOKEN[mg];
      if (g) add(w, g, PRIMARY);
    }
  }

  for (const tok of secondaryMovers ?? []) {
    const g = TOKEN[String(tok).toLowerCase()];
    if (g) add(w, g, SECONDARY);
  }
  return w;
}

/**
 * Sets per map region for a session. `items` = completed sets per exercise.
 * Returns regions sorted by sets, largest first.
 */
export function setsByMapGroup(items: Array<{ name: string; muscleGroup?: string | null; secondaryMovers?: string[] | null; sets: number }>): Array<{ group: MapGroup; sets: number }> {
  const total: MuscleWeights = {};
  for (const it of items) {
    if (!it.sets) continue;
    const w = musclesForExercise(it.name, it.muscleGroup, it.secondaryMovers);
    for (const [g, k] of Object.entries(w) as Array<[MapGroup, number]>) total[g] = (total[g] ?? 0) + k * it.sets;
  }
  return (Object.entries(total) as Array<[MapGroup, number]>)
    .map(([group, sets]) => ({ group, sets: Math.round(sets * 10) / 10 }))
    .sort((a, b) => b.sets - a.sets);
}
