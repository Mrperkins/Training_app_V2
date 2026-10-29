// A coach's plans inside their white-label app: subscribe, see your plan,
// manage billing. Payments go to the coach through Stripe Connect.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { C } from "@/lib/volt";
import { useTenant } from "@/lib/tenant";
import { useToast } from "@/hooks/use-toast";
import { ACCESS_LEVELS, type PublicPlan } from "@shared/white-label";

export const PENDING_PLAN_KEY = "aithos_pending_plan";

export function formatPlanPrice(p: Pick<PublicPlan, "priceCents" | "interval">): string {
  const dollars = p.priceCents % 100 === 0 ? (p.priceCents / 100).toFixed(0) : (p.priceCents / 100).toFixed(2);
  return `$${dollars}/${p.interval === "year" ? "yr" : "mo"}`;
}

export async function startPlanCheckout(planId: number): Promise<{ ok: boolean; message?: string }> {
  const r = await fetch("/api/tenant/checkout", {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body.url) return { ok: false, message: body.message || "Couldn't start checkout." };
  window.location.href = body.url;
  return { ok: true };
}

interface MySub { status: string; live: boolean; currentPeriodEnd: string | null; plan: { id: number; name: string; priceCents: number; interval: string } | null }

export function PlanCard({ plan, current, busy, onChoose, cta = "Choose" }: {
  plan: PublicPlan; current?: boolean; busy?: boolean; onChoose?: () => void; cta?: string;
}) {
  const level = ACCESS_LEVELS.find((l) => l.id === plan.accessLevel);
  return (
    <div data-testid={`card-plan-${plan.id}`} style={{
      background: C.ink2, border: `1px solid ${current ? C.volt : C.seam}`, borderRadius: 14, padding: 18,
      display: "flex", flexDirection: "column", gap: 10,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.t1 }}>{plan.name}</div>
        <div style={{ fontSize: 18, fontWeight: 600, color: C.t1, fontVariantNumeric: "tabular-nums" }}>{formatPlanPrice(plan)}</div>
      </div>
      {plan.description && <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5 }}>{plan.description}</div>}
      {level && <div style={{ fontSize: 12, color: C.t3 }}>{level.description}</div>}
      {current ? (
        <div style={{ fontSize: 12, fontWeight: 600, color: C.volt }} data-testid={`text-current-plan-${plan.id}`}>Your current plan</div>
      ) : onChoose ? (
        <button onClick={onChoose} disabled={busy} data-testid={`button-choose-plan-${plan.id}`} style={{
          marginTop: 4, padding: "11px 0", borderRadius: 10, border: "none", cursor: busy ? "default" : "pointer",
          background: C.volt, color: "var(--on-volt)", fontSize: 14, fontWeight: 600, opacity: busy ? 0.6 : 1,
        }}>{busy ? "Opening checkout…" : cta}</button>
      ) : null}
    </div>
  );
}

/** Plans + current subscription for a signed-in athlete. */
export function TenantPlans() {
  const { tenant } = useTenant();
  const { toast } = useToast();
  const [busy, setBusy] = useState<number | "portal" | null>(null);
  const { data: sub } = useQuery<MySub | null>({ queryKey: ["/api/tenant/subscription"], enabled: !!tenant });
  if (!tenant) return null;

  if (!tenant.sellsPlans) {
    return (
      <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.55 }} data-testid="text-membership-managed">
        Your membership is managed directly by {tenant.appName}. Message your coach with any questions about access or billing.
      </div>
    );
  }

  const manage = async () => {
    setBusy("portal");
    const r = await fetch("/api/tenant/portal", { method: "POST", credentials: "include" });
    const body = await r.json().catch(() => ({}));
    if (r.ok && body.url) { window.location.href = body.url; return; }
    toast({ title: "Couldn't open billing", description: body.message, variant: "destructive" });
    setBusy(null);
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {sub?.live && sub.plan && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 13, color: C.t2 }}>
          <span data-testid="text-my-plan">
            {sub.plan.name}{sub.status === "past_due" ? " · payment needs attention" : ""}
            {sub.currentPeriodEnd ? ` · renews ${new Date(sub.currentPeriodEnd).toLocaleDateString()}` : ""}
          </span>
          <button onClick={manage} disabled={busy === "portal"} data-testid="button-manage-plan" style={{
            background: "none", border: `1px solid ${C.seam}`, borderRadius: 8, padding: "7px 12px", color: C.t1, fontSize: 12, cursor: "pointer",
          }}>{busy === "portal" ? "Opening…" : "Manage billing"}</button>
        </div>
      )}
      {tenant.plans.map((p) => (
        <PlanCard
          key={p.id}
          plan={p}
          current={!!sub?.live && sub.plan?.id === p.id}
          busy={busy === p.id}
          onChoose={sub?.live ? undefined : async () => {
            setBusy(p.id);
            const r = await startPlanCheckout(p.id);
            if (!r.ok) { toast({ title: "Couldn't start checkout", description: r.message, variant: "destructive" }); setBusy(null); }
          }}
          cta="Subscribe"
        />
      ))}
      {sub?.live && <div style={{ fontSize: 12, color: C.t3 }}>To switch plans, use Manage billing.</div>}
    </div>
  );
}

/** Full-page version used for /pricing inside a coach's app. */
export function TenantPlansPage() {
  const { tenant } = useTenant();
  return (
    <div className="max-w-lg mx-auto" style={{ padding: "20px 16px 40px" }} data-testid="page-tenant-plans">
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.t3 }}>
        {tenant?.appName}
      </div>
      <h1 style={{ fontSize: 26, fontWeight: 500, color: C.t1, margin: "6px 0 18px", letterSpacing: "-0.02em" }}>
        {tenant?.sellsPlans ? "Plans" : "Membership"}
      </h1>
      <TenantPlans />
    </div>
  );
}
