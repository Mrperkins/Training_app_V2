/**
 * What went wrong, in words she can use. API errors reach the screen as
 * `402: {"message":"…"}`, sometimes with a list of validation issues inside
 * the message; anything that can't be read becomes one plain sentence.
 */
const GENERIC = "Something went wrong. Please try again.";

function issueSentence(message: string, field: unknown): string {
  const name = typeof field === "string" && field ? field.replace(/([A-Z])/g, " $1").replace(/_/g, " ").toLowerCase() : null;
  if (/^required$/i.test(message)) return name ? `Please fill in ${name}.` : "Please fill in the missing field.";
  return name ? `Check ${name}: ${message.charAt(0).toLowerCase()}${message.slice(1)}` : message;
}

function fromIssues(value: unknown): string | null {
  if (!Array.isArray(value) || !value.length || typeof value[0]?.message !== "string") return null;
  const { message, path } = value[0] as { message: string; path?: unknown[] };
  return issueSentence(message, Array.isArray(path) ? path.filter((p) => typeof p === "string").pop() : null);
}

/**
 * The server's own shape for a request that failed its schema (2026-12-29,
 * `requestShapeError`): "Invalid request (logDate: Required; mood: …)". The
 * first field is put the same way as a zod issue list.
 */
function fromShape(text: string): string | null {
  const m = /^Invalid request \(([^:;()]+): ([^;]+?)(?:;.*)?\)$/.exec(text);
  if (!m) return null;
  const field = m[1].split(".").filter((p) => !/^\d+$/.test(p)).pop();
  return issueSentence(m[2].trim(), field === "body" ? null : field);
}

/** `fallback` replaces the generic sentence when the error has no usable text. */
export function friendlyError(input: unknown, fallback: string = GENERIC): string {
  const raw = (input instanceof Error ? input.message : typeof input === "string" ? input : "").trim();
  if (!raw) return fallback;
  if (/^(TypeError: )?(Failed to fetch|NetworkError|Load failed)/i.test(raw)) return "You're offline or the connection dropped. Check it and try again.";
  const m = /^(\d{3}):\s*([\s\S]*)$/.exec(raw);
  const status = m ? Number(m[1]) : null;
  let text = m ? m[2].trim() : raw;
  for (let i = 0; i < 2 && /^[[{]/.test(text); i++) {
    try {
      const j = JSON.parse(text);
      const issue = fromIssues(j) ?? fromIssues(j?.errors) ?? fromIssues(j?.issues);
      if (issue) return issue;
      text = typeof j?.message === "string" ? j.message : typeof j?.error === "string" ? j.error : "";
    } catch { text = ""; }
  }
  const shaped = fromShape(text);
  if (shaped) return shaped;
  // HTML error pages and other machine output.
  if (!text || /^</.test(text) || /^[[{]/.test(text)) text = "";
  if (status === 401 && (!text || /unauthorized/i.test(text))) return "You've been signed out. Sign in again to carry on.";
  if (status === 429 && !text) return "That's a lot of requests at once. Wait a minute and try again.";
  if (status && status >= 500 && (!text || /[_]{2}|\bSELECT\b|\bcolumn\b|undefined|null value|ECONN|Internal Server Error|Bad Gateway/i.test(text))) return "Something went wrong on our side. Please try again in a minute.";
  return text || fallback;
}
