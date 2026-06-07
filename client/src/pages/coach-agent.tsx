// Page: VOLT Coach — the unified conversational coach.
//
// One chat thread that routes across every persona and PROPOSES actuating
// changes. Proposed actions render a confirm card; tapping "Apply" executes
// through the existing gated endpoints (apply-pathway cascade, rehab start,
// profile update) or routes to the dedicated builder.

import { useState, useRef, useEffect, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Sparkles, Send, ArrowRight, Trash2, Check } from "lucide-react";
import { C } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const D = {
  bg: C.ink, card: C.ink2, card2: C.ink3, border: C.seam, volt: C.volt,
  t1: C.t1, t2: C.t2, t3: C.t3, t4: C.t4, sans: "'DM Sans',sans-serif", disp: "'Rajdhani',sans-serif",
};

type CoachAction = { kind: string; summary: string; params: Record<string, any> };
type Msg = { id?: number; role: "user" | "assistant"; content: string; action?: CoachAction | null };

const SUGGESTIONS = [
  "I want to build muscle — where do I start?",
  "My right knee has been aching. What should I do?",
  "Switch my goal to fat loss",
  "Plan my training days around a Mon/Wed/Fri schedule",
];

export default function CoachAgentPage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [draft, setDraft] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [pending, setPending] = useState(false);
  const [appliedIds, setAppliedIds] = useState<Set<number>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: history } = useQuery<{ messages: Msg[] }>({ queryKey: ["/api/coach-agent/history"] });
  useEffect(() => {
    if (history?.messages) setMsgs(history.messages);
  }, [history]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, pending]);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || pending) return;
    setDraft("");
    setMsgs((m) => [...m, { role: "user", content: t }]);
    setPending(true);
    try {
      const res = await apiRequest("POST", "/api/coach-agent/message", { message: t });
      const turn = await res.json();
      setMsgs((m) => [...m, { role: "assistant", content: turn.reply, action: turn.action }]);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", content: "Something went wrong reaching the coach. Try again." }]);
    } finally {
      setPending(false);
    }
  };

  const applyMut = useMutation({
    mutationFn: async (action: CoachAction) => {
      switch (action.kind) {
        case "set_goal":
          return (await apiRequest("POST", "/api/assessments/apply-pathway", { pathway: action.params.pathway })).json();
        case "start_recovery_path":
          return (await apiRequest("POST", "/api/rehab/protocols/start", { region: action.params.region })).json();
        case "set_training_days":
          return (await apiRequest("POST", "/api/profile", { trainingDayPattern: action.params.trainingDayPattern })).json();
        case "open_program_builder":
          navigate("/ai-program"); return { navigated: true };
        case "open_nutrition":
          navigate("/nutrition"); return { navigated: true };
        default:
          throw new Error("Unknown action");
      }
    },
    onSuccess: (_r, action) => {
      // Invalidate the surfaces an action touches so the app reflects it.
      queryClient.invalidateQueries({ queryKey: ["/api/daily-synthesis"] });
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      if (action.kind === "set_goal") queryClient.invalidateQueries({ queryKey: ["/api/nutrition/targets"] });
      if (action.kind === "start_recovery_path") { toast({ title: "Recovery path started" }); navigate("/recovery-coach"); return; }
      if (action.kind !== "open_program_builder" && action.kind !== "open_nutrition") toast({ title: "Done", description: action.summary });
    },
    onError: (e: any) => toast({ title: "Couldn't apply", description: e?.message, variant: "destructive" }),
  });

  const clearMut = useMutation({
    mutationFn: async () => (await apiRequest("DELETE", "/api/coach-agent/history")).json(),
    onSuccess: () => { setMsgs([]); setAppliedIds(new Set()); },
  });

  return (
    <div style={{ minHeight: "100vh", background: D.bg, color: D.t1, fontFamily: D.sans, display: "flex", flexDirection: "column", maxWidth: 760, margin: "0 auto" }} data-testid="page-coach-agent">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 16px 12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Sparkles size={22} color={D.volt} />
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, fontFamily: D.disp, letterSpacing: 1, textTransform: "uppercase" }}>VOLT Coach</div>
            <div style={{ fontSize: 12, color: D.t4 }}>Your trainer, dietitian, PT &amp; recovery coach — in one chat</div>
          </div>
        </div>
        {msgs.length > 0 && (
          <button onClick={() => clearMut.mutate()} data-testid="button-clear-chat" style={{ background: "transparent", border: `1px solid ${D.border}`, borderRadius: 8, color: D.t3, padding: 7, cursor: "pointer" }}>
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "8px 16px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        {msgs.length === 0 && (
          <div style={{ marginTop: 24 }}>
            <p style={{ fontSize: 14, color: D.t2, marginBottom: 14 }}>Ask me anything, or tell me what you want to change — I can set your goal, start a recovery path, plan your training, and more.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} data-testid="chip-suggestion" style={{ textAlign: "left", padding: "10px 13px", borderRadius: 10, background: D.card, border: `1px solid ${D.border}`, color: D.t2, fontSize: 13, cursor: "pointer" }}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} style={{ alignSelf: m.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%" }}>
            <div
              data-testid={`msg-${m.role}`}
              style={{
                padding: "10px 14px", borderRadius: 14, fontSize: 13.5, lineHeight: 1.5, whiteSpace: "pre-wrap",
                background: m.role === "user" ? D.volt : D.card,
                color: m.role === "user" ? C.ink : D.t1,
                border: m.role === "user" ? "none" : `1px solid ${D.border}`,
                fontWeight: m.role === "user" ? 600 : 400,
              }}
            >
              {m.content}
            </div>
            {m.role === "assistant" && m.action && (
              <ActionCard
                action={m.action}
                applied={m.id != null && appliedIds.has(m.id)}
                pending={applyMut.isPending}
                onApply={() => {
                  applyMut.mutate(m.action!);
                  if (m.id != null) setAppliedIds((s) => new Set(s).add(m.id!));
                  else setAppliedIds((s) => new Set(s).add(-i - 1));
                }}
                appliedKey={m.id ?? -i - 1}
                appliedSet={appliedIds}
              />
            )}
          </div>
        ))}
        {pending && <div style={{ alignSelf: "flex-start", color: D.t4, fontSize: 13, padding: "6px 4px" }}>Coach is thinking…</div>}
      </div>

      {/* Composer */}
      <div style={{ padding: "10px 16px 18px", borderTop: `1px solid ${D.border}`, display: "flex", gap: 8 }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") send(draft); }}
          placeholder="Message your coach…"
          data-testid="input-coach-message"
          style={{ flex: 1, padding: "11px 14px", borderRadius: 10, background: D.card, border: `1px solid ${D.border}`, color: D.t1, fontSize: 14 }}
        />
        <button onClick={() => send(draft)} disabled={pending || !draft.trim()} data-testid="button-send" style={{ padding: "0 16px", borderRadius: 10, background: D.volt, color: C.ink, border: "none", fontWeight: 800, cursor: "pointer", opacity: pending || !draft.trim() ? 0.5 : 1 }}>
          <Send size={17} />
        </button>
      </div>
    </div>
  );
}

function ActionCard({ action, pending, onApply, appliedKey, appliedSet }: {
  action: CoachAction; applied: boolean; pending: boolean; onApply: () => void;
  appliedKey: number; appliedSet: Set<number>;
}) {
  const isApplied = appliedSet.has(appliedKey);
  const isNav = action.kind === "open_program_builder" || action.kind === "open_nutrition";
  const cardStyle: CSSProperties = { marginTop: 8, padding: "12px 14px", borderRadius: 12, background: C.ink2, border: `1px solid ${D.volt}`, borderLeft: `3px solid ${D.volt}` };
  return (
    <div data-testid="card-coach-action" style={cardStyle}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: D.volt, marginBottom: 4 }}>Proposed action</div>
      <div style={{ fontSize: 13, color: D.t1, marginBottom: 10, lineHeight: 1.4 }}>{action.summary}</div>
      <button
        onClick={onApply}
        disabled={pending || isApplied}
        data-testid="button-apply-action"
        style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 9, background: isApplied ? "transparent" : D.volt, color: isApplied ? D.t3 : C.ink, border: isApplied ? `1px solid ${D.border}` : "none", fontSize: 12.5, fontWeight: 800, cursor: isApplied ? "default" : "pointer" }}
      >
        {isApplied ? <><Check size={14} /> Applied</> : isNav ? <>Open <ArrowRight size={14} /></> : <>Apply <ArrowRight size={14} /></>}
      </button>
    </div>
  );
}
