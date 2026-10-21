CREATE TABLE "coach_app_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price_cents" integer NOT NULL,
	"interval" text DEFAULT 'month' NOT NULL,
	"access_level" text DEFAULT 'pro' NOT NULL,
	"fee_bps" integer NOT NULL,
	"stripe_product_id" text,
	"stripe_price_id" text,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_app_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"athlete_user_id" text NOT NULL,
	"plan_id" integer NOT NULL,
	"stripe_subscription_id" text NOT NULL,
	"stripe_customer_id" text,
	"status" text NOT NULL,
	"current_period_end" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "coach_app_subscriptions_stripe_subscription_id_unique" UNIQUE("stripe_subscription_id")
);
--> statement-breakpoint
CREATE TABLE "coach_apps" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"app_name" text NOT NULL,
	"short_name" text,
	"tagline" text,
	"logo_url" text,
	"icon_url" text,
	"brand_color_hex" text,
	"skin" text,
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"subdomain" text,
	"custom_domain" text,
	"domain_status" text DEFAULT 'none' NOT NULL,
	"domain_verify_token" text,
	"domain_checked_at" timestamp,
	"hide_powered_by" boolean DEFAULT false NOT NULL,
	"support_email" text,
	"published" boolean DEFAULT false NOT NULL,
	"stripe_account_id" text,
	"charges_enabled" boolean DEFAULT false NOT NULL,
	"details_submitted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "coach_apps_coach_user_id_unique" UNIQUE("coach_user_id"),
	CONSTRAINT "coach_apps_subdomain_unique" UNIQUE("subdomain"),
	CONSTRAINT "coach_apps_custom_domain_unique" UNIQUE("custom_domain")
);
--> statement-breakpoint
CREATE INDEX "coach_app_plans_coach_idx" ON "coach_app_plans" USING btree ("coach_user_id");--> statement-breakpoint
CREATE INDEX "coach_app_subs_athlete_idx" ON "coach_app_subscriptions" USING btree ("athlete_user_id");--> statement-breakpoint
CREATE INDEX "coach_app_subs_coach_idx" ON "coach_app_subscriptions" USING btree ("coach_user_id");