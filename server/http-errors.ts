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

/**
 * What the API answers, and what it logs, for an error a route threw.
 *
 *   - A value PostgreSQL refused: 400 with a fixed message; one warn line with
 *     the method, the path (no query string) and the SQLSTATE, so the route
 *     can be found without the SQL or the value (Session B on #91).
 *   - An error that set its own status (an `HttpError`, a body-parser 413):
 *     that status and its message, which the route wrote for the client.
 *   - Anything else is the server's fault: 500 "Internal Server Error". Its
 *     message is logged, never sent. Until 2026-12-28 it was sent, so a
 *     unique violation (23505) answered with the driver's text, which can
 *     name the table, the constraint and the value (Session B on #92).
 */
export function apiError(
  err: any,
  req: { method: string; originalUrl?: string; url?: string },
): { status: number; message: string; level: "warn" | "error"; log: string } {
  const path = String(req.originalUrl ?? req.url ?? "").split("?")[0];
  const explicit = err?.status || err?.statusCode;
  const refused = !explicit ? clientDataError(err) : null;
  if (refused) {
    return { ...refused, level: "warn", log: `Refused value: ${req.method} ${path} SQLSTATE ${sqlState(err)} (${refused.message})` };
  }
  if (explicit && Number.isInteger(explicit) && explicit >= 400 && explicit <= 599) {
    return {
      status: explicit,
      message: (typeof err.message === "string" && err.message) || (explicit >= 500 ? "Internal Server Error" : "Request failed"),
      level: explicit >= 500 ? "error" : "warn",
      log: `${req.method} ${path} ${explicit}`,
    };
  }
  const code = sqlState(err);
  return { status: 500, message: "Internal Server Error", level: "error", log: `Internal Server Error: ${req.method} ${path}${code ? ` SQLSTATE ${code}` : ""}` };
}
