// Client side of the AI usage meter (server/ai-meter.ts).
//
// Every AI endpoint answers 402 + `X-Aithos-AI-Limit` when the athlete's
// allowance and purchased credits are both used up. Rather than teach ~15
// screens about that, a single fetch interceptor turns those responses into
// an `aithos:ai-limit` event, and one global sheet (components/ai-usage.tsx)
// explains it and offers credit packs. Screens just see a failed request.
import type { AiLimitBody } from "@shared/ai-metering";
import { asDate } from "@/lib/dates";

export const AI_LIMIT_EVENT = "aithos:ai-limit";
export const OPEN_CREDITS_EVENT = "aithos:open-credits";

let installed = false;
export function installAiLimitInterceptor(): void {
  if (installed || typeof window === "undefined" || !window.fetch) return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const res = await original(...args);
    if (res.status === 402 && res.headers.get("X-Aithos-AI-Limit")) {
      res.clone().json().then((body: AiLimitBody) => {
        window.dispatchEvent(new CustomEvent(AI_LIMIT_EVENT, { detail: body }));
      }).catch(() => {});
    }
    return res;
  };
}

/** True for errors thrown by apiRequest on an AI-limit response. */
export function isAiLimitError(e: unknown): boolean {
  return e instanceof Error && /^402:/.test(e.message) && e.message.includes("ai_limit");
}

export function openCredits(): void {
  window.dispatchEvent(new Event(OPEN_CREDITS_EVENT));
}

/** Start Stripe Checkout for a credit pack; returns to the current page. */
export async function buyCredits(packId: string): Promise<{ ok: boolean; message?: string }> {
  const returnPath = window.location.pathname;
  const r = await fetch("/api/ai/credits/checkout", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ packId, returnPath }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body.url) return { ok: false, message: body.message || "Couldn't start checkout." };
  window.location.href = body.url;
  return { ok: true };
}

export function formatResetTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = asDate(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}
