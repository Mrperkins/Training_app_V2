import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, Inbox, Sparkles, AlertTriangle, CheckCircle2, MessageCircle, User } from "lucide-react";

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
  const diff = Date.now() - new Date(date).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function StatusBadge({ status }: { status: ThreadStatus }) {
  if (status === "escalated") return <Badge className="bg-red-500/15 text-red-300 border-red-500/30 text-[9px] h-4 px-1.5">Needs you</Badge>;
  if (status === "auto_handled") return <Badge className="bg-purple-500/15 text-purple-300 border-purple-500/30 text-[9px] h-4 px-1.5">AI handled</Badge>;
  return <Badge className="bg-muted text-muted-foreground border-border text-[9px] h-4 px-1.5">Resolved</Badge>;
}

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
      <div className="max-w-lg mx-auto pb-24" data-testid="page-triage-thread">
        <div className="px-5 pt-4 pb-4 border-b border-border/40">
          <button
            onClick={() => { setOpenThread(null); setReply(""); }}
            className="flex items-center gap-1.5 text-xs font-bold text-primary mb-2.5"
            data-testid="button-back-thread"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Inbox
          </button>
          {detail && (
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center">
                    <User className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold" data-testid="text-thread-client">{detail.clientName}</h2>
                    <p className="text-[10px] text-muted-foreground">{detail.thread.subject}</p>
                  </div>
                </div>
              </div>
              <StatusBadge status={detail.thread.status} />
            </div>
          )}
          {detail?.thread.classificationReason && (
            <Card className="mt-3 border-purple-500/25 bg-purple-500/5" data-testid="card-classification">
              <CardContent className="p-2.5 flex gap-2 items-start">
                <Sparkles className="h-3.5 w-3.5 text-purple-400 mt-0.5" />
                <p className="text-[11px] text-purple-200/80 leading-relaxed">
                  <span className="font-bold text-purple-300">VOLT AI:</span> {detail.thread.classificationReason}
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="px-5 py-4 space-y-2.5">
          {detailQ.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            detail?.messages.map(m => {
              const isClient = m.senderRole === "client";
              const isAi = m.senderRole === "ai";
              return (
                <div key={m.id} className={`flex ${isClient ? "justify-start" : "justify-end"}`} data-testid={`msg-${m.id}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    isClient ? "bg-card border border-border" :
                    isAi ? "bg-purple-500/15 border border-purple-500/30" :
                    "bg-primary/15 border border-primary/30"
                  }`}>
                    {isAi && (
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
            placeholder="Reply to client…"
            rows={3}
            className="resize-none"
            data-testid="input-coach-reply"
          />
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => openThread !== null && resolveMutation.mutate(openThread)}
              disabled={resolveMutation.isPending}
              data-testid="button-resolve-thread"
            >
              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Resolve
            </Button>
            <Button
              className="flex-1"
              onClick={() => reply.trim() && replyMutation.mutate()}
              disabled={!reply.trim() || replyMutation.isPending}
              data-testid="button-send-reply"
            >
              {replyMutation.isPending ? "Sending…" : "Send Reply"}
            </Button>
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
    <div className="max-w-lg mx-auto pb-24" data-testid="page-coach-triage">
      <div className="px-5 pt-4 pb-4 border-b border-border/40">
        <button
          onClick={() => setLocation("/coach")}
          className="flex items-center gap-1.5 text-xs font-bold text-primary mb-2.5"
          data-testid="button-back-triage"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <div className="text-[11px] uppercase tracking-[0.15em] text-muted-foreground">Inbox</div>
        <h1 className="font-display text-3xl tracking-wide mt-0.5">
          <Inbox className="inline h-6 w-6 mb-1 mr-1.5 text-primary" />
          AI <span className="text-primary">TRIAGE</span>
        </h1>
        <p className="text-[11px] text-muted-foreground mt-1">VOLT classifies every message; you only see what truly needs you.</p>
      </div>

      <div className="px-5 pt-3 pb-2 flex gap-1.5">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1 transition-colors ${
              tab === t.id
                ? "bg-primary border-primary text-primary-foreground"
                : "bg-card border-border text-muted-foreground"
            }`}
            data-testid={`tab-triage-${t.id}`}
          >
            <t.icon className="h-3 w-3" /> {t.label}
          </button>
        ))}
      </div>

      <div className="px-5 pt-3 pb-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by client or message…"
          className="w-full bg-card border border-border rounded-lg px-3 py-2 text-xs placeholder:text-muted-foreground focus:outline-none focus:border-primary/50"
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
          if (filtered.length === 0) return (
            <Card data-testid="card-triage-empty">
              <CardContent className="p-8 text-center">
                <Inbox className="h-10 w-10 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{search.trim() ? "No matches." : "Inbox zero. Nothing in this lane."}</p>
              </CardContent>
            </Card>
          );
          return filtered.map(t => (
            <Card
              key={t.id}
              className="cursor-pointer hover-elevate"
              onClick={() => setOpenThread(t.id)}
              data-testid={`thread-${t.id}`}
            >
              <CardContent className="p-3.5">
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                      <User className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate" data-testid={`thread-client-${t.id}`}>{t.clientName}</p>
                      <p className="text-[10px] text-muted-foreground">{timeAgo(t.lastMessageAt)} · {t.messageCount} msg</p>
                    </div>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
                {t.lastMessage && (
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed pl-9" data-testid={`thread-preview-${t.id}`}>
                    {t.lastMessage.senderRole === "ai" && <Sparkles className="inline h-3 w-3 mr-1 text-purple-400" />}
                    {t.lastMessage.senderRole === "coach" && <MessageCircle className="inline h-3 w-3 mr-1 text-primary" />}
                    {t.lastMessage.body}
                  </p>
                )}
              </CardContent>
            </Card>
          ));
        })()}
      </div>
    </div>
  );
}
