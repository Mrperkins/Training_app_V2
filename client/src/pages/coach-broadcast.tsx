import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, Sparkles, Megaphone, Users, Eye, MessageCircle, CheckCircle2 } from "lucide-react";

type Audience = "all" | "active" | "atrisk";

interface BroadcastRow {
  id: number;
  audience: Audience;
  body: string;
  recipientCount: number;
  sentAt: string | null;
  opens: number;
  replies: number;
}

interface ClientRow { clientUserId: string; }

function timeAgo(date: string | null): string {
  if (!date) return "—";
  const d = new Date(date);
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function CoachBroadcast() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [tab, setTab] = useState<"compose" | "history">("compose");
  const [audience, setAudience] = useState<Audience>("all");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  const clientsQ = useQuery<ClientRow[]>({ queryKey: ["/api/coach/clients"] });
  const historyQ = useQuery<BroadcastRow[]>({ queryKey: ["/api/coach/broadcasts"] });

  const totalClients = clientsQ.data?.length ?? 0;
  const audienceCount = (a: Audience): number => {
    if (a === "all") return totalClients;
    if (a === "active") return Math.max(0, totalClients - 1);
    return Math.min(1, totalClients);
  };

  const draftMutation = useMutation<{ draft: string }, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/broadcasts/draft", { audience });
      return res.json();
    },
    onSuccess: (data) => setMessage(data.draft),
    onError: (e) => toast({ title: "AI draft failed", description: e.message, variant: "destructive" }),
  });

  const sendMutation = useMutation<BroadcastRow, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/broadcasts", { audience, body: message });
      return res.json();
    },
    onSuccess: () => {
      setSent(true);
      queryClient.invalidateQueries({ queryKey: ["/api/coach/broadcasts"] });
    },
    onError: (e) => toast({ title: "Broadcast failed", description: e.message, variant: "destructive" }),
  });

  const audienceTiles: Array<{ id: Audience; label: string }> = [
    { id: "all", label: "All Clients" },
    { id: "active", label: "Active" },
    { id: "atrisk", label: "At Risk" },
  ];

  return (
    <div className="max-w-lg mx-auto pb-24" data-testid="page-coach-broadcast">
      <div className="px-5 pt-4 pb-4 border-b border-border/40">
        <button
          onClick={() => setLocation("/coach")}
          className="flex items-center gap-1.5 text-xs font-bold text-primary mb-2.5"
          data-testid="button-back-broadcast"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <div className="text-[11px] uppercase tracking-[0.15em] text-muted-foreground">Community</div>
        <h1 className="font-display text-3xl tracking-wide mt-0.5">
          <Megaphone className="inline h-6 w-6 mb-1 mr-1.5 text-purple-400" />
          <span className="text-purple-400">BROADCAST</span>
        </h1>
      </div>

      <div className="px-5 pt-3 pb-2 flex gap-1.5">
        {(["compose", "history"] as const).map(t => (
          <button
            key={t}
            onClick={() => { setTab(t); if (t === "compose") setSent(false); }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize border transition-colors ${
              tab === t
                ? "bg-purple-500 border-purple-500 text-white"
                : "bg-card border-border text-muted-foreground hover:text-foreground"
            }`}
            data-testid={`tab-broadcast-${t}`}
          >{t}</button>
        ))}
      </div>

      <div className="px-5 pt-2">
        {tab === "compose" && !sent && (
          <div className="space-y-4">
            <section>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground mb-2">Audience</p>
              <div className="grid grid-cols-3 gap-1.5">
                {audienceTiles.map(a => (
                  <button
                    key={a.id}
                    onClick={() => setAudience(a.id)}
                    className={`rounded-xl py-2.5 px-1 border text-[11px] font-bold transition-all ${
                      audience === a.id
                        ? "bg-purple-500/15 border-purple-500 text-purple-300"
                        : "bg-card border-border text-muted-foreground"
                    }`}
                    data-testid={`audience-${a.id}`}
                  >
                    {a.label}
                    <div className="font-display text-lg tracking-wider mt-0.5">{audienceCount(a.id)}</div>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Message</p>
                <button
                  type="button"
                  onClick={() => draftMutation.mutate()}
                  disabled={draftMutation.isPending}
                  className="text-[11px] font-bold text-purple-400 hover:text-purple-300 flex items-center gap-1 disabled:opacity-60"
                  data-testid="button-ai-draft"
                >
                  <Sparkles className="h-3 w-3" />
                  {draftMutation.isPending ? "Generating..." : "AI Draft"}
                </button>
              </div>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your broadcast or tap AI Draft above..."
                rows={5}
                className="resize-none"
                data-testid="input-broadcast-body"
              />
            </section>

            <Button
              onClick={() => message.trim() && sendMutation.mutate()}
              disabled={!message.trim() || sendMutation.isPending}
              className="w-full font-display text-base tracking-widest bg-purple-500 hover:bg-purple-600 text-white py-6"
              data-testid="button-send-broadcast"
            >
              <Megaphone className="h-4 w-4 mr-2" />
              {sendMutation.isPending ? "SENDING…" : `BROADCAST TO ${audienceCount(audience)} CLIENT${audienceCount(audience) === 1 ? "" : "S"}`}
            </Button>
          </div>
        )}

        {tab === "compose" && sent && (
          <div className="text-center py-10" data-testid="state-broadcast-sent">
            <CheckCircle2 className="h-14 w-14 text-green-400 mx-auto mb-3" />
            <div className="font-display text-2xl tracking-widest text-purple-400">BROADCAST SENT!</div>
            <p className="text-sm text-muted-foreground mt-2">Delivered to {audienceCount(audience)} clients</p>
            <Button
              variant="outline"
              className="mt-5"
              onClick={() => { setSent(false); setMessage(""); setTab("history"); }}
              data-testid="button-view-history"
            >View History</Button>
          </div>
        )}

        {tab === "history" && (
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-widest text-muted-foreground mb-2">Recent Broadcasts</p>
            {historyQ.isLoading ? (
              [1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-lg" />)
            ) : (historyQ.data?.length ?? 0) === 0 ? (
              <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">No broadcasts yet.</CardContent></Card>
            ) : (
              historyQ.data!.map(b => (
                <Card key={b.id} data-testid={`broadcast-${b.id}`}>
                  <CardContent className="p-3.5 space-y-2">
                    <p className="text-sm leading-relaxed" data-testid={`broadcast-body-${b.id}`}>{b.body}</p>
                    <div className="flex items-center gap-3 text-[10px]">
                      <span className="flex items-center gap-1 text-muted-foreground" data-testid={`broadcast-sent-${b.id}`}>
                        <Users className="h-3 w-3" /> {b.recipientCount} sent
                      </span>
                      <span className="flex items-center gap-1 text-green-400" data-testid={`broadcast-opens-${b.id}`}>
                        <Eye className="h-3 w-3" /> {b.opens} opens
                      </span>
                      <span className="flex items-center gap-1 text-purple-400" data-testid={`broadcast-replies-${b.id}`}>
                        <MessageCircle className="h-3 w-3" /> {b.replies} replies
                      </span>
                    </div>
                    <div className="text-[10px] text-muted-foreground">{timeAgo(b.sentAt)}</div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
