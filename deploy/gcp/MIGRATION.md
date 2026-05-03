# Database migration: Neon/Replit → Cloud SQL

Move every row in the existing Postgres database to a fresh Cloud SQL
instance with zero data loss.  Read this end-to-end before starting.

## Strategy

- Use `pg_dump` (custom format) → `pg_restore`. The schema is small
  enough (~50 tables) that this finishes in minutes.
- Run a full **dry-run** against a throwaway database in the new Cloud SQL
  instance first. Compare row counts. Only then do the real cutover.
- Cutover is a hard switch — quiesce writes for ~5 min, dump, restore,
  flip `DATABASE_URL`. Schema-compatible online replication isn't worth
  the operational complexity for a database this size.

## 0. Pre-flight

```bash
# Source DB (current prod, e.g. Neon)
SOURCE_URL="postgresql://USER:PASS@ep-xxx.neon.tech/voltdb?sslmode=require"

# Target Cloud SQL (after terraform). Get the password from the secret:
gcloud secrets versions access latest --secret=DATABASE_URL > /tmp/cloudsql-url
TARGET_URL=$(cat /tmp/cloudsql-url)

# Versions must match for pg_dump/pg_restore. Cloud SQL is on Postgres 16.
pg_dump --version  # → 16.x
```

## 1. Take the dump (dry-run)

```bash
pg_dump \
  --format=custom \
  --no-owner \
  --no-acl \
  --verbose \
  --file=/tmp/volt-source.dump \
  "$SOURCE_URL"
```

Capture row counts for the verification step:

```bash
psql "$SOURCE_URL" -c "
  SELECT relname, n_live_tup
  FROM pg_stat_user_tables
  ORDER BY relname;
" > /tmp/source-counts.txt
```

## 2. Restore into a *throwaway* database in Cloud SQL

```bash
# Start the Cloud SQL Auth Proxy in the background:
cloud-sql-proxy --port 5432 "$INSTANCE_CONNECTION_NAME" &

# Create a temp db named `volt_dryrun`:
psql "postgresql://volt_app:PASS@127.0.0.1:5432/postgres" \
  -c "CREATE DATABASE volt_dryrun;"

pg_restore \
  --dbname="postgresql://volt_app:PASS@127.0.0.1:5432/volt_dryrun" \
  --no-owner \
  --no-acl \
  --verbose \
  --jobs=4 \
  /tmp/volt-source.dump
```

## 3. Verify

```bash
psql "postgresql://volt_app:PASS@127.0.0.1:5432/volt_dryrun" -c "
  SELECT relname, n_live_tup
  FROM pg_stat_user_tables
  ORDER BY relname;
" > /tmp/target-counts.txt

diff /tmp/source-counts.txt /tmp/target-counts.txt
```

Spot-checks:

```sql
-- core tables
SELECT count(*) FROM users;
SELECT count(*) FROM user_profiles;
SELECT count(*) FROM workout_logs;
SELECT count(*) FROM set_logs;
SELECT count(*) FROM body_composition;
SELECT count(*) FROM nutrition_logs;
SELECT count(*) FROM coach_clients;
SELECT count(*) FROM coach_sessions;
SELECT count(*) FROM commitment_contracts;
SELECT count(*) FROM lab_reports;

-- a recent workout to make sure JSONB / arrays survived:
SELECT id, "userId", warmup_checked, cooldown_checked
FROM workout_logs ORDER BY id DESC LIMIT 3;
```

If any table is short, stop. Don't proceed to the real cutover.

## 4. Real cutover

1. Announce a 10-minute maintenance window (in-app banner / email).
2. Put the old app in read-only mode (or scale Cloud Run replicas to 0
   if you've already deployed).
3. Take a final dump from `$SOURCE_URL`.
4. Drop the dryrun DB:
   ```bash
   psql "postgresql://volt_app:PASS@127.0.0.1:5432/postgres" \
     -c "DROP DATABASE volt_dryrun;"
   ```
5. Restore the final dump into the real `volt` database:
   ```bash
   pg_restore \
     --dbname="postgresql://volt_app:PASS@127.0.0.1:5432/volt" \
     --no-owner --no-acl --jobs=4 \
     /tmp/volt-final.dump
   ```
6. Re-run the verification queries against the real DB.
7. Update the `DATABASE_URL` secret if anything in the connection string
   needs to change (it shouldn't — terraform already pointed it at the
   socket).
8. Restart Cloud Run so the new revision picks up the freshly-loaded
   data:
   ```bash
   gcloud run services update volt-app --region=us-central1 \
     --update-env-vars=MIGRATION_BUMP=$(date +%s)
   ```

## 5. Rollback

If anything looks wrong after cutover:

1. **Repoint DNS** at the old host (5 minutes; the old deployment is
   still running and the old DB is untouched).
2. **Or** restore the Cloud SQL DB from the snapshot taken automatically
   right before cutover:
   ```bash
   gcloud sql backups list   --instance=volt-pg
   gcloud sql backups restore <BACKUP_ID> --restore-instance=volt-pg
   ```
3. Take a fresh dump from the source, fix whatever was missing, re-run.

The source DB is read-only during the cutover window, so it remains a
clean rollback target until you explicitly decommission it (Phase 9 of
the runbook — wait at least 24h).
