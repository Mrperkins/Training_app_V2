import { createContext, useContext, useEffect, useRef, ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";

export interface CoachBranding {
  businessName: string | null;
  slug: string | null;
  bio: string | null;
  tagline: string | null;
  logoUrl: string | null;
  brandColorHex: string | null;
  heroImageUrl: string | null;
}

interface BrandingContextValue {
  branding: CoachBranding | null;
  isLoading: boolean;
}

const BrandingContext = createContext<BrandingContextValue>({ branding: null, isLoading: false });

function hexToHsl(hex: string): string | null {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function applyBrandColor(hex: string | null) {
  const root = document.documentElement;
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    root.style.removeProperty("--primary");
    root.style.removeProperty("--primary-foreground");
    return;
  }
  const hsl = hexToHsl(hex);
  if (hsl) {
    root.style.setProperty("--primary", hsl);
    const [, , l] = hsl.split(" ");
    const lightness = parseFloat(l);
    root.style.setProperty("--primary-foreground", lightness > 50 ? "220 20% 5%" : "0 0% 100%");
  }
}

export const PENDING_COACH_SLUG_KEY = "volt_pending_coach_slug";

export const BRANDING_QUERY_KEY = ["/api/coach/branding"] as const;

export function BrandingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const hasDoneSlugJoin = useRef(false);
  const qc = useQueryClient();

  const { data: branding, isLoading } = useQuery<CoachBranding | null>({
    queryKey: BRANDING_QUERY_KEY,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch("/api/coach/branding", { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
  });

  const joinMutation = useMutation({
    mutationFn: async (slug: string) => {
      const res = await apiRequest("POST", `/api/c/${slug}/join`);
      return res.json() as Promise<{ alreadyJoined?: boolean }>;
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: BRANDING_QUERY_KEY });
    },
  });

  useEffect(() => {
    if (!user || hasDoneSlugJoin.current) return;
    const pendingSlug = sessionStorage.getItem(PENDING_COACH_SLUG_KEY);
    if (!pendingSlug) return;
    hasDoneSlugJoin.current = true;
    sessionStorage.removeItem(PENDING_COACH_SLUG_KEY);
    joinMutation.mutate(pendingSlug);
  }, [user]);

  // Colour theming for a coach's athletes now comes from their white-label
  // app (lib/tenant.tsx + lib/skins.ts), which keeps every skin readable.

  return (
    <BrandingContext.Provider value={{ branding: branding ?? null, isLoading }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  return useContext(BrandingContext);
}

export { applyBrandColor };
