-- 2026-12-24 (Session A): a coach's APRE/VBT/RPE choice for one athlete's
-- program slot. program_exercises.progression_mode belongs to the program, and
-- a library template's slots are shared by every athlete on it, so a coach's
-- tag for one client switched it on for all of them. Additive: one new table;
-- no existing row or column is changed. Reversible with DROP TABLE.
CREATE TABLE "athlete_progression_modes" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"program_exercise_id" integer NOT NULL,
	"mode" text,
	"vbt_mvt_mps" real,
	"vbt_target_velocity_mps" real,
	"set_by_user_id" text,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "athlete_progression_mode_unique" UNIQUE("user_id","program_exercise_id")
);
