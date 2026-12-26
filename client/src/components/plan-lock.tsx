/** Shown in place of a feature the athlete's plan doesn't include (shared/plan-access.ts). */
import type { ReactNode } from "react";
import { useLocation } from "wouter";
import { useSubscription } from "@/hooks/use-subscription";
import { useTenant } from "@/lib/tenant";
import { PLAN_FEATURES, type PlanFeature } from "@shared/plan-access";
import { C, Ic } from "@/lib/volt";

/** True once we know the plan doesn't include it. False while loading: the server has the last word. */
export function usePlanLocked(feature: PlanFeature): boolean {
  const { data } = useSubscription();
  return data?.planFeatures ? !data.planFeatures.includes(feature) : false;
}

export function PlanLockCard({ feature, page = false }: { feature: PlanFeature; page?: boolean }) {
  const [, go] = useLocation();
  const { tenant } = useTenant();
  const { data } = useSubscription();
  const f = PLAN_FEATURES[feature];
  if (data?.offByCoach?.includes(feature)) {
    // Nothing to buy: the coach left it out of their app.
    return page ? (
      <section data-testid={`card-feature-off-${feature}`} style={{ maxWidth: 480, margin: "32px 20px", display: "grid", gap: 10 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.25, color: C.t1, margin: 0 }}>{f.title}</h1>
        <p style={{ fontSize: 14, lineHeight: 1.5, color: C.t2, margin: 0 }}>Your coach hasn't included this in {tenant?.appName ?? "their app"}. Message them if you need it.</p>
      </section>
    ) : null;
  }
  const plan = f.plan === "starter" ? "Starter" : "Pro";
  const Title = page ? "h1" : "h2";
  return (
    <section data-testid={`card-plan-lock-${feature}`} style={{
      ...(page ? { maxWidth: 480, margin: "32px 20px" } : {}),
      border: `1px solid ${C.seam}`, borderRadius: 16, background: C.ink2, padding: 20, display: "grid", gap: 10, textAlign: "left",
    }}>
      <Ic n="lock" sz={18} col={C.t2} />
      <Title style={{ fontSize: page ? 22 : 17, fontWeight: 600, lineHeight: 1.25, color: C.t1, margin: 0 }}>{f.title}</Title>
      <p style={{ fontSize: 14, lineHeight: 1.5, color: C.t2, margin: 0 }}>{f.body}</p>
      <button onClick={() => go("/pricing")} data-testid={`button-see-plans-${feature}`} style={{
        minHeight: 44, marginTop: 4, padding: "0 18px", borderRadius: 999, border: "none", background: C.t1, color: C.ink,
        fontSize: 14, fontWeight: 600, cursor: "pointer", justifySelf: "start",
      }}>{tenant ? "See plans" : `Get it with ${plan}`}</button>
    </section>
  );
}

export function PlanGate({ feature, children }: { feature: PlanFeature; children: ReactNode }) {
  return usePlanLocked(feature) ? <PlanLockCard feature={feature} page /> : <>{children}</>;
}
