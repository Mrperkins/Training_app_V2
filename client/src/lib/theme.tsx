import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { SKIN_MAP, buildSkinVars, resolveSkinId, setBrandColor, type SkinId, type SkinMode } from "@/lib/skins";
import { useTenant } from "@/lib/tenant";

// Legacy shim — code that still calls useTheme()/toggleTheme() gets no-ops.
type Theme = "dark";

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
}>({ theme: "dark", toggleTheme: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeContext.Provider value={{ theme: "dark", toggleTheme: () => {} }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

// ─── Skin (design direction) system ──────────────────────────────────────────

interface SkinContextValue {
  skin: SkinId;
  mode: SkinMode;
  setSkin: (id: SkinId) => void;
  setMode: (mode: SkinMode | "system") => void;
}

const SkinContext = createContext<SkinContextValue>({
  skin: "signature",
  mode: "light",
  setSkin: () => {},
  setMode: () => {},
});

export function applySkin(id: SkinId, mode?: SkinMode) {
  const def = SKIN_MAP[id] ?? SKIN_MAP.atlas;
  const m: SkinMode = mode ?? def.defaultMode;
  const root = document.documentElement;

  root.dataset.skin = def.id;
  root.dataset.mode = m;
  root.style.colorScheme = m;
  root.classList.toggle("dark", m === "dark");

  for (const [prop, val] of Object.entries(buildSkinVars(def, m))) {
    root.style.setProperty(prop, val);
  }
}

function resolveMode(themePreference: string | undefined, skinId: SkinId): SkinMode {
  if (themePreference === "light") return "light";
  if (themePreference === "dark") return "dark";
  // "system"/unset → the direction's designed default
  return (SKIN_MAP[skinId] ?? SKIN_MAP.atlas).defaultMode;
}

export function SkinProvider({ children }: { children: ReactNode }) {
  const { data: prefs } = useQuery<{ skinPreference?: SkinId; themePreference?: string }>({
    queryKey: ["/api/me/preferences"],
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: async (patch: Record<string, string>) => {
      await apiRequest("PATCH", "/api/me/preferences", patch);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/me/preferences"] }),
  });

  // A white-label coach can set their app's look; the athlete keeps light/dark.
  const { tenant } = useTenant();
  const skin = resolveSkinId(tenant?.skin ?? prefs?.skinPreference);
  const mode = resolveMode(prefs?.themePreference, skin);
  const brand = tenant?.brandColorHex ?? null;

  useEffect(() => {
    setBrandColor(brand);
    applySkin(skin, mode);
  }, [skin, mode, brand]);

  const setSkin = (id: SkinId) => {
    const resolved = resolveSkinId(id);
    applySkin(resolved, resolveMode(prefs?.themePreference, resolved));
    mutation.mutate({ skinPreference: resolved });
  };

  const setMode = (m: SkinMode | "system") => {
    applySkin(skin, m === "system" ? undefined : m);
    mutation.mutate({ themePreference: m });
  };

  return (
    <SkinContext.Provider value={{ skin, mode, setSkin, setMode }}>
      {children}
    </SkinContext.Provider>
  );
}

export function useSkin() {
  return useContext(SkinContext);
}
