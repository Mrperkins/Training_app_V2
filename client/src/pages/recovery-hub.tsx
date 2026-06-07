/**
 * client/src/pages/recovery-hub.tsx
 *
 * Page: Recovery Hub. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

// Task #371 — Recovery Hub.
import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, MessageCircle, Send, Check, Clock, AlertTriangle, Heart, HeartPulse, Wrench, Plus, Play, Trash2, X } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, Arc, Num, Label, Rule, tint } from "@/lib/volt";
import {
  ALL_TOOLS, MODALITIES, MODALITY_BY_ID, READINESS_RECS, TOOL_BY_ID,
  type RecoveryModality, type ModalityCategory, type PlanSection,
  type ReadinessRec,
} from "@shared/recovery-modalities";

interface RecoveryRoutine {
  id: number;
  name: string;
  modalityIds: string[];
  createdAt: string;
}

const TONE_TO_COLOR: Record<string, string> = {
  emerald: C.emerald,
  amber:   C.amber,
  crimson: C.crimson,
  sapphire: C.sapphire,
  orchid:  C.orchid,
};

const CAT_COLOR: Record<string, string> = {
  SMR:         C.sapphire,
  Mobility:    C.orchid,
  Thermal:     C.amber,
  Compression: C.emerald,
  Other:       C.t4,
};

const LIB_TABS: { id: ModalityCategory; label: string; color: string }[] = [
  { id: "foam_rolling", label: "SMR",        color: C.sapphire },
  { id: "stretching",   label: "Stretching", color: C.sapphire },
  { id: "yoga",         label: "Yoga",       color: C.orchid },
  { id: "breathwork",   label: "Breathwork", color: C.emerald },
  { id: "cold_hot",     label: "Thermal",    color: C.amber },
  { id: "pt_protocols", label: "PT / CAR",   color: C.crimson },
];

interface TodayPayload {
  date: string;
  context: {
    toolIds: string[];
    readiness: number | null;
    readinessLevel: "high" | "medium" | "low";
    hrv: number | null;
    sleep: number | null;
    sorenessLocation: string | null;
    sorenessScore: number | null;
    lastSession: string | null;
    passiveOnly: boolean;
    inForcedDeload: boolean;
    lutealHigh: boolean;
    cyclePhase: "menstrual" | "follicular" | "ovulation" | "luteal" | null;
    trainingGoal: string;
    hasCheckInToday: boolean;
  };
  plan: PlanSection[];
  completedModalityIds: string[];
  recommendation: ReadinessRec;
}

interface StreakPayload {
  currentStreak: number;
  weekCompletionPct: number;
  weekDoneCount: number;
  weekTotalDays: number;
  days: { date: string; done: boolean }[];
}

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

function ToolSetup({
  initial, onSave, saving,
}: { initial: string[]; onSave: (ids: string[]) => void; saving: boolean }) {
  const [sel, setSel] = useState<string[]>(initial);
  const cats = Array.from(new Set(ALL_TOOLS.map(t => t.cat)));

  const toggle = (id: string) => {
    if (id === "nothing") { setSel(["nothing"]); return; }
    setSel(prev => {
      const without = prev.filter(x => x !== "nothing");
      return without.includes(id) ? without.filter(x => x !== id) : [...without, id];
    });
  };

  return (
    <div style={{
      maxWidth: 430, margin: "0 auto", minHeight: "100vh",
      background: C.void, color: C.t1, paddingBottom: 120,
      fontFamily: "'DM Sans',sans-serif",
    }} data-testid="recovery-hub-tool-setup">
      <div style={{ position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: `
          radial-gradient(ellipse at 20% 0%, ${tint(C.sapphire, 18)}, transparent 55%),
          linear-gradient(170deg, ${C.ink}, ${C.void})` }} />
        <div style={{
          position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
          background: `linear-gradient(180deg, transparent, ${C.volt}, transparent)`,
        }} />
        <div style={{ position: "relative", padding: "52px 20px 24px" }}>
          <Label color={C.t5} style={{ marginBottom: 6 }}>One-time setup</Label>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 48, color: C.t1, letterSpacing: 1.5, lineHeight: .88 }}>WHAT TOOLS</div>
          <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 48, color: C.volt, letterSpacing: 1.5, lineHeight: .88, marginBottom: 12 }}>DO YOU HAVE?</div>
          <div style={{ fontSize: 13, color: C.t4, lineHeight: 1.6 }}>
            Your plan will only include exercises you can actually do. Select everything available to you.
          </div>
        </div>
      </div>

      <div style={{ padding: "16px 20px 0" }}>
        {cats.map(cat => (
          <div key={cat} style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <div style={{ width: 4, height: 16, borderRadius: 2, background: CAT_COLOR[cat] || C.t4 }} />
              <Label color={CAT_COLOR[cat] || C.t4}>{cat}</Label>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {ALL_TOOLS.filter(t => t.cat === cat).map(tool => {
                const isSel = sel.includes(tool.id);
                const c = CAT_COLOR[cat] || C.t4;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="checkbox"
                    aria-checked={isSel}
                    onClick={() => toggle(tool.id)}
                    data-testid={`button-tool-${tool.id}`}
                    style={{
                      background: isSel ? tint(c, 10) : C.ink,
                      border: `1.5px solid ${isSel ? tint(c, 32) : C.seam}`,
                      borderRadius: 14, padding: "10px 14px", cursor: "pointer",
                      display: "flex", alignItems: "center", gap: 9,
                      transition: "all .15s",
                      boxShadow: isSel ? `0 0 12px ${tint(c, 13)}` : "none",
                    }}
                  >
                    <div style={{
                      width: 32, height: 32, borderRadius: 9, flexShrink: 0,
                      background: isSel ? tint(c, 13) : C.ink2,
                      border: `1px solid ${isSel ? tint(c, 20) : C.seam}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      {isSel
                        ? <Check size={14} color={c} strokeWidth={2.5} />
                        : <Wrench size={14} color={C.t5} />}
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 600, color: isSel ? c : C.t3, whiteSpace: "nowrap" }}>
                      {tool.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div style={{
        position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
        width: "100%", maxWidth: 430, zIndex: 50,
        padding: "12px 20px 34px",
        background: `linear-gradient(transparent, ${C.void} 40%)`,
      }}>
        {sel.length > 0 && (
          <div style={{ textAlign: "center", marginBottom: 8, fontSize: 11, color: C.volt, fontWeight: 700 }}>
            {sel.includes("nothing") ? "Bodyweight only selected" : `${sel.length} tool${sel.length !== 1 ? "s" : ""} selected`}
          </div>
        )}
        <button
          onClick={() => sel.length > 0 && onSave(sel)}
          disabled={sel.length === 0 || saving}
          data-testid="button-save-tools"
          style={{
            width: "100%", height: 54, borderRadius: 16,
            background: sel.length > 0 ? C.volt : C.ink,
            border: `1px solid ${sel.length > 0 ? C.volt : C.seam}`,
            cursor: sel.length > 0 && !saving ? "pointer" : "not-allowed",
            fontFamily: "'Rajdhani',sans-serif", fontSize: 20, letterSpacing: 2,
            color: sel.length > 0 ? C.void : C.t4,
            boxShadow: sel.length > 0 ? `0 4px 24px ${tint(C.volt, 25)}` : "none",
          }}
        >{saving ? "SAVING…" : "SAVE MY TOOLS →"}</button>
      </div>
    </div>
  );
}

function ExerciseTimer({ duration, onDone }: { duration: number; onDone?: () => void }) {
  const [remaining, setRemaining] = useState(duration);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    if (remaining <= 0) { onDone?.(); setRunning(false); return; }
    const t = setTimeout(() => setRemaining(r => r - 1), 1000);
    return () => clearTimeout(t);
  }, [running, remaining, onDone]);

  const pct = duration > 0 ? remaining / duration : 0;
  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }} data-testid="exercise-timer">
      <Arc pct={1 - pct} size={64} stroke={4} color={C.volt} glow>
        <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 16, color: C.volt, lineHeight: 1 }}>
          {mm}:{ss}
        </span>
      </Arc>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={() => setRunning(r => !r)}
          data-testid="button-timer-toggle"
          style={{
            height: 34, padding: "0 14px", borderRadius: 10,
            background: tint(C.volt, 12), border: `1px solid ${tint(C.volt, 22)}`,
            cursor: "pointer", fontFamily: "'Rajdhani',sans-serif",
            fontSize: 13, letterSpacing: 1, color: C.volt,
          }}
        >{running ? "PAUSE" : "START"}</button>
        <button
          onClick={() => { setRemaining(duration); setRunning(false); }}
          data-testid="button-timer-reset"
          style={{
            height: 34, padding: "0 12px", borderRadius: 10,
            background: C.ink, border: `1px solid ${C.seam}`, cursor: "pointer",
            fontSize: 11, fontWeight: 700, color: C.t4,
          }}
        >Reset</button>
      </div>
    </div>
  );
}

function ExerciseCard({
  ex, idx, done, onToggleDone,
}: {
  ex: RecoveryModality; idx: number;
  done: boolean; onToggleDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [timing, setTiming] = useState(false);

  return (
    <div
      data-testid={`card-recovery-modality-${ex.id}`}
      style={{
        background: done ? tint(C.emerald, 5) : C.ink,
        border: `1px solid ${done ? tint(C.emerald, 22) : open ? C.seamB : C.seam}`,
        borderRadius: 16, marginBottom: 8, overflow: "hidden",
        transition: "border-color .2s, background .2s",
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`modality-detail-${ex.id}`}
        onClick={() => setOpen(o => !o)}
        style={{
          width: "100%", padding: "13px 16px",
          display: "flex", alignItems: "center", gap: 12, cursor: "pointer",
          background: "transparent", border: "none", textAlign: "left",
          color: "inherit", font: "inherit",
        }}
        data-testid={`row-modality-toggle-${ex.id}`}
      >
        <div style={{
          width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          background: done ? tint(C.emerald, 14) : C.ink2,
          border: `1px solid ${done ? tint(C.emerald, 25) : C.seam}`,
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          {done
            ? <Check size={13} color={C.emerald} strokeWidth={3} />
            : <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 14, color: C.t4, lineHeight: 1 }}>{idx + 1}</span>}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 13, fontWeight: 700,
            color: done ? C.t4 : C.t1,
            textDecoration: done ? "line-through" : "none",
          }} data-testid={`text-modality-name-${ex.id}`}>{ex.name}</div>
          <div style={{ fontSize: 10, color: C.t4, marginTop: 1 }}>
            {ex.target} · {ex.sets}
          </div>
        </div>
        <div style={{
          background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 8,
          padding: "3px 8px", flexShrink: 0,
        }}>
          <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 13, color: C.t4 }}>
            {ex.duration >= 60 ? `${Math.round(ex.duration / 60)}m` : `${ex.duration}s`}
          </span>
        </div>
      </button>

      {open && (
        <div
          id={`modality-detail-${ex.id}`}
          style={{ borderTop: `1px solid ${C.seam}`, padding: "14px 16px" }}
        >
          <div style={{
            background: C.void, border: `1px solid ${C.seamB}`,
            borderRadius: 12, padding: "12px 14px", marginBottom: 12,
            borderLeft: `3px solid ${C.volt}`,
          }}>
            <Label color={C.volt} style={{ marginBottom: 5 }}>Coaching Cue</Label>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.7 }}>{ex.cue}</div>
          </div>

          <div style={{
            background: tint(C.emerald, 4), border: `1px solid ${tint(C.emerald, 13)}`,
            borderRadius: 12, padding: "10px 14px", marginBottom: 12,
          }}>
            <Label color={C.emerald} style={{ marginBottom: 4 }}>Why</Label>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.65 }}>{ex.benefit}</div>
          </div>

          {ex.evidence && (
            <div style={{
              background: tint(C.orchid, 4), border: `1px solid ${tint(C.orchid, 13)}`,
              borderRadius: 12, padding: "10px 14px", marginBottom: 12,
            }}>
              <Label color={C.orchid} style={{ marginBottom: 4 }}>Research</Label>
              <div style={{ fontSize: 11, color: C.t2, lineHeight: 1.65, fontStyle: "italic" }}>{ex.evidence}</div>
            </div>
          )}

          {ex.warning && (
            <div style={{
              background: tint(C.crimson, 6), border: `1px solid ${tint(C.crimson, 18)}`,
              borderRadius: 12, padding: "10px 14px", marginBottom: 12,
              display: "flex", gap: 8, alignItems: "flex-start",
            }}>
              <AlertTriangle size={14} color={C.crimson} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <Label color={C.crimson} style={{ marginBottom: 4 }}>Warning</Label>
                <div style={{ fontSize: 11, color: C.t2, lineHeight: 1.65 }}>{ex.warning}</div>
              </div>
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <Label color={C.t4}>Difficulty</Label>
            <div style={{ display: "flex", gap: 4 }}>
              {[1, 2, 3].map(d => (
                <div key={d} style={{
                  width: 8, height: 8, borderRadius: "50%",
                  background: d <= ex.difficulty ? C.volt : C.seam,
                  boxShadow: d <= ex.difficulty ? `0 0 4px ${tint(C.volt, 50)}` : "none",
                }} />
              ))}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            {timing
              ? <ExerciseTimer duration={ex.duration} onDone={() => { setTiming(false); if (!done) onToggleDone(); }} />
              : <button
                  onClick={() => setTiming(true)}
                  data-testid={`button-start-timer-${ex.id}`}
                  style={{
                    height: 38, padding: "0 16px", borderRadius: 10,
                    background: tint(C.volt, 10), border: `1px solid ${tint(C.volt, 20)}`,
                    cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                  }}
                >
                  <Clock size={13} color={C.volt} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: C.volt }}>Start Timer</span>
                </button>}
            <button
              onClick={onToggleDone}
              data-testid={`button-mark-done-${ex.id}`}
              style={{
                height: 38, padding: "0 16px", borderRadius: 10,
                background: done ? tint(C.emerald, 14) : tint(C.emerald, 8),
                border: `1px solid ${done ? tint(C.emerald, 25) : tint(C.emerald, 18)}`,
                cursor: "pointer",
                fontFamily: "'Rajdhani',sans-serif", fontSize: 14, letterSpacing: 1,
                color: done ? C.emerald : C.t2,
              }}
            >{done ? "✓ DONE" : "MARK DONE"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RecoveryHub() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [tab, setTab] = useState<"today" | "coach" | "library">("today");
  const [libCat, setLibCat] = useState<ModalityCategory>("foam_rolling");
  const [editingTools, setEditingTools] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [showHeatmap, setShowHeatmap] = useState(false);
  const chatEnd = useRef<HTMLDivElement | null>(null);
  // Task #377 — Custom routines: selection state for the Library tab,
  // a small "name your routine" prompt, and which saved routine the
  // athlete has expanded on Today's Plan.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedModalityIds, setSelectedModalityIds] = useState<string[]>([]);
  const [namingRoutine, setNamingRoutine] = useState(false);
  const [newRoutineName, setNewRoutineName] = useState("");
  const [openedRoutineId, setOpenedRoutineId] = useState<number | null>(null);

  const toolsQuery = useQuery<{ toolIds: string[] | null }>({
    queryKey: ["/api/recovery/tools"],
  });

  const todayQuery = useQuery<TodayPayload>({
    queryKey: ["/api/recovery/today"],
    enabled: !!toolsQuery.data?.toolIds,
  });

  const chatQuery = useQuery<ChatMessage[]>({
    queryKey: ["/api/recovery/chat"],
    enabled: !!toolsQuery.data?.toolIds && tab === "coach",
  });

  // Task #378 — recovery streak + weekly compliance for the hero.
  const streakQuery = useQuery<StreakPayload>({
    queryKey: ["/api/recovery/streak"],
    enabled: !!toolsQuery.data?.toolIds,
  });

  // Task #377 — saved athlete-authored routines.
  const routinesQuery = useQuery<RecoveryRoutine[]>({
    queryKey: ["/api/recovery/routines"],
    enabled: !!toolsQuery.data?.toolIds,
  });

  const createRoutineMutation = useMutation({
    mutationFn: async ({ name, modalityIds }: { name: string; modalityIds: string[] }) => {
      return apiRequest("POST", "/api/recovery/routines", { name, modalityIds });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/routines"] });
      setSelectMode(false);
      setSelectedModalityIds([]);
      setNamingRoutine(false);
      setNewRoutineName("");
      // Jump to Today's Plan so the athlete lands on the new routine
      // ready to replay it with a single tap.
      setTab("today");
      toast({ title: "Routine saved", description: "Find it at the top of Today's Plan." });
    },
    onError: (err: any) => toast({
      title: "Could not save routine", description: err.message, variant: "destructive",
    }),
  });

  const deleteRoutineMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/recovery/routines/${id}`),
    onSuccess: (_d, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/routines"] });
      if (openedRoutineId === id) setOpenedRoutineId(null);
    },
    onError: (err: any) => toast({
      title: "Could not delete routine", description: err.message, variant: "destructive",
    }),
  });

  const saveToolsMutation = useMutation({
    mutationFn: async (toolIds: string[]) => {
      return apiRequest("PUT", "/api/recovery/tools", { toolIds });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/tools"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/today"] });
      setEditingTools(false);
      toast({ title: "Tools saved", description: "Your recovery plan has been updated." });
    },
    onError: (err: any) => toast({
      title: "Could not save tools", description: err.message, variant: "destructive",
    }),
  });

  const markDoneMutation = useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      if (done) return apiRequest("DELETE", `/api/recovery/completions/${id}`);
      return apiRequest("POST", "/api/recovery/completions", { modalityId: id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/today"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/streak"] });
    },
  });

  const sendChatMutation = useMutation({
    mutationFn: async (content: string) => {
      return apiRequest("POST", "/api/recovery/chat", { content });
    },
    onSuccess: () => {
      setChatInput("");
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/chat"] });
    },
    onError: async () => {
      await apiRequest("POST", "/api/recovery/chat-error", {
        content: "Connection issue. Please try again.",
      }).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ["/api/recovery/chat"] });
    },
  });

  useEffect(() => {
    if (tab === "coach") chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatQuery.data, tab, sendChatMutation.isPending]);

  const completedSet = useMemo(
    () => new Set(todayQuery.data?.completedModalityIds ?? []),
    [todayQuery.data?.completedModalityIds],
  );

  if (toolsQuery.isLoading || (toolsQuery.data?.toolIds && todayQuery.isLoading)) {
    const skel = (h: number, w: string = "100%") => (
      <div style={{
        height: h, width: w, borderRadius: 8,
        background: `linear-gradient(90deg, ${tint(C.t4, 4)}, ${tint(C.t4, 10)}, ${tint(C.t4, 4)})`,
        backgroundSize: "200% 100%", animation: "voltSkeleton 1.4s linear infinite",
      }} />
    );
    return (
      <div data-testid="recovery-hub-loading" style={{
        background: C.void, color: C.t4, minHeight: "100vh", paddingBottom: 96,
      }}>
        <style>{`@keyframes voltSkeleton{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
        <div style={{ padding: "20px 20px 0" }}>
          <div style={{
            background: C.ink, border: `1px solid ${tint(C.t4, 12)}`, borderRadius: 16,
            padding: 18, display: "flex", flexDirection: "column", gap: 12,
          }} data-testid="skeleton-hero">
            {skel(14, "40%")}
            {skel(48, "55%")}
            <div style={{ display: "flex", gap: 10 }}>{skel(36, "33%")}{skel(36, "33%")}{skel(36, "33%")}</div>
            {skel(28, "70%")}
          </div>
          <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 12 }} data-testid="skeleton-plan">
            {skel(56)}{skel(56)}{skel(56)}
          </div>
        </div>
      </div>
    );
  }
  if (!toolsQuery.data?.toolIds || editingTools) {
    return (
      <ToolSetup
        initial={toolsQuery.data?.toolIds ?? []}
        onSave={ids => saveToolsMutation.mutate(ids)}
        saving={saveToolsMutation.isPending}
      />
    );
  }

  const ctx = todayQuery.data?.context;
  const rec = todayQuery.data?.recommendation;
  const recColor = rec ? TONE_TO_COLOR[rec.tone] : C.amber;
  const readinessScore = ctx?.readiness ?? null;
  const plan = todayQuery.data?.plan ?? [];
  const totalExercises = plan.reduce((s, sec) => s + sec.exercises.length, 0);
  const totalTime = Math.round(plan.reduce(
    (s, sec) => s + sec.exercises.reduce((ss, e) => ss + (e?.duration || 0), 0), 0,
  ) / 60);
  const userTools = toolsQuery.data.toolIds;

  const QUICK_PROMPTS = [
    "My knee aches after squats",
    "Best yoga flow post-legs",
    "Add a hip mobility sequence",
    "Shoulder impingement help",
    "How long should I foam roll?",
    "Optimize my sleep for recovery",
  ];

  return (
    <div style={{
      maxWidth: 430, margin: "0 auto", minHeight: "100vh",
      background: C.void, color: C.t1, paddingBottom: 100,
      fontFamily: "'DM Sans',sans-serif",
    }} data-testid="recovery-hub-page">
      {/* HERO */}
      <div style={{ position: "relative", overflow: "hidden" }}>
        <div style={{
          position: "absolute", inset: 0, background: `
            radial-gradient(ellipse at 15% 0%, ${tint(C.sapphire, 12)}, transparent 55%),
            radial-gradient(ellipse at 88% 70%, ${tint(C.orchid, 10)}, transparent 50%),
            linear-gradient(170deg, ${C.ink}, ${C.void})`,
        }} />
        <div style={{
          position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
          background: `linear-gradient(180deg, transparent, ${C.volt}, transparent)`,
        }} />
        <div style={{ position: "relative", padding: "20px 20px 22px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18 }}>
            <button
              onClick={() => navigate("/")}
              data-testid="button-back-home"
              style={{ background: "none", border: "none", padding: 4, cursor: "pointer" }}
            >
              <ArrowLeft size={20} color={C.t3} />
            </button>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
            <div data-testid="text-recovery-title">
              <div
                style={{
                  fontSize: 10, fontWeight: 700, color: C.t4,
                  letterSpacing: 1.8, textTransform: "uppercase", marginBottom: 6,
                }}
                data-testid="text-hero-date"
              >
                {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}
              </div>
              <div
                data-testid="text-display-title-line1"
                style={{
                  fontFamily: "'Bebas Neue','Anton',sans-serif",
                  fontSize: 52, color: C.t1,
                  letterSpacing: 1.5, lineHeight: 0.88,
                  fontWeight: 700, textTransform: "uppercase",
                }}
              >YOUR</div>
              <div
                data-testid="text-display-title-line2"
                style={{
                  fontFamily: "'Bebas Neue','Anton',sans-serif",
                  fontSize: 52, color: C.volt,
                  letterSpacing: 1.5, lineHeight: 0.88,
                  fontWeight: 700, textTransform: "uppercase",
                }}
              >RECOVERY</div>
            </div>
            <div style={{ marginTop: 22, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <Arc pct={(readinessScore ?? 0) / 100} size={80} stroke={6} color={recColor} glow>
                <div style={{ textAlign: "center" }} data-testid="text-readiness-score">
                  <Num size={26} color={recColor}>{readinessScore ?? "—"}</Num>
                  <div style={{ fontSize: 9, color: C.t4 }}>/ 100</div>
                </div>
              </Arc>
              {rec && (
                <div style={{
                  background: tint(recColor, 12), border: `1px solid ${tint(recColor, 25)}`,
                  borderRadius: 20, padding: "2px 10px",
                  fontSize: 8, fontWeight: 700, color: recColor,
                  textTransform: "uppercase", letterSpacing: .8,
                }} data-testid="text-readiness-label">{rec.label}</div>
              )}
            </div>
          </div>

          {/* Stat strip */}
          <div style={{
            display: "flex", background: tint(C.void, 60), backdropFilter: "blur(8px)",
            border: `1px solid ${C.seam}`, borderRadius: 14, overflow: "hidden",
          }}>
            {[
              { val: ctx?.hrv != null ? `${Math.round(ctx.hrv)}ms` : "—", sub: "HRV", col: recColor },
              { val: ctx?.sleep != null ? `${ctx.sleep}h` : "—", sub: "Sleep", col: C.t1 },
              { val: `${totalTime}m`, sub: "Plan", col: C.volt },
              { val: String(totalExercises), sub: "Exercises", col: C.t1 },
            ].map((s, i) => (
              <div key={i} style={{
                flex: 1, padding: "11px 4px", textAlign: "center",
                borderRight: i < 3 ? `1px solid ${C.seam}` : "none",
              }}>
                <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 19, color: s.col, lineHeight: 1 }}>{s.val}</div>
                <div style={{ fontSize: 8, fontWeight: 700, color: C.t4, textTransform: "uppercase", letterSpacing: .6, marginTop: 2 }}>{s.sub}</div>
              </div>
            ))}
          </div>

          {/* Task #378 — Streak + weekly compliance card. Tap to reveal a
              4-week heatmap so the athlete can see longer-term adherence
              without leaving the hub. */}
          {streakQuery.data && (
            <button
              type="button"
              onClick={() => setShowHeatmap(v => !v)}
              data-testid="button-toggle-streak-heatmap"
              aria-expanded={showHeatmap}
              style={{
                width: "100%", marginTop: 10, padding: "12px 14px",
                background: tint(C.void, 60), backdropFilter: "blur(8px)",
                border: `1px solid ${C.seam}`, borderRadius: 14,
                cursor: "pointer", textAlign: "left",
                display: "flex", flexDirection: "column", gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                {/* Streak */}
                <div style={{ display: "flex", alignItems: "baseline", gap: 6 }} data-testid="text-recovery-streak">
                  <Num size={26} color={C.volt}>{streakQuery.data.currentStreak}</Num>
                  <div style={{ fontSize: 9, fontWeight: 700, color: C.t4, textTransform: "uppercase", letterSpacing: .8 }}>
                    {streakQuery.data.currentStreak === 1 ? "day streak" : "days streak"}
                  </div>
                </div>
                <div style={{ width: 1, alignSelf: "stretch", background: C.seam }} />
                {/* Weekly compliance ring */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1 }} data-testid="text-week-compliance">
                  <Arc pct={streakQuery.data.weekCompletionPct / 100} size={40} stroke={4} color={C.emerald}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 1 }}>
                      <Num size={12} color={C.emerald}>{streakQuery.data.weekCompletionPct}</Num>
                      <span style={{ fontSize: 8, color: C.emerald, fontWeight: 700 }}>%</span>
                    </div>
                  </Arc>
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <Label color={C.t4}>This week</Label>
                    <div style={{ fontSize: 11, color: C.t2, marginTop: 2 }}>
                      {streakQuery.data.weekDoneCount}/{streakQuery.data.weekTotalDays} days complete
                    </div>
                  </div>
                </div>
                <div style={{
                  fontSize: 9, fontWeight: 700, color: C.t4,
                  textTransform: "uppercase", letterSpacing: .8,
                }}>{showHeatmap ? "Hide" : "View 4w"}</div>
              </div>

              {showHeatmap && (
                <div data-testid="grid-recovery-heatmap" style={{ marginTop: 4 }}>
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(7, 1fr)",
                    gap: 4,
                  }}>
                    {streakQuery.data.days.map((d) => {
                      const dt = new Date(d.date + "T00:00:00Z");
                      const label = dt.toUTCString().slice(5, 11).trim();
                      return (
                        <div
                          key={d.date}
                          title={`${label}: ${d.done ? "complete" : "missed"}`}
                          data-testid={`cell-heatmap-${d.date}`}
                          style={{
                            aspectRatio: "1 / 1",
                            borderRadius: 4,
                            background: d.done ? C.emerald : tint(C.t4, 8),
                            border: `1px solid ${d.done ? tint(C.emerald, 30) : C.seam}`,
                            opacity: d.done ? 1 : 0.6,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div style={{
                    marginTop: 8, fontSize: 10, color: C.t4,
                    display: "flex", justifyContent: "space-between",
                  }}>
                    <span>4 weeks ago</span>
                    <span>Today</span>
                  </div>
                </div>
              )}
            </button>
          )}

          {ctx && ctx.readiness == null && (
            <div
              data-testid="card-no-checkin-cta"
              style={{
                marginTop: 14,
                background: tint(C.amber, 5),
                border: `1px solid ${tint(C.amber, 18)}`,
                borderLeft: `3px solid ${C.amber}`,
                borderRadius: 14, padding: "12px 14px",
                display: "flex", gap: 10, alignItems: "center",
              }}
            >
              <AlertTriangle size={16} color={C.amber} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <Label color={C.amber} style={{ marginBottom: 3 }}>No check-in today</Label>
                <div style={{ fontSize: 11, color: C.t2, lineHeight: 1.5 }}>
                  Log how you slept, soreness, and stress so the plan adapts to you.
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate("/recovery-score")}
                data-testid="button-go-recovery-score"
                style={{
                  background: C.amber, border: "none", borderRadius: 10,
                  padding: "7px 12px", cursor: "pointer", flexShrink: 0,
                  fontFamily: "'Rajdhani',sans-serif", fontSize: 12,
                  letterSpacing: 1, color: C.void,
                }}
              >LOG →</button>
            </div>
          )}

          {ctx?.sorenessLocation && (
            <div
              data-testid="row-soreness-chips"
              style={{
                marginTop: 12, display: "flex", alignItems: "center",
                gap: 6, flexWrap: "wrap",
              }}
            >
              <Label color={C.t4}>Sore today</Label>
              {(() => {
                const s = typeof ctx.sorenessScore === "number" ? ctx.sorenessScore : 0;
                const chipColor = s >= 7 ? C.crimson : s >= 4 ? C.amber : C.emerald;
                return ctx.sorenessLocation!.split(/[,/]+/).map(t => t.trim()).filter(Boolean).map(area => (
                  <span
                    key={area}
                    data-testid={`chip-soreness-${area.toLowerCase().replace(/\s+/g, "-")}`}
                    title={`${area} — ${s || "?"}/10`}
                    style={{
                      background: tint(chipColor, 6), border: `1px solid ${tint(chipColor, 22)}`,
                      borderRadius: 14, padding: "3px 10px",
                      fontSize: 10, fontWeight: 700, color: chipColor,
                      display: "inline-flex", gap: 6, alignItems: "center",
                    }}
                  >
                    <span>{area}</span>
                    {typeof ctx.sorenessScore === "number" && (
                      <span style={{ opacity: 0.75, fontWeight: 800 }}>{ctx.sorenessScore}/10</span>
                    )}
                  </span>
                ));
              })()}
            </div>
          )}
        </div>
      </div>

      {ctx?.passiveOnly && (
        <div
          style={{
            margin: "12px 20px 0",
            background: tint(C.crimson, 6),
            border: `1px solid ${tint(C.crimson, 22)}`,
            borderLeft: `3px solid ${C.crimson}`,
            borderRadius: 14, padding: "12px 14px",
            display: "flex", gap: 10, alignItems: "flex-start",
          }}
          data-testid="banner-passive-recovery"
        >
          <AlertTriangle size={16} color={C.crimson} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" }}>
              <Label color={C.crimson}>Passive recovery only</Label>
              <span
                data-testid="chip-passive-reason"
                style={{
                  background: tint(C.crimson, 12), border: `1px solid ${tint(C.crimson, 22)}`,
                  borderRadius: 10, padding: "1px 7px",
                  fontSize: 9, fontWeight: 700, color: C.crimson,
                  textTransform: "uppercase", letterSpacing: .6,
                }}
              >
                {ctx.inForcedDeload ? "Auto-deload" : "Cycle: high symptom load"}
              </span>
            </div>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.55 }}>
              {ctx.inForcedDeload
                ? "You're inside a forced deload window. Mobility, breathwork, and nervous-system work only — no loaded training today."
                : "Luteal-phase symptoms are flagged high (>=4/5). Stick to gentle movement, breathwork, and rest until they ease."}
            </div>
          </div>
        </div>
      )}

      {ctx?.cyclePhase && !ctx.passiveOnly && (
        <div style={{ margin: "12px 20px 0" }}>
          <span
            data-testid="chip-cycle-phase"
            style={{
              display: "inline-block",
              background: tint(C.orchid, 6), border: `1px solid ${tint(C.orchid, 20)}`,
              borderRadius: 12, padding: "4px 10px",
              fontSize: 10, fontWeight: 700, color: C.orchid,
              textTransform: "uppercase", letterSpacing: .8,
            }}
          >
            Cycle: {ctx.cyclePhase}
          </span>
        </div>
      )}

      {/* TABS */}
      <div style={{
        display: "flex", background: C.ink, borderBottom: `1px solid ${C.seam}`,
        position: "sticky", top: 0, zIndex: 40,
      }}>
        {[
          { id: "today" as const, l: "Today's Plan" },
          { id: "coach" as const, l: "Coach" },
          { id: "library" as const, l: "Library" },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            data-testid={`tab-recovery-${t.id}`}
            style={{
              flex: 1, height: 44, border: "none",
              background: tab === t.id ? C.volt : "transparent",
              fontSize: 11, fontWeight: 700,
              color: tab === t.id ? C.void : C.t4,
              letterSpacing: .3, transition: "all .15s", cursor: "pointer",
            }}
          >{t.l}</button>
        ))}
      </div>

      {/* TODAY */}
      {tab === "today" && (
        <div style={{ padding: "20px 20px 0" }} data-testid="panel-today-plan">
          {/* Task #402 — Quick entry into the structured pain report flow.
              Always visible at the top of Today so an athlete who arrived
              at the hub because something hurts has a one-tap path. */}
          <button
            type="button"
            data-testid="button-report-pain-recovery"
            onClick={() => navigate("/pain-report")}
            style={{
              width: "100%", marginBottom: 18, padding: "12px 14px",
              background: tint(C.crimson, 6),
              border: `1px solid ${tint(C.crimson, 22)}`,
              borderLeft: `3px solid ${C.crimson}`,
              borderRadius: 12, cursor: "pointer", textAlign: "left",
              display: "flex", alignItems: "center", gap: 12,
            }}
          >
            <AlertTriangle size={18} color={C.crimson} />
            <div style={{ flex: 1 }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: C.crimson,
                letterSpacing: 1.2, textTransform: "uppercase",
              }}>Something hurt today?</div>
              <div style={{ fontSize: 12, color: C.t2, marginTop: 2 }}>
                Report pain — we'll route you to the right next step.
              </div>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.crimson, letterSpacing: 0.8, textTransform: "uppercase" }}>
              Open
            </div>
          </button>

          {/* PT Coach — guided recovery paths (corrective work, stretches,
              recovery protocols) for an ongoing ache or injury. */}
          <button
            type="button"
            data-testid="button-recovery-coach"
            onClick={() => navigate("/recovery-coach")}
            style={{
              width: "100%", marginBottom: 18, padding: "12px 14px",
              background: tint(C.volt, 6),
              border: `1px solid ${tint(C.volt, 22)}`,
              borderLeft: `3px solid ${C.volt}`,
              borderRadius: 12, cursor: "pointer", textAlign: "left",
              display: "flex", alignItems: "center", gap: 12,
            }}
          >
            <HeartPulse size={18} color={C.volt} />
            <div style={{ flex: 1 }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: C.volt,
                letterSpacing: 1.2, textTransform: "uppercase",
              }}>Recovery Coach</div>
              <div style={{ fontSize: 12, color: C.t2, marginTop: 2 }}>
                Guided PT-style paths — corrective work, stretches &amp; recovery protocols.
              </div>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.volt, letterSpacing: 0.8, textTransform: "uppercase" }}>
              Open
            </div>
          </button>

          {/* Task #402 — Athlete-facing pain log. Lists every active pain
              report (created within its windowDays) with severity badge,
              outcome chip, the muscle groups currently affected, and a
              one-tap "Mark resolved" action that clears the modification.
              This is the athlete's review surface — they can audit what
              the engine is currently doing to their plan and revert it
              when they feel better. Hidden when there are no active
              reports so it never adds noise to a healthy day. */}
          <PainLogSection />

          {/* Task #415 — Entry tile to the Healthspan / longevity dashboard.
              Surfaces VO2 max, ApoB, hs-CRP, BMD, RMR trajectories with
              age-/sex-aware longevity targets. Mirrors the sleep-hub tile
              styling so the recovery CTA stack stays consistent. */}
          <button
            type="button"
            data-testid="button-open-healthspan"
            onClick={() => navigate("/healthspan")}
            style={{
              width: "100%", padding: "12px 14px", marginBottom: 14,
              background: tint("#14B8A6", 6),
              border: `1px solid ${tint("#14B8A6", 22)}`,
              borderLeft: `3px solid #14B8A6`,
              borderRadius: 12, cursor: "pointer", textAlign: "left",
              display: "flex", alignItems: "center", gap: 12,
            }}
          >
            <HeartPulse size={18} color="#14B8A6" />
            <div style={{ flex: 1 }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: "#14B8A6",
                letterSpacing: 1.2, textTransform: "uppercase",
              }}>Healthspan Trajectories</div>
              <div style={{ fontSize: 12, color: C.t2, marginTop: 2 }}>
                VO₂ Max, ApoB, hs-CRP, BMD over time.
              </div>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#14B8A6", letterSpacing: 0.8, textTransform: "uppercase" }}>
              Open
            </div>
          </button>

          {/* Task #398 — Entry tile to the Sleep Optimization Hub. Mirrors
              the pain-report tile pattern above so it slots cleanly into
              the Recovery Hub's CTA stack. */}
          <button
            type="button"
            data-testid="button-open-sleep-hub"
            onClick={() => navigate("/sleep")}
            style={{
              width: "100%", padding: "12px 14px", marginBottom: 14,
              background: tint(C.sapphire, 6),
              border: `1px solid ${tint(C.sapphire, 22)}`,
              borderLeft: `3px solid ${C.sapphire}`,
              borderRadius: 12, cursor: "pointer", textAlign: "left",
              display: "flex", alignItems: "center", gap: 12,
            }}
          >
            <Heart size={18} color={C.sapphire} />
            <div style={{ flex: 1 }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: C.sapphire,
                letterSpacing: 1.2, textTransform: "uppercase",
              }}>Sleep Optimization Hub</div>
              <div style={{ fontSize: 12, color: C.t2, marginTop: 2 }}>
                Last night, tonight's plan, hygiene checklist.
              </div>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.sapphire, letterSpacing: 0.8, textTransform: "uppercase" }}>
              Open
            </div>
          </button>

          {/* Task #377 — Saved routines, surfaced above Today's auto-generated
              plan. One-tap to expand and run; trash icon removes the saved
              bundle. Each modality renders as a normal ExerciseCard so the
              timer + mark-done flow is identical to the rest of the hub. */}
          {(routinesQuery.data ?? []).length > 0 && (
            <div style={{ marginBottom: 22 }} data-testid="section-saved-routines">
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <div style={{ width: 4, height: 18, borderRadius: 2, background: C.volt }} />
                <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, letterSpacing: .5, color: C.t1 }}>
                  MY ROUTINES
                </div>
                <div style={{
                  background: tint(C.volt, 10),
                  border: `1px solid ${tint(C.volt, 18)}`,
                  borderRadius: 20, padding: "2px 8px",
                  fontSize: 8, fontWeight: 700, color: C.volt, letterSpacing: .8,
                }}>{(routinesQuery.data ?? []).length} saved</div>
              </div>
              {(routinesQuery.data ?? []).map(r => {
                const opened = openedRoutineId === r.id;
                const exercises = r.modalityIds
                  .map(id => MODALITY_BY_ID[id])
                  .filter((m): m is RecoveryModality => !!m);
                const totalMin = Math.max(1, Math.round(
                  exercises.reduce((s, e) => s + (e.duration || 0), 0) / 60,
                ));
                const doneCount = exercises.filter(e => completedSet.has(e.id)).length;
                return (
                  <div
                    key={r.id}
                    data-testid={`card-routine-${r.id}`}
                    style={{
                      background: C.ink,
                      border: `1px solid ${opened ? tint(C.volt, 22) : C.seam}`,
                      borderRadius: 14, marginBottom: 10, overflow: "hidden",
                    }}
                  >
                    <div style={{
                      padding: "12px 14px", display: "flex", alignItems: "center", gap: 10,
                    }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{ fontSize: 13, fontWeight: 700, color: C.t1 }}
                          data-testid={`text-routine-name-${r.id}`}
                        >{r.name}</div>
                        <div style={{ fontSize: 10, color: C.t4, marginTop: 2 }}>
                          {exercises.length} exercise{exercises.length === 1 ? "" : "s"} · ~{totalMin} min
                          {doneCount > 0 && (
                            <> · <span style={{ color: C.emerald }}>{doneCount}/{exercises.length} done</span></>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteRoutineMutation.mutate(r.id)}
                        data-testid={`button-delete-routine-${r.id}`}
                        title="Delete routine"
                        style={{
                          width: 32, height: 32, borderRadius: 9,
                          background: C.ink2, border: `1px solid ${C.seam}`,
                          cursor: "pointer", display: "flex",
                          alignItems: "center", justifyContent: "center",
                        }}
                      >
                        <Trash2 size={13} color={C.t4} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenedRoutineId(opened ? null : r.id)}
                        data-testid={`button-start-routine-${r.id}`}
                        style={{
                          height: 34, padding: "0 14px", borderRadius: 10,
                          background: opened ? C.ink2 : C.volt,
                          border: `1px solid ${opened ? C.seam : C.volt}`,
                          cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                          fontFamily: "'Rajdhani',sans-serif", fontSize: 13, letterSpacing: 1,
                          color: opened ? C.t2 : C.void,
                        }}
                      >
                        {opened ? "HIDE" : <><Play size={12} fill={C.void} color={C.void} /> START</>}
                      </button>
                    </div>
                    {opened && (
                      <div style={{ borderTop: `1px solid ${C.seam}`, padding: "12px 14px" }}>
                        {exercises.length === 0 ? (
                          <div style={{ fontSize: 12, color: C.t4 }}>
                            No exercises in this routine.
                          </div>
                        ) : exercises.map((ex, ei) => (
                          <ExerciseCard
                            key={ex.id}
                            ex={ex}
                            idx={ei}
                            done={completedSet.has(ex.id)}
                            onToggleDone={() =>
                              markDoneMutation.mutate({ id: ex.id, done: completedSet.has(ex.id) })}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {rec && (
            <div style={{
              background: tint(recColor, 5),
              border: `1px solid ${tint(recColor, 18)}`,
              borderLeft: `3px solid ${recColor}`,
              borderRadius: 16, padding: "14px 16px", marginBottom: 20,
            }} data-testid="card-recommendation">
              <Label color={recColor} style={{ marginBottom: 4 }}>Today's Recommendation</Label>
              <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 20, color: C.t1, letterSpacing: .5, marginBottom: 4 }}>
                {rec.label.toUpperCase()}
              </div>
              <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.65 }}>{rec.desc}</div>
              {ctx?.lastSession && (
                <div style={{ marginTop: 10, display: "inline-flex", gap: 4,
                  background: tint(C.void, 30), border: `1px solid ${C.seam}`,
                  borderRadius: 10, padding: "5px 10px",
                }}>
                  <span style={{ fontSize: 10, color: C.t4 }}>Last session: </span>
                  <span style={{ fontSize: 10, fontWeight: 700, color: C.t3 }}>{ctx.lastSession}</span>
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <Label color={C.t4}>Using your tools</Label>
            <button
              onClick={() => setEditingTools(true)}
              data-testid="button-edit-tools"
              style={{ background: "none", border: "none", cursor: "pointer", fontSize: 10, fontWeight: 700, color: C.volt }}
            >Edit tools</button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 20 }}>
            {userTools.map(tid => {
              const tool = TOOL_BY_ID[tid];
              if (!tool) return null;
              const c = CAT_COLOR[tool.cat] || C.t4;
              return (
                <div key={tid} style={{
                  background: tint(c, 5), border: `1px solid ${tint(c, 18)}`,
                  borderRadius: 20, padding: "4px 10px",
                  fontSize: 10, fontWeight: 600, color: C.t2,
                }} data-testid={`chip-tool-${tid}`}>{tool.label}</div>
              );
            })}
          </div>

          {plan.map((section, si) => (
            <div key={si} style={{ marginBottom: 22 }} data-testid={`section-plan-${si}`}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <div style={{ width: 4, height: 18, borderRadius: 2, background: TONE_TO_COLOR[section.tone] || C.t4 }} />
                <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, letterSpacing: .5, color: C.t1 }}>
                  {section.section.toUpperCase()}
                </div>
                <div style={{
                  background: tint(TONE_TO_COLOR[section.tone] || C.t4, 10),
                  border: `1px solid ${tint(TONE_TO_COLOR[section.tone] || C.t4, 18)}`,
                  borderRadius: 20, padding: "2px 8px",
                  fontSize: 8, fontWeight: 700, color: TONE_TO_COLOR[section.tone] || C.t4, letterSpacing: .8,
                }}>{section.exercises.length} exercises</div>
              </div>
              {section.exercises.map((ex, ei) => (
                <ExerciseCard
                  key={ex.id}
                  ex={ex}
                  idx={ei}
                  done={completedSet.has(ex.id)}
                  onToggleDone={() => markDoneMutation.mutate({ id: ex.id, done: completedSet.has(ex.id) })}
                />
              ))}
            </div>
          ))}

          <div style={{
            background: tint(C.volt, 5), border: `1px solid ${tint(C.volt, 15)}`,
            borderRadius: 18, padding: "16px", marginBottom: 24,
            display: "flex", gap: 14, alignItems: "center",
          }}>
            <div style={{
              width: 42, height: 42, borderRadius: 12, flexShrink: 0,
              background: tint(C.volt, 12), border: `1px solid ${tint(C.volt, 22)}`,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <MessageCircle size={18} color={C.volt} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.t1, marginBottom: 2 }}>
                Questions? Ask your coach.
              </div>
              <div style={{ fontSize: 11, color: C.t4 }}>
                "My knee feels off" · "Add yoga flow" · "What about my shoulder?"
              </div>
            </div>
            <button
              onClick={() => setTab("coach")}
              data-testid="button-jump-to-coach"
              style={{
                background: C.volt, border: "none", borderRadius: 11,
                padding: "8px 14px", cursor: "pointer", flexShrink: 0,
                fontFamily: "'Rajdhani',sans-serif", fontSize: 13, letterSpacing: 1, color: C.void,
              }}
            >ASK →</button>
          </div>
        </div>
      )}

      {/* COACH CHAT */}
      {tab === "coach" && (
        <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 320px)" }} data-testid="panel-coach">
          <div style={{
            padding: "10px 16px", borderBottom: `1px solid ${C.seam}`,
            background: C.ink, flexShrink: 0,
            display: "flex", alignItems: "center", gap: 10,
          }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10,
              background: tint(C.volt, 12), border: `1px solid ${tint(C.volt, 20)}`,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <Heart size={15} color={C.volt} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>Aithos.Fit Recovery Coach</div>
              <div style={{ fontSize: 10, color: C.volt }}>● PT · S&amp;C · Recovery Specialist</div>
            </div>
          </div>

          <div style={{
            display: "flex", gap: 7, padding: "10px 16px",
            overflowX: "auto", borderBottom: `1px solid ${C.seam}`, flexShrink: 0,
          }}>
            {QUICK_PROMPTS.map(q => (
              <button
                key={q}
                onClick={() => setChatInput(q)}
                data-testid={`button-quick-prompt-${q.slice(0, 8).replace(/\s/g, "-")}`}
                style={{
                  flexShrink: 0, background: C.ink, border: `1px solid ${C.seam}`,
                  borderRadius: 20, padding: "6px 12px", cursor: "pointer",
                  fontSize: 11, fontWeight: 600, color: C.t2, whiteSpace: "nowrap",
                }}
              >{q}</button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: "16px" }}>
            {(chatQuery.data ?? []).length === 0 && !chatQuery.isLoading && (
              <div style={{
                background: C.ink, border: `1px solid ${C.seam}`,
                borderRadius: "16px 16px 16px 4px", padding: "12px 16px",
                fontSize: 13, color: C.t2, lineHeight: 1.6, marginBottom: 12,
              }} data-testid="text-coach-greeting">
                I'm your Aithos.Fit Recovery Coach. {readinessScore != null
                  ? `I can see your readiness is ${readinessScore} today — ${rec?.label.toLowerCase()} is the call.`
                  : "Tell me how you're feeling and I'll build the right session."}
                {" "}Ask me anything about mobility, soft tissue, breathwork, or recovery protocols.
              </div>
            )}
            {(chatQuery.data ?? []).map((msg, i) => (
              <div key={msg.id ?? i} style={{
                display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                marginBottom: 12, gap: 8, alignItems: "flex-end",
              }} data-testid={`msg-coach-${msg.role}-${i}`}>
                {msg.role === "assistant" && (
                  <div style={{
                    width: 28, height: 28, borderRadius: 8, flexShrink: 0,
                    background: tint(C.volt, 12), border: `1px solid ${tint(C.volt, 20)}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Heart size={12} color={C.volt} />
                  </div>
                )}
                <div style={{
                  maxWidth: "80%",
                  background: msg.role === "user" ? C.volt : C.ink,
                  borderRadius: msg.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                  padding: "10px 14px",
                  border: msg.role === "user" ? "none" : `1px solid ${C.seam}`,
                }}>
                  <div style={{
                    fontSize: 13, lineHeight: 1.7,
                    color: msg.role === "user" ? C.void : C.t2,
                    whiteSpace: "pre-wrap",
                  }}>{msg.content}</div>
                </div>
              </div>
            ))}
            {sendChatMutation.isPending && (
              <div style={{ display: "flex", alignItems: "flex-end", gap: 8, marginBottom: 12 }} data-testid="indicator-coach-thinking">
                <div style={{
                  width: 28, height: 28, borderRadius: 8,
                  background: tint(C.volt, 12), border: `1px solid ${tint(C.volt, 20)}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <Heart size={12} color={C.volt} />
                </div>
                <div style={{
                  background: C.ink, border: `1px solid ${C.seam}`,
                  borderRadius: "16px 16px 16px 4px", padding: "12px 16px",
                  display: "flex", gap: 5, alignItems: "center",
                }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{
                      width: 6, height: 6, borderRadius: "50%", background: C.volt,
                      animation: `volt-dot 1.2s ease-in-out ${i * 0.2}s infinite`,
                    }} />
                  ))}
                </div>
              </div>
            )}
            <div ref={chatEnd} />
          </div>

          <div style={{
            padding: "10px 16px 16px", borderTop: `1px solid ${C.seam}`,
            background: C.void, flexShrink: 0, display: "flex", gap: 8, alignItems: "flex-end",
          }}>
            <div style={{
              flex: 1, background: C.ink, border: `1px solid ${C.seam}`,
              borderRadius: 16, padding: "10px 14px",
            }}>
              <textarea
                ref={el => {
                  if (!el) return;
                  el.style.height = "auto";
                  el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
                }}
                value={chatInput}
                onChange={e => {
                  setChatInput(e.target.value);
                  const t = e.currentTarget;
                  t.style.height = "auto";
                  t.style.height = `${Math.min(t.scrollHeight, 120)}px`;
                }}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    const v = chatInput.trim();
                    if (v && !sendChatMutation.isPending) sendChatMutation.mutate(v);
                  }
                }}
                placeholder="Ask your recovery coach anything…"
                rows={1}
                data-testid="input-coach-chat"
                style={{
                  width: "100%", background: "none", border: "none", outline: "none",
                  resize: "none", fontFamily: "'DM Sans',sans-serif",
                  fontSize: 13, color: C.t1, lineHeight: 1.5,
                  maxHeight: 120, overflowY: "auto",
                }}
              />
            </div>
            <button
              onClick={() => {
                const v = chatInput.trim();
                if (v && !sendChatMutation.isPending) sendChatMutation.mutate(v);
              }}
              disabled={!chatInput.trim() || sendChatMutation.isPending}
              data-testid="button-send-coach"
              style={{
                width: 44, height: 44, borderRadius: 13, flexShrink: 0,
                background: chatInput.trim() && !sendChatMutation.isPending ? C.volt : C.ink,
                border: `1px solid ${chatInput.trim() && !sendChatMutation.isPending ? C.volt : C.seam}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: chatInput.trim() && !sendChatMutation.isPending ? "pointer" : "default",
              }}
            >
              <Send size={16} color={chatInput.trim() ? C.void : C.t4} />
            </button>
          </div>
        </div>
      )}

      {/* LIBRARY */}
      {tab === "library" && (
        <div
          style={{ padding: "20px 20px 0", paddingBottom: selectMode && selectedModalityIds.length > 0 ? 100 : undefined }}
          data-testid="panel-library"
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6, gap: 12 }}>
            <div>
              <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 22, letterSpacing: 1 }}>
                MODALITY LIBRARY
              </div>
              <div style={{ fontSize: 12, color: C.t4, marginTop: 4 }}>
                {selectMode
                  ? "Tap exercises to bundle them into a saved routine."
                  : "Expert-curated protocols · tap any exercise for full cues"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (selectMode) {
                  setSelectMode(false);
                  setSelectedModalityIds([]);
                  setNamingRoutine(false);
                } else {
                  setSelectMode(true);
                }
              }}
              data-testid={selectMode ? "button-cancel-routine-select" : "button-start-routine-select"}
              style={{
                flexShrink: 0,
                background: selectMode ? C.ink2 : tint(C.volt, 12),
                border: `1px solid ${selectMode ? C.seam : tint(C.volt, 22)}`,
                borderRadius: 11, padding: "8px 12px", cursor: "pointer",
                display: "inline-flex", alignItems: "center", gap: 6,
                fontFamily: "'Rajdhani',sans-serif", fontSize: 12, letterSpacing: 1,
                color: selectMode ? C.t3 : C.volt, whiteSpace: "nowrap",
              }}
            >
              {selectMode
                ? <><X size={12} color={C.t3} /> CANCEL</>
                : <><Plus size={12} color={C.volt} /> NEW ROUTINE</>}
            </button>
          </div>

          <div style={{ display: "flex", gap: 6, overflowX: "auto", margin: "14px 0 16px", paddingBottom: 2 }}>
            {LIB_TABS.map(cat => (
              <button
                key={cat.id}
                onClick={() => setLibCat(cat.id)}
                data-testid={`button-library-cat-${cat.id}`}
                style={{
                  flexShrink: 0, padding: "7px 14px", borderRadius: 20,
                  background: libCat === cat.id ? cat.color : C.ink,
                  border: `1px solid ${libCat === cat.id ? cat.color : C.seam}`,
                  fontSize: 11, fontWeight: 700, cursor: "pointer",
                  color: libCat === cat.id ? C.void : C.t2, whiteSpace: "nowrap",
                  boxShadow: libCat === cat.id ? `0 0 12px ${tint(cat.color, 25)}` : "none",
                }}
              >{cat.label}</button>
            ))}
          </div>

          <div style={{ marginBottom: 24 }}>
            {(MODALITIES[libCat] || []).map((ex, i) => {
              if (selectMode) {
                const picked = selectedModalityIds.includes(ex.id);
                return (
                  <button
                    type="button"
                    key={ex.id}
                    onClick={() => setSelectedModalityIds(prev =>
                      prev.includes(ex.id)
                        ? prev.filter(x => x !== ex.id)
                        : [...prev, ex.id])}
                    data-testid={`button-pick-modality-${ex.id}`}
                    style={{
                      width: "100%", textAlign: "left",
                      background: picked ? tint(C.volt, 8) : C.ink,
                      border: `1px solid ${picked ? tint(C.volt, 28) : C.seam}`,
                      borderRadius: 14, padding: "12px 14px", marginBottom: 8,
                      cursor: "pointer", display: "flex", gap: 12, alignItems: "center",
                      color: "inherit", font: "inherit",
                      transition: "all .15s",
                    }}
                  >
                    <div style={{
                      width: 24, height: 24, borderRadius: 7, flexShrink: 0,
                      background: picked ? C.volt : C.ink2,
                      border: `1px solid ${picked ? C.volt : C.seam}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      {picked && <Check size={14} color={C.void} strokeWidth={3} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: picked ? C.volt : C.t1 }}>
                        {ex.name}
                      </div>
                      <div style={{ fontSize: 10, color: C.t4, marginTop: 2 }}>
                        {ex.target} · {ex.duration >= 60 ? `${Math.round(ex.duration / 60)}m` : `${ex.duration}s`}
                      </div>
                    </div>
                  </button>
                );
              }
              return (
                <ExerciseCard
                  key={ex.id}
                  ex={ex}
                  idx={i}
                  done={completedSet.has(ex.id)}
                  onToggleDone={() => markDoneMutation.mutate({ id: ex.id, done: completedSet.has(ex.id) })}
                />
              );
            })}
          </div>

          {selectMode && selectedModalityIds.length > 0 && !namingRoutine && (
            <div
              data-testid="bar-routine-selection"
              style={{
                position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
                width: "100%", maxWidth: 430, zIndex: 50,
                padding: "12px 20px 28px",
                background: `linear-gradient(transparent, ${C.void} 30%)`,
              }}
            >
              <div style={{
                background: C.ink, border: `1px solid ${tint(C.volt, 22)}`,
                borderRadius: 14, padding: "10px 12px",
                display: "flex", alignItems: "center", gap: 10,
                boxShadow: `0 6px 24px ${tint(C.void, 60)}`,
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>
                    {selectedModalityIds.length} selected
                  </div>
                  <div style={{ fontSize: 10, color: C.t4, marginTop: 1 }}>
                    Pick from any category, then save as a named routine.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNamingRoutine(true)}
                  data-testid="button-name-routine"
                  style={{
                    height: 36, padding: "0 14px", borderRadius: 10,
                    background: C.volt, border: "none", cursor: "pointer",
                    fontFamily: "'Rajdhani',sans-serif", fontSize: 13, letterSpacing: 1, color: C.void,
                  }}
                >SAVE →</button>
              </div>
            </div>
          )}

          {namingRoutine && (
            <div
              data-testid="overlay-name-routine"
              role="dialog"
              aria-modal="true"
              style={{
                position: "fixed", inset: 0, zIndex: 100,
                background: "rgba(0,0,0,0.6)",
                display: "flex", alignItems: "center", justifyContent: "center",
                padding: 20,
              }}
              onClick={() => !createRoutineMutation.isPending && setNamingRoutine(false)}
            >
              <div
                onClick={e => e.stopPropagation()}
                style={{
                  width: "100%", maxWidth: 360,
                  background: C.ink, border: `1px solid ${C.seamB}`,
                  borderRadius: 16, padding: "18px 18px 16px",
                }}
              >
                <Label color={C.volt} style={{ marginBottom: 6 }}>New Routine</Label>
                <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 22, color: C.t1, letterSpacing: .5, marginBottom: 4 }}>
                  NAME YOUR ROUTINE
                </div>
                <div style={{ fontSize: 11, color: C.t4, marginBottom: 14 }}>
                  {selectedModalityIds.length} exercise{selectedModalityIds.length === 1 ? "" : "s"} bundled
                </div>
                <input
                  type="text"
                  value={newRoutineName}
                  onChange={e => setNewRoutineName(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. My pre-bed flow"
                  autoFocus
                  data-testid="input-routine-name"
                  style={{
                    width: "100%", boxSizing: "border-box",
                    background: C.void, border: `1px solid ${C.seam}`,
                    borderRadius: 10, padding: "11px 12px",
                    fontFamily: "'DM Sans',sans-serif", fontSize: 14, color: C.t1,
                    outline: "none", marginBottom: 12,
                  }}
                  onKeyDown={e => {
                    if (e.key === "Enter" && newRoutineName.trim() && !createRoutineMutation.isPending) {
                      createRoutineMutation.mutate({
                        name: newRoutineName.trim(),
                        modalityIds: selectedModalityIds,
                      });
                    }
                  }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setNamingRoutine(false)}
                    disabled={createRoutineMutation.isPending}
                    data-testid="button-cancel-name-routine"
                    style={{
                      flex: 1, height: 42, borderRadius: 11,
                      background: C.ink2, border: `1px solid ${C.seam}`,
                      cursor: createRoutineMutation.isPending ? "not-allowed" : "pointer",
                      fontFamily: "'Rajdhani',sans-serif", fontSize: 13, letterSpacing: 1, color: C.t3,
                    }}
                  >CANCEL</button>
                  <button
                    type="button"
                    onClick={() => createRoutineMutation.mutate({
                      name: newRoutineName.trim(),
                      modalityIds: selectedModalityIds,
                    })}
                    disabled={!newRoutineName.trim() || createRoutineMutation.isPending}
                    data-testid="button-confirm-save-routine"
                    style={{
                      flex: 1, height: 42, borderRadius: 11,
                      background: newRoutineName.trim() ? C.volt : C.ink2,
                      border: `1px solid ${newRoutineName.trim() ? C.volt : C.seam}`,
                      cursor: newRoutineName.trim() && !createRoutineMutation.isPending ? "pointer" : "not-allowed",
                      fontFamily: "'Rajdhani',sans-serif", fontSize: 13, letterSpacing: 1,
                      color: newRoutineName.trim() ? C.void : C.t4,
                    }}
                  >{createRoutineMutation.isPending ? "SAVING…" : "SAVE"}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <style>{`
        @keyframes volt-dot { 0%, 100% { opacity: 1; } 50% { opacity: .2; } }
      `}</style>
    </div>
  );
}

// ── Athlete Pain Log (Task #402) ──────────────────────────────────────────
// Lightweight inline section so the athlete can review what the engine is
// currently doing to their plan. Each row shows location, severity, the
// outcome, the affected muscle groups, days remaining in the window, and
// a "Mark resolved" mutation that PATCHes /api/pain-reports/:id/resolve.
// Resolving sweeps any auto-applied exercise swaps via cleanupExpiredPainSwaps
// the next time getActivePainModifications runs, so the athlete sees their
// original program restored on the next workout load.
type ActivePainReport = {
  id: number;
  // Server's pain_reports.location column (PainBodyLocation enum) — surfaced
  // verbatim for display.
  location: string;
  severity: number;
  outcome: "train_around" | "reduce_load" | "rest" | "see_professional";
  modificationsApplied: {
    avoidMuscleGroups: string[];
    reduceLoadMuscleGroups: string[];
    loadReductionPct: number;
    windowDays: number;
    reasoning: string;
    redFlags: string[];
  };
  createdAt: string;
};

const PAIN_OUTCOME_META: Record<ActivePainReport["outcome"], { label: string; color: string }> = {
  train_around:    { label: "Train around",     color: C.amber   },
  reduce_load:     { label: "Reduce load",      color: C.amber   },
  rest:            { label: "Rest",             color: C.crimson },
  see_professional:{ label: "See professional", color: C.crimson },
};

function PainLogSection() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showHistory, setShowHistory] = useState(false);
  // Active = within window + unresolved; History = full historical list
  // (resolved + expired). The athlete can audit either view from the
  // same place.
  const reports = useQuery<ActivePainReport[]>({ queryKey: ["/api/pain-reports/active"] });
  const history = useQuery<(ActivePainReport & { resolvedAt: string | null })[]>({
    queryKey: ["/api/pain-reports"],
    enabled: showHistory,
  });
  const resolve = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PATCH", `/api/pain-reports/${id}/resolve`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pain-reports/active"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pain-reports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pain-modifications/active"] });
      toast({ title: "Pain report resolved", description: "Your modifications have been cleared." });
    },
    onError: () => toast({ title: "Couldn't resolve", description: "Try again in a moment.", variant: "destructive" }),
  });

  const rows = reports.data ?? [];
  // We render the section whenever there are active reports OR when the
  // user has opted into the historical view, so they can audit past
  // reports even on a healthy day. We add a "View history" toggle when
  // there is no active modification but we don't know yet — clicking
  // fetches the full list lazily.
  if (rows.length === 0 && !showHistory) {
    return (
      <div style={{ marginBottom: 22 }} data-testid="section-pain-log-empty">
        <button
          type="button"
          data-testid="button-show-pain-history"
          onClick={() => setShowHistory(true)}
          style={{
            width: "100%", padding: "10px 12px", borderRadius: 10,
            background: "transparent", border: `1px dashed ${C.seam}`,
            color: C.t3, fontSize: 12, cursor: "pointer", textAlign: "left",
          }}
        >
          No active pain modifications · view pain log history
        </button>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 22 }} data-testid="section-pain-log">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <div style={{ width: 4, height: 18, borderRadius: 2, background: C.crimson }} />
        <div style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 18, letterSpacing: .5, color: C.t1 }}>
          ACTIVE PAIN MODIFICATIONS
        </div>
        <div style={{
          background: tint(C.crimson, 10),
          border: `1px solid ${tint(C.crimson, 22)}`,
          borderRadius: 20, padding: "2px 8px",
          fontSize: 8, fontWeight: 700, color: C.crimson, letterSpacing: .8,
        }}>{rows.length} active</div>
      </div>
      {rows.length === 0 && (
        <div style={{ fontSize: 12, color: C.t4, padding: "8px 0 12px" }} data-testid="text-no-active-pain">
          No active pain reports right now.
        </div>
      )}
      {rows.map(r => {
        const meta = PAIN_OUTCOME_META[r.outcome];
        const created = new Date(r.createdAt).getTime();
        const expiresAt = created + (r.modificationsApplied.windowDays ?? 7) * 86400000;
        const daysLeft = Math.max(0, Math.ceil((expiresAt - Date.now()) / 86400000));
        const groups = Array.from(new Set([
          ...(r.modificationsApplied.avoidMuscleGroups ?? []),
          ...(r.modificationsApplied.reduceLoadMuscleGroups ?? []),
        ]));
        return (
          <div
            key={r.id}
            data-testid={`card-pain-report-${r.id}`}
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderLeft: `3px solid ${meta.color}`,
              borderRadius: 12, padding: 14, marginBottom: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 16, color: C.t1, textTransform: "capitalize" }}
                  data-testid={`text-pain-location-${r.id}`}>
                  {(r.location ?? "").replace(/_/g, " ")}
                </span>
                <span style={{
                  padding: "2px 8px", fontSize: 10, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
                  background: tint(meta.color, 12), color: meta.color,
                  border: `1px solid ${tint(meta.color, 26)}`, borderRadius: 4,
                }} data-testid={`badge-pain-outcome-${r.id}`}>{meta.label}</span>
                <span style={{
                  padding: "2px 8px", fontSize: 10, fontWeight: 700, color: C.t2,
                  border: `1px solid ${C.seam}`, borderRadius: 4,
                }} data-testid={`badge-pain-severity-${r.id}`}>{r.severity}/10</span>
              </div>
              <button
                type="button"
                disabled={resolve.isPending}
                onClick={() => resolve.mutate(r.id)}
                data-testid={`button-resolve-pain-${r.id}`}
                style={{
                  padding: "6px 10px", borderRadius: 8, cursor: "pointer",
                  background: "transparent", border: `1px solid ${C.seam}`,
                  color: C.t2, fontSize: 11, fontWeight: 600, letterSpacing: 0.6, textTransform: "uppercase",
                }}
              >Mark resolved</button>
            </div>
            {groups.length > 0 && (
              <div style={{ fontSize: 12, color: C.t3, marginBottom: 4 }}
                data-testid={`text-pain-groups-${r.id}`}>
                Affecting: {groups.join(", ")}
                {r.modificationsApplied.loadReductionPct > 0 && r.outcome === "reduce_load" && (
                  <> · −{r.modificationsApplied.loadReductionPct}% load</>
                )}
              </div>
            )}
            <div style={{ fontSize: 11, color: C.t4 }}
              data-testid={`text-pain-window-${r.id}`}>
              {daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} remaining` : "Window ends today"}
            </div>
          </div>
        );
      })}

      {/* Toggle + lazy historical list — resolved or windowed-out reports
          so the athlete has a persistent diary of every report they've
          filed, not just what's mutating their plan today. */}
      <button
        type="button"
        data-testid="button-toggle-pain-history"
        onClick={() => setShowHistory(s => !s)}
        style={{
          width: "100%", marginTop: 4, padding: "8px 10px", borderRadius: 8,
          background: "transparent", border: `1px solid ${C.seam}`,
          color: C.t3, fontSize: 11, fontWeight: 600, letterSpacing: 0.6,
          textTransform: "uppercase", cursor: "pointer",
        }}
      >{showHistory ? "Hide history" : "View history"}</button>
      {showHistory && (
        <div style={{ marginTop: 10 }} data-testid="section-pain-history">
          {(history.data ?? []).length === 0 && (
            <div style={{ fontSize: 12, color: C.t4 }}>No prior pain reports.</div>
          )}
          {(history.data ?? []).filter(h => !rows.some(r => r.id === h.id)).map(h => {
            const meta = PAIN_OUTCOME_META[h.outcome];
            const resolvedLabel = h.resolvedAt
              ? `Resolved ${new Date(h.resolvedAt).toLocaleDateString()}`
              : "Window expired";
            return (
              <div
                key={h.id}
                data-testid={`card-pain-history-${h.id}`}
                style={{
                  background: tint(C.t4, 4), border: `1px solid ${C.seam}`,
                  borderRadius: 10, padding: 10, marginBottom: 6,
                  display: "flex", alignItems: "center", gap: 10,
                }}
              >
                <span style={{ fontSize: 12, color: C.t1, textTransform: "capitalize", flex: 1 }}>
                  {(h.location ?? "").replace(/_/g, " ")}
                </span>
                <span style={{
                  padding: "1px 6px", fontSize: 9, fontWeight: 700, color: meta.color,
                  border: `1px solid ${tint(meta.color, 26)}`, borderRadius: 4,
                  textTransform: "uppercase", letterSpacing: 0.6,
                }}>{meta.label}</span>
                <span style={{ fontSize: 10, color: C.t4 }}>{h.severity}/10</span>
                <span style={{ fontSize: 10, color: C.t4 }}>{resolvedLabel}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

