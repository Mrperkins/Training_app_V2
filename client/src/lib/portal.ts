import { apiRequest } from "@/lib/queryClient";

export type PortalTarget = "coach" | "athlete";

/**
 * Switch the signed-in account between the athlete and coach portals.
 *
 * The server (`POST /api/me/portal`) flips the stored role and returns the
 * correct landing path — the target side's dashboard when it's already set up,
 * otherwise that side's onboarding. We navigate with a full page load so the
 * top-level shell in App.tsx re-reads the new role from `/api/me/role` cleanly
 * instead of racing the React Query cache and the shell mount effects.
 */
export async function switchPortal(target: PortalTarget): Promise<void> {
  const res = await apiRequest("POST", "/api/me/portal", { target });
  const data = (await res.json().catch(() => ({}))) as { redirect?: string };
  window.location.href = data.redirect || (target === "coach" ? "/coach" : "/");
}
