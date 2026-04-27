import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import type { CSSProperties } from "react";

interface CoachAlert {
  id: number;
  coachUserId: string;
  clientUserId: string;
  type: string;
  severity: string;
  message: string | null;
  suggestedAction: string | null;
  payload: Record<string, unknown> | null;
  resolved: boolean;
  snoozedUntil: string | null;
  createdAt: string | null;
}

interface CoachBriefing {
  id: number;
  body: string;
  briefingDate: string;
  generatedAt: string | null;
}

interface CoachClientRow {
  clientUserId: string;
  displayName: string | null;
  totalWorkouts: number;
  lastWorkout: string | null;
}

const ALERT_LABEL: Record<string, string> = {
  hrv: "Recovery",
  nutrition: "Nutrition",
  missed: "Missed Sessions",
  pain: "Pain Report",
  pr: "Personal Record",
  billing: "Billing",
  pain_reported: "Pain Report",
  rough_session: "Rough Session",
  checkin_response: "Check-In",
  session_reschedule: "Reschedule Request",
};

function accentFor(type: string): string {
  switch (type) {
    case "missed":
    case "pain":
    case "pain_reported":
      return C.crimson;
    case "hrv":
    case "rough_session":
      return C.amber;
    case "nutrition":
      return C.sapphire;
    case "billing":
    case "pr":
      return C.volt;
    case "checkin_response":
      return C.orchid;
    case "session_reschedule":
      return C.amber;
    default:
      return C.t4;
  }
}

function iconFor(type: string): string {
  switch (type) {
    case "missed":
    case "pain":
    case "pain_reported":
      return "heart";
    case "hrv":
    case "rough_session":
      return "moon";
    case "nutrition":
      return "drop";
    case "billing":
      return "scale";
    case "pr":
      return "trophy";
    case "checkin_response":
      return "calendar";
    case "session_reschedule":
      return "calendar";
    default:
      return "activity";
  }
}

function formatToday(): string {
  const d = new Date();
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }).toUpperCase();
}

const cardStyle: CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};

const ctaStyle: CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  fontSize: 12,
  border: "none",
  cursor: "pointer",
};

const ghostStyle: CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "8px 12px",
  fontFamily: "'DM Sans',sans-serif",
  fontWeight: 600,
  fontSize: 11,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
};

interface ProgressionSuggestion {
  id: number;
  clientName: string;
  clientUserId: string;
  liftLabel: string;
  suggestionType: string;
  currentWeight: number | null;
  proposedWeight: number | null;
  proposedReps: number | null;
  reasoning: string;
  confidence: number;
  status: string;
}

export default function CoachCommandCenter() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const briefingQuery = useQuery<CoachBriefing>({ queryKey: ["/api/coach/briefing"] });
  const alertsQuery = useQuery<CoachAlert[]>({ queryKey: ["/api/coach/alerts"] });
  const clientsQuery = useQuery<CoachClientRow[]>({ queryKey: ["/api/coach/clients"] });
  const suggestionsCountQuery = useQuery<ProgressionSuggestion[]>({
    queryKey: ["/api/coach/progression/suggestions", "pending", "limit", 3],
    queryFn: async () => {
      const res = await fetch(`/api/coach/progression/suggestions?status=pending&limit=3`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load suggestions");
      return res.json();
    },
  });

  const regenerateBriefing = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/briefing/regenerate");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/briefing"] });
      toast({ title: "Briefing refreshed" });
    },
    onError: (e: Error) => toast({ title: "Couldn't refresh briefing", description: e.message, variant: "destructive" }),
  });

  const triggerScan = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/alerts/scan");
      return res.json();
    },
    onSuccess: (data: { scanned: number; emitted: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: `Scan complete`, description: `${data.scanned} clients · ${data.emitted} new alerts` });
    },
  });

  const resolveAlert = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/coach/alerts/${id}/resolve`, { resolution: "resolved" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: "Alert resolved" });
    },
  });

  const snoozeAlert = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/coach/alerts/${id}/snooze`, { hours: 24 });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: "Snoozed for 24h" });
    },
  });

  const openAlerts = (alertsQuery.data || []).filter(a => !a.resolved && (!a.snoozedUntil || new Date(a.snoozedUntil) < new Date()));
  const clientCount = clientsQuery.data?.length || 0;
  const pendingApprovals = suggestionsCountQuery.data?.length || 0;
  const atRiskCount = openAlerts.filter(a => {
    const acc = accentFor(a.type);
    return acc === C.crimson || acc === C.amber;
  }).length;

  const QUICK_ACTIONS: { label: string; icon: string; color: string; testId: string; onClick: () => void }[] = [
    { label: "Triage", icon: "activity", color: C.amber, testId: "action-triage", onClick: () => setLocation("/coach/triage") },
    { label: "Broadcast", icon: "menu", color: C.orchid, testId: "action-broadcast", onClick: () => setLocation("/coach/broadcast") },
    { label: "Form Audit", icon: "cpu", color: C.sapphire, testId: "action-formaudit", onClick: () => setLocation("/coach/form-audit") },
    { label: "Roster", icon: "person", color: C.volt, testId: "action-roster", onClick: () => setLocation("/coach/roster") },
  ];

  return (
    <div style={{ background: C.ink, minHeight: "100%" }}>
      <div className="max-w-lg mx-auto px-4 pt-6 pb-8" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {/* Header */}
        <div data-testid="header-command-center">
          <Label color={C.t4}>{formatToday()}</Label>
          <h1 style={{
            fontFamily: "'Rajdhani',sans-serif",
            fontWeight: 700,
            fontSize: 44,
            lineHeight: 0.95,
            letterSpacing: "-0.01em",
            color: C.t1,
            marginTop: 8,
          }}>
            COMMAND<br />
            <span style={{ color: C.volt }}>CENTER</span>
          </h1>
        </div>

        {/* Stat tiles — Active / Pending Approvals / At-Risk */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
          <StatTile label="Active" value={clientCount} color={C.t1} testId="stat-clients" />
          <StatTile label="Pending Approvals" value={pendingApprovals} color={pendingApprovals > 0 ? C.volt : C.t1} testId="stat-pending-approvals" />
          <StatTile label="At-Risk" value={atRiskCount} color={atRiskCount > 0 ? C.crimson : C.t1} testId="stat-at-risk" />
        </div>

        {/* AI Daily Briefing — featured card with gradient accent line */}
        <div style={{ ...cardStyle, position: "relative", overflow: "hidden" }} data-testid="card-briefing">
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, height: 1.5,
            background: C.volt,
          }} />
          <div style={{ padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Ic n="bolt" sz={14} col={C.volt} />
                <Label color={C.volt}>VOLT AI Morning Briefing</Label>
              </div>
              <button
                type="button"
                onClick={() => regenerateBriefing.mutate()}
                disabled={regenerateBriefing.isPending}
                data-testid="button-regenerate-briefing"
                style={{
                  background: "transparent", border: "none", cursor: "pointer",
                  padding: 4, color: C.volt, opacity: regenerateBriefing.isPending ? 0.5 : 1,
                }}
                aria-label="Regenerate briefing"
              >
                {regenerateBriefing.isPending ? <Dots size={5} /> : <Ic n="refresh" sz={14} col={C.volt} />}
              </button>
            </div>
            <div
              style={{
                fontFamily: "'DM Sans',sans-serif",
                fontSize: 13,
                lineHeight: 1.55,
                color: C.t2,
                whiteSpace: "pre-wrap",
                maxHeight: 256,
                overflowY: "auto",
              }}
              data-testid="text-briefing-body"
            >
              {briefingQuery.isLoading || regenerateBriefing.isPending ? (
                <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><Dots /></div>
              ) : (
                briefingQuery.data?.body || "Generating today's briefing…"
              )}
            </div>
          </div>
        </div>

        {/* Auto-Regulation Alerts */}
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Ic n="activity" sz={11} col={C.t4} />
              <Label>Auto-Regulation Alerts</Label>
            </div>
            <button
              type="button"
              onClick={() => triggerScan.mutate()}
              disabled={triggerScan.isPending}
              data-testid="button-rescan-alerts"
              style={{
                background: "transparent", border: "none", cursor: "pointer",
                color: C.t3, fontSize: 11, fontWeight: 600,
                fontFamily: "'DM Sans',sans-serif", letterSpacing: "0.05em",
                textTransform: "uppercase",
                display: "inline-flex", alignItems: "center", gap: 6,
              }}
            >
              {triggerScan.isPending ? <Dots size={5} /> : "Rescan now"}
            </button>
          </div>

          {alertsQuery.isLoading ? (
            <div style={{ ...cardStyle, padding: 20, display: "flex", justifyContent: "center" }}><Dots /></div>
          ) : openAlerts.length === 0 ? (
            <div style={{ ...cardStyle, padding: 16, display: "flex", alignItems: "center", gap: 10 }} data-testid="empty-alerts">
              <Ic n="check" sz={14} col={C.emerald} />
              <span style={{ color: C.t3, fontSize: 13, fontFamily: "'DM Sans',sans-serif" }}>
                All clear. No open alerts on your roster.
              </span>
            </div>
          ) : (
            openAlerts.map(a => {
              const accent = accentFor(a.type);
              const payload = (a.payload ?? {}) as {
                target?: string;
                sessionId?: number;
                proposedScheduledAt?: string;
              };
              const isTrainerBilling = a.type === "billing" && payload.target === "trainer";
              const isReschedule = a.type === "session_reschedule" && typeof payload.sessionId === "number";
              const clientName = isTrainerBilling
                ? "Trainer Billing"
                : (clientsQuery.data?.find(c => c.clientUserId === a.clientUserId)?.displayName || "Client");
              const targetHref = isTrainerBilling
                ? "/coach/billing"
                : isReschedule
                ? `/coach/schedule?session=${payload.sessionId}`
                : `/coach/client/${a.clientUserId}`;
              let proposedLabel: string | null = null;
              if (isReschedule && payload.proposedScheduledAt) {
                const d = new Date(payload.proposedScheduledAt);
                if (!isNaN(d.getTime())) {
                  proposedLabel = d.toLocaleDateString("en-US", {
                    weekday: "short", month: "short", day: "numeric",
                    hour: "numeric", minute: "2-digit",
                  });
                }
              }

              return (
                <div
                  key={a.id}
                  data-testid={`alert-${a.id}`}
                  style={{
                    ...cardStyle,
                    borderLeft: `3px solid ${accent}`,
                    padding: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setLocation(targetHref)}
                      data-testid={`alert-client-${a.id}`}
                      style={{
                        background: "transparent", border: "none", padding: 0, cursor: "pointer",
                        textAlign: "left",
                        color: C.t1, fontSize: 14, fontWeight: 700,
                        fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      {clientName}
                    </button>
                    <div style={{
                      background: tint(accent, 13),
                      color: accent,
                      padding: "2px 8px",
                      borderRadius: 4,
                      fontSize: 9,
                      fontWeight: 700,
                      letterSpacing: "0.16em",
                      textTransform: "uppercase",
                      fontFamily: "'DM Sans',sans-serif",
                      flexShrink: 0,
                    }}>
                      {ALERT_LABEL[a.type] || a.type}
                    </div>
                  </div>
                  <div
                    data-testid={`alert-message-${a.id}`}
                    style={{
                      display: "flex", alignItems: "flex-start", gap: 6,
                      color: C.t2, fontSize: 12, lineHeight: 1.45,
                      fontFamily: "'DM Sans',sans-serif",
                    }}
                  >
                    <Ic n={iconFor(a.type)} sz={12} col={accent} sx={{ marginTop: 2 }} />
                    <span>{a.message || "Alert flagged"}</span>
                  </div>
                  {proposedLabel && (
                    <button
                      type="button"
                      onClick={() => setLocation(targetHref)}
                      data-testid={`button-open-session-${a.id}`}
                      style={{
                        alignSelf: "flex-start",
                        background: tint(accent, 13),
                        color: accent,
                        border: `1px solid ${tint(accent, 28)}`,
                        borderRadius: 6,
                        padding: "6px 10px",
                        fontSize: 11,
                        fontWeight: 700,
                        fontFamily: "'DM Sans',sans-serif",
                        cursor: "pointer",
                        display: "inline-flex", alignItems: "center", gap: 6,
                      }}
                    >
                      <Ic n="calendar" sz={11} col={accent} />
                      Proposed: {proposedLabel} → Open Session
                    </button>
                  )}
                  {a.suggestedAction && (
                    <div style={{
                      color: C.t4, fontSize: 11, fontStyle: "italic",
                      fontFamily: "'DM Sans',sans-serif",
                    }}>
                      → {a.suggestedAction}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, paddingTop: 4, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => resolveAlert.mutate(a.id)}
                      disabled={resolveAlert.isPending}
                      data-testid={`button-resolve-${a.id}`}
                      style={{ ...ctaStyle, padding: "8px 14px", fontSize: 11, opacity: resolveAlert.isPending ? 0.5 : 1 }}
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => snoozeAlert.mutate(a.id)}
                      disabled={snoozeAlert.isPending}
                      data-testid={`button-snooze-${a.id}`}
                      style={{ ...ghostStyle, opacity: snoozeAlert.isPending ? 0.5 : 1 }}
                    >
                      <Ic n="moon" sz={11} col={C.t2} /> Snooze 24h
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>

        <PendingApprovalsSection setLocation={setLocation} />

        <CoachSessionsSection />

        {/* Quick Actions */}
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Label>Quick Actions</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
            {QUICK_ACTIONS.map(a => (
              <button
                key={a.label}
                onClick={a.onClick}
                data-testid={a.testId}
                className="hover-elevate active-elevate-2"
                style={{
                  ...cardStyle,
                  padding: "14px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <Ic n={a.icon} sz={18} col={a.color} />
                <span style={{
                  color: a.color,
                  fontSize: 13,
                  fontWeight: 700,
                  fontFamily: "'DM Sans',sans-serif",
                  letterSpacing: "0.02em",
                }}>{a.label}</span>
                <Ic n="chevR" sz={14} col={C.t4} sx={{ marginLeft: "auto" }} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function StatTile({
  label, value, color, testId,
}: {
  label: string;
  value: number | string;
  color: string;
  testId: string;
}) {
  return (
    <div style={{ ...cardStyle, padding: "14px 12px" }} data-testid={testId}>
      <Num size={28} color={color}>{value}</Num>
      <div style={{ marginTop: 8 }}>
        <Label>{label}</Label>
      </div>
    </div>
  );
}

interface CoachSessionRow {
  id: number;
  coachUserId: string;
  athleteUserId: string;
  type: string;
  status: string;
  note: string | null;
  coachNotes: string | null;
  athleteRecap: string | null;
  scheduledAt: string | null;
  durationMinutes: number;
  meetingUrl: string | null;
  rateCents: number | null;
  paymentStatus: string | null;
  recapSentAt: string | null;
  createdAt: string | null;
  coachInitiated: boolean | null;
  athleteDisplayName?: string;
}

function CoachSessionsSection() {
  const { toast } = useToast();

  const sessionsQuery = useQuery<CoachSessionRow[]>({
    queryKey: ["/api/coach/sessions"],
  });

  const updateSession = useMutation({
    mutationFn: async ({
      id, status, scheduledAt, meetingUrl, coachNotes, athleteRecap,
    }: { id: number; status?: string; scheduledAt?: string; meetingUrl?: string; coachNotes?: string; athleteRecap?: string }) => {
      const res = await apiRequest("PATCH", `/api/coach/sessions/${id}`, { status, scheduledAt, meetingUrl, coachNotes, athleteRecap });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      toast({ title: "Session updated" });
    },
    onError: (e: Error) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [scheduledAt, setScheduledAt] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [completingId, setCompletingId] = useState<number | null>(null);
  const [addingNotesId, setAddingNotesId] = useState<number | null>(null);
  const [recapNote, setRecapNote] = useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [addNotesCoachNotes, setAddNotesCoachNotes] = useState("");
  const [addNotesAthleteRecap, setAddNotesAthleteRecap] = useState("");

  // Exclude coach-initiated calendar events (created from /coach/schedule) — those
  // are not "requests" the coach needs to triage; they belong on the schedule page.
  const requested = (sessionsQuery.data ?? []).filter((s) => s.status === "requested" && !s.coachInitiated).slice(0, 5);
  const confirmed = (sessionsQuery.data ?? []).filter((s) => s.status === "confirmed" && !s.coachInitiated).slice(0, 5);
  const hasAny = requested.length > 0 || confirmed.length > 0;

  function fmtDate(date: string | null) {
    if (!date) return "—";
    return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  const statusColor = (s: string) =>
    s === "requested" ? C.amber : s === "confirmed" ? C.emerald : C.t4;

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }} data-testid="section-coach-sessions">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Ic n="calendar" sz={11} col={C.sapphire} />
          <Label>Session Requests</Label>
        </div>
        {(sessionsQuery.data?.length ?? 0) > 0 && (
          <span style={{ fontSize: 10, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
            {requested.length} pending · {confirmed.length} confirmed
          </span>
        )}
      </div>

      {sessionsQuery.isLoading ? (
        <div style={{ ...cardStyle, padding: 20, display: "flex", justifyContent: "center" }}><Dots /></div>
      ) : !hasAny ? (
        <div style={{ ...cardStyle, padding: 16, display: "flex", alignItems: "center", gap: 10 }} data-testid="empty-coach-sessions">
          <Ic n="check" sz={14} col={C.t5} />
          <span style={{ color: C.t3, fontSize: 13, fontFamily: "'DM Sans',sans-serif" }}>No active session requests.</span>
        </div>
      ) : (
        <>
          {requested.length > 0 && (
            <>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: C.amber, fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase" }}>
                Pending ({requested.length})
              </p>
              {requested.map((s) => <SessionCard key={s.id} s={s} confirmingId={confirmingId} setConfirmingId={setConfirmingId} scheduledAt={scheduledAt} setScheduledAt={setScheduledAt} meetingUrl={meetingUrl} setMeetingUrl={setMeetingUrl} completingId={completingId} setCompletingId={setCompletingId} recapNote={recapNote} setRecapNote={setRecapNote} privateNote={privateNote} setPrivateNote={setPrivateNote} addingNotesId={addingNotesId} setAddingNotesId={setAddingNotesId} addNotesCoachNotes={addNotesCoachNotes} setAddNotesCoachNotes={setAddNotesCoachNotes} addNotesAthleteRecap={addNotesAthleteRecap} setAddNotesAthleteRecap={setAddNotesAthleteRecap} updateSession={updateSession} fmtDate={fmtDate} statusColor={statusColor} cardStyle={cardStyle} ctaStyle={ctaStyle} ghostStyle={ghostStyle} />)}
            </>
          )}
          {confirmed.length > 0 && (
            <>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", color: C.emerald, fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase", marginTop: requested.length > 0 ? 6 : 0 }}>
                Confirmed ({confirmed.length})
              </p>
              {confirmed.map((s) => <SessionCard key={s.id} s={s} confirmingId={confirmingId} setConfirmingId={setConfirmingId} scheduledAt={scheduledAt} setScheduledAt={setScheduledAt} meetingUrl={meetingUrl} setMeetingUrl={setMeetingUrl} completingId={completingId} setCompletingId={setCompletingId} recapNote={recapNote} setRecapNote={setRecapNote} privateNote={privateNote} setPrivateNote={setPrivateNote} addingNotesId={addingNotesId} setAddingNotesId={setAddingNotesId} addNotesCoachNotes={addNotesCoachNotes} setAddNotesCoachNotes={setAddNotesCoachNotes} addNotesAthleteRecap={addNotesAthleteRecap} setAddNotesAthleteRecap={setAddNotesAthleteRecap} updateSession={updateSession} fmtDate={fmtDate} statusColor={statusColor} cardStyle={cardStyle} ctaStyle={ctaStyle} ghostStyle={ghostStyle} />)}
            </>
          )}
        </>
      )}
    </section>
  );
}

function SessionCard({
  s, confirmingId, setConfirmingId, scheduledAt, setScheduledAt, meetingUrl, setMeetingUrl,
  completingId, setCompletingId, recapNote, setRecapNote, privateNote, setPrivateNote,
  addingNotesId, setAddingNotesId, addNotesCoachNotes, setAddNotesCoachNotes,
  addNotesAthleteRecap, setAddNotesAthleteRecap,
  updateSession, fmtDate, statusColor, cardStyle, ctaStyle, ghostStyle,
}: {
  s: CoachSessionRow;
  confirmingId: number | null;
  setConfirmingId: (id: number | null) => void;
  scheduledAt: string;
  setScheduledAt: (v: string) => void;
  meetingUrl: string;
  setMeetingUrl: (v: string) => void;
  completingId: number | null;
  setCompletingId: (id: number | null) => void;
  recapNote: string;
  setRecapNote: (v: string) => void;
  privateNote: string;
  setPrivateNote: (v: string) => void;
  addingNotesId: number | null;
  setAddingNotesId: (id: number | null) => void;
  addNotesCoachNotes: string;
  setAddNotesCoachNotes: (v: string) => void;
  addNotesAthleteRecap: string;
  setAddNotesAthleteRecap: (v: string) => void;
  updateSession: ReturnType<typeof useMutation<unknown, Error, { id: number; status?: string; scheduledAt?: string; meetingUrl?: string; coachNotes?: string; athleteRecap?: string }>>;
  fmtDate: (d: string | null) => string;
  statusColor: (s: string) => string;
  cardStyle: React.CSSProperties;
  ctaStyle: React.CSSProperties;
  ghostStyle: React.CSSProperties;
}) {
  const accent = statusColor(s.status);
  const isConfirming = confirmingId === s.id;
  const isCompleting = completingId === s.id;
  const isAddingNotes = addingNotesId === s.id;

  const inputStyle: React.CSSProperties = {
    background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 6,
    color: C.t1, padding: "6px 10px", fontSize: 12, width: "100%",
    fontFamily: "'DM Sans',sans-serif",
  };
  const textareaStyle: React.CSSProperties = {
    ...inputStyle, resize: "vertical", lineHeight: 1.45, outline: "none",
  };

  return (
    <div
      key={s.id}
      data-testid={`coach-session-${s.id}`}
      style={{
        ...cardStyle,
        borderLeft: `3px solid ${accent}`,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
        <div>
          <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 13, color: C.t1, textTransform: "uppercase", letterSpacing: "0.04em" }}>
            {(({
              online: "Online Session",
              inperson: "In-Person Session",
              virtual_training: "Virtual Training",
              inperson_training: "In-Person Training",
              checkin: "Check-In",
              onboarding: "Onboarding",
              consultation: "Consultation",
            } as Record<string, string>)[s.type] ?? "Session")}
          </span>
          <p style={{ fontSize: 11, color: C.t3, marginTop: 1 }} data-testid={`text-athlete-name-${s.id}`}>
            from {s.athleteDisplayName ?? "Athlete"}
          </p>
          {s.note && (
            <p style={{ fontSize: 11, color: C.t4, marginTop: 2, fontStyle: "italic", lineHeight: 1.4 }}>"{s.note}"</p>
          )}
          {s.scheduledAt && (
            <p style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{fmtDate(s.scheduledAt)} · {s.durationMinutes} min</p>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
          {s.rateCents && s.rateCents > 0 && (
            s.paymentStatus === "paid" ? (
              <span data-testid={`badge-coach-paid-${s.id}`} style={{
                padding: "2px 7px", borderRadius: 4,
                background: tint(C.emerald, 13), color: C.emerald,
                fontSize: 9, fontWeight: 700, letterSpacing: "0.16em",
                textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
              }}>PAID</span>
            ) : (
              <span data-testid={`badge-coach-unpaid-${s.id}`} style={{
                padding: "2px 7px", borderRadius: 4,
                background: tint(C.amber, 13), color: C.amber,
                fontSize: 9, fontWeight: 700, letterSpacing: "0.16em",
                textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
              }}>UNPAID</span>
            )
          )}
          <span style={{
            padding: "2px 7px", borderRadius: 4,
            background: tint(accent, 13), color: accent,
            fontSize: 9, fontWeight: 700, letterSpacing: "0.16em",
            textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
          }}>
            {s.status}
          </span>
        </div>
      </div>

      {/* Existing coach notes & recap (coach-only view) */}
      {(s.coachNotes || s.athleteRecap) && !isAddingNotes && !isCompleting && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {s.coachNotes && (
            <div data-testid={`text-coach-notes-${s.id}`} style={{
              background: tint(C.volt, 8), border: `1px solid ${tint(C.volt, 20)}`,
              borderRadius: 6, padding: "8px 10px",
            }}>
              <Label color={C.volt}>Private notes</Label>
              <p style={{ fontSize: 11, color: C.t2, marginTop: 3, lineHeight: 1.4, fontFamily: "'DM Sans',sans-serif" }}>{s.coachNotes}</p>
            </div>
          )}
          {s.athleteRecap && (
            <div data-testid={`text-athlete-recap-${s.id}`} style={{
              background: tint(C.sapphire, 8), border: `1px solid ${tint(C.sapphire, 20)}`,
              borderRadius: 6, padding: "8px 10px",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <Label color={C.sapphire}>Athlete recap</Label>
                {s.recapSentAt && <Ic n="check" sz={10} col={C.sapphire} />}
              </div>
              <p style={{ fontSize: 11, color: C.t2, marginTop: 3, lineHeight: 1.4, fontFamily: "'DM Sans',sans-serif" }}>{s.athleteRecap}</p>
            </div>
          )}
        </div>
      )}

      {/* Confirm inline form */}
      {isConfirming && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)}
            data-testid={`input-schedule-${s.id}`} style={inputStyle} />
          <input type="url" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)}
            placeholder="Meeting URL (optional)" data-testid={`input-meeting-url-${s.id}`} style={inputStyle} />
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" disabled={!scheduledAt || updateSession.isPending}
              onClick={() => updateSession.mutate({ id: s.id, status: "confirmed", scheduledAt, meetingUrl: meetingUrl || undefined }, { onSuccess: () => setConfirmingId(null) })}
              data-testid={`button-confirm-session-${s.id}`}
              style={{ ...ctaStyle, flex: 1, padding: "8px 0", fontSize: 11, opacity: !scheduledAt || updateSession.isPending ? 0.5 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Ic n="check" sz={12} col={C.ink} /> Confirm
            </button>
            <button type="button" onClick={() => setConfirmingId(null)} style={{ ...ghostStyle, padding: "8px 10px" }}>Cancel</button>
          </div>
        </div>
      )}

      {/* Complete + Dual-note inline form */}
      {isCompleting && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Label color={C.t4}>Private notes (coach only)</Label>
            <textarea value={privateNote} onChange={(e) => setPrivateNote(e.target.value)}
              placeholder="Internal observations, cues to remember…" rows={2}
              data-testid={`input-private-note-${s.id}`} style={textareaStyle} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Label color={C.sapphire}>Athlete recap (sent to athlete)</Label>
            <textarea value={recapNote} onChange={(e) => setRecapNote(e.target.value)}
              placeholder="Great work today! Key focus areas: …" rows={3}
              data-testid={`input-recap-note-${s.id}`} style={{ ...textareaStyle, border: `1px solid ${tint(C.sapphire, 30)}` }} />
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" disabled={updateSession.isPending}
              onClick={() => updateSession.mutate(
                { id: s.id, status: "completed", coachNotes: privateNote, athleteRecap: recapNote },
                { onSuccess: () => { setCompletingId(null); setRecapNote(""); setPrivateNote(""); } }
              )}
              data-testid={`button-complete-session-${s.id}`}
              style={{ ...ctaStyle, flex: 1, padding: "8px 0", fontSize: 11, opacity: updateSession.isPending ? 0.5 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Ic n="check" sz={12} col={C.ink} />
              {recapNote.trim() ? "Complete & Send Recap" : "Mark Complete"}
            </button>
            <button type="button" onClick={() => { setCompletingId(null); setRecapNote(""); setPrivateNote(""); }}
              style={{ ...ghostStyle, padding: "8px 10px" }}>Cancel</button>
          </div>
        </div>
      )}

      {/* Add / Edit notes form (for confirmed sessions, without changing status) */}
      {isAddingNotes && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Label color={C.t4}>Private notes (coach only)</Label>
            <textarea value={addNotesCoachNotes} onChange={(e) => setAddNotesCoachNotes(e.target.value)}
              placeholder="Internal observations…" rows={2}
              data-testid={`input-add-private-note-${s.id}`} style={textareaStyle} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Label color={C.sapphire}>Athlete recap (sent to athlete)</Label>
            <textarea value={addNotesAthleteRecap} onChange={(e) => setAddNotesAthleteRecap(e.target.value)}
              placeholder="Notes to share with the athlete…" rows={3}
              data-testid={`input-add-athlete-recap-${s.id}`} style={{ ...textareaStyle, border: `1px solid ${tint(C.sapphire, 30)}` }} />
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" disabled={updateSession.isPending}
              onClick={() => updateSession.mutate(
                { id: s.id, coachNotes: addNotesCoachNotes, athleteRecap: addNotesAthleteRecap },
                { onSuccess: () => { setAddingNotesId(null); setAddNotesCoachNotes(""); setAddNotesAthleteRecap(""); } }
              )}
              data-testid={`button-save-notes-${s.id}`}
              style={{ ...ctaStyle, flex: 1, padding: "8px 0", fontSize: 11, opacity: updateSession.isPending ? 0.5 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              {addNotesAthleteRecap.trim() ? "Save & Send Recap" : "Save Notes"}
            </button>
            <button type="button" onClick={() => { setAddingNotesId(null); setAddNotesCoachNotes(""); setAddNotesAthleteRecap(""); }}
              style={{ ...ghostStyle, padding: "8px 10px" }}>Cancel</button>
          </div>
        </div>
      )}

      {/* Action buttons */}
      {!isConfirming && !isCompleting && !isAddingNotes && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {s.status === "requested" && (
            <button type="button" onClick={() => { setConfirmingId(s.id); setScheduledAt(""); setMeetingUrl(""); }}
              data-testid={`button-open-confirm-${s.id}`}
              style={{ ...ctaStyle, padding: "8px 14px", fontSize: 11, display: "flex", alignItems: "center", gap: 6 }}>
              <Ic n="calendar" sz={12} col={C.ink} /> Confirm
            </button>
          )}
          {s.status === "requested" && (
            <button type="button" onClick={() => updateSession.mutate({ id: s.id, status: "declined" })}
              disabled={updateSession.isPending} data-testid={`button-decline-session-${s.id}`}
              style={{ ...ghostStyle, opacity: updateSession.isPending ? 0.5 : 1 }}>
              Decline
            </button>
          )}
          {s.status === "confirmed" && (
            <>
              <button type="button" onClick={() => { setCompletingId(s.id); setRecapNote(""); setPrivateNote(""); }}
                data-testid={`button-open-complete-${s.id}`}
                style={{ ...ctaStyle, padding: "8px 14px", fontSize: 11, display: "flex", alignItems: "center", gap: 6 }}>
                <Ic n="check" sz={12} col={C.ink} /> Mark Complete
              </button>
              <button type="button"
                onClick={() => { setAddingNotesId(s.id); setAddNotesCoachNotes(s.coachNotes ?? ""); setAddNotesAthleteRecap(s.athleteRecap ?? ""); }}
                data-testid={`button-add-notes-${s.id}`}
                style={{ ...ghostStyle }}>
                <Ic n="pencil" sz={11} col={C.t2} /> Notes
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function confidenceColor(c: number): string {
  if (c >= 92) return C.emerald;
  if (c >= 80) return C.volt;
  if (c >= 70) return C.amber;
  return C.t4;
}

function PendingApprovalsSection({ setLocation }: { setLocation: (s: string) => void }) {
  const { toast } = useToast();
  const suggestionsQuery = useQuery<ProgressionSuggestion[]>({
    queryKey: ["/api/coach/progression/suggestions", "pending", "limit", 3],
    queryFn: async () => {
      const res = await fetch(`/api/coach/progression/suggestions?status=pending&limit=3`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load suggestions");
      return res.json();
    },
  });
  const scanProgression = useMutation<{ emitted?: number }, Error, void>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/progression/scan");
      return (await res.json()) as { emitted?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "AI scan complete", description: `${r?.emitted ?? 0} new progression suggestions` });
    },
  });
  const approveOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Pushed to client" });
    },
  });
  const dismissOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/dismiss`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Dismissed" });
    },
  });

  const suggestions = (suggestionsQuery.data ?? []).slice(0, 3);

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }} data-testid="section-pending-approvals">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Ic n="bolt" sz={11} col={C.volt} />
          <Label>Pending AI Approvals</Label>
        </div>
        <button
          type="button"
          onClick={() => setLocation("/coach/approvals")}
          data-testid="button-view-all-approvals"
          style={{
            background: "transparent", border: "none", cursor: "pointer",
            color: C.volt, fontSize: 11, fontWeight: 600,
            letterSpacing: "0.14em", textTransform: "uppercase",
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          View all
        </button>
      </div>

      {suggestionsQuery.isLoading ? (
        <div style={{ ...cardStyle, padding: 20, display: "flex", justifyContent: "center" }}><Dots /></div>
      ) : suggestions.length === 0 ? (
        <div style={{ ...cardStyle, padding: 16, display: "flex", flexDirection: "column", gap: 10 }} data-testid="card-approvals-empty">
          <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, fontFamily: "'DM Sans',sans-serif" }}>
            No new progression suggestions. Run a scan to evaluate the latest sessions.
          </div>
          <button
            type="button"
            onClick={() => scanProgression.mutate()}
            disabled={scanProgression.isPending}
            data-testid="button-scan-progression"
            style={{ ...ghostStyle, alignSelf: "flex-start", opacity: scanProgression.isPending ? 0.5 : 1 }}
          >
            {scanProgression.isPending ? <Dots size={5} /> : <Ic n="refresh" sz={11} col={C.t2} />}
            {scanProgression.isPending ? "Scanning…" : "Scan progressions"}
          </button>
        </div>
      ) : (
        suggestions.map(s => {
          const accent = confidenceColor(s.confidence);
          return (
            <div
              key={s.id}
              data-testid={`card-approval-${s.id}`}
              style={{
                ...cardStyle,
                borderLeft: `3px solid ${accent}`,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    data-testid={`text-approval-client-${s.id}`}
                    style={{
                      color: C.t1, fontSize: 13, fontWeight: 700,
                      fontFamily: "'DM Sans',sans-serif",
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}
                  >
                    {s.clientName}
                  </div>
                  <div
                    data-testid={`text-approval-change-${s.id}`}
                    style={{
                      color: accent, fontSize: 12, marginTop: 2,
                      fontFamily: "'DM Sans',sans-serif",
                    }}
                  >
                    {s.liftLabel}: {s.currentWeight ?? "—"} → {s.proposedWeight ?? "—"} lbs ({s.proposedReps} reps)
                  </div>
                  <div style={{
                    color: C.t4, fontSize: 11, fontStyle: "italic", marginTop: 4,
                    fontFamily: "'DM Sans',sans-serif",
                  }}>
                    {s.reasoning}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <Num size={18} color={accent}>{s.confidence}</Num>
                  <div style={{ marginTop: 4 }}>
                    <Label>Confidence</Label>
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => approveOne.mutate(s.id)}
                  disabled={approveOne.isPending}
                  data-testid={`button-approve-${s.id}`}
                  style={{ ...ctaStyle, flex: 1, padding: "8px 12px", fontSize: 11, opacity: approveOne.isPending ? 0.5 : 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                >
                  <Ic n="check" sz={12} col={C.ink} /> Approve & Push
                </button>
                <button
                  type="button"
                  onClick={() => setLocation(`/coach/approvals?edit=${s.id}`)}
                  data-testid={`button-edit-${s.id}`}
                  style={ghostStyle}
                >
                  <Ic n="pencil" sz={11} col={C.t2} /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => dismissOne.mutate(s.id)}
                  disabled={dismissOne.isPending}
                  data-testid={`button-dismiss-${s.id}`}
                  style={{ ...ghostStyle, padding: "8px 10px", opacity: dismissOne.isPending ? 0.5 : 1 }}
                  aria-label="Dismiss"
                >
                  <Ic n="close" sz={11} col={C.t2} />
                </button>
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
