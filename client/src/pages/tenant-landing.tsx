// Public home page of a coach's white-label app (signed-out visitors on the
// coach's subdomain or domain).
import { useQuery } from "@tanstack/react-query";
import { C } from "@/lib/volt";
import { useTenant, PoweredBy } from "@/lib/tenant";
import { WL_FEATURES, WL_FEATURE_KEYS } from "@shared/white-label";
import { PlanCard, PENDING_PLAN_KEY } from "@/components/tenant-plans";

interface PublicCoach { displayName: string; bio: string | null; heroImageUrl: string | null }

const CORE = [
  { label: "Your training plan", description: "Today's session, ready when you are, with every set logged." },
  { label: "Progress you can see", description: "Strength, body and consistency trends over time." },
  { label: "Direct line to your coach", description: "Messages, check-ins and scheduling in one place." },
];

export default function TenantLanding() {
  const { tenant } = useTenant();
  const { data: coach } = useQuery<PublicCoach>({ queryKey: [`/api/c/${tenant?.slug}`], enabled: !!tenant?.slug });
  if (!tenant) return null;
  const go = (planId?: number) => {
    try { if (planId) localStorage.setItem(PENDING_PLAN_KEY, String(planId)); } catch { /* optional */ }
    window.location.href = "/login-choice";
  };
  const features = WL_FEATURE_KEYS.filter((k) => tenant.features[k]);

  return (
    <div style={{ minHeight: "100dvh", background: C.ink, color: C.t1, fontFamily: "var(--font-sans)" }} data-testid="page-tenant-landing">
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {tenant.logoUrl && <img src={tenant.logoUrl} alt="" style={{ height: 32, width: "auto", borderRadius: 8 }} />}
          <span style={{ fontSize: 18, fontWeight: 600 }} data-testid="text-tenant-name">{tenant.appName}</span>
        </div>
        <a href="/login-choice" data-testid="link-sign-in" style={{ fontSize: 14, color: C.t2, textDecoration: "none" }}>Sign in</a>
      </header>

      <section style={{ maxWidth: 960, margin: "0 auto", padding: "40px 20px 32px" }}>
        {coach?.heroImageUrl && (
          <img src={coach.heroImageUrl} alt="" style={{ width: "100%", maxHeight: 320, objectFit: "cover", borderRadius: 18, marginBottom: 28 }} />
        )}
        <h1 style={{ fontSize: "clamp(32px, 7vw, 54px)", fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.05, margin: 0 }}>
          {tenant.tagline || `Train with ${tenant.appName}`}
        </h1>
        {coach?.bio && <p style={{ fontSize: 16, color: C.t2, lineHeight: 1.6, maxWidth: 620, marginTop: 16 }}>{coach.bio}</p>}
        <div style={{ display: "flex", gap: 10, marginTop: 26, flexWrap: "wrap" }}>
          <button onClick={() => go()} data-testid="button-get-started" style={{
            padding: "14px 26px", borderRadius: 12, border: "none", background: C.volt, color: "var(--on-volt)",
            fontSize: 15, fontWeight: 600, cursor: "pointer",
          }}>Get started</button>
          {tenant.sellsPlans && (
            <a href="#plans" style={{ padding: "14px 22px", borderRadius: 12, border: `1px solid ${C.seam}`, color: C.t1, fontSize: 15, textDecoration: "none" }}>See plans</a>
          )}
        </div>
      </section>

      <section style={{ maxWidth: 960, margin: "0 auto", padding: "8px 20px 32px" }}>
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.t3, marginBottom: 14 }}>What's inside</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }} data-testid="list-tenant-features">
          {[...CORE, ...features.map((k) => ({ label: WL_FEATURES[k].label, description: WL_FEATURES[k].description }))].map((f) => (
            <div key={f.label} style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{f.label}</div>
              <div style={{ fontSize: 13, color: C.t2, marginTop: 6, lineHeight: 1.5 }}>{f.description}</div>
            </div>
          ))}
        </div>
      </section>

      {tenant.sellsPlans && (
        <section id="plans" style={{ maxWidth: 960, margin: "0 auto", padding: "8px 20px 40px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.t3, marginBottom: 14 }}>Plans</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            {tenant.plans.map((p) => <PlanCard key={p.id} plan={p} onChoose={() => go(p.id)} cta="Start" />)}
          </div>
        </section>
      )}

      <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "22px 20px", textAlign: "center", fontSize: 12, color: C.t3 }}>
        © {new Date().getFullYear()} {tenant.appName}
        {tenant.supportEmail && <> · <a href={`mailto:${tenant.supportEmail}`} style={{ color: C.t3 }}>{tenant.supportEmail}</a></>}
        {" · "}<a href="/privacy" style={{ color: C.t3 }}>Privacy</a>{" · "}<a href="/terms" style={{ color: C.t3 }}>Terms</a>
        <PoweredBy style={{ marginTop: 10 }} />
      </footer>
    </div>
  );
}
