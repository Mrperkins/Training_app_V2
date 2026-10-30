-- Keep one pending progression suggestion per coach + client + exercise.
-- Older duplicates (same lift queued from different program-exercise rows)
-- are marked superseded so the coach's approvals queue shows each lift once.
UPDATE "progression_suggestions" ps
SET "status" = 'superseded'
WHERE ps."status" = 'pending'
  AND ps."edited" = false
  AND EXISTS (
    SELECT 1 FROM "progression_suggestions" newer
    WHERE newer."status" = 'pending'
      AND newer."coach_user_id" = ps."coach_user_id"
      AND newer."client_user_id" = ps."client_user_id"
      AND newer."exercise_id" = ps."exercise_id"
      AND (newer."created_at" > ps."created_at" OR (newer."created_at" = ps."created_at" AND newer."id" > ps."id"))
  );
