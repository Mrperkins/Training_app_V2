CREATE TABLE "acl_test_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"coach_user_id" text,
	"lsi_percent" real,
	"hop_test_type" text,
	"hq_ratio_percent" real,
	"notes" text,
	"recorded_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "affiliate_payouts" (
	"id" serial PRIMARY KEY NOT NULL,
	"affiliate_id" integer NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"stripe_transfer_id" text,
	"period_start" timestamp NOT NULL,
	"period_end" timestamp NOT NULL,
	"failure_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"paid_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "affiliates" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"code" text NOT NULL,
	"tier" text DEFAULT 'bronze' NOT NULL,
	"referred_by_affiliate_id" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"is_coach" boolean DEFAULT false NOT NULL,
	"stripe_account_id" text,
	"payouts_enabled" boolean DEFAULT false NOT NULL,
	"details_submitted" boolean DEFAULT false NOT NULL,
	"total_earnings_cents" integer DEFAULT 0 NOT NULL,
	"pending_cents" integer DEFAULT 0 NOT NULL,
	"paid_cents" integer DEFAULT 0 NOT NULL,
	"active_referral_count" integer DEFAULT 0 NOT NULL,
	"vetted" boolean DEFAULT false NOT NULL,
	"tax_form_type" text,
	"tax_legal_name" text,
	"tax_address" text,
	"tax_country" text,
	"tax_classification" text,
	"tax_id_encrypted" text,
	"tax_certified_at" timestamp,
	"tax_cleared_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "affiliates_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "affiliates_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "ai_notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"category" text NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"headline" text NOT NULL,
	"body" text NOT NULL,
	"source_signal" text,
	"signal_hash" text NOT NULL,
	"deep_link" text,
	"payload" jsonb,
	"read_at" timestamp,
	"dismissed_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "athletic_tests" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"test_type" text NOT NULL,
	"value" real NOT NULL,
	"unit" text NOT NULL,
	"bodyweight_lb" real,
	"contact_time_ms" real,
	"notes" text,
	"tested_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attributed_signups" (
	"id" serial PRIMARY KEY NOT NULL,
	"affiliate_id" integer NOT NULL,
	"referred_user_id" text NOT NULL,
	"source_code" text NOT NULL,
	"sub_id" text,
	"attributed_at" timestamp DEFAULT now() NOT NULL,
	"first_paid_at" timestamp,
	"trial_bonus_paid_at" timestamp,
	"churned_at" timestamp,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "attributed_signups_referred_user_id_unique" UNIQUE("referred_user_id")
);
--> statement-breakpoint
CREATE TABLE "billing_dunning_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"stripe_invoice_id" text,
	"day_offset" integer NOT NULL,
	"notified_at" timestamp DEFAULT now(),
	CONSTRAINT "dunning_coach_invoice_day" UNIQUE("coach_user_id","stripe_invoice_id","day_offset")
);
--> statement-breakpoint
CREATE TABLE "biomarker_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"value" real NOT NULL,
	"unit" text NOT NULL,
	"observed_date" text NOT NULL,
	"source" text NOT NULL,
	"lab_report_id" integer,
	"biomarker_panel_id" integer,
	"notes" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "biomarker_panels" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_user_id" text NOT NULL,
	"coach_user_id" text NOT NULL,
	"lab_date" text NOT NULL,
	"sex" text,
	"free_testosterone_ng_dl" real,
	"cortisol_ug_dl" real,
	"ferritin_ng_ml" real,
	"vitamin_d_ng_ml" real,
	"hs_crp_mg_l" real,
	"hemoglobin_g_dl" real,
	"apo_b_mg_dl" real,
	"ldl_mg_dl" real,
	"hdl_mg_dl" real,
	"triglycerides_mg_dl" real,
	"lp_a_mg_dl" real,
	"notes" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "biometrics" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"source" text NOT NULL,
	"recorded_date" text NOT NULL,
	"hrv_ms" real,
	"resting_hr_bpm" integer,
	"sleep_hours" real,
	"recovery_score" integer,
	"bp_systolic" integer,
	"bp_diastolic" integer,
	"weight_lb" real,
	"body_fat_percent" real,
	"steps" integer,
	"raw" jsonb,
	"synced_at" timestamp DEFAULT now(),
	CONSTRAINT "biometrics_user_date_source" UNIQUE("user_id","recorded_date","source")
);
--> statement-breakpoint
CREATE TABLE "body_composition" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"recorded_at" timestamp DEFAULT now(),
	"weight" real,
	"body_fat_percent" real,
	"skinfold_chest" real,
	"skinfold_abdomen" real,
	"skinfold_thigh" real,
	"skinfold_tricep" real,
	"skinfold_subscapular" real,
	"skinfold_suprailiac" real,
	"skinfold_midaxillary" real,
	"waist_inches" real,
	"chest_inches" real,
	"hip_inches" real,
	"shirt_size" text,
	"pant_size" text,
	"mood" integer,
	"energy" integer,
	"notes" text,
	"fat_mass_lb" real,
	"lean_mass_lb" real,
	"visceral_fat_rating" real,
	"bone_density_g_cm2" real,
	"bmd_t_score" real,
	"bmd_z_score" real,
	"systolic_bp" integer,
	"diastolic_bp" integer,
	"source" text
);
--> statement-breakpoint
CREATE TABLE "broadcast_deliveries" (
	"id" serial PRIMARY KEY NOT NULL,
	"broadcast_id" integer NOT NULL,
	"client_user_id" text NOT NULL,
	"opened_at" timestamp,
	"replied_at" timestamp,
	"reply_thread_id" integer,
	CONSTRAINT "broadcast_delivery_unique" UNIQUE("broadcast_id","client_user_id")
);
--> statement-breakpoint
CREATE TABLE "broadcasts" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"audience" text NOT NULL,
	"audience_client_ids" text[] NOT NULL,
	"body" text NOT NULL,
	"recipient_count" integer NOT NULL,
	"sent_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "cardio_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"profile_id" integer NOT NULL,
	"plan" jsonb NOT NULL,
	"meta" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cardio_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"equipment" text[] NOT NULL,
	"preferred_modality" text,
	"hr_max" integer,
	"hr_rest" integer,
	"current_vo2" real,
	"goal_vo2" real,
	"days_per_week" integer DEFAULT 3 NOT NULL,
	"age" integer,
	"sex" text,
	"weight_lb" real
);
--> statement-breakpoint
CREATE TABLE "churn_risk_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"risk_level" text NOT NULL,
	"score" real DEFAULT 0 NOT NULL,
	"insufficient_data" boolean DEFAULT false NOT NULL,
	"signals" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"computed_at" timestamp DEFAULT now(),
	CONSTRAINT "churn_risk_unique_per_relationship" UNIQUE("coach_user_id","client_user_id")
);
--> statement-breakpoint
CREATE TABLE "client_import_rows" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" integer NOT NULL,
	"row_index" integer NOT NULL,
	"raw" jsonb NOT NULL,
	"first_name" text,
	"last_name" text,
	"email" text,
	"phone" text,
	"goal" text,
	"notes" text,
	"historical_program" text,
	"translated_program_json" jsonb,
	"group" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"scheduled_at" timestamp,
	"magic_link_jti" text,
	"magic_link_expires_at" timestamp,
	"sent_at" timestamp,
	"opened_at" timestamp,
	"activated_at" timestamp,
	"activated_user_id" text,
	"sms_error" text,
	"preview_body" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "client_import_row_unique" UNIQUE("import_id","row_index")
);
--> statement-breakpoint
CREATE TABLE "client_imports" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"source" text,
	"file_name" text,
	"source_url" text,
	"raw_headers" text[],
	"raw_sample_rows" jsonb,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"mapping" jsonb,
	"schedule_config" jsonb,
	"sms_template" text,
	"brand_name" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "client_invites" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"used_by_user_id" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "client_invites_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "client_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"thread_id" integer NOT NULL,
	"sender_role" text NOT NULL,
	"body" text NOT NULL,
	"is_ai_draft" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "client_notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"link" text,
	"payload" jsonb,
	"read_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "client_program_targets" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_user_id" text NOT NULL,
	"program_exercise_id" integer NOT NULL,
	"weight" real,
	"reps" integer,
	"sets" integer,
	"last_suggestion_id" integer,
	"source" text DEFAULT 'auto' NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "client_program_target_unique" UNIQUE("client_user_id","program_exercise_id")
);
--> statement-breakpoint
CREATE TABLE "clinical_assessment_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"assessment_type" text NOT NULL,
	"version" integer NOT NULL,
	"result_json" jsonb NOT NULL,
	"contraindications" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"has_disqualifier" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'complete' NOT NULL,
	"captured_via" text DEFAULT 'manual' NOT NULL,
	"accepted_disclaimer_at" timestamp,
	"acknowledged_by_user_id" text,
	"clearance_note" text,
	"recorded_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "clinical_assessments" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"assessment_type" text NOT NULL,
	"result_json" jsonb NOT NULL,
	"contraindications" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"has_disqualifier" boolean DEFAULT false NOT NULL,
	"acknowledged_by_coach" boolean DEFAULT false NOT NULL,
	"acknowledged_at" timestamp,
	"acknowledged_by_user_id" text,
	"clearance_note" text,
	"status" text DEFAULT 'complete' NOT NULL,
	"captured_via" text DEFAULT 'manual' NOT NULL,
	"accepted_disclaimer_at" timestamp,
	"completed_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "clinical_assessment_user_type_unique" UNIQUE("user_id","assessment_type")
);
--> statement-breakpoint
CREATE TABLE "coach_accolades" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"title" text NOT NULL,
	"year" integer,
	"file_url" text,
	"file_name" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_agent_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"action" jsonb,
	"image_base64" text,
	"image_media_type" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_ai_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"report_json" jsonb NOT NULL,
	"coach_notes" text,
	"share_token" text DEFAULT gen_random_uuid(),
	"generated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_alerts" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"type" text NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"workout_log_id" integer,
	"payload" jsonb,
	"message" text,
	"suggested_action" text,
	"resolved" boolean DEFAULT false NOT NULL,
	"resolved_at" timestamp,
	"resolution" text,
	"snoozed_until" timestamp,
	"seen_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"program_id" integer,
	"custom_workout_json" jsonb,
	"note" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"seen_by_client" boolean DEFAULT false NOT NULL,
	"assigned_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_availability" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_hour" integer NOT NULL,
	"end_hour" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_briefings" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"briefing_date" text NOT NULL,
	"body" text NOT NULL,
	"roster_snapshot" jsonb,
	"generated_at" timestamp DEFAULT now(),
	CONSTRAINT "coach_briefing_unique" UNIQUE("coach_user_id","briefing_date")
);
--> statement-breakpoint
CREATE TABLE "coach_certifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"title" text NOT NULL,
	"issuer" text,
	"year" integer,
	"file_url" text,
	"file_name" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_checkin_responses" (
	"id" serial PRIMARY KEY NOT NULL,
	"checkin_id" integer NOT NULL,
	"adherence_score" integer,
	"body_weight_lb" real,
	"energy_score" integer,
	"notes" text,
	"photo_url" text,
	"responded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_checkins" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"athlete_user_id" text NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	"custom_note" text,
	"status" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_clients" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"notes" text,
	"checkin_template_note" text,
	"joined_at" timestamp DEFAULT now(),
	CONSTRAINT "coach_client_unique" UNIQUE("coach_user_id","client_user_id")
);
--> statement-breakpoint
CREATE TABLE "coach_discount_codes" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"code" text NOT NULL,
	"discount_type" text DEFAULT 'percent' NOT NULL,
	"discount_value" integer NOT NULL,
	"max_redemptions" integer,
	"redemption_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "coach_discount_code_unique" UNIQUE("coach_user_id","code")
);
--> statement-breakpoint
CREATE TABLE "coach_group_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_id" integer NOT NULL,
	"client_user_id" text NOT NULL,
	"load_modifier_pct" integer DEFAULT 100 NOT NULL,
	"added_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"current_assignment" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text DEFAULT 'paid' NOT NULL,
	"note" text,
	"paid_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"business_name" text,
	"slug" text,
	"bio" text,
	"tagline" text,
	"logo_url" text,
	"brand_color_hex" text,
	"accent_color_hex" text,
	"hero_image_url" text,
	"philosophy" text,
	"billing_tier" text DEFAULT 'solo' NOT NULL,
	"billing_status" text DEFAULT 'inactive' NOT NULL,
	"billing_interval" text,
	"stripe_customer_id" text,
	"stripe_subscription_id" text,
	"current_period_end" timestamp,
	"client_slot_limit" integer DEFAULT 5 NOT NULL,
	"ai_usage_cycle_start" text,
	"ai_usage_count" integer DEFAULT 0 NOT NULL,
	"ai_overage_count" integer DEFAULT 0 NOT NULL,
	"extra_seats" integer DEFAULT 0 NOT NULL,
	"grandfathered_pricing" boolean DEFAULT false NOT NULL,
	"onboarding_complete" boolean DEFAULT false NOT NULL,
	"is_publicly_listed" boolean DEFAULT false NOT NULL,
	"coaching_style" text,
	"session_rate_cents" integer,
	"specialties" text[],
	"certifications" text[],
	"location" text,
	"pronouns" text,
	"years_experience" integer,
	"default_buffer_minutes" integer DEFAULT 0 NOT NULL,
	"min_lead_hours" integer DEFAULT 0 NOT NULL,
	"gross_margin_pct" integer DEFAULT 70 NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "coach_profiles_coach_user_id_unique" UNIQUE("coach_user_id"),
	CONSTRAINT "coach_profiles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "coach_promos" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"headline" text NOT NULL,
	"description" text,
	"discount_percent" integer,
	"starts_at" timestamp,
	"ends_at" timestamp,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_rates" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"kind" text DEFAULT 'single' NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"price_cents" integer NOT NULL,
	"cadence" text DEFAULT 'per_session' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coach_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"athlete_user_id" text NOT NULL,
	"type" text DEFAULT 'online' NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"note" text,
	"scheduled_at" timestamp,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"meeting_url" text,
	"location" text,
	"coach_initiated" boolean DEFAULT false NOT NULL,
	"rate_cents" integer,
	"payment_status" text DEFAULT 'unpaid',
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"coach_notes" text,
	"athlete_recap" text,
	"recap_sent_at" timestamp,
	"reminders_sent" text[],
	"proposed_scheduled_at" timestamp,
	"proposed_duration_minutes" integer,
	"proposed_note" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "coaching_memory" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commission_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"affiliate_id" integer NOT NULL,
	"attributed_signup_id" integer,
	"kind" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"basis_cents" integer DEFAULT 0 NOT NULL,
	"rate_pct" integer DEFAULT 0 NOT NULL,
	"month_index" integer,
	"source_invoice_id" text,
	"source_customer_id" text,
	"parent_commission_id" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"payable_at" timestamp NOT NULL,
	"paid_at" timestamp,
	"payout_id" integer,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "commission_invoice_kind" UNIQUE("source_invoice_id","kind")
);
--> statement-breakpoint
CREATE TABLE "commitment_contract_settlements" (
	"id" serial PRIMARY KEY NOT NULL,
	"contract_id" integer NOT NULL,
	"kind" text NOT NULL,
	"adherence_pct" real,
	"workouts_adherence_pct" real,
	"macros_adherence_pct" real,
	"amount_cents" integer DEFAULT 0 NOT NULL,
	"stripe_refund_id" text,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commitment_contracts" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"coach_user_id" text,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"block_weeks" integer DEFAULT 12 NOT NULL,
	"target_pct" integer DEFAULT 90 NOT NULL,
	"stake_cents" integer NOT NULL,
	"forfeit_destination" text NOT NULL,
	"charity_key" text,
	"status" text DEFAULT 'pending_payment' NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"stripe_refund_id" text,
	"final_adherence_pct" real,
	"settled_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competition_goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"competition_date" text NOT NULL,
	"sport" text DEFAULT 'powerlifting' NOT NULL,
	"target_bodyweight_kg" real,
	"target_total_kg" real,
	"generated_plan" jsonb,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creatine_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"log_date" text NOT NULL,
	"dose_g" real NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "creatine_protocols" (
	"user_id" text PRIMARY KEY NOT NULL,
	"start_date" text NOT NULL,
	"loading_days" integer DEFAULT 7 NOT NULL,
	"loading_dose_g" real DEFAULT 20 NOT NULL,
	"maintenance_dose_g" real DEFAULT 5 NOT NULL,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "cue_library_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"context_key" text NOT NULL,
	"trigger" text NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL,
	"text" text NOT NULL,
	"channel" text DEFAULT 'browser' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"cue_key" text,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cue_overrides" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_type" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"client_user_id" text,
	"context_key" text NOT NULL,
	"trigger" text NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL,
	"parent_entry_id" integer,
	"text" text,
	"channel" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"cue_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cue_voice_prefs" (
	"user_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"rep_counts_enabled" boolean DEFAULT true NOT NULL,
	"countdown_enabled" boolean DEFAULT true NOT NULL,
	"form_reminders_enabled" boolean DEFAULT true NOT NULL,
	"motivational_enabled" boolean DEFAULT true NOT NULL,
	"ai_tip_enabled" boolean DEFAULT true NOT NULL,
	"voice" text DEFAULT 'nova' NOT NULL,
	"speed" real DEFAULT 1 NOT NULL,
	"intro_completed_at" timestamp,
	"tactical_audio_enabled" boolean DEFAULT false NOT NULL,
	"tactical_verbosity" text DEFAULT 'standard' NOT NULL,
	"velocity_callouts_enabled" boolean DEFAULT true NOT NULL,
	"post_set_summary_enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_check_ins" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"recorded_at" timestamp DEFAULT now(),
	"sleep_hours" real,
	"stress_level" integer,
	"soreness_level" integer,
	"resting_hr" integer,
	"mood" integer,
	"energy" integer,
	"notes" text,
	"pain_location" text,
	"adapted_session_type" text,
	"adaptation_reason" text,
	"on_shift" boolean,
	"shift_sleep_start" timestamp,
	"shift_sleep_end" timestamp,
	"shift_sleep_quality" integer,
	"crossed_timezones" boolean,
	"circadian_severity" text
);
--> statement-breakpoint
CREATE TABLE "daily_synthesis" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"synthesis_date" text NOT NULL,
	"headline" text NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"payload" jsonb NOT NULL,
	"computed_at" timestamp DEFAULT now(),
	CONSTRAINT "daily_synthesis_unique_per_day" UNIQUE("user_id","synthesis_date")
);
--> statement-breakpoint
CREATE TABLE "day_resolutions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"resolution_date" text NOT NULL,
	"status" text NOT NULL,
	"evidence" jsonb,
	"coach_overridden" boolean DEFAULT false NOT NULL,
	"coach_overridden_at" timestamp,
	"coach_overridden_by" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "dietitian_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"has_plan" boolean DEFAULT false NOT NULL,
	"has_shop" boolean DEFAULT false NOT NULL,
	"proposed_plan" jsonb,
	"proposed_shop" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "doming_flags" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"workout_log_id" integer,
	"exercise_id" integer,
	"exercise_name" text NOT NULL,
	"action" text NOT NULL,
	"regressed_to_exercise_id" integer,
	"regressed_to_exercise_name" text,
	"notes" text,
	"source" text DEFAULT 'self_report',
	"recorded_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "dra_phase_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"recorded_by" text,
	"from_phase" integer,
	"to_phase" integer NOT NULL,
	"action" text NOT NULL,
	"criteria_confirmed" jsonb,
	"note" text,
	"recorded_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "energy_availability_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"snapshot_date" text NOT NULL,
	"ea" real,
	"tier" text NOT NULL,
	"days_counted" integer DEFAULT 0 NOT NULL,
	"fat_free_mass_kg" real DEFAULT 0 NOT NULL,
	"avg_intake_kcal" integer DEFAULT 0 NOT NULL,
	"avg_exercise_kcal" integer DEFAULT 0 NOT NULL,
	"computed_at" timestamp DEFAULT now(),
	CONSTRAINT "energy_availability_unique_per_day" UNIQUE("user_id","snapshot_date")
);
--> statement-breakpoint
CREATE TABLE "exercise_alternatives" (
	"id" serial PRIMARY KEY NOT NULL,
	"exercise_id" integer NOT NULL,
	"alternative_exercise_id" integer NOT NULL,
	"reason" text NOT NULL,
	"for_locations" text[],
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "exercise_alternatives_unique" UNIQUE("exercise_id","alternative_exercise_id","reason")
);
--> statement-breakpoint
CREATE TABLE "exercise_swaps" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_program_id" integer NOT NULL,
	"program_exercise_id" integer NOT NULL,
	"original_exercise_id" integer NOT NULL,
	"replacement_exercise_id" integer NOT NULL,
	"reason" text,
	"equipment_context" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "exercises" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"muscle_group" text NOT NULL,
	"equipment" text NOT NULL,
	"description" text,
	"instructions" text,
	"video_url" text,
	"notes" text,
	"alternatives" text[],
	"gif_url" text,
	"contraindicated_for" text[],
	"primary_mover" text,
	"secondary_movers" text[],
	"plane" text,
	"force_curve" text,
	"joint_actions" text[],
	"unilateral" boolean,
	"required_equipment" text[],
	"wger_exercise_id" integer
);
--> statement-breakpoint
CREATE TABLE "external_load_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"session_date" text NOT NULL,
	"duration_min" real,
	"total_distance_m" real,
	"high_speed_distance_m" real,
	"sprint_count" integer,
	"top_speed_kmh" real,
	"player_load" real,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_reactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"kind" text DEFAULT 'clap' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "feed_reactions_unique" UNIQUE("event_id","user_id","kind")
);
--> statement-breakpoint
CREATE TABLE "food_cache" (
	"id" serial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"calories_per_100g" real,
	"protein_per_100g" real,
	"carbs_per_100g" real,
	"fat_per_100g" real,
	"serving_g" real,
	"micros_per_100g" jsonb,
	"fetched_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "food_cache_source_extid_unique" UNIQUE("source","external_id")
);
--> statement-breakpoint
CREATE TABLE "friend_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "friend_invites" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"inviter_user_id" text NOT NULL,
	"email" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"accepted_by_user_id" text,
	"accepted_at" timestamp,
	CONSTRAINT "friend_invites_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "friendships" (
	"id" serial PRIMARY KEY NOT NULL,
	"requester_user_id" text NOT NULL,
	"addressee_user_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"responded_at" timestamp,
	CONSTRAINT "friendships_pair_unique" UNIQUE("requester_user_id","addressee_user_id")
);
--> statement-breakpoint
CREATE TABLE "goal_milestones" (
	"id" serial PRIMARY KEY NOT NULL,
	"goal_id" integer NOT NULL,
	"idx" integer NOT NULL,
	"label" text NOT NULL,
	"target_value" real NOT NULL,
	"target_date" text NOT NULL,
	"hit_at" timestamp,
	CONSTRAINT "goal_milestone_unique_idx" UNIQUE("goal_id","idx")
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"metric_key" text NOT NULL,
	"exercise_id" integer,
	"direction" text NOT NULL,
	"start_value" real NOT NULL,
	"target_value" real NOT NULL,
	"start_date" text NOT NULL,
	"target_date" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "group_memberships" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "group_memberships_unique" UNIQUE("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "hydration_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"log_date" text NOT NULL,
	"amount_ml" integer NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"uploaded_by_coach_user_id" text,
	"type" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"test_date" text,
	"file_name" text,
	"file_mime_type" text,
	"file_data_url" text,
	"raw_text" text,
	"parsed_values" jsonb,
	"needs_review_fields" text[],
	"body_composition_id" integer,
	"vo2_test_result_id" integer,
	"biomarker_panel_id" integer,
	"change_summary" jsonb,
	"created_at" timestamp DEFAULT now(),
	"confirmed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"source" text DEFAULT 'landing' NOT NULL,
	"meta" jsonb,
	"captured_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "leads_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "load_velocity_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"exercise_id" integer NOT NULL,
	"slope" real NOT NULL,
	"intercept" real NOT NULL,
	"r_squared" real NOT NULL,
	"mvt_mps" real NOT NULL,
	"e1rm_lb" real NOT NULL,
	"baseline_velocity_mps" real,
	"baseline_weight_lb" real,
	"sample_count" integer NOT NULL,
	"last_computed_at" timestamp DEFAULT now(),
	CONSTRAINT "load_velocity_profile_unique" UNIQUE("user_id","exercise_id")
);
--> statement-breakpoint
CREATE TABLE "magic_link_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"jti" text NOT NULL,
	"import_row_id" integer NOT NULL,
	"coach_user_id" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"used_by_user_id" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "magic_link_tokens_jti_unique" UNIQUE("jti")
);
--> statement-breakpoint
CREATE TABLE "meal_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"week_start" text,
	"days" jsonb NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "meal_plans_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "menstrual_cycle_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"log_date" text NOT NULL,
	"period_start_date" text,
	"cycle_length_days" integer DEFAULT 28 NOT NULL,
	"flow_level" text,
	"symptoms" text[],
	"notes" text,
	"luteal_symptom_severity" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "menstrual_cycle_log_user_date_unique" UNIQUE("user_id","log_date")
);
--> statement-breakpoint
CREATE TABLE "mental_performance_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"confidence" integer,
	"focus" integer,
	"motivation" integer,
	"anxiety" integer,
	"notes" text,
	"log_date" text NOT NULL,
	"recorded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_threads" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"subject" text,
	"status" text DEFAULT 'escalated' NOT NULL,
	"origin" text DEFAULT 'client' NOT NULL,
	"broadcast_id" integer,
	"classification" text,
	"classification_reason" text,
	"last_message_at" timestamp DEFAULT now(),
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "micro_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"intent" text DEFAULT 'strength' NOT NULL,
	"focus" text,
	"equipment" text[] NOT NULL,
	"plan" jsonb NOT NULL,
	"workout_log_id" integer,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "non_scale_victories" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"payload" jsonb,
	"dedupe_key" text NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "nsv_user_dedupe_unique" UNIQUE("user_id","dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "nutrition_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"log_date" text NOT NULL,
	"food_name" text NOT NULL,
	"calories" integer NOT NULL,
	"protein_g" real,
	"carbs_g" real,
	"fat_g" real,
	"meal_type" text,
	"logged_by" text DEFAULT 'athlete' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"micros_json" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "pain_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"location" text NOT NULL,
	"severity" integer NOT NULL,
	"pain_type" text,
	"aggravators" text[] DEFAULT '{}'::text[] NOT NULL,
	"onset" text,
	"notes" text,
	"outcome" text NOT NULL,
	"modifications_applied" jsonb NOT NULL,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pelvic_floor_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"log_date" text NOT NULL,
	"leakage_level" integer DEFAULT 0 NOT NULL,
	"pressure_level" integer DEFAULT 0 NOT NULL,
	"pain_level" integer DEFAULT 0 NOT NULL,
	"kegel_sets_completed" integer DEFAULT 0 NOT NULL,
	"kegel_reps_per_set" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"recorded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pending_attributions" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"affiliate_id" integer NOT NULL,
	"code" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "pending_attributions_session_id_unique" UNIQUE("session_id")
);
--> statement-breakpoint
CREATE TABLE "plan_proposals" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"trigger_type" text NOT NULL,
	"trigger_ref" text,
	"trigger_label" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"changes" jsonb NOT NULL,
	"rationale_summary" text,
	"resolution" jsonb,
	"resolution_note" text,
	"resolved_by" text,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_exercises" (
	"id" serial PRIMARY KEY NOT NULL,
	"program_workout_id" integer NOT NULL,
	"exercise_id" integer NOT NULL,
	"order_index" integer NOT NULL,
	"sets" integer NOT NULL,
	"reps" text NOT NULL,
	"rpe" real,
	"rest_time" text,
	"notes" text,
	"superset_group" integer,
	"progression_mode" text,
	"vbt_mvt_mps" real,
	"vbt_target_velocity_mps" real
);
--> statement-breakpoint
CREATE TABLE "program_workouts" (
	"id" serial PRIMARY KEY NOT NULL,
	"program_id" integer NOT NULL,
	"week_number" integer NOT NULL,
	"day_number" integer NOT NULL,
	"day_label" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"days_per_week" integer NOT NULL,
	"total_weeks" integer NOT NULL,
	"type" text NOT NULL,
	"pathway" text
);
--> statement-breakpoint
CREATE TABLE "progress_photos" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"photo_data" text NOT NULL,
	"pose_type" text NOT NULL,
	"week_label" text,
	"recorded_at" timestamp DEFAULT now(),
	"notes" text,
	"ai_analysis" text,
	"ai_region_highlights" jsonb
);
--> statement-breakpoint
CREATE TABLE "progress_share_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"label" text,
	"visibility_settings" jsonb DEFAULT '{}' NOT NULL,
	"view_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "progress_share_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "progression_suggestions" (
	"id" serial PRIMARY KEY NOT NULL,
	"coach_user_id" text NOT NULL,
	"client_user_id" text NOT NULL,
	"program_exercise_id" integer,
	"exercise_id" integer NOT NULL,
	"lift_label" text NOT NULL,
	"suggestion_type" text NOT NULL,
	"current_weight" real,
	"current_reps" integer,
	"current_sets" integer,
	"proposed_weight" real,
	"proposed_reps" integer,
	"proposed_sets" integer,
	"reasoning" text NOT NULL,
	"confidence" integer DEFAULT 70 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"edited" boolean DEFAULT false NOT NULL,
	"approved_at" timestamp,
	"applied_at" timestamp,
	"dismissed_at" timestamp,
	"re_evaluate_after" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recomp_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"weight_lb" real,
	"lean_mass_lb" real,
	"fat_mass_lb" real,
	"water_percent" real,
	"recorded_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "recovery_chat_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_modality_completions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"modality_id" text NOT NULL,
	"category" text NOT NULL,
	"completed_date" text NOT NULL,
	"duration_sec" integer,
	"completed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "recovery_completion_user_modality_date" UNIQUE("user_id","modality_id","completed_date")
);
--> statement-breakpoint
CREATE TABLE "recovery_routines" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"modality_ids" text[] NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_tool_inventory" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"tool_ids" text[] NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "recovery_tool_inventory_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "referral_clicks" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"affiliate_id" integer,
	"ip_hash" text,
	"user_agent" text,
	"landing_path" text,
	"referer" text,
	"sub_id" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "rehab_pain_checkins" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"workout_log_id" integer,
	"pain_level" integer NOT NULL,
	"pain_during_session" boolean DEFAULT false NOT NULL,
	"pain_during_session_level" integer,
	"notes" text,
	"recorded_at" timestamp DEFAULT now(),
	CONSTRAINT "rehab_pain_checkin_workout_unique" UNIQUE("user_id","workout_log_id")
);
--> statement-breakpoint
CREATE TABLE "saved_coaches" (
	"id" serial PRIMARY KEY NOT NULL,
	"athlete_user_id" text NOT NULL,
	"coach_user_id" text NOT NULL,
	"saved_at" timestamp DEFAULT now(),
	CONSTRAINT "saved_coach_unique" UNIQUE("athlete_user_id","coach_user_id")
);
--> statement-breakpoint
CREATE TABLE "set_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"workout_log_id" integer NOT NULL,
	"program_exercise_id" integer NOT NULL,
	"exercise_id" integer NOT NULL,
	"set_number" integer NOT NULL,
	"weight" real,
	"reps" integer,
	"rpe" real,
	"completed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopping_lists" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"mode" text DEFAULT 'weekly' NOT NULL,
	"categories" jsonb NOT NULL,
	"checked_keys" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"meal_plan_id" integer,
	"source" text DEFAULT 'manual' NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "shopping_lists_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "sleep_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"date" text NOT NULL,
	"source" text NOT NULL,
	"duration_hours" real,
	"bedtime" text,
	"waketime" text,
	"quality_rating" integer,
	"hrv_ms" real,
	"stages" jsonb,
	"hygiene" jsonb,
	"hygiene_score" integer,
	"score" integer,
	"notes" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "sleep_logs_user_date" UNIQUE("user_id","date")
);
--> statement-breakpoint
CREATE TABLE "social_challenge_progress" (
	"id" serial PRIMARY KEY NOT NULL,
	"challenge_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"value" real DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "social_challenge_progress_unique" UNIQUE("challenge_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "social_challenges" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_id" integer,
	"created_by_user_id" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"target" real NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stripe_processed_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"processed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sub_program_transitions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_program_id" integer,
	"from_key" text,
	"to_key" text NOT NULL,
	"trigger" text NOT NULL,
	"reason" text,
	"applied" boolean DEFAULT true NOT NULL,
	"blocked_reason" text,
	"evaluated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "supplement_catalog" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"mechanism" text NOT NULL,
	"evidence_grade" text NOT NULL,
	"typical_dose_text" text NOT NULL,
	"typical_dose_amount" real,
	"typical_dose_unit" text,
	"contraindications" text[] DEFAULT '{}'::text[] NOT NULL,
	"citations" text[] DEFAULT '{}'::text[] NOT NULL,
	"default_timing_rule" jsonb,
	"default_frequency_per_day" integer DEFAULT 1 NOT NULL,
	"default_supplement_key" text,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "supplement_catalog_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "supplement_intake_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_supplement_id" integer NOT NULL,
	"scheduled_for" text NOT NULL,
	"scheduled_at" timestamp NOT NULL,
	"taken_at" timestamp,
	"status" text DEFAULT 'pending' NOT NULL,
	"dose_amount" real,
	"dose_unit" text,
	"dose_label" text,
	"notified_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "supplement_intake_unique" UNIQUE("user_supplement_id","scheduled_for","scheduled_at")
);
--> statement-breakpoint
CREATE TABLE "supplement_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_supplement_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"log_date" text NOT NULL,
	"taken_at" timestamp DEFAULT now(),
	CONSTRAINT "supplement_log_daily_unique" UNIQUE("user_supplement_id","log_date")
);
--> statement-breakpoint
CREATE TABLE "supplement_wada_checks" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"supplement_name" text NOT NULL,
	"risk_level" text DEFAULT 'unknown' NOT NULL,
	"notes" text,
	"checked_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_migrations" (
	"key" text PRIMARY KEY NOT NULL,
	"ran_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "training_reschedule_overrides" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"user_program_id" integer NOT NULL,
	"date_key" text NOT NULL,
	"session_key" text NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "tts_audio_cache" (
	"hash" text PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"voice" text NOT NULL,
	"speed" real NOT NULL,
	"audio" text NOT NULL,
	"content_type" text DEFAULT 'audio/mpeg' NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"last_served_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_achievements" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"achievement_key" text NOT NULL,
	"earned_at" timestamp DEFAULT now() NOT NULL,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"name" text,
	"age" integer,
	"sex" text,
	"height_inches" real,
	"current_weight_lb" real,
	"body_fat_percent" real,
	"activity_level" text,
	"goal_type" text,
	"pathway" text,
	"target_weight_lb" real,
	"target_timeline_weeks" integer,
	"goal_sub_type" text,
	"goal_target_value" real,
	"goal_target_date" timestamp,
	"goal_aggressiveness" integer,
	"starting_weight_lb" real,
	"starting_body_fat_percent" real,
	"starting_lean_mass_lb" real,
	"nutrition_mode" text,
	"fat_free_mass_lb" real,
	"training_day_pattern" boolean[],
	"use_lbm_anchor_protein" boolean DEFAULT false NOT NULL,
	"lactation_stage" text,
	"recommended_calories" integer,
	"recommended_protein_g" integer,
	"recommended_carbs_g" integer,
	"recommended_fat_g" integer,
	"recommended_program_id" integer,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"subscription_tier" text DEFAULT 'free' NOT NULL,
	"last_form_check_date" timestamp,
	"form_check_credits" integer DEFAULT 1 NOT NULL,
	"role" text DEFAULT 'athlete' NOT NULL,
	"stripe_customer_id" text,
	"stripe_subscription_id" text,
	"subscription_status" text DEFAULT 'inactive' NOT NULL,
	"billing_interval" text,
	"current_period_end" timestamp,
	"trial_ends_at" timestamp,
	"subscription_paused_until" timestamp,
	"grandfathered_pricing" boolean DEFAULT false NOT NULL,
	"calendar_feed_token" text,
	"acl_protocol" boolean DEFAULT false NOT NULL,
	"rehab_pathway" text,
	"dra_phase" integer,
	"dra_phase_updated_at" timestamp,
	"femur_length_in" real,
	"torso_length_in" real,
	"tibia_length_in" real,
	"is_breastfeeding" boolean,
	"postpartum_start_date" text,
	"dietary_prefs" text[],
	"dietary_restrictions" text[],
	"cycle_tracking_opt_in" boolean DEFAULT false NOT NULL,
	"cycle_coach_share_opt_in" boolean DEFAULT false NOT NULL,
	"has_hypertension" boolean DEFAULT false NOT NULL,
	"has_type_2_diabetes" boolean DEFAULT false NOT NULL,
	"fat_loss_deficit_kcal" integer,
	"fat_loss_target_weight_lb" real,
	"fat_loss_target_set_at" timestamp,
	"default_shift_schedule" jsonb,
	"current_shift_type" text,
	"current_shift_started_at" timestamp,
	"current_shift_ends_at" timestamp,
	"last_long_haul_travel_at" timestamp,
	"forced_deload_until" timestamp,
	"wedding_event_date" text,
	"due_date" text,
	"surgery_date" text,
	"years_training" real,
	"experience_tier" text,
	"experience_tier_recomputed_at" timestamp,
	"forced_rest_until" timestamp,
	"measured_rmr_kcal" integer,
	"measured_rmr_date" timestamp,
	"healthspan_target_vo2max" real,
	"healthspan_target_apo_b" real,
	"training_experience" text,
	"ui_mode" text,
	"days_per_week" integer,
	"session_length_minutes" integer,
	"equipment" text[],
	"injuries" text[],
	"sport" text[],
	"typical_sleep_hours" real,
	"sleep_quality" text,
	"stress_level_onboarding" text,
	"occupation" text,
	"job_activity" text,
	"limiters" text[],
	"physique_priorities" text[],
	"cardio_modalities" text[],
	"cardio_frequency" integer,
	"training_time" text,
	"supplements" text[],
	"motivation_style" text,
	"coach_style" text,
	"recovery_tools" text[],
	"target_body_fat_percent" real,
	"equipment_environments" jsonb,
	"inbox_muted_categories" text[],
	"inbox_snoozed_categories" jsonb,
	"unit_weight" text DEFAULT 'lb',
	"unit_distance" text DEFAULT 'mi',
	"time_format" text DEFAULT '12h',
	"language" text DEFAULT 'en',
	"theme_preference" text DEFAULT 'system',
	"skin_preference" text DEFAULT 'atlas',
	"notif_training" boolean DEFAULT true,
	"notif_recovery" boolean DEFAULT true,
	"notif_nutrition" boolean DEFAULT true,
	"notif_supplements" boolean DEFAULT true,
	"notif_prs" boolean DEFAULT true,
	"notif_coach_messages" boolean DEFAULT true,
	"quiet_hours_start" text,
	"quiet_hours_end" text,
	"account_deleted_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "user_programs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"program_id" integer NOT NULL,
	"started_at" timestamp DEFAULT now(),
	"current_week" integer DEFAULT 1 NOT NULL,
	"current_day" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"active_sub_program_key" text,
	"sub_program_started_at" timestamp,
	"sub_program_trigger" text,
	"coach_override_sub_program_key" text,
	"coach_blocked_transitions" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_rehab_protocols" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"region" text NOT NULL,
	"phase" text DEFAULT 'acute' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"pain_report_id" integer,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"last_advanced_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "user_supplements" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"dose" text,
	"schedule" text,
	"timing" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"insight_text" text,
	"insight_updated_at" timestamp,
	"supplement_key" text,
	"loading_start_date" text,
	"override_daily_dose_g" real,
	"override_reason" text,
	"override_set_by" text,
	"override_set_at" timestamp,
	"catalog_key" text,
	"dosage_amount" real,
	"dosage_unit" text,
	"frequency_per_day" integer DEFAULT 1,
	"timing_rule" jsonb,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "velocity_samples" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"exercise_id" integer NOT NULL,
	"program_exercise_id" integer,
	"workout_log_id" integer,
	"set_log_id" integer,
	"set_number" integer,
	"rep_number" integer,
	"weight_lb" real NOT NULL,
	"velocity_mps" real NOT NULL,
	"recorded_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "video_audits" (
	"id" serial PRIMARY KEY NOT NULL,
	"athlete_user_id" text NOT NULL,
	"coach_user_id" text,
	"exercise_name" text NOT NULL,
	"weight_lb" real,
	"reps" integer,
	"video_duration_sec" real,
	"athlete_note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"thumbnail_data_url" text,
	"angle_series_json" jsonb,
	"report_json" jsonb,
	"coach_report_json" jsonb,
	"confidence" integer,
	"failure_reason" text,
	"created_at" timestamp DEFAULT now(),
	"ready_at" timestamp,
	"sent_at" timestamp,
	"athlete_seen_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "video_coach_usage" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"usage_date" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "video_coach_usage_user_date_unique" UNIQUE("user_id","usage_date")
);
--> statement-breakpoint
CREATE TABLE "video_review_comments" (
	"id" serial PRIMARY KEY NOT NULL,
	"audit_id" integer NOT NULL,
	"coach_user_id" text NOT NULL,
	"timestamp_sec" real NOT NULL,
	"comment" text,
	"audio_url" text,
	"cue_tag" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vo2_test_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"test_id" text NOT NULL,
	"test_name" text NOT NULL,
	"estimated_vo2" real,
	"inputs" jsonb NOT NULL,
	"recorded_at" timestamp DEFAULT now(),
	"notes" text,
	"source" text,
	"vt1_hr" integer,
	"vt1_pace_sec_per_mile" integer,
	"vt1_watts" integer,
	"vt2_hr" integer,
	"vt2_pace_sec_per_mile" integer,
	"vt2_watts" integer
);
--> statement-breakpoint
CREATE TABLE "wearable_connections" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"status" text DEFAULT 'connected' NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"expires_at" timestamp,
	"external_user_id" text,
	"last_sync_at" timestamp,
	"last_error" text,
	"last_successful_sync_at" timestamp,
	"device_label" text,
	"backfill_status" text,
	"backfill_requested_at" timestamp,
	"backfill_completed_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "wearable_user_provider" UNIQUE("user_id","provider")
);
--> statement-breakpoint
CREATE TABLE "wearable_metric_preferences" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"metric" text NOT NULL,
	"provider" text NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "wearable_metric_pref_user_metric" UNIQUE("user_id","metric")
);
--> statement-breakpoint
CREATE TABLE "workout_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text,
	"user_program_id" integer,
	"program_workout_id" integer,
	"completed_at" timestamp DEFAULT now(),
	"duration" integer,
	"notes" text,
	"adapted_session_type" text,
	"adaptation_reason" text,
	"rating" text,
	"rating_tags" text[],
	"rating_note" text,
	"ai_insight" text,
	"session_type" text DEFAULT 'standard' NOT NULL,
	"rating_score" integer,
	"rating_feedback_text" text,
	"ended_early" boolean DEFAULT false,
	"exercises_completed" integer,
	"exercises_total" integer,
	"warmup_checked" jsonb,
	"cooldown_checked" jsonb,
	"started_at" timestamp DEFAULT now(),
	"is_finished" boolean DEFAULT false,
	"current_exercise_index" integer DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" jsonb NOT NULL,
	"expire" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar,
	"first_name" varchar,
	"last_name" varchar,
	"profile_image_url" varchar,
	"password_hash" varchar,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "broadcast_deliveries" ADD CONSTRAINT "broadcast_deliveries_broadcast_id_broadcasts_id_fk" FOREIGN KEY ("broadcast_id") REFERENCES "public"."broadcasts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cardio_plans" ADD CONSTRAINT "cardio_plans_profile_id_cardio_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."cardio_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_messages" ADD CONSTRAINT "client_messages_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_checkin_responses" ADD CONSTRAINT "coach_checkin_responses_checkin_id_coach_checkins_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."coach_checkins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_group_members" ADD CONSTRAINT "coach_group_members_group_id_coach_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."coach_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commitment_contract_settlements" ADD CONSTRAINT "commitment_contract_settlements_contract_id_commitment_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."commitment_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doming_flags" ADD CONSTRAINT "doming_flags_workout_log_id_workout_logs_id_fk" FOREIGN KEY ("workout_log_id") REFERENCES "public"."workout_logs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doming_flags" ADD CONSTRAINT "doming_flags_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doming_flags" ADD CONSTRAINT "doming_flags_regressed_to_exercise_id_exercises_id_fk" FOREIGN KEY ("regressed_to_exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_alternatives" ADD CONSTRAINT "exercise_alternatives_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_alternatives" ADD CONSTRAINT "exercise_alternatives_alternative_exercise_id_exercises_id_fk" FOREIGN KEY ("alternative_exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_swaps" ADD CONSTRAINT "exercise_swaps_user_program_id_user_programs_id_fk" FOREIGN KEY ("user_program_id") REFERENCES "public"."user_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_swaps" ADD CONSTRAINT "exercise_swaps_program_exercise_id_program_exercises_id_fk" FOREIGN KEY ("program_exercise_id") REFERENCES "public"."program_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_swaps" ADD CONSTRAINT "exercise_swaps_original_exercise_id_exercises_id_fk" FOREIGN KEY ("original_exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_swaps" ADD CONSTRAINT "exercise_swaps_replacement_exercise_id_exercises_id_fk" FOREIGN KEY ("replacement_exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_reactions" ADD CONSTRAINT "feed_reactions_event_id_feed_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."feed_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_milestones" ADD CONSTRAINT "goal_milestones_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_memberships" ADD CONSTRAINT "group_memberships_group_id_friend_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."friend_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_velocity_profiles" ADD CONSTRAINT "load_velocity_profiles_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_exercises" ADD CONSTRAINT "program_exercises_program_workout_id_program_workouts_id_fk" FOREIGN KEY ("program_workout_id") REFERENCES "public"."program_workouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_exercises" ADD CONSTRAINT "program_exercises_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_workouts" ADD CONSTRAINT "program_workouts_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rehab_pain_checkins" ADD CONSTRAINT "rehab_pain_checkins_workout_log_id_workout_logs_id_fk" FOREIGN KEY ("workout_log_id") REFERENCES "public"."workout_logs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_workout_log_id_workout_logs_id_fk" FOREIGN KEY ("workout_log_id") REFERENCES "public"."workout_logs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_program_exercise_id_program_exercises_id_fk" FOREIGN KEY ("program_exercise_id") REFERENCES "public"."program_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_challenge_progress" ADD CONSTRAINT "social_challenge_progress_challenge_id_social_challenges_id_fk" FOREIGN KEY ("challenge_id") REFERENCES "public"."social_challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_challenges" ADD CONSTRAINT "social_challenges_group_id_friend_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."friend_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sub_program_transitions" ADD CONSTRAINT "sub_program_transitions_user_program_id_user_programs_id_fk" FOREIGN KEY ("user_program_id") REFERENCES "public"."user_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplement_intake_logs" ADD CONSTRAINT "supplement_intake_logs_user_supplement_id_user_supplements_id_fk" FOREIGN KEY ("user_supplement_id") REFERENCES "public"."user_supplements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplement_logs" ADD CONSTRAINT "supplement_logs_user_supplement_id_user_supplements_id_fk" FOREIGN KEY ("user_supplement_id") REFERENCES "public"."user_supplements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_reschedule_overrides" ADD CONSTRAINT "training_reschedule_overrides_user_program_id_user_programs_id_fk" FOREIGN KEY ("user_program_id") REFERENCES "public"."user_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_programs" ADD CONSTRAINT "user_programs_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "velocity_samples" ADD CONSTRAINT "velocity_samples_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_user_program_id_user_programs_id_fk" FOREIGN KEY ("user_program_id") REFERENCES "public"."user_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_program_workout_id_program_workouts_id_fk" FOREIGN KEY ("program_workout_id") REFERENCES "public"."program_workouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "biomarker_history_user_key_date_idx" ON "biomarker_history" USING btree ("user_id","key","observed_date");--> statement-breakpoint
CREATE INDEX "biomarker_history_user_key_idx" ON "biomarker_history" USING btree ("user_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "coach_group_member_unique_idx" ON "coach_group_members" USING btree ("group_id","client_user_id");--> statement-breakpoint
CREATE INDEX "coach_group_member_client_idx" ON "coach_group_members" USING btree ("client_user_id");--> statement-breakpoint
CREATE INDEX "coach_groups_coach_idx" ON "coach_groups" USING btree ("coach_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coaching_memory_user_key_idx" ON "coaching_memory" USING btree ("user_id","key");--> statement-breakpoint
CREATE INDEX "coaching_memory_user_idx" ON "coaching_memory" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "commitment_settlement_unique_terminal" ON "commitment_contract_settlements" USING btree ("contract_id") WHERE "commitment_contract_settlements"."kind" <> 'error';--> statement-breakpoint
CREATE UNIQUE INDEX "commitment_one_open_per_user" ON "commitment_contracts" USING btree ("user_id") WHERE "commitment_contracts"."status" IN ('pending_payment','active');--> statement-breakpoint
CREATE INDEX "commitment_status_end_idx" ON "commitment_contracts" USING btree ("status","end_date");--> statement-breakpoint
CREATE INDEX "commitment_coach_idx" ON "commitment_contracts" USING btree ("coach_user_id");--> statement-breakpoint
CREATE INDEX "competition_goals_user_idx" ON "competition_goals" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "competition_goals_date_idx" ON "competition_goals" USING btree ("competition_date");--> statement-breakpoint
CREATE UNIQUE INDEX "cue_library_entries_ctx_seq_uidx" ON "cue_library_entries" USING btree ("context_key","trigger","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "cue_overrides_no_client_ctx_uidx" ON "cue_overrides" USING btree ("owner_type","owner_user_id","context_key","trigger","sequence") WHERE "cue_overrides"."client_user_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "cue_overrides_client_ctx_uidx" ON "cue_overrides" USING btree ("owner_type","owner_user_id","client_user_id","context_key","trigger","sequence") WHERE "cue_overrides"."client_user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "day_resolutions_user_date_uniq" ON "day_resolutions" USING btree ("user_id","resolution_date");--> statement-breakpoint
CREATE UNIQUE INDEX "exercises_wger_exercise_id_unique" ON "exercises" USING btree ("wger_exercise_id") WHERE "exercises"."wger_exercise_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "mental_log_user_date_idx" ON "mental_performance_logs" USING btree ("user_id","log_date");--> statement-breakpoint
CREATE INDEX "pelvic_floor_user_date_idx" ON "pelvic_floor_logs" USING btree ("user_id","log_date");--> statement-breakpoint
CREATE INDEX "progress_share_user_idx" ON "progress_share_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "progress_share_token_idx" ON "progress_share_tokens" USING btree ("token");--> statement-breakpoint
CREATE UNIQUE INDEX "progression_suggestion_open_unique" ON "progression_suggestions" USING btree ("coach_user_id","client_user_id","exercise_id","program_exercise_id") WHERE "progression_suggestions"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "push_sub_endpoint_idx" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_sub_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wada_check_user_name_idx" ON "supplement_wada_checks" USING btree ("user_id","supplement_name");--> statement-breakpoint
CREATE INDEX "wada_check_user_idx" ON "supplement_wada_checks" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "training_reschedule_overrides_user_program_date_uniq" ON "training_reschedule_overrides" USING btree ("user_program_id","date_key");--> statement-breakpoint
CREATE UNIQUE INDEX "user_achievement_unique_idx" ON "user_achievements" USING btree ("user_id","achievement_key");--> statement-breakpoint
CREATE INDEX "user_achievement_user_idx" ON "user_achievements" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "video_review_audit_idx" ON "video_review_comments" USING btree ("audit_id");--> statement-breakpoint
CREATE INDEX "video_review_coach_idx" ON "video_review_comments" USING btree ("coach_user_id");--> statement-breakpoint
CREATE INDEX "IDX_session_expire" ON "sessions" USING btree ("expire");