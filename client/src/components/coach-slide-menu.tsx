import { useEffect, useMemo, useRef } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { C, Ic, Label, tint, type IconName } from "@/lib/volt";
import { switchPortal } from "@/lib/portal";

type Item = { label: string; href: string; icon: IconName; color?: string };
type Group = { title: string; items: Item[] };

// "Enter Athlete Portal" — flips the account to the athlete side. The server
// routes to the athlete dashboard if onboarding is done, otherwise to athlete
// onboarding. Shared by the mobile slide menu and the desktop sidebar.
function EnterAthletePortalButton() {
  return (
    <button
      data-testid="button-enter-athlete-portal"
      onClick={() => { switchPortal("athlete").catch(() => {}); }}
      style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%",
        padding: "11px 10px", borderRadius: 8, marginBottom: 8,
        background: tint(C.volt, 10), border: `1px solid ${tint(C.volt, 28)}`,
        cursor: "pointer",
      }}
    >
      <div style={{
        width: 26, height: 26, borderRadius: 6,
        background: tint(C.volt, 14), border: `1px solid ${tint(C.volt, 30)}`,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <Ic n="arrow" sz={13} col={C.volt} />
      </div>
      <span style={{ color: C.volt, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)" }}>
        Enter Athlete Portal
      </span>
    </button>
  );
}

const COACH_GROUPS: Group[] = [
  {
    title: "Workspace",
    items: [
      { label: "Command Center", href: "/coach", icon: "bolt", color: C.volt },
      { label: "Roster", href: "/coach/roster", icon: "person", color: C.t2 },
      { label: "Schedule", href: "/coach/schedule", icon: "calendar", color: C.sapphire },
      { label: "Triage", href: "/coach/triage", icon: "activity", color: C.crimson },
      { label: "Approvals", href: "/coach/approvals", icon: "check", color: C.emerald },
      { label: "Broadcast", href: "/coach/broadcast", icon: "fire", color: C.orchid },
      { label: "Form Audits", href: "/coach/form-audit", icon: "ruler", color: C.sapphire },
      { label: "Groups", href: "/coach/groups", icon: "person", color: C.emerald },
    ],
  },
  {
    title: "Insight",
    items: [
      { label: "Your App", href: "/coach/white-label", icon: "bolt", color: C.volt },
      { label: "Revenue", href: "/coach/revenue", icon: "trend", color: C.volt },
      { label: "AI Usage", href: "/coach/ai-usage", icon: "cpu", color: C.sapphire },
      { label: "Migration", href: "/coach/migration", icon: "refresh", color: C.t2 },
    ],
  },
  {
    title: "Library",
    items: [
      { label: "Exercise Tags", href: "/coach/exercise-tags", icon: "ruler", color: C.emerald },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Profile", href: "/coach/profile", icon: "person", color: C.t2 },
      { label: "Settings", href: "/coach/settings", icon: "cpu", color: C.t2 },
      { label: "Billing", href: "/coach/billing", icon: "drop", color: C.amber },
    ],
  },
];

// "Affiliate Program" is open enrollment — every coach gets their referral
// code on first dashboard visit. The menu entry only depends on the launch
// flag so the link stays hidden until the program is live in production.
// Shared by the mobile slide menu and the desktop sidebar.
export function useCoachMenuGroups(enabled: boolean = true): Group[] {
  const flagQuery = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/affiliate/feature-flag"],
    enabled,
    staleTime: 60 * 1000,
  });
  const showAffiliate = flagQuery.data?.enabled === true;

  return useMemo<Group[]>(() => {
    if (!showAffiliate) return COACH_GROUPS;
    return COACH_GROUPS.map(g =>
      g.title === "Account"
        ? {
            ...g,
            items: g.items.some(i => i.href === "/affiliate")
              ? g.items
              : [...g.items, { label: "Affiliate Program", href: "/affiliate", icon: "trophy" as IconName, color: C.volt }],
          }
        : g,
    );
  }, [showAffiliate]);
}

function isItemActive(location: string, href: string): boolean {
  return href === "/coach" ? location === "/coach" : location.startsWith(href);
}

/**
 * Persistent desktop sidebar (lg and up). Same groups/items as the mobile
 * slide menu; the shell hides the bottom nav and hamburger at lg so this
 * is the sole navigation surface on wide screens.
 */
export function CoachDesktopSidebar() {
  const [location, setLocation] = useLocation();
  const renderedGroups = useCoachMenuGroups(true);

  return (
    <aside
      data-testid="coach-desktop-sidebar"
      className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen"
      style={{ background: C.ink2, borderRight: `1px solid ${C.seam}` }}
    >
      <div style={{ padding: "18px 20px", borderBottom: `1px solid ${C.seam}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 28, height: 28, borderRadius: 7, background: C.volt, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ic n="bolt" sz={14} col="#000" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 700, letterSpacing: 3, color: C.t1 }}>Aithōs</span>
            <span style={{ color: C.t4, fontSize: 8, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", marginTop: 2 }}>Coach</span>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "12px 0" }}>
        {renderedGroups.map(group => (
          <div key={group.title} style={{ padding: "8px 16px 12px" }}>
            <Label color={C.t5} style={{ marginBottom: 8 }}>{group.title}</Label>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {group.items.map(item => {
                const active = isItemActive(location, item.href);
                return (
                  <button
                    key={item.href}
                    data-testid={`coach-sidebar-link-${item.href.replace(/\//g, "-")}`}
                    onClick={() => setLocation(item.href)}
                    style={{
                      display: "flex", alignItems: "center", gap: 12,
                      padding: "9px 8px", borderRadius: 6,
                      background: active ? tint(C.volt, 6) : "none",
                      border: "none", textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{
                      width: 26, height: 26, borderRadius: 6,
                      background: tint(item.color || C.t4, 8),
                      border: `1px solid ${tint(item.color || C.seam, 16)}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <Ic n={item.icon} sz={12} col={item.color || C.t3} />
                    </div>
                    <span style={{ color: active ? C.t1 : C.t2, fontSize: 13, fontWeight: 500, fontFamily: "var(--font-sans)" }}>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div style={{ padding: "12px 16px", borderTop: `1px solid ${C.seam}` }}>
        <EnterAthletePortalButton />
        <a href="/api/logout" data-testid="coach-sidebar-link-logout" style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "9px 8px", borderRadius: 6, textDecoration: "none",
        }}>
          <Ic n="logout" sz={13} col={C.t4} />
          <span style={{ color: C.t3, fontSize: 13, fontWeight: 500, fontFamily: "var(--font-sans)" }}>Sign out</span>
        </a>
      </div>
    </aside>
  );
}

export function CoachSlideMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  const initialLocation = useRef(location);
  useEffect(() => {
    if (open && location !== initialLocation.current) onClose();
    initialLocation.current = location;
  }, [location, open, onClose]);

  const renderedGroups = useCoachMenuGroups(open);

  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 700, display: "flex" }}>
      <div
        onClick={onClose}
        data-testid="coach-menu-backdrop"
        style={{
          position: "absolute", inset: 0,
          background: "rgba(0,0,0,0.85)",
          backdropFilter: "blur(12px)",
          animation: "fadeIn 0.2s ease",
        }}
      />
      <div style={{
        position: "relative",
        width: "min(280px, 80vw)",
        background: C.ink2,
        borderRight: `1px solid ${C.seam}`,
        height: "100%",
        display: "flex", flexDirection: "column",
        animation: "slideInLeft 0.28s cubic-bezier(.4,0,.2,1)",
      }}>
        <div style={{ padding: "16px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${C.seam}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 28, height: 28, borderRadius: 7, background: C.volt, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Ic n="bolt" sz={14} col="#000" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
              <span style={{ fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 700, letterSpacing: 3, color: C.t1 }}>Aithōs</span>
              <span style={{ color: C.t4, fontSize: 8, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", marginTop: 2 }}>Coach</span>
            </div>
          </div>
          <button aria-label="Close menu"
            data-testid="button-coach-menu-close"
            onClick={onClose}
            style={{ background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%", width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <Ic n="close" sz={11} col={C.t3} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 0" }}>
          {renderedGroups.map(group => (
            <div key={group.title} style={{ padding: "10px 20px 14px" }}>
              <Label color={C.t5} style={{ marginBottom: 10 }}>{group.title}</Label>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {group.items.map(item => {
                  const active = isItemActive(location, item.href);
                  return (
                    <button
                      key={item.href}
                      data-testid={`coach-menu-link-${item.href.replace(/\//g, "-")}`}
                      onClick={() => { setLocation(item.href); onClose(); }}
                      style={{
                        display: "flex", alignItems: "center", gap: 12,
                        padding: "10px 8px", borderRadius: 6,
                        background: active ? tint(C.volt, 6) : "none",
                        border: "none", textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{
                        width: 26, height: 26, borderRadius: 6,
                        background: tint(item.color || C.t4, 8),
                        border: `1px solid ${tint(item.color || C.seam, 16)}`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <Ic n={item.icon} sz={12} col={item.color || C.t3} />
                      </div>
                      <span style={{ color: active ? C.t1 : C.t2, fontSize: 13, fontWeight: 500, fontFamily: "var(--font-sans)" }}>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div style={{ padding: "12px 20px", borderTop: `1px solid ${C.seam}` }}>
          <EnterAthletePortalButton />
          <a href="/api/logout" data-testid="coach-menu-link-logout" style={{
            display: "flex", alignItems: "center", gap: 10,
            padding: "10px 8px", borderRadius: 6, textDecoration: "none",
          }}>
            <Ic n="logout" sz={13} col={C.t4} />
            <span style={{ color: C.t3, fontSize: 13, fontWeight: 500, fontFamily: "var(--font-sans)" }}>Sign out</span>
          </a>
        </div>
      </div>
    </div>
  );
}
