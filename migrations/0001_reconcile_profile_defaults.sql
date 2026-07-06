-- Databases that predate migration files (the prod DB was created via
-- drizzle-kit push before 0000_init existed) still carry the old
-- theme/skin defaults ('dark'/'volt'). 0000_init is baselined on such
-- databases without executing, so this migration converges them to the
-- defaults declared in shared/schema.ts. No-op on fresh databases.
ALTER TABLE "user_profiles" ALTER COLUMN "theme_preference" SET DEFAULT 'system';--> statement-breakpoint
ALTER TABLE "user_profiles" ALTER COLUMN "skin_preference" SET DEFAULT 'atlas';
