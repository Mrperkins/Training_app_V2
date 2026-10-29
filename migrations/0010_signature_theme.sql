ALTER TABLE "user_profiles" ALTER COLUMN "skin_preference" SET DEFAULT 'signature';--> statement-breakpoint
UPDATE "user_profiles" SET "skin_preference" = 'signature' WHERE "skin_preference" IN ('atlas', 'volt') OR "skin_preference" IS NULL;
