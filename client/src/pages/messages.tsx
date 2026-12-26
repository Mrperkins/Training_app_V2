/**
 * client/src/pages/messages.tsx
 *
 * Page: Messages. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, MessageCircle, Sparkles, Send, Megaphone } from "lucide-react";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import { CoachEmptyState } from "@/components/coach-empty-state";
import { asDate } from "@/lib/dates";

interface Thread {
  id: number;
  subject: string | null;
  status: string;
  origin: string;
  classification: string | null;
  lastMessageAt: string | null;
}

interface ThreadDetail {
  thread: Thread;
  messages: Array<{ id: number; senderRole: string; body: string; createdAt: string | null }>;
}

interface BroadcastRow {
  id: number;
  body: string;
  sentAt: string | null;
  delivery: { openedAt: string | null; repliedAt: string | null; replyThreadId: number | null };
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

const PAGE_STYLE: React.CSSProperties = {
  background: C.ink,
  minHeight: "100vh",
  color: C.t1,
  fontFamily: "var(--font-sans)",
};

const PRIMARY_CTA: React.CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "12px 16px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  border: "none",
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  cursor: "pointer",
  fontSize: 14,
};

const PRIMARY_CTA_DISABLED: React.CSSProperties = {
  ...PRIMARY_CTA,
  background: C.ink4,
  color: C.t4,
  cursor: "not-allowed",
};

const TEXTAREA_STYLE: React.CSSProperties = {
  background: C.ink3,
  border: `1px solid ${C.seam}`,
  borderRadius: 8,
  color: C.t1,
};

function ThreadView({ threadId, onBack }: { threadId: number; onBack: () => void }) {
  const { toast } = useToast();
  const [reply, setReply] = useState("");

  const detailQ = useQuery<ThreadDetail>({
    queryKey: ["/api/client/messages", threadId],
    queryFn: async () => {
      const res = await fetch(`/api/client/messages/${threadId}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const replyMutation = useMutation<unknown, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/client/messages/${threadId}/reply`, { body: reply });
      return res.json();
    },
    onSuccess: () => {
      setReply("");
      queryClient.invalidateQueries({ queryKey: ["/api/client/messages", threadId] });
      queryClient.invalidateQueries({ queryKey: ["/api/client/messages"] });
    },
    onError: (e) => toast({ title: "Send failed", description: e.message, variant: "destructive" }),
  });

  const canSend = !!reply.trim() && !replyMutation.isPending;

  return (
    <div style={PAGE_STYLE} data-testid="page-message-thread">
      <div className="max-w-lg mx-auto pb-24">
        <div style={{ padding: "16px 20px 12px", borderBottom: `1px solid ${C.seam}` }}>
          <button
            onClick={onBack}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              color: C.volt, background: "transparent", border: "none",
              fontSize: 11, fontWeight: 700, letterSpacing: "0.1em",
              textTransform: "uppercase", cursor: "pointer", marginBottom: 8,
              padding: 0,
            }}
            data-testid="button-back-thread"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: "0.02em",
              color: C.t1,
            }}
            data-testid="text-thread-subject"
          >
            {detailQ.data?.thread.subject || "Conversation"}
          </h2>
        </div>

        <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
          {detailQ.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            detailQ.data?.messages.map(m => {
              const mine = m.senderRole === "client";
              const ai = m.senderRole === "ai";
              const bg = mine
                ? tint(C.volt, 13)
                : ai
                  ? tint(C.orchid, 13)
                  : C.ink2;
              const border = mine
                ? `1px solid ${tint(C.volt, 30)}`
                : ai
                  ? `1px solid ${tint(C.orchid, 30)}`
                  : `1px solid ${C.seam}`;
              return (
                <div
                  key={m.id}
                  style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}
                  data-testid={`msg-${m.id}`}
                >
                  <div
                    style={{
                      maxWidth: "80%",
                      background: bg,
                      border,
                      borderRadius: 12,
                      padding: "8px 14px",
                      fontSize: 14,
                      lineHeight: 1.5,
                      color: C.t1,
                    }}
                  >
                    {ai && (
                      <div style={{
                        display: "flex", alignItems: "center", gap: 4,
                        fontSize: 9, fontWeight: 700, color: C.orchid,
                        marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.15em",
                      }}>
                        <Sparkles className="h-2.5 w-2.5" /> {brandName()} AI (on behalf of Coach)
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

        <div style={{
          // Bottom padding includes the iOS home-indicator safe area so the
          // Send button stays tappable on iPhones without a hardware home key.
          padding: "8px 20px calc(16px + env(safe-area-inset-bottom, 0px))",
          position: "sticky",
          bottom: 0,
          background: C.ink,
          borderTop: `1px solid ${C.seam}`,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}>
          <Textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply to your coach…"
            rows={3}
            className="resize-none"
            style={TEXTAREA_STYLE}
            data-testid="input-client-reply"
          />
          <button
            style={canSend ? PRIMARY_CTA : PRIMARY_CTA_DISABLED}
            onClick={() => canSend && replyMutation.mutate()}
            disabled={!canSend}
            data-testid="button-send-message"
          >
            {replyMutation.isPending ? (
              <Dots color={C.ink} />
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Send
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function BroadcastView({ broadcastId, onBack }: { broadcastId: number; onBack: () => void }) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [reply, setReply] = useState("");

  const listQ = useQuery<BroadcastRow[]>({ queryKey: ["/api/client/broadcasts"] });
  const broadcast = listQ.data?.find(b => b.id === broadcastId);

  const openMutation = useMutation<unknown, Error>({
    mutationFn: async () => apiRequest("POST", `/api/client/broadcasts/${broadcastId}/open`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/client/broadcasts"] }),
  });
  useEffect(() => {
    if (broadcast && !broadcast.delivery.openedAt) {
      openMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [broadcast?.id, broadcast?.delivery.openedAt]);

  const replyMutation = useMutation<{ thread: { id: number } }, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/client/broadcasts/${broadcastId}/reply`, { body: reply });
      return res.json();
    },
    onSuccess: (data) => {
      setReply("");
      queryClient.invalidateQueries({ queryKey: ["/api/client/broadcasts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/client/messages"] });
      toast({ title: "Reply sent" });
      setLocation(`/messages/${data.thread.id}`);
    },
    onError: (e) => toast({ title: "Send failed", description: e.message, variant: "destructive" }),
  });

  const canSend = !!reply.trim() && !replyMutation.isPending;

  return (
    <div style={PAGE_STYLE} data-testid="page-broadcast-view">
      <div className="max-w-lg mx-auto pb-24">
        <div style={{ padding: "16px 20px 12px", borderBottom: `1px solid ${C.seam}` }}>
          <button
            onClick={onBack}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              color: C.volt, background: "transparent", border: "none",
              fontSize: 11, fontWeight: 700, letterSpacing: "0.1em",
              textTransform: "uppercase", cursor: "pointer", marginBottom: 8,
              padding: 0,
            }}
            data-testid="button-back-broadcast"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            background: tint(C.orchid, 13),
            color: C.orchid,
            border: `1px solid ${tint(C.orchid, 30)}`,
            borderRadius: 4,
            padding: "3px 8px",
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
          }}>
            <Megaphone className="h-3 w-3" /> Broadcast
          </span>
        </div>

        <div style={{ padding: "16px 20px" }}>
          <div style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 12,
            padding: 16,
          }}>
            {listQ.isLoading ? (
              <Skeleton className="h-20 w-full" />
            ) : (
              <p style={{ fontSize: 14, lineHeight: 1.6, color: C.t1 }} data-testid="text-broadcast-body">
                {broadcast?.body}
              </p>
            )}
          </div>
        </div>

        <div style={{ padding: "0 20px", display: "flex", flexDirection: "column", gap: 8 }}>
          <Textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply to your coach…"
            rows={3}
            className="resize-none"
            style={TEXTAREA_STYLE}
            data-testid="input-broadcast-reply"
          />
          <button
            style={canSend ? PRIMARY_CTA : PRIMARY_CTA_DISABLED}
            onClick={() => canSend && replyMutation.mutate()}
            disabled={!canSend}
            data-testid="button-send-broadcast-reply"
          >
            {replyMutation.isPending ? (
              <Dots color={C.ink} />
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Reply
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MessagesPage() {
  const [, setLocation] = useLocation();
  const params = useParams<{ threadId?: string; broadcastId?: string }>();
  const [composer, setComposer] = useState("");
  const { toast } = useToast();

  const threadId = params.threadId ? parseInt(params.threadId, 10) : null;
  const broadcastId = params.broadcastId ? parseInt(params.broadcastId, 10) : null;

  if (threadId !== null && !Number.isNaN(threadId)) {
    return <ThreadView threadId={threadId} onBack={() => setLocation("/messages")} />;
  }
  if (broadcastId !== null && !Number.isNaN(broadcastId)) {
    return <BroadcastView broadcastId={broadcastId} onBack={() => setLocation("/messages")} />;
  }

  return <Inbox composer={composer} setComposer={setComposer} toast={toast} setLocation={setLocation} />;
}

function Inbox({
  composer, setComposer, toast, setLocation,
}: {
  composer: string;
  setComposer: (s: string) => void;
  toast: ReturnType<typeof useToast>["toast"];
  setLocation: (path: string) => void;
}) {
  const threadsQ = useQuery<Thread[]>({ queryKey: ["/api/client/messages"] });
  const broadcastsQ = useQuery<BroadcastRow[]>({ queryKey: ["/api/client/broadcasts"] });

  const sendMutation = useMutation<{ thread: { id: number }; autoReplied: boolean }, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/client/messages", { body: composer });
      return res.json();
    },
    onSuccess: (data) => {
      setComposer("");
      queryClient.invalidateQueries({ queryKey: ["/api/client/messages"] });
      toast({
        title: data.autoReplied ? `${brandName()} AI (on behalf of Coach) replied` : "Sent to coach",
        description: data.autoReplied ? "Tap the thread to read." : "Your coach will get back to you.",
      });
      setLocation(`/messages/${data.thread.id}`);
    },
    onError: (e) => toast({ title: "Send failed", description: e.message, variant: "destructive" }),
  });

  const canSend = !!composer.trim() && !sendMutation.isPending;
  const coachQ = useQuery<unknown | null>({ queryKey: ["/api/me/coach"], staleTime: 60_000 });
  const noCoach = coachQ.isSuccess && !coachQ.data;

  return (
    <div style={PAGE_STYLE} data-testid="page-messages">
      <div className="max-w-lg mx-auto pb-24">
        <div style={{ padding: "16px 20px 12px", borderBottom: `1px solid ${C.seam}` }}>
          <h1 style={{
            fontFamily: "var(--font-sans)",
            fontSize: 26,
            fontWeight: 500,
            letterSpacing: "-0.02em",
            color: C.t1,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}>
            <MessageCircle style={{ width: 22, height: 22, color: C.volt }} />
            Messages
          </h1>
          <p style={{ fontSize: 11, color: C.t4, marginTop: 4 }}>
            {noCoach ? "Messages with your coach live here once you have one." : `Talk to your coach. ${brandName()} AI replies instantly to common questions.`}
          </p>
        </div>

        {noCoach ? (
          <div style={{ padding: "16px 20px 0" }}>
            <CoachEmptyState testId="card-messages-no-coach" icon="person" iconColor={C.t4} title="You don't have a coach yet" description="Your AI team answers training, food and recovery questions any time. If you work with a coach, open the invite link they sent you." compact />
            <button style={{ ...PRIMARY_CTA, marginTop: 10 }} onClick={() => setLocation("/aithos-coach")} data-testid="button-messages-ask-team">Ask your team</button>
          </div>
        ) : <div style={{ padding: "16px 20px 0", display: "flex", flexDirection: "column", gap: 8 }}>
          <Textarea
            value={composer}
            onChange={(e) => setComposer(e.target.value)}
            placeholder="Ask your coach anything…"
            rows={3}
            className="resize-none"
            style={TEXTAREA_STYLE}
            data-testid="input-new-message"
          />
          <button
            style={canSend ? PRIMARY_CTA : PRIMARY_CTA_DISABLED}
            onClick={() => canSend && sendMutation.mutate()}
            disabled={!canSend}
            data-testid="button-send-new-message"
          >
            {sendMutation.isPending ? (
              <Dots color={C.ink} />
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Send to Coach
              </>
            )}
          </button>
        </div>}

        <div style={{ padding: "20px 20px 0", display: "flex", flexDirection: "column", gap: 8 }}>
          <Label style={{ marginBottom: 4 }}>Conversations</Label>
          {threadsQ.isLoading ? (
            [1, 2].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)
          ) : (threadsQ.data?.length ?? 0) === 0 ? (
            <CoachEmptyState
              testId="card-inbox-empty"
              icon="menu"
              iconColor={C.t4}
              title="No conversations yet"
              description={noCoach ? "Nothing here yet." : "Send your coach a message above to start a thread."}
              compact
            />
          ) : (
            threadsQ.data!.map(t => {
              const isUnread = t.status === "open";
              return (
                <div
                  key={t.id}
                  onClick={() => setLocation(`/messages/${t.id}`)}
                  className="hover-elevate"
                  style={{
                    cursor: "pointer",
                    background: C.ink2,
                    border: `1px solid ${C.seam}`,
                    borderLeft: isUnread ? `3px solid ${C.volt}` : `1px solid ${C.seam}`,
                    borderRadius: 8,
                    padding: "12px 14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                  data-testid={`thread-${t.id}`}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p style={{
                      fontSize: 14, fontWeight: 600, color: C.t1,
                      whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                    }}>
                      {t.subject || "Conversation"}
                    </p>
                    <p style={{ fontSize: 10, color: C.t4, marginTop: 2 }}>
                      {timeAgo(t.lastMessageAt)} · {t.status}
                    </p>
                  </div>
                  <Ic n="chevR" sz={14} col={C.t4} />
                </div>
              );
            })
          )}
        </div>

        <div style={{ padding: "20px 20px 0", display: "flex", flexDirection: "column", gap: 8 }}>
          <Label style={{ marginBottom: 4 }}>From your coach</Label>
          {broadcastsQ.isLoading ? (
            [1, 2].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)
          ) : (broadcastsQ.data?.length ?? 0) === 0 ? (
            <p style={{ fontSize: 12, color: C.t4, padding: "12px 0", textAlign: "center" }}>
              No broadcasts yet.
            </p>
          ) : (
            broadcastsQ.data!.map(b => {
              const isUnread = !b.delivery.openedAt;
              return (
                <div
                  key={b.id}
                  onClick={() => setLocation(`/messages/broadcast/${b.id}`)}
                  className="hover-elevate"
                  style={{
                    cursor: "pointer",
                    background: C.ink2,
                    border: `1px solid ${C.seam}`,
                    borderLeft: isUnread ? `3px solid ${C.orchid}` : `1px solid ${C.seam}`,
                    borderRadius: 8,
                    padding: "12px 14px",
                  }}
                  data-testid={`broadcast-${b.id}`}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <Megaphone style={{ width: 14, height: 14, color: C.orchid }} />
                    <span style={{
                      fontSize: 9, fontWeight: 700, color: C.orchid,
                      textTransform: "uppercase", letterSpacing: "0.15em",
                    }}>
                      Broadcast
                    </span>
                    <span style={{ fontSize: 10, color: C.t4, marginLeft: "auto" }}>
                      {timeAgo(b.sentAt)}
                    </span>
                  </div>
                  <p style={{
                    fontSize: 12, color: C.t3, lineHeight: 1.5,
                    display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}>
                    {b.body}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
