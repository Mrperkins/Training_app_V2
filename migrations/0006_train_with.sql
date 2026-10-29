CREATE TABLE "buddy_nudges" (
	"id" serial PRIMARY KEY NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "buddy_pairs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_a_id" text NOT NULL,
	"user_b_id" text NOT NULL,
	"requested_by" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"share_lifts_a" boolean DEFAULT true NOT NULL,
	"share_lifts_b" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"accepted_at" timestamp,
	CONSTRAINT "buddy_pairs_pair_unique" UNIQUE("user_a_id","user_b_id")
);
--> statement-breakpoint
CREATE TABLE "creator_challenge_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"challenge_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "creator_challenge_members_unique" UNIQUE("challenge_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "creator_challenges" (
	"id" serial PRIMARY KEY NOT NULL,
	"creator_id" integer NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'drops' NOT NULL,
	"target" integer NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_drop_completions" (
	"id" serial PRIMARY KEY NOT NULL,
	"drop_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"workout_log_id" integer,
	"duration_min" integer,
	"completed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "creator_drop_completions_unique" UNIQUE("drop_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "creator_drops" (
	"id" serial PRIMARY KEY NOT NULL,
	"creator_id" integer NOT NULL,
	"workout_log_id" integer,
	"program_workout_id" integer,
	"title" text NOT NULL,
	"note" text,
	"duration_min" integer,
	"exercises" jsonb NOT NULL,
	"published_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_follows" (
	"id" serial PRIMARY KEY NOT NULL,
	"creator_id" integer NOT NULL,
	"follower_user_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"follow_workouts" boolean DEFAULT true NOT NULL,
	"follow_nutrition" boolean DEFAULT false NOT NULL,
	"stripe_subscription_id" text,
	"stripe_customer_id" text,
	"current_period_end" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "creator_follows_stripe_subscription_id_unique" UNIQUE("stripe_subscription_id"),
	CONSTRAINT "creator_follows_unique" UNIQUE("creator_id","follower_user_id")
);
--> statement-breakpoint
CREATE TABLE "creator_meal_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"creator_id" integer NOT NULL,
	"day_calories" integer NOT NULL,
	"days" jsonb NOT NULL,
	"note" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "creator_meal_plans_creator_id_unique" UNIQUE("creator_id")
);
--> statement-breakpoint
CREATE TABLE "creators" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"slug" text NOT NULL,
	"display_name" text NOT NULL,
	"fan_club_name" text,
	"tagline" text,
	"bio" text,
	"avatar_url" text,
	"hero_url" text,
	"accent_hex" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"price_cents" integer DEFAULT 799 NOT NULL,
	"show_weights" boolean DEFAULT false NOT NULL,
	"auto_publish" boolean DEFAULT true NOT NULL,
	"program_id" integer,
	"drops_program_id" integer,
	"stripe_account_id" text,
	"charges_enabled" boolean DEFAULT false NOT NULL,
	"stripe_product_id" text,
	"stripe_price_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "creators_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "creators_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "creator_challenge_members" ADD CONSTRAINT "creator_challenge_members_challenge_id_creator_challenges_id_fk" FOREIGN KEY ("challenge_id") REFERENCES "public"."creator_challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_challenges" ADD CONSTRAINT "creator_challenges_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_drop_completions" ADD CONSTRAINT "creator_drop_completions_drop_id_creator_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."creator_drops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_drops" ADD CONSTRAINT "creator_drops_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_drops" ADD CONSTRAINT "creator_drops_program_workout_id_program_workouts_id_fk" FOREIGN KEY ("program_workout_id") REFERENCES "public"."program_workouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_follows" ADD CONSTRAINT "creator_follows_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_meal_plans" ADD CONSTRAINT "creator_meal_plans_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creators" ADD CONSTRAINT "creators_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creators" ADD CONSTRAINT "creators_drops_program_id_programs_id_fk" FOREIGN KEY ("drops_program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "buddy_nudges_pair_idx" ON "buddy_nudges" USING btree ("from_user_id","to_user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "creator_drops_log_idx" ON "creator_drops" USING btree ("workout_log_id");--> statement-breakpoint
CREATE INDEX "creator_drops_creator_idx" ON "creator_drops" USING btree ("creator_id","published_at");