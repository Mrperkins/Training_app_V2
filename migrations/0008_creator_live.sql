CREATE TABLE "creator_live_participants" (
	"id" serial PRIMARY KEY NOT NULL,
	"live_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"workout_log_id" integer,
	"joined_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"duration_min" integer,
	CONSTRAINT "creator_live_participants_unique" UNIQUE("live_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "creator_live_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"creator_id" integer NOT NULL,
	"workout_log_id" integer,
	"program_workout_id" integer,
	"program_id" integer,
	"source" text DEFAULT 'auto' NOT NULL,
	"title" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"drop_id" integer
);
--> statement-breakpoint
ALTER TABLE "creators" ADD COLUMN "auto_live" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "creator_live_participants" ADD CONSTRAINT "creator_live_participants_live_id_creator_live_sessions_id_fk" FOREIGN KEY ("live_id") REFERENCES "public"."creator_live_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_live_sessions" ADD CONSTRAINT "creator_live_sessions_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_live_sessions" ADD CONSTRAINT "creator_live_sessions_program_workout_id_program_workouts_id_fk" FOREIGN KEY ("program_workout_id") REFERENCES "public"."program_workouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_live_sessions" ADD CONSTRAINT "creator_live_sessions_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "creator_live_sessions_creator_idx" ON "creator_live_sessions" USING btree ("creator_id","started_at");