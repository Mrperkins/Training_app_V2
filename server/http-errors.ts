/**
 * A request whose value PostgreSQL refuses (a number too large for the column,
 * text where a number goes, a date that doesn't exist) is the client's error,
 * so it gets a 400, not a 500. Until 2026-12-27 `PATCH /api/workout-logs/:id`
 * with `duration: 2147483648` answered 500 and logged an "Internal Server
 * Error" in every E2E run (Session B on 2026-12-26).
 *
 * Only PostgreSQL's data-exception class (SQLSTATE 22xxx) is mapped. Drizzle
 * wraps the driver's error, so its `cause` is read too. The message never
 * carries the SQL or the value.
 */
const CLIENT_DATA_ERRORS: Record<string, string> = {
  "22003": "A number is out of range.",
  "22P02": "A value has the wrong format.",
  "22007": "A date or time has the wrong format.",
  "22008": "A date or time is out of range.",
  "22001": "A value is too long.",
};

function sqlState(err: unknown): string | undefined {
  for (let e: any = err, depth = 0; e && depth < 3; e = e.cause, depth++) {
    if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
  }
  return undefined;
}

/** `{ status: 400, message }` for a value PostgreSQL refused; otherwise null. */
export function clientDataError(err: unknown): { status: 400; message: string } | null {
  const code = sqlState(err);
  const message = code ? CLIENT_DATA_ERRORS[code] : undefined;
  return message ? { status: 400, message } : null;
}
