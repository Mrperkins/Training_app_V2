/**
 * client/src/pages/sessions.tsx
 *
 * Page: Sessions. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar, Video, MapPin, X } from "lucide-react";
import { C, Ic, Label, tint, Dots } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { asDate } from "@/lib/dates";

interface CoachSession {
  id: number;
  coachUserId: string;
  athleteUserId: string;
  type: string;
  status: string;
  note: string | null;
  athleteRecap: string | null;
  scheduledAt: string | null;
  durationMinutes: number;
  meetingUrl: string | null;
  location: string | null;
  rateCents: number | null;
  paymentStatus: string | null;
  recapSentAt: string | null;
  createdAt: string | null;
  coachDisplayName?: string;
}

const STATUS_LABELS: Record<string, string> = {
  requested: "Pending",
  confirmed: "Confirmed",
  declined: "Declined",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_COLORS: Record<string, string> = {
  requested: C.amber,
  confirmed: C.emerald,
  declined: C.crimson,
  completed: C.t4,
  cancelled: C.t4,
};

// Display metadata for every supported session/event type. Legacy "online" /
// "inperson" map to the new training equivalents.
const TYPE_META: Record<string, { label: string; isInPerson: boolean; color: string }> = {
  online:             { label: "Online Session",       isInPerson: false, color: C.sapphire },
  inperson:           { label: "In-Person Session",    isInPerson: true,  color: C.orchid   },
  virtual_training:   { label: "Virtual Training",     isInPerson: false, color: C.sapphire },
  inperson_training:  { label: "In-Person Training",   isInPerson: true,  color: C.orchid   },
  checkin:            { label: "Check-In",             isInPerson: false, color: C.emerald  },
  onboarding:         { label: "Onboarding",           isInPerson: false, color: C.volt     },
  consultation:       { label: "Consultation",         isInPerson: false, color: C.amber    },
};
function typeMeta(t: string) {
  return TYPE_META[t] ?? TYPE_META.online;
}

function timeAgo(date: string | null): string {
  if (!date) return "—";
  const diff = Date.now() - asDate(date).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function fmtDate(date: string | null, timeFormat: "12h" | "24h" = "12h"): string {
  if (!date) return "TBD";
  return asDate(date).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    hour12: timeFormat === "12h",
  });
}

function SessionCard({ session, onCancel, isCancelling }: { session: CoachSession; onCancel?: () => void; isCancelling?: boolean }) {
  const meta = typeMeta(session.type);
  const { toast } = useToast();
  const { timeFormat } = useUnits();
  const [recapExpanded, setRecapExpanded] = useState(false);
  const statusColor = STATUS_COLORS[session.status] ?? C.t4;
  const statusLabel = STATUS_LABELS[session.status] ?? session.status;
  const isPaid = session.paymentStatus === "paid";
  const isUnpaid = session.paymentStatus === "unpaid" || session.paymentStatus == null;
  // A boolean, not `session.rateCents && …`: a free session (rateCents 0)
  // printed a bare "0" on the card where the Pay button goes.
  const needsPayment = (session.rateCents ?? 0) > 0 && isUnpaid && session.status !== "declined";

  const payMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/sessions/${session.id}/checkout`, {});
      const { url } = await res.json();
      return url as string;
    },
    onSuccess: (url) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      window.location.href = url;
    },
    onError: (e: Error) => {
      toast({ title: "Payment unavailable", description: e.message, variant: "destructive" });
    },
  });

  return (
    <div
      data-testid={`card-session-${session.id}`}
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `3px solid ${statusColor}`,
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            {(() => {
              const meta = typeMeta(session.type);
              const Icon = meta.isInPerson ? MapPin : Video;
              return (
                <>
                  <Icon style={{ width: 13, height: 13, color: meta.color, strokeWidth: 1.6 }} />
                  <span
                    style={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 700,
                      fontSize: 14,
                      color: C.t1,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    {meta.label}
                  </span>
                </>
              );
            })()}
          </div>
          {session.coachDisplayName && (
            <span style={{ fontSize: 11, color: C.t4 }} data-testid={`text-coach-name-${session.id}`}>
              with {session.coachDisplayName}
            </span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {isPaid && (
            <span
              data-testid={`badge-paid-${session.id}`}
              style={{
                padding: "2px 8px",
                borderRadius: 4,
                background: tint(C.emerald, 13),
                color: C.emerald,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                fontFamily: "var(--font-sans)",
              }}
            >
              PAID
            </span>
          )}
          <span
            data-testid={`badge-status-${session.id}`}
            style={{
              padding: "2px 8px",
              borderRadius: 4,
              background: tint(statusColor, 13),
              color: statusColor,
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
            }}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Date + Duration */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Calendar style={{ width: 12, height: 12, color: C.t4, strokeWidth: 1.6 }} />
          <span style={{ fontSize: 12, color: C.t3 }} data-testid={`text-scheduled-${session.id}`}>
            {fmtDate(session.scheduledAt, timeFormat)}
          </span>
        </div>
        <span style={{ fontSize: 11, color: C.t4 }}>· {session.durationMinutes} min</span>
        {session.rateCents != null && (
          <span style={{ fontSize: 11, color: C.t4 }} data-testid={`text-price-${session.id}`}>
            · {session.rateCents === 0 ? "Free" : `$${Math.round(session.rateCents / 100)}`}
          </span>
        )}
      </div>

      {/* Athlete booking note */}
      {session.note && (
        <p style={{ fontSize: 12, color: C.t3, fontStyle: "italic", lineHeight: 1.45 }} data-testid={`text-note-${session.id}`}>
          "{session.note}"
        </p>
      )}

      {/* Coach post-session recap (collapsible, completed sessions only) */}
      {session.athleteRecap && session.status === "completed" && (
        <div
          data-testid={`card-recap-${session.id}`}
          style={{
            background: tint(C.sapphire, 8),
            border: `1px solid ${tint(C.sapphire, 25)}`,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <button
            type="button"
            data-testid={`button-toggle-recap-${session.id}`}
            onClick={() => setRecapExpanded((v) => !v)}
            style={{
              width: "100%",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: "8px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <Ic n="pencil" sz={10} col={C.sapphire} />
              <span style={{
                fontSize: 9, fontWeight: 700, letterSpacing: "0.14em",
                color: C.sapphire, textTransform: "uppercase",
                fontFamily: "var(--font-sans)",
              }}>
                {recapExpanded ? "Hide Recap" : "View Coach Recap"}
              </span>
            </div>
            <Ic n={recapExpanded ? "chevD" : "chevR"} sz={10} col={C.sapphire} />
          </button>
          {recapExpanded && (
            <p
              data-testid={`text-athlete-recap-${session.id}`}
              style={{
                fontSize: 12, color: C.t2, lineHeight: 1.55,
                fontFamily: "var(--font-sans)",
                padding: "0 12px 12px",
              }}
            >
              {session.athleteRecap}
            </p>
          )}
        </div>
      )}

      {/* Pay Now button for unpaid sessions */}
      {needsPayment && (
        <button
          type="button"
          onClick={() => payMutation.mutate()}
          disabled={payMutation.isPending}
          data-testid={`button-pay-session-${session.id}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            borderRadius: 8,
            background: C.volt,
            color: C.ink,
            border: "none",
            fontSize: 12,
            fontWeight: 700,
            fontFamily: "var(--font-display)",
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            cursor: payMutation.isPending ? "not-allowed" : "pointer",
            opacity: payMutation.isPending ? 0.7 : 1,
          }}
        >
          {payMutation.isPending ? <Dots size={5} color={C.ink} /> : (
            <>
              <Ic n="scale" sz={12} col={C.ink} />
              Pay ${Math.round(session.rateCents! / 100)}
            </>
          )}
        </button>
      )}

      {/* Meeting URL (confirmed only) */}
      {session.status === "confirmed" && session.meetingUrl && (
        <a
          href={session.meetingUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid={`link-meeting-${session.id}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 12px",
            borderRadius: 8,
            background: tint(C.sapphire, 13),
            color: C.sapphire,
            border: `1px solid ${tint(C.sapphire, 30)}`,
            fontSize: 12,
            fontWeight: 600,
            fontFamily: "var(--font-sans)",
            textDecoration: "none",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <Video style={{ width: 13, height: 13, strokeWidth: 1.6 }} />
          Join Meeting
        </a>
      )}

      {/* Maps link (confirmed in-person events with a location) */}
      {session.status === "confirmed" && session.location && meta.isInPerson && (
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(session.location)}`}
          target="_blank"
          rel="noopener noreferrer"
          data-testid={`link-maps-${session.id}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 12px",
            borderRadius: 8,
            background: tint(C.orchid, 13),
            color: C.orchid,
            border: `1px solid ${tint(C.orchid, 30)}`,
            fontSize: 12,
            fontWeight: 600,
            fontFamily: "var(--font-sans)",
            textDecoration: "none",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <MapPin style={{ width: 13, height: 13, strokeWidth: 1.6 }} />
          Open in Maps
        </a>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: -4 }}>
        <p style={{ fontSize: 9, color: C.t5 }}>
          Requested {timeAgo(session.createdAt)}
        </p>
        {session.status === "requested" && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isCancelling}
            data-testid={`button-cancel-session-${session.id}`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 10px",
              borderRadius: 6,
              border: `1px solid ${tint(C.crimson, 30)}`,
              background: tint(C.crimson, 10),
              color: C.crimson,
              fontSize: 10,
              fontWeight: 700,
              fontFamily: "var(--font-sans)",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              cursor: isCancelling ? "not-allowed" : "pointer",
              opacity: isCancelling ? 0.6 : 1,
            }}
          >
            <X style={{ width: 10, height: 10, strokeWidth: 2 }} />
            {isCancelling ? "Cancelling…" : "Cancel"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function SessionsPage() {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // Show feedback toast when returning from Stripe checkout
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    if (payment === "success") {
      toast({ title: "Payment received!", description: "Your session has been paid. Your coach will confirm shortly." });
      window.history.replaceState({}, "", "/sessions");
    } else if (payment === "cancelled") {
      toast({ title: "Payment cancelled", description: "You can pay anytime from your Sessions page.", variant: "destructive" });
      window.history.replaceState({}, "", "/sessions");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sessionsQ = useQuery<CoachSession[]>({ queryKey: ["/api/sessions"] });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/sessions/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      toast({ title: "Session cancelled", description: "Your request has been withdrawn." });
    },
    onError: (e: Error) => {
      toast({ title: "Could not cancel", description: e.message, variant: "destructive" });
    },
  });

  const sessions = sessionsQ.data ?? [];
  const upcoming = sessions.filter((s) => s.status === "requested" || s.status === "confirmed");
  const past = sessions.filter((s) => s.status === "declined" || s.status === "completed" || s.status === "cancelled");

  const displayed = tab === "upcoming" ? upcoming : past;

  function TabBtn({ val, label, count }: { val: "upcoming" | "past"; label: string; count: number }) {
    const active = tab === val;
    return (
      <button
        type="button"
        onClick={() => setTab(val)}
        data-testid={`tab-sessions-${val}`}
        style={{
          flex: 1,
          padding: "8px 0",
          borderRadius: 8,
          border: "none",
          background: active ? C.volt : "transparent",
          color: active ? C.ink : C.t3,
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        }}
      >
        {label}
        {count > 0 && (
          <span
            style={{
              background: active ? C.ink : tint(C.volt, 20),
              color: active ? C.volt : C.volt,
              borderRadius: 10,
              padding: "1px 5px",
              fontSize: 9,
              fontWeight: 700,
            }}
          >
            {count}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      style={{ background: C.ink, minHeight: "100vh", color: C.t1, fontFamily: "var(--font-sans)" }}
      data-testid="page-sessions"
    >
      <div className="max-w-lg mx-auto px-4 pt-6 pb-24" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div>
            <Label>MY SESSIONS</Label>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 26,
                lineHeight: 0.95,
                letterSpacing: "-0.01em",
                color: C.t1,
                marginTop: 6,
              }}
            >
              Sessions
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setLocation("/coaches")}
            data-testid="button-find-coaches"
            style={{
              background: C.volt,
              color: C.ink,
              border: "none",
              borderRadius: 8,
              padding: "10px 14px",
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 12,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              marginTop: 4,
            }}
          >
            <Ic n="person" sz={13} col={C.ink} />
            Find a Coach
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: "flex",
            background: C.ink3,
            borderRadius: 10,
            padding: 3,
            border: `1px solid ${C.seam}`,
          }}
        >
          <TabBtn val="upcoming" label="Upcoming" count={upcoming.length} />
          <TabBtn val="past" label="Past" count={past.length} />
        </div>

        {/* Session list */}
        {sessionsQ.isLoading ? (
          [1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)
        ) : displayed.length === 0 ? (
          <div
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderRadius: 12,
              padding: 28,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
              textAlign: "center",
            }}
            data-testid="empty-sessions"
          >
            <Ic n="calendar" sz={28} col={C.t5} />
            <p style={{ fontSize: 14, fontWeight: 600, color: C.t3 }}>
              {tab === "upcoming" ? "No upcoming sessions" : "No past sessions"}
            </p>
            <p style={{ fontSize: 12, color: C.t5 }}>
              {tab === "upcoming"
                ? "Browse coaches and book your first session."
                : "Completed and declined sessions will appear here."}
            </p>
            {tab === "upcoming" && (
              <button
                type="button"
                onClick={() => setLocation("/coaches")}
                data-testid="button-browse-coaches-empty"
                style={{
                  marginTop: 4,
                  padding: "9px 18px",
                  borderRadius: 8,
                  border: `1px solid ${C.seam}`,
                  background: "transparent",
                  color: C.t2,
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                Browse Coaches
              </button>
            )}
          </div>
        ) : (
          displayed.map((s) => (
            <SessionCard
              key={s.id}
              session={s}
              onCancel={() => cancelMutation.mutate(s.id)}
              isCancelling={cancelMutation.isPending && cancelMutation.variables === s.id}
            />
          ))
        )}
      </div>

    </div>
  );
}
