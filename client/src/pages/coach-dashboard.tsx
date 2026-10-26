/**
 * client/src/pages/coach-dashboard.tsx
 *
 * Page: Coach Dashboard. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import { CoachEmptyState } from "@/components/coach-empty-state";
import { CoachDataNotice } from "@/components/coach-data-notice";
import { Briefcase, Users, UserPlus, Copy, ChevronRight, Dumbbell, Clock, Activity, CheckCircle2, Link2, User as UserIcon } from "lucide-react";
import { PATHWAYS, type PathwayKey, ADAPTED_SESSION_LABELS, type AdaptedSessionType } from "@shared/pathways";
import { asDate } from "@/lib/dates";

interface EnrichedClient {
  id: number;
  coachUserId: string;
  clientUserId: string;
  notes: string | null;
  joinedAt: string | null;
  lastWorkout: string | null;
  programName: string | null;
  totalWorkouts: number;
  displayName: string | null;
  avatarUrl: string | null;
  pathway: PathwayKey | null;
  latestAdaptation: { type: string; reason: string; recordedAt: string | null } | null;
  // Task #273 — surface-only churn-risk summary; the snapshot is computed by
  // the alert engine scheduler. `null` when no snapshot exists yet.
  churnRisk?: {
    level: "low" | "medium" | "high";
    score: number;
    insufficientData: boolean;
    computedAt: string | null;
  } | null;
}

interface CoachProfile {
  id: number;
  coachUserId: string;
  businessName: string | null;
  bio: string | null;
}

type ClientStatus = "elite" | "active" | "at-risk";

function daysSince(date: string | null): number {
  if (!date) return Infinity;
  return Math.floor((Date.now() - asDate(date).getTime()) / 86400000);
}

function timeAgo(date: string | null): string {
  if (!date) return "Never";
  const days = daysSince(date);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function getStatus(client: EnrichedClient): ClientStatus {
  const lastDays = daysSince(client.lastWorkout);
  if (lastDays >= 14) return "at-risk";
  if (client.totalWorkouts >= 30 && lastDays <= 3) return "elite";
  return "active";
}

const STATUS_META: Record<ClientStatus, { label: string; color: string }> = {
  elite: { label: "Elite", color: C.amber },
  active: { label: "Active", color: C.volt },
  "at-risk": { label: "At-Risk", color: C.crimson },
};

// Compact label-value row used inside the inline-expanded roster tile.
// Kept here (rather than in volt.tsx) because no other page consumes it.
function DetailRow({
  label,
  value,
  emphasis,
  emphasisColor,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
  emphasisColor?: string;
}) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12,
    }}>
      <span style={{
        fontSize: 10, color: C.t4,
        textTransform: "uppercase", letterSpacing: "0.12em",
        fontFamily: "var(--font-sans)", fontWeight: 600,
      }}>
        {label}
      </span>
      <span style={{
        fontSize: 12,
        color: emphasis ? (emphasisColor ?? C.t1) : C.t2,
        fontWeight: emphasis ? 700 : 500,
        textAlign: "right",
      }}>
        {value}
      </span>
    </div>
  );
}

export default function CoachDashboard() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [showLinkCopied, setShowLinkCopied] = useState(false);
  const [filter, setFilter] = useState<ClientStatus | "all">("all");
  const [search, setSearch] = useState("");
  // Inline-expanded roster tile id. Tapping the chevron expands the
  // tile in place to reveal program / last-session / adaptation detail
  // without leaving the dashboard. Tapping the card body still opens
  // the full client profile (the chevron stops propagation).
  const [expandedClientId, setExpandedClientId] = useState<number | null>(null);

  const { data: clients, isLoading: clientsLoading, isError: clientsError, refetch: refetchClients, isFetching: clientsFetching } = useQuery<EnrichedClient[]>({
    queryKey: ["/api/coach/clients"],
    staleTime: 30_000, refetchOnWindowFocus: true,
  });

  const { data: coachProfile } = useQuery<CoachProfile | null>({
    queryKey: ["/api/coach/profile"],
  });

  const { data: role, isPending: rolePending, isError: roleError, refetch: refetchRole, isFetching: roleFetching } = useQuery<{ role: string }>({
    queryKey: ["/api/me/role"],
  });

  const generateInviteMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/invite");
      return res.json();
    },
    onSuccess: (data) => {
      const link = `${window.location.origin}/join/${data.token}`;
      setShowLinkCopied(false);
      setInviteLink(link);
    },
    onError: () => toast({ title: "Failed to generate invite", variant: "destructive" }),
  });

  const copyLink = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setShowLinkCopied(true);
      setTimeout(() => setShowLinkCopied(false), 2000);
      toast({ title: "Invite link copied!" });
    } catch {
      toast({ title: "Couldn't copy the link", description: "Select the invite link and copy it manually.", variant: "destructive" });
    }
  };

  if (rolePending) return <div role="status" className="p-6 text-sm">Loading coach workspace…</div>;
  if (roleError) return <div className="p-4"><CoachDataNotice title="Couldn't verify your coach role" description="Try again to load your workspace." onRetry={() => { void refetchRole(); }} retrying={roleFetching} /></div>;

  if (role?.role !== "coach") {
    return (
      <div style={{ background: C.ink, minHeight: "100vh" }} className="p-6 max-w-lg mx-auto text-center pt-20">
        <div className="flex justify-center mb-4"><Briefcase className="h-12 w-12" style={{ color: C.t4, strokeWidth: 1.6 }} /></div>
        <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 700, color: C.t1 }} className="text-2xl mb-2 uppercase tracking-wide">Not a Coach</h2>
        <p style={{ color: C.t3 }} className="text-sm mb-4">Activate coach mode from your profile settings.</p>
        <button
          onClick={() => setLocation("/profile")}
          data-testid="button-go-profile"
          style={{ background: C.volt, color: C.ink, borderRadius: 8, padding: "12px 16px", fontFamily: "var(--font-display)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}
        >
          Go to Settings
        </button>
      </div>
    );
  }

  const filteredClients = (clients || []).filter((c) => {
    if (filter !== "all" && getStatus(c) !== filter) return false;
    if (search.trim() && !(c.displayName || "").toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const total = clients?.length ?? 0;

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }} className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Ic n="cpu" sz={18} col={C.volt} />
            <h1
              data-testid="text-coach-title"
              style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "clamp(18px, 5.4vw, 24px)", color: C.t1, letterSpacing: "0.02em", textTransform: "uppercase", lineHeight: 1.05, overflowWrap: "anywhere" }}
            >
              {coachProfile?.businessName || "Roster"}
            </h1>
          </div>
          <button
            onClick={() => setLocation("/coach/profile")}
            data-testid="button-coach-profile"
            style={{ background: "transparent", border: `1px solid ${C.seam}`, color: C.t2, borderRadius: 8, padding: "8px 12px" }}
            className="flex items-center gap-1.5 text-xs"
          >
            <UserIcon className="h-3.5 w-3.5" style={{ strokeWidth: 1.6 }} />
            Profile
          </button>
        </div>
        <Label color={C.t4}>{clientsError ? "ROSTER UNAVAILABLE" : clientsLoading ? "LOADING ROSTER…" : `${total} CLIENT${total !== 1 ? "S" : ""} ON ROSTER`}</Label>
      </div>

      {/* Featured invite card with gradient accent */}
      <div
        data-testid="card-invite"
        style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12, position: "relative", overflow: "hidden" }}
      >
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1.5, background: "var(--volt)" }} />
        <div className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Ic n="plus" sz={14} col={C.volt} />
            <Label color={C.t2}>Add a Client</Label>
          </div>
          {!inviteLink ? (
            <button
              onClick={() => generateInviteMutation.mutate()}
              disabled={generateInviteMutation.isPending}
              data-testid="button-generate-invite"
              style={{ background: C.volt, color: C.ink, borderRadius: 8, padding: "12px 16px", fontFamily: "var(--font-display)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", width: "100%", opacity: generateInviteMutation.isPending ? 0.6 : 1 }}
              className="flex items-center justify-center gap-2"
            >
              {generateInviteMutation.isPending ? <Dots color={C.ink} /> : "Generate Invite Link"}
            </button>
          ) : (
            <div className="space-y-2">
              <div
                style={{ background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 8 }}
                className="flex items-center gap-2 p-2.5"
              >
                <Link2 className="h-3.5 w-3.5 shrink-0" style={{ color: C.t4, strokeWidth: 1.6 }} />
                <span className="text-[11px] flex-1 truncate" style={{ color: C.t3 }} data-testid="text-invite-link">{inviteLink}</span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={copyLink}
                  data-testid="button-copy-invite"
                  style={{ background: C.volt, color: C.ink, borderRadius: 8, padding: "10px 14px", fontFamily: "var(--font-display)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", flex: 1 }}
                  className="flex items-center justify-center gap-1.5 text-xs"
                >
                  {showLinkCopied ? (<><CheckCircle2 className="h-3.5 w-3.5" style={{ strokeWidth: 1.6 }} />Copied</>) : (<><Copy className="h-3.5 w-3.5" style={{ strokeWidth: 1.6 }} />Copy Link</>)}
                </button>
                <button
                  onClick={() => { setInviteLink(null); generateInviteMutation.mutate(); }}
                  data-testid="button-new-invite"
                  style={{ background: "transparent", border: `1px solid ${C.seam}`, color: C.t2, borderRadius: 8, padding: "10px 14px", flex: 1 }}
                  className="text-xs"
                >
                  New Link
                </button>
              </div>
              <p className="text-[10px] text-center" style={{ color: C.t4 }}>Link expires in 7 days · Single use</p>
            </div>
          )}
        </div>
      </div>

      {/* Search & filter */}
      <div className="space-y-2">
        <div
          style={{ background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 8 }}
          className="flex items-center gap-2 px-3 py-2"
        >
          <Ic n="person" sz={14} col={C.t4} />
          <input
            type="text"
            placeholder="Search clients..."
            aria-label="Search clients"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="input-search-clients"
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: C.t1 }}
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {(["all", "active", "elite", "at-risk"] as const).map((key) => {
            const isActive = filter === key;
            const meta = key === "all" ? null : STATUS_META[key];
            const accent = meta?.color || C.t2;
            return (
              <button
                key={key}
                onClick={() => setFilter(key)}
                data-testid={`button-filter-${key}`}
                aria-pressed={isActive}
                style={{
                  background: isActive ? tint(accent, 13) : "transparent",
                  border: `1px solid ${isActive ? accent : C.seam}`,
                  color: isActive ? accent : C.t3,
                  borderRadius: 8,
                  padding: "6px 10px",
                  fontSize: 9,
                  fontWeight: 600,
                  letterSpacing: 2.5,
                  textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
              >
                {key === "all" ? "All" : meta!.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Roster */}
      <div className="space-y-2">
        <Label color={C.t4} style={{ marginBottom: 4 }}><span data-testid="text-clients-label">Your Clients</span></Label>
        {clientsError ? (
          <CoachDataNotice testId="error-coach-roster" title="Couldn't load your roster" description="Client data is unavailable. Try again before making coaching decisions." onRetry={() => { void refetchClients(); }} retrying={clientsFetching} />
        ) : clientsLoading ? (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12 }} className="p-6 flex items-center justify-center">
            <Dots />
          </div>
        ) : filteredClients.length > 0 ? (
          <div className="space-y-2">
            {filteredClients.map((client) => {
              const status = getStatus(client);
              const meta = STATUS_META[status];
              const isExpanded = expandedClientId === client.id;
              const tileBorderColor = isExpanded ? tint(meta.color, 30) : C.seam;
              return (
                <div
                  key={client.id}
                  onClick={() => setLocation(`/coach/client/${client.clientUserId}`)}
                  data-testid={`card-client-${client.id}`}
                  className="cursor-pointer hover-elevate"
                  style={{
                    background: C.ink2,
                    borderStyle: "solid",
                    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 3,
                    borderTopColor: tileBorderColor, borderRightColor: tileBorderColor, borderBottomColor: tileBorderColor,
                    borderLeftColor: meta.color,
                    borderRadius: 12,
                    padding: 16,
                  }}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ background: tint(meta.color, 13) }}
                    >
                      {client.avatarUrl ? (
                        <img src={client.avatarUrl} alt={client.displayName || "Client"} className="w-10 h-10 object-cover" loading="lazy" />
                      ) : (
                        <Users className="h-5 w-5" style={{ color: meta.color, strokeWidth: 1.6 }} />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className="text-sm truncate"
                          style={{ color: C.t1, fontWeight: 600 }}
                          data-testid={`text-client-name-${client.id}`}
                        >
                          <Link href={`/coach/client/${client.clientUserId}`} onClick={(event) => event.stopPropagation()}
                            className="block min-h-6 truncate rounded focus-visible:outline focus-visible:outline-2"
                            aria-label={`Open ${client.displayName || "client"} profile`}>
                            {client.displayName || `Client #${client.clientUserId.slice(0, 8)}`}
                          </Link>
                        </p>
                        <span
                          data-testid={`status-client-${client.id}`}
                          style={{
                            background: tint(meta.color, 13),
                            color: meta.color,
                            borderRadius: 4,
                            padding: "3px 6px",
                            fontSize: 9,
                            fontWeight: 600,
                            letterSpacing: 2,
                            textTransform: "uppercase",
                            fontFamily: "var(--font-sans)",
                            flexShrink: 0,
                            lineHeight: 1,
                          }}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        {client.pathway && PATHWAYS[client.pathway] && (
                          <span
                            data-testid={`badge-client-pathway-${client.id}`}
                            style={{
                              background: tint(PATHWAYS[client.pathway].color, 13),
                              color: PATHWAYS[client.pathway].color,
                              borderRadius: 4,
                              padding: "2px 6px",
                              fontSize: 9,
                              fontWeight: 600,
                              letterSpacing: 1.5,
                              textTransform: "uppercase",
                              fontFamily: "var(--font-sans)",
                              lineHeight: 1.2,
                            }}
                          >
                            {PATHWAYS[client.pathway].label}
                          </span>
                        )}
                        {client.programName && (
                          <span
                            style={{
                              background: C.ink3,
                              color: C.t3,
                              borderRadius: 4,
                              padding: "2px 6px",
                              fontSize: 9,
                              fontWeight: 600,
                              letterSpacing: 1.5,
                              textTransform: "uppercase",
                              fontFamily: "var(--font-sans)",
                              lineHeight: 1.2,
                            }}
                            className="flex items-center gap-1"
                          >
                            <Dumbbell className="h-2.5 w-2.5" style={{ strokeWidth: 1.6 }} />{client.programName}
                          </span>
                        )}
                        {client.latestAdaptation && (
                          <span
                            data-testid={`badge-client-adaptation-${client.id}`}
                            style={{
                              background: tint(C.amber, 13),
                              color: C.amber,
                              borderRadius: 4,
                              padding: "2px 6px",
                              fontSize: 9,
                              fontWeight: 600,
                              letterSpacing: 1.5,
                              textTransform: "uppercase",
                              fontFamily: "var(--font-sans)",
                              lineHeight: 1.2,
                            }}
                          >
                            {ADAPTED_SESSION_LABELS[client.latestAdaptation.type as AdaptedSessionType] || "Adapted"}
                          </span>
                        )}
                        {/* Task #273 — high-risk-for-churn badge. Only renders
                            on confirmed high snapshots (insufficient-data and
                            medium/low are intentionally hidden so the badge
                            stays a strong, scannable signal on the roster). */}
                        {client.churnRisk?.level === "high" && !client.churnRisk.insufficientData && (
                          <span
                            data-testid={`badge-client-churn-${client.id}`}
                            title={`Churn-risk score ${client.churnRisk.score}/8`}
                            style={{
                              background: C.crimson,
                              color: C.ink,
                              borderRadius: 4,
                              padding: "2px 6px",
                              fontSize: 9,
                              fontWeight: 800,
                              letterSpacing: 1.5,
                              textTransform: "uppercase",
                              fontFamily: "var(--font-sans)",
                              lineHeight: 1.2,
                            }}
                          >
                            High churn risk
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <Clock className="h-3 w-3" style={{ color: C.t4, strokeWidth: 1.6 }} />
                        <span className="text-[10px]" style={{ color: C.t4 }}>
                          Last workout · {timeAgo(client.lastWorkout)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <Num size={20} color={C.t1}>{client.totalWorkouts}</Num>
                      <Label color={C.t4}>Sessions</Label>
                    </div>
                    {/* Expand toggle — replaces the inert ChevronRight with
                        a real button that flips orientation. Stops both
                        propagation and default so the parent card's
                        navigation handler does not fire. */}
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? "Collapse client details" : "Expand client details"}
                      data-testid={`button-expand-client-${client.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setExpandedClientId(isExpanded ? null : client.id);
                      }}
                      className="ml-1 shrink-0 self-center flex items-center justify-center"
                      style={{
                        width: 22, height: 22, borderRadius: 6,
                        background: isExpanded ? tint(meta.color, 16) : "transparent",
                        border: `1px solid ${isExpanded ? tint(meta.color, 36) : "transparent"}`,
                        color: isExpanded ? meta.color : C.t4,
                        padding: 0, cursor: "pointer",
                        transform: isExpanded ? "rotate(90deg)" : "none",
                        transition: "transform 120ms ease",
                      }}
                    >
                      <ChevronRight className="h-4 w-4" style={{ strokeWidth: 1.8 }} />
                    </button>
                  </div>
                  {/* Inline detail panel — uses data already on the client
                      object (no extra fetch). Tap chevron again to close.
                      Card body still navigates to the full profile. */}
                  {isExpanded && (
                    <div
                      data-testid={`panel-client-${client.id}`}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        marginTop: 12,
                        paddingTop: 12,
                        borderTop: `1px solid ${C.seam}`,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <DetailRow
                        label="Program"
                        value={client.programName ?? "Not assigned"}
                        emphasis={!!client.programName}
                      />
                      <DetailRow
                        label="Last workout"
                        value={timeAgo(client.lastWorkout)}
                        emphasis={daysSince(client.lastWorkout) <= 3}
                      />
                      <DetailRow
                        label="Total sessions"
                        value={`${client.totalWorkouts}`}
                      />
                      <DetailRow
                        label="Activity (14d)"
                        value={daysSince(client.lastWorkout) <= 14 ? "Workout logged" : "No workout logged"}
                        emphasis={daysSince(client.lastWorkout) <= 14}
                        emphasisColor={meta.color}
                      />
                      {client.latestAdaptation && (
                        <div style={{
                          marginTop: 4,
                          padding: "8px 10px",
                          background: tint(C.amber, 10),
                          border: `1px solid ${tint(C.amber, 24)}`,
                          borderRadius: 8,
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                        }}>
                          <span style={{
                            fontSize: 9, fontWeight: 700, color: C.amber,
                            textTransform: "uppercase", letterSpacing: "0.14em",
                            fontFamily: "var(--font-sans)",
                          }}>
                            Latest Adaptation · {ADAPTED_SESSION_LABELS[client.latestAdaptation.type as AdaptedSessionType] || "Adapted"}
                          </span>
                          <span style={{ fontSize: 11, color: C.t2, lineHeight: 1.4 }}>
                            {client.latestAdaptation.reason}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLocation(`/coach/client/${client.clientUserId}`);
                        }}
                        data-testid={`button-open-client-${client.id}`}
                        style={{
                          alignSelf: "flex-start",
                          marginTop: 4,
                          background: tint(meta.color, 13),
                          border: `1px solid ${tint(meta.color, 30)}`,
                          color: meta.color,
                          borderRadius: 8,
                          padding: "6px 12px",
                          fontFamily: "var(--font-sans)",
                          fontWeight: 700,
                          fontSize: 10,
                          letterSpacing: "0.12em",
                          textTransform: "uppercase",
                          cursor: "pointer",
                        }}
                      >
                        Open profile
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          (() => {
            const hasAnyClients = (clients?.length ?? 0) > 0;
            const filterActive = hasAnyClients && (filter !== "all" || search.trim().length > 0);
            return (
              <CoachEmptyState
                testId="card-no-clients"
                icon={filterActive ? "menu" : "person"}
                iconColor={C.t4}
                title={
                  !hasAnyClients
                    ? "No clients yet"
                    : filterActive
                    ? "No clients match"
                    : "Roster is empty"
                }
                description={
                  !hasAnyClients
                    ? "Generate an invite link above and share it with your clients to get started."
                    : filterActive
                    ? "Try a different filter or search term to find the client you're looking for."
                    : undefined
                }
                cta={
                  filterActive
                    ? {
                        label: "Clear filters",
                        onClick: () => {
                          setFilter("all");
                          setSearch("");
                        },
                        testId: "button-clear-roster-filters",
                      }
                    : undefined
                }
              />
            );
          })()
        )}
      </div>
    </div>
  );
}

