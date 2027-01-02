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

/**
 * `{ status: 400, message }` for a request body or parameter that failed a zod
 * schema a route parsed with `.parse()` (2026-12-29: these answered 500, with
 * zod's JSON dump as the message). The message names the field and zod's
 * reason, at most three of them.
 */
export function requestShapeError(err: unknown): { status: 400; message: string } | null {
  const e = err as { name?: unknown; issues?: unknown } | null;
  if (!e || e.name !== "ZodError" || !Array.isArray(e.issues)) return null;
  const parts = (e.issues as Array<{ path?: unknown[]; message?: unknown }>).slice(0, 3).map((i) => {
    const field = Array.isArray(i.path) && i.path.length ? i.path.join(".") : "body";
    return `${field}: ${typeof i.message === "string" ? i.message : "invalid"}`;
  });
  return { status: 400, message: parts.length ? `Invalid request (${parts.join("; ")})` : "Invalid request" };
}

/**
 * The 400 message for a `safeParse` failure (2027-01-02). About 70 routes
 * answered `{ message: parsed.error.message }`, which is zod's JSON dump of
 * every issue: the schema's enum options, the value she sent, zod's codes,
 * across ~15 lines. It is now the same one line `requestShapeError` gives a
 * thrown `.parse()`: "Invalid request (mood: Invalid enum value. …)".
 */
export function invalidRequest(zodError: unknown): string {
  return requestShapeError(zodError)?.message ?? "Invalid request";
}

/** `{ status: 400, message }` for a value PostgreSQL refused; otherwise null. */
export function clientDataError(err: unknown): { status: 400; message: string } | null {
  const code = sqlState(err);
  const message = code ? CLIENT_DATA_ERRORS[code] : undefined;
  return message ? { status: 400, message } : null;
}

/**
 * The status an escaped error may answer with (2026-12-30). Only an error
 * written for the client carries one: an `HttpError`, or an error that marks
 * itself `expose: true` (body-parser's 400 for bad JSON and 413 for a body too
 * large, which come from `http-errors`). Until 2026-12-30 any `status` or
 * `statusCode` was trusted, so a provider SDK's error that escaped a route
 * (Anthropic's 401 "invalid x-api-key", Stripe's 402, WHOOP's 401) answered
 * with the provider's status and its text.
 */
function trustedStatus(err: any): number | null {
  if (!err || typeof err !== "object") return null;
  const status = err.status ?? err.statusCode;
  if (!Number.isInteger(status) || status < 400 || status > 599) return null;
  return err instanceof HttpError || err.expose === true ? status : null;
}

/**
 * A file multer refused before the route ran (2026-12-30). A lab report over
 * 15 MB answered 500 "Internal Server Error" ("Something went wrong on our
 * side"), as if the server had failed. Multer's errors carry no status.
 */
const UPLOAD_ERRORS: Record<string, { status: number; message: string }> = {
  LIMIT_FILE_SIZE: { status: 413, message: "That file is too large. Upload a smaller copy (a photo or a PDF of the pages you need)." },
  LIMIT_FILE_COUNT: { status: 400, message: "Upload one file at a time." },
  LIMIT_UNEXPECTED_FILE: { status: 400, message: "Upload one file at a time." },
  LIMIT_PART_COUNT: { status: 400, message: "That upload has too many parts." },
  LIMIT_FIELD_KEY: { status: 400, message: "That upload has a field we don't take." },
  LIMIT_FIELD_VALUE: { status: 400, message: "A field in that upload is too long." },
  LIMIT_FIELD_COUNT: { status: 400, message: "That upload has too many fields." },
};

export function uploadError(err: unknown): { status: number; message: string } | null {
  const e = err as { name?: unknown; code?: unknown } | null;
  if (!e || typeof e.code !== "string") return null;
  // The production bundle minifies MulterError's class name, so its codes are read.
  if (Object.prototype.hasOwnProperty.call(UPLOAD_ERRORS, e.code)) return UPLOAD_ERRORS[e.code];
  return e.name === "MulterError" ? { status: 400, message: "That upload couldn't be read." } : null;
}

/**
 * What the API answers, and what it logs, for an error a route threw.
 *
 *   - A value PostgreSQL refused: 400 with a fixed message; one warn line with
 *     the method, the path (no query string) and the SQLSTATE, so the route
 *     can be found without the SQL or the value (Session B on #91).
 *   - A file multer refused: 413 or 400 with a fixed line (`uploadError`).
 *   - An error written for the client (an `HttpError`, a body-parser 413):
 *     that status and its message (`trustedStatus`). Any other error's
 *     `status` is ignored.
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
  const upload = uploadError(err);
  if (upload) return { ...upload, level: "warn", log: `Upload refused: ${req.method} ${path} ${err.code}` };
  const explicit = trustedStatus(err);
  const shape = !explicit ? requestShapeError(err) : null;
  if (shape) return { ...shape, level: "warn", log: `Invalid request: ${req.method} ${path}` };
  const refused = !explicit ? clientDataError(err) : null;
  if (refused) {
    return { ...refused, level: "warn", log: `Refused value: ${req.method} ${path} SQLSTATE ${sqlState(err)} (${refused.message})` };
  }
  if (explicit) {
    return {
      status: explicit,
      // An `HttpError`'s text was written for the client. Another exposed
      // error's 5xx text is not sent; the log keeps it.
      message: explicit >= 500 && !(err instanceof HttpError)
        ? "Internal Server Error"
        : (typeof err.message === "string" && err.message) || (explicit >= 500 ? "Internal Server Error" : "Request failed"),
      level: explicit >= 500 ? "error" : "warn",
      log: `${req.method} ${path} ${explicit}`,
    };
  }
  const code = sqlState(err);
  return { status: 500, message: "Internal Server Error", level: "error", log: `Internal Server Error: ${req.method} ${path}${code ? ` SQLSTATE ${code}` : ""}` };
}

/**
 * An error a route or service throws on purpose, for the client to read: a
 * file type we don't take, a document the model couldn't read, a session
 * that isn't finished. Its status and message reach the client as written.
 * Anything else a route catches is answered by `sendRouteError` with a fixed
 * message.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly expose = true;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

type RouteErrorReq = { method: string; originalUrl?: string; url?: string };
type RouteErrorRes = {
  headersSent?: boolean;
  status(code: number): { json(body: unknown): unknown };
};

/**
 * What a route's own catch block answers (2026-12-29). Until then about 420
 * catch blocks answered `500 { message: e.message }`, so a driver error, a
 * provider's reply ("401 invalid x-api-key"), or a config message ("No Claude
 * API key is set (ANTHROPIC_API_KEY)") reached the client.
 *
 *   - An `HttpError`: its status and message.
 *   - A zod `.parse()` failure: 400 naming the fields (`requestShapeError`).
 *   - A value PostgreSQL refused (SQLSTATE 22xxx): 400 with a fixed message.
 *   - Anything else: `status` (default 500) with `fallback` (a fixed string the
 *     route wrote, default "Internal Server Error"). A status an upstream
 *     error carries (a provider's 401 or 429) is never passed on: it is not
 *     this request's status.
 *
 * The error itself goes to the server log with the method and the path (no
 * query string), never to the client. `key` keeps the body shape of routes
 * that answer `{ error }` instead of `{ message }`.
 */
export function sendRouteError(
  req: RouteErrorReq,
  res: RouteErrorRes,
  err: unknown,
  fallback?: string,
  opts: { status?: number; key?: "message" | "error"; extra?: Record<string, unknown> } = {},
): void {
  const out = routeError(err, req, fallback, opts.status);
  if (out.level === "warn") console.warn(out.log);
  else console.error(out.log, err);
  if (res.headersSent) return;
  res.status(out.status).json({ ...(opts.extra ?? {}), [opts.key ?? "message"]: out.message });
}

/** The decision `sendRouteError` applies, without the response (unit-tested). */
export function routeError(
  err: unknown,
  req: RouteErrorReq,
  fallback?: string,
  status = 500,
): { status: number; message: string; level: "warn" | "error"; log: string } {
  const path = String(req.originalUrl ?? req.url ?? "").split("?")[0];
  if (err instanceof HttpError) {
    return { status: err.status, message: err.message, level: err.status >= 500 ? "error" : "warn", log: `${req.method} ${path} ${err.status}` };
  }
  const shape = requestShapeError(err);
  if (shape) return { ...shape, level: "warn", log: `Invalid request: ${req.method} ${path}` };
  const refused = clientDataError(err);
  if (refused) {
    return { ...refused, level: "warn", log: `Refused value: ${req.method} ${path} SQLSTATE ${sqlState(err)} (${refused.message})` };
  }
  const code = sqlState(err);
  return {
    status,
    message: fallback || "Internal Server Error",
    level: "error",
    log: `Route error: ${req.method} ${path} ${status}${code ? ` SQLSTATE ${code}` : ""}`,
  };
}

/**
 * What a caller may show when Stripe refuses a call (2026-12-29). Stripe's own
 * text can name a price or account id or a masked key ("Invalid API Key
 * provided: sk_test_****"), so only a card error's message (written for the
 * cardholder) passes; anything else is logged and answered with a fixed line.
 */
export function stripeFailure(e: any): string {
  if (e?.type === "StripeCardError" && typeof e.message === "string") return e.message;
  console.error(`[stripe] call failed: ${e?.type ?? "error"} ${e?.code ?? ""} ${e?.message ?? e}`.trim());
  return "The payment provider couldn't complete that. Try again in a minute.";
}

/**
 * A Stripe error's type and code for an audit note (2027-01-02). The notes
 * stored Stripe's message, which can name accounts and request details; no
 * route reads settlement rows today (ops reads them in the database), but a
 * stored row is one screen away from her. The message goes to the log only.
 */
export function stripeCode(e: any): string {
  const clean = (v: unknown) => (typeof v === "string" && /^[a-z_]{1,60}$/i.test(v) ? v : null);
  return [clean(e?.type), clean(e?.code)].filter(Boolean).join("/") || "unknown error";
}

/**
 * What a failed sync stores as the connection's `lastError` (2027-01-02).
 * Settings shows it to her ("Sync failing — …") and the coach's command
 * centre to her coach. It stored the thrown text: the provider's token
 * endpoint reply (`whoop token endpoint 400: {"error":"invalid_grant",…}`),
 * a fetch URL or a library's message. It is now a sentence; the error is
 * logged by the caller.
 */
export function syncFailure(name: string, e: unknown, stage: "refresh" | "fetch" | "backfill"): string {
  const status = (e as { status?: unknown } | null)?.status;
  if (status === 401 || status === 403) return `${name} access has expired or was removed. Reconnect ${name} to resume syncing.`;
  if (stage === "refresh") return `Couldn't renew ${name} access. If this keeps happening, reconnect ${name}.`;
  if (status === 429) return `${name} is limiting requests right now. We'll try again at the next sync.`;
  if (stage === "backfill") return `Couldn't import your ${name} history. Try reconnecting ${name}.`;
  return `Couldn't reach ${name}. We'll try again at the next sync.`;
}
