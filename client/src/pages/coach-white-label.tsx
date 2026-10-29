/**
 * client/src/pages/coach-white-label.tsx
 *
 * Coach: "Your app" — set up and publish a white-label version of the
 * athlete app (brand, look, features, address, plans and payouts).
 * Server: server/white-label.ts. Rules: shared/white-label.ts.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { C, tint } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { SKINS } from "@/lib/skins";
import {
  WL_FEATURES, WL_FEATURE_KEYS, ACCESS_LEVELS, MIN_PLAN_PRICE_CENTS, brandAccents, feeFor, isHexColor, contrastRatio,
  type FeatureSet, type WlFeature, type PlanInterval, type AccessLevel, type WlSkin,
} from "@shared/white-label";

interface Plan {
  id: number; name: string; description: string | null; priceCents: number; interval: PlanInterval;
  accessLevel: AccessLevel; active: boolean; stripePriceId: string | null; feePercent: number; feeCents: number; coachCents: number;
}
interface AppRow {
  appName: string; shortName: string | null; tagline: string | null; logoUrl: string | null; iconUrl: string | null;
  brandColorHex: string | null; skin: WlSkin | null; features: FeatureSet; subdomain: string | null; customDomain: string | null;
  domainStatus: "none" | "pending" | "verified"; hidePoweredBy: boolean; supportEmail: string | null; published: boolean;
  stripeAccountId: string | null; chargesEnabled: boolean; detailsSubmitted: boolean; appUrl: string | null;
  domainRecords: Array<{ type: string; host: string; value: string; purpose: string }>;
}
interface Payload {
  eligible: boolean; tier: string; canRemoveCredit: boolean; paymentsConfigured: boolean;
  baseDomain: string | null; cnameTarget: string | null;
  defaults: { appName: string; logoUrl: string | null; brandColorHex: string | null; tagline: string | null };
  app: AppRow | null; plans: Plan[];
  stats: { activeSubscribers: number; totalSubscribers: number; monthlyTakeHomeCents: number };
}
interface Subscriber { athleteUserId: string; name: string; plan: string; status: string; currentPeriodEnd: string | null }

const KEY = ["/api/coach/app"];
const money = (c: number) => `$${(c / 100).toFixed(c % 100 === 0 ? 0 : 2)}`;

// ── Small atoms ─────────────────────────────────────────────────────────────
function Section({ title, sub, children, testId }: { title: string; sub?: string; children: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 16, padding: 20 }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.t1 }}>{title}</div>
      {sub && <div style={{ fontSize: 13, color: C.t3, marginTop: 4, lineHeight: 1.5 }}>{sub}</div>}
      <div style={{ marginTop: 16, display: "grid", gap: 14 }}>{children}</div>
    </section>
  );
}
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: C.t2 }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 11, color: C.t4 }}>{hint}</span>}
    </label>
  );
}
const input: CSSProperties = {
  width: "100%", padding: "10px 12px", borderRadius: 10, border: `1px solid ${C.seam}`, background: C.ink,
  color: C.t1, fontSize: 14, outline: "none", boxSizing: "border-box",
};
function Btn({ children, onClick, kind = "solid", disabled, testId, style }: {
  children: ReactNode; onClick?: () => void; kind?: "solid" | "ghost"; disabled?: boolean; testId?: string; style?: CSSProperties;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid={testId} style={{
      padding: "10px 16px", borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: disabled ? "default" : "pointer",
      border: kind === "solid" ? "none" : `1px solid ${C.seam}`, background: kind === "solid" ? C.volt : "transparent",
      color: kind === "solid" ? "var(--on-volt)" : C.t1, opacity: disabled ? 0.55 : 1, whiteSpace: "nowrap", ...style,
    }}>{children}</button>
  );
}
function Toggle({ on, onChange, testId, disabled }: { on: boolean; onChange: (v: boolean) => void; testId?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} data-testid={testId} onClick={() => onChange(!on)} style={{
      width: 42, height: 24, borderRadius: 12, border: "none", padding: 2, cursor: disabled ? "default" : "pointer", flexShrink: 0,
      background: on ? C.volt : C.ink4, display: "flex", justifyContent: on ? "flex-end" : "flex-start", opacity: disabled ? 0.5 : 1,
    }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, background: on ? "var(--on-volt)" : C.t3 }} />
    </button>
  );
}
function Status({ tone, children, testId }: { tone: "ok" | "warn" | "muted"; children: ReactNode; testId?: string }) {
  const col = tone === "ok" ? C.emerald : tone === "warn" ? C.amber : C.t3;
  return <span data-testid={testId} style={{ fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, color: col, background: tint(col, 12) }}>{children}</span>;
}

/** Downscale an uploaded image to a square-ish PNG data URL (keeps the DB small). */
async function fileToDataUrl(file: File, max = 512): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── Live preview ────────────────────────────────────────────────────────────
function PhonePreview({ name, logo, color, skin, features, mode }: {
  name: string; logo: string | null; color: string | null; skin: WlSkin; features: FeatureSet; mode: "light" | "dark";
}) {
  const def = SKINS.find((s) => s.id === skin) ?? SKINS[0];
  const p = def.palette[mode];
  const a = color && isHexColor(color) ? brandAccents(color, p.bg) : { accent: p.accent, accent2: p.accent2 };
  const tabs = ["Today", ...(features.recovery ? ["Recovery"] : []), "Train", "Progress", ...(features.nutrition ? ["Nutrition"] : [])];
  return (
    <div data-testid={`preview-${mode}`} style={{
      width: 200, height: 380, borderRadius: 28, border: `6px solid ${mode === "dark" ? "#22262E" : "#D9DDE3"}`, overflow: "hidden",
      background: p.bg, color: p.t1, display: "flex", flexDirection: "column", fontFamily: def.fonts.body, flexShrink: 0,
    }}>
      <div style={{ padding: "16px 14px 8px", display: "flex", alignItems: "center", gap: 8 }}>
        {logo && <img src={logo} alt="" style={{ width: 20, height: 20, borderRadius: 5, objectFit: "cover" }} />}
        <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name || "Your app"}</span>
      </div>
      <div style={{ padding: "4px 14px", fontSize: 18, fontWeight: 500, letterSpacing: "-0.02em" }}>Today</div>
      <div style={{ margin: "10px 14px", padding: 12, borderRadius: 12, background: p.surface, border: `1px solid ${p.line}` }}>
        <div style={{ fontSize: 9, letterSpacing: "0.1em", color: p.t3, textTransform: "uppercase" }}>Session</div>
        <div style={{ fontSize: 13, marginTop: 4 }}>Lower body · strength</div>
        <div style={{ height: 4, borderRadius: 2, background: p.surface2, marginTop: 10 }}>
          <div style={{ width: "62%", height: "100%", borderRadius: 2, background: a.accent }} />
        </div>
        <div style={{ marginTop: 12, padding: "7px 0", borderRadius: 8, background: a.accent, color: contrastRatio(a.accent, "#FFFFFF") >= 3 ? "#FFFFFF" : "#0B1320", fontSize: 11, fontWeight: 600, textAlign: "center" }}>
          Start workout
        </div>
      </div>
      {features.ai_team && (
        <div style={{ margin: "0 14px", padding: 10, borderRadius: 12, background: p.surface, border: `1px solid ${p.line}`, fontSize: 10, color: p.t2 }}>
          <span style={{ color: a.accent, fontWeight: 600 }}>{name || "Your"} team</span> · Recovery looks good, go heavy today.
        </div>
      )}
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", borderTop: `1px solid ${p.line}`, padding: "8px 4px 12px" }}>
        {tabs.map((t, i) => (
          <div key={t} style={{ flex: 1, textAlign: "center", fontSize: 8, color: i === 0 ? a.accent : p.t3, fontWeight: i === 0 ? 600 : 400 }}>{t}</div>
        ))}
      </div>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────
export default function CoachWhiteLabel() {
  const { toast } = useToast();
  const { data, isLoading, error, refetch } = useQuery<Payload>({ queryKey: KEY, retry: 1 });
  const { data: subscribers } = useQuery<Subscriber[]>({ queryKey: ["/api/coach/app/subscribers"], enabled: !!data?.app });

  const [form, setForm] = useState({
    appName: "", shortName: "", tagline: "", logoUrl: "" as string, iconUrl: "" as string, brandColorHex: "#3C6FA8",
    skin: "atlas" as WlSkin, supportEmail: "", hidePoweredBy: false, features: {} as FeatureSet,
  });
  const [dirty, setDirty] = useState(false);
  const [sub, setSub] = useState("");
  const [domain, setDomain] = useState("");
  const [problems, setProblems] = useState<string[]>([]);

  useEffect(() => {
    if (!data || dirty) return;
    const a = data.app;
    setForm({
      appName: a?.appName ?? data.defaults.appName ?? "",
      shortName: a?.shortName ?? "",
      tagline: a?.tagline ?? data.defaults.tagline ?? "",
      logoUrl: a?.logoUrl ?? data.defaults.logoUrl ?? "",
      iconUrl: a?.iconUrl ?? "",
      brandColorHex: a?.brandColorHex ?? (isHexColor(data.defaults.brandColorHex) ? data.defaults.brandColorHex! : "#3C6FA8"),
      skin: a?.skin ?? "atlas",
      supportEmail: a?.supportEmail ?? "",
      hidePoweredBy: a?.hidePoweredBy ?? false,
      features: a?.features ?? (Object.fromEntries(WL_FEATURE_KEYS.map((k) => [k, WL_FEATURES[k].defaultOn])) as FeatureSet),
    });
    setSub(a?.subdomain ?? "");
    setDomain(a?.customDomain ?? "");
  }, [data, dirty]);

  // Returning from Stripe payout onboarding: refresh account status.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.get("payouts")) return;
    apiRequest("POST", "/api/coach/app/connect/refresh").then((r) => r.json()).then((d) => queryClient.setQueryData(KEY, d)).catch(() => {});
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => { setForm((f) => ({ ...f, [k]: v })); setDirty(true); };
  const call = (method: string, url: string, body?: unknown, okMsg?: string) =>
    apiRequest(method, url, body).then((r) => r.json()).then((d) => {
      queryClient.setQueryData(KEY, d);
      queryClient.invalidateQueries({ queryKey: ["/api/tenant"] });
      if (okMsg) toast({ title: okMsg });
      return d;
    }).catch((e: Error) => {
      const msg = e.message.replace(/^\d+:\s*/, "");
      let m = msg; try { m = JSON.parse(msg).message ?? msg; } catch { /* plain */ }
      toast({ title: "Couldn't save", description: m, variant: "destructive" });
      throw e;
    });

  const save = useMutation({
    mutationFn: () => call("PUT", "/api/coach/app", {
      ...form, shortName: form.shortName || null, tagline: form.tagline || null, logoUrl: form.logoUrl || null,
      iconUrl: form.iconUrl || null, supportEmail: form.supportEmail || null,
    }, "App saved"),
    onSuccess: () => setDirty(false),
  });

  const a = data?.app ?? null;
  const eligible = !!data?.eligible;
  const lock = !eligible;

  if (isLoading) return <div style={{ padding: 24, color: C.t3 }}>Loading…</div>;
  if (error || !data) {
    return (
      <div style={{ padding: 24, maxWidth: 520 }} data-testid="state-white-label-error">
        <div style={{ fontSize: 18, fontWeight: 600, color: C.t1 }}>Your app settings didn't load</div>
        <div style={{ fontSize: 14, color: C.t2, lineHeight: 1.55, marginTop: 8 }}>
          {(error as Error | null)?.message?.replace(/^\d+:\s*/, "") || "Something went wrong."} Finish coach setup first if you haven't, then try again.
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button onClick={() => refetch()} style={{ padding: "10px 16px", borderRadius: 10, border: "none", background: C.volt, color: "var(--on-volt)", fontWeight: 600, cursor: "pointer" }}>Try again</button>
          <a href="/coach/onboarding" style={{ padding: "10px 16px", borderRadius: 10, border: `1px solid ${C.seam}`, color: C.t1, textDecoration: "none" }}>Coach setup</a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: C.ink, color: C.t1, fontFamily: "var(--font-sans)" }} data-testid="page-coach-white-label">
      <div className="max-w-5xl mx-auto" style={{ padding: "20px 16px 120px", display: "grid", gap: 18 }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: C.t3 }}>White label</div>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: 30, fontWeight: 700, margin: "4px 0 0", letterSpacing: "-0.02em" }} data-testid="text-page-title">Your app</h1>
            <div style={{ fontSize: 14, color: C.t2, marginTop: 6, maxWidth: 560, lineHeight: 1.5 }}>
              Your brand, your address, your prices. Athletes get the full coaching app under your name.
            </div>
          </div>
          {a && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Status tone={a.published ? "ok" : "muted"} testId="status-published">{a.published ? "Live" : "Draft"}</Status>
              {a.appUrl && a.published && <a href={a.appUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: C.volt }} data-testid="link-open-app">Open app</a>}
              <Btn testId="button-publish" disabled={lock || (!a.published && !a.appUrl)} kind={a.published ? "ghost" : "solid"}
                onClick={() => call("POST", "/api/coach/app/publish", { published: !a.published }, a.published ? "App unpublished" : "Your app is live")}>
                {a.published ? "Unpublish" : "Publish"}
              </Btn>
            </div>
          )}
        </header>

        {!eligible && (
          <div data-testid="banner-upgrade" style={{ border: `1px solid ${tint(C.volt, 40)}`, background: tint(C.volt, 8), borderRadius: 16, padding: 18, display: "flex", justifyContent: "space-between", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>Included with Pro and Agency</div>
              <div style={{ fontSize: 13, color: C.t2, marginTop: 4, lineHeight: 1.5 }}>
                Upgrade to publish your own branded app, choose its features and sell your own plans. You're on {data.tier.charAt(0).toUpperCase() + data.tier.slice(1)}.
              </div>
            </div>
            <Link href="/coach/billing"><span style={{ padding: "10px 16px", borderRadius: 10, background: C.volt, color: "var(--on-volt)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>See plans</span></Link>
          </div>
        )}

        {/* Brand + preview */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 18 }}>
          <Section title="Brand" sub="How your app looks and what it's called on athletes' home screens." testId="section-brand">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <Field label="App name"><input style={input} value={form.appName} maxLength={40} disabled={lock} onChange={(e) => set("appName", e.target.value)} data-testid="input-app-name" /></Field>
              <Field label="Home-screen name" hint="Up to 12 characters. Defaults to the first word of your app name.">
                <input style={input} value={form.shortName} maxLength={12} disabled={lock} onChange={(e) => set("shortName", e.target.value)} data-testid="input-short-name" />
              </Field>
            </div>
            <Field label="Tagline" hint="Shown on your app's sign-up page.">
              <input style={input} value={form.tagline} maxLength={80} disabled={lock} onChange={(e) => set("tagline", e.target.value)} data-testid="input-tagline" />
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <Field label="Logo" hint="PNG or JPG. Shown in the header and menu.">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {form.logoUrl ? <img src={form.logoUrl} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: "cover", border: `1px solid ${C.seam}` }} data-testid="img-logo" /> : null}
                  <input type="file" accept="image/*" disabled={lock} data-testid="input-logo-file"
                    onChange={async (e) => { const f = e.target.files?.[0]; if (f) set("logoUrl", await fileToDataUrl(f)); }} style={{ fontSize: 12, color: C.t3 }} />
                </div>
              </Field>
              <Field label="App icon (optional)" hint="Square image for home screens. Uses your logo if empty.">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {form.iconUrl ? <img src={form.iconUrl} alt="" style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover" }} /> : null}
                  <input type="file" accept="image/*" disabled={lock} data-testid="input-icon-file"
                    onChange={async (e) => { const f = e.target.files?.[0]; if (f) set("iconUrl", await fileToDataUrl(f)); }} style={{ fontSize: 12, color: C.t3 }} />
                </div>
              </Field>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <Field label="Brand colour" hint="Adjusted automatically where needed so text and buttons stay readable.">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="color" value={isHexColor(form.brandColorHex) ? form.brandColorHex : "#3C6FA8"} disabled={lock}
                    onChange={(e) => set("brandColorHex", e.target.value.toUpperCase())} style={{ width: 44, height: 40, border: "none", background: "none", padding: 0 }} data-testid="input-brand-color" />
                  <input style={{ ...input, fontFamily: "var(--font-data)" }} value={form.brandColorHex} disabled={lock} maxLength={7}
                    onChange={(e) => set("brandColorHex", e.target.value)} data-testid="input-brand-hex" />
                </div>
              </Field>
              <Field label="Support email" hint="Shown to athletes on your sign-up page.">
                <input style={input} type="email" value={form.supportEmail} disabled={lock} onChange={(e) => set("supportEmail", e.target.value)} data-testid="input-support-email" />
              </Field>
            </div>
            <Field label="Look">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                {SKINS.map((s) => {
                  const on = form.skin === s.id;
                  return (
                    <button key={s.id} type="button" disabled={lock} onClick={() => set("skin", s.id as WlSkin)} data-testid={`button-skin-${s.id}`} style={{
                      textAlign: "left", padding: 12, borderRadius: 12, cursor: lock ? "default" : "pointer",
                      border: `1.5px solid ${on ? C.volt : C.seam}`, background: s.preview.bg, color: s.palette.light.t1,
                    }}>
                      <div style={{ fontSize: 13, fontWeight: 600, fontFamily: s.fonts.display }}>{s.label}</div>
                      <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4, lineHeight: 1.4 }}>{s.description}</div>
                    </button>
                  );
                })}
              </div>
            </Field>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Hide "Powered by Aithōs"</div>
                <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>{data.canRemoveCredit ? "A small credit in the menu and footer." : "Included with the Agency plan."}</div>
              </div>
              <Toggle on={form.hidePoweredBy} disabled={lock || !data.canRemoveCredit} onChange={(v) => set("hidePoweredBy", v)} testId="toggle-hide-credit" />
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center", paddingTop: 6 }} data-testid="panel-preview">
              <PhonePreview name={form.appName} logo={form.logoUrl || null} color={form.brandColorHex} skin={form.skin} features={form.features} mode="light" />
              <PhonePreview name={form.appName} logo={form.logoUrl || null} color={form.brandColorHex} skin={form.skin} features={form.features} mode="dark" />
            </div>
          </Section>
        </div>

        <Section title="Features" sub="Choose what's in your app. Today, training, progress, messaging and scheduling are always included." testId="section-features">
          {WL_FEATURE_KEYS.map((k: WlFeature) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{WL_FEATURES[k].label}</div>
                <div style={{ fontSize: 12, color: C.t3, marginTop: 2, lineHeight: 1.45 }}>{WL_FEATURES[k].description}</div>
              </div>
              <Toggle on={!!form.features[k]} disabled={lock} onChange={(v) => set("features", { ...form.features, [k]: v })} testId={`toggle-feature-${k}`} />
            </div>
          ))}
        </Section>

        <div style={{ position: "sticky", bottom: 84, zIndex: 5, display: dirty ? "flex" : "none", justifyContent: "flex-end" }}>
          <Btn testId="button-save-app" disabled={lock || save.isPending} onClick={() => save.mutate()} style={{ boxShadow: "0 6px 24px rgba(0,0,0,0.25)" }}>
            {save.isPending ? "Saving…" : a ? "Save changes" : "Create my app"}
          </Btn>
        </div>

        <Section title="Address" sub="Where athletes open and install your app." testId="section-address">
          {!a ? (
            <div style={{ fontSize: 13, color: C.t3 }}>Save your brand first.</div>
          ) : (
            <>
              <Field label="Free address" hint={data.baseDomain ? undefined : "App addresses aren't set up on this server yet."}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", border: `1px solid ${C.seam}`, borderRadius: 10, background: C.ink, flex: 1, minWidth: 220 }}>
                    <input style={{ ...input, border: "none", background: "transparent" }} value={sub} disabled={lock || !data.baseDomain}
                      onChange={(e) => setSub(e.target.value.toLowerCase())} placeholder="yourname" data-testid="input-subdomain" />
                    <span style={{ fontSize: 13, color: C.t3, paddingRight: 12, whiteSpace: "nowrap" }}>.{data.baseDomain ?? "…"}</span>
                  </div>
                  <Btn kind="ghost" disabled={lock || !sub || sub === a.subdomain || !data.baseDomain} testId="button-claim-subdomain"
                    onClick={() => call("POST", "/api/coach/app/subdomain", { subdomain: sub }, "Address saved")}>Save</Btn>
                </div>
              </Field>
              {a.appUrl && <div style={{ fontSize: 13, color: C.t2 }}>Your app: <a href={a.appUrl} target="_blank" rel="noreferrer" style={{ color: C.volt }} data-testid="link-app-url">{a.appUrl.replace(/^https?:\/\//, "")}</a></div>}
              <Field label="Your own domain (optional)" hint={data.cnameTarget ? "Use a subdomain you own, like app.yourbrand.com." : "Custom domains aren't set up on this server yet."}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input style={{ ...input, flex: 1, minWidth: 220 }} value={domain} disabled={lock || !data.cnameTarget} onChange={(e) => setDomain(e.target.value)} placeholder="app.yourbrand.com" data-testid="input-domain" />
                  <Btn kind="ghost" disabled={lock || !domain || domain === a.customDomain || !data.cnameTarget} testId="button-add-domain"
                    onClick={() => call("POST", "/api/coach/app/domain", { domain }, "Domain added")}>Connect</Btn>
                </div>
              </Field>
              {a.customDomain && (
                <div style={{ display: "grid", gap: 10 }} data-testid="panel-domain">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{a.customDomain}</span>
                    <Status tone={a.domainStatus === "verified" ? "ok" : "warn"} testId="status-domain">{a.domainStatus === "verified" ? "Connected" : "Waiting for DNS"}</Status>
                  </div>
                  {a.domainStatus !== "verified" && (
                    <>
                      <div style={{ fontSize: 12, color: C.t3 }}>Add these records where you manage your domain's DNS, then check. Changes can take up to an hour.</div>
                      <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                          <thead><tr>{["Type", "Name", "Value"].map((h) => <th key={h} style={{ textAlign: "left", color: C.t3, fontWeight: 600, padding: "6px 8px", borderBottom: `1px solid ${C.seam}` }}>{h}</th>)}</tr></thead>
                          <tbody>
                            {a.domainRecords.map((r) => (
                              <tr key={r.type}>
                                <td style={{ padding: "8px", fontFamily: "var(--font-data)" }}>{r.type}</td>
                                <td style={{ padding: "8px", fontFamily: "var(--font-data)", wordBreak: "break-all" }}>{r.host}</td>
                                <td style={{ padding: "8px", fontFamily: "var(--font-data)", wordBreak: "break-all" }}>{r.value}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {problems.length > 0 && <div style={{ fontSize: 12, color: C.amber }} data-testid="text-domain-problems">{problems.join(". ")}.</div>}
                    </>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    {a.domainStatus !== "verified" && (
                      <Btn kind="ghost" disabled={lock} testId="button-verify-domain" onClick={() =>
                        call("POST", "/api/coach/app/domain/verify").then((d) => {
                          setProblems(d.problems ?? []);
                          toast({ title: d.verified ? "Domain connected" : "Not connected yet", description: d.verified ? undefined : "DNS changes can take a while to appear." });
                        })}>Check DNS</Btn>
                    )}
                    <Btn kind="ghost" testId="button-remove-domain" onClick={() => call("DELETE", "/api/coach/app/domain", undefined, "Domain removed")}>Remove</Btn>
                  </div>
                </div>
              )}
            </>
          )}
        </Section>

        <PaymentsSection data={data} lock={lock} call={call} />

        {a && (subscribers?.length ?? 0) > 0 && (
          <Section title="Subscribers" sub={`${data.stats.activeSubscribers} active`} testId="section-subscribers">
            {subscribers!.map((s) => (
              <div key={s.athleteUserId + s.plan} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, gap: 12 }}>
                <span>{s.name}</span>
                <span style={{ color: C.t3 }}>{s.plan} · {s.status.replace("_", " ")}</span>
              </div>
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

function PaymentsSection({ data, lock, call }: { data: Payload; lock: boolean; call: (m: string, u: string, b?: unknown, ok?: string) => Promise<any> }) {
  const { toast } = useToast();
  const a = data.app;
  const [draft, setDraft] = useState<{ id?: number; name: string; description: string; price: string; interval: PlanInterval; accessLevel: AccessLevel } | null>(null);
  const cents = Math.round(parseFloat(draft?.price || "0") * 100) || 0;
  const fee = useMemo(() => (draft ? feeFor(data.tier, cents, draft.interval) : null), [draft, cents, data.tier]);
  const monthly = (c: number, i: PlanInterval) => (i === "year" ? c / 12 : c);

  const openPayouts = async () => {
    try {
      const r = await apiRequest("POST", "/api/coach/app/connect");
      const d = await r.json();
      if (d.url) window.location.href = d.url;
    } catch (e: any) {
      let m = e.message.replace(/^\d+:\s*/, ""); try { m = JSON.parse(m).message; } catch { /* plain */ }
      toast({ title: "Couldn't open payout setup", description: m, variant: "destructive" });
    }
  };

  return (
    <Section title="Plans & payouts" sub="Set your own prices. Athletes pay you directly; Aithōs keeps a platform fee per athlete." testId="section-payments">
      {!a ? <div style={{ fontSize: 13, color: C.t3 }}>Save your brand first.</div> : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>Payouts</span>
              <Status tone={a.chargesEnabled ? "ok" : a.stripeAccountId ? "warn" : "muted"} testId="status-payouts">
                {a.chargesEnabled ? "Ready" : a.stripeAccountId ? "Setup incomplete" : "Not set up"}
              </Status>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {a.chargesEnabled ? (
                <Btn kind="ghost" testId="button-payout-dashboard" onClick={async () => {
                  const r = await apiRequest("POST", "/api/coach/app/connect/dashboard").then((x) => x.json()).catch(() => null);
                  if (r?.url) window.open(r.url, "_blank");
                }}>Payout dashboard</Btn>
              ) : (
                <Btn testId="button-setup-payouts" disabled={lock || !data.paymentsConfigured} onClick={openPayouts}>
                  {a.stripeAccountId ? "Finish setup" : "Set up payouts"}
                </Btn>
              )}
            </div>
          </div>
          {!data.paymentsConfigured && <div style={{ fontSize: 12, color: C.t3 }}>Payments aren't switched on for this server yet. You can still create plans.</div>}

          {data.plans.length > 0 && (
            <div style={{ display: "grid", gap: 10 }}>
              {data.plans.map((p) => (
                <div key={p.id} data-testid={`row-plan-${p.id}`} style={{ border: `1px solid ${C.seam}`, borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", opacity: p.active ? 1 : 0.55 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{p.name} · {money(p.priceCents)}/{p.interval === "year" ? "yr" : "mo"}</div>
                    <div style={{ fontSize: 12, color: C.t3, marginTop: 3 }}>
                      {ACCESS_LEVELS.find((l) => l.id === p.accessLevel)?.label} access · you keep {money(Math.round(monthly(p.coachCents, p.interval)))}/athlete/mo · fee {p.feePercent}%
                      {!p.active ? " · archived" : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Btn kind="ghost" disabled={lock} testId={`button-edit-plan-${p.id}`} onClick={() => setDraft({ id: p.id, name: p.name, description: p.description ?? "", price: (p.priceCents / 100).toFixed(2), interval: p.interval, accessLevel: p.accessLevel })}>Edit</Btn>
                    <Btn kind="ghost" disabled={lock} testId={`button-archive-plan-${p.id}`} onClick={() => call("PATCH", `/api/coach/app/plans/${p.id}`, { active: !p.active }, p.active ? "Plan archived" : "Plan restored")}>
                      {p.active ? "Archive" : "Restore"}
                    </Btn>
                  </div>
                </div>
              ))}
            </div>
          )}

          {draft ? (
            <div style={{ border: `1px solid ${C.seam}`, borderRadius: 12, padding: 14, display: "grid", gap: 12 }} data-testid="form-plan">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
                <Field label="Plan name"><input style={input} value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} data-testid="input-plan-name" /></Field>
                <Field label="Price (USD)" hint={`Minimum ${money(MIN_PLAN_PRICE_CENTS[draft.interval])} per ${draft.interval}`}>
                  <input style={input} inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value.replace(/[^0-9.]/g, "") })} data-testid="input-plan-price" />
                </Field>
                <Field label="Billing">
                  <select style={input} value={draft.interval} onChange={(e) => setDraft({ ...draft, interval: e.target.value as PlanInterval })} data-testid="select-plan-interval">
                    <option value="month">Monthly</option><option value="year">Yearly</option>
                  </select>
                </Field>
                <Field label="Includes">
                  <select style={input} value={draft.accessLevel} onChange={(e) => setDraft({ ...draft, accessLevel: e.target.value as AccessLevel })} data-testid="select-plan-access">
                    {ACCESS_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Description (optional)"><input style={input} value={draft.description} maxLength={200} onChange={(e) => setDraft({ ...draft, description: e.target.value })} data-testid="input-plan-description" /></Field>
              <div style={{ fontSize: 12, color: C.t3 }}>{ACCESS_LEVELS.find((l) => l.id === draft.accessLevel)?.description}</div>
              {fee && cents > 0 && (
                <div style={{ fontSize: 13, color: C.t2 }} data-testid="text-plan-fee">
                  You keep <b style={{ color: C.t1 }}>{money(fee.coachCents)}</b> per {draft.interval} · Aithōs fee {money(fee.feeCents)} ({fee.feePercent}%) · card processing fees come out of your share.
                </div>
              )}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <Btn kind="ghost" onClick={() => setDraft(null)} testId="button-cancel-plan">Cancel</Btn>
                <Btn testId="button-save-plan" disabled={!draft.name || cents <= 0} onClick={() => {
                  const body = { name: draft.name, description: draft.description || null, priceCents: cents, interval: draft.interval, accessLevel: draft.accessLevel };
                  (draft.id ? call("PATCH", `/api/coach/app/plans/${draft.id}`, body, "Plan updated") : call("POST", "/api/coach/app/plans", body, "Plan added"))
                    .then(() => setDraft(null)).catch(() => {});
                }}>{draft.id ? "Save plan" : "Add plan"}</Btn>
              </div>
              {draft.id && <div style={{ fontSize: 11, color: C.t4 }}>Price changes apply to new subscribers; current subscribers keep their price.</div>}
            </div>
          ) : (
            <div><Btn kind="ghost" disabled={lock} testId="button-new-plan" onClick={() => setDraft({ name: "", description: "", price: "", interval: "month", accessLevel: "pro" })}>Add a plan</Btn></div>
          )}

          {data.stats.activeSubscribers > 0 && (
            <div style={{ fontSize: 13, color: C.t2 }} data-testid="text-take-home">
              {data.stats.activeSubscribers} paying athlete{data.stats.activeSubscribers === 1 ? "" : "s"} · about {money(data.stats.monthlyTakeHomeCents)}/mo to you before card fees
            </div>
          )}
        </>
      )}
    </Section>
  );
}
