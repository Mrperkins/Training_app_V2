// White-label tenant on the client: which coach's app this is (by host, or
// the signed-in athlete's coach), and what it looks like and includes.
// Server: server/white-label.ts. Rules: shared/white-label.ts.
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { isPathEnabled, type TenantConfig, type WlFeature } from "@shared/white-label";

declare global {
  interface Window { __AITHOS_TENANT__?: TenantConfig | null }
}

interface TenantContextValue {
  tenant: TenantConfig | null;
  /** True while the first lookup is in flight (no preloaded config). */
  loading: boolean;
  /** Brand name to show where the app names itself. */
  appName: string;
  isEnabled: (path: string) => boolean;
  hasFeature: (f: WlFeature) => boolean;
  /** Served from the coach's own subdomain/domain (vs. their athlete on Aithōs). */
  onCoachHost: boolean;
}

const TenantContext = createContext<TenantContextValue>({
  tenant: null, loading: false, appName: "Aithōs", isEnabled: () => true, hasFeature: () => true, onCoachHost: false,
});

export const TENANT_QUERY_KEY = ["/api/tenant"] as const;

function setHeadLink(rel: string, href: string) {
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) { el = document.createElement("link"); el.rel = rel; document.head.appendChild(el); }
  if (el.href !== href) el.href = href;
}
function setMeta(name: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!el) { el = document.createElement("meta"); el.name = name; document.head.appendChild(el); }
  el.content = content;
}

export function TenantProvider({ children }: { children: ReactNode }) {
  const preloaded = typeof window !== "undefined" ? window.__AITHOS_TENANT__ : undefined;
  const { data, isLoading } = useQuery<TenantConfig | null>({
    queryKey: TENANT_QUERY_KEY,
    staleTime: 5 * 60_000,
    initialData: preloaded ?? undefined,
    queryFn: async () => {
      const r = await fetch("/api/tenant", { credentials: "include" });
      return r.ok ? r.json() : null;
    },
  });
  const tenant = data ?? null;
  setBrandForModules(tenant);

  // Title and icons. Only on the coach's own host: on Aithōs itself the
  // athlete is still inside the Aithōs app, just themed for their coach.
  useEffect(() => {
    if (!tenant || tenant.source !== "host") return;
    document.title = tenant.appName;
    const icon = tenant.iconUrl || tenant.logoUrl || `/api/tenant/icon.svg?c=${encodeURIComponent(tenant.coachUserId)}`;
    setHeadLink("icon", icon);
    setHeadLink("apple-touch-icon", icon);
    setMeta("apple-mobile-web-app-title", tenant.shortName);
    if (tenant.brandColorHex) setMeta("theme-color", tenant.brandColorHex);
  }, [tenant]);

  const value = useMemo<TenantContextValue>(() => ({
    tenant,
    loading: isLoading && !preloaded,
    appName: tenant?.appName ?? "Aithōs",
    isEnabled: (path: string) => isPathEnabled(path, tenant?.features),
    hasFeature: (f: WlFeature) => (tenant ? tenant.features[f] : true),
    onCoachHost: tenant?.source === "host",
  }), [tenant, isLoading, preloaded]);

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  return useContext(TenantContext);
}

/** Small credit shown in white-label apps unless the coach's plan removes it. */
export function PoweredBy({ style }: { style?: React.CSSProperties }) {
  const { tenant } = useTenant();
  if (!tenant?.poweredBy) return null;
  return (
    <div data-testid="text-powered-by" style={{ fontSize: 10, letterSpacing: "0.06em", color: "var(--t4)", textAlign: "center", ...style }}>
      Powered by Aithōs
    </div>
  );
}

/** Bottom-tab visibility: Recovery and Nutrition tabs follow the coach's feature switches. */
export function useTabVisible(): (tabId: string) => boolean {
  const { hasFeature } = useTenant();
  return (tabId: string) => {
    if (tabId === "recovery" || tabId === "nav-recovery") return hasFeature("recovery");
    if (tabId === "nutrition" || tabId === "nav-nutrition") return hasFeature("nutrition");
    return true;
  };
}

// Module-level brand for places outside React render (share images, share
// text, toasts). Kept in sync by TenantProvider.
let currentBrand: { name: string; poweredBy: boolean } = { name: "Aithōs", poweredBy: false };
export function brandName(): string { return currentBrand.name; }
/** "Powered by Aithōs" for share images: on Aithōs itself, or in a coach app that shows the credit. */
export function poweredByLine(): string {
  return currentBrand.name === "Aithōs" || currentBrand.poweredBy ? "Powered by Aithōs" : "";
}
export function setBrandForModules(t: TenantConfig | null): void {
  currentBrand = t ? { name: t.appName, poweredBy: t.poweredBy } : { name: "Aithōs", poweredBy: false };
}
