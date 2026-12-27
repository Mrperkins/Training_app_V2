import { test } from "node:test";
import assert from "node:assert/strict";
import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../shared/schema.ts";
import { USER_COLUMNS, LAST } from "../server/account-deletion-map.ts";

const NAMES_A_PERSON = /(^|_)user_(id|a_id|b_id)$|_by$/;
const tables = new Map(
  Object.values(schema).filter((t): t is PgTable => is(t, PgTable)).map((t) => {
    const c = getTableConfig(t);
    return [c.name, c] as const;
  }),
);
// Columns that match the name but hold something other than an account id.
const NOT_A_PERSON: Record<string, string> = { 
  "nutrition_logs.logged_by": "athlete or coach",
  "coach_apps.hide_powered_by": "a switch",
  "wearable_connections.external_user_id": "the wearable company's own id",
};

test("every column that names a person has a rule for when that person's account is erased", () => {
  const missing: string[] = [];
  for (const [name, t] of tables) {
    for (const col of t.columns) {
      if (!NAMES_A_PERSON.test(col.name) || NOT_A_PERSON[`${name}.${col.name}`]) continue;
      if (!USER_COLUMNS[name]?.[col.name]) missing.push(`${name}.${col.name}`);
    }
  }
  assert.deepEqual(missing, [], "add these to server/account-deletion-map.ts");
});

test("the map only names real columns, and only clears columns that may be empty", () => {
  for (const [table, cols] of Object.entries(USER_COLUMNS)) {
    const t = tables.get(table);
    assert.ok(t, `no table ${table}`);
    for (const [column, rule] of Object.entries(cols)) {
      const col = t.columns.find((c) => c.name === column);
      assert.ok(col, `no column ${table}.${column}`);
      if (rule === "clear") assert.ok(!col.notNull, `${table}.${column} can't be cleared`);
    }
  }
  for (const t of LAST) assert.ok(USER_COLUMNS[t], t);
});

test("a deleted account can be restored only before its purge date", async () => {
  process.env.DATABASE_URL ??= "postgres://unit-test-never-connects/x";
  const { canRestore, purgeDate, DELETION_GRACE_DAYS } = await import("../server/account-deletion.ts");
  const deletedAt = new Date("2026-11-01T12:00:00Z");
  const purgeAt = purgeDate(deletedAt);
  const day = 24 * 60 * 60 * 1000;
  assert.equal(canRestore(purgeAt, new Date(deletedAt.getTime() + (DELETION_GRACE_DAYS - 1) * day)), true);
  assert.equal(canRestore(purgeAt, new Date(purgeAt.getTime() - 1)), true);
  assert.equal(canRestore(purgeAt, purgeAt), false);
  assert.equal(canRestore(purgeAt, new Date(purgeAt.getTime() + day)), false); // the purge job hasn't run yet
  assert.equal(canRestore(null), false);
});
