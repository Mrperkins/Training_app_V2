-- 2026-12-23 (Session A): an athlete's own program is no longer in the shared
-- library. Additive: two columns and an index; no row is deleted and no
-- existing value is changed except the new columns. Reversible with
-- UPDATE "programs" SET "visibility" = 'library' (or dropping the columns).
--
-- Existing rows start as 'library' so the catalog never disappears; the
-- column default is then 'private' for every row written from now on.
ALTER TABLE "programs" ADD COLUMN "visibility" text DEFAULT 'library' NOT NULL;--> statement-breakpoint
ALTER TABLE "programs" ALTER COLUMN "visibility" SET DEFAULT 'private';--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "owner_user_id" text;--> statement-breakpoint
CREATE INDEX "programs_owner_user_idx" ON "programs" USING btree ("owner_user_id");--> statement-breakpoint
-- The library is the seeded catalog (name + type, as in
-- shared/catalog/programs.ts on this date; test/program-access.test.ts keeps
-- this list equal to the catalog) and creator channels' published sessions.
-- Everything else was written by an athlete or coach (AI builder, custom
-- builder, import, rehab intake) and becomes private.
UPDATE "programs" SET "visibility" = 'private'
WHERE "type" <> 'creator_drops'
  AND (lower("name"), "type") NOT IN (VALUES
    ('powerbuilding 4x/week', 'powerbuilding'),
    ('fundamentals full body', 'fundamentals_fullbody'),
    ('fundamentals upper/lower', 'fundamentals_upper_lower'),
    ('fundamentals body part split', 'fundamentals_bodypart'),
    ('home dumbbell builder', 'home_dumbbell'),
    ('anywhere bodyweight', 'bodyweight'),
    ('kettlebell strength & conditioning', 'kettlebell'),
    ('push / pull / legs', 'ppl'),
    ('express 2-day full body', 'express'),
    ('athletic performance', 'athletic'),
    ('glute & lower body focus', 'glute_focus'),
    ('fat loss metcon', 'metcon')
  );--> statement-breakpoint
-- Owner of a private row, where the records name exactly one account: the
-- creator whose channel runs it, else the one coach who assigned it, else the
-- one athlete who started it. A row none of these settle keeps no owner: it
-- is readable only by the athletes already on it (user_programs) and their
-- coaches, and is out of everyone's library.
UPDATE "programs" AS p SET "owner_user_id" = o.owner
FROM (
  SELECT q."id", COALESCE(
    (SELECT CASE WHEN count(DISTINCT c."user_id") = 1 THEN min(c."user_id") END
       FROM "creators" c WHERE c."program_id" = q."id"),
    (SELECT CASE WHEN count(DISTINCT a."coach_user_id") = 1 THEN min(a."coach_user_id") END
       FROM "coach_assignments" a WHERE a."program_id" = q."id"),
    (SELECT CASE WHEN count(DISTINCT u."user_id") = 1 THEN min(u."user_id") END
       FROM "user_programs" u WHERE u."program_id" = q."id" AND u."user_id" IS NOT NULL)
  ) AS owner
  FROM "programs" q
  WHERE q."visibility" = 'private' AND q."owner_user_id" IS NULL
) AS o
WHERE p."id" = o."id" AND o.owner IS NOT NULL;
