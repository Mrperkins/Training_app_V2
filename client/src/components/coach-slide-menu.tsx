import { useEffect, useMemo, useRef } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { C, Ic, Label, tint, type IconName } from "@/lib/volt";

type Item = { label: string; href: string; icon: IconName; color?: string };
type Group = { title: string; items: Item[] };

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
    ],
  },
  {
    title: "Insight",
    items: [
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

  // Coaches with an enrolled affiliate row (created on their first paid
  // referral) get an "Affiliate Program" entry in their Account section.
  // Gated by the launch flag so the link stays hidden until the
  // program is live in production.
  const affQuery = useQuery<{ notEnrolled?: boolean; affiliate?: { id: number } | null }>({
    queryKey: ["/api/affiliate/me"],
    enabled: open,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const flagQuery = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/affiliate/feature-flag"],
    enabled: open,
    staleTime: 60 * 1000,
  });
  const showAffiliate =
    flagQuery.data?.enabled === true &&
    !!affQuery.data &&
    !affQuery.data.notEnrolled &&
    !!affQuery.data.affiliate;

  const renderedGroups = useMemo<Group[]>(() => {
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
              <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 16, fontWeight: 700, letterSpacing: 3, color: C.t1 }}>VOLT</span>
              <span style={{ color: C.t4, fontSize: 8, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", marginTop: 2 }}>Coach</span>
            </div>
          </div>
          <button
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
                  const active = item.href === "/coach"
                    ? location === "/coach"
                    : location.startsWith(item.href);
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
                      <span style={{ color: active ? C.t1 : C.t2, fontSize: 13, fontWeight: 500, fontFamily: "'DM Sans',sans-serif" }}>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div style={{ padding: "12px 20px", borderTop: `1px solid ${C.seam}` }}>
          <a href="/api/logout" data-testid="coach-menu-link-logout" style={{
            display: "flex", alignItems: "center", gap: 10,
            padding: "10px 8px", borderRadius: 6, textDecoration: "none",
          }}>
            <Ic n="logout" sz={13} col={C.t4} />
            <span style={{ color: C.t3, fontSize: 13, fontWeight: 500, fontFamily: "'DM Sans',sans-serif" }}>Sign out</span>
          </a>
        </div>
      </div>
    </div>
  );
}
