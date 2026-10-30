CREATE TABLE IF NOT EXISTS "plan_change_log" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "domain" text NOT NULL,
  "rule" text NOT NULL,
  "change" text NOT NULL,
  "trigger" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "plan_change_log_user_idx" ON "plan_change_log" ("user_id", "created_at");
