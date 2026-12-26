/**
 * Puts failures where the owner will see them. On Google Cloud a log line in
 * this shape is picked up by Error Reporting, which groups repeats and can
 * email about new ones; no extra service or key is needed. Elsewhere it is
 * just a readable JSON line.
 *
 * No personal data: ids, emails and numbers are masked before anything is
 * written, and request bodies are never included.
 */
export function mask(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{13,}\b/gi, "[id]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[token]")
    .replace(/\/\d+(?=[/?#\s]|$)/g, "/#");
}

const recent = new Map<string, number>();
const REPEAT_MS = 60_000;

export function reportError(error: unknown, where: { service: "server" | "browser"; at?: string }): boolean {
  const e = error instanceof Error ? error : new Error(String(error));
  const message = mask(e.message).slice(0, 500);
  const key = `${where.service}|${where.at ?? ""}|${message}`;
  const now = Date.now();
  if (now - (recent.get(key) ?? 0) < REPEAT_MS) return false; // one line a minute for the same failure
  if (recent.size > 500) recent.clear();
  recent.set(key, now);
  // Error Reporting groups by stack trace, so every report carries one.
  const frames = mask(e.stack ?? "").split("\n").filter((l) => /^\s*(at |\S+@)/.test(l)).slice(0, 15);
  console.error(JSON.stringify({
    severity: "ERROR",
    "@type": "type.googleapis.com/google.devtools.clouderrorreporting.v1beta1.ReportedErrorEvent",
    serviceContext: { service: `aithos-${where.service}` },
    message: [`${e.name}: ${message}${where.at ? ` (${mask(where.at)})` : ""}`, ...(frames.length ? frames : ["    at unknown (unknown:1:1)"])].join("\n"),
  }));
  return true;
}
