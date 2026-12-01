ALTER TABLE "user_profiles" ADD COLUMN "training_goal" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "secondary_goal" text;--> statement-breakpoint
-- Backfill canonical goal identity for existing athletes (non-destructive:
-- goal_type and pathway are untouched). Mirrors normalizeGoal() in
-- shared/training-goals.ts for every value the app has stored. Rows whose
-- onboarding answer was "Get stronger"/"Athletic performance" were saved as
-- gain_muscle and cannot be told apart; they become hypertrophy and the
-- athlete can change it in Profile.
UPDATE "user_profiles" SET "training_goal" = CASE
  WHEN "pathway" IN ('rehab', 'postpartum', 'intrapartum') THEN 'return_to_activity'
  WHEN "pathway" = 'healthspan' THEN 'healthspan'
  WHEN "goal_type" IN ('lose_fat', 'fat_loss', 'weight_loss', 'lose_weight') THEN 'fat_loss'
  WHEN "goal_type" IN ('gain_muscle', 'muscle_gain') THEN 'hypertrophy'
  WHEN "goal_type" = 'recomp' THEN 'recomp'
  WHEN "goal_type" = 'strength' THEN 'maximal_strength'
  WHEN "goal_type" = 'endurance' THEN 'endurance'
  WHEN "goal_type" = 'maintain' THEN 'general_fitness'
  WHEN "pathway" IN ('fatLoss', 'wedding') THEN 'fat_loss'
  WHEN "pathway" = 'hypertrophy' THEN 'hypertrophy'
  WHEN "pathway" = 'recomp' THEN 'recomp'
  ELSE 'general_fitness'
END
WHERE "training_goal" IS NULL;
