/**
 * shared/catalog/programs.ts
 *
 * Program template catalog. The first four entries are the original seed
 * (moved verbatim out of server/seed.ts); the rest are equipment-specific
 * templates so athletes training at home, in a hotel or with only a
 * kettlebell have a real program to pick — not just gym splits.
 *
 * Each phase's workouts apply from `startWeek` until the next phase starts
 * (same convention the workout screen and program detail already use).
 */
import type { WorkoutDef, WorkoutExerciseDef } from "./base-exercises";
import type { EquipmentToken } from "../equipment";

export interface CatalogProgram {
  name: string;
  description: string;
  daysPerWeek: number;
  totalWeeks: number;
  type: string;
  pathway: string | null;
  phases: Array<{ startWeek: number; workouts: WorkoutDef[] }>;
}

export interface ProgramMeta {
  goal: string;          // eyebrow on the template card
  subtitle: string;
  level: string;
  duration: string;      // per-session time
  accent: "volt" | "emerald" | "sapphire" | "amber" | "orchid" | "crimson";
  /** What you need to run it — shown as chips and used to rank templates against the athlete's kit. */
  needs: EquipmentToken[];
  setting: "Gym" | "Home" | "Anywhere";
  phases: Array<{ name: string; description: string; weeks: [number, number] }>;
}

function e(name: string, sets: number, reps: string, rpe: number, restTime: string): WorkoutExerciseDef {
  return { name, sets, reps, rpe, restTime };
}

export const CATALOG_PROGRAMS: CatalogProgram[] = [
  {
    name: "Powerbuilding 4x/Week",
    description: "A 10-week program combining powerlifting and bodybuilding. Weeks 1-5 focus on hypertrophy, weeks 6-10 on strength.",
    daysPerWeek: 4,
    totalWeeks: 10,
    type: "powerbuilding",
    pathway: "hypertrophy",
    phases: [
    { startWeek: 1, workouts: [
      {
        dayNumber: 1, dayLabel: "Upper Body #1",
        exercises: [
          e("Barbell Bench Press", 4, "6", 7, "3-4min"),
          e("Weighted Pull-Up", 3, "6", 7, "3-4min"),
          e("Standing Arnold Dumbbell Press", 3, "12", 8, "2-3min"),
          e("Chest-Supported Dumbbell Row", 3, "12", 8, "2-3min"),
          e("Dumbbell Lateral Raise", 3, "15", 9, "1-2min"),
          e("Barbell Curl", 3, "10", 8, "1-2min"),
          e("Barbell Skull Crusher", 3, "10", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Lower Body #1",
        exercises: [
          e("Back Squat", 4, "6", 7, "3-4min"),
          e("Romanian Deadlift", 3, "10", 8, "2-3min"),
          e("Hip Thrust", 3, "10", 8, "2-3min"),
          e("Leg Extension", 3, "12", 9, "1-2min"),
          e("Leg Curl", 3, "12", 9, "1-2min"),
          e("Standing Calf Raise", 4, "10", 8, "1-2min"),
          e("Hanging Leg Raise", 3, "10", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Upper Body #2",
        exercises: [
          e("Close-Grip Bench Press", 4, "8", 7, "3-4min"),
          e("Pendlay Row", 3, "8", 7, "2-3min"),
          e("Dumbbell Incline Press", 3, "10", 8, "2-3min"),
          e("Weighted Dip", 3, "8", 8, "2-3min"),
          e("Face Pull", 3, "15", 8, "1-2min"),
          e("Hammer Curl", 3, "12", 8, "1-2min"),
          e("Triceps Pressdown", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 4, dayLabel: "Lower Body #2",
        exercises: [
          e("Deadlift", 4, "5", 7, "3-4min"),
          e("Bulgarian Split Squat", 3, "10", 8, "2-3min"),
          e("Glute Ham Raise", 3, "10", 8, "2-3min"),
          e("Leg Extension", 3, "15", 9, "1-2min"),
          e("Nordic Ham Curl", 3, "6", 9, "2-3min"),
          e("Seated Calf Raise", 4, "12", 8, "1-2min"),
          e("V Sit-Up", 3, "15", 8, "1-2min"),
        ],
      },
    ] },
    { startWeek: 6, workouts: [
      {
        dayNumber: 1, dayLabel: "Upper Body #1",
        exercises: [
          e("Pause Barbell Bench Press", 4, "3", 7, "4-5min"),
          e("Weighted Pull-Up", 4, "4", 7, "3-4min"),
          e("Overhead Press", 3, "6", 8, "3-4min"),
          e("Helms Row", 3, "10", 8, "2-3min"),
          e("Lean-Away Lateral Raise", 3, "12", 9, "1-2min"),
          e("EZ Bar Curl", 3, "10", 8, "1-2min"),
          e("Floor Skull Crusher", 3, "10", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Lower Body #1",
        exercises: [
          e("Low-Bar Back Squat", 4, "3", 7, "4-5min"),
          e("Snatch-Grip Romanian Deadlift", 3, "8", 8, "2-3min"),
          e("Hip Thrust", 3, "8", 8, "2-3min"),
          e("Leg Extension", 3, "15", 9, "1-2min"),
          e("Nordic Ham Curl", 3, "6", 9, "2-3min"),
          e("Standing Calf Raise", 4, "8", 8, "1-2min"),
          e("Bicycle Crunch", 3, "10", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Upper Body #2",
        exercises: [
          e("Flat-Back Barbell Bench Press", 4, "5", 7, "3-4min"),
          e("Chest-Supported T-Bar Row", 3, "8", 7, "2-3min"),
          e("Barbell Floor Press", 3, "6", 8, "3-4min"),
          e("Chin-Up", 3, "6", 8, "2-3min"),
          e("Upright Row", 3, "12", 8, "1-2min"),
          e("Incline Dumbbell Curl", 3, "10", 8, "1-2min"),
          e("Triceps Pressdown", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 4, dayLabel: "Lower Body #2",
        exercises: [
          e("Pause Deadlift", 4, "3", 7, "4-5min"),
          e("Sumo Box Squat", 3, "6", 8, "3-4min"),
          e("Barbell 45 Degree Hyperextension", 3, "10", 8, "2-3min"),
          e("Leg Extension", 3, "15", 9, "1-2min"),
          e("Leg Curl", 3, "15", 9, "1-2min"),
          e("Seated Calf Raise", 4, "10", 8, "1-2min"),
          e("Hanging Leg Raise", 3, "12", 8, "1-2min"),
        ],
      },
    ] },
    ],
  },
  {
    name: "Fundamentals Full Body",
    description: "An 8-week full body program for beginners. 3 days per week with hypertrophy base (weeks 1-4) and strength base (weeks 5-8).",
    daysPerWeek: 3,
    totalWeeks: 8,
    type: "fundamentals_fullbody",
    pathway: "fatLoss",
    phases: [
    { startWeek: 1, workouts: [
      {
        dayNumber: 1, dayLabel: "Full Body #1",
        exercises: [
          e("Back Squat", 3, "10", 7, "2-3min"),
          e("Dumbbell Seated Shoulder Press", 3, "12", 8, "2-3min"),
          e("Single-Arm Lat Pulldown", 3, "12", 8, "2-3min"),
          e("Hip Thrust", 3, "10", 8, "2-3min"),
          e("Pec Deck", 3, "15", 9, "1-2min"),
          e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
          e("Cable Lateral Raise", 3, "15", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Full Body #2",
        exercises: [
          e("Deadlift", 3, "6", 7, "3-4min"),
          e("Close-Grip Bench Press", 3, "8", 7, "2-3min"),
          e("Dumbbell Row", 3, "12", 8, "2-3min"),
          e("Dumbbell Walking Lunge", 3, "12", 8, "1-2min"),
          e("Assisted Dip", 3, "12", 8, "1-2min"),
          e("Bicycle Crunch", 3, "10", 7, "1-2min"),
          e("Single-Arm Cable Curl", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Full Body #3",
        exercises: [
          e("Back Squat", 3, "8", 7, "2-3min"),
          e("Barbell Bench Press", 3, "10", 7, "2-3min"),
          e("Neutral-Grip Pulldown", 3, "12", 8, "2-3min"),
          e("Lying Leg Curl", 3, "12", 8, "2-3min"),
          e("Seated Face Pull", 3, "15", 8, "1-2min"),
          e("Single-Arm Rope Tricep Extension", 3, "12", 8, "1-2min"),
          e("Standing Calf Raise", 3, "12", 8, "1-2min"),
        ],
      },
    ] },
    { startWeek: 5, workouts: [
      {
        dayNumber: 1, dayLabel: "Full Body #1",
        exercises: [
          e("Back Squat", 3, "8", 8, "2-3min"),
          e("Dumbbell Seated Shoulder Press", 3, "10", 8, "2-3min"),
          e("Single-Arm Lat Pulldown", 3, "12", 9, "2-3min"),
          e("Hip Thrust", 3, "8", 9, "2-3min"),
          e("Pec Deck", 3, "15", 9, "1-2min"),
          e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
          e("Cable Lateral Raise", 3, "12", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Full Body #2",
        exercises: [
          e("Deadlift", 3, "3", 8, "3-4min"),
          e("Close-Grip Bench Press", 3, "5", 7, "2-3min"),
          e("Dumbbell Row", 3, "12", 8, "2-3min"),
          e("Dumbbell Walking Lunge", 3, "12", 8, "1-2min"),
          e("Assisted Dip", 3, "12", 8, "1-2min"),
          e("Bicycle Crunch", 3, "10", 7, "1-2min"),
          e("Single-Arm Cable Curl", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Full Body #3",
        exercises: [
          e("Back Squat", 3, "5", 8, "2-3min"),
          e("Barbell Bench Press", 3, "10", 8, "2-3min"),
          e("Neutral-Grip Pulldown", 3, "15", 8, "2-3min"),
          e("Lying Leg Curl", 3, "12", 8, "2-3min"),
          e("Seated Face Pull", 3, "15", 8, "1-2min"),
          e("Single-Arm Rope Tricep Extension", 3, "12", 8, "1-2min"),
          e("Standing Calf Raise", 3, "10", 8, "1-2min"),
        ],
      },
    ] },
    ],
  },
  {
    name: "Fundamentals Upper/Lower",
    description: "An 8-week upper/lower split for intermediates. 4 days per week with hypertrophy base (weeks 1-4) and strength base (weeks 5-8).",
    daysPerWeek: 4,
    totalWeeks: 8,
    type: "fundamentals_upper_lower",
    pathway: "hypertrophy",
    phases: [
    { startWeek: 1, workouts: [
      {
        dayNumber: 1, dayLabel: "Lower Body #1",
        exercises: [
          e("Back Squat", 3, "6", 7, "3-4min"),
          e("Romanian Deadlift", 3, "10", 7, "2-3min"),
          e("Hip Thrust", 3, "12", 8, "2-3min"),
          e("Leg Extension", 3, "12", 9, "1-2min"),
          e("Lying Leg Curl", 3, "12", 9, "1-2min"),
          e("Machine Seated Hip Abduction", 3, "6", 7, "1-2min"),
          e("Crunch", 3, "12", 7, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Upper Body #1",
        exercises: [
          e("Barbell Bench Press", 3, "5", 7, "3-4min"),
          e("Lat Pulldown", 3, "10", 8, "2-3min"),
          e("Military Press", 3, "10", 7, "3-4min"),
          e("Chest-Supported T-Bar Row", 3, "12", 8, "2-3min"),
          e("Cable Flye", 3, "12", 8, "1-2min"),
          e("Dumbbell Supinated Curl", 3, "10", 8, "1-2min"),
          e("Single-Arm Rope Tricep Extension", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Lower Body #2",
        exercises: [
          e("Deadlift", 3, "8", 7, "3-4min"),
          e("Dumbbell Walking Lunge", 3, "10", 8, "2-3min"),
          e("Single-Leg Leg Extension", 3, "15", 8, "1-2min"),
          e("Single-Leg Lying Leg Curl", 3, "15", 8, "1-2min"),
          e("Standing Calf Raise", 3, "10", 8, "1-2min"),
          e("Plank", 3, "20sec", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 4, dayLabel: "Upper Body #2",
        exercises: [
          e("Dumbbell Bench Press", 3, "10", 7, "2-3min"),
          e("Seated Cable Row", 3, "12", 8, "2-3min"),
          e("Dumbbell Seated Shoulder Press", 3, "12", 8, "2-3min"),
          e("Behind-the-Neck Lat Pulldown", 3, "15", 8, "1-2min"),
          e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
          e("Spider Curl", 3, "12", 8, "1-2min"),
          e("Dumbbell Skull Crusher", 3, "12", 8, "1-2min"),
        ],
      },
    ] },
    { startWeek: 5, workouts: [
      {
        dayNumber: 1, dayLabel: "Lower Body #1",
        exercises: [
          e("Back Squat", 3, "4", 8, "3-4min"),
          e("Romanian Deadlift", 3, "8", 8, "2-3min"),
          e("Hip Thrust", 3, "10", 9, "2-3min"),
          e("Leg Extension", 3, "10", 9, "1-2min"),
          e("Lying Leg Curl", 3, "10", 9, "1-2min"),
          e("Machine Seated Hip Abduction", 3, "6", 8, "1-2min"),
          e("Crunch", 3, "15", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Upper Body #1",
        exercises: [
          e("Barbell Bench Press", 3, "3", 8, "3-4min"),
          e("Lat Pulldown", 3, "8", 9, "2-3min"),
          e("Military Press", 3, "8", 8, "3-4min"),
          e("Chest-Supported T-Bar Row", 3, "10", 9, "2-3min"),
          e("Cable Flye", 3, "10", 9, "1-2min"),
          e("Dumbbell Supinated Curl", 3, "8", 9, "1-2min"),
          e("Single-Arm Rope Tricep Extension", 3, "10", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Lower Body #2",
        exercises: [
          e("Deadlift", 3, "5", 8, "3-4min"),
          e("Dumbbell Walking Lunge", 3, "8", 9, "2-3min"),
          e("Single-Leg Leg Extension", 3, "12", 9, "1-2min"),
          e("Single-Leg Lying Leg Curl", 3, "12", 9, "1-2min"),
          e("Standing Calf Raise", 3, "8", 9, "1-2min"),
          e("Plank", 3, "30sec", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 4, dayLabel: "Upper Body #2",
        exercises: [
          e("Dumbbell Bench Press", 3, "8", 8, "2-3min"),
          e("Seated Cable Row", 3, "10", 9, "2-3min"),
          e("Dumbbell Seated Shoulder Press", 3, "10", 9, "2-3min"),
          e("Behind-the-Neck Lat Pulldown", 3, "12", 9, "1-2min"),
          e("Reverse Pec Deck", 3, "12", 9, "1-2min"),
          e("Spider Curl", 3, "10", 9, "1-2min"),
          e("Dumbbell Skull Crusher", 3, "10", 9, "1-2min"),
        ],
      },
    ] },
    ],
  },
  {
    name: "Fundamentals Body Part Split",
    description: "An 8-week body part split for those who prefer training one muscle group per session. 5 days per week.",
    daysPerWeek: 5,
    totalWeeks: 8,
    type: "fundamentals_bodypart",
    pathway: "hypertrophy",
    phases: [
    { startWeek: 1, workouts: [
      {
        dayNumber: 1, dayLabel: "Chest/Triceps",
        exercises: [
          e("Barbell Bench Press", 3, "6", 7, "3-4min"),
          e("Incline Dumbbell Bench Press", 3, "10", 8, "2-3min"),
          e("Cable Flye", 3, "12", 9, "1-2min"),
          e("Assisted Dip", 3, "10", 8, "1-2min"),
          e("Rope Tricep Pressdown", 3, "12", 8, "1-2min"),
          e("Overhead Dumbbell Tricep Extension", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Back/Biceps",
        exercises: [
          e("Lat Pulldown", 3, "8", 7, "2-3min"),
          e("Seated Cable Row", 3, "10", 8, "2-3min"),
          e("Chest-Supported T-Bar Row", 3, "12", 8, "2-3min"),
          e("Single-Arm Lat Pulldown", 3, "12", 9, "1-2min"),
          e("Dumbbell Supinated Curl", 3, "10", 8, "1-2min"),
          e("Standing Hammer Curl", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Legs",
        exercises: [
          e("Back Squat", 3, "6", 7, "3-4min"),
          e("Leg Press", 3, "12", 8, "2-3min"),
          e("Lying Leg Curl", 3, "10", 8, "1-2min"),
          e("Leg Extension", 3, "12", 9, "1-2min"),
          e("Cable Kickback", 3, "12", 8, "1-2min"),
          e("Standing Calf Raise", 3, "12", 8, "1-2min"),
          e("Cable Crunch", 3, "12", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 4, dayLabel: "Shoulders",
        exercises: [
          e("Barbell Overhead Press", 3, "8", 7, "3-4min"),
          e("Dumbbell Lateral Raise", 3, "15", 8, "1-2min"),
          e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
          e("Machine Lateral Raise", 3, "12", 9, "1-2min"),
          e("Face Pull", 3, "15", 8, "1-2min"),
        ],
      },
      {
        dayNumber: 5, dayLabel: "Arms",
        exercises: [
          e("Bayesian Cable Curl", 3, "10", 8, "1-2min"),
          e("Rope Tricep Pressdown", 3, "10", 8, "1-2min"),
          e("Dumbbell Incline Curl", 3, "12", 8, "1-2min"),
          e("Overhead Dumbbell Tricep Extension", 3, "12", 8, "1-2min"),
          e("Standing Hammer Curl", 3, "12", 8, "1-2min"),
          e("Tricep Dip", 3, "10", 8, "1-2min"),
        ],
      },
    ] },
    { startWeek: 5, workouts: [
      {
        dayNumber: 1, dayLabel: "Chest/Triceps",
        exercises: [
          e("Barbell Bench Press", 3, "4", 8, "3-4min"),
          e("Incline Dumbbell Bench Press", 3, "8", 9, "2-3min"),
          e("Cable Flye", 3, "10", 9, "1-2min"),
          e("Assisted Dip", 3, "8", 9, "1-2min"),
          e("Rope Tricep Pressdown", 3, "10", 9, "1-2min"),
          e("Overhead Dumbbell Tricep Extension", 3, "10", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 2, dayLabel: "Back/Biceps",
        exercises: [
          e("Lat Pulldown", 3, "6", 8, "2-3min"),
          e("Seated Cable Row", 3, "8", 9, "2-3min"),
          e("Chest-Supported T-Bar Row", 3, "10", 9, "2-3min"),
          e("Single-Arm Lat Pulldown", 3, "10", 9, "1-2min"),
          e("Dumbbell Supinated Curl", 3, "8", 9, "1-2min"),
          e("Standing Hammer Curl", 3, "10", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 3, dayLabel: "Legs",
        exercises: [
          e("Back Squat", 3, "4", 8, "3-4min"),
          e("Leg Press", 3, "10", 9, "2-3min"),
          e("Lying Leg Curl", 3, "8", 9, "1-2min"),
          e("Leg Extension", 3, "10", 9, "1-2min"),
          e("Cable Kickback", 3, "10", 9, "1-2min"),
          e("Standing Calf Raise", 3, "10", 9, "1-2min"),
          e("Cable Crunch", 3, "10", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 4, dayLabel: "Shoulders",
        exercises: [
          e("Barbell Overhead Press", 3, "5", 8, "3-4min"),
          e("Dumbbell Lateral Raise", 3, "12", 9, "1-2min"),
          e("Reverse Pec Deck", 3, "12", 9, "1-2min"),
          e("Machine Lateral Raise", 3, "10", 9, "1-2min"),
          e("Face Pull", 3, "12", 9, "1-2min"),
        ],
      },
      {
        dayNumber: 5, dayLabel: "Arms",
        exercises: [
          e("Bayesian Cable Curl", 3, "8", 9, "1-2min"),
          e("Rope Tricep Pressdown", 3, "8", 9, "1-2min"),
          e("Dumbbell Incline Curl", 3, "10", 9, "1-2min"),
          e("Overhead Dumbbell Tricep Extension", 3, "10", 9, "1-2min"),
          e("Standing Hammer Curl", 3, "10", 9, "1-2min"),
          e("Tricep Dip", 3, "8", 9, "1-2min"),
        ],
      },
    ] },
    ],
  },
  {
    name: "Home Dumbbell Builder",
    description: "An 8-week muscle-building plan that only needs a pair of adjustable dumbbells and a bench. Full body, three days a week.",
    daysPerWeek: 3,
    totalWeeks: 8,
    type: "home_dumbbell",
    pathway: "hypertrophy",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Full Body A", exercises: [
          e("Goblet Squat", 3, "10-12", 7, "2min"),
          e("Dumbbell Bench Press", 3, "8-12", 8, "2min"),
          e("Dumbbell Bent-Over Row", 3, "10-12", 8, "90s"),
          e("Dumbbell Romanian Deadlift", 3, "10", 7, "2min"),
          e("Dumbbell Lateral Raise", 3, "12-15", 9, "60s"),
          e("Dead Bug", 3, "8/side", 7, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Full Body B", exercises: [
          e("Bulgarian Split Squat", 3, "8-10/leg", 8, "90s"),
          e("Standing Dumbbell Shoulder Press", 3, "8-10", 8, "2min"),
          e("Single-Arm Row", 3, "10-12/arm", 8, "90s"),
          e("Single Leg Dumbbell Hip Thrust", 3, "10/leg", 8, "90s"),
          e("Hammer Curl", 3, "10-12", 9, "60s"),
          e("Overhead Dumbbell Tricep Extension", 3, "10-12", 9, "60s"),
        ] },
        { dayNumber: 3, dayLabel: "Full Body C", exercises: [
          e("Dumbbell Reverse Lunge", 3, "10/leg", 8, "90s"),
          e("Incline Dumbbell Bench Press", 3, "8-12", 8, "2min"),
          e("Dumbbell Pullover", 3, "10-12", 8, "90s"),
          e("Dumbbell Leg Curl", 3, "10-12", 9, "60s"),
          e("Bent Over Reverse Dumbbell Flye", 3, "12-15", 9, "60s"),
          e("Suitcase Carry", 3, "40m/side", 7, "60s"),
        ] },
      ] },
      { startWeek: 5, workouts: [
        { dayNumber: 1, dayLabel: "Full Body A", exercises: [
          e("Goblet Squat", 4, "8", 8, "2min"),
          e("Dumbbell Bench Press", 4, "6-8", 8, "2-3min"),
          e("Dumbbell Bent-Over Row", 4, "8", 8, "2min"),
          e("Dumbbell Romanian Deadlift", 3, "8", 8, "2min"),
          e("Dumbbell Lateral Raise", 3, "12-15", 9, "60s"),
          e("Plank", 3, "45s", 7, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Full Body B", exercises: [
          e("Bulgarian Split Squat", 4, "6-8/leg", 8, "2min"),
          e("Standing Dumbbell Shoulder Press", 4, "6-8", 8, "2min"),
          e("Single-Arm Row", 4, "8/arm", 8, "90s"),
          e("Single Leg Dumbbell Hip Thrust", 3, "8/leg", 9, "90s"),
          e("Zottman Curl", 3, "10", 9, "60s"),
          e("Dumbbell Skull Crusher", 3, "10", 9, "60s"),
        ] },
        { dayNumber: 3, dayLabel: "Full Body C", exercises: [
          e("Dumbbell Step-Up", 3, "8/leg", 8, "90s"),
          e("Incline Dumbbell Bench Press", 4, "6-8", 8, "2min"),
          e("Renegade Row", 3, "6/side", 8, "90s"),
          e("Dumbbell Leg Curl", 3, "10", 9, "60s"),
          e("Dumbbell Push Press", 3, "6", 8, "2min"),
          e("Dumbbell Farmer Carry", 3, "40m", 8, "90s"),
        ] },
      ] },
    ],
  },
  {
    name: "Anywhere Bodyweight",
    description: "Six weeks, zero equipment. Strength, conditioning and core you can do in a living room, hotel or park. Add a pull-up bar to unlock the pulling work.",
    daysPerWeek: 3,
    totalWeeks: 6,
    type: "bodyweight",
    pathway: "fatLoss",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Lower + Core", exercises: [
          e("Air Squat", 3, "15-20", 7, "60s"),
          e("Bodyweight Reverse Lunge", 3, "10/leg", 7, "60s"),
          e("Glute Bridge", 3, "15", 7, "45s"),
          e("Wall Sit", 3, "40s", 8, "45s"),
          e("Dead Bug", 3, "8/side", 7, "30s"),
          e("Side Plank", 2, "30s/side", 7, "30s"),
        ] },
        { dayNumber: 2, dayLabel: "Upper + Conditioning", exercises: [
          e("Push-Up", 4, "AMRAP-2", 8, "75s"),
          e("Pike Push-Up", 3, "6-10", 8, "75s"),
          e("Superman", 3, "12", 7, "45s"),
          e("Diamond Push-Up", 2, "AMRAP-2", 8, "60s"),
          e("Mountain Climber", 4, "30s", 8, "30s"),
          e("Burpee", 4, "8", 8, "45s"),
        ] },
        { dayNumber: 3, dayLabel: "Full Body Circuit", exercises: [
          e("Jump Squat", 4, "10", 8, "60s"),
          e("Push-Up", 3, "12", 8, "60s"),
          e("Walking Lunge", 3, "12/leg", 8, "60s"),
          e("Plank Shoulder Tap", 3, "20", 7, "45s"),
          e("Bear Crawl", 3, "30s", 8, "45s"),
          e("High Knees", 4, "30s", 8, "30s"),
        ] },
      ] },
      { startWeek: 4, workouts: [
        { dayNumber: 1, dayLabel: "Lower + Core", exercises: [
          e("Pistol Squat (Assisted)", 3, "5-8/leg", 8, "90s"),
          e("Walking Lunge", 3, "14/leg", 8, "60s"),
          e("Single-Leg Glute Bridge", 3, "12/leg", 8, "45s"),
          e("Lateral Lunge", 3, "10/side", 7, "45s"),
          e("Hollow Body Hold", 3, "30s", 8, "45s"),
          e("Calf Raise", 3, "20", 8, "30s"),
        ] },
        { dayNumber: 2, dayLabel: "Upper + Conditioning", exercises: [
          e("Push-Up", 5, "AMRAP-1", 9, "75s"),
          e("Pike Push-Up", 4, "8-12", 8, "75s"),
          e("Negative Pull-Up", 3, "5", 8, "90s"),
          e("Diamond Push-Up", 3, "AMRAP-2", 8, "60s"),
          e("Burpee", 5, "10", 9, "45s"),
          e("Reverse Crunch", 3, "15", 8, "30s"),
        ] },
        { dayNumber: 3, dayLabel: "Full Body Circuit", exercises: [
          e("Skater Jump", 4, "10/side", 8, "45s"),
          e("Push-Up", 4, "15", 8, "45s"),
          e("Jump Squat", 4, "12", 8, "45s"),
          e("Bird Dog", 3, "10/side", 7, "30s"),
          e("Bear Crawl", 4, "30s", 8, "30s"),
          e("Mountain Climber", 4, "40s", 8, "20s"),
        ] },
      ] },
    ],
  },
  {
    name: "Kettlebell Strength & Conditioning",
    description: "One or two kettlebells, three sessions a week. Swings, presses, squats and carries that build strength and serious conditioning in under 45 minutes.",
    daysPerWeek: 3,
    totalWeeks: 6,
    type: "kettlebell",
    pathway: "fatLoss",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Hinge + Press", exercises: [
          e("Kettlebell Deadlift", 3, "10", 7, "90s"),
          e("Kettlebell Swing", 5, "15", 8, "60s"),
          e("Kettlebell Press", 4, "6/arm", 8, "90s"),
          e("Kettlebell Row", 3, "10/arm", 8, "60s"),
          e("Kettlebell Halo", 2, "8/dir", 6, "30s"),
        ] },
        { dayNumber: 2, dayLabel: "Squat + Carry", exercises: [
          e("Kettlebell Goblet Squat", 4, "10", 8, "90s"),
          e("Kettlebell Reverse Lunge", 3, "8/leg", 8, "75s"),
          e("Push-Up", 3, "AMRAP-2", 8, "60s"),
          e("Kettlebell Front Rack Carry", 3, "40m/side", 8, "60s"),
          e("Kettlebell Russian Twist", 3, "12/side", 7, "45s"),
        ] },
        { dayNumber: 3, dayLabel: "Power + Get-Ups", exercises: [
          e("Kettlebell Clean", 4, "6/arm", 8, "75s"),
          e("Turkish Get-Up", 3, "2/side", 7, "90s"),
          e("Kettlebell Swing", 10, "10", 8, "30s"),
          e("Kettlebell Goblet Squat", 3, "12", 7, "60s"),
        ] },
      ] },
      { startWeek: 4, workouts: [
        { dayNumber: 1, dayLabel: "Hinge + Press", exercises: [
          e("Kettlebell Swing", 6, "20", 8, "60s"),
          e("Kettlebell Press", 5, "5/arm", 8, "90s"),
          e("Kettlebell Row", 4, "10/arm", 8, "60s"),
          e("Kettlebell Russian Twist", 3, "12/side", 7, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Squat + Carry", exercises: [
          e("Kettlebell Goblet Squat", 5, "8", 8, "90s"),
          e("Kettlebell Reverse Lunge", 3, "10/leg", 8, "75s"),
          e("Pike Push-Up", 3, "8", 8, "60s"),
          e("Kettlebell Front Rack Carry", 4, "40m/side", 8, "60s"),
        ] },
        { dayNumber: 3, dayLabel: "Power + Get-Ups", exercises: [
          e("Kettlebell Snatch", 5, "6/arm", 8, "75s"),
          e("Turkish Get-Up", 3, "3/side", 8, "90s"),
          e("Kettlebell Clean", 4, "8/arm", 8, "60s"),
          e("Kettlebell Swing", 10, "15", 9, "30s"),
        ] },
      ] },
    ],
  },
  {
    name: "Push / Pull / Legs",
    description: "The classic six-day hypertrophy split for experienced lifters with a full gym. Every muscle hit twice a week with high-quality volume.",
    daysPerWeek: 6,
    totalWeeks: 8,
    type: "ppl",
    pathway: "hypertrophy",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Push (Heavy)", exercises: [
          e("Barbell Bench Press", 4, "5-7", 8, "3min"),
          e("Standing Dumbbell Shoulder Press", 3, "8-10", 8, "2min"),
          e("Incline Dumbbell Bench Press", 3, "8-12", 8, "2min"),
          e("Cable Lateral Raise", 3, "12-15", 9, "60s"),
          e("Rope Tricep Pressdown", 3, "10-12", 9, "60s"),
          e("Overhead Dumbbell Tricep Extension", 2, "12", 9, "60s"),
        ] },
        { dayNumber: 2, dayLabel: "Pull (Heavy)", exercises: [
          e("Barbell Row", 4, "6-8", 8, "2-3min"),
          e("Pull-Up", 3, "6-10", 8, "2min"),
          e("Seated Cable Row", 3, "10-12", 8, "90s"),
          e("Face Pull", 3, "15", 8, "60s"),
          e("Barbell Curl", 3, "8-10", 9, "60s"),
          e("Hammer Curl", 2, "12", 9, "60s"),
        ] },
        { dayNumber: 3, dayLabel: "Legs (Heavy)", exercises: [
          e("Back Squat", 4, "5-7", 8, "3min"),
          e("Romanian Deadlift", 3, "8-10", 8, "2-3min"),
          e("Leg Press", 3, "10-12", 8, "2min"),
          e("Lying Leg Curl", 3, "10-12", 9, "60s"),
          e("Standing Calf Raise", 4, "10-12", 9, "60s"),
          e("Hanging Leg Raise", 3, "12", 8, "60s"),
        ] },
        { dayNumber: 4, dayLabel: "Push (Volume)", exercises: [
          e("Machine Chest Press", 3, "10-12", 9, "2min"),
          e("Machine Shoulder Press", 3, "10-12", 9, "90s"),
          e("Cable Flye", 3, "12-15", 9, "60s"),
          e("Dumbbell Lateral Raise", 4, "15-20", 9, "45s"),
          e("Dumbbell Skull Crusher", 3, "12", 9, "60s"),
        ] },
        { dayNumber: 5, dayLabel: "Pull (Volume)", exercises: [
          e("Lat Pulldown", 4, "10-12", 9, "90s"),
          e("Chest-Supported Dumbbell Row", 3, "12", 9, "90s"),
          e("Straight-Arm Pulldown", 3, "12-15", 9, "60s"),
          e("Reverse Pec Deck", 3, "15", 9, "60s"),
          e("Incline Dumbbell Curl", 3, "12", 9, "60s"),
          e("Bayesian Cable Curl", 2, "15", 9, "45s"),
        ] },
        { dayNumber: 6, dayLabel: "Legs (Volume)", exercises: [
          e("Hack Squat", 4, "10-12", 9, "2min"),
          e("Bulgarian Split Squat", 3, "10/leg", 9, "90s"),
          e("Hip Thrust", 3, "10-12", 9, "90s"),
          e("Leg Extension", 3, "15", 9, "60s"),
          e("Seated Leg Curl", 3, "12-15", 9, "60s"),
          e("Seated Calf Raise", 4, "15", 9, "45s"),
        ] },
      ] },
    ],
  },
  {
    name: "Express 2-Day Full Body",
    description: "Two 45-minute full-body sessions a week for shift workers, parents and busy schedules. Big lifts, minimum effective dose, maximum return.",
    daysPerWeek: 2,
    totalWeeks: 8,
    type: "express",
    pathway: "recomp",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Full Body A", exercises: [
          e("Trap Bar Deadlift", 3, "6-8", 8, "2-3min"),
          e("Dumbbell Bench Press", 3, "8-10", 8, "2min"),
          e("Lat Pulldown", 3, "10-12", 8, "90s"),
          e("Dumbbell Walking Lunge", 2, "10/leg", 8, "90s"),
          e("Pallof Press", 2, "10/side", 7, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Full Body B", exercises: [
          e("Goblet Squat", 3, "8-10", 8, "2min"),
          e("Standing Dumbbell Shoulder Press", 3, "8-10", 8, "2min"),
          e("Seated Cable Row", 3, "10-12", 8, "90s"),
          e("Dumbbell Romanian Deadlift", 3, "10", 8, "90s"),
          e("Dumbbell Farmer Carry", 2, "40m", 8, "60s"),
        ] },
      ] },
      { startWeek: 5, workouts: [
        { dayNumber: 1, dayLabel: "Full Body A", exercises: [
          e("Trap Bar Deadlift", 4, "5", 8, "3min"),
          e("Barbell Bench Press", 3, "6", 8, "2-3min"),
          e("Pull-Up", 3, "6-8", 8, "2min"),
          e("Bulgarian Split Squat", 2, "8/leg", 8, "90s"),
          e("Hanging Knee Raise", 2, "12", 7, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Full Body B", exercises: [
          e("Front Squat", 3, "6", 8, "2-3min"),
          e("Overhead Press", 3, "6", 8, "2min"),
          e("Barbell Row", 3, "8", 8, "2min"),
          e("Barbell Hip Thrust", 3, "8", 8, "90s"),
          e("Suitcase Carry", 2, "40m/side", 8, "60s"),
        ] },
      ] },
    ],
  },
  {
    name: "Athletic Performance",
    description: "Eight weeks of power, strength and conditioning for field and court athletes. Jumps, Olympic-style pulls, unilateral strength and repeat-sprint conditioning.",
    daysPerWeek: 4,
    totalWeeks: 8,
    type: "athletic",
    pathway: null,
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Lower Power", exercises: [
          e("Box Jump", 4, "4", 7, "90s"),
          e("Trap Bar Deadlift", 4, "5", 8, "3min"),
          e("Bulgarian Split Squat", 3, "6/leg", 8, "2min"),
          e("Nordic Ham Curl", 3, "5", 8, "2min"),
          e("Pallof Press", 3, "10/side", 7, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Upper Strength", exercises: [
          e("Medicine Ball Chest Pass", 4, "6", 7, "60s"),
          e("Barbell Bench Press", 4, "5", 8, "2-3min"),
          e("Pull-Up", 4, "6", 8, "2min"),
          e("Landmine Press", 3, "8/arm", 8, "90s"),
          e("Inverted Row", 3, "10", 8, "60s"),
        ] },
        { dayNumber: 3, dayLabel: "Total Body Power", exercises: [
          e("Power Clean", 5, "3", 7, "2-3min"),
          e("Front Squat", 4, "5", 8, "3min"),
          e("Skater Jump", 3, "6/side", 7, "60s"),
          e("Kettlebell Swing", 4, "12", 8, "60s"),
          e("Side Plank", 3, "30s/side", 7, "30s"),
        ] },
        { dayNumber: 4, dayLabel: "Conditioning", exercises: [
          e("Air Bike Sprint", 8, "15s on / 45s off", 9, "45s"),
          e("Sled Push", 6, "20m", 8, "90s"),
          e("Medicine Ball Slam", 4, "10", 8, "45s"),
          e("Dumbbell Farmer Carry", 4, "40m", 8, "60s"),
        ] },
      ] },
    ],
  },
  {
    name: "Glute & Lower Body Focus",
    description: "Four days a week — two lower days built around glutes and hamstrings, plus two upper days to keep everything balanced.",
    daysPerWeek: 4,
    totalWeeks: 8,
    type: "glute_focus",
    pathway: "hypertrophy",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Glutes + Hamstrings", exercises: [
          e("Barbell Hip Thrust", 4, "8-10", 8, "2min"),
          e("Romanian Deadlift", 3, "8-10", 8, "2min"),
          e("Bulgarian Split Squat", 3, "10/leg", 8, "90s"),
          e("Lying Leg Curl", 3, "12", 9, "60s"),
          e("Machine Seated Hip Abduction", 3, "15-20", 9, "45s"),
        ] },
        { dayNumber: 2, dayLabel: "Upper A", exercises: [
          e("Dumbbell Bench Press", 3, "8-12", 8, "2min"),
          e("Lat Pulldown", 3, "10-12", 8, "90s"),
          e("Standing Dumbbell Shoulder Press", 3, "10", 8, "90s"),
          e("Seated Cable Row", 3, "12", 8, "90s"),
          e("Cable Lateral Raise", 3, "15", 9, "45s"),
        ] },
        { dayNumber: 3, dayLabel: "Quads + Glutes", exercises: [
          e("Back Squat", 4, "6-8", 8, "2-3min"),
          e("Leg Press", 3, "12", 9, "2min"),
          e("Dumbbell Walking Lunge", 3, "12/leg", 8, "90s"),
          e("Cable Kickback", 3, "15/leg", 9, "45s"),
          e("Leg Extension", 3, "15", 9, "60s"),
        ] },
        { dayNumber: 4, dayLabel: "Upper B + Core", exercises: [
          e("Incline Dumbbell Bench Press", 3, "10", 8, "90s"),
          e("Chest-Supported Dumbbell Row", 3, "10-12", 8, "90s"),
          e("Face Pull", 3, "15", 8, "45s"),
          e("Hammer Curl", 2, "12", 9, "45s"),
          e("Rope Tricep Pressdown", 2, "12", 9, "45s"),
          e("Dead Bug", 3, "8/side", 7, "30s"),
        ] },
      ] },
    ],
  },
  {
    name: "Fat Loss Metcon",
    description: "Six weeks of strength-circuit hybrids: keep the muscle, raise the burn. Two strength days, two metabolic conditioning days.",
    daysPerWeek: 4,
    totalWeeks: 6,
    type: "metcon",
    pathway: "fatLoss",
    phases: [
      { startWeek: 1, workouts: [
        { dayNumber: 1, dayLabel: "Strength A", exercises: [
          e("Goblet Squat", 4, "10", 8, "90s"),
          e("Dumbbell Bench Press", 4, "10", 8, "90s"),
          e("Dumbbell Bent-Over Row", 4, "10", 8, "90s"),
          e("Plank", 3, "45s", 7, "30s"),
        ] },
        { dayNumber: 2, dayLabel: "Metcon A", exercises: [
          e("Kettlebell Swing", 5, "15", 8, "30s"),
          e("Dumbbell Thruster", 5, "10", 8, "30s"),
          e("Rower Intervals", 5, "250m", 8, "60s"),
          e("Burpee", 5, "8", 8, "30s"),
        ] },
        { dayNumber: 3, dayLabel: "Strength B", exercises: [
          e("Dumbbell Romanian Deadlift", 4, "10", 8, "90s"),
          e("Standing Dumbbell Shoulder Press", 4, "10", 8, "90s"),
          e("Lat Pulldown", 4, "12", 8, "90s"),
          e("Dumbbell Reverse Lunge", 3, "10/leg", 8, "60s"),
        ] },
        { dayNumber: 4, dayLabel: "Metcon B", exercises: [
          e("Air Bike Sprint", 8, "20s on / 40s off", 9, "40s"),
          e("Medicine Ball Slam", 4, "12", 8, "30s"),
          e("Mountain Climber", 4, "40s", 8, "20s"),
          e("Dumbbell Farmer Carry", 4, "40m", 8, "45s"),
        ] },
      ] },
    ],
  },
];

export const PROGRAM_META: Record<string, ProgramMeta> = {
  powerbuilding: {
    goal: "BUILD STRENGTH", subtitle: "Strength meets size", level: "Intermediate", duration: "60-90 min",
    accent: "volt", needs: ["barbell", "rack", "bench", "dumbbells", "cable_machine", "machine", "pullup_bar"], setting: "Gym",
    phases: [
      { name: "Hypertrophy", description: "High volume training to build muscle size. Focus on controlled reps, moderate weight, and progressive overload through volume.", weeks: [1, 5] },
      { name: "Strength", description: "Shift to heavier loads with lower reps. Build peak strength on the big compound lifts while maintaining muscle.", weeks: [6, 10] },
    ],
  },
  fundamentals_fullbody: {
    goal: "GET FIT", subtitle: "Train every muscle, every session", level: "Beginner to Intermediate", duration: "45-60 min",
    accent: "emerald", needs: ["barbell", "rack", "dumbbells", "cable_machine", "machine"], setting: "Gym",
    phases: [
      { name: "Hypertrophy Base", description: "Build a strong foundation with higher rep ranges. Learn movement patterns while developing muscle and work capacity.", weeks: [1, 4] },
      { name: "Strength Base", description: "Progress to heavier loads as your technique improves. Develop raw strength while keeping the muscle you've built.", weeks: [5, 8] },
    ],
  },
  fundamentals_upper_lower: {
    goal: "BUILD MUSCLE", subtitle: "Upper / lower, four days a week", level: "Beginner to Intermediate", duration: "50-70 min",
    accent: "sapphire", needs: ["barbell", "rack", "bench", "dumbbells", "cable_machine", "machine"], setting: "Gym",
    phases: [
      { name: "Hypertrophy Base", description: "Alternate upper and lower days with moderate to high reps. Build muscle across your entire frame with balanced volume.", weeks: [1, 4] },
      { name: "Strength Base", description: "Increase intensity while keeping the upper/lower structure. Push your compound lifts to new personal records.", weeks: [5, 8] },
    ],
  },
  fundamentals_bodypart: {
    goal: "GET LEAN", subtitle: "Maximum volume per muscle", level: "Beginner to Intermediate", duration: "45-60 min",
    accent: "amber", needs: ["barbell", "rack", "bench", "dumbbells", "cable_machine", "machine"], setting: "Gym",
    phases: [
      { name: "Hypertrophy Base", description: "Dedicated days per muscle group with higher volume. Each session targets a specific area for maximum growth stimulus.", weeks: [1, 4] },
      { name: "Strength Base", description: "Maintain the body part focus while shifting to heavier compound movements. Build strength in your weakest areas.", weeks: [5, 8] },
    ],
  },
  home_dumbbell: {
    goal: "BUILD MUSCLE · HOME", subtitle: "Dumbbells and a bench — that's it", level: "Beginner to Intermediate", duration: "40-50 min",
    accent: "emerald", needs: ["dumbbells", "bench"], setting: "Home",
    phases: [
      { name: "Volume", description: "Moderate weights, 8-15 reps, building the movement base and muscle across the whole body.", weeks: [1, 4] },
      { name: "Load", description: "Heavier dumbbells, lower reps and denser sessions to keep progressing without a barbell.", weeks: [5, 8] },
    ],
  },
  bodyweight: {
    goal: "GET FIT · NO EQUIPMENT", subtitle: "Anywhere, any time", level: "All levels", duration: "30-40 min",
    accent: "sapphire", needs: ["bodyweight"], setting: "Anywhere",
    phases: [
      { name: "Foundation", description: "Master squats, lunges, push-ups and core control with circuits that build work capacity.", weeks: [1, 3] },
      { name: "Progression", description: "Harder variations — single-leg squats, negatives and plyometrics — so bodyweight keeps challenging you.", weeks: [4, 6] },
    ],
  },
  kettlebell: {
    goal: "STRENGTH + CONDITIONING", subtitle: "One bell, endless work", level: "Beginner to Intermediate", duration: "35-45 min",
    accent: "orchid", needs: ["kettlebell"], setting: "Anywhere",
    phases: [
      { name: "Groove", description: "Own the swing, press, squat and get-up with crisp technique and steady volume.", weeks: [1, 3] },
      { name: "Power", description: "Snatches, heavier presses and swing density for real conditioning.", weeks: [4, 6] },
    ],
  },
  ppl: {
    goal: "BUILD MUSCLE", subtitle: "Six days, every muscle twice", level: "Intermediate to Advanced", duration: "60-75 min",
    accent: "volt", needs: ["barbell", "rack", "bench", "dumbbells", "cable_machine", "machine", "pullup_bar", "leg_press"], setting: "Gym",
    phases: [
      { name: "Heavy + Volume", description: "Each muscle gets a heavy day and a volume day every week. Add load or reps whenever you beat the top of a range.", weeks: [1, 8] },
    ],
  },
  express: {
    goal: "BUSY SCHEDULE", subtitle: "Two sessions, full results", level: "All levels", duration: "40-45 min",
    accent: "amber", needs: ["dumbbells", "trap_bar", "cable_machine", "barbell", "rack", "pullup_bar"], setting: "Gym",
    phases: [
      { name: "Build", description: "Dumbbell-led full-body sessions to build the base in minimal time.", weeks: [1, 4] },
      { name: "Strength", description: "Barbell compounds take over for strength with the same two-day commitment.", weeks: [5, 8] },
    ],
  },
  athletic: {
    goal: "PERFORM", subtitle: "Power, speed and strength", level: "Intermediate", duration: "50-60 min",
    accent: "crimson", needs: ["barbell", "rack", "bench", "trap_bar", "plyo_box", "kettlebell", "medicine_ball", "pullup_bar", "bike", "sled", "landmine"], setting: "Gym",
    phases: [
      { name: "Power + Strength", description: "Jumps and throws first while fresh, then heavy strength, then single-leg and trunk work.", weeks: [1, 8] },
    ],
  },
  glute_focus: {
    goal: "SHAPE + STRENGTH", subtitle: "Glutes and legs first", level: "Beginner to Intermediate", duration: "50-60 min",
    accent: "orchid", needs: ["barbell", "rack", "bench", "dumbbells", "cable_machine", "machine", "leg_press"], setting: "Gym",
    phases: [
      { name: "Build", description: "Two lower sessions centered on hip thrusts, hinges and lunges, with two balanced upper days.", weeks: [1, 8] },
    ],
  },
  metcon: {
    goal: "LOSE FAT", subtitle: "Strength meets conditioning", level: "All levels", duration: "35-45 min",
    accent: "crimson", needs: ["dumbbells", "kettlebell", "rower", "bike", "medicine_ball", "cable_machine"], setting: "Gym",
    phases: [
      { name: "Burn", description: "Alternate strength days that protect muscle with conditioning days that drive the deficit.", weeks: [1, 6] },
    ],
  },
};

export function programMetaFor(type: string | null | undefined): ProgramMeta | null {
  return (type && PROGRAM_META[type]) || null;
}
