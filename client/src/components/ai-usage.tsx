// AI usage UI: the meter (Settings, team chat) and the global "AI paused"
// sheet with à-la-carte credit packs. See lib/ai-limit.ts for the plumbing.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { C } from "@/lib/volt";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { AiLimitBody, WindowUsage } from "@shared/ai-metering";
import { CREDIT_PACKS } from "@shared/ai-metering";
import { AI_LIMIT_EVENT, OPEN_CREDITS_EVENT, buyCredits, formatResetTime } from "@/lib/ai-limit";

export interface AiUsage {
  tier: string;
  daily: WindowUsage;
  weekly: WindowUsage;
  purchasedBalance: number;
  paused: boolean;
  blockedBy: "daily" | "weekly" | null;
  resetsAt: string | null;
}

export function useAiUsage(enabled = true) {
  return useQuery<AiUsage>({ queryKey: ["/api/ai/usage"], enabled, staleTime: 30_000 });
}

function Bar({ used, limit }: { used: number; limit: number }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  const color = pct >= 100 ? C.crimson : pct >= 80 ? C.amber : C.volt;
  return (
    <div style={{ height: 6, borderRadius: 3, background: C.ink3, overflow: "hidden" }}>
      <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 3, transition: "width .3s" }} />
    </div>
  );
}

function WindowRow({ label, w }: { label: string; w: WindowUsage }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5 }}>
        <span style={{ color: C.t2 }}>{label}</span>
        <span style={{ color: C.t3, fontVariantNumeric: "tabular-nums" }}>
          {w.used} / {w.limit} credits
          {w.used > 0 && w.resetsAt ? ` · next frees ${formatResetTime(w.resetsAt)}` : ""}
        </span>
      </div>
      <Bar used={w.used} limit={w.limit} />
    </div>
  );
}

function PackButtons({ compact = false }: { compact?: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "repeat(3, 1fr)", gap: 8 }}>
      {CREDIT_PACKS.map((p) => (
        <button
          key={p.id}
          data-testid={`button-buy-${p.id}`}
          disabled={!!busy}
          onClick={async () => {
            setBusy(p.id);
            const r = await buyCredits(p.id);
            if (!r.ok) { toast({ title: "Couldn't start checkout", description: r.message, variant: "destructive" }); setBusy(null); }
          }}
          style={{
            padding: "10px 12px", borderRadius: 10, cursor: busy ? "default" : "pointer", textAlign: "left",
            background: "best" in p && p.best ? `color-mix(in srgb, ${C.volt} 10%, transparent)` : C.ink2,
            border: `1px solid ${"best" in p && p.best ? C.volt : C.seam}`, color: C.t1, opacity: busy && busy !== p.id ? 0.5 : 1,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600 }}>{p.label}</div>
          <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>
            ${(p.priceCents / 100).toFixed(2)}{"best" in p && p.best ? " · best value" : ""}
          </div>
        </button>
      ))}
    </div>
  );
}

/** Full usage panel for Settings. */
export function AiUsagePanel() {
  const { data } = useAiUsage();
  const [, go] = useLocation();
  if (!data) return null;
  return (
    <div data-testid="panel-ai-usage" style={{ display: "grid", gap: 14 }}>
      <WindowRow label="Last 24 hours" w={data.daily} />
      <WindowRow label="Last 7 days" w={data.weekly} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
        <span style={{ color: C.t2 }}>Purchased credits</span>
        <span style={{ color: C.t1, fontWeight: 600 }} data-testid="text-purchased-credits">{data.purchasedBalance}</span>
      </div>
      <p style={{ fontSize: 12, color: C.t3, lineHeight: 1.5, margin: 0 }}>
        One credit is about one coaching message; bigger jobs like building a program cost more. Your plan's
        allowance refills continuously over 24 hours and 7 days. Purchased credits never expire and are only used
        after your allowance runs out. Logging, your plan and progress never use credits.
      </p>
      <PackButtons />
      <button onClick={() => go("/pricing")} style={{ background: "none", border: "none", color: C.volt, fontSize: 12, cursor: "pointer", textAlign: "left", padding: 0 }}>
        Need more every week? Compare plans
      </button>
    </div>
  );
}

/** One-line meter for the team chat header. */
export function AiUsageInline() {
  const { data } = useAiUsage();
  if (!data) return null;
  const left = Math.min(data.daily.remaining, data.weekly.remaining);
  return (
    <span data-testid="text-ai-usage-inline" style={{ fontSize: 11, color: data.paused ? C.crimson : C.t3 }}>
      {data.paused
        ? `Paused until ${formatResetTime(data.resetsAt)}`
        : `${left} credit${left === 1 ? "" : "s"} left today${data.purchasedBalance ? ` · ${data.purchasedBalance} purchased` : ""}`}
    </span>
  );
}

/**
 * Global sheet: opens on any AI-limit response, or on demand (openCredits()).
 * Also completes a credit purchase when Stripe redirects back.
 */
export function AiLimitSheet() {
  const { toast } = useToast();
  const [, go] = useLocation();
  const [limit, setLimit] = useState<AiLimitBody | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onLimit = (e: Event) => {
      setLimit((e as CustomEvent<AiLimitBody>).detail);
      setOpen(true);
      queryClient.invalidateQueries({ queryKey: ["/api/ai/usage"] });
    };
    const onOpen = () => { setLimit(null); setOpen(true); };
    window.addEventListener(AI_LIMIT_EVENT, onLimit);
    window.addEventListener(OPEN_CREDITS_EVENT, onOpen);
    return () => { window.removeEventListener(AI_LIMIT_EVENT, onLimit); window.removeEventListener(OPEN_CREDITS_EVENT, onOpen); };
  }, []);

  // Stripe success redirect: ?credits=success&session_id=cs_...
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const status = q.get("credits");
    if (!status) return;
    const clean = () => {
      q.delete("credits"); q.delete("session_id");
      const rest = q.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
    };
    if (status === "cancelled") { clean(); return; }
    const sessionId = q.get("session_id");
    if (status === "success" && sessionId) {
      fetch("/api/ai/credits/confirm", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId }),
      }).then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (r.ok) toast({ title: `${body.credits ?? ""} credits added`, description: "Your coaching team is back on." });
        else toast({ title: "Payment received", description: "Your credits will appear in a moment." });
        queryClient.invalidateQueries({ queryKey: ["/api/ai/usage"] });
      }).finally(clean);
    }
  }, [toast]);

  if (!open) return null;
  const title = limit
    ? (limit.blockedBy === "weekly" ? "This week's AI coaching is used up" : "Today's AI coaching is used up")
    : "Add AI credits";
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 90 }} data-testid="sheet-ai-limit">
      <div onClick={() => setOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)" }} />
      <div style={{
        position: "absolute", left: 0, right: 0, bottom: 0, margin: "0 auto", maxWidth: 560,
        background: C.ink, color: C.t1, borderTop: `1px solid ${C.seam}`, borderRadius: "18px 18px 0 0",
        padding: "20px 20px max(24px, env(safe-area-inset-bottom))", maxHeight: "88dvh", overflow: "auto",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div style={{ fontSize: 18, fontWeight: 500, letterSpacing: "-0.01em" }}>{title}</div>
          <button aria-label="Close" onClick={() => setOpen(false)} style={{ background: "none", border: "none", color: C.t3, fontSize: 22, cursor: "pointer", lineHeight: 1 }}>×</button>
        </div>
        {limit ? (
          <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.55, marginTop: 8 }}>
            {limit.blockedBy === "weekly" ? "You've used your plan's AI allowance for the last 7 days." : "You've used your plan's AI allowance for the last 24 hours."}
            {limit.resetsAt ? ` More frees up ${formatResetTime(limit.resetsAt)}.` : ""}{" "}
            Logging workouts and meals, your plan for today and your progress all keep working.
          </p>
        ) : (
          <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.55, marginTop: 8 }}>
            Credits are used only after your plan's daily or weekly allowance runs out, and never expire.
          </p>
        )}
        {limit && (
          <div style={{ display: "grid", gap: 12, margin: "14px 0 16px" }}>
            <WindowRow label="Last 24 hours" w={limit.daily} />
            <WindowRow label="Last 7 days" w={limit.weekly} />
          </div>
        )}
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.t3, margin: "6px 0 8px" }}>
          Keep coaching now
        </div>
        <PackButtons compact />
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button onClick={() => { setOpen(false); go("/pricing"); }} style={{ flex: 1, padding: "11px 0", borderRadius: 10, background: "transparent", border: `1px solid ${C.seam}`, color: C.t1, fontSize: 13, cursor: "pointer" }}>
            See plans
          </button>
          <button onClick={() => setOpen(false)} data-testid="button-ai-limit-dismiss" style={{ flex: 1, padding: "11px 0", borderRadius: 10, background: C.t1, border: "none", color: C.ink, fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
            {limit ? "Wait for it" : "Not now"}
          </button>
        </div>
      </div>
    </div>
  );
}
