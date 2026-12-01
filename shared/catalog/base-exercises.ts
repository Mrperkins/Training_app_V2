/**
 * shared/catalog/base-exercises.ts
 *
 * The original seeded exercise catalog (moved verbatim out of
 * server/seed.ts so the browser preview and the quick-workout generator
 * read the same rows the database is seeded with). New movements live in
 * shared/catalog/exercises.ts.
 */

export interface ExerciseDef {
  name: string;
  muscleGroup: string;
  equipment: string;
  alternatives?: string[];
}

export interface WorkoutExerciseDef {
  name: string;
  sets: number;
  reps: string;
  rpe: number;
  restTime: string;
}

export interface WorkoutDef {
  dayNumber: number;
  dayLabel: string;
  exercises: WorkoutExerciseDef[];
}

export const BASE_EXERCISES: ExerciseDef[] = [
  { name: "Back Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["Hack squat", "Smith machine squat", "Leg press"] },
  { name: "Barbell Bench Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Dumbbell bench press", "Machine chest press", "Smith machine bench press"] },
  { name: "Deadlift", muscleGroup: "full_body", equipment: "barbell", alternatives: ["Sumo deadlift", "Trap bar deadlift"] },
  { name: "Overhead Press", muscleGroup: "shoulders", equipment: "barbell", alternatives: ["Seated barbell overhead press"] },
  { name: "Close-Grip Bench Press", muscleGroup: "triceps", equipment: "barbell", alternatives: ["Close-grip dumbbell bench press", "Dip", "Machine dip"] },
  { name: "Barbell Curl", muscleGroup: "biceps", equipment: "barbell", alternatives: ["Dumbbell curl", "Cable curl"] },
  { name: "EZ Bar Curl", muscleGroup: "biceps", equipment: "barbell", alternatives: ["Dumbbell curl", "Cable curl", "Barbell curl"] },
  { name: "Dumbbell Incline Press", muscleGroup: "chest", equipment: "dumbbells", alternatives: ["Barbell incline press", "Deficit push-up"] },
  { name: "Dumbbell Lateral Raise", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Machine lateral raise", "Egyptian lateral raise"] },
  { name: "Bulgarian Split Squat", muscleGroup: "quads", equipment: "dumbbells", alternatives: ["Dumbbell high step-up", "Reverse lunge"] },
  { name: "Hip Thrust", muscleGroup: "glutes", equipment: "barbell", alternatives: ["Glute bridge", "Dumbbell 45 degree hyperextension"] },
  { name: "Leg Extension", muscleGroup: "quads", equipment: "machine", alternatives: ["Sissy squat", "Goblet squat"] },
  { name: "Leg Curl", muscleGroup: "hamstrings", equipment: "machine", alternatives: ["Seated leg curl", "Sliding leg curl"] },
  { name: "Weighted Pull-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["Lat pulldown", "Neutral-grip pull-up"] },
  { name: "Weighted Dip", muscleGroup: "chest", equipment: "bodyweight", alternatives: ["Assisted dip", "Machine dip", "Close-grip bench press"] },
  { name: "Chin-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["Pull-up", "Supinated lat pulldown"] },
  { name: "Face Pull", muscleGroup: "shoulders", equipment: "cable", alternatives: ["Reverse dumbbell flye", "Reverse cable crossover"] },
  { name: "Triceps Pressdown", muscleGroup: "triceps", equipment: "cable", alternatives: ["Rope overhead triceps extension", "Dumbbell kickback"] },
  { name: "Hanging Leg Raise", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Captain's chair crunch", "Reverse crunch"] },
  { name: "Bicycle Crunch", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Cable crunch", "Bodyweight crunch", "Cable wood chopper"] },
  { name: "V Sit-Up", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Bicycle crunch", "Cable crunch"] },
  { name: "Pendlay Row", muscleGroup: "back", equipment: "barbell", alternatives: ["Barbell row", "Dumbbell row"] },
  { name: "Chest-Supported Dumbbell Row", muscleGroup: "back", equipment: "dumbbells", alternatives: ["Cable single-arm row", "Chest-supported T-bar row"] },
  { name: "Chest-Supported T-Bar Row", muscleGroup: "back", equipment: "machine", alternatives: ["Chest-supported row", "Cable single-arm row"] },
  { name: "Barbell Skull Crusher", muscleGroup: "triceps", equipment: "barbell", alternatives: ["EZ bar skull crusher", "Floor press", "Pin press"] },
  { name: "Pec Flye", muscleGroup: "chest", equipment: "machine", alternatives: ["Cable flye"] },
  { name: "Standing Calf Raise", muscleGroup: "calves", equipment: "machine", alternatives: ["Seated calf raise", "Leg press calf press"] },
  { name: "Seated Calf Raise", muscleGroup: "calves", equipment: "machine", alternatives: ["Standing calf raise", "Leg press calf press"] },
  { name: "Romanian Deadlift", muscleGroup: "hamstrings", equipment: "barbell", alternatives: ["Glute Ham Raise", "Good Morning", "Stiff-leg deadlift"] },
  { name: "Dumbbell Shrug", muscleGroup: "traps", equipment: "dumbbells", alternatives: ["T-bar shrug", "Smith machine shrug"] },
  { name: "Band Pull-Apart", muscleGroup: "shoulders", equipment: "band", alternatives: ["Bent over reverse dumbbell flye", "Reverse cable crossover"] },
  { name: "Good Morning", muscleGroup: "hamstrings", equipment: "barbell", alternatives: ["RDL", "Stiff-leg deadlift"] },
  { name: "Hammer Curl", muscleGroup: "biceps", equipment: "dumbbells", alternatives: ["EZ bar pronated curl", "Rope hammer curl"] },
  { name: "Incline Dumbbell Curl", muscleGroup: "biceps", equipment: "dumbbells", alternatives: ["Behind the back cable curl"] },
  { name: "Concentration Bicep Curl", muscleGroup: "biceps", equipment: "dumbbells", alternatives: ["Spider curl"] },
  { name: "Block Pull", muscleGroup: "back", equipment: "barbell", alternatives: ["Snatch-grip deadlift"] },
  { name: "Barbell Floor Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Dumbbell floor press", "Pin press", "JM press"] },
  { name: "Deficit Push-Up", muscleGroup: "chest", equipment: "bodyweight", alternatives: ["Barbell incline press", "Paused dumbbell incline press"] },
  { name: "Helms Row", muscleGroup: "back", equipment: "dumbbells", alternatives: ["Humble row", "Chest-supported T-bar row"] },
  { name: "Single-Arm Lat Pulldown", muscleGroup: "back", equipment: "cable", alternatives: ["Lat pulldown"] },
  { name: "Single-Arm Row", muscleGroup: "back", equipment: "dumbbells", alternatives: ["Cable single-arm row", "Dumbbell chest-supported row"] },
  { name: "Nordic Ham Curl", muscleGroup: "hamstrings", equipment: "bodyweight", alternatives: ["Swiss ball leg curl", "Sliding leg curl", "Seated leg curl"] },
  { name: "Glute Ham Raise", muscleGroup: "hamstrings", equipment: "machine", alternatives: ["Glute bridge", "Reverse hyper", "Cable pull-through"] },
  { name: "Snatch-Grip Romanian Deadlift", muscleGroup: "hamstrings", equipment: "barbell", alternatives: ["Good morning", "Stiff-leg deadlift"] },
  { name: "Hip Abduction", muscleGroup: "glutes", equipment: "machine", alternatives: ["Band lateral walk"] },
  { name: "Band Lateral Walk", muscleGroup: "glutes", equipment: "band", alternatives: ["Seated hip abduction"] },
  { name: "Pull-Through", muscleGroup: "glutes", equipment: "cable", alternatives: ["Glute ham raise", "Glute bridge", "Reverse hyper"] },
  { name: "Barbell 45 Degree Hyperextension", muscleGroup: "glutes", equipment: "barbell", alternatives: ["Dumbbell 45 degree hyperextension", "Glute bridge"] },
  { name: "Lean-Away Lateral Raise", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Dumbbell lateral raise", "Machine lateral raise"] },
  { name: "Upright Row", muscleGroup: "shoulders", equipment: "barbell", alternatives: ["Cable rope upright row", "Machine lateral raise", "Face pull"] },
  { name: "Standing Arnold Dumbbell Press", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Dumbbell seated shoulder press", "Machine shoulder press"] },
  { name: "Incline Shrug", muscleGroup: "traps", equipment: "dumbbells", alternatives: ["T-bar shrug", "Smith machine shrug"] },
  { name: "Neck Flexion/Extension", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Neck bridge", "Isometric yoga ball wall neck hold"] },
  { name: "Pause Barbell Bench Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Pause dumbbell bench press"] },
  { name: "Pause Deadlift", muscleGroup: "full_body", equipment: "barbell", alternatives: ["Pause sumo deadlift"] },
  { name: "Pause High-Bar Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["Pause hack squat", "Pause smith machine squat"] },
  { name: "Flat-Back Barbell Bench Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Flat-back dumbbell bench press", "Reverse-grip bench press"] },
  { name: "Floor Skull Crusher", muscleGroup: "triceps", equipment: "barbell", alternatives: ["Floor press", "Pin press", "JM press"] },
  { name: "Low-Bar Back Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["High-bar squat", "Smith machine squat"] },
  { name: "Sumo Box Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["Pause back squat", "Reverse lunge"] },
  { name: "Eccentric-Accentuated Pull-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["Eccentric-accentuated lat pulldown"] },
  { name: "Neutral Grip Pull-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["V-bar lat pulldown", "Pull-up"] },
  { name: "Lat Pullover", muscleGroup: "back", equipment: "cable", alternatives: ["Cable pull-over"] },
  { name: "Dumbbell Seated Shoulder Press", muscleGroup: "shoulders", equipment: "dumbbells" },
  { name: "Pec Deck", muscleGroup: "chest", equipment: "machine" },
  { name: "Reverse Pec Deck", muscleGroup: "shoulders", equipment: "machine" },
  { name: "Cable Lateral Raise", muscleGroup: "shoulders", equipment: "cable" },
  { name: "Dumbbell Row", muscleGroup: "back", equipment: "dumbbells" },
  { name: "Dumbbell Walking Lunge", muscleGroup: "quads", equipment: "dumbbells", alternatives: ["Single Leg Dumbbell Hip Thrust", "Reverse Lunge"] },
  { name: "Assisted Dip", muscleGroup: "chest", equipment: "machine", alternatives: ["Decline Dumbbell Press", "Decline Barbell Press"] },
  { name: "Single-Arm Cable Curl", muscleGroup: "biceps", equipment: "cable" },
  { name: "Neutral-Grip Pulldown", muscleGroup: "back", equipment: "cable" },
  { name: "Lying Leg Curl", muscleGroup: "hamstrings", equipment: "machine", alternatives: ["Dumbbell Leg Curl", "Seated leg curl"] },
  { name: "Seated Face Pull", muscleGroup: "shoulders", equipment: "cable" },
  { name: "Single-Arm Rope Tricep Extension", muscleGroup: "triceps", equipment: "cable" },
  { name: "Lat Pulldown", muscleGroup: "back", equipment: "cable" },
  { name: "Military Press", muscleGroup: "shoulders", equipment: "barbell", alternatives: ["Standing Dumbbell Shoulder Press", "Dumbbell Seated Shoulder Press"] },
  { name: "Cable Flye", muscleGroup: "chest", equipment: "cable", alternatives: ["Dumbbell Fly", "Pec Deck"] },
  { name: "Dumbbell Supinated Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Single-Leg Leg Extension", muscleGroup: "quads", equipment: "machine" },
  { name: "Single-Leg Lying Leg Curl", muscleGroup: "hamstrings", equipment: "machine" },
  { name: "Machine Seated Hip Abduction", muscleGroup: "glutes", equipment: "machine", alternatives: ["Standing Cable Hip Abduction", "Band lateral walk"] },
  { name: "Crunch", muscleGroup: "core", equipment: "bodyweight" },
  { name: "Plank", muscleGroup: "core", equipment: "bodyweight" },
  { name: "Dumbbell Bench Press", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Seated Cable Row", muscleGroup: "back", equipment: "cable", alternatives: ["1-Arm Dumbbell Row", "Dumbbell Row"] },
  { name: "Reverse Lunge", muscleGroup: "quads", equipment: "dumbbells" },
  { name: "Behind-the-Neck Lat Pulldown", muscleGroup: "back", equipment: "cable" },
  { name: "Spider Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Dumbbell Skull Crusher", muscleGroup: "triceps", equipment: "dumbbells" },
  { name: "Incline Dumbbell Bench Press", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Standing Hammer Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Rope Tricep Pressdown", muscleGroup: "triceps", equipment: "cable" },
  { name: "Leg Press", muscleGroup: "quads", equipment: "machine" },
  { name: "Cable Kickback", muscleGroup: "glutes", equipment: "cable" },
  { name: "Cable Crunch", muscleGroup: "core", equipment: "cable" },
  { name: "Barbell Overhead Press", muscleGroup: "shoulders", equipment: "barbell" },
  { name: "Bayesian Cable Curl", muscleGroup: "biceps", equipment: "cable" },
  { name: "Cable Lateral Raise (both arms)", muscleGroup: "shoulders", equipment: "cable" },
  { name: "Dumbbell Incline Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Overhead Dumbbell Tricep Extension", muscleGroup: "triceps", equipment: "dumbbells" },
  { name: "Machine Lateral Raise", muscleGroup: "shoulders", equipment: "machine" },
  { name: "Tricep Dip", muscleGroup: "triceps", equipment: "bodyweight" },
  { name: "Supinated Pulldown", muscleGroup: "back", equipment: "cable", alternatives: ["Reverse Grip Assisted Pullup", "Chin-Up"] },
  { name: "Standing Dumbbell Shoulder Press", muscleGroup: "shoulders", equipment: "dumbbells" },
  { name: "Dumbbell Fly", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Decline Dumbbell Press", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Decline Barbell Press", muscleGroup: "chest", equipment: "barbell" },
  { name: "Standing Cable Hip Abduction", muscleGroup: "glutes", equipment: "cable" },
  { name: "Dumbbell Leg Curl", muscleGroup: "hamstrings", equipment: "dumbbells" },
  { name: "Dumbbell Standing Calf Raise", muscleGroup: "calves", equipment: "dumbbells" },
  { name: "Single Leg Dumbbell Hip Thrust", muscleGroup: "glutes", equipment: "dumbbells" },
  { name: "Assisted Chin-Up", muscleGroup: "back", equipment: "machine", alternatives: ["Assisted pull-up", "Supinated Pulldown"] },
  { name: "Bent Over Reverse Dumbbell Flye", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Reverse Pec Deck", "Reverse cable flye"] },
];
