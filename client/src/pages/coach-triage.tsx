/**
 * client/src/pages/coach-triage.tsx
 *
 * Page: Coach Triage. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, Inbox, Sparkles, AlertTriangle, CheckCircle2, MessageCircle, User } from "lucide-react";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import { CoachEmptyState } from "@/components/coach-empty-state";
import { CoachDataNotice } from "@/components/coach-data-notice";
import { asDate } from "@/lib/dates";

type ThreadStatus = "escalated" | "auto_handled" | "resolved";

interface ThreadRow {
  id: number;
  coachUserId: string;
  clientUserId: string;
  clientName: string;
  subject: string | null;
  status: ThreadStatus;
  origin: string;
  classification: string | null;
  classificationReason: string | null;
  lastMessageAt: string | null;
  messageCount: number;
  lastMessage: { senderRole: string; body: string; createdAt: string | null } | null;
}

interface ThreadDetail {
  thread: ThreadRow;
  messages: Array<{ id: number; senderRole: string; body: string; createdAt: string | null }>;
  clientName: string;
}

function timeAgo(date: string | null): string {
  if (!date) return "—";
  const diff = Date.now() - asDate(date).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function statusAccent(status: ThreadStatus, classification: string | null): string {
  if (status === "escalated") {
    if (classification) {
      const c = classification.toLowerCase();
      if (c.includes("recovery") || c.includes("sleep") || c.includes("stress")) return C.amber;
      if (c.includes("nutrition") || c.includes("biometric") || c.includes("body")) return C.sapphire;
    }
    return C.crimson;
  }
  if (status === "auto_handled") return C.orchid;
  return C.t5;
}

function StatusPill({ status }: { status: ThreadStatus }) {
  const map: Record<ThreadStatus, { label: string; col: string }> = {
    escalated: { label: "Needs you", col: C.crimson },
    auto_handled: { label: "AI handled", col: C.orchid },
    resolved: { label: "Resolved", col: C.t4 },
  };
  const { label, col } = map[status];
  return (
    <span style={{
      fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
      color: col, background: tint(col, 13), border: `1px solid ${tint(col, 28)}`,
      padding: "2px 6px", borderRadius: 4, fontFamily: "var(--font-sans)",
      whiteSpace: "nowrap",
    }}>{label}</span>
  );
}

const cardStyle: CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};

const voltCta: CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "12px 16px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  border: "none",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};

const ghostBtn: CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-sans)",
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
};

export default function CoachTriage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [tab, setTab] = useState<ThreadStatus>("escalated");
  const [openThread, setOpenThread] = useState<number | null>(null);
  const [reply, setReply] = useState("");
  const [search, setSearch] = useState("");

  const threadsQ = useQuery<ThreadRow[]>({
    queryKey: ["/api/coach/inbox", tab],
    queryFn: async () => {
      const res = await fetch(`/api/coach/inbox?status=${tab}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });
  // Task #273 — pull the per-client churn-risk summary from the existing
  // /api/coach/clients endpoint (already enriched with snapshot data) so we
  // can render the "High risk" badge inline next to the triage thread row
  // without adding a separate API surface here.
  const clientsQ = useQuery<Array<{
    clientUserId: string;
    churnRisk?: { level: "low" | "medium" | "high"; insufficientData: boolean; score: number } | null;
  }>>({ queryKey: ["/api/coach/clients"] });
  const churnByClient = new Map(
    (clientsQ.data ?? []).map((c) => [c.clientUserId, c.churnRisk]),
  );
  const detailQ = useQuery<ThreadDetail>({
    queryKey: ["/api/coach/inbox-detail", openThread],
    queryFn: async () => {
      const res = await fetch(`/api/coach/inbox/${openThread}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: openThread !== null,
  });

  const replyMutation = useMutation<unknown, Error>({
    mutationFn: async () => {
      if (openThread === null) throw new Error("No thread");
      const res = await apiRequest("POST", `/api/coach/inbox/${openThread}/reply`, { body: reply });
      return res.json();
    },
    onSuccess: () => {
      setReply("");
      queryClient.invalidateQueries({ queryKey: ["/api/coach/inbox"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/inbox-detail", openThread] });
      toast({ title: "Reply sent" });
    },
    onError: (e) => toast({ title: "Send failed", description: e.message, variant: "destructive" }),
  });

  const resolveMutation = useMutation<unknown, Error, number>({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/coach/inbox/${id}/resolve`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/inbox"] });
      toast({ title: "Marked resolved" });
    },
  });

  if (openThread !== null) {
    const detail = detailQ.data;
    return (
      <div
        className="max-w-lg mx-auto pb-24"
        style={{ background: C.ink, minHeight: "100vh" }}
        data-testid="page-triage-thread"
      >
        <div className="px-5 pt-4 pb-4" style={{ borderBottom: `1px solid ${C.seam}` }}>
          <button
            onClick={() => { setOpenThread(null); setReply(""); }}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 11, fontWeight: 700, color: C.volt,
              marginBottom: 10, background: "transparent", border: "none", cursor: "pointer",
              textTransform: "uppercase", letterSpacing: 1.2,
            }}
            data-testid="button-back-thread"
          >
            <ArrowLeft style={{ width: 14, height: 14, strokeWidth: 1.6 }} /> Back to Inbox
          </button>
          {detail && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div style={{
                  width: 32, height: 32, borderRadius: "50%",
                  background: tint(C.volt, 13),
                  display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0,
                }}>
                  <User style={{ width: 16, height: 16, color: C.volt, strokeWidth: 1.6 }} />
                </div>
                <div className="min-w-0">
                  <h2
                    style={{ fontSize: 16, fontWeight: 700, color: C.t1, fontFamily: "var(--font-sans)" }}
                    data-testid="text-thread-client"
                  >{detail.clientName}</h2>
                  <p style={{ fontSize: 10, color: C.t4, marginTop: 2 }}>{detail.thread.subject}</p>
                </div>
              </div>
              <StatusPill status={detail.thread.status} />
            </div>
          )}
          {detail?.thread.classificationReason && (
            <div
              style={{
                marginTop: 12, padding: 10,
                background: tint(C.orchid, 6),
                border: `1px solid ${tint(C.orchid, 25)}`,
                borderRadius: 8,
                display: "flex", gap: 8, alignItems: "flex-start",
              }}
              data-testid="card-classification"
            >
              <Sparkles style={{ width: 14, height: 14, color: C.orchid, marginTop: 2, strokeWidth: 1.6, flexShrink: 0 }} />
              <p style={{ fontSize: 11, color: C.t2, lineHeight: 1.5 }}>
                <span style={{ fontWeight: 700, color: C.orchid }}>Aithos AI:</span> {detail.thread.classificationReason}
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-4 space-y-2.5">
          {detailQ.isLoading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 24 }}><Dots /></div>
          ) : (
            detail?.messages.map(m => {
              const isClient = m.senderRole === "client";
              const isAi = m.senderRole === "ai";
              const bg = isClient ? C.ink2 : isAi ? tint(C.orchid, 13) : tint(C.volt, 13);
              const border = isClient ? C.seam : isAi ? tint(C.orchid, 30) : tint(C.volt, 30);
              return (
                <div key={m.id} className={`flex ${isClient ? "justify-start" : "justify-end"}`} data-testid={`msg-${m.id}`}>
                  <div style={{
                    maxWidth: "80%", borderRadius: 12,
                    padding: "8px 14px",
                    fontSize: 13, lineHeight: 1.5, color: C.t1,
                    background: bg, border: `1px solid ${border}`,
                    fontFamily: "var(--font-sans)",
                  }}>
                    {isAi && (
                      <div style={{
                        display: "flex", alignItems: "center", gap: 4,
                        fontSize: 9, fontWeight: 700, color: C.orchid,
                        marginBottom: 4, textTransform: "uppercase", letterSpacing: 1.5,
                      }}>
                        <Sparkles style={{ width: 10, height: 10, strokeWidth: 1.6 }} /> Aithōs (on behalf of Coach)
                      </div>
                    )}
                    <p>{m.body}</p>
                    <p style={{ fontSize: 9, color: C.t4, marginTop: 4 }}>{timeAgo(m.createdAt)}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div
          className="px-5 pt-2 space-y-2 sticky bottom-0 pb-4"
          style={{ background: C.ink, borderTop: `1px solid ${C.seam}` }}
        >
          <Textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply to client…"
            rows={3}
            className="resize-none"
            style={{
              background: C.ink3,
              border: `1px solid ${C.seam}`,
              borderRadius: 8,
              color: C.t1,
            }}
            data-testid="input-coach-reply"
          />
          <div className="flex gap-2">
            <button
              type="button"
              style={{ ...ghostBtn, opacity: resolveMutation.isPending ? 0.5 : 1 }}
              onClick={() => openThread !== null && resolveMutation.mutate(openThread)}
              disabled={resolveMutation.isPending}
              data-testid="button-resolve-thread"
            >
              <CheckCircle2 style={{ width: 14, height: 14, strokeWidth: 1.6 }} /> Dismiss
            </button>
            <button
              type="button"
              style={{
                ...voltCta, flex: 1,
                opacity: !reply.trim() || replyMutation.isPending ? 0.5 : 1,
                cursor: !reply.trim() || replyMutation.isPending ? "not-allowed" : "pointer",
              }}
              onClick={() => reply.trim() && replyMutation.mutate()}
              disabled={!reply.trim() || replyMutation.isPending}
              data-testid="button-send-reply"
            >
              {replyMutation.isPending ? <Dots color={C.ink} /> : "Send Reply"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: ThreadStatus; label: string; icon: typeof Inbox }> = [
    { id: "escalated", label: "Needs You", icon: AlertTriangle },
    { id: "auto_handled", label: "Auto-Handled", icon: Sparkles },
    { id: "resolved", label: "Resolved", icon: CheckCircle2 },
  ];

  return (
    <div
      className="max-w-lg mx-auto pb-24"
      style={{ background: C.ink, minHeight: "100vh" }}
      data-testid="page-coach-triage"
    >
      <div className="px-5 pt-4 pb-4" style={{ borderBottom: `1px solid ${C.seam}` }}>
        <button
          onClick={() => setLocation("/coach")}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            fontSize: 11, fontWeight: 700, color: C.volt,
            marginBottom: 10, background: "transparent", border: "none", cursor: "pointer",
            textTransform: "uppercase", letterSpacing: 1.2,
          }}
          data-testid="button-back-triage"
        >
          <ArrowLeft style={{ width: 14, height: 14, strokeWidth: 1.6 }} /> Back
        </button>
        <Label>Inbox</Label>
        <h1 style={{
          fontFamily: "var(--font-display)", fontSize: 32, fontWeight: 700,
          letterSpacing: 1, color: C.t1, marginTop: 4, lineHeight: 1.1,
          textTransform: "uppercase",
        }}>
          <Ic n="cpu" sz={22} col={C.volt} sx={{ display: "inline-block", verticalAlign: "middle", marginRight: 8, marginBottom: 4 }} />
          AI <span style={{ color: C.volt }}>TRIAGE</span>
        </h1>
        <p style={{ fontSize: 11, color: C.t4, marginTop: 6, lineHeight: 1.5 }}>
          Aithōs classifies every message; you only see what truly needs you.
        </p>
      </div>

      <div className="px-5 pt-3 pb-2 flex gap-1.5">
        {tabs.map(t => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: 1, padding: "8px 8px", borderRadius: 8,
                fontSize: 11, fontWeight: 700,
                background: active ? C.volt : C.ink2,
                color: active ? C.ink : C.t3,
                border: `1px solid ${active ? C.volt : C.seam}`,
                display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4,
                cursor: "pointer",
                fontFamily: "var(--font-sans)",
              }}
              data-testid={`tab-triage-${t.id}`}
            >
              <t.icon style={{ width: 12, height: 12, strokeWidth: 1.8 }} /> {t.label}
            </button>
          );
        })}
      </div>

      <div className="px-5 pt-3 pb-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by client or message…"
          aria-label="Search triage messages"
          style={{
            width: "100%", background: C.ink3,
            border: `1px solid ${C.seam}`, borderRadius: 8,
            padding: "8px 12px", fontSize: 12, color: C.t1,
            outline: "none", fontFamily: "var(--font-sans)",
          }}
          data-testid="input-triage-search"
        />
      </div>

      <div className="px-5 pt-1 space-y-2">
        {(() => {
          const filtered = (threadsQ.data ?? []).filter(t => {
            if (!search.trim()) return true;
            const q = search.trim().toLowerCase();
            return t.clientName.toLowerCase().includes(q) ||
              (t.subject?.toLowerCase().includes(q) ?? false) ||
              (t.lastMessage?.body?.toLowerCase().includes(q) ?? false);
          });
          if (threadsQ.isLoading) return [1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />);
          if (threadsQ.isError) return <CoachDataNotice testId="error-coach-triage" title="Couldn't load this inbox" description="Messages may still need your attention. Retry to check this lane." onRetry={() => { void threadsQ.refetch(); }} retrying={threadsQ.isFetching} />;
          if (filtered.length === 0) {
            const filterActive = search.trim().length > 0;
            return (
              <CoachEmptyState
                testId="card-triage-empty"
                icon="menu"
                iconColor={C.t5}
                title={filterActive ? "No matches" : "Inbox zero"}
                description={
                  filterActive
                    ? "No threads match this search in this lane."
                    : "Nothing in this lane right now. Check back when a client pings you."
                }
                cta={
                  filterActive
                    ? {
                        label: "Clear search",
                        onClick: () => setSearch(""),
                        testId: "button-clear-triage-search",
                      }
                    : undefined
                }
              />
            );
          }
          return filtered.map(t => {
            const accent = statusAccent(t.status, t.classification);
            const churn = churnByClient.get(t.clientUserId);
            const isHighChurn = churn?.level === "high" && !churn.insufficientData;
            return (
              <div
                key={t.id}
                className="cursor-pointer hover-elevate"
                onClick={() => setOpenThread(t.id)}
                style={{
                  ...cardStyle,
                  padding: "12px 14px",
                  borderLeft: `3px solid ${accent}`,
                }}
                data-testid={`thread-${t.id}`}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div style={{
                      width: 28, height: 28, borderRadius: "50%",
                      background: tint(C.volt, 13),
                      display: "flex", alignItems: "center", justifyContent: "center",
                      flexShrink: 0,
                    }}>
                      <User style={{ width: 14, height: 14, color: C.volt, strokeWidth: 1.6 }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        style={{
                          fontSize: 13, fontWeight: 600, color: C.t1,
                          fontFamily: "var(--font-sans)",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}
                        data-testid={`thread-client-${t.id}`}
                      >{t.clientName}</p>
                      <p style={{ fontSize: 10, color: C.t4, marginTop: 1 }}>
                        {timeAgo(t.lastMessageAt)} · {t.messageCount} msg
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {/* Task #273 — show the churn-risk badge inline so coaches
                        can prioritise replies from clients who are already
                        showing churn signals. Only renders for confirmed
                        "high" snapshots (insufficient data hidden). */}
                    {isHighChurn && (
                      <span
                        data-testid={`badge-thread-churn-${t.id}`}
                        title={`Churn-risk score ${churn?.score ?? 0}/8`}
                        style={{
                          fontSize: 9, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
                          color: C.ink, background: C.crimson,
                          padding: "2px 6px", borderRadius: 4, fontFamily: "var(--font-sans)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        High risk
                      </span>
                    )}
                    <StatusPill status={t.status} />
                  </div>
                </div>
                {t.lastMessage && (
                  <p
                    style={{
                      fontSize: 12, color: C.t3, lineHeight: 1.5,
                      paddingLeft: 36, display: "-webkit-box",
                      WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                    data-testid={`thread-preview-${t.id}`}
                  >
                    {t.lastMessage.senderRole === "ai" && (
                      <Sparkles style={{ display: "inline", width: 12, height: 12, marginRight: 4, color: C.orchid, strokeWidth: 1.6, verticalAlign: "middle" }} />
                    )}
                    {t.lastMessage.senderRole === "coach" && (
                      <MessageCircle style={{ display: "inline", width: 12, height: 12, marginRight: 4, color: C.volt, strokeWidth: 1.6, verticalAlign: "middle" }} />
                    )}
                    {t.lastMessage.body}
                  </p>
                )}
              </div>
            );
          });
        })()}
      </div>
    </div>
  );
}

