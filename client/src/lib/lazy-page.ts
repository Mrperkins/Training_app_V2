import { lazy, type ComponentType } from "react";

const RELOADED = "aithos_reloaded_for_update";

/**
 * A page loaded when it is first opened. After a new version ships, a tab that
 * was already open asks for files that no longer exist; it reloads once to
 * pick up the new version instead of showing an error.
 */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const page = await load();
      try { sessionStorage.removeItem(RELOADED); } catch { /* optional */ }
      return page;
    } catch (e) {
      let tried = true;
      try { tried = !!sessionStorage.getItem(RELOADED); sessionStorage.setItem(RELOADED, "1"); } catch { /* optional */ }
      if (tried || !navigator.onLine) throw e;
      window.location.reload();
      return new Promise<never>(() => {});
    }
  });
}
