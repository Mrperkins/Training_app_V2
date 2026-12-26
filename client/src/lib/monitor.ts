import type { SiteEvent } from "@shared/site-events";

const post = (url: string, body: unknown) => {
  try {
    void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
  } catch { /* counting and reporting never get in her way */ }
};

/** Where this visit came from: ?utm_source=, or the site that linked here. Kept for the tab only. */
function source(): string | undefined {
  try {
    const saved = sessionStorage.getItem("aithos_source");
    if (saved !== null) return saved || undefined;
    const utm = new URLSearchParams(window.location.search).get("utm_source");
    const host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
    const s = (utm || (host && host !== window.location.hostname ? host : "")).toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
    sessionStorage.setItem("aithos_source", s);
    return s || undefined;
  } catch { return undefined; }
}

const seen = new Set<SiteEvent>();
/** Counts a step once per visit. */
export function track(event: SiteEvent) {
  if (seen.has(event)) return;
  seen.add(event);
  post("/api/track", { event, source: source() });
}

const sent = new Set<string>();
/** Sends an unexpected failure to the server's log, once per message. */
export function reportClientError(error: unknown) {
  const e = error instanceof Error ? error : new Error(String((error as { message?: unknown })?.message ?? error));
  // Network drops, cancelled requests and API refusals are ordinary, not faults in the app.
  if (/Failed to fetch|NetworkError|Load failed|AbortError|ResizeObserver|Script error|^\d{3}:/i.test(`${e.name} ${e.message}`) || /^\d{3}:/.test(e.message)) return;
  if (sent.has(e.message) || sent.size > 10) return;
  sent.add(e.message);
  post("/api/client-errors", { message: `${e.name}: ${e.message}`.slice(0, 1000), stack: e.stack?.slice(0, 6000), page: window.location.pathname });
}

export function installErrorReporting() {
  window.addEventListener("error", (ev) => reportClientError(ev.error ?? ev.message));
  window.addEventListener("unhandledrejection", (ev) => reportClientError(ev.reason));
}
