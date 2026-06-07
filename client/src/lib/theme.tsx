import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { SKIN_MAP, type SkinId } from "@/lib/skins";

// Aithos.Fit is a dark-only experience. The provider exists for backward compatibility
// with code that still calls useTheme()/toggleTheme() — both are now no-ops.
type Theme = "dark";

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
}>({ theme: "dark", toggleTheme: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("dark");
    try {
      localStorage.setItem("theme", "dark");
    } catch {}
  }, []);

  return (
    <ThemeContext.Provider value={{ theme: "dark", toggleTheme: () => {} }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

// ── Skin system ───────────────────────────────────────────────────────────────

interface SkinContextValue {
  skin: SkinId;
  setSkin: (id: SkinId) => void;
}

const SkinContext = createContext<SkinContextValue>({ skin: "volt", setSkin: () => {} });

export function applySkin(id: SkinId) {
  const def = SKIN_MAP[id] ?? SKIN_MAP["volt"];
  const root = document.documentElement;

  root.dataset.skin = id;

  if (def.mode === "light") {
    root.classList.remove("dark");
  } else {
    root.classList.add("dark");
  }

  for (const [prop, val] of Object.entries(def.vars)) {
    root.style.setProperty(prop, val);
  }
}

export function SkinProvider({ children }: { children: ReactNode }) {
  const { data: prefs } = useQuery<{ skinPreference?: SkinId }>({
    queryKey: ["/api/me/preferences"],
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: async (skinId: SkinId) => {
      await apiRequest("PATCH", "/api/me/preferences", { skinPreference: skinId });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/me/preferences"] }),
  });

  const skin: SkinId = prefs?.skinPreference ?? "volt";

  useEffect(() => {
    applySkin(skin);
  }, [skin]);

  const setSkin = (id: SkinId) => {
    applySkin(id);
    mutation.mutate(id);
  };

  return (
    <SkinContext.Provider value={{ skin, setSkin }}>
      {children}
    </SkinContext.Provider>
  );
}

export function useSkin() {
  return useContext(SkinContext);
}
