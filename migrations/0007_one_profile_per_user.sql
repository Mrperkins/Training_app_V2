-- Remove duplicate profile rows (earlier code inserted a blank row on every
-- username save). Keep the onboarded row when there is one, else the oldest.
DELETE FROM "user_profiles" p
USING (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY user_id ORDER BY onboarding_completed DESC, id ASC
  ) AS rn
  FROM "user_profiles" WHERE user_id IS NOT NULL
) d
WHERE p.id = d.id AND d.rn > 1;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_unique" UNIQUE("user_id");
