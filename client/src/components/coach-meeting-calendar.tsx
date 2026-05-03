import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Calendar,
  Video,
  MapPin,
  X,
  ChevronLeft,
  ChevronRight,
  CalendarClock,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { C, Ic, Label, tint, Dots } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  EVENT_TYPES,
  normalizeType,
  STATUS_LABELS,
  STATUS_COLORS,
  startOfMonth,
  endOfMonth,
  addMonths,
  sameDay,
  fmtTime,
  fmtDayLong,
  buildCalendarDays,
  CalendarGrid,
  AgendaList,
  EventRow,
  CalendarSubscribeCard,
} from "@/lib/schedule-shared";

// Athlete-side session shape returned by GET /api/sessions. Mirrors the
// existing CoachSession DTO but enriched with the coach's display name and
// without coach-private notes.
interface AthleteSession {
  id: number;
  coachUserId: string;
  athleteUserId: string;
  coachDisplayName?: string;
  type: string;
  status: string;
  scheduledAt: string | null;
  durationMinutes: number;
  meetingUrl: string | null;
  location: string | null;
  note: string | null;
  athleteRecap: string | null;
  rateCents: number | null;
  paymentStatus: string | null;
  recapSentAt: string | null;
  createdAt: string | null;
  // Set when athlete has asked the coach to reschedule a confirmed
  // session and the coach hasn't responded yet.
  proposedScheduledAt: string | null;
  proposedDurationMinutes: number | null;
  proposedNote: string | null;
}

function navBtnStyle() {
  return {
    background: C.ink2,
    border: `1px solid ${C.seam}`,
    borderRadius: 8,
    width: 36,
    height: 36,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  } as const;
}

function fmtMonth(d: Date) {
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export default function CoachMeetingCalendar({ embedded = false }: { embedded?: boolean } = {}) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [cursor, setCursor] = useState<Date>(startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date | null>(new Date());
  const [view, setView] = useState<"calendar" | "agenda">("calendar");
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

  // Show feedback toast when returning from Stripe checkout (mirrors /sessions).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    if (payment === "success") {
      toast({ title: "Payment received!", description: "Your session has been paid. Your coach will confirm shortly." });
      window.history.replaceState({}, "", "/schedule");
    } else if (payment === "cancelled") {
      toast({ title: "Payment cancelled", description: "You can pay anytime from your schedule.", variant: "destructive" });
      window.history.replaceState({}, "", "/schedule");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // GET /api/sessions already returns athlete-only sessions enriched with
  // coachDisplayName, so we don't need a separate range endpoint.
  const sessionsQ = useQuery<AthleteSession[]>({ queryKey: ["/api/sessions"] });
  const sessions = sessionsQ.data ?? [];

  const today = new Date();
  const calendarDays = useMemo(() => buildCalendarDays(cursor), [cursor]);

  // Group sessions by yyyy-m-d for fast lookup. Declined sessions are
  // hidden from the calendar view so the day grid only reflects sessions
  // the athlete still needs to think about (matches coach calendar
  // behavior in AgendaList).
  const sessionsByDay = useMemo(() => {
    const map = new Map<string, AthleteSession[]>();
    for (const s of sessions) {
      if (!s.scheduledAt) continue;
      if (s.status === "declined") continue;
      const d = new Date(s.scheduledAt);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(s);
    }
    // Sort each day chronologically.
    Array.from(map.values()).forEach((list: AthleteSession[]) => {
      list.sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime());
    });
    return map;
  }, [sessions]);

  function dayKey(d: Date) {
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }
  function eventsForDay(d: Date) {
    return sessionsByDay.get(dayKey(d)) ?? [];
  }

  const selected = selectedDay ?? today;
  const selectedDayEvents = eventsForDay(selected);
  const selectedSession = selectedSessionId
    ? sessions.find((s) => s.id === selectedSessionId) ?? null
    : null;

  const inner = (
    <>
        {/* Header — hidden when embedded inside the training-calendar shell. */}
        {!embedded && (
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div>
            <Label>MY SCHEDULE</Label>
            <h1
              style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 36,
                lineHeight: 0.95,
                letterSpacing: "-0.01em",
                color: C.t1,
                marginTop: 6,
              }}
            >
              SCHEDULE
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
              fontFamily: "'Rajdhani',sans-serif",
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
        )}

        {/* View toggle */}
        <div
          style={{
            display: "flex",
            background: C.ink3,
            borderRadius: 10,
            padding: 3,
            border: `1px solid ${C.seam}`,
          }}
        >
          {(["calendar", "agenda"] as const).map((v) => {
            const active = view === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                data-testid={`tab-view-${v}`}
                style={{
                  flex: 1,
                  padding: "8px 0",
                  borderRadius: 8,
                  border: "none",
                  background: active ? C.volt : "transparent",
                  color: active ? C.ink : C.t3,
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                {v === "calendar" ? "Calendar" : "Agenda"}
              </button>
            );
          })}
        </div>

        {/* Month navigation (calendar view only) */}
        {view === "calendar" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <button
              type="button"
              onClick={() => setCursor(addMonths(cursor, -1))}
              data-testid="button-prev-month"
              style={navBtnStyle()}
            >
              <ChevronLeft style={{ width: 18, height: 18, color: C.t2 }} />
            </button>
            <div
              style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 18,
                color: C.t1,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
              data-testid="text-month"
            >
              {fmtMonth(cursor)}
            </div>
            <button
              type="button"
              onClick={() => setCursor(addMonths(cursor, 1))}
              data-testid="button-next-month"
              style={navBtnStyle()}
            >
              <ChevronRight style={{ width: 18, height: 18, color: C.t2 }} />
            </button>
          </div>
        )}

        {/* Calendar / Agenda */}
        {sessionsQ.isLoading ? (
          <Skeleton className="h-72 w-full rounded-xl" />
        ) : view === "calendar" ? (
          <CalendarGrid
            cursor={cursor}
            calendarDays={calendarDays}
            today={today}
            selected={selected}
            eventsForDay={eventsForDay}
            onSelectDay={(d) => { setSelectedDay(d); setSelectedSessionId(null); }}
          />
        ) : (
          <AgendaList
            sessions={sessions}
            emptyMessage="Nothing on the calendar yet — book a session with a coach."
            subtitleNameFor={(s) => s.coachDisplayName ?? "Coach"}
            onSelect={(s) => { setSelectedSessionId(s.id); setSelectedDay(s.scheduledAt ? new Date(s.scheduledAt) : null); }}
          />
        )}

        {/* Day detail panel (calendar mode) */}
        {view === "calendar" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2
              style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 18,
                color: C.t1,
                letterSpacing: "0.02em",
              }}
              data-testid="text-selected-day"
            >
              {fmtDayLong(selected).toUpperCase()}
            </h2>

            {selectedDayEvents.length === 0 ? (
              <div
                data-testid="empty-day"
                style={{
                  background: C.ink2,
                  border: `1px dashed ${C.seam}`,
                  borderRadius: 12,
                  padding: 24,
                  textAlign: "center",
                  color: C.t4,
                  fontSize: 13,
                }}
              >
                Nothing scheduled. Tap "Find a Coach" to book.
              </div>
            ) : (
              selectedDayEvents.map((e) => (
                <EventRow
                  key={e.id}
                  session={e}
                  subtitleName={e.coachDisplayName ?? "Coach"}
                  onClick={() => setSelectedSessionId(e.id)}
                />
              ))
            )}
          </div>
        )}

        {/* Empty state (no sessions at all) */}
        {!sessionsQ.isLoading && sessions.length === 0 && view === "agenda" && (
          <div
            data-testid="empty-state"
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderRadius: 12,
              padding: 32,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: 48, height: 48, borderRadius: 12,
                background: tint(C.volt, 10),
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <Calendar style={{ width: 24, height: 24, color: C.volt, strokeWidth: 1.6 }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: C.t2, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.02em" }}>
                YOUR CALENDAR IS CLEAR
              </p>
              <p style={{ fontSize: 12, color: C.t5, lineHeight: 1.5 }}>
                Browse coaches and book your first session.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLocation("/coaches")}
              data-testid="button-empty-find-coach"
              style={{
                marginTop: 4,
                padding: "9px 18px",
                borderRadius: 8,
                background: C.volt,
                color: C.ink,
                border: "none",
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 12,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              Find a Coach
            </button>
          </div>
        )}

        <CalendarSubscribeCard />

      {selectedSession && (
        <SessionDetailModal
          session={selectedSession}
          onClose={() => setSelectedSessionId(null)}
        />
      )}
    </>
  );

  if (embedded) {
    return (
      <div data-testid="embed-coach-meeting-calendar" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {inner}
      </div>
    );
  }
  return (
    <div
      style={{ background: C.ink, minHeight: "100vh", color: C.t1, fontFamily: "'DM Sans',sans-serif" }}
      data-testid="page-athlete-schedule"
    >
      <div className="max-w-lg mx-auto px-4 pt-6 pb-24" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {inner}
      </div>
    </div>
  );
}

// ─── Detail Modal ───────────────────────────────────────────────────────────
function SessionDetailModal({
  session,
  onClose,
}: {
  session: AthleteSession;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [recapExpanded, setRecapExpanded] = useState(false);
  const meta = EVENT_TYPES[normalizeType(session.type)];
  const statusColor = STATUS_COLORS[session.status] ?? C.t4;
  const statusLabel = STATUS_LABELS[session.status] ?? session.status;
  const date = session.scheduledAt ? new Date(session.scheduledAt) : null;
  const isPaid = session.paymentStatus === "paid";
  const isUnpaid = session.paymentStatus === "unpaid" || session.paymentStatus == null;
  const needsPayment =
    session.rateCents != null &&
    session.rateCents > 0 &&
    isUnpaid &&
    session.status !== "declined" &&
    session.status !== "cancelled";

  const cancelMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/sessions/${session.id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      toast({ title: "Session cancelled", description: "Your request has been withdrawn." });
      onClose();
    },
    onError: (e: Error) => {
      toast({ title: "Could not cancel", description: e.message, variant: "destructive" });
    },
  });

  // Reschedule request state
  const hasPendingReschedule = !!session.proposedScheduledAt;
  const proposedDate = session.proposedScheduledAt ? new Date(session.proposedScheduledAt) : null;
  const isPast = date ? date.getTime() < Date.now() : false;
  const canRequestReschedule =
    session.status === "confirmed" && !hasPendingReschedule && !isPast;

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const defaultRescheduleDate = useMemo(() => {
    if (!date) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }, [date]);
  const [rescheduleForm, setRescheduleForm] = useState({
    proposedScheduledAt: defaultRescheduleDate,
    proposedDurationMinutes: String(session.durationMinutes ?? 60),
    proposedNote: "",
  });

  const requestRescheduleMutation = useMutation({
    mutationFn: (payload: { proposedScheduledAt: string; proposedDurationMinutes: number; proposedNote: string }) =>
      apiRequest("POST", `/api/sessions/${session.id}/reschedule-request`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      toast({ title: "Reschedule sent", description: "Your coach will accept or decline." });
      setRescheduleOpen(false);
    },
    onError: (e: Error) => toast({ title: "Could not send", description: e.message, variant: "destructive" }),
  });

  const withdrawRescheduleMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/sessions/${session.id}/reschedule-request`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      toast({ title: "Reschedule withdrawn" });
    },
    onError: (e: Error) => toast({ title: "Could not withdraw", description: e.message, variant: "destructive" }),
  });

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
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(8px)",
        zIndex: 800,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
      }}
      onClick={onClose}
      data-testid="modal-session-detail"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: C.ink,
          border: `1px solid ${C.seam}`,
          borderTop: `3px solid ${meta.color}`,
          borderRadius: "16px 16px 0 0",
          width: "100%",
          maxWidth: 520,
          maxHeight: "90vh",
          overflowY: "auto",
          // Bottom padding respects the iOS home-indicator safe area so
          // primary CTAs at the bottom of the session sheet stay tappable.
          padding: "20px 20px calc(20px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {meta.needsLocation ? (
                <MapPin style={{ width: 16, height: 16, color: meta.color, strokeWidth: 1.6 }} />
              ) : meta.needsMeetingUrl ? (
                <Video style={{ width: 16, height: 16, color: meta.color, strokeWidth: 1.6 }} />
              ) : (
                <Ic n="check" sz={16} col={meta.color} />
              )}
              <span
                style={{
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 16,
                  color: C.t1,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
                data-testid="text-detail-type"
              >
                {meta.label}
              </span>
            </div>
            {session.coachDisplayName && (
              <span style={{ fontSize: 12, color: C.t4 }} data-testid="text-detail-coach-name">
                with {session.coachDisplayName}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {isPaid && (
              <span
                data-testid="badge-detail-paid"
                style={{
                  padding: "2px 8px",
                  borderRadius: 4,
                  background: tint(C.emerald, 13),
                  color: C.emerald,
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                PAID
              </span>
            )}
            <span
              data-testid="badge-detail-status"
              style={{
                padding: "3px 8px",
                borderRadius: 4,
                background: tint(statusColor, 13),
                color: statusColor,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              {statusLabel}
            </span>
            <button
              type="button"
              onClick={onClose}
              data-testid="button-close-detail"
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 4,
                color: C.t4,
              }}
            >
              <X style={{ width: 18, height: 18 }} />
            </button>
          </div>
        </div>

        {/* When */}
        <div
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 10,
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <span style={{ fontSize: 10, color: C.t5, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
            WHEN
          </span>
          <span style={{ fontSize: 14, color: C.t1 }} data-testid="text-detail-when">
            {date
              ? `${fmtDayLong(date)} · ${fmtTime(date)}`
              : "Not yet scheduled"}
            <span style={{ color: C.t4, marginLeft: 6 }}>· {session.durationMinutes}m</span>
            {session.rateCents != null && session.rateCents > 0 && (
              <span style={{ color: C.t4, marginLeft: 6 }}>· ${Math.round(session.rateCents / 100)}</span>
            )}
          </span>
        </div>

        {/* Location (in-person) */}
        {meta.needsLocation && session.location && (
          <div
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
            data-testid="block-detail-location"
          >
            <span style={{ fontSize: 10, color: C.t5, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
              WHERE
            </span>
            <span style={{ fontSize: 14, color: C.t1 }}>{session.location}</span>
          </div>
        )}

        {/* Athlete booking note */}
        {session.note && (
          <div
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <span style={{ fontSize: 10, color: C.t5, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
              YOUR NOTE
            </span>
            <p style={{ fontSize: 13, color: C.t2, fontStyle: "italic", lineHeight: 1.45, margin: 0 }} data-testid="text-detail-note">
              "{session.note}"
            </p>
          </div>
        )}

        {/* Coach recap (completed) */}
        {session.athleteRecap && session.status === "completed" && (
          <div
            data-testid="card-detail-recap"
            style={{
              background: tint(C.sapphire, 8),
              border: `1px solid ${tint(C.sapphire, 25)}`,
              borderRadius: 10,
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              data-testid="button-toggle-recap"
              onClick={() => setRecapExpanded((v) => !v)}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: "10px 12px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Ic n="pencil" sz={11} col={C.sapphire} />
                <span style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: "0.14em",
                  color: C.sapphire, textTransform: "uppercase",
                  fontFamily: "'DM Sans',sans-serif",
                }}>
                  {recapExpanded ? "Hide Coach Recap" : "View Coach Recap"}
                </span>
              </div>
              <Ic n={recapExpanded ? "chevD" : "chevR"} sz={11} col={C.sapphire} />
            </button>
            {recapExpanded && (
              <p
                data-testid="text-detail-recap"
                style={{
                  fontSize: 12, color: C.t2, lineHeight: 1.55,
                  fontFamily: "'DM Sans',sans-serif",
                  padding: "0 12px 12px",
                  margin: 0,
                }}
              >
                {session.athleteRecap}
              </p>
            )}
          </div>
        )}

        {/* Pay now */}
        {needsPayment && session.rateCents != null && (
          <button
            type="button"
            onClick={() => payMutation.mutate()}
            disabled={payMutation.isPending}
            data-testid="button-detail-pay"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "12px 16px",
              borderRadius: 10,
              background: C.volt,
              color: C.ink,
              border: "none",
              fontFamily: "'Rajdhani',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              cursor: payMutation.isPending ? "not-allowed" : "pointer",
              opacity: payMutation.isPending ? 0.7 : 1,
            }}
          >
            {payMutation.isPending ? <Dots size={6} color={C.ink} /> : (
              <>
                <Ic n="scale" sz={13} col={C.ink} />
                Pay ${Math.round(session.rateCents / 100)}
              </>
            )}
          </button>
        )}

        {/* Join Meeting (confirmed virtual) */}
        {session.status === "confirmed" && session.meetingUrl && (
          <a
            href={session.meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="link-detail-meeting"
            style={primaryLinkStyle(C.sapphire)}
          >
            <Video style={{ width: 14, height: 14, strokeWidth: 1.6 }} />
            Join Meeting
          </a>
        )}

        {/* Open in Maps (confirmed in-person with location) */}
        {session.status === "confirmed" && session.location && meta.needsLocation && (
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(session.location)}`}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="link-detail-maps"
            style={primaryLinkStyle(C.orchid)}
          >
            <MapPin style={{ width: 14, height: 14, strokeWidth: 1.6 }} />
            Open in Maps
          </a>
        )}

        {/* Add to Google / Apple Calendar — confirmed sessions only */}
        {session.status === "confirmed" && session.scheduledAt && (
          <a
            href={`/api/sessions/${session.id}/calendar.ics`}
            data-testid="link-detail-add-to-calendar"
            style={primaryLinkStyle(C.emerald)}
          >
            <Calendar style={{ width: 14, height: 14, strokeWidth: 1.6 }} />
            Add to Calendar
          </a>
        )}

        {/* Pending reschedule banner */}
        {hasPendingReschedule && proposedDate && (
          <div
            data-testid="banner-reschedule-pending"
            style={{
              background: tint(C.amber, 10),
              border: `1px solid ${tint(C.amber, 30)}`,
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <CalendarClock style={{ width: 13, height: 13, color: C.amber, strokeWidth: 1.8 }} />
              <span
                style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: "0.14em",
                  color: C.amber, textTransform: "uppercase",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                Reschedule Pending
              </span>
            </div>
            <span style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }} data-testid="text-reschedule-proposed">
              You asked to move this to {fmtDayLong(proposedDate)} at {fmtTime(proposedDate)}
              {session.proposedDurationMinutes != null && session.proposedDurationMinutes !== session.durationMinutes
                ? ` (${session.proposedDurationMinutes}m)`
                : ""}.
              Your coach hasn't responded yet.
            </span>
            <button
              type="button"
              onClick={() => withdrawRescheduleMutation.mutate()}
              disabled={withdrawRescheduleMutation.isPending}
              data-testid="button-withdraw-reschedule"
              style={{
                alignSelf: "flex-start",
                marginTop: 4,
                background: "transparent",
                border: `1px solid ${tint(C.amber, 30)}`,
                color: C.amber,
                borderRadius: 6,
                padding: "5px 10px",
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                fontFamily: "'DM Sans',sans-serif",
                cursor: withdrawRescheduleMutation.isPending ? "not-allowed" : "pointer",
                opacity: withdrawRescheduleMutation.isPending ? 0.6 : 1,
              }}
            >
              {withdrawRescheduleMutation.isPending ? <Dots size={5} color={C.amber} /> : "Withdraw Request"}
            </button>
          </div>
        )}

        {/* Request reschedule (confirmed, no pending request, not in past) */}
        {canRequestReschedule && !rescheduleOpen && (
          <button
            type="button"
            onClick={() => {
              setRescheduleForm({
                proposedScheduledAt: defaultRescheduleDate,
                proposedDurationMinutes: String(session.durationMinutes ?? 60),
                proposedNote: "",
              });
              setRescheduleOpen(true);
            }}
            data-testid="button-request-reschedule"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "10px 14px",
              borderRadius: 10,
              border: `1px solid ${tint(C.amber, 30)}`,
              background: tint(C.amber, 10),
              color: C.amber,
              fontFamily: "'DM Sans',sans-serif",
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            <CalendarClock style={{ width: 13, height: 13, strokeWidth: 1.8 }} />
            Request Reschedule
          </button>
        )}

        {/* Inline reschedule form */}
        {canRequestReschedule && rescheduleOpen && (
          <div
            data-testid="form-reschedule"
            style={{
              background: C.ink2,
              border: `1px solid ${tint(C.amber, 30)}`,
              borderRadius: 10,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <span style={{ fontSize: 10, color: C.amber, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
              Propose a new time
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Label color={C.t5}>Date &amp; Time</Label>
              <input
                type="datetime-local"
                value={rescheduleForm.proposedScheduledAt}
                onChange={(e) => setRescheduleForm({ ...rescheduleForm, proposedScheduledAt: e.target.value })}
                data-testid="input-reschedule-datetime"
                style={rescheduleInputStyle()}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Label color={C.t5}>Duration (minutes)</Label>
              <input
                type="number"
                min={5}
                step={5}
                value={rescheduleForm.proposedDurationMinutes}
                onChange={(e) => setRescheduleForm({ ...rescheduleForm, proposedDurationMinutes: e.target.value })}
                data-testid="input-reschedule-duration"
                style={rescheduleInputStyle()}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Label color={C.t5}>Note (optional)</Label>
              <textarea
                value={rescheduleForm.proposedNote}
                onChange={(e) => setRescheduleForm({ ...rescheduleForm, proposedNote: e.target.value })}
                rows={2}
                placeholder="Why you'd like to move it"
                data-testid="input-reschedule-note"
                style={{ ...rescheduleInputStyle(), resize: "vertical", lineHeight: 1.45 }}
              />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => setRescheduleOpen(false)}
                data-testid="button-reschedule-cancel"
                style={{
                  flex: "0 0 auto",
                  background: "transparent",
                  border: `1px solid ${C.seam}`,
                  color: C.t3,
                  borderRadius: 8,
                  padding: "9px 14px",
                  fontFamily: "'DM Sans',sans-serif",
                  fontWeight: 700,
                  fontSize: 11,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(rescheduleForm.proposedScheduledAt);
                  if (isNaN(d.getTime())) {
                    toast({ title: "Invalid date", variant: "destructive" });
                    return;
                  }
                  const dur = parseInt(rescheduleForm.proposedDurationMinutes, 10);
                  if (!Number.isFinite(dur) || dur <= 0) {
                    toast({ title: "Invalid duration", variant: "destructive" });
                    return;
                  }
                  requestRescheduleMutation.mutate({
                    proposedScheduledAt: d.toISOString(),
                    proposedDurationMinutes: dur,
                    proposedNote: rescheduleForm.proposedNote.trim(),
                  });
                }}
                disabled={requestRescheduleMutation.isPending}
                data-testid="button-reschedule-submit"
                style={{
                  flex: 1,
                  background: C.amber,
                  border: "none",
                  color: C.ink,
                  borderRadius: 8,
                  padding: "9px 14px",
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  cursor: requestRescheduleMutation.isPending ? "not-allowed" : "pointer",
                  opacity: requestRescheduleMutation.isPending ? 0.7 : 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                {requestRescheduleMutation.isPending ? <Dots size={5} color={C.ink} /> : "Send Request"}
              </button>
            </div>
          </div>
        )}

        {/* Cancel (only pending requests can be self-cancelled by athlete) */}
        {session.status === "requested" && (
          <button
            type="button"
            onClick={() => cancelMutation.mutate()}
            disabled={cancelMutation.isPending}
            data-testid="button-detail-cancel"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "10px 14px",
              borderRadius: 10,
              border: `1px solid ${tint(C.crimson, 30)}`,
              background: tint(C.crimson, 10),
              color: C.crimson,
              fontFamily: "'DM Sans',sans-serif",
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              cursor: cancelMutation.isPending ? "not-allowed" : "pointer",
              opacity: cancelMutation.isPending ? 0.6 : 1,
            }}
          >
            {cancelMutation.isPending ? <Dots size={5} color={C.crimson} /> : (
              <>
                <X style={{ width: 12, height: 12, strokeWidth: 2 }} />
                Cancel Request
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function rescheduleInputStyle(): React.CSSProperties {
  return {
    background: C.ink,
    border: `1px solid ${C.seam}`,
    borderRadius: 8,
    color: C.t1,
    padding: "9px 11px",
    fontSize: 13,
    fontFamily: "'DM Sans',sans-serif",
    width: "100%",
    outline: "none",
  };
}

function primaryLinkStyle(color: string): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "10px 14px",
    borderRadius: 10,
    background: tint(color, 13),
    color,
    border: `1px solid ${tint(color, 30)}`,
    fontSize: 13,
    fontWeight: 600,
    fontFamily: "'DM Sans',sans-serif",
    textDecoration: "none",
  };
}
