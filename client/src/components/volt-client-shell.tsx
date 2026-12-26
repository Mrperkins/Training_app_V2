import { useCapabilities, AI_ONLY_PATHS } from "@/lib/capabilities";
import { WEARABLES_ENABLED } from "@shared/features";
import { useTenant, PoweredBy } from "@/lib/tenant";
import { useEffect, useMemo, useRef } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { C, Ic, Label, tint } from "@/lib/volt";
import { switchPortal } from "@/lib/portal";

export type NavItem = { label: string; href: string; icon: string; color?: string };
export type NavGroup = { title: string; items: NavItem[] };

// Trimmed side-menu for affiliate-only accounts (no fitness app access).
// They land on /affiliate after sign-up/login and only need the surfaces
// that are useful to a non-athlete partner: their dashboard, their
// profile, and a way to sign out. (Logout is rendered as a footer item
// inside VoltSlideMenu itself, not as a nav entry.)
export const AFFILIATE_NAV_GROUPS: NavGroup[] = [
  {
    title: "Earn",
    items: [
      { label: "Affiliate Dashboard", href: "/affiliate", icon: "trophy", color: C.volt },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Profile", href: "/profile", icon: "person" },
    ],
  },
];

// Launch menu: the screens an athlete uses every week. Specialist and
// pathway screens stay reachable from where they're relevant (Today, Train,
// Progress, a pathway's own cards) instead of all living here. The coach
// group appears only for athletes who have a coach (see VoltSlideMenu).
export const ATHLETE_NAV_GROUPS: NavGroup[] = [
  {
    title: "Train",
    items: [
      { label: "Today's Workout", href: "/workout", icon: "bolt", color: C.volt },
      { label: "Programs", href: "/programs", icon: "trophy" },
      { label: "AI Program Builder", href: "/ai-program", icon: "cpu" },
      { label: "Video Form Check", href: "/video-coach", icon: "person" },
      { label: "Import Program", href: "/import-program", icon: "plus" },
      { label: "Cardio", href: "/cardio", icon: "heart" },
      { label: "Exercise Library", href: "/exercises", icon: "person" },
      { label: "Competition Peaking", href: "/competition-peak", icon: "trophy" },
    ],
  },
  {
    title: "Community",
    items: [
      { label: "Discover", href: "/discover", icon: "trophy", color: C.volt },
      { label: "Battle buddies", href: "/buddies", icon: "person" },
    ],
  },
  {
    title: "Progress",
    items: [
      { label: "Body Comp", href: "/body", icon: "ruler" },
      { label: "Goals", href: "/goals", icon: "check" },
      { label: "Report Card", href: "/report-card", icon: "check" },
      { label: "Recomp Quest", href: "/recomp", icon: "trend" },
      { label: "Achievements", href: "/achievements", icon: "trophy", color: C.volt },
    ],
  },
  {
    title: "Recovery",
    items: [
      { label: "Daily Check-in", href: "/recovery", icon: "heart" },
      { label: "Sleep", href: "/sleep", icon: "activity" },
      { label: "Talk to your team", href: "/aithos-coach", icon: "cpu" },
    ],
  },
  {
    title: "Health",
    items: [
      { label: "Labs", href: "/lab-uploads", icon: "activity" },
      { label: "Mental Check-in", href: "/mental-performance", icon: "heart" },
      { label: "Pelvic Floor", href: "/pelvic-floor", icon: "heart" },
      { label: "Clean Sport", href: "/clean-sport", icon: "check" },
    ],
  },
  {
    title: "Coach",
    items: [
      { label: "Messages", href: "/messages", icon: "pencil" },
      { label: "Schedule", href: "/schedule", icon: "calendar" },
      { label: "My Sessions", href: "/sessions", icon: "pencil" },
      { label: "Form Audit", href: "/form-audit", icon: "check" },
      { label: "Coach Feedback", href: "/coach-feedback", icon: "pencil" },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Profile", href: "/profile", icon: "person" },
      ...(WEARABLES_ENABLED ? [{ label: "Connections", href: "/connections", icon: "refresh" }] : []),
      { label: "Creator studio", href: "/studio", icon: "bolt" },
      { label: "Settings", href: "/settings", icon: "pencil" },
      { label: "Plans", href: "/pricing", icon: "bolt" },
    ],
  },
];

export function VoltSlideMenu({
  open,
  onClose,
  groups = ATHLETE_NAV_GROUPS,
  affiliateOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  groups?: NavGroup[];
  affiliateOnly?: boolean;
}) {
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

  // Surface "Affiliate Program" in the Account section whenever the
  // program is launched. Enrollment is now open — every signed-in user
  // gets their referral code on first dashboard visit — so we only need
  // to gate on the launch flag, not on a pre-existing affiliate row.
  const flagQuery = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/affiliate/feature-flag"],
    enabled: open,
    staleTime: 60 * 1000,
  });
  const { tenant, isEnabled, onCoachHost } = useTenant();
  // In a coach's app: no affiliate program, no other coaches, and only the
  // features the coach switched on. "Pricing" becomes their plans.
  const showAffiliate = flagQuery.data?.enabled === true && !tenant;
  const tenantGroups = useMemo<NavGroup[]>(() => {
    if (!tenant) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items
          .filter((i) => isEnabled(i.href) && !["/coaches", "/affiliate", "/with", "/discover", "/studio"].includes(i.href))
          .map((i) => (i.href === "/pricing" ? { ...i, label: tenant.sellsPlans ? "Plans" : "Membership" } : i)),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, tenant, isEnabled]);

  // Coach screens only make sense with a coach; "Find a Coach" only when
  // the directory has someone in it; AI screens only with a model key.
  const isAthleteMenu = groups === ATHLETE_NAV_GROUPS;
  const caps = useCapabilities();
  const { data: myCoach, isFetched: coachFetched } = useQuery<unknown | null>({
    queryKey: ["/api/me/coach"], enabled: open && isAthleteMenu, staleTime: 5 * 60_000,
  });
  const { data: directory } = useQuery<unknown[]>({
    queryKey: ["/api/coaches", "menu"],
    queryFn: async () => { const r = await fetch("/api/coaches", { credentials: "include" }); return r.ok ? r.json() : []; },
    enabled: open && isAthleteMenu && !tenant && coachFetched && !myCoach, staleTime: 5 * 60_000,
  });
  const { data: market } = useQuery<{ creators: unknown[]; coaches: unknown[] }>({
    queryKey: ["/api/discover"], enabled: open && isAthleteMenu && !tenant, staleTime: 60_000,
  });
  const contextGroups = useMemo<NavGroup[]>(() => {
    if (!isAthleteMenu) return tenantGroups;
    const hasCoach = !!myCoach || !!tenant;
    return tenantGroups
      .filter((g) => g.title !== "Coach" || hasCoach)
      .map((g) => ({
        ...g,
        items: g.items.filter((i) =>
          (caps.ai || !AI_ONLY_PATHS.includes(i.href))
          // Nobody to discover yet: an empty marketplace isn't worth a menu entry.
          && (i.href !== "/discover" || !market || market.creators.length + market.coaches.length > 0)),
      }))
      .filter((g) => g.items.length > 0);
  }, [isAthleteMenu, tenantGroups, myCoach, tenant, caps.ai, directory, market]);

  const renderedGroups = useMemo<NavGroup[]>(() => {
    const groups = contextGroups;
    if (!showAffiliate) return groups;
    // If any group already exposes /affiliate (e.g. the affiliate-only
    // shell, which leads with "Affiliate Dashboard" in its Earn group),
    // there is nothing to auto-inject — adding another entry would just
    // be a duplicate.
    if (groups.some(g => g.items.some(i => i.href === "/affiliate"))) return groups;
    return groups.map(g =>
      g.title === "Account"
        ? {
            ...g,
            items: [...g.items, { label: "Affiliate Program", href: "/affiliate", icon: "trophy", color: C.volt }],
          }
        : g,
    );
  }, [contextGroups, showAffiliate]);

  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 700, display: "flex" }}>
      <div
        onClick={onClose}
        style={{
          position: "absolute", inset: 0,
          background: "rgba(0,0,0,0.85)", backdropFilter: "blur(12px)",
          animation: "fadeIn 0.2s ease",
        }}
      />
      <div
        style={{
          position: "relative",
          width: "min(280px, 80vw)",
          background: C.ink2,
          borderRight: `1px solid ${C.seam}`,
          height: "100%",
          display: "flex", flexDirection: "column",
          animation: "slideInLeft 0.28s cubic-bezier(.4,0,.2,1)",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            display: "flex", justifyContent: "space-between", alignItems: "center",
            borderBottom: `1px solid ${C.seam}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {tenant?.logoUrl ? (
              <img src={tenant.logoUrl} alt="" style={{ width: 28, height: 28, borderRadius: 7, objectFit: "cover" }} />
            ) : (
              <div
                style={{
                  width: 28, height: 28, borderRadius: 7, background: C.volt,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <Ic n="bolt" sz={14} col="var(--on-volt, #000)" />
              </div>
            )}
            <span
              data-testid="text-menu-app-name"
              style={{
                fontFamily: "var(--font-sans)", fontSize: 16, fontWeight: 600,
                letterSpacing: "0.04em", color: C.t1,
              }}
            >{tenant?.appName ?? "Aithōs"}</span>
          </div>
          <button aria-label="Close menu"
            data-testid="button-menu-close"
            onClick={onClose}
            style={{
              background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%",
              width: 28, height: 28,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Ic n="close" sz={11} col={C.t3} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 0" }}>
          {renderedGroups.map(group => (
            <div key={group.title} style={{ padding: "10px 20px 14px" }}>
              <Label color={C.t5} style={{ marginBottom: 10 }}>{group.title}</Label>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {group.items.map(item => (
                  <button
                    key={item.href}
                    data-testid={`menu-link-${item.href.replace(/\//g, "-")}`}
                    onClick={() => { setLocation(item.href); onClose(); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 12,
                      padding: "10px 8px", borderRadius: 6,
                      background: "none", border: "none", textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        width: 26, height: 26, borderRadius: 6,
                        background: tint(item.color || C.t4, 8),
                        border: `1px solid ${tint(item.color || C.seam, 16)}`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      <Ic n={item.icon} sz={12} col={item.color || C.t3} />
                    </div>
                    <span
                      style={{
                        color: C.t2, fontSize: 13, fontWeight: 500,
                        fontFamily: "var(--font-sans)",
                      }}
                    >{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{ padding: "12px 20px", borderTop: `1px solid ${C.seam}` }}>
          {!affiliateOnly && !onCoachHost && (
            <button
              data-testid="button-enter-coach-portal"
              onClick={() => { switchPortal("coach").catch(() => {}); }}
              style={{
                display: "flex", alignItems: "center", gap: 10, width: "100%",
                padding: "11px 10px", borderRadius: 8, marginBottom: 8,
                background: tint(C.volt, 10), border: `1px solid ${tint(C.volt, 28)}`,
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 26, height: 26, borderRadius: 6,
                  background: tint(C.volt, 14), border: `1px solid ${tint(C.volt, 30)}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <Ic n="arrow" sz={13} col={C.volt} />
              </div>
              <span style={{ color: C.volt, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)" }}>
                Enter Coach Portal
              </span>
            </button>
          )}
          <a
            href="/api/logout"
            data-testid="menu-link-logout"
            style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "10px 8px", borderRadius: 6, textDecoration: "none",
            }}
          >
            <Ic n="logout" sz={13} col={C.t4} />
            <span
              style={{
                color: C.t3, fontSize: 13, fontWeight: 500,
                fontFamily: "var(--font-sans)",
              }}
            >Sign out</span>
          </a>
          <PoweredBy style={{ marginTop: 10 }} />
        </div>
      </div>
    </div>
  );
}

export function VoltClientHeader({
  user,
  onMenu,
  appName = "Aithōs",
  logoUrl,
  showBack = false,
}: {
  user: { firstName?: string | null; profileImageUrl?: string | null };
  onMenu: () => void;
  appName?: string;
  logoUrl?: string | null;
  showBack?: boolean;
}) {
  const [, navigate] = useLocation();
  const { tenant } = useTenant();
  if (tenant) { appName = tenant.appName; logoUrl = tenant.logoUrl; }
  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) window.history.back();
    else navigate("/");
  };
  return (
    <div
      className="max-w-lg mx-auto"
      style={{
        padding: "13px 20px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {showBack ? (
          <button
            data-testid="button-back"
            aria-label="Go back"
            onClick={goBack}
            style={{
              background: "none", border: `1px solid ${C.seam}`,
              borderRadius: "50%", width: 30, height: 30,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Ic n="back" sz={14} col={C.t3} />
          </button>
        ) : (
          <button aria-label="Open menu"
            data-testid="button-open-menu"
            onClick={onMenu}
            style={{
              background: "none", border: `1px solid ${C.seam}`,
              borderRadius: "50%", width: 30, height: 30,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Ic n="menu" sz={13} col={C.t3} />
          </button>
        )}
        <Link href="/">
          <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={appName}
                style={{ width: 26, height: 26, objectFit: "cover", borderRadius: 6 }}
              />
            ) : null}
            <span
              data-testid="text-app-name"
              style={{
                fontFamily: "var(--font-sans)", fontSize: 15, fontWeight: 700,
                letterSpacing: logoUrl ? "0.04em" : "0.22em", textTransform: logoUrl ? "none" : "uppercase", color: C.t1,
              }}
            >{appName}</span>
          </div>
        </Link>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <InboxBell />
      <Link href="/profile" aria-label="Profile">
        <div
          data-testid="link-profile-avatar"
          style={{
            width: 30, height: 30, borderRadius: "50%",
            background: C.ink4, border: `1.5px solid ${tint(C.volt, 25)}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer", overflow: "hidden",
          }}
        >
          {user.profileImageUrl ? (
            <img
              src={user.profileImageUrl}
              alt={user.firstName || "Profile"}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
              data-testid="img-user-avatar"
            />
          ) : (
            <Ic n="person" sz={14} col={C.volt} />
          )}
        </div>
      </Link>
      </div>
    </div>
  );
}

/**
 * Task #396 — AI Notifications Inbox bell. Polls unread count every 30s and
 * surfaces a tiny Aithōs-yellow badge when any unread/non-dismissed insight
 * exists. Self-hides for affiliate-only accounts (the query 401s anyway and
 * just degrades to count=0). Tappable target is the entire 30×30 circle for
 * thumb-friendliness.
 */
function InboxBell() {
  const { data } = useQuery<{ count: number }>({
    queryKey: ["/api/inbox/unread-count"],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
  const count = data?.count ?? 0;
  return (
    <Link href="/inbox" aria-label="Inbox">
      <div
        data-testid="link-inbox-bell"
        style={{
          position: "relative",
          width: 30, height: 30, borderRadius: "50%",
          border: `1px solid ${C.seam}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer", background: "transparent",
        }}
      >
        <Bell size={14} color={C.t3} strokeWidth={1.75} />
        {count > 0 && (
          <span
            data-testid="badge-inbox-unread"
            style={{
              position: "absolute", top: -2, right: -2,
              minWidth: 16, height: 16, padding: "0 4px",
              borderRadius: 8,
              background: C.volt, color: "#000",
              fontSize: 10, fontWeight: 800,
              display: "flex", alignItems: "center", justifyContent: "center",
              border: `1.5px solid ${C.ink}`,
              fontFamily: "var(--font-sans)",
            }}
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </div>
    </Link>
  );
}
