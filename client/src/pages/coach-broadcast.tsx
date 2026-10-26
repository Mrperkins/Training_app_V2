/**
 * client/src/pages/coach-broadcast.tsx
 *
 * Page: Coach Broadcast. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, Sparkles, Megaphone, Users, Eye, MessageCircle } from "lucide-react";
import { PATHWAYS, PATHWAY_KEYS, type PathwayKey } from "@shared/pathways";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import { asDate } from "@/lib/dates";

type Audience = "all" | "active" | "atrisk" | "pathway" | "manual";

interface BroadcastRow {
  id: number;
  audience: Audience;
  body: string;
  recipientCount: number;
  sentAt: string | null;
  opens: number;
  opens24h: number;
  replies: number;
}

interface ClientRow {
  clientUserId: string;
  displayName?: string | null;
  pathway?: PathwayKey | null;
}

function timeAgo(date: string | null): string {
  if (!date) return "—";
  const d = asDate(date);
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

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
};

const GHOST_BTN: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-sans)",
  cursor: "pointer",
};

export default function CoachBroadcast() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { toast } = useToast();
  const [tab, setTab] = useState<"compose" | "history">("compose");
  const [audience, setAudience] = useState<Audience>("all");
  const [pathway, setPathway] = useState<PathwayKey>(PATHWAY_KEYS[0]);
  const [manualIds, setManualIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [topic, setTopic] = useState("");
  const [sent, setSent] = useState(false);

  // Preload audience + manual client IDs from URL query params (e.g. when the
  // Command Center bulk action bar passes ?audience=manual&clientIds=a,b,c).
  // Re-runs when the query string changes so deep-links replace selection.
  useEffect(() => {
    if (!search) return;
    const params = new URLSearchParams(search);
    const a = params.get("audience");
    if (a === "all" || a === "active" || a === "atrisk" || a === "pathway" || a === "manual") {
      setAudience(a);
    }
    if (a === "pathway") {
      const p = params.get("pathway");
      if (p && (PATHWAY_KEYS as readonly string[]).includes(p)) {
        setPathway(p as PathwayKey);
      }
    }
    if (a === "manual") {
      const ids = params.get("clientIds");
      if (ids) {
        const parsed = ids.split(",").map(s => s.trim()).filter(Boolean);
        if (parsed.length > 0) setManualIds(parsed);
      }
    }
  }, [search]);

  const clientsQ = useQuery<ClientRow[]>({ queryKey: ["/api/coach/clients"] });
  const historyQ = useQuery<BroadcastRow[]>({ queryKey: ["/api/coach/broadcasts"] });

  const previewQ = useQuery<{ count: number; clientIds: string[] }>({
    queryKey: ["/api/coach/broadcasts/audience-preview", audience, pathway, manualIds.join(",")],
    queryFn: async () => {
      const params = new URLSearchParams({ audience });
      if (audience === "pathway") params.set("pathway", pathway);
      if (audience === "manual") params.set("clientIds", manualIds.join(","));
      const res = await fetch(`/api/coach/broadcasts/audience-preview?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });
  const audienceCount = previewQ.data?.count ?? 0;

  const buildPayload = () => {
    const payload: Record<string, unknown> = { audience };
    if (audience === "pathway") payload.pathway = pathway;
    if (audience === "manual") payload.clientIds = manualIds;
    return payload;
  };

  const buildDraftPayload = () => {
    const payload = buildPayload();
    if (topic.trim()) payload.prompt = topic.trim();
    return payload;
  };

  const draftMutation = useMutation<{ draft: string }, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/broadcasts/draft", buildDraftPayload());
      return res.json();
    },
    onSuccess: (data) => setMessage(data.draft),
    onError: (e) => toast({ title: "AI draft failed", description: e.message, variant: "destructive" }),
  });

  const sendMutation = useMutation<BroadcastRow, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/broadcasts", { ...buildPayload(), body: message });
      return res.json();
    },
    onSuccess: () => {
      setSent(true);
      queryClient.invalidateQueries({ queryKey: ["/api/coach/broadcasts"] });
    },
    onError: (e) => toast({ title: "Broadcast failed", description: e.message, variant: "destructive" }),
  });

  const audienceTiles: Array<{ id: Audience; label: string }> = [
    { id: "all", label: "All" },
    { id: "active", label: "Active" },
    { id: "atrisk", label: "At Risk" },
    { id: "pathway", label: "Pathway" },
    { id: "manual", label: "Manual" },
  ];

  const toggleManual = (id: string) => {
    setManualIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  return (
    <div
      className="max-w-lg mx-auto pb-24"
      style={{ background: C.ink, minHeight: "100vh", color: C.t1 }}
      data-testid="page-coach-broadcast"
    >
      <div className="px-5 pt-4 pb-4" style={{ borderBottom: `1px solid ${C.seam}` }}>
        <button
          onClick={() => setLocation("/coach")}
          className="flex items-center gap-1.5 mb-2.5"
          style={{ color: C.volt, fontSize: 11, fontWeight: 700, background: "transparent", border: "none", cursor: "pointer" }}
          data-testid="button-back-broadcast"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <Label>Community</Label>
        <h1 style={{
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: 30,
          letterSpacing: "0.05em",
          marginTop: 4,
          color: C.orchid,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}>
          <Megaphone className="h-6 w-6" style={{ color: C.orchid }} />
          BROADCAST
        </h1>
      </div>

      <div className="px-5 pt-3 pb-2 flex gap-1.5">
        {(["compose", "history"] as const).map(t => {
          const active = tab === t;
          return (
            <button
              key={t}
              onClick={() => { setTab(t); if (t === "compose") setSent(false); }}
              style={{
                padding: "6px 14px",
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 700,
                textTransform: "capitalize",
                border: `1px solid ${active ? C.orchid : C.seam}`,
                background: active ? tint(C.orchid, 13) : C.ink2,
                color: active ? C.orchid : C.t3,
                cursor: "pointer",
                fontFamily: "var(--font-sans)",
              }}
              data-testid={`tab-broadcast-${t}`}
            >{t}</button>
          );
        })}
      </div>

      <div className="px-5 pt-2">
        {tab === "compose" && !sent && (
          <div className="space-y-4">
            <section>
              <div style={{ marginBottom: 10 }}>
                <Label>Audience</Label>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {audienceTiles.map(a => {
                  const active = audience === a.id;
                  return (
                    <button
                      key={a.id}
                      onClick={() => setAudience(a.id)}
                      style={{
                        borderRadius: 8,
                        padding: "10px 4px",
                        border: `1px solid ${active ? C.orchid : C.seam}`,
                        background: active ? tint(C.orchid, 13) : C.ink2,
                        color: active ? C.orchid : C.t3,
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                        cursor: "pointer",
                        fontFamily: "var(--font-sans)",
                      }}
                      data-testid={`audience-${a.id}`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
              <div style={{ marginTop: 8, color: C.t4, fontSize: 10 }} data-testid="text-audience-count">
                {previewQ.isLoading ? <Dots size={4} /> : `${audienceCount} recipient${audienceCount === 1 ? "" : "s"}`}
              </div>

              {audience === "pathway" && (
                <div className="mt-3 grid grid-cols-2 gap-1.5" data-testid="picker-pathway">
                  {PATHWAY_KEYS.map(k => {
                    const active = pathway === k;
                    return (
                      <button
                        key={k}
                        onClick={() => setPathway(k)}
                        style={{
                          borderRadius: 8,
                          padding: "8px 10px",
                          border: `1px solid ${active ? C.orchid : C.seam}`,
                          background: active ? tint(C.orchid, 13) : C.ink2,
                          color: active ? C.orchid : C.t3,
                          fontSize: 11,
                          fontWeight: 600,
                          textAlign: "left",
                          cursor: "pointer",
                          fontFamily: "var(--font-sans)",
                        }}
                        data-testid={`pathway-${k}`}
                      >
                        {PATHWAYS[k].label}
                      </button>
                    );
                  })}
                </div>
              )}

              {audience === "manual" && (
                <div
                  className="mt-3 max-h-48 overflow-y-auto"
                  style={{ border: `1px solid ${C.seam}`, borderRadius: 8, background: C.ink2 }}
                  data-testid="picker-manual"
                >
                  {(clientsQ.data ?? []).length === 0 && (
                    <p style={{ padding: 12, fontSize: 11, color: C.t4 }}>No clients to pick.</p>
                  )}
                  {(clientsQ.data ?? []).map((c, idx) => {
                    const checked = manualIds.includes(c.clientUserId);
                    return (
                      <label
                        key={c.clientUserId}
                        className="flex items-center gap-2 px-3 py-2 cursor-pointer hover-elevate"
                        style={{ borderTop: idx === 0 ? "none" : `1px solid ${C.seam}` }}
                        data-testid={`manual-client-${c.clientUserId}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleManual(c.clientUserId)}
                          style={{ accentColor: C.orchid }}
                        />
                        <span style={{ fontSize: 12, color: C.t2 }}>{c.displayName || c.clientUserId.slice(0, 8)}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>

            <section>
              <div style={{ marginBottom: 8 }}>
                <Label>Topic (optional, guides AI Draft)</Label>
              </div>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Hydration before tomorrow's leg day"
                style={{
                  width: "100%",
                  background: C.ink3,
                  border: `1px solid ${C.seam}`,
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontSize: 12,
                  color: C.t1,
                  marginBottom: 12,
                  outline: "none",
                  fontFamily: "var(--font-sans)",
                }}
                data-testid="input-broadcast-topic"
              />
              <div className="flex items-center justify-between gap-2 mb-2">
                <Label>Message</Label>
                <button
                  type="button"
                  onClick={() => draftMutation.mutate()}
                  disabled={draftMutation.isPending}
                  style={{
                    border: `1px solid ${C.orchid}`,
                    color: C.orchid,
                    background: tint(C.orchid, 6),
                    borderRadius: 8,
                    padding: "6px 12px",
                    fontSize: 11,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    cursor: "pointer",
                    opacity: draftMutation.isPending ? 0.6 : 1,
                    fontFamily: "var(--font-sans)",
                  }}
                  data-testid="button-ai-draft"
                >
                  <Sparkles className="h-3 w-3" />
                  {draftMutation.isPending ? <Dots size={4} color={C.orchid} /> : "AI Draft"}
                </button>
              </div>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your broadcast or tap AI Draft above..."
                rows={5}
                className="resize-none"
                style={{
                  background: C.ink3,
                  border: `1px solid ${C.seam}`,
                  borderRadius: 8,
                  color: C.t1,
                }}
                data-testid="input-broadcast-body"
              />
            </section>

            <button
              onClick={() => message.trim() && sendMutation.mutate()}
              disabled={!message.trim() || sendMutation.isPending}
              style={{ ...PRIMARY_CTA, opacity: !message.trim() || sendMutation.isPending ? 0.5 : 1 }}
              data-testid="button-send-broadcast"
            >
              <Megaphone className="h-4 w-4" />
              {sendMutation.isPending ? <Dots color={C.ink} /> : `BROADCAST TO ${audienceCount} CLIENT${audienceCount === 1 ? "" : "S"}`}
            </button>
          </div>
        )}

        {tab === "compose" && sent && (
          <div className="text-center py-10" data-testid="state-broadcast-sent">
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
              <div style={{
                width: 56, height: 56, borderRadius: "50%",
                background: tint(C.emerald, 13),
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <Ic n="check" sz={28} col={C.emerald} />
              </div>
            </div>
            <div style={{
              fontFamily: "var(--font-display)",
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: "0.1em",
              color: C.orchid,
            }}>BROADCAST SENT</div>
            <p style={{ color: C.t3, fontSize: 13, marginTop: 8 }}>Delivered to {audienceCount} clients</p>
            <button
              style={{ ...GHOST_BTN, marginTop: 20 }}
              onClick={() => { setSent(false); setMessage(""); setTab("history"); }}
              data-testid="button-view-history"
            >View History</button>
          </div>
        )}

        {tab === "history" && (
          <div className="space-y-2">
            <div style={{ marginBottom: 10 }}>
              <Label>Recent Broadcasts</Label>
            </div>
            {historyQ.isLoading ? (
              [1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-lg" />)
            ) : (historyQ.data?.length ?? 0) === 0 ? (
              <div style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderRadius: 12,
                padding: 32,
                textAlign: "center",
                color: C.t4,
                fontSize: 13,
              }}>No broadcasts yet.</div>
            ) : (
              historyQ.data!.map(b => (
                <div
                  key={b.id}
                  style={{
                    background: C.ink2,
                    border: `1px solid ${C.seam}`,
                    borderRadius: 12,
                    padding: 14,
                  }}
                  data-testid={`broadcast-${b.id}`}
                >
                  <p style={{ fontSize: 13, lineHeight: 1.5, color: C.t1, marginBottom: 8 }} data-testid={`broadcast-body-${b.id}`}>{b.body}</p>
                  <div className="flex items-center flex-wrap gap-3" style={{ fontSize: 10 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 4, color: C.t4 }} data-testid={`broadcast-sent-${b.id}`}>
                      <Users className="h-3 w-3" />
                      <Num size={12} color={C.t2}>{b.recipientCount}</Num>
                      <span>sent</span>
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 4, color: C.emerald }} data-testid={`broadcast-opens-${b.id}`}>
                      <Eye className="h-3 w-3" />
                      <Num size={12} color={C.emerald}>{b.opens}</Num>
                      <span>opens</span>
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 4, color: C.emerald }} data-testid={`broadcast-opens24h-${b.id}`}>
                      <Eye className="h-3 w-3" />
                      <Num size={12} color={C.emerald}>{b.opens24h}</Num>
                      <span>in 24h</span>
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 4, color: C.orchid }} data-testid={`broadcast-replies-${b.id}`}>
                      <MessageCircle className="h-3 w-3" />
                      <Num size={12} color={C.orchid}>{b.replies}</Num>
                      <span>replies</span>
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: C.t5, marginTop: 8 }}>{timeAgo(b.sentAt)}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
