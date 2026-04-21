import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, MessageCircle, Sparkles, Send, Megaphone } from "lucide-react";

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
  const diff = Date.now() - new Date(date).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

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

  return (
    <div className="max-w-lg mx-auto pb-24" data-testid="page-message-thread">
      <div className="px-5 pt-4 pb-3 border-b border-border/40">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-bold text-primary mb-2"
          data-testid="button-back-thread"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <h2 className="text-base font-bold" data-testid="text-thread-subject">
          {detailQ.data?.thread.subject || "Conversation"}
        </h2>
      </div>
      <div className="px-5 py-4 space-y-2.5">
        {detailQ.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          detailQ.data?.messages.map(m => {
            const mine = m.senderRole === "client";
            const ai = m.senderRole === "ai";
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`} data-testid={`msg-${m.id}`}>
                <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                  mine ? "bg-primary/15 border border-primary/30" :
                  ai ? "bg-purple-500/15 border border-purple-500/30" :
                  "bg-card border border-border"
                }`}>
                  {ai && (
                    <div className="flex items-center gap-1 text-[9px] font-bold text-purple-300 mb-1 uppercase tracking-wider">
                      <Sparkles className="h-2.5 w-2.5" /> VOLT (on behalf of Coach)
                    </div>
                  )}
                  <p>{m.body}</p>
                  <p className="text-[9px] text-muted-foreground mt-1">{timeAgo(m.createdAt)}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
      <div className="px-5 pt-2 space-y-2 sticky bottom-0 bg-background pb-4 border-t border-border/40">
        <Textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Reply to your coach…"
          rows={3}
          className="resize-none"
          data-testid="input-client-reply"
        />
        <Button
          className="w-full"
          onClick={() => reply.trim() && replyMutation.mutate()}
          disabled={!reply.trim() || replyMutation.isPending}
          data-testid="button-send-message"
        >
          <Send className="h-3.5 w-3.5 mr-2" />
          {replyMutation.isPending ? "Sending…" : "Send"}
        </Button>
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

  return (
    <div className="max-w-lg mx-auto pb-24" data-testid="page-broadcast-view">
      <div className="px-5 pt-4 pb-3 border-b border-border/40">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-bold text-primary mb-2"
          data-testid="button-back-broadcast"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <Badge className="bg-purple-500/15 text-purple-300 border-purple-500/30">Broadcast</Badge>
      </div>
      <div className="px-5 py-4">
        <Card><CardContent className="p-4">
          {listQ.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <p className="text-sm leading-relaxed" data-testid="text-broadcast-body">{broadcast?.body}</p>
          )}
        </CardContent></Card>
      </div>
      <div className="px-5 space-y-2">
        <Textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Reply to your coach…"
          rows={3}
          className="resize-none"
          data-testid="input-broadcast-reply"
        />
        <Button
          className="w-full"
          onClick={() => reply.trim() && replyMutation.mutate()}
          disabled={!reply.trim() || replyMutation.isPending}
          data-testid="button-send-broadcast-reply"
        >
          <Send className="h-3.5 w-3.5 mr-2" />
          {replyMutation.isPending ? "Sending…" : "Reply"}
        </Button>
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
        title: data.autoReplied ? "VOLT (on behalf of Coach) replied" : "Sent to coach",
        description: data.autoReplied ? "Tap the thread to read." : "Your coach will get back to you.",
      });
      setLocation(`/messages/${data.thread.id}`);
    },
    onError: (e) => toast({ title: "Send failed", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="max-w-lg mx-auto pb-24" data-testid="page-messages">
      <div className="px-5 pt-4 pb-3 border-b border-border/40">
        <h1 className="font-display text-3xl tracking-wide">
          <MessageCircle className="inline h-6 w-6 mb-1 mr-1.5 text-primary" />
          MESSAGES
        </h1>
        <p className="text-[11px] text-muted-foreground mt-1">Talk to your coach. VOLT AI replies instantly to common questions.</p>
      </div>

      <div className="px-5 pt-4 space-y-2">
        <Textarea
          value={composer}
          onChange={(e) => setComposer(e.target.value)}
          placeholder="Ask your coach anything…"
          rows={3}
          className="resize-none"
          data-testid="input-new-message"
        />
        <Button
          className="w-full"
          onClick={() => composer.trim() && sendMutation.mutate()}
          disabled={!composer.trim() || sendMutation.isPending}
          data-testid="button-send-new-message"
        >
          <Send className="h-3.5 w-3.5 mr-2" />
          {sendMutation.isPending ? "Sending…" : "Send to Coach"}
        </Button>
      </div>

      <div className="px-5 pt-5 space-y-2">
        <p className="text-[11px] uppercase tracking-widest text-muted-foreground mb-1">Conversations</p>
        {threadsQ.isLoading ? (
          [1, 2].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)
        ) : (threadsQ.data?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground py-3 text-center">No conversations yet.</p>
        ) : (
          threadsQ.data!.map(t => (
            <Card key={t.id} className="cursor-pointer hover-elevate" onClick={() => setLocation(`/messages/${t.id}`)} data-testid={`thread-${t.id}`}>
              <CardContent className="p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{t.subject || "Conversation"}</p>
                  <p className="text-[10px] text-muted-foreground">{timeAgo(t.lastMessageAt)} · {t.status}</p>
                </div>
                <MessageCircle className="h-4 w-4 text-muted-foreground" />
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <div className="px-5 pt-5 space-y-2">
        <p className="text-[11px] uppercase tracking-widest text-muted-foreground mb-1">From your coach</p>
        {broadcastsQ.isLoading ? (
          [1, 2].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)
        ) : (broadcastsQ.data?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground py-3 text-center">No broadcasts yet.</p>
        ) : (
          broadcastsQ.data!.map(b => (
            <Card key={b.id} className="cursor-pointer hover-elevate border-purple-500/25" onClick={() => setLocation(`/messages/broadcast/${b.id}`)} data-testid={`broadcast-${b.id}`}>
              <CardContent className="p-3.5">
                <div className="flex items-center gap-2 mb-1">
                  <Megaphone className="h-3.5 w-3.5 text-purple-400" />
                  <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300">Broadcast</span>
                  <span className="text-[10px] text-muted-foreground ml-auto">{timeAgo(b.sentAt)}</span>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{b.body}</p>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
