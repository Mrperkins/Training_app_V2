// Page: Your Coaching Team — the shared team conversation.
//
// One chat thread that routes across every persona and PROPOSES actuating
// changes. Proposed actions render a confirm card; tapping "Apply" executes
// through the existing gated endpoints (apply-pathway cascade, rehab start,
// profile update) or routes to the dedicated builder.

import { useCapabilities } from "@/lib/capabilities";
import { useState, useRef, useEffect, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Sparkles, Send, ArrowRight, Trash2, Check, ImagePlus, Mic, Square, X, Radio, PhoneOff } from "lucide-react";
import { C } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { AiUsageInline } from "@/components/ai-usage";
import { isAiLimitError, openCredits } from "@/lib/ai-limit";

const D = {
  bg: C.ink, card: C.ink2, card2: C.ink3, border: C.seam, volt: C.volt,
  t1: C.t1, t2: C.t2, t3: C.t3, t4: C.t4, sans: "var(--font-sans)", disp: "var(--font-display)",
};

// data:<mime>;base64,<data> → { base64 (no prefix), mediaType, preview (full data URL) }
function fileToBase64(file: File): Promise<{ base64: string; mediaType: string; preview: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const [meta, b64] = result.split(",");
      const mt = /data:([^;]+)/.exec(meta)?.[1] || "image/jpeg";
      resolve({ base64: b64, mediaType: mt, preview: result });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
const IMG_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
// Coach launcher: named destinations -> routes.
const NAV_ROUTES: Record<string, string> = {
  home: "/", workout: "/workout", nutrition: "/nutrition", recovery: "/recovery-hub",
  progress: "/progress", records: "/progress", power_profile: "/power-profile",
  sleep: "/sleep", assessments: "/assessments", recovery_coach: "/recovery-coach",
  profile: "/profile", programs: "/programs",
};

type CoachAction = { kind: string; summary: string; params: Record<string, any> };
type Attach = { base64: string; mediaType: string; preview: string };
type Msg = { id?: number; role: "user" | "assistant"; content: string; action?: CoachAction | null; image?: { data: string; mediaType: string } | null; specialist?: string | null; source?: string | null };

const SOURCE_LABEL: Record<string, string> = { dietitian: "Meal plan chat", recovery: "Recovery chat", debrief: "Session debrief" };

// Who on the team led an assistant reply (server: team-brain TEAM_ROLES).
const ROLE_TITLE: Record<string, string> = {
  head: "Head Coach", trainer: "Head Coach", nutrition: "Nutritionist", recovery: "Recovery Coach",
  pt: "Rehab Coach", longevity: "Longevity Coach", form: "Form Coach",
};

const SUGGESTIONS = [
  "I want to build muscle — where do I start?",
  "My right knee has been aching. What should I do?",
  "Switch my goal to fat loss",
  "Plan my training days around a Mon/Wed/Fri schedule",
];

// In-chat specialist chips. Tapping one asks the ONE unified coach to answer
// through a given lens (server maps these to COACH_FOCUS_STEER). Sticky until
// tapped again or another is chosen.
type CoachFocus = "trainer" | "nutrition" | "recovery" | "pt" | "form" | "longevity";
const SPECIALISTS: { key: CoachFocus; label: string }[] = [
  { key: "trainer", label: "Head Coach" },
  { key: "nutrition", label: "Nutritionist" },
  { key: "recovery", label: "Recovery Coach" },
  { key: "pt", label: "Rehab Coach" },
  { key: "form", label: "Form Coach" },
  { key: "longevity", label: "Longevity Coach" },
];
const initialFocus = (): CoachFocus | null => {
  try {
    const f = new URLSearchParams(window.location.search).get("focus");
    return SPECIALISTS.some((s) => s.key === f) ? (f as CoachFocus) : null;
  } catch { return null; }
};

export default function CoachAgentPage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [draft, setDraft] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [pending, setPending] = useState(false);
  const [appliedIds, setAppliedIds] = useState<Set<number>>(new Set());
  const [attach, setAttach] = useState<Attach | null>(null);
  const [recording, setRecording] = useState(false);
  const [live, setLive] = useState<"idle" | "connecting" | "live">("idle");
  const [specialist, setSpecialist] = useState<CoachFocus | null>(initialFocus);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveAudioRef = useRef<HTMLAudioElement | null>(null);

  const caps = useCapabilities();
  const { data: liveCap } = useQuery<{ configured: boolean }>({ queryKey: ["/api/coach-agent/realtime/capability"] });

  type HistoryRow = { id: number; role: "user" | "assistant"; content: string; action?: CoachAction | null; imageBase64?: string | null; imageMediaType?: string | null; specialist?: string | null; source?: string | null };
  const { data: history } = useQuery<{ messages: HistoryRow[] }>({ queryKey: ["/api/coach-agent/history"] });
  useEffect(() => {
    if (history?.messages) {
      setMsgs(history.messages.map((m) => ({
        id: m.id, role: m.role, content: m.content, action: m.action ?? null, specialist: m.specialist ?? null, source: m.source ?? null,
        image: m.imageBase64 ? { data: m.imageBase64, mediaType: m.imageMediaType || "image/jpeg" } : null,
      })));
    }
  }, [history]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, pending]);

  const send = async (text: string) => {
    const t = text.trim();
    const img = attach;
    if ((!t && !img) || pending) return;
    setDraft("");
    setAttach(null);
    setMsgs((m) => [...m, { role: "user", content: t, image: img ? { data: img.base64, mediaType: img.mediaType } : null }]);
    setPending(true);
    try {
      const res = await apiRequest("POST", "/api/coach-agent/message", {
        message: t,
        ...(img ? { image: img.base64, mediaType: img.mediaType } : {}),
        ...(specialist ? { focus: specialist } : {}),
      });
      const turn = await res.json();
      setMsgs((m) => [...m, { role: "assistant", content: turn.reply, action: turn.action, specialist: turn.specialist }]);
    } catch (e: any) {
      if (isAiLimitError(e)) {
        // The global sheet explains the limit; keep the message so they can resend later.
        setDraft(t);
        setMsgs((m) => m.slice(0, -1));
      } else {
        setMsgs((m) => [...m, { role: "assistant", content: "Something went wrong reaching your team. Try again." }]);
      }
    } finally {
      queryClient.invalidateQueries({ queryKey: ["/api/ai/usage"] });
      setPending(false);
    }
  };

  const onPickImage = async (file: File | undefined) => {
    if (!file) return;
    const enc = await fileToBase64(file);
    const mediaType = IMG_TYPES.includes(enc.mediaType) ? enc.mediaType : "image/jpeg";
    setAttach({ base64: enc.base64, mediaType, preview: enc.preview });
  };

  // Voice-to-text: record a clip, send to /transcribe (OpenAI Whisper-class),
  // append the text into the composer (editable before send).
  const toggleMic = async () => {
    if (recording) { recRef.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        const b64 = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve((r.result as string).split(",")[1] || "");
          r.readAsDataURL(blob);
        });
        try {
          const res = await apiRequest("POST", "/api/coach-agent/transcribe", { audio: b64 });
          const { text } = await res.json();
          if (text) setDraft((d) => (d ? d + " " : "") + text);
        } catch { toast({ title: "Couldn't transcribe", variant: "destructive" }); }
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast({ title: "Microphone unavailable", description: "Allow mic access to use voice input.", variant: "destructive" });
    }
  };

  // Live full-duplex conversation via OpenAI Realtime over WebRTC. The browser
  // talks directly to OpenAI using a short-lived token minted server-side and
  // seeded with the coach persona + athlete context.
  const stopLive = () => {
    try { pcRef.current?.close(); } catch { /* ignore */ }
    pcRef.current = null;
    liveStreamRef.current?.getTracks().forEach((t) => t.stop());
    liveStreamRef.current = null;
    if (liveAudioRef.current) { liveAudioRef.current.srcObject = null; }
    setLive("idle");
  };
  const startLive = async () => {
    if (live !== "idle") { stopLive(); return; }
    setLive("connecting");
    try {
      const sessRes = await apiRequest("POST", "/api/coach-agent/realtime/session", {});
      const { session, model, baseUrl } = await sessRes.json();
      const ephemeral = session?.client_secret?.value;
      if (!ephemeral) throw new Error("No session token");
      const realtimeOrigin = (baseUrl || "https://api.openai.com").replace(/\/+$/, "");

      const pc = new RTCPeerConnection();
      pcRef.current = pc;
      // Remote audio (the coach's voice).
      const audioEl = liveAudioRef.current ?? new Audio();
      audioEl.autoplay = true;
      liveAudioRef.current = audioEl;
      pc.ontrack = (e) => { audioEl.srcObject = e.streams[0]; };
      // Mic up.
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      liveStreamRef.current = mic;
      mic.getTracks().forEach((t) => pc.addTrack(t, mic));
      // Data channel for transcripts.
      const dc = pc.createDataChannel("oai-events");
      dc.onmessage = (e) => {
        try {
          const ev = JSON.parse(e.data);
          if (ev.type === "conversation.item.input_audio_transcription.completed" && ev.transcript) {
            setMsgs((m) => [...m, { role: "user", content: ev.transcript }]);
          } else if (ev.type === "response.audio_transcript.done" && ev.transcript) {
            setMsgs((m) => [...m, { role: "assistant", content: ev.transcript }]);
          }
        } catch { /* non-JSON event */ }
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "disconnected", "closed"].includes(pc.connectionState)) stopLive();
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const sdpRes = await fetch(`${realtimeOrigin}/v1/realtime?model=${encodeURIComponent(model)}`, {
        method: "POST",
        body: offer.sdp,
        headers: { Authorization: `Bearer ${ephemeral}`, "Content-Type": "application/sdp" },
      });
      if (!sdpRes.ok) throw new Error("Realtime handshake failed");
      const answer = { type: "answer" as const, sdp: await sdpRes.text() };
      await pc.setRemoteDescription(answer);
      setLive("live");
    } catch (e: any) {
      stopLive();
      toast({ title: "Couldn't start live voice", description: e?.message, variant: "destructive" });
    }
  };
  useEffect(() => () => stopLive(), []); // cleanup on unmount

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
        case "navigate":
          navigate(NAV_ROUTES[action.params.target as string] ?? "/"); return { navigated: true };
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
      const navKinds = ["open_program_builder", "open_nutrition", "navigate"];
      if (!navKinds.includes(action.kind)) toast({ title: "Done", description: action.summary });
    },
    onError: (e: any) => toast({ title: "Couldn't apply", description: e?.message, variant: "destructive" }),
  });

  const clearMut = useMutation({
    mutationFn: async () => (await apiRequest("DELETE", "/api/coach-agent/history")).json(),
    onSuccess: () => { setMsgs([]); setAppliedIds(new Set()); },
  });

  return (
    <div style={{ minHeight: "calc(100dvh - 57px - 80px)", background: D.bg, color: D.t1, fontFamily: D.sans, display: "flex", flexDirection: "column", maxWidth: 760, margin: "0 auto" }} data-testid="page-coach-agent">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 16px 12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Sparkles size={22} color={D.volt} />
          <div>
            <div style={{ fontSize: 22, fontWeight: 500, fontFamily: D.sans, letterSpacing: "-0.02em" }}>Your Coaching Team</div>
            <div style={{ fontSize: 12, color: D.t4 }}>Head Coach, Nutritionist, Recovery Coach and Rehab Coach. One conversation, one plan.</div>
            <button aria-label="AI usage" onClick={openCredits} data-testid="button-ai-usage" style={{ background: "none", border: "none", padding: 0, marginTop: 4, cursor: "pointer" }}>
              <AiUsageInline />
            </button>
          </div>
        </div>
        {msgs.length > 0 && (
          <button aria-label="Clear chat" onClick={() => clearMut.mutate()} data-testid="button-clear-chat" style={{ background: "transparent", border: `1px solid ${D.border}`, borderRadius: 8, color: D.t3, padding: 7, cursor: "pointer" }}>
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "8px 16px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        {msgs.length === 0 && (
          <div style={{ marginTop: 24 }}>
            <p style={{ fontSize: 14, color: D.t2, marginBottom: 14 }}>Ask the team anything, or tell us what you want to change. The right specialist answers, and everyone sees the conversation, so you never repeat yourself.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} data-testid="chip-suggestion" style={{ textAlign: "left", padding: "10px 13px", borderRadius: 10, background: D.card, border: `1px solid ${D.border}`, color: D.t2, fontSize: 13, cursor: "pointer" }}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} style={{ alignSelf: m.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%" }}>
            {m.role === "assistant" ? (
              <div data-testid="msg-specialist" style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: D.t3, margin: "0 0 4px 4px" }}>
                {ROLE_TITLE[m.specialist || "head"] ?? "Your team"}{m.source && SOURCE_LABEL[m.source] ? ` · ${SOURCE_LABEL[m.source]}` : ""}
              </div>
            ) : m.source && SOURCE_LABEL[m.source] ? (
              <div data-testid="msg-user-source" style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: D.t3, margin: "0 4px 4px 0", textAlign: "right" }}>
                To {ROLE_TITLE[m.specialist || "head"]} · {SOURCE_LABEL[m.source]}
              </div>
            ) : null}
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
              {m.image && (
                <img
                  src={m.image.data.startsWith("data:") ? m.image.data : `data:${m.image.mediaType};base64,${m.image.data}`}
                  alt="attachment"
                  data-testid="msg-image"
                  style={{ maxWidth: "100%", borderRadius: 10, marginBottom: m.content ? 8 : 0, display: "block" }}
                />
              )}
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
        {pending && <div style={{ alignSelf: "flex-start", color: D.t4, fontSize: 13, padding: "6px 4px" }}>Your team is thinking…</div>}
      </div>

      {/* Live voice banner */}
      {live !== "idle" && (
        <div data-testid="banner-live" style={{ margin: "0 16px", padding: "10px 14px", borderRadius: 12, background: "color-mix(in srgb, var(--volt) 8%, transparent)", border: `1px solid ${D.volt}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: D.volt, display: "inline-block", animation: "pulse 1.4s ease-in-out infinite" }} />
            <span style={{ fontSize: 12.5, fontWeight: 700, color: D.t1 }}>
              {live === "connecting" ? "Connecting live voice…" : "Live — just talk. Switch to text to change your plan."}
            </span>
          </div>
          <button onClick={stopLive} data-testid="button-end-live" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 12px", borderRadius: 8, background: "transparent", color: D.t2, border: `1px solid ${D.border}`, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            <PhoneOff size={14} /> End
          </button>
        </div>
      )}

      {/* Composer */}
      <div data-testid="composer" style={{ position: "sticky", bottom: "calc(58px + env(safe-area-inset-bottom, 0px))", zIndex: 20, background: D.bg, padding: "10px 16px 14px", borderTop: `1px solid ${D.border}` }}>
        {/* Attached-image thumbnail */}
        {attach && (
          <div data-testid="attach-thumb" style={{ position: "relative", display: "inline-block", marginBottom: 8 }}>
            <img src={attach.preview} alt="attachment" style={{ height: 64, borderRadius: 8, display: "block", border: `1px solid ${D.border}` }} />
            <button aria-label="Remove attachment"
              onClick={() => setAttach(null)}
              data-testid="button-remove-attach"
              style={{ position: "absolute", top: -8, right: -8, width: 22, height: 22, borderRadius: 11, background: C.ink, border: `1px solid ${D.border}`, color: D.t2, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
            >
              <X size={13} />
            </button>
          </div>
        )}
        {/* Specialist chips — the one coach, wearing different hats. */}
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 2 }} data-testid="row-specialists">
          {SPECIALISTS.map((s) => {
            const on = specialist === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setSpecialist(on ? null : s.key)}
                data-testid={`chip-specialist-${s.key}`}
                style={{
                  flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 5,
                  padding: "5px 11px", borderRadius: 999, cursor: "pointer", fontSize: 12, fontWeight: 700,
                  background: on ? D.volt : "transparent",
                  color: on ? C.ink : D.t2,
                  border: `1px solid ${on ? D.volt : D.border}`,
                }}
              >
                {s.label}
              </button>
            );
          })}
        </div>
        {specialist && (
          <p style={{ fontSize: 11, color: D.t3, margin: "0 0 8px 2px" }} data-testid="text-specialist-hint">
            Your {SPECIALISTS.find((s) => s.key === specialist)?.label} leads the next reply. The rest of the team still sees everything.
          </p>
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} data-testid="input-coach-image" onChange={(e) => { onPickImage(e.target.files?.[0]); e.target.value = ""; }} />
          <button onClick={() => fileRef.current?.click()} disabled={pending} data-testid="button-attach-image" aria-label="Attach image" title="Attach image" style={iconBtn(D)}>
            <ImagePlus size={18} />
          </button>
          {caps.voice && <button onClick={toggleMic} disabled={pending} data-testid="button-mic" aria-label="Voice input" title="Voice input" style={iconBtn(D, recording)}>
            {recording ? <Square size={16} /> : <Mic size={18} />}
          </button>}
          {liveCap?.configured && (
            <button onClick={startLive} disabled={live === "connecting"} data-testid="button-live" title="Live conversation" style={iconBtn(D, live === "live")}>
              {live === "live" ? <PhoneOff size={17} /> : <Radio size={18} />}
            </button>
          )}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") send(draft); }}
            placeholder={recording ? "Listening…" : "Message your team…"}
            data-testid="input-coach-message"
            aria-label="Message your team"
            style={{ flex: 1, minWidth: 0, padding: "11px 14px", borderRadius: 10, background: D.card, border: `1px solid ${D.border}`, color: D.t1, fontSize: 14 }}
          />
          <button onClick={() => send(draft)} disabled={pending || (!draft.trim() && !attach)} data-testid="button-send" aria-label="Send" style={{ flexShrink: 0, padding: "0 14px", height: 42, borderRadius: 10, background: D.volt, color: C.ink, border: "none", fontWeight: 800, cursor: "pointer", opacity: pending || (!draft.trim() && !attach) ? 0.5 : 1 }}>
            <Send size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}

function iconBtn(D: any, active?: boolean): CSSProperties {
  return {
    width: 42, height: 42, flexShrink: 0, borderRadius: 10, cursor: "pointer",
    background: active ? "rgba(239,68,68,0.15)" : D.card,
    border: `1px solid ${active ? "rgba(239,68,68,0.5)" : D.border}`,
    color: active ? "#ef4444" : D.t2,
    display: "flex", alignItems: "center", justifyContent: "center",
  };
}

function ActionCard({ action, pending, onApply, appliedKey, appliedSet }: {
  action: CoachAction; applied: boolean; pending: boolean; onApply: () => void;
  appliedKey: number; appliedSet: Set<number>;
}) {
  const isApplied = appliedSet.has(appliedKey);
  const isNav = action.kind === "open_program_builder" || action.kind === "open_nutrition" || action.kind === "navigate";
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
