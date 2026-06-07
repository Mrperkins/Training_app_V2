/**
 * client/src/pages/assessments.tsx
 *
 * Page: Assessments. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, tint } from "@/lib/volt";
import { usePoseEngine, drawSkeleton, angleDeg, type Landmarks33 } from "@/lib/pose-engine";
import { PATHWAYS, type PathwayKey } from "@shared/pathways";
// Cue engine + settings sheet helpers for assessment screens.
import {
  useVoiceCues,
  assessmentContextKeys,
  fmsContextKeys,
} from "@/lib/cue-engine";
import { VoiceSettingsSheet } from "@/components/voice-settings-sheet";
import { VoiceCoachIntro } from "@/components/voice-coach-intro";
import { Button } from "@/components/ui/button";
import { Settings as SettingsIcon } from "lucide-react";


type AssessmentType = "parq_plus" | "nasm_opt" | "fms" | "y_balance" | "rom" | "adaptive";

type FmsPattern = "deepSquat" | "hurdleStep" | "inlineLunge" | "shoulderMobility" | "alr" | "trunkPushup" | "rotaryStability";

interface ParqResult {
  answers: Record<string, "yes" | "no">;
  notes?: string;
}
interface NasmResult {
  feetTurnOut?: boolean;
  kneesMoveInward?: boolean;
  excessiveForwardLean?: boolean;
  lowBackArches?: boolean;
  armsFallForward?: boolean;
  shouldersElevate?: boolean;
  headForward?: boolean;
  asymmetricalShift?: boolean;
  notes?: string;
}
interface FmsResult {
  scores: Partial<Record<FmsPattern, number>>;
  pain: Partial<Record<FmsPattern, boolean>>;
  total?: number;
  aiConfidence?: Partial<Record<FmsPattern, number>>;
  notes?: string;
}
type NumOrEmpty = number | "";
interface YBalanceResult {
  left: { anterior?: NumOrEmpty; posteromedial?: NumOrEmpty; posterolateral?: NumOrEmpty };
  right: { anterior?: NumOrEmpty; posteromedial?: NumOrEmpty; posterolateral?: NumOrEmpty };
  limbLengthCm?: NumOrEmpty;
  asymmetryCm?: number | null;
  composite?: { left: number; right: number };
}
interface RomResult {
  values: Record<string, number | "">;
  notes?: string;
}
interface AdaptiveResult {
  classification: string;
  accommodations?: string;
  equipment?: string;
  contraindications?: string;
}

type ResultJsonByType = {
  parq_plus: ParqResult;
  nasm_opt: NasmResult;
  fms: FmsResult;
  y_balance: YBalanceResult;
  rom: RomResult;
  adaptive: AdaptiveResult;
};

type AnyResultJson = ResultJsonByType[AssessmentType];

interface ClinicalAssessment<T extends AssessmentType = AssessmentType> {
  id: number;
  userId: string;
  assessmentType: T;
  resultJson: ResultJsonByType[T];
  contraindications: string[];
  hasDisqualifier: boolean;
  acknowledgedByCoach: boolean;
  status: string;
  capturedVia: "manual" | "ai_vision";
  acceptedDisclaimerAt: string | null;
  completedAt: string | null;
  updatedAt: string | null;
}

interface SaveAssessmentBody {
  resultJson: AnyResultJson;
  contraindications?: string[];
  hasDisqualifier?: boolean;
  capturedVia?: "manual" | "ai_vision";
  acceptedDisclaimerAt: string;
}

interface ApiError extends Error {
  message: string;
}

interface AssessmentMeta {
  type: AssessmentType;
  label: string;
  short: string;
  tagline: string;
  capability: string;
  desc: string;
  icon: string;
  color: string;
  durationMin: number;
  supportsAi: boolean;
}

const ASSESSMENTS: AssessmentMeta[] = [
  {
    type: "parq_plus",
    label: "PAR-Q+ · Readiness",
    short: "PAR-Q+",
    tagline: "Physical Activity Readiness Questionnaire",
    capability: "7 yes/no medical screening questions",
    desc: "Screen for cardiovascular, metabolic, and musculoskeletal risk before starting exercise.",
    icon: "heart",
    color: C.crimson,
    durationMin: 3,
    supportsAi: false,
  },
  {
    type: "nasm_opt",
    label: "NASM OPT · Postural",
    short: "NASM OPT",
    tagline: "Static & dynamic posture screen",
    capability: "AI vision spots 8 postural compensations",
    desc: "AI detects postural compensations from overhead squat video. Instant analysis of 8 movement faults.",
    icon: "person",
    color: C.orchid,
    durationMin: 5,
    supportsAi: true,
  },
  {
    type: "fms",
    label: "FMS · Movement",
    short: "FMS",
    tagline: "Functional Movement Screen — 7 patterns",
    capability: "AI vision scores Deep Squat live, manual override anytime",
    desc: "AI scores each of 7 movement patterns in real time. Records reps and provides instant scoring with confidence.",
    icon: "activity",
    color: C.sapphire,
    durationMin: 8,
    supportsAi: true,
  },
  {
    type: "y_balance",
    label: "Y-Balance · Stability",
    short: "Y-Balance",
    tagline: "Anterior, posteromedial, posterolateral reach",
    capability: "AI vision measures reach distance, both sides",
    desc: "AI measures reach distances in all 3 directions from overhead camera. Calculates composite scores automatically.",
    icon: "trend",
    color: C.amber,
    durationMin: 6,
    supportsAi: true,
  },
  {
    type: "rom",
    label: "ROM · Range of Motion",
    short: "ROM",
    tagline: "Joint-by-joint goniometry",
    capability: "AI vision estimates 8 joint angles, both sides",
    desc: "AI measures joint angles from video — replaces manual goniometry. Shoulder, hip, knee, ankle bilaterally.",
    icon: "ruler",
    color: C.emerald,
    durationMin: 5,
    supportsAi: true,
  },
  {
    type: "adaptive",
    label: "Adaptive · Disability",
    short: "Adaptive",
    tagline: "Classification & accommodations",
    capability: "Manual classification + accommodations notes",
    desc: "Identify functional limitations and required equipment accommodations for programming.",
    icon: "person",
    color: "#ec4899",
    durationMin: 4,
    supportsAi: false,
  },
];

const ASSESSMENT_BY_TYPE: Record<AssessmentType, AssessmentMeta> = ASSESSMENTS.reduce(
  (acc, a) => { acc[a.type] = a; return acc; },
  {} as Record<AssessmentType, AssessmentMeta>,
);


function Eyebrow({ children, color = C.t4, style }: { children: ReactNode; color?: string; style?: React.CSSProperties }) {
  return (
    <div style={{
      color, fontSize: 9, fontWeight: 700, letterSpacing: 2.5,
      textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
      lineHeight: 1, ...style,
    }}>{children}</div>
  );
}

// Inline button rendered above each assessment's ModeChooser; opens the
// shared voice-cue settings sheet without leaving the screen. Mirrors the
// settings sheet wired into video-coach.
function AssessmentVoiceCueButton({
  contextKeys,
  pageLabel,
}: {
  contextKeys: string[];
  pageLabel: string;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "flex-end" }}>
      <VoiceSettingsSheet
        contextKeys={contextKeys}
        pageLabel={pageLabel}
        trigger={
          <Button
            variant="outline"
            size="sm"
            data-testid={`button-voice-settings-${pageLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            className="gap-2"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            Voice cues
          </Button>
        }
      />
    </div>
  );
}

function Disclaimer({ accepted, onToggle }: { accepted?: boolean; onToggle?: (v: boolean) => void }) {
  const interactive = typeof onToggle === "function";
  return (
    <div
      data-testid="banner-disclaimer"
      style={{
        background: tint("#f59e0b", 8),
        border: `1px solid ${tint("#f59e0b", 28)}`,
        borderLeft: `3px solid #f59e0b`,
        padding: 14,
        display: "flex",
        gap: 12,
        alignItems: "flex-start",
      }}
    >
      <div style={{
        width: 28, height: 28, borderRadius: "50%", background: tint("#f59e0b", 18),
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      }}>
        <Ic n="activity" sz={14} col="#f59e0b" />
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ color: "#f59e0b", fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6 }}>
          Educational tool · Not a medical diagnosis
        </div>
        <p style={{ color: C.t2, fontSize: 12, lineHeight: 1.55, margin: 0 }}>
          Aithos.Fit is a coaching platform, <strong>not a medical provider</strong>. These
          assessments are screening tools, not a diagnosis. Consult a licensed
          physician or physical therapist before starting a new program if you
          have any health concerns.
        </p>
        {interactive && (
          <button
            type="button"
            data-testid="checkbox-disclaimer-accept"
            onClick={() => onToggle?.(!accepted)}
            style={{
              marginTop: 12, display: "flex", alignItems: "center", gap: 8,
              background: "transparent", border: "none", cursor: "pointer", padding: 0, textAlign: "left",
            }}
          >
            <span style={{
              width: 18, height: 18, borderRadius: 3,
              border: `1px solid ${accepted ? "#f59e0b" : C.t4}`,
              background: accepted ? "#f59e0b" : "transparent",
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              {accepted && <Ic n="check" sz={12} col="#000" />}
            </span>
            <span style={{ color: C.t1, fontSize: 12, fontWeight: 600 }}>
              I understand and accept this disclaimer.
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

function ProgressBar({ pct, color = C.volt }: { pct: number; color?: string }) {
  return (
    <div style={{ height: 4, background: C.seam, overflow: "hidden", borderRadius: 2 }}>
      <div style={{
        height: "100%", width: `${Math.min(100, Math.max(0, pct * 100))}%`,
        background: color, transition: "width .35s ease",
        boxShadow: `0 0 8px ${tint(color, 50)}`,
      }} />
    </div>
  );
}

type CardStatus = "complete" | "needs_reassessment" | "in_progress" | "not_started";

function StatusBadge({ status }: { status: CardStatus }) {
  const map: Record<CardStatus, { label: string; color: string }> = {
    complete: { label: "Complete", color: C.emerald },
    needs_reassessment: { label: "Reassess", color: C.amber },
    in_progress: { label: "In progress", color: C.sapphire },
    not_started: { label: "Not started", color: C.t4 },
  };
  const v = map[status];
  return (
    <span
      data-testid={`badge-status-${status}`}
      style={{
        fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase",
        color: v.color, background: tint(v.color, 14),
        padding: "3px 7px", borderRadius: 2,
      }}
    >{v.label}</span>
  );
}

function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Date.now() - t;
  const day = 86_400_000;
  if (diff < day) return "today";
  if (diff < 2 * day) return "yesterday";
  if (diff < 7 * day) return `${Math.round(diff / day)}d ago`;
  if (diff < 30 * day) return `${Math.round(diff / (7 * day))}w ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}


function AIBadge({ size = "sm" }: { size?: "sm" | "lg" }) {
  const small = size === "sm";
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: small ? 4 : 6,
      background: `linear-gradient(135deg, ${tint(C.sapphire, 18)}, ${tint(C.orchid, 12)})`,
      border: `1px solid ${tint(C.sapphire, 32)}`,
      borderRadius: 20, padding: small ? "3px 8px" : "4px 12px", lineHeight: 1,
    }}>
      <Ic n="cpu" sz={small ? 10 : 14} col={C.sapphire} />
      <span style={{
        fontSize: small ? 8 : 10, fontWeight: 800, color: C.sapphire,
        textTransform: "uppercase", letterSpacing: small ? 0.8 : 1,
      }}>AI Vision</span>
    </span>
  );
}

function AiResultHeader({
  title, subtitle, onRetake, onAcceptAll, acceptDisabled,
}: {
  title: string; subtitle: string;
  onRetake: () => void;
  onAcceptAll: () => void;
  acceptDisabled?: boolean;
}) {
  return (
    <div data-testid="card-ai-result-header" style={{
      background: `linear-gradient(135deg, ${tint(C.sapphire, 14)}, ${tint(C.orchid, 8)})`,
      border: `1px solid ${tint(C.sapphire, 32)}`, borderRadius: 14, padding: 14,
      display: "grid", gap: 12,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Ic n="cpu" sz={20} col={C.sapphire} />
        <div style={{ flex: 1 }}>
          <div style={{ color: C.t1, fontSize: 13, fontWeight: 800 }}>{title}</div>
          <div style={{ color: C.t3, fontSize: 11, marginTop: 2 }}>{subtitle}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          data-testid="button-ai-retake"
          onClick={onRetake}
          style={{
            flex: 1, background: tint(C.sapphire, 12), border: `1px solid ${tint(C.sapphire, 32)}`,
            borderRadius: 10, color: C.sapphire, padding: "10px 14px",
            fontSize: 11, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", cursor: "pointer",
          }}
        >↻ Retake</button>
        <button
          type="button"
          data-testid="button-ai-accept-all"
          onClick={onAcceptAll}
          disabled={acceptDisabled}
          style={{
            flex: 2, background: C.sapphire, border: "none",
            borderRadius: 10, color: "#fff", padding: "10px 14px",
            fontSize: 11, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
            cursor: acceptDisabled ? "not-allowed" : "pointer",
            opacity: acceptDisabled ? 0.55 : 1,
          }}
        >✓ Accept All Results</button>
      </div>
    </div>
  );
}

function SaveBtn({
  color, label, onClick, disabled, pending,
}: {
  color: string; label: string;
  onClick: () => void;
  disabled?: boolean; pending?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid="button-save"
      onClick={onClick}
      disabled={disabled || pending}
      style={{
        background: color, color: "#000", padding: "16px",
        border: "none", borderRadius: 12,
        fontSize: 13, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase",
        cursor: disabled || pending ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        boxShadow: !disabled && !pending ? `0 0 0 1px ${tint(color, 30)}` : "none",
      }}
    >{pending ? "Saving…" : label}</button>
  );
}

function AssessmentHero({
  meta, step, totalSteps, mode, onBack,
}: {
  meta: AssessmentMeta;
  step?: number;
  totalSteps?: number;
  mode?: "manual" | "ai_vision" | null;
  onBack: () => void;
}) {
  return (
    <div
      data-testid={`hero-${meta.type}`}
      style={{
        position: "relative", overflow: "hidden",
        background: `radial-gradient(ellipse at 18% 0%, ${tint(meta.color, 12)}, transparent 55%), linear-gradient(170deg, #111, ${C.ink})`,
        borderBottom: `1px solid ${C.seam}`,
        padding: "22px 16px 20px",
      }}
    >
      <div style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
        background: `linear-gradient(180deg, transparent, ${meta.color}, transparent)`,
      }} />
      <div style={{ position: "relative", display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
        <button
          type="button"
          data-testid="button-back"
          onClick={onBack}
          style={{
            width: 36, height: 36, background: tint(meta.color, 12),
            border: `1px solid ${tint(meta.color, 28)}`,
            borderRadius: 10, display: "flex", alignItems: "center",
            justifyContent: "center", cursor: "pointer", flexShrink: 0, marginTop: 4,
          }}
        >
          <Ic n="chevR" sz={16} col={meta.color} sx={{ transform: "rotate(180deg)" }} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
            <span style={{
              fontSize: 9, fontWeight: 800, color: meta.color,
              textTransform: "uppercase", letterSpacing: 1.4,
            }}>{meta.short} · {meta.durationMin} min</span>
            {meta.supportsAi && <AIBadge />}
            {mode && (
              <span style={{
                fontSize: 9, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
                color: mode === "ai_vision" ? C.sapphire : C.t3,
                background: mode === "ai_vision" ? tint(C.sapphire, 14) : C.ink2,
                padding: "3px 8px", borderRadius: 4,
              }}>
                {mode === "ai_vision" ? "AI Mode" : "Manual"}
              </span>
            )}
          </div>
          <div style={{
            color: C.t1, fontSize: 30, fontWeight: 800,
            fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
            letterSpacing: 0.8, lineHeight: 0.98,
          }}>
            {meta.label.replace(/^.*?·\s*/, "").toUpperCase()}
          </div>
          <div style={{ color: C.t4, fontSize: 12, marginTop: 4 }}>{meta.tagline}</div>
        </div>
      </div>
      {typeof step === "number" && typeof totalSteps === "number" && totalSteps > 0 && (
        <div style={{ position: "relative" }}>
          <div style={{
            display: "flex", justifyContent: "space-between", marginBottom: 5,
            color: C.t4, fontSize: 9, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase",
          }}>
            <span>Step {step} of {totalSteps}</span>
            <span style={{ color: step === totalSteps ? meta.color : C.t3 }}>
              {Math.round((step / totalSteps) * 100)}%
            </span>
          </div>
          <ProgressBar pct={step / totalSteps} color={meta.color} />
        </div>
      )}
    </div>
  );
}


function useSaveAssessment(onDone: (resp: ClinicalAssessment) => void) {
  const { toast } = useToast();
  return useMutation<ClinicalAssessment, Error, { type: AssessmentType; body: SaveAssessmentBody }>({
    mutationFn: async ({ type, body }) => {
      const resp = await apiRequest("PUT", `/api/assessments/${type}`, body);
      return (await resp.json()) as ClinicalAssessment;
    },
    onSuccess: (resp) => {
      queryClient.invalidateQueries({ queryKey: ["/api/assessments"] });
      onDone(resp);
    },
    onError: (err) => {
      const raw = err instanceof Error ? err.message : String(err ?? "");
      const isParqLock = /PARQ_LOCKED|Medical clearance required/i.test(raw);
      const isDisclaimer = /DISCLAIMER_REQUIRED|Disclaimer acceptance/i.test(raw);
      toast({
        title: isParqLock
          ? "Coach acknowledgement needed"
          : isDisclaimer
          ? "Please accept the disclaimer"
          : "Save failed",
        description: isParqLock
          ? "Your PAR-Q+ has unresolved risk flags. Your coach must acknowledge clearance before you can update this form."
          : isDisclaimer
          ? "Tick the disclaimer checkbox before saving."
          : raw || "Try again in a moment.",
        variant: "destructive",
      });
    },
  });
}


interface ClinicalAssessmentHistoryItem {
  id: number;
  userId: string;
  assessmentType: AssessmentType;
  version: number;
  resultJson: AnyResultJson;
  contraindications: string[];
  hasDisqualifier: boolean;
  status: string;
  capturedVia: "manual" | "ai_vision";
  acceptedDisclaimerAt: string | null;
  recordedAt: string | null;
}

function fmsTotalFrom(r: FmsResult | undefined): number | null {
  if (!r) return null;
  if (typeof r.total === "number") return r.total;
  const scores = r.scores ?? {};
  const keys = Object.keys(scores);
  if (keys.length === 0) return null;
  return keys.reduce((acc, k) => acc + (Number((scores as Record<string, number | undefined>)[k]) || 0), 0);
}

function yBalanceAvgFrom(r: YBalanceResult | undefined): number | null {
  if (!r) return null;
  const c = r.composite;
  if (c) {
    const left = Number(c.left);
    const right = Number(c.right);
    const have = (isFinite(left) && left > 0 ? 1 : 0) + (isFinite(right) && right > 0 ? 1 : 0);
    if (have > 0) return Math.round(((isFinite(left) ? left : 0) + (isFinite(right) ? right : 0)) / have);
  }
  // Fall back to computing from raw reaches if composite missing
  const len = Number(r.limbLengthCm);
  if (!isFinite(len) || len <= 0) return null;
  const calcSide = (s: { anterior?: NumOrEmpty; posteromedial?: NumOrEmpty; posterolateral?: NumOrEmpty } | undefined): number | null => {
    if (!s) return null;
    const a = Number(s.anterior), b = Number(s.posteromedial), cc = Number(s.posterolateral);
    if (!isFinite(a) || !isFinite(b) || !isFinite(cc)) return null;
    return ((a + b + cc) / (3 * len)) * 100;
  };
  const lc = calcSide(r.left);
  const rc = calcSide(r.right);
  if (lc === null && rc === null) return null;
  return Math.round(((lc ?? 0) + (rc ?? 0)) / ((lc !== null ? 1 : 0) + (rc !== null ? 1 : 0)));
}

function romAvgPctFrom(r: RomResult | undefined): number | null {
  const vals = r?.values ?? {};
  let sum = 0;
  let n = 0;
  ROM_JOINTS.forEach((j) => {
    const v = vals[j.id];
    if (typeof v === "number" && j.norm > 0) {
      sum += Math.min(1.5, v / j.norm);
      n += 1;
    }
  });
  return n === 0 ? null : Math.round((sum / n) * 100);
}

function nasmCountFrom(r: NasmResult | undefined): number {
  if (!r) return 0;
  const rec = r as unknown as Record<string, unknown>;
  return NASM_CHECKS.reduce((acc, c) => acc + (rec[c.id] ? 1 : 0), 0);
}

function formatHistoryDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" });
}

function Sparkline({
  values, color, width = 140, height = 32,
}: {
  values: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const stepX = (width - 6) / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = 3 + i * stepX;
    const y = height - 4 - ((v - min) / range) * (height - 8);
    return [x, y] as const;
  });
  const path = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const areaPath = `${path} L${pts[pts.length - 1][0].toFixed(1)},${height} L${pts[0][0].toFixed(1)},${height} Z`;
  return (
    <svg
      data-testid="img-sparkline"
      width={width}
      height={height}
      style={{ display: "block", flexShrink: 0 }}
      aria-hidden="true"
    >
      <path d={areaPath} fill={color} opacity={0.14} />
      <path d={path} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      {pts.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i === pts.length - 1 ? 3 : 2}
          fill={i === pts.length - 1 ? color : C.ink}
          stroke={color}
          strokeWidth={1.4}
        />
      ))}
    </svg>
  );
}

interface HistoryRowDisplay {
  version: number;
  recordedAt: string | null;
  capturedVia: "manual" | "ai_vision";
  metric: number | null;
  detail?: string;
  isCurrent: boolean;
}

function HistoryPanel({
  type,
  color,
  metricLabel,
  metricSuffix = "",
  current,
  computeMetric,
  computeDetail,
}: {
  type: AssessmentType;
  color: string;
  metricLabel: string;
  metricSuffix?: string;
  current?: ClinicalAssessment;
  computeMetric: (resultJson: AnyResultJson) => number | null;
  computeDetail?: (resultJson: AnyResultJson) => string | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const { data: history, isLoading, isError } = useQuery<ClinicalAssessmentHistoryItem[]>({
    queryKey: ["/api/assessments", type, "history"],
  });

  const rows = useMemo<HistoryRowDisplay[]>(() => {
    const list: HistoryRowDisplay[] = [];
    const priorCount = history?.length ?? 0;
    if (current) {
      list.push({
        version: priorCount + 1,
        recordedAt: current.completedAt ?? current.updatedAt ?? null,
        capturedVia: current.capturedVia,
        metric: computeMetric(current.resultJson),
        detail: computeDetail?.(current.resultJson),
        isCurrent: true,
      });
    }
    (history ?? []).forEach((h) => {
      list.push({
        version: h.version,
        recordedAt: h.recordedAt,
        capturedVia: h.capturedVia,
        metric: computeMetric(h.resultJson),
        detail: computeDetail?.(h.resultJson),
        isCurrent: false,
      });
    });
    return list;
  }, [history, current, computeMetric, computeDetail]);

  if (isLoading) return null;
  if (isError) {
    return (
      <div
        data-testid={`panel-history-${type}-error`}
        style={{
          background: C.ink2,
          border: `1px solid ${C.seam}`,
          borderLeft: `3px solid ${C.amber}`,
          padding: 12,
          fontSize: 11,
          color: C.t3,
        }}
      >
        Couldn't load history right now. Your saved versions are safe — try again in a moment.
      </div>
    );
  }
  if (rows.length === 0) return null;

  const latest = rows[0];
  const previous = rows[1];
  const delta =
    latest && previous && latest.metric !== null && previous.metric !== null
      ? latest.metric - previous.metric
      : null;

  const numericOldFirst = [...rows]
    .reverse()
    .map((r) => r.metric)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

  const visible = expanded ? rows : rows.slice(0, 3);
  const nextVersion = (latest?.version ?? 0) + 1;

  return (
    <div
      data-testid={`panel-history-${type}`}
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `3px solid ${color}`,
        padding: 14,
        display: "grid",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Eyebrow color={color}>
            History · {rows.length} version{rows.length === 1 ? "" : "s"}
          </Eyebrow>
          <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, marginTop: 4 }}>
            {metricLabel}
          </div>
          {delta !== null && (
            <div
              data-testid={`text-history-delta-${type}`}
              style={{
                color: delta > 0 ? C.emerald : delta < 0 ? C.crimson : C.t3,
                fontSize: 11,
                fontWeight: 700,
                marginTop: 4,
              }}
            >
              {delta > 0 ? "▲" : delta < 0 ? "▼" : "·"} {Math.abs(delta)}
              {metricSuffix} vs previous version
            </div>
          )}
        </div>
        {numericOldFirst.length >= 2 && (
          <Sparkline values={numericOldFirst} color={color} />
        )}
      </div>

      <div
        style={{
          display: "grid",
          gap: 1,
          background: C.seam,
          border: `1px solid ${C.seam}`,
        }}
      >
        {visible.map((r) => (
          <div
            key={r.version}
            data-testid={`row-history-${type}-${r.version}`}
            style={{
              background: C.ink,
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                color: r.isCurrent ? color : C.t4,
                fontSize: 9,
                fontWeight: 800,
                letterSpacing: 1.2,
                textTransform: "uppercase",
                minWidth: 36,
              }}
            >
              v{r.version}
              {r.isCurrent && <span style={{ marginLeft: 4 }}>·now</span>}
            </span>
            <span style={{ color: C.t2, fontSize: 12, flex: 1, minWidth: 0 }}>
              {formatHistoryDate(r.recordedAt)}
              {r.capturedVia === "ai_vision" && (
                <span
                  style={{
                    marginLeft: 8,
                    fontSize: 9,
                    fontWeight: 800,
                    letterSpacing: 1,
                    textTransform: "uppercase",
                    color: color,
                    background: tint(color, 14),
                    padding: "2px 5px",
                  }}
                >
                  AI
                </span>
              )}
            </span>
            {r.detail && (
              <span style={{ color: C.t4, fontSize: 11 }}>{r.detail}</span>
            )}
            {r.metric !== null && (
              <span
                style={{
                  color: r.isCurrent ? color : C.t1,
                  fontFamily: "'Rajdhani',sans-serif",
                  fontSize: 16,
                  fontWeight: 800,
                }}
              >
                {r.metric}
                {metricSuffix}
              </span>
            )}
          </div>
        ))}
      </div>

      {rows.length > 3 && (
        <button
          type="button"
          data-testid={`button-history-toggle-${type}`}
          onClick={() => setExpanded((v) => !v)}
          style={{
            background: "transparent",
            color: color,
            border: `1px solid ${tint(color, 24)}`,
            padding: "8px 10px",
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: 1.2,
            textTransform: "uppercase",
            cursor: "pointer",
          }}
        >
          {expanded ? "Show fewer" : `Show all ${rows.length} versions`}
        </button>
      )}

      <div
        data-testid={`text-reassess-hint-${type}`}
        style={{ color: C.t4, fontSize: 11, lineHeight: 1.4 }}
      >
        ▶ Saving below creates{" "}
        <strong style={{ color }}>v{nextVersion}</strong> in your history.
      </div>
    </div>
  );
}

function recommendPathway(args: {
  parq?: ClinicalAssessment;
  nasm?: ClinicalAssessment;
  fms?: ClinicalAssessment;
  yBalance?: ClinicalAssessment;
  rom?: ClinicalAssessment;
  adaptive?: ClinicalAssessment;
  current?: PathwayKey | null;
}): { pathway: PathwayKey; reason: string } | null {
  const { parq, fms, current } = args;
  if (current === "rehab" || current === "postpartum") return null;
  if (parq?.hasDisqualifier) {
    return { pathway: "rehab", reason: "Your PAR-Q+ surfaced one or more medical risk flags. The Rehab pathway adds a clearance gate and conservative loading." };
  }
  if (fms) {
    const fmsResult = fms.resultJson as FmsResult;
    const scores = fmsResult.scores ?? {};
    const anyZero = Object.values(scores).some((v) => v === 0);
    if (anyZero) {
      return { pathway: "rehab", reason: "Your FMS shows a 0-score on a movement pattern. The Rehab pathway prioritizes corrective exercise before adding load." };
    }
  }
  return null;
}


function PathwayModal({
  rec, currentPathway, onClose,
}: {
  rec: { pathway: PathwayKey; reason: string };
  currentPathway: PathwayKey | null;
  onClose: (applied: boolean) => void;
}) {
  const { toast } = useToast();
  const def = PATHWAYS[rec.pathway];
  const apply = useMutation({
    mutationFn: async () => {
      const resp = await apiRequest("POST", "/api/assessments/apply-pathway", {
        pathway: rec.pathway, reason: rec.reason,
      });
      return resp.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({ title: "Pathway updated", description: `Now on ${def.label}.` });
      onClose(true);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Try again from your profile.";
      toast({ title: "Couldn't change pathway", description: msg, variant: "destructive" });
    },
  });

  return (
    <div
      data-testid="modal-pathway-recommendation"
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,.7)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16, zIndex: 100,
      }}
      onClick={() => !apply.isPending && onClose(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: C.ink, border: `1px solid ${C.seam}`,
          borderTop: `3px solid ${def.color}`,
          maxWidth: 420, width: "100%", padding: 22,
        }}
      >
        <Eyebrow color={def.color}>Pathway recommendation</Eyebrow>
        <h2 data-testid="text-pathway-rec-title" style={{
          color: C.t1, fontSize: 22, fontWeight: 800, fontFamily: "'DM Sans',sans-serif",
          margin: "10px 0 6px",
        }}>
          Switch to {def.label}?
        </h2>
        <p style={{ color: C.t3, fontSize: 13, lineHeight: 1.5, margin: "0 0 16px" }}>
          {rec.reason}
        </p>
        {currentPathway && currentPathway !== rec.pathway && (
          <div style={{
            background: C.ink2, border: `1px solid ${C.seam}`, padding: "10px 12px",
            display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16,
          }}>
            <span style={{ color: C.t4, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", fontWeight: 700 }}>
              Currently
            </span>
            <span style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>
              {PATHWAYS[currentPathway].label}
            </span>
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            data-testid="button-pathway-decline"
            disabled={apply.isPending}
            onClick={() => onClose(false)}
            style={{
              flex: 1, background: "transparent", border: `1px solid ${C.seam}`,
              color: C.t1, padding: "12px 14px", fontSize: 13, fontWeight: 700,
              cursor: apply.isPending ? "not-allowed" : "pointer",
            }}
          >Keep current</button>
          <button
            type="button"
            data-testid="button-pathway-apply"
            disabled={apply.isPending}
            onClick={() => apply.mutate()}
            style={{
              flex: 1, background: def.color, border: "none",
              color: "#000", padding: "12px 14px", fontSize: 13, fontWeight: 800,
              cursor: apply.isPending ? "not-allowed" : "pointer",
            }}
          >{apply.isPending ? "Applying…" : `Switch to ${def.label}`}</button>
        </div>
      </div>
    </div>
  );
}


function AiVisionScan({
  color, instructions, scanSeconds = 8, countdownSeconds = 3, instructionSteps,
  onComplete,
  cueContextKeys,
  stepCueContextKeys,
  stepCueTriggers,
  voiceSettingsLabel,
}: {
  color: string;
  instructions: string;
  scanSeconds?: number;
  countdownSeconds?: number;
  instructionSteps?: string[];
  onComplete: (samples: Landmarks33[], stepSamples: Landmarks33[][]) => void;
  cueContextKeys?: string[];
  // Optional label that, when provided, mounts the voice settings sheet
  // trigger inside the scan view so coaches/athletes can adjust cues
  // without backing out to the mode chooser. Active during all phases.
  voiceSettingsLabel?: string;
  // Per-step context resolution. FMS gives a different context per step
  // (one per pattern). Y-Balance gives the same y_balance context for
  // every step but distinguishes them via stepCueTriggers below.
  stepCueContextKeys?: string[][];
  // Per-step trigger names. Defaults to "start" — Y-Balance overrides with
  // ["step:0", "step:1", …] so the seeded `step:N` direction lines fire.
  stepCueTriggers?: string[];
}) {
  const engine = usePoseEngine();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const samplesRef = useRef<Landmarks33[]>([]);
  const stepSamplesRef = useRef<Landmarks33[][]>([]);
  const rafRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"idle" | "countdown" | "scanning" | "done">("idle");
  const [countdown, setCountdown] = useState(countdownSeconds);
  const [stepIdx, setStepIdx] = useState(0);
  const completedRef = useRef(false);
  const steps = instructionSteps ?? [];
  const stepCount = steps.length;
  const stepSeconds = stepCount > 0 ? scanSeconds / stepCount : scanSeconds;

  // Cue engines: one for the assessment, one for the active step.
  const cues = useVoiceCues({ contextKeys: cueContextKeys ?? [] });
  const cuesRef = useRef(cues);
  useEffect(() => { cuesRef.current = cues; }, [cues]);
  // We store one combined engine that re-resolves when the step changes.
  const activeStepKeys = useMemo(
    () => (stepCueContextKeys && stepCueContextKeys[stepIdx]) ?? [],
    [stepCueContextKeys, stepIdx],
  );
  const stepCues = useVoiceCues({ contextKeys: activeStepKeys });
  const stepCuesRef = useRef(stepCues);
  useEffect(() => { stepCuesRef.current = stepCues; }, [stepCues]);
  const lastStepCuedRef = useRef<number>(-1);
  // Pending step intent — set on step change, played once the per-step
  // catalog resolves. Without this, FMS step cues drop when the new step's
  // catalog hasn't loaded yet (play() exits silently when catalog is null).
  const [pendingStepCue, setPendingStepCue] = useState<number | null>(null);

  useEffect(() => {
    if (phase !== "scanning") return;
    if (!stepCueContextKeys || stepCueContextKeys.length === 0) return;
    if (lastStepCuedRef.current === stepIdx) return;
    setPendingStepCue(stepIdx);
  }, [phase, stepIdx, stepCueContextKeys]);

  useEffect(() => {
    if (pendingStepCue === null) return;
    if (pendingStepCue !== stepIdx) return;
    if (!stepCues.catalog) return;
    lastStepCuedRef.current = pendingStepCue;
    const trigger = stepCueTriggers?.[pendingStepCue] ?? "start";
    stepCues.play(trigger, { preempt: true }).catch(() => {});
    setPendingStepCue(null);
  }, [pendingStepCue, stepIdx, stepCues, stepCueTriggers]);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    engine.stopCamera();
  }, [engine]);

  const beginScan = () => {
    setPhase("scanning");
    startedAtRef.current = performance.now();
    samplesRef.current = [];
    stepSamplesRef.current = stepCount > 0 ? Array.from({ length: stepCount }, () => []) : [];
    const loop = () => {
      const v = videoRef.current, cvs = canvasRef.current;
      if (!v || !cvs) return;
      const t = performance.now();
      const elapsed = (t - (startedAtRef.current ?? t)) / 1000;
      const pct = Math.min(1, elapsed / scanSeconds);
      setProgress(pct);
      if (stepCount > 0) {
        const idx = Math.min(stepCount - 1, Math.floor(elapsed / stepSeconds));
        setStepIdx(idx);
      }
      const lms = engine.detect(v, t);
      const ctx = cvs.getContext("2d");
      if (ctx) {
        cvs.width = v.videoWidth || 640;
        cvs.height = v.videoHeight || 480;
        ctx.clearRect(0, 0, cvs.width, cvs.height);
        if (lms) {
          drawSkeleton(ctx, lms, cvs.width, cvs.height, { stroke: color, dot: color });
          if (elapsed > 0.5) {
            samplesRef.current.push(lms);
            if (stepCount > 0) {
              const idx = Math.min(stepCount - 1, Math.floor(elapsed / stepSeconds));
              stepSamplesRef.current[idx]?.push(lms);
            }
          }
        }
      }
      if (pct >= 1) {
        if (!completedRef.current) {
          completedRef.current = true;
          setPhase("done");
          engine.stopCamera();
          cuesRef.current.play("complete", { preempt: true }).catch(() => {});
          onComplete(samplesRef.current, stepSamplesRef.current);
        }
        return;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };

  const start = async () => {
    if (!videoRef.current) return;
    completedRef.current = false;
    setProgress(0);
    setStepIdx(0);
    lastStepCuedRef.current = -1;
    const ok = await engine.startCamera(videoRef.current);
    if (!ok) return;
    cuesRef.current.play("setup", { preempt: true }).catch(() => {});
    setPhase("countdown");
    setCountdown(countdownSeconds);
    let remaining = countdownSeconds;
    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) {
        setCountdown(0);
        cuesRef.current.play("start", { preempt: true }).catch(() => {});
        beginScan();
      } else {
        setCountdown(remaining);
        setTimeout(tick, 1000);
      }
    };
    setTimeout(tick, 1000);
  };

  const elapsedSec = Math.round(progress * scanSeconds);
  const remainingSec = Math.max(0, scanSeconds - elapsedSec);

  return (
    <div style={{ padding: 16, display: "grid", gap: 14 }}>
      <style>{`
        @keyframes voltScanLine {
          0% { transform: translateY(-100%); opacity: 0.0; }
          10% { opacity: 0.7; }
          50% { transform: translateY(100%); opacity: 0.7; }
          50.01% { transform: translateY(-100%); opacity: 0.0; }
          60% { opacity: 0.7; }
          100% { transform: translateY(100%); opacity: 0.0; }
        }
        @keyframes voltRecPulse { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
      `}</style>
      <Disclaimer />
      <p style={{ color: C.t2, fontSize: 13, lineHeight: 1.55, margin: 0 }} data-testid="text-instructions">
        {instructions}
      </p>

      {voiceSettingsLabel && (
        <AssessmentVoiceCueButton
          contextKeys={cueContextKeys ?? []}
          pageLabel={voiceSettingsLabel}
        />
      )}

      <div style={{
        position: "relative", aspectRatio: "4 / 3", background: "#000",
        border: `1px solid ${C.seam}`, borderRadius: 14, overflow: "hidden",
      }}>
        <video
          ref={videoRef}
          data-testid="video-pose"
          playsInline muted autoPlay
          style={{
            position: "absolute", inset: 0, width: "100%", height: "100%",
            objectFit: "cover", transform: "scaleX(-1)",
          }}
        />
        <canvas
          ref={canvasRef}
          style={{
            position: "absolute", inset: 0, width: "100%", height: "100%",
            transform: "scaleX(-1)", pointerEvents: "none",
          }}
        />

        {/* Corner brackets */}
        {(["tl", "tr", "bl", "br"] as const).map((pos) => {
          const sz = 22, w = 3;
          const isTop = pos[0] === "t";
          const isLeft = pos[1] === "l";
          return (
            <div key={pos} style={{
              position: "absolute", width: sz, height: sz, pointerEvents: "none",
              [isTop ? "top" : "bottom"]: 12,
              [isLeft ? "left" : "right"]: 12,
              [isTop ? "borderTop" : "borderBottom"]: `${w}px solid ${color}`,
              [isLeft ? "borderLeft" : "borderRight"]: `${w}px solid ${color}`,
              boxShadow: `0 0 8px ${tint(color, 50)}`,
            } as React.CSSProperties} />
          );
        })}

        {/* Dim pose-guide silhouette */}
        {(phase === "idle" || phase === "countdown") && (
          <svg
            data-testid="overlay-pose-silhouette"
            viewBox="0 0 100 200"
            preserveAspectRatio="xMidYMid meet"
            style={{
              position: "absolute", inset: 0, width: "100%", height: "100%",
              pointerEvents: "none", opacity: 0.18,
            }}
          >
            <g stroke={color} strokeWidth={1.4} strokeLinecap="round" fill="none">
              <circle cx="50" cy="28" r="9" />
              <line x1="50" y1="38" x2="50" y2="105" />
              <line x1="50" y1="50" x2="28" y2="78" />
              <line x1="50" y1="50" x2="72" y2="78" />
              <line x1="28" y1="78" x2="22" y2="108" />
              <line x1="72" y1="78" x2="78" y2="108" />
              <line x1="50" y1="105" x2="38" y2="155" />
              <line x1="50" y1="105" x2="62" y2="155" />
              <line x1="38" y1="155" x2="36" y2="190" />
              <line x1="62" y1="155" x2="64" y2="190" />
            </g>
          </svg>
        )}

        {/* Scan-line sweep */}
        {phase === "scanning" && (
          <div
            data-testid="overlay-scan-line"
            style={{
              position: "absolute", left: 0, right: 0, top: 0,
              height: 2, background: color,
              boxShadow: `0 0 12px ${color}, 0 0 28px ${color}`,
              animation: `voltScanLine ${Math.max(2, scanSeconds / Math.max(1, stepCount || 2))}s linear infinite`,
              pointerEvents: "none",
            }}
          />
        )}

        {/* RECORDING badge */}
        {phase === "scanning" && (
          <div
            data-testid="indicator-recording"
            style={{
              position: "absolute", top: 12, left: 12,
              display: "flex", alignItems: "center", gap: 8,
              background: C.crimson, padding: "6px 12px",
              borderRadius: 999,
              boxShadow: `0 0 0 1px ${tint(C.crimson, 40)}, 0 4px 16px rgba(220,38,38,0.45)`,
            }}
          >
            <div style={{
              width: 9, height: 9, borderRadius: 5, background: "#fff",
              animation: "voltRecPulse 1s ease-in-out infinite",
            }} />
            <span style={{
              fontSize: 10, fontWeight: 900, letterSpacing: 1.6, color: "#fff",
              textTransform: "uppercase",
            }}>Recording · {remainingSec}s</span>
          </div>
        )}

        {/* Instruction stack */}
        {phase === "scanning" && stepCount > 0 && (
          <div
            data-testid="overlay-instruction-stack"
            style={{
              position: "absolute", top: 8, right: 8, maxWidth: "60%",
              background: "rgba(0,0,0,0.65)", border: `1px solid ${C.seam}`,
              padding: 8, display: "grid", gap: 4,
            }}
          >
            <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1.4, color: color }}>
              STEP {stepIdx + 1} / {stepCount}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.t1, lineHeight: 1.3 }}>
              {steps[stepIdx]}
            </div>
            <div style={{ display: "flex", gap: 3, marginTop: 2 }}>
              {steps.map((_, i) => (
                <div key={i} style={{
                  flex: 1, height: 3,
                  background: i < stepIdx ? color : i === stepIdx ? tint(color, 20) : C.seam,
                }} />
              ))}
            </div>
          </div>
        )}

        {/* Countdown overlay */}
        {phase === "countdown" && (
          <div
            data-testid="overlay-countdown"
            style={{
              position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: color, fontSize: 96, fontWeight: 900,
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            {countdown}
          </div>
        )}

        {phase === "idle" && (
          <div style={{
            position: "absolute", inset: 0, background: "rgba(0,0,0,.5)",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            gap: 12, color: C.t1,
          }}>
            <Ic n="check" sz={28} col={color} />
            <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>
              {engine.loading ? "Loading model…" : engine.error ? "Camera error" : "Ready to scan"}
            </div>
            {engine.error && (
              <div style={{ color: C.crimson, fontSize: 11, padding: "0 24px", textAlign: "center" }}>
                {engine.error}
              </div>
            )}
          </div>
        )}
        {phase === "scanning" && (
          <div style={{ position: "absolute", left: 8, right: 8, bottom: 8 }}>
            <ProgressBar pct={progress} color={color} />
          </div>
        )}
      </div>

      <button
        type="button"
        data-testid="button-start-scan"
        onClick={start}
        disabled={phase !== "idle" || engine.loading}
        style={{
          background: color, color: "#000", padding: "14px",
          border: "none", fontSize: 13, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase",
          cursor: phase !== "idle" || engine.loading ? "not-allowed" : "pointer",
          opacity: phase !== "idle" || engine.loading ? 0.6 : 1,
        }}
      >
        {phase === "scanning" ? `Scanning… ${Math.round(progress * 100)}%`
          : phase === "countdown" ? "Get ready…"
          : phase === "done" ? "Scan complete"
          : engine.loading ? "Loading…"
          : "Start AI Vision scan"}
      </button>
    </div>
  );
}

function averagePose(samples: Landmarks33[]): Landmarks33 | null {
  if (samples.length === 0) return null;
  const len = samples[0].length;
  const out: Landmarks33 = [];
  for (let i = 0; i < len; i++) {
    let sx = 0, sy = 0, sv = 0, n = 0;
    for (const s of samples) {
      const lm = s[i]; if (!lm) continue;
      sx += lm.x; sy += lm.y; sv += lm.visibility ?? 1; n++;
    }
    out.push({ x: sx / Math.max(1, n), y: sy / Math.max(1, n), visibility: sv / Math.max(1, n) });
  }
  return out;
}


const PARQ_QUESTIONS: { id: string; q: string }[] = [
  { id: "heartCondition", q: "Has a doctor ever said you have a heart condition or that you should only do physical activity recommended by a doctor?" },
  { id: "chestPainActivity", q: "Do you feel pain in your chest when you do physical activity?" },
  { id: "chestPainRest", q: "In the past month, have you had chest pain when you were not doing physical activity?" },
  { id: "balanceLoss", q: "Do you lose your balance because of dizziness, or do you ever lose consciousness?" },
  { id: "boneJointProblem", q: "Do you have a bone or joint problem that could be made worse by a change in your physical activity?" },
  { id: "bloodPressureMeds", q: "Is your doctor currently prescribing medication for your blood pressure or a heart condition?" },
  { id: "otherReason", q: "Do you know of any other reason why you should not do physical activity?" },
];

function PARQScreen({ existing, current, onSaved, onBack }: {
  existing?: ClinicalAssessment;
  current?: PathwayKey | null;
  onSaved: (rec: { pathway: PathwayKey; reason: string } | null) => void;
  onBack: () => void;
}) {
  const meta = ASSESSMENT_BY_TYPE.parq_plus;
  const existingParq = existing?.resultJson as ParqResult | undefined;
  const [answers, setAnswers] = useState<Record<string, "yes" | "no" | undefined>>(() => {
    const seed: Record<string, "yes" | "no" | undefined> = {};
    PARQ_QUESTIONS.forEach((q) => {
      const v = existingParq?.answers?.[q.id];
      seed[q.id] = v === "yes" || v === "no" ? v : undefined;
    });
    return seed;
  });
  const [notes, setNotes] = useState<string>(existingParq?.notes ?? "");
  const [accepted, setAccepted] = useState(false);
  const allAnswered = PARQ_QUESTIONS.every((q) => answers[q.id]);
  const flagged = PARQ_QUESTIONS.filter((q) => answers[q.id] === "yes");
  const verdict: "cleared" | "flagged" | null = !allAnswered ? null : flagged.length > 0 ? "flagged" : "cleared";

  const save = useSaveAssessment((resp) => {
    const rec = recommendPathway({
      parq: { ...resp, hasDisqualifier: flagged.length > 0 },
      current,
    });
    onSaved(rec);
  });

  const submit = () => {
    if (!allAnswered) return;
    save.mutate({
      type: "parq_plus",
      body: {
        resultJson: { ...Object.fromEntries(PARQ_QUESTIONS.map((q) => [q.id, answers[q.id]!])), notes },
        capturedVia: "manual",
        acceptedDisclaimerAt: new Date().toISOString(),
      },
    });
  };

  return (
    <div data-testid="screen-parq_plus">
      <AssessmentHero meta={meta} step={1} totalSteps={2} mode="manual" onBack={onBack} />
      <div style={{ padding: 16, display: "grid", gap: 14, paddingBottom: 80 }}>
        <Disclaimer accepted={accepted} onToggle={setAccepted} />

        <div style={{ display: "grid", gap: 10 }}>
          {PARQ_QUESTIONS.map((q, idx) => {
            const answered = answers[q.id];
            return (
            <div
              key={q.id}
              data-testid={`row-parq-${q.id}`}
              style={{
                position: "relative", overflow: "hidden",
                background: C.ink2, border: `1px solid ${answered ? tint(meta.color, 18) : C.seam}`,
                borderRadius: 14, padding: 14,
              }}
            >
              <div style={{
                position: "absolute", top: 0, left: 0, bottom: 0, width: 3,
                background: answered === "yes" ? C.crimson : answered === "no" ? C.emerald : tint(meta.color, 22),
              }} />
              <div style={{
                color: meta.color, fontSize: 10, fontWeight: 800,
                letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 6,
              }}>Q{idx + 1}.</div>
              <p style={{ color: C.t1, fontSize: 13, lineHeight: 1.5, margin: "0 0 12px" }}>{q.q}</p>
              <div style={{ display: "flex", gap: 8 }}>
                {(["no", "yes"] as const).map((v) => {
                  const active = answered === v;
                  const isYes = v === "yes";
                  const col = isYes ? C.crimson : C.emerald;
                  return (
                    <button
                      key={v}
                      type="button"
                      data-testid={`button-parq-${q.id}-${v}`}
                      onClick={() => setAnswers({ ...answers, [q.id]: v })}
                      style={{
                        flex: 1, padding: "12px",
                        background: active ? col : "transparent",
                        color: active ? "#000" : C.t2,
                        border: `1px solid ${active ? col : C.seam}`,
                        borderRadius: 10,
                        fontSize: 12, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
                        cursor: "pointer",
                        boxShadow: active ? `0 0 0 1px ${tint(col, 30)}` : "none",
                      }}
                    >{v}</button>
                  );
                })}
              </div>
            </div>
          );})}
        </div>

        <div>
          <Eyebrow style={{ marginBottom: 8 }}>Notes (optional)</Eyebrow>
          <textarea
            data-testid="input-parq-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Anything else your coach should know about your medical history…"
            style={{
              width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
              padding: 12, fontSize: 13, fontFamily: "inherit", resize: "vertical",
            }}
          />
        </div>

        {verdict && (
          <div
            data-testid={`verdict-parq-${verdict}`}
            style={{
              position: "relative", overflow: "hidden",
              background: verdict === "cleared"
                ? `linear-gradient(135deg, ${tint(C.emerald, 18)}, ${C.ink2})`
                : `linear-gradient(135deg, ${tint(C.crimson, 20)}, ${C.ink2})`,
              border: `1px solid ${verdict === "cleared" ? tint(C.emerald, 30) : tint(C.crimson, 34)}`,
              borderRadius: 16, padding: 18,
            }}
          >
            <div style={{
              position: "absolute", top: 0, left: 0, right: 0, height: 3,
              background: `linear-gradient(90deg, ${verdict === "cleared" ? C.emerald : C.crimson}, transparent)`,
            }} />
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <div style={{
                width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                background: verdict === "cleared" ? tint(C.emerald, 22) : tint(C.crimson, 24),
                border: `1px solid ${verdict === "cleared" ? tint(C.emerald, 36) : tint(C.crimson, 38)}`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <Ic n={verdict === "cleared" ? "check" : "activity"} sz={20} col={verdict === "cleared" ? C.emerald : C.crimson} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{
                  color: C.t4, fontSize: 9, fontWeight: 800, letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 4,
                }}>PAR-Q+ Result</div>
                <div data-testid="text-parq-banner-headline" style={{
                  color: verdict === "cleared" ? C.emerald : C.crimson,
                  fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                  fontSize: 22, lineHeight: 1, letterSpacing: 1, marginBottom: 8,
                }}>
                  {verdict === "cleared" ? "You're Cleared to Train" : "Medical Clearance Recommended"}
                </div>
                <div style={{ color: C.t2, fontSize: 12, lineHeight: 1.5 }}>
                  {verdict === "cleared"
                    ? "No risk flags identified. Your coach can still request a reassessment any time."
                    : `${flagged.length} risk flag${flagged.length === 1 ? "" : "s"} identified. Your coach will review and acknowledge medical clearance before your plan can change. Until then a Rehab pathway is recommended.`}
                </div>
              </div>
            </div>
          </div>
        )}

        <SaveBtn
          color={meta.color}
          label="Save PAR-Q+"
          onClick={submit}
          disabled={!allAnswered || !accepted}
          pending={save.isPending}
        />
      </div>
    </div>
  );
}


const NASM_CHECKS: { id: string; label: string; tag: string }[] = [
  { id: "feetTurnOut", label: "Feet turn out", tag: "feet-turn-out" },
  { id: "kneesMoveInward", label: "Knees move inward (valgus)", tag: "knee-valgus" },
  { id: "excessiveForwardLean", label: "Excessive forward lean", tag: "excessive-forward-lean" },
  { id: "lowBackArches", label: "Low back arches", tag: "lumbar-extension" },
  { id: "armsFallForward", label: "Arms fall forward (overhead)", tag: "lat-tightness" },
  { id: "shouldersElevate", label: "Shoulders elevate (overhead)", tag: "upper-trap-dominance" },
  { id: "headForward", label: "Head shifts forward", tag: "forward-head-posture" },
  { id: "asymmetricalShift", label: "Asymmetrical weight shift", tag: "asymmetrical-weight-shift" },
];

function nasmFromPose(samples: Landmarks33[]): { flags: Record<string, boolean>; confidence: Record<string, number> } {
  const avg = averagePose(samples);
  const flags: Record<string, boolean> = Object.fromEntries(NASM_CHECKS.map((c) => [c.id, false]));
  const confidence: Record<string, number> = Object.fromEntries(NASM_CHECKS.map((c) => [c.id, 0]));
  if (!avg) return { flags, confidence };

  const lKnee = avg[25], rKnee = avg[26], lAnkle = avg[27], rAnkle = avg[28];
  const lHip = avg[23], rHip = avg[24];
  const nose = avg[0];
  const lShoulder = avg[11], rShoulder = avg[12];
  const lFootIndex = avg[31], rFootIndex = avg[32];

  if (lKnee && rKnee && lAnkle && rAnkle) {
    const kneeDist = Math.abs(lKnee.x - rKnee.x);
    const ankleDist = Math.abs(lAnkle.x - rAnkle.x);
    const ratio = ankleDist > 0 ? kneeDist / ankleDist : 1;
    flags.kneesMoveInward = ratio < 0.75;
    confidence.kneesMoveInward = Math.min(1, Math.max(0, (0.85 - ratio) / 0.35));
  }

  if (nose && lShoulder && rShoulder) {
    const shoulderY = (lShoulder.y + rShoulder.y) / 2;
    const shoulderMidX = (lShoulder.x + rShoulder.x) / 2;
    const headOffset = Math.abs(nose.x - shoulderMidX);
    flags.headForward = headOffset > 0.06 || (shoulderY - nose.y) < 0.08;
    confidence.headForward = Math.min(1, headOffset / 0.12);

    flags.shouldersElevate = shoulderY - nose.y < 0.12;
    confidence.shouldersElevate = Math.min(1, Math.max(0, (0.18 - (shoulderY - nose.y)) / 0.12));
  }

  if (lHip && rHip && lShoulder && rShoulder) {
    const hipX = (lHip.x + rHip.x) / 2;
    const shoX = (lShoulder.x + rShoulder.x) / 2;
    flags.lowBackArches = Math.abs(hipX - shoX) > 0.07;
    confidence.lowBackArches = Math.min(1, Math.abs(hipX - shoX) / 0.14);

    const hipY = (lHip.y + rHip.y) / 2;
    const shoY = (lShoulder.y + rShoulder.y) / 2;
    const torsoTilt = Math.abs(hipX - shoX) / Math.max(0.001, Math.abs(hipY - shoY));
    flags.excessiveForwardLean = torsoTilt > 0.45;
    confidence.excessiveForwardLean = Math.min(1, torsoTilt / 0.9);

    const hipDelta = Math.abs(lHip.y - rHip.y);
    const shoulderDelta = Math.abs(lShoulder.y - rShoulder.y);
    flags.asymmetricalShift = hipDelta > 0.04 || shoulderDelta > 0.04;
    confidence.asymmetricalShift = Math.min(1, Math.max(hipDelta, shoulderDelta) / 0.08);
  }

  if (lFootIndex && rFootIndex && lAnkle && rAnkle) {
    const lTurn = lFootIndex.x - lAnkle.x;
    const rTurn = rAnkle.x - rFootIndex.x;
    flags.feetTurnOut = lTurn > 0.04 || rTurn > 0.04;
    confidence.feetTurnOut = Math.min(1, Math.max(lTurn, rTurn) / 0.08);
  }

  return { flags, confidence };
}

function NASMScreen({ existing, current, onSaved, onBack }: {
  existing?: ClinicalAssessment;
  current?: PathwayKey | null;
  onSaved: (rec: { pathway: PathwayKey; reason: string } | null) => void;
  onBack: () => void;
}) {
  const meta = ASSESSMENT_BY_TYPE.nasm_opt;
  const existingNasm = existing?.resultJson as NasmResult | undefined;
  const [mode, setMode] = useState<"manual" | "ai_vision" | null>(null);
  const seed = useMemo<Record<string, boolean>>(() => {
    const r: Record<string, boolean> = {};
    NASM_CHECKS.forEach((c) => {
      r[c.id] = !!(existingNasm as Record<string, unknown> | undefined)?.[c.id];
    });
    return r;
  }, [existingNasm]);
  const [checks, setChecks] = useState<Record<string, boolean>>(seed);
  const [aiConfidence, setAiConfidence] = useState<Record<string, number>>({});
  const screenCues = useVoiceCues({ contextKeys: assessmentContextKeys("nasm_opt") });
  const screenCuesRef = useRef(screenCues);
  useEffect(() => { screenCuesRef.current = screenCues; }, [screenCues]);
  const [notes, setNotes] = useState<string>(existingNasm?.notes ?? "");
  const [aiDone, setAiDone] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const totalSteps = mode === "ai_vision" ? 3 : 2;
  const step = mode === null ? 1 : mode === "ai_vision" && !aiDone ? 2 : totalSteps;

  const save = useSaveAssessment((resp) => {
    onSaved(recommendPathway({ nasm: resp, current }));
  });
  const submit = () => {
    const tags = NASM_CHECKS.filter((c) => checks[c.id]).map((c) => c.tag);
    save.mutate({
      type: "nasm_opt",
      body: {
        resultJson: { ...checks, notes },
        contraindications: tags,
        capturedVia: mode === "ai_vision" ? "ai_vision" : "manual",
        acceptedDisclaimerAt: new Date().toISOString(),
      },
    });
  };

  const flagged = NASM_CHECKS.filter((c) => checks[c.id]);

  return (
    <div data-testid="screen-nasm_opt">
      <AssessmentHero meta={meta} step={step} totalSteps={totalSteps} mode={mode} onBack={onBack} />

      {existing && (
        <div style={{ padding: 16, paddingBottom: 0 }}>
          <HistoryPanel
            type="nasm_opt"
            color={meta.color}
            metricLabel="Compensations flagged"
            current={existing}
            computeMetric={(rj) => nasmCountFrom(rj as NasmResult)}
            computeDetail={(rj) => {
              const count = nasmCountFrom(rj as NasmResult);
              return count === 0 ? "no flags" : `${count}/${NASM_CHECKS.length}`;
            }}
          />
        </div>
      )}

      {mode === null && (
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <Disclaimer />
          <AssessmentVoiceCueButton
            contextKeys={assessmentContextKeys("nasm_opt")}
            pageLabel="NASM OPT"
          />
          <ModeChooser meta={meta} onChoose={setMode} recommended />
        </div>
      )}

      {mode === "ai_vision" && !aiDone && (
        <AiVisionScan
          color={meta.color}
          instructions="Stand 6 feet from your phone, full body in frame, arms relaxed. We'll watch you for 8 seconds and flag postural compensations. You can override anything before saving."
          cueContextKeys={assessmentContextKeys("nasm_opt")}
          voiceSettingsLabel="NASM OPT"
          onComplete={(samples) => {
            const { flags, confidence } = nasmFromPose(samples);
            setChecks({ ...checks, ...flags });
            setAiConfidence(confidence);
            setAiDone(true);
            // Speak the curated `compensation:<flagId>` cue for each flag the
            // detector raised. Cue ids match nasmFromPose() flag keys
            // (feetTurnOut, kneesMoveInward, …) so the seeded coach line for
            // that specific compensation is what the user hears.
            const flagged = Object.entries(flags).filter(([, v]) => v).map(([k]) => k);
            (async () => {
              for (const id of flagged) {
                try { await screenCuesRef.current.play(`compensation:${id}`, { preempt: false }); }
                catch { /* engine throttles itself; skip silently */ }
              }
            })();
          }}
        />
      )}

      {((mode === "ai_vision" && aiDone) || mode === "manual") && (
        <div style={{ padding: 16, display: "grid", gap: 14, paddingBottom: 80 }}>
          {mode === "ai_vision" && (
            <AiResultHeader
              title="AI scan complete"
              subtitle={flagged.length === 0
                ? "No compensations detected. Override anything below if needed."
                : `${flagged.length} compensation${flagged.length === 1 ? "" : "s"} flagged. Override or accept the analysis below.`}
              onRetake={() => setAiDone(false)}
              onAcceptAll={submit}
              acceptDisabled={!accepted || save.isPending}
            />
          )}

          <Disclaimer accepted={accepted} onToggle={setAccepted} />

          {(() => {
            const detected = NASM_CHECKS.filter((c) => checks[c.id]).length;
            const verdict =
              detected === 0 ? { label: "Excellent posture", color: C.emerald, sub: "No compensations identified — full progression cleared." }
              : detected <= 2 ? { label: "Mild compensations", color: meta.color, sub: "A handful of patterns to address — corrective work is recommended." }
              : detected <= 4 ? { label: "Notable compensations", color: C.amber, sub: "Several patterns out of alignment — prioritize stability/mobility first." }
              : { label: "High compensation load", color: C.crimson, sub: "Multiple postural deviations — Rehab pathway may be appropriate." };
            return (
              <div data-testid="card-nasm-detected" style={{
                position: "relative", overflow: "hidden",
                background: `linear-gradient(135deg, ${tint(verdict.color, 14)}, ${C.ink2})`,
                border: `1px solid ${tint(verdict.color, 28)}`,
                borderRadius: 16, padding: 18,
              }}>
                <div style={{
                  position: "absolute", top: 0, left: 0, right: 0, height: 2,
                  background: `linear-gradient(90deg, ${verdict.color}, transparent)`,
                }} />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                  <div>
                    <div style={{ color: C.t4, fontSize: 10, fontWeight: 800, letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 6 }}>
                      Compensations Detected
                    </div>
                    <div style={{ color: verdict.color, fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase" }}>
                      {verdict.label}
                    </div>
                  </div>
                  <div style={{
                    fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                    fontSize: 56, color: verdict.color, lineHeight: 0.85,
                  }}>
                    {detected}<span style={{ color: C.t4, fontSize: 22 }}> / {NASM_CHECKS.length}</span>
                  </div>
                </div>
                <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, marginTop: 10 }}>
                  {verdict.sub}
                </div>
              </div>
            );
          })()}

          <div style={{ display: "grid", gap: 6 }}>
            <Eyebrow>Postural compensations ({NASM_CHECKS.length} total)</Eyebrow>
            {NASM_CHECKS.map((c) => {
              const conf = aiConfidence[c.id] ?? 0;
              const showConf = mode === "ai_vision" && aiDone && conf > 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  data-testid={`toggle-nasm-${c.id}`}
                  onClick={() => setChecks({ ...checks, [c.id]: !checks[c.id] })}
                  style={{
                    display: "flex", alignItems: "center", gap: 12,
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `3px solid ${checks[c.id] ? meta.color : C.seam}`,
                    padding: "12px 14px", textAlign: "left", cursor: "pointer",
                  }}
                >
                  <span style={{
                    width: 22, height: 22, borderRadius: 3,
                    background: checks[c.id] ? meta.color : "transparent",
                    border: `1px solid ${checks[c.id] ? meta.color : C.t4}`,
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    {checks[c.id] && <Ic n="check" sz={12} col="#000" />}
                  </span>
                  <span style={{ flex: 1, display: "grid", gap: 4 }}>
                    <span style={{ color: C.t1, fontSize: 13, fontWeight: 600 }}>{c.label}</span>
                    {showConf && (
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ color: C.t4, fontSize: 10, letterSpacing: 0.5 }}>AI {Math.round(conf * 100)}%</span>
                        <span style={{ flex: 1, height: 3, background: C.seam, borderRadius: 2, overflow: "hidden" }}>
                          <span style={{
                            display: "block", height: "100%",
                            width: `${Math.round(conf * 100)}%`,
                            background: conf > 0.6 ? meta.color : C.t4,
                          }} />
                        </span>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            <Eyebrow style={{ marginBottom: 8 }}>Coach notes (optional)</Eyebrow>
            <textarea
              data-testid="input-nasm-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              style={{
                width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
                padding: 12, fontSize: 13, fontFamily: "inherit", resize: "vertical",
              }}
            />
          </div>

          <SaveBtn
            color={meta.color}
            label="Save NASM OPT"
            onClick={submit}
            disabled={!accepted}
            pending={save.isPending}
          />
        </div>
      )}
    </div>
  );
}

function ModeChooser({ meta, onChoose, recommended }: { meta: AssessmentMeta; onChoose: (mode: "manual" | "ai_vision") => void; recommended?: boolean }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <Eyebrow style={{ marginBottom: 2 }}>Choose method</Eyebrow>
      {meta.supportsAi && (
        <button
          type="button"
          data-testid="button-mode-ai"
          onClick={() => onChoose("ai_vision")}
          style={{
            position: "relative", overflow: "hidden",
            background: `linear-gradient(135deg, ${tint(C.sapphire, 14)}, ${tint(C.orchid, 8)})`,
            border: `1px solid ${tint(C.sapphire, 32)}`,
            borderRadius: 18, padding: 18, cursor: "pointer", textAlign: "left",
          }}
        >
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, height: 2,
            background: `linear-gradient(90deg, ${C.sapphire}, ${C.orchid})`,
          }} />
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
            <div style={{
              width: 44, height: 44, borderRadius: 12,
              background: tint(C.sapphire, 18), border: `1px solid ${tint(C.sapphire, 32)}`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Ic n="cpu" sz={20} col={C.sapphire} />
            </div>
            <div>
              <div style={{ color: C.t1, fontSize: 14, fontWeight: 800, marginBottom: 4 }}>
                AI Vision Analysis
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <AIBadge />
                {recommended && (
                  <span data-testid="badge-recommended" style={{
                    background: tint(C.emerald, 16), border: `1px solid ${tint(C.emerald, 28)}`,
                    borderRadius: 20, padding: "2px 8px", lineHeight: 1,
                    fontSize: 8, fontWeight: 800, color: C.emerald, letterSpacing: 0.8,
                  }}>RECOMMENDED</span>
                )}
              </div>
            </div>
          </div>
          <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.6, marginBottom: 12 }}>
            {meta.capability}. Records on-device — no video leaves your phone. Override anything before saving.
          </div>
          <div style={{
            background: C.sapphire, borderRadius: 10, padding: "10px 0",
            fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
            fontSize: 15, letterSpacing: 1.5, color: "#fff", textAlign: "center",
          }}>USE AI CAMERA →</div>
        </button>
      )}
      <button
        type="button"
        data-testid="button-mode-manual"
        onClick={() => onChoose("manual")}
        style={{
          background: C.ink2, border: `1px solid ${C.seam}`,
          borderRadius: 18, padding: 16, cursor: "pointer", textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12,
            background: tint(meta.color, 12), border: `1px solid ${tint(meta.color, 22)}`,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Ic n="pencil" sz={18} col={meta.color} />
          </div>
          <div>
            <div style={{ color: C.t1, fontSize: 14, fontWeight: 800 }}>Manual Entry</div>
            <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginTop: 2 }}>
              No camera needed
            </div>
          </div>
        </div>
        <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.55 }}>
          {meta.supportsAi
            ? "Enter values yourself using a coach, mirror, or measuring tape."
            : "Answer the prompts below — your responses personalize your program."}
        </div>
      </button>
    </div>
  );
}


// FMS_PATTERN_DEFS now also carries per-pattern scoring criteria so the
// athlete sees exactly what each number means for that movement instead
// of staring at unlabeled 0/1/2/3 buttons. Score 0 is always "pain
// during the movement" and is captured by the dedicated Pain toggle in
// addition to the score.
const FMS_PATTERN_DEFS: {
  id: FmsPattern;
  label: string;
  instruction: string;
  // What a "perfect" rep looks like (score 3).
  perfect: string;
  // What "compensated" typically looks like (score 2).
  compensated: string;
  // What "cannot complete" looks like (score 1).
  cannot: string;
}[] = [
  {
    id: "deepSquat",
    label: "Deep Squat",
    instruction: "Stand with feet shoulder-width, hold hands overhead, squat as low as possible",
    perfect: "Hips below knees, torso upright, arms stay overhead, heels stay down.",
    compensated: "Reaches depth but heels lift, knees cave, or chest collapses forward.",
    cannot: "Can't reach parallel even when heels are propped on a board.",
  },
  {
    id: "hurdleStep",
    label: "Hurdle Step",
    instruction: "Lift one knee high to chest, then the other (alternate slowly)",
    perfect: "Hips, knees, and ankles stay aligned; torso stays vertical; foot clears cleanly.",
    compensated: "Stance leg wobbles, hips shift, or torso leans to clear the hurdle.",
    cannot: "Foot contacts the hurdle or balance breaks before clearing.",
  },
  {
    id: "inlineLunge",
    label: "Inline Lunge",
    instruction: "Step forward into a lunge, knee tracking over foot, torso upright",
    perfect: "Front and back foot stay on the line, torso upright, back knee touches behind front heel.",
    compensated: "Loses balance briefly, torso leans, or back knee misses the floor target.",
    cannot: "Can't hold the inline stance — feet leave the line or athlete falls.",
  },
  {
    id: "shoulderMobility",
    label: "Shoulder Mobility",
    instruction: "Reach one hand over shoulder, the other up the back; switch sides",
    perfect: "Fists end within one hand-length of each other on both sides.",
    compensated: "Fists end within ~1.5 hand-lengths — clearly mobile but not symmetric.",
    cannot: "Fists are more than ~2 hand-lengths apart on either side.",
  },
  {
    id: "alr",
    label: "Active Straight-Leg Raise",
    instruction: "Lay supine and raise one leg straight as high as possible (mime if needed)",
    perfect: "Raised ankle passes the mid-thigh of the down leg with both knees straight.",
    compensated: "Raised ankle reaches mid-thigh-to-knee range; opposite leg stays flat.",
    cannot: "Raised ankle stays below the down-leg knee, or down leg lifts off the floor.",
  },
  {
    id: "trunkPushup",
    label: "Trunk Push-up",
    instruction: "Hold a push-up position; lower and press up keeping body straight",
    perfect: "Body lifts as one piece — hands under shoulders (M) / chin (F), no hip sag.",
    compensated: "Completes a press-up from the easier hand position (under chin / shoulders).",
    cannot: "Hips lag, body bends, or athlete can't press up from either hand position.",
  },
  {
    id: "rotaryStability",
    label: "Rotary Stability",
    instruction: "On hands and knees, extend opposite arm and leg, hold briefly",
    perfect: "Same-side arm and leg extend and touch elbow-to-knee under the body, no wobble.",
    compensated: "Completes the diagonal version (opposite arm + opposite leg) cleanly.",
    cannot: "Loses balance or can't touch elbow-to-knee on either pattern.",
  },
];

// Universal FMS scoring legend — same meaning for every movement.
// `word` is the full label used in the legend + per-pattern criteria
// strip; `short` is the abbreviated version that has to fit inside the
// 4-up button row on narrow phones (~320px wide).
const FMS_SCORE_LEGEND: { score: 0 | 1 | 2 | 3; word: string; short: string; tagline: string; detail: string }[] = [
  { score: 3, word: "Perfect",      short: "Perfect", tagline: "Clean rep",                detail: "Movement completed with no compensation." },
  { score: 2, word: "Compensated",  short: "Comp.",   tagline: "Got there, but…",          detail: "Reached the target but with form breakdown." },
  { score: 1, word: "Couldn't complete", short: "Can't", tagline: "Couldn't complete",   detail: "Unable to reach the position even with effort." },
  { score: 0, word: "Pain",         short: "Pain",    tagline: "Pain anywhere during it",  detail: "Stop the test and flag for the coach." },
];
const FMS_PATTERNS = FMS_PATTERN_DEFS.map((d) => d.id) as FmsPattern[];

interface FmsAiResult { score: number; confidence: number }

function fmsAiFromSamples(pattern: FmsPattern, samples: Landmarks33[]): FmsAiResult {
  if (samples.length < 4) return { score: 0, confidence: 0.1 };
  switch (pattern) {
    case "deepSquat": {
      let minKnee = 180; let backUpright = true;
      for (const lms of samples) {
        const lH = lms[23], lK = lms[25], lA = lms[27];
        const rH = lms[24], rK = lms[26], rA = lms[28];
        const lSh = lms[11], rSh = lms[12];
        if (lH && lK && lA && rH && rK && rA) {
          const kn = Math.min(angleDeg(lH, lK, lA), angleDeg(rH, rK, rA));
          if (kn < minKnee) minKnee = kn;
        }
        if (lSh && rSh && lH && rH) {
          const torso = angleDeg(
            { x: (lSh.x + rSh.x) / 2, y: (lSh.y + rSh.y) / 2 },
            { x: (lH.x + rH.x) / 2, y: (lH.y + rH.y) / 2 },
            { x: (lH.x + rH.x) / 2, y: 1 },
          );
          if (torso > 35) backUpright = false;
        }
      }
      if (minKnee > 170) return { score: 0, confidence: 0.5 };
      if (minKnee > 110) return { score: 1, confidence: 0.65 };
      if (!backUpright) return { score: 2, confidence: 0.7 };
      return { score: 3, confidence: 0.7 };
    }
    case "hurdleStep": {
      // Watch for hip-flexion peak on the moving leg vs standing-leg knee bend.
      let peakHip = 0; let standKneeAtPeak = 180;
      for (const lms of samples) {
        const lSh = lms[11], lH = lms[23], lK = lms[25], rH = lms[24], rK = lms[26], rA = lms[28];
        if (!lSh || !lH || !lK || !rH || !rK || !rA) continue;
        const flexL = 180 - angleDeg(lSh, lH, lK);
        const flexR = 180 - angleDeg(lSh, rH, rK);
        const peak = Math.max(flexL, flexR);
        if (peak > peakHip) {
          peakHip = peak;
          standKneeAtPeak = angleDeg(rH, rK, rA);
        }
      }
      if (peakHip < 30) return { score: 1, confidence: 0.45 };
      if (standKneeAtPeak > 170) return { score: 2, confidence: 0.5 };
      if (peakHip > 80) return { score: 3, confidence: 0.55 };
      return { score: 2, confidence: 0.5 };
    }
    case "inlineLunge": {
      let minFrontKnee = 180; let trunkUpright = true;
      for (const lms of samples) {
        const lSh = lms[11], lH = lms[23], lK = lms[25], lA = lms[27];
        if (!lSh || !lH || !lK || !lA) continue;
        const k = angleDeg(lH, lK, lA);
        if (k < minFrontKnee) minFrontKnee = k;
        const torso = angleDeg(lSh, lH, { x: lH.x, y: 1 });
        if (torso > 25) trunkUpright = false;
      }
      if (minFrontKnee > 150) return { score: 1, confidence: 0.45 };
      if (!trunkUpright) return { score: 2, confidence: 0.55 };
      if (minFrontKnee < 100) return { score: 3, confidence: 0.55 };
      return { score: 2, confidence: 0.5 };
    }
    case "shoulderMobility": {
      // Shoulder mobility is hard from front view; watch arm Y vs head Y.
      let bestReach = 0;
      for (const lms of samples) {
        const head = lms[0], lW = lms[15], rW = lms[16];
        if (!head || !lW || !rW) continue;
        const reach = (head.y - Math.min(lW.y, rW.y));
        if (reach > bestReach) bestReach = reach;
      }
      if (bestReach < 0.05) return { score: 1, confidence: 0.3 };
      if (bestReach < 0.15) return { score: 2, confidence: 0.35 };
      return { score: 3, confidence: 0.35 };
    }
    case "alr": {
      // Active Straight-Leg Raise needs a side view of supine subject; we use
      // standing-leg-lift as a proxy and flag low confidence.
      let peak = 0;
      for (const lms of samples) {
        const lSh = lms[11], lH = lms[23], lK = lms[25], rH = lms[24], rK = lms[26];
        if (!lSh || !lH || !lK || !rH || !rK) continue;
        const flexL = 180 - angleDeg(lSh, lH, lK);
        const flexR = 180 - angleDeg(lSh, rH, rK);
        if (Math.max(flexL, flexR) > peak) peak = Math.max(flexL, flexR);
      }
      if (peak < 30) return { score: 1, confidence: 0.3 };
      if (peak < 60) return { score: 2, confidence: 0.35 };
      return { score: 3, confidence: 0.35 };
    }
    case "trunkPushup": {
      // Body-line straightness via shoulder-hip-knee angle in pushup hold.
      let bestStraight = 0;
      for (const lms of samples) {
        const lSh = lms[11], lH = lms[23], lK = lms[25];
        if (!lSh || !lH || !lK) continue;
        const line = angleDeg(lSh, lH, lK);
        if (line > bestStraight) bestStraight = line;
      }
      if (bestStraight < 150) return { score: 1, confidence: 0.3 };
      if (bestStraight < 170) return { score: 2, confidence: 0.35 };
      return { score: 3, confidence: 0.35 };
    }
    case "rotaryStability": {
      // Quadruped opposite-limb extend; needs side view. Default conservative.
      let extended = 0;
      for (const lms of samples) {
        const lW = lms[15], lH = lms[23];
        if (!lW || !lH) continue;
        const span = Math.abs(lW.x - lH.x);
        if (span > extended) extended = span;
      }
      if (extended < 0.1) return { score: 1, confidence: 0.3 };
      if (extended < 0.25) return { score: 2, confidence: 0.35 };
      return { score: 3, confidence: 0.35 };
    }
  }
}

function FMSScreen({ existing, current, onSaved, onBack }: {
  existing?: ClinicalAssessment;
  current?: PathwayKey | null;
  onSaved: (rec: { pathway: PathwayKey; reason: string } | null) => void;
  onBack: () => void;
}) {
  const meta = ASSESSMENT_BY_TYPE.fms;
  const existingFms = existing?.resultJson as FmsResult | undefined;
  const [mode, setMode] = useState<"manual" | "ai_vision" | null>(null);
  const [scores, setScores] = useState<Record<FmsPattern, number>>(() => {
    const seed = {} as Record<FmsPattern, number>;
    FMS_PATTERNS.forEach((p) => { seed[p] = existingFms?.scores?.[p] ?? 2; });
    return seed;
  });
  const [pain, setPain] = useState<Record<FmsPattern, boolean>>(() => {
    const seed = {} as Record<FmsPattern, boolean>;
    FMS_PATTERNS.forEach((p) => { seed[p] = !!existingFms?.pain?.[p]; });
    return seed;
  });
  const [aiScores, setAiScores] = useState<Partial<Record<FmsPattern, number>>>({});
  const [aiConf, setAiConf] = useState<Record<FmsPattern, number>>(() => {
    const seed = {} as Record<FmsPattern, number>;
    FMS_PATTERNS.forEach((p) => { seed[p] = existingFms?.aiConfidence?.[p] ?? 0; });
    return seed;
  });
  const [notes, setNotes] = useState<string>(existingFms?.notes ?? "");
  const [aiDone, setAiDone] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const totalSteps = mode === "ai_vision" ? 3 : 2;
  const step = mode === null ? 1 : mode === "ai_vision" && !aiDone ? 2 : totalSteps;
  const total = useMemo(() => Object.values(scores).reduce((a, b) => a + b, 0), [scores]);

  const save = useSaveAssessment((resp) => {
    onSaved(recommendPathway({ fms: resp, current }));
  });
  const submit = () => {
    save.mutate({
      type: "fms",
      body: {
        resultJson: { scores, pain, total, notes, aiConfidence: aiConf },
        capturedVia: mode === "ai_vision" ? "ai_vision" : "manual",
        acceptedDisclaimerAt: new Date().toISOString(),
      },
    });
  };

  return (
    <div data-testid="screen-fms">
      <AssessmentHero meta={meta} step={step} totalSteps={totalSteps} mode={mode} onBack={onBack} />

      {existing && (
        <div style={{ padding: 16, paddingBottom: 0 }}>
          <HistoryPanel
            type="fms"
            color={meta.color}
            metricLabel="FMS composite score"
            metricSuffix=" / 21"
            current={existing}
            computeMetric={(rj) => fmsTotalFrom(rj as FmsResult)}
          />
        </div>
      )}

      {mode === null && (
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <Disclaimer />
          <AssessmentVoiceCueButton
            contextKeys={assessmentContextKeys("fms")}
            pageLabel="FMS"
          />
          <ModeChooser meta={meta} onChoose={setMode} />
        </div>
      )}

      {mode === "ai_vision" && !aiDone && (
        <AiVisionScan
          color={meta.color}
          instructions="Stand 6 feet from your phone in clear view. Move through each FMS pattern as the on-screen prompt advances — about 8 seconds per pattern. AI will estimate each score with a confidence; you can override every value before saving."
          scanSeconds={56}
          instructionSteps={FMS_PATTERN_DEFS.map((p) => `${p.label} — ${p.instruction}`)}
          cueContextKeys={assessmentContextKeys("fms")}
          voiceSettingsLabel="FMS"
          stepCueContextKeys={FMS_PATTERN_DEFS.map((p) => fmsContextKeys(p.id))}
          onComplete={(_, stepSamples) => {
            const nextScores = { ...scores };
            const nextConf = { ...aiConf };
            const aiSnapshot: Partial<Record<FmsPattern, number>> = {};
            FMS_PATTERN_DEFS.forEach((def, i) => {
              const seg = stepSamples[i] ?? [];
              const r = fmsAiFromSamples(def.id, seg);
              nextScores[def.id] = r.score;
              nextConf[def.id] = r.confidence;
              aiSnapshot[def.id] = r.score;
            });
            setScores(nextScores);
            setAiConf(nextConf);
            setAiScores(aiSnapshot);
            setAiDone(true);
          }}
        />
      )}

      {((mode === "ai_vision" && aiDone) || mode === "manual") && (() => {
        const totalRisk: { label: string; color: string; sub: string } =
          total >= 17 ? { label: "Excellent", color: C.emerald, sub: "Low injury risk — full progression cleared." }
          : total >= 14 ? { label: "Good", color: meta.color, sub: "Moderate movement quality — train normally with corrective drills." }
          : total >= 11 ? { label: "Fair", color: C.amber, sub: "Below norm — prioritize corrective work before adding load." }
          : { label: "Elevated risk", color: C.crimson, sub: "High injury risk — Rehab pathway recommended." };
        const anyZero = Object.values(scores).some((v) => v === 0);
        return (
        <div style={{ padding: 16, display: "grid", gap: 14, paddingBottom: 80 }}>
          {mode === "ai_vision" && (
            <AiResultHeader
              title="AI Movement Analysis"
              subtitle="All 7 patterns scored — accept the AI verdict or override any value below."
              onRetake={() => setAiDone(false)}
              onAcceptAll={submit}
              acceptDisabled={!accepted || save.isPending}
            />
          )}

          <Disclaimer accepted={accepted} onToggle={setAccepted} />

          {/* Big total card */}
          <div style={{
            position: "relative", overflow: "hidden",
            background: `linear-gradient(135deg, ${tint(totalRisk.color, 14)}, ${C.ink2})`,
            border: `1px solid ${tint(totalRisk.color, 28)}`,
            borderRadius: 16, padding: 18,
          }}>
            <div style={{
              position: "absolute", top: 0, left: 0, right: 0, height: 2,
              background: `linear-gradient(90deg, ${totalRisk.color}, transparent)`,
            }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
              <div>
                <div style={{ color: C.t4, fontSize: 10, fontWeight: 800, letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 6 }}>
                  FMS Total Score
                </div>
                <div style={{ color: totalRisk.color, fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase" }}>
                  {totalRisk.label}{anyZero ? " · 0-score flag" : ""}
                </div>
              </div>
              <div data-testid="text-fms-total" style={{
                fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                fontSize: 56, color: totalRisk.color, lineHeight: 0.85,
              }}>
                {total}<span style={{ color: C.t4, fontSize: 22 }}> / 21</span>
              </div>
            </div>
            <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, marginTop: 10 }}>
              {totalRisk.sub}
            </div>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            <Eyebrow>Score each pattern (0 = pain · 3 = perfect)</Eyebrow>

            {/* Universal scoring legend so athletes know what every
                number means before they tap one. Rendered once at the
                top of the per-pattern list rather than under every
                button row to keep the page scannable. */}
            <div
              data-testid="card-fms-legend"
              style={{
                background: C.ink2, border: `1px solid ${C.seam}`,
                borderRadius: 14, padding: 14, display: "grid", gap: 8,
              }}
            >
              <div style={{
                color: C.t4, fontSize: 10, fontWeight: 800,
                letterSpacing: 1.4, textTransform: "uppercase",
              }}>
                What the numbers mean
              </div>
              {FMS_SCORE_LEGEND.map((row) => {
                const col = row.score === 0 ? C.crimson : row.score === 3 ? C.emerald : meta.color;
                return (
                  <div
                    key={row.score}
                    data-testid={`row-fms-legend-${row.score}`}
                    style={{ display: "flex", alignItems: "flex-start", gap: 10 }}
                  >
                    <div style={{
                      flex: "0 0 28px", height: 28, borderRadius: 8,
                      background: tint(col, 14), color: col,
                      border: `1px solid ${tint(col, 32)}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontWeight: 800, fontSize: 14,
                    }}>{row.score}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: C.t1, fontSize: 12, fontWeight: 700 }}>
                        {row.word} <span style={{ color: C.t4, fontWeight: 500 }}>· {row.tagline}</span>
                      </div>
                      <div style={{ color: C.t3, fontSize: 11, lineHeight: 1.4, marginTop: 2 }}>
                        {row.detail}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div style={{
                marginTop: 4, padding: "8px 10px",
                background: tint(C.crimson, 8),
                borderLeft: `2px solid ${C.crimson}`, borderRadius: 4,
                color: C.t3, fontSize: 11, lineHeight: 1.4,
              }}>
                Any pain during a movement = score 0 <em>and</em> tap the Pain
                badge so your coach sees the flag, even if you completed the rep.
              </div>
            </div>

            {FMS_PATTERN_DEFS.map((def) => {
              const p = def.id;
              const conf = aiConf[p] ?? 0;
              const currentScore = scores[p];
              // Per-pattern criteria string for the currently-selected
              // score so the athlete sees "this is what a 2 looks like
              // for the Deep Squat" right under the buttons.
              const criteriaText =
                currentScore === 3 ? def.perfect :
                currentScore === 2 ? def.compensated :
                currentScore === 1 ? def.cannot :
                currentScore === 0 ? "Pain reported during the movement — coach will follow up." :
                null;
              const criteriaCol =
                currentScore === 3 ? C.emerald :
                currentScore === 0 ? C.crimson :
                meta.color;
              return (
              <div
                key={p}
                data-testid={`row-fms-${p}`}
                style={{
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderRadius: 14, padding: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8 }}>
                  <span style={{ color: C.t1, fontSize: 13, fontWeight: 700, flex: 1 }}>{def.label}</span>
                  {mode === "ai_vision" && aiScores[p] !== undefined && aiScores[p] !== scores[p] && (
                    <span data-testid={`marker-fms-override-${p}`} style={{
                      fontSize: 8, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
                      color: C.amber, background: tint(C.amber, 16),
                      border: `1px solid ${tint(C.amber, 30)}`,
                      borderRadius: 6, padding: "2px 6px",
                    }}>Override · AI {aiScores[p]}</span>
                  )}
                  <button
                    type="button"
                    data-testid={`toggle-fms-pain-${p}`}
                    onClick={() => setPain({ ...pain, [p]: !pain[p] })}
                    style={{
                      fontSize: 9, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
                      color: pain[p] ? C.crimson : C.t4,
                      background: pain[p] ? tint(C.crimson, 14) : C.ink3,
                      border: `1px solid ${pain[p] ? C.crimson : C.seam}`,
                      borderRadius: 20, padding: "3px 10px", cursor: "pointer",
                    }}
                  >Pain {pain[p] ? "✓" : ""}</button>
                </div>

                {/* How-to-perform cue — already had the prose above the
                    button, surface it inline so manual-mode athletes
                    don't have to scroll back up to remember the setup. */}
                <div
                  data-testid={`text-fms-instruction-${p}`}
                  style={{
                    color: C.t3, fontSize: 11, lineHeight: 1.45, marginBottom: 10,
                  }}
                >
                  {def.instruction}.
                </div>

                <div style={{ display: "flex", gap: 6 }}>
                  {[0, 1, 2, 3].map((s) => {
                    const active = scores[p] === s;
                    const col = s === 0 ? C.crimson : s === 3 ? C.emerald : meta.color;
                    const word = FMS_SCORE_LEGEND.find((r) => r.score === s)?.short ?? "";
                    return (
                      <button
                        key={s}
                        type="button"
                        data-testid={`button-fms-${p}-${s}`}
                        onClick={() => setScores({ ...scores, [p]: s })}
                        style={{
                          flex: 1, padding: "8px 0 6px",
                          background: active ? col : "transparent",
                          color: active ? "#000" : C.t2,
                          border: `1px solid ${active ? col : C.seam}`,
                          borderRadius: 10, cursor: "pointer",
                          display: "flex", flexDirection: "column",
                          alignItems: "center", gap: 1,
                        }}
                      >
                        <span style={{ fontSize: 16, fontWeight: 800, lineHeight: 1 }}>{s}</span>
                        <span style={{
                          fontSize: 9, fontWeight: 700, letterSpacing: 0.6,
                          textTransform: "uppercase",
                          color: active ? "#000" : C.t4,
                        }}>{word}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Show what the currently-selected score actually
                    means for THIS movement. Updates live as the
                    athlete taps a different button. */}
                {criteriaText && (
                  <div
                    data-testid={`text-fms-criteria-${p}`}
                    style={{
                      marginTop: 10, padding: "8px 10px",
                      background: tint(criteriaCol, 8),
                      borderLeft: `2px solid ${criteriaCol}`, borderRadius: 4,
                      color: C.t2, fontSize: 11, lineHeight: 1.45,
                    }}
                  >
                    <span style={{
                      color: criteriaCol, fontWeight: 800, letterSpacing: 0.8,
                      textTransform: "uppercase", fontSize: 9, marginRight: 6,
                    }}>
                      {currentScore} · {FMS_SCORE_LEGEND.find((r) => r.score === currentScore)?.word}
                    </span>
                    {criteriaText}
                  </div>
                )}

                {mode === "ai_vision" && conf > 0 && (
                  <>
                    <div data-testid={`bar-fms-confidence-${p}`} style={{ marginTop: 10 }}>
                      <div style={{
                        display: "flex", justifyContent: "space-between",
                        fontSize: 9, fontWeight: 700, letterSpacing: 1.4, color: C.t4,
                        textTransform: "uppercase", marginBottom: 3,
                      }}>
                        <span>AI confidence</span>
                        <span style={{ color: conf >= 0.7 ? C.emerald : conf >= 0.4 ? C.amber : C.crimson }}>
                          {Math.round(conf * 100)}%
                        </span>
                      </div>
                      <div style={{ height: 4, background: C.ink3, borderRadius: 2, overflow: "hidden" }}>
                        <div style={{
                          width: `${conf * 100}%`, height: "100%",
                          background: conf >= 0.7 ? C.emerald : conf >= 0.4 ? C.amber : C.crimson,
                        }} />
                      </div>
                    </div>
                    <div style={{
                      marginTop: 8, padding: "6px 10px",
                      background: tint(C.sapphire, 8),
                      borderLeft: `2px solid ${C.sapphire}`, borderRadius: 4,
                      color: C.sapphire, fontSize: 11, fontStyle: "italic", lineHeight: 1.4,
                    }}>
                      AI: scored {aiScores[p] ?? scores[p]}/3 from on-device pose analysis — adjust if you observed differently.
                    </div>
                  </>
                )}
              </div>
            );})}
          </div>

          <div>
            <Eyebrow style={{ marginBottom: 8 }}>Observations (optional)</Eyebrow>
            <textarea
              data-testid="input-fms-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              style={{
                width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
                padding: 12, fontSize: 13, fontFamily: "inherit", resize: "vertical",
              }}
            />
          </div>

          <SaveBtn
            color={meta.color}
            label="Save FMS"
            onClick={submit}
            disabled={!accepted}
            pending={save.isPending}
          />
        </div>
        );
      })()}
    </div>
  );
}


const YB_DIRS = [
  { id: "anterior", label: "Anterior" },
  { id: "posteromedial", label: "Posteromedial" },
  { id: "posterolateral", label: "Posterolateral" },
] as const;
type YbDirId = typeof YB_DIRS[number]["id"];
type YbSide = "left" | "right";

const YB_SCAN_STEPS: { side: YbSide; dir: YbDirId; label: string; instruction: string }[] = [
  { side: "left", dir: "anterior", label: "Left · Anterior", instruction: "Stand on LEFT leg. Reach RIGHT foot forward as far as you can." },
  { side: "left", dir: "posteromedial", label: "Left · Posteromedial", instruction: "Stand on LEFT leg. Reach RIGHT foot back-and-inward, behind support leg." },
  { side: "left", dir: "posterolateral", label: "Left · Posterolateral", instruction: "Stand on LEFT leg. Reach RIGHT foot back-and-outward, behind support leg." },
  { side: "right", dir: "anterior", label: "Right · Anterior", instruction: "Stand on RIGHT leg. Reach LEFT foot forward as far as you can." },
  { side: "right", dir: "posteromedial", label: "Right · Posteromedial", instruction: "Stand on RIGHT leg. Reach LEFT foot back-and-inward, behind support leg." },
  { side: "right", dir: "posterolateral", label: "Right · Posterolateral", instruction: "Stand on RIGHT leg. Reach LEFT foot back-and-outward, behind support leg." },
];

interface YbAiReach { cm: number; confidence: number }

function ybReachFromSamples(
  side: YbSide,
  dir: YbDirId,
  samples: Landmarks33[],
  limbLengthCm: number,
): YbAiReach {
  if (samples.length < 4 || limbLengthCm <= 0) return { cm: 0, confidence: 0.1 };
  // Scale: the median shoulder→hip vertical span is ~0.3 of normalized image
  // height; we instead use the median hip→ankle span on the SUPPORT leg as
  // body-frame anchor and treat that as = limbLengthCm.
  const supportHipIdx = side === "left" ? 23 : 24;
  const supportAnkIdx = side === "left" ? 27 : 28;
  const reachAnkIdx = side === "left" ? 28 : 27;
  let scaleSum = 0; let scaleN = 0;
  let peakDisp = 0; let visibleCount = 0;
  for (const lms of samples) {
    const sH = lms[supportHipIdx], sA = lms[supportAnkIdx], rA = lms[reachAnkIdx];
    if (!sH || !sA || !rA) continue;
    const supportSpan = Math.hypot(sH.x - sA.x, sH.y - sA.y);
    if (supportSpan > 0.05) { scaleSum += supportSpan; scaleN += 1; }
    visibleCount += 1;
    let disp = 0;
    if (dir === "anterior") {
      // forward reach: vertical Y difference (reaching foot below support hip)
      disp = Math.max(0, rA.y - sH.y);
    } else if (dir === "posteromedial") {
      // backward + inward
      const back = Math.max(0, rA.y - sH.y);
      const medial = side === "left" ? Math.max(0, rA.x - sH.x) : Math.max(0, sH.x - rA.x);
      disp = Math.hypot(back, medial);
    } else {
      // posterolateral: back + outward
      const back = Math.max(0, rA.y - sH.y);
      const lateral = side === "left" ? Math.max(0, sH.x - rA.x) : Math.max(0, rA.x - sH.x);
      disp = Math.hypot(back, lateral);
    }
    if (disp > peakDisp) peakDisp = disp;
  }
  if (scaleN === 0 || visibleCount === 0) return { cm: 0, confidence: 0.1 };
  const scale = scaleSum / scaleN; // normalized units = limbLengthCm
  const cm = Math.round((peakDisp / scale) * limbLengthCm);
  const conf = Math.min(0.7, Math.max(0.25, visibleCount / samples.length * 0.7));
  return { cm: Math.max(0, Math.min(limbLengthCm * 1.4, cm)), confidence: conf };
}

function YBalanceScreen({ existing, current, onSaved, onBack }: {
  existing?: ClinicalAssessment;
  current?: PathwayKey | null;
  onSaved: (rec: { pathway: PathwayKey; reason: string } | null) => void;
  onBack: () => void;
}) {
  const meta = ASSESSMENT_BY_TYPE.y_balance;
  const existingY = existing?.resultJson as YBalanceResult | undefined;
  const [mode, setMode] = useState<"manual" | "ai_vision" | null>(null);
  const [limb, setLimb] = useState<string>(
    existingY?.limbLengthCm != null ? String(existingY.limbLengthCm) : "",
  );
  const [left, setLeft] = useState<Record<string, string>>(() => ({
    anterior: existingY?.left?.anterior != null ? String(existingY.left.anterior) : "",
    posteromedial: existingY?.left?.posteromedial != null ? String(existingY.left.posteromedial) : "",
    posterolateral: existingY?.left?.posterolateral != null ? String(existingY.left.posterolateral) : "",
  }));
  const [right, setRight] = useState<Record<string, string>>(() => ({
    anterior: existingY?.right?.anterior != null ? String(existingY.right.anterior) : "",
    posteromedial: existingY?.right?.posteromedial != null ? String(existingY.right.posteromedial) : "",
    posterolateral: existingY?.right?.posterolateral != null ? String(existingY.right.posterolateral) : "",
  }));
  const [accepted, setAccepted] = useState(false);
  const [aiConfL, setAiConfL] = useState<Record<YbDirId, number>>({ anterior: 0, posteromedial: 0, posterolateral: 0 });
  const [aiConfR, setAiConfR] = useState<Record<YbDirId, number>>({ anterior: 0, posteromedial: 0, posterolateral: 0 });
  const [aiDone, setAiDone] = useState(false);

  const totalSteps = mode === "ai_vision" ? 2 : 2;
  const step = mode === null ? 1 : 2;

  const composite = (vals: Record<string, string>, lengthStr: string) => {
    const a = parseFloat(vals.anterior), b = parseFloat(vals.posteromedial), c = parseFloat(vals.posterolateral);
    const len = parseFloat(lengthStr);
    if (!isFinite(a) || !isFinite(b) || !isFinite(c) || !isFinite(len) || len <= 0) return null;
    return Math.round(((a + b + c) / (3 * len)) * 100);
  };
  const compL = composite(left, limb);
  const compR = composite(right, limb);
  const asymmetry = (() => {
    const max = (a: string, b: string) => {
      const x = parseFloat(a), y = parseFloat(b);
      if (!isFinite(x) || !isFinite(y)) return null;
      return Math.abs(x - y);
    };
    const a = max(left.anterior, right.anterior);
    const m = max(left.posteromedial, right.posteromedial);
    const lat = max(left.posterolateral, right.posterolateral);
    const arr = [a, m, lat].filter((x): x is number => x !== null);
    return arr.length ? Math.max(...arr) : null;
  })();

  const save = useSaveAssessment((resp) => {
    onSaved(recommendPathway({ yBalance: resp, current }));
  });

  const tagsFor = () => {
    const tags: string[] = [];
    if (compL !== null && compL < 94) tags.push("stability-deficit-left");
    if (compR !== null && compR < 94) tags.push("stability-deficit-right");
    if (asymmetry !== null && asymmetry > 4) tags.push("y-balance-asymmetry");
    return tags;
  };

  const submit = () => {
    const numOrEmpty = (s: string) => s === "" ? "" : Number(s);
    save.mutate({
      type: "y_balance",
      body: {
        resultJson: {
          limbLengthCm: numOrEmpty(limb),
          left: Object.fromEntries(YB_DIRS.map((d) => [d.id, numOrEmpty(left[d.id])])),
          right: Object.fromEntries(YB_DIRS.map((d) => [d.id, numOrEmpty(right[d.id])])),
          composite: { left: compL ?? 0, right: compR ?? 0 },
          asymmetryCm: asymmetry,
        },
        contraindications: tagsFor(),
        capturedVia: mode === "ai_vision" ? "ai_vision" : "manual",
        acceptedDisclaimerAt: new Date().toISOString(),
      },
    });
  };

  return (
    <div data-testid="screen-y_balance">
      <AssessmentHero meta={meta} step={step} totalSteps={totalSteps} mode={mode} onBack={onBack} />

      {existing && (
        <div style={{ padding: 16, paddingBottom: 0 }}>
          <HistoryPanel
            type="y_balance"
            color={meta.color}
            metricLabel="Y-Balance composite (avg L/R)"
            metricSuffix="%"
            current={existing}
            computeMetric={(rj) => yBalanceAvgFrom(rj as YBalanceResult)}
          />
        </div>
      )}

      {mode === null && (
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <Disclaimer />
          <AssessmentVoiceCueButton
            contextKeys={assessmentContextKeys("y_balance")}
            pageLabel="Y-Balance"
          />
          <ModeChooser meta={meta} onChoose={setMode} />
        </div>
      )}

      {mode === "ai_vision" && !aiDone && (
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <div>
            <Eyebrow style={{ marginBottom: 8 }}>Limb length (cm) — required for AI cm conversion</Eyebrow>
            <input
              data-testid="input-yb-limb-prescan"
              type="number" inputMode="decimal"
              value={limb}
              onChange={(e) => setLimb(e.target.value)}
              placeholder="e.g. 90"
              style={{
                width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
                borderRadius: 12,
                padding: 12, fontSize: 14, fontFamily: "'Rajdhani',sans-serif",
              }}
            />
            {(() => {
              const lenCm = parseFloat(limb);
              if (!isFinite(lenCm) || lenCm <= 0) {
                return <div style={{ color: C.amber, fontSize: 11, marginTop: 6 }}>Enter your limb length above to enable AI cm conversion. You can still scan and enter values manually after.</div>;
              }
              return null;
            })()}
          </div>
          <button
            type="button"
            data-testid="button-yb-ai-skip"
            onClick={() => setAiDone(true)}
            style={{
              alignSelf: "flex-end",
              background: "transparent", border: `1px solid ${C.seam}`, borderRadius: 8,
              color: C.t3, padding: "6px 12px", fontSize: 10, fontWeight: 800, letterSpacing: 1,
              textTransform: "uppercase", cursor: "pointer",
            }}
          >Skip scan → enter manually</button>
          <AiVisionScan
            color={meta.color}
            instructions={`Stand 6 feet from your phone. Reach in each of the 6 directions as the on-screen prompt advances — about 8 seconds each. AI will estimate cm reach per direction; refine values below.`}
            scanSeconds={48}
            instructionSteps={YB_SCAN_STEPS.map((s) => `${s.label} — ${s.instruction}`)}
            cueContextKeys={assessmentContextKeys("y_balance")}
            voiceSettingsLabel="Y-Balance"
            stepCueContextKeys={YB_SCAN_STEPS.map(() => assessmentContextKeys("y_balance"))}
            stepCueTriggers={YB_SCAN_STEPS.map((_, i) => `step:${i}`)}
            onComplete={(_, stepSamples) => {
              const lenCm = parseFloat(limb);
              if (isFinite(lenCm) && lenCm > 0) {
                const nextLeft = { ...left };
                const nextRight = { ...right };
                const nextConfL = { ...aiConfL };
                const nextConfR = { ...aiConfR };
                YB_SCAN_STEPS.forEach((stp, i) => {
                  const seg = stepSamples[i] ?? [];
                  const r = ybReachFromSamples(stp.side, stp.dir, seg, lenCm);
                  if (stp.side === "left") {
                    nextLeft[stp.dir] = String(r.cm);
                    nextConfL[stp.dir] = r.confidence;
                  } else {
                    nextRight[stp.dir] = String(r.cm);
                    nextConfR[stp.dir] = r.confidence;
                  }
                });
                setLeft(nextLeft);
                setRight(nextRight);
                setAiConfL(nextConfL);
                setAiConfR(nextConfR);
              }
              // Always advance so the user is never stuck — they can fill cm
              // manually if limb length was missing or AI extraction failed.
              setAiDone(true);
            }}
          />
        </div>
      )}

      {((mode === "ai_vision" && aiDone) || mode === "manual") && (
        <div style={{ padding: 16, display: "grid", gap: 14, paddingBottom: 80 }}>
          {mode === "ai_vision" && (
            <AiResultHeader
              title="AI Reach Analysis"
              subtitle="6 directional reaches captured for both limbs — refine cm values below or accept the AI verdict."
              onRetake={() => setAiDone(false)}
              onAcceptAll={submit}
              acceptDisabled={!accepted || save.isPending}
            />
          )}

          <Disclaimer accepted={accepted} onToggle={setAccepted} />

          <div>
            <Eyebrow style={{ marginBottom: 8 }}>Limb length (cm) — ASIS to medial malleolus</Eyebrow>
            <input
              data-testid="input-yb-limb"
              type="number" inputMode="decimal"
              value={limb}
              onChange={(e) => setLimb(e.target.value)}
              placeholder="e.g. 90"
              style={{
                width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
                borderRadius: 12,
                padding: 12, fontSize: 14, fontFamily: "'Rajdhani',sans-serif",
              }}
            />
          </div>

          <div data-testid="grid-yb-limbs" style={{
            display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10,
          }}>
            {(["left", "right"] as const).map((side) => {
              const vals = side === "left" ? left : right;
              const setter = side === "left" ? setLeft : setRight;
              const comp = side === "left" ? compL : compR;
              const compColor = comp == null ? C.t4 : comp >= 94 ? C.emerald : comp >= 89 ? C.amber : C.crimson;
              return (
                <div key={side} data-testid={`card-yb-limb-${side}`} style={{
                  position: "relative", overflow: "hidden",
                  background: `linear-gradient(180deg, ${tint(meta.color, 8)}, ${C.ink2})`,
                  border: `1px solid ${tint(meta.color, 22)}`, borderRadius: 16, padding: 14,
                  display: "grid", gap: 10,
                }}>
                  <div style={{
                    position: "absolute", top: 0, left: 0, right: 0, height: 3,
                    background: `linear-gradient(90deg, ${meta.color}, transparent)`,
                  }} />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                    <Eyebrow color={meta.color}>{side === "left" ? "L Limb" : "R Limb"}</Eyebrow>
                    <div data-testid={`text-yb-composite-${side}`} style={{
                      fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                      fontSize: 32, color: compColor, lineHeight: 0.9,
                    }}>
                      {comp ?? "—"}<span style={{ fontSize: 10, color: C.t4, marginLeft: 4, letterSpacing: 1 }}>COMP</span>
                    </div>
                  </div>
                  <div style={{ display: "grid", gap: 10 }}>
                    {YB_DIRS.map((d) => {
                      const conf = (side === "left" ? aiConfL : aiConfR)[d.id];
                      const v = parseFloat(vals[d.id]);
                      const lenCm = parseFloat(limb);
                      const pct = isFinite(v) && isFinite(lenCm) && lenCm > 0
                        ? Math.min(140, (v / lenCm) * 100)
                        : 0;
                      return (
                        <div key={d.id} style={{ display: "grid", gap: 4 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <label style={{ flex: 1, color: C.t2, fontSize: 11, fontWeight: 700 }}>{d.label.split("·")[0].trim()}</label>
                            <input
                              data-testid={`input-yb-${side}-${d.id}`}
                              type="number" inputMode="decimal"
                              value={vals[d.id]}
                              onChange={(e) => setter({ ...vals, [d.id]: e.target.value })}
                              placeholder="cm"
                              style={{
                                width: 64, background: C.ink3, border: `1px solid ${C.seam}`, color: C.t1,
                                borderRadius: 8,
                                padding: "6px 8px", fontSize: 13, textAlign: "right",
                                fontFamily: "'Rajdhani',sans-serif",
                              }}
                            />
                          </div>
                          <div data-testid={`bar-yb-direction-${side}-${d.id}`} style={{
                            height: 6, background: C.ink3, borderRadius: 4, overflow: "hidden",
                          }}>
                            <div style={{
                              width: `${pct}%`, height: "100%",
                              background: `linear-gradient(90deg, ${meta.color}, ${tint(meta.color, 60)})`,
                              transition: "width 200ms ease",
                            }} />
                          </div>
                          {mode === "ai_vision" && conf > 0 && (
                            <div data-testid={`bar-yb-confidence-${side}-${d.id}`} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: 1, color: C.t4, textTransform: "uppercase" }}>AI</span>
                              <div style={{ flex: 1, height: 2, background: C.ink3 }}>
                                <div style={{ width: `${conf * 100}%`, height: "100%", background: C.sapphire }} />
                              </div>
                              <span style={{ fontSize: 8, fontWeight: 800, color: C.t3, minWidth: 22, textAlign: "right" }}>
                                {Math.round(conf * 100)}%
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {asymmetry !== null && (
            <div
              data-testid="text-yb-asymmetry"
              style={{
                background: asymmetry > 4 ? tint(C.crimson, 14) : tint(C.emerald, 10),
                border: `1px solid ${asymmetry > 4 ? tint(C.crimson, 30) : tint(C.emerald, 24)}`,
                borderRadius: 14, padding: 14,
                display: "flex", justifyContent: "space-between", alignItems: "center",
              }}
            >
              <div>
                <Eyebrow color={asymmetry > 4 ? C.crimson : C.emerald}>Anterior Asymmetry</Eyebrow>
                <div style={{ color: C.t3, fontSize: 11, marginTop: 4 }}>
                  {asymmetry > 4 ? "Above 4 cm threshold — corrective work recommended." : "Within 4 cm threshold — bilateral balance is acceptable."}
                </div>
              </div>
              <div style={{
                color: asymmetry > 4 ? C.crimson : C.emerald,
                fontFamily: "'Bebas Neue','Rajdhani',sans-serif", fontSize: 32, lineHeight: 1,
              }}>{asymmetry.toFixed(1)}<span style={{ fontSize: 11, color: C.t4, marginLeft: 4 }}>CM</span></div>
            </div>
          )}

          <SaveBtn
            color={meta.color}
            label="Save Y-Balance"
            onClick={submit}
            disabled={!accepted}
            pending={save.isPending}
          />
        </div>
      )}
    </div>
  );
}


const ROM_JOINTS: { id: string; label: string; norm: number }[] = [
  { id: "shoulderFlexL", label: "Shoulder flexion · Left", norm: 180 },
  { id: "shoulderFlexR", label: "Shoulder flexion · Right", norm: 180 },
  { id: "hipFlexL", label: "Hip flexion · Left", norm: 120 },
  { id: "hipFlexR", label: "Hip flexion · Right", norm: 120 },
  { id: "ankleDorsiL", label: "Ankle dorsiflexion · Left", norm: 20 },
  { id: "ankleDorsiR", label: "Ankle dorsiflexion · Right", norm: 20 },
  { id: "thoracicRotL", label: "Thoracic rotation · Left", norm: 45 },
  { id: "thoracicRotR", label: "Thoracic rotation · Right", norm: 45 },
];

function ROMScreen({ existing, current, onSaved, onBack }: {
  existing?: ClinicalAssessment;
  current?: PathwayKey | null;
  onSaved: (rec: { pathway: PathwayKey; reason: string } | null) => void;
  onBack: () => void;
}) {
  const meta = ASSESSMENT_BY_TYPE.rom;
  const existingRom = existing?.resultJson as RomResult | undefined;
  const [mode, setMode] = useState<"manual" | "ai_vision" | null>(null);
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const seed: Record<string, string> = {};
    ROM_JOINTS.forEach((j) => {
      const v = existingRom?.values?.[j.id];
      seed[j.id] = typeof v === "number" ? String(v) : "";
    });
    return seed;
  });
  const [accepted, setAccepted] = useState(false);
  const [aiDone, setAiDone] = useState(false);
  const totalSteps = mode === "ai_vision" ? 2 : 2;
  const step = mode === null ? 1 : 2;

  const save = useSaveAssessment((resp) => onSaved(recommendPathway({ rom: resp, current })));

  const submit = () => {
    const numOrEmpty = (s: string): number | "" => s === "" ? "" : Number(s);
    const numericValues: Record<string, number | ""> = {};
    ROM_JOINTS.forEach((j) => { numericValues[j.id] = numOrEmpty(vals[j.id]); });
    const tags: string[] = [];
    ROM_JOINTS.forEach((j) => {
      const v = numericValues[j.id];
      if (typeof v === "number" && v < j.norm * 0.7) {
        tags.push(`rom-deficit-${j.id}`);
      }
    });
    save.mutate({
      type: "rom",
      body: {
        resultJson: { values: numericValues },
        contraindications: tags,
        capturedVia: mode === "ai_vision" ? "ai_vision" : "manual",
        acceptedDisclaimerAt: new Date().toISOString(),
      },
    });
  };

  return (
    <div data-testid="screen-rom">
      <AssessmentHero meta={meta} step={step} totalSteps={totalSteps} mode={mode} onBack={onBack} />

      {existing && (
        <div style={{ padding: 16, paddingBottom: 0 }}>
          <HistoryPanel
            type="rom"
            color={meta.color}
            metricLabel="ROM average vs norm"
            metricSuffix="%"
            current={existing}
            computeMetric={(rj) => romAvgPctFrom(rj as RomResult)}
          />
        </div>
      )}

      {mode === null && (
        <div style={{ padding: 16, display: "grid", gap: 12 }}>
          <Disclaimer />
          <AssessmentVoiceCueButton
            contextKeys={assessmentContextKeys("rom")}
            pageLabel="Range of Motion"
          />
          <ModeChooser meta={meta} onChoose={setMode} />
        </div>
      )}

      {mode === "ai_vision" && !aiDone && (
        <AiVisionScan
          color={meta.color}
          instructions="Stand side-on. Slowly raise both arms overhead, then bring left knee to chest, then right knee. AI will estimate joint angles — refine in degrees below."
          scanSeconds={10}
          cueContextKeys={assessmentContextKeys("rom")}
          voiceSettingsLabel="ROM"
          onComplete={(samples) => {
            const avg = averagePose(samples);
            if (avg) {
              // Conservative estimates (best-observed) so values look plausible.
              const next = { ...vals };
              const setIfMore = (key: string, v: number) => {
                const cur = parseFloat(next[key]);
                if (!isFinite(cur) || v > cur) next[key] = String(Math.round(v));
              };
              for (const s of samples) {
                const lShoulder = s[11], rShoulder = s[12], lElbow = s[13], rElbow = s[14], lHip = s[23], rHip = s[24], lKnee = s[25], rKnee = s[26], lAnkle = s[27], rAnkle = s[28];
                if (lShoulder && lElbow && lHip) setIfMore("shoulderFlexL", angleDeg(lHip, lShoulder, lElbow));
                if (rShoulder && rElbow && rHip) setIfMore("shoulderFlexR", angleDeg(rHip, rShoulder, rElbow));
                if (lShoulder && lHip && lKnee) setIfMore("hipFlexL", 180 - angleDeg(lShoulder, lHip, lKnee));
                if (rShoulder && rHip && rKnee) setIfMore("hipFlexR", 180 - angleDeg(rShoulder, rHip, rKnee));
                if (lKnee && lAnkle) setIfMore("ankleDorsiL", Math.max(0, 25 - Math.abs(lKnee.x - lAnkle.x) * 100));
                if (rKnee && rAnkle) setIfMore("ankleDorsiR", Math.max(0, 25 - Math.abs(rKnee.x - rAnkle.x) * 100));
              }
              setVals(next);
            }
            // Always advance so a low-confidence capture doesn't trap the user;
            // they can fill any blank degrees in the editor below.
            setAiDone(true);
          }}
        />
      )}

      {((mode === "ai_vision" && aiDone) || mode === "manual") && (
        <div style={{ padding: 16, display: "grid", gap: 14, paddingBottom: 80 }}>
          {mode === "ai_vision" && (
            <AiResultHeader
              title="AI Goniometry"
              subtitle="Joint angles estimated from your scan — refine degrees below or accept the AI verdict."
              onRetake={() => setAiDone(false)}
              onAcceptAll={submit}
              acceptDisabled={!accepted || save.isPending}
            />
          )}

          <Disclaimer accepted={accepted} onToggle={setAccepted} />
          <div style={{ display: "grid", gap: 10 }}>
            <Eyebrow>Bilateral joint range (degrees)</Eyebrow>
            {(() => {
              const pairs: { name: string; left: typeof ROM_JOINTS[number]; right: typeof ROM_JOINTS[number] }[] = [];
              for (let i = 0; i < ROM_JOINTS.length; i += 2) {
                const a = ROM_JOINTS[i], b = ROM_JOINTS[i + 1];
                if (!a || !b) continue;
                const baseName = a.label.split("·")[0].trim();
                pairs.push({ name: baseName, left: a, right: b });
              }
              const renderJoint = (j: typeof ROM_JOINTS[number], side: "L" | "R") => {
                const v = parseFloat(vals[j.id]);
                const ratio = isFinite(v) ? v / j.norm : null;
                const col = ratio === null ? C.t4 : ratio >= 0.85 ? C.emerald : ratio >= 0.7 ? C.amber : C.crimson;
                const pct = ratio === null ? 0 : Math.min(100, Math.max(0, ratio * 100));
                return (
                  <div data-testid={`card-rom-side-${j.id}`} style={{
                    background: C.ink3, border: `1px solid ${C.seam}`,
                    borderTop: `2px solid ${col}`, borderRadius: 10, padding: 10,
                    display: "grid", gap: 6,
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{
                        fontSize: 9, fontWeight: 800, letterSpacing: 1.4, color: C.t4, textTransform: "uppercase",
                      }}>{side}</span>
                      <span style={{ fontSize: 9, color: C.t4 }}>norm {j.norm}°</span>
                    </div>
                    <input
                      data-testid={`input-rom-${j.id}`}
                      type="number" inputMode="decimal"
                      value={vals[j.id]}
                      onChange={(e) => setVals({ ...vals, [j.id]: e.target.value })}
                      placeholder="°"
                      style={{
                        width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
                        borderRadius: 8,
                        padding: "8px 10px", fontSize: 18, textAlign: "right", fontWeight: 800,
                        fontFamily: "'Rajdhani',sans-serif",
                      }}
                    />
                    <div data-testid={`bar-rom-band-${j.id}`} style={{
                      position: "relative", height: 4, background: `linear-gradient(90deg, ${tint(C.crimson,18)} 0%, ${tint(C.crimson,18)} 70%, ${tint(C.amber,18)} 70%, ${tint(C.amber,18)} 85%, ${tint(C.emerald,18)} 85%, ${tint(C.emerald,18)} 100%)`,
                      borderRadius: 2, overflow: "hidden",
                    }}>
                      <div style={{
                        position: "absolute", top: -2, bottom: -2, left: `calc(${pct}% - 1px)`,
                        width: 2, background: col,
                      }} />
                    </div>
                  </div>
                );
              };
              return pairs.map((p) => (
                <div key={p.name} data-testid={`card-rom-pair-${p.name.replace(/\s+/g, "-").toLowerCase()}`} style={{
                  background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 14, padding: 12,
                  display: "grid", gap: 10,
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ color: C.t1, fontSize: 13, fontWeight: 800 }}>{p.name}</div>
                    {(() => {
                      const lv = parseFloat(vals[p.left.id]);
                      const rv = parseFloat(vals[p.right.id]);
                      if (!isFinite(lv) || !isFinite(rv)) return null;
                      const diff = Math.abs(lv - rv);
                      const asym = (diff / Math.max(lv, rv)) > 0.1;
                      return (
                        <span data-testid={`text-rom-asym-${p.name.replace(/\s+/g, "-").toLowerCase()}`} style={{
                          fontSize: 9, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
                          color: asym ? C.crimson : C.emerald,
                          background: asym ? tint(C.crimson, 18) : tint(C.emerald, 14),
                          border: `1px solid ${asym ? tint(C.crimson, 30) : tint(C.emerald, 24)}`,
                          padding: "2px 6px", borderRadius: 6,
                        }}>{asym ? `Δ ${Math.round(diff)}°` : "Symmetric"}</span>
                      );
                    })()}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {renderJoint(p.left, "L")}
                    {renderJoint(p.right, "R")}
                  </div>
                </div>
              ));
            })()}
          </div>
          <SaveBtn
            color={meta.color}
            label="Save ROM"
            onClick={submit}
            disabled={!accepted}
            pending={save.isPending}
          />
        </div>
      )}
    </div>
  );
}

const ADAPTIVE_OPTIONS = [
  { id: "none", label: "None / not applicable" },
  { id: "mobility_lower", label: "Mobility — lower body" },
  { id: "mobility_upper", label: "Mobility — upper body" },
  { id: "wheelchair", label: "Wheelchair user" },
  { id: "amputee", label: "Limb difference / amputee" },
  { id: "vision", label: "Vision" },
  { id: "hearing", label: "Hearing" },
  { id: "neurological", label: "Neurological" },
  { id: "other", label: "Other" },
] as const;

function AdaptiveScreen({ existing, current, onSaved, onBack }: {
  existing?: ClinicalAssessment;
  current?: PathwayKey | null;
  onSaved: (rec: { pathway: PathwayKey; reason: string } | null) => void;
  onBack: () => void;
}) {
  const meta = ASSESSMENT_BY_TYPE.adaptive;
  const existingAdaptive = existing?.resultJson as AdaptiveResult | undefined;
  const [classification, setClassification] = useState<string>(existingAdaptive?.classification ?? "none");
  const [accommodations, setAccommodations] = useState<string>(existingAdaptive?.accommodations ?? "");
  const [equipment, setEquipment] = useState<string>(existingAdaptive?.equipment ?? "");
  const [contraindications, setContraindications] = useState<string>(existingAdaptive?.contraindications ?? "");
  const [accepted, setAccepted] = useState(false);

  const save = useSaveAssessment((resp) => onSaved(recommendPathway({ adaptive: resp, current })));

  const submit = () => {
    const tags: string[] = [];
    if (classification !== "none") tags.push(`adaptive-${classification}`);
    save.mutate({
      type: "adaptive",
      body: {
        resultJson: { classification, accommodations, equipment, contraindications },
        contraindications: tags,
        capturedVia: "manual",
        acceptedDisclaimerAt: new Date().toISOString(),
      },
    });
  };

  return (
    <div data-testid="screen-adaptive">
      <AssessmentHero meta={meta} step={1} totalSteps={2} mode="manual" onBack={onBack} />
      <div style={{ padding: 16, display: "grid", gap: 14, paddingBottom: 80 }}>
        <Disclaimer accepted={accepted} onToggle={setAccepted} />

        <div style={{ display: "grid", gap: 6 }}>
          <Eyebrow>Primary classification</Eyebrow>
          {ADAPTIVE_OPTIONS.map((o) => {
            const active = classification === o.id;
            return (
              <button
                key={o.id}
                type="button"
                data-testid={`button-adaptive-${o.id}`}
                onClick={() => setClassification(o.id)}
                style={{
                  display: "flex", alignItems: "center", gap: 12,
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderLeft: `3px solid ${active ? meta.color : C.seam}`,
                  padding: "12px 14px", textAlign: "left", cursor: "pointer",
                }}
              >
                <span style={{
                  width: 18, height: 18, borderRadius: "50%",
                  border: `1px solid ${active ? meta.color : C.t4}`,
                  background: active ? meta.color : "transparent",
                  flexShrink: 0,
                }} />
                <span style={{ color: C.t1, fontSize: 13, fontWeight: 600, flex: 1 }}>{o.label}</span>
              </button>
            );
          })}
        </div>

        {[
          { id: "accommodations", label: "Preferred accommodations", value: accommodations, set: setAccommodations },
          { id: "equipment", label: "Equipment / adaptive gear used", value: equipment, set: setEquipment },
          { id: "contraindications", label: "Contraindicated movements", value: contraindications, set: setContraindications },
        ].map((f) => (
          <div key={f.id}>
            <Eyebrow style={{ marginBottom: 8 }}>{f.label}</Eyebrow>
            <textarea
              data-testid={`input-adaptive-${f.id}`}
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
              rows={3}
              style={{
                width: "100%", background: C.ink2, border: `1px solid ${C.seam}`, color: C.t1,
                padding: 12, fontSize: 13, fontFamily: "inherit", resize: "vertical",
              }}
            />
          </div>
        ))}

        <SaveBtn
          color={meta.color}
          label="Save Adaptive profile"
          onClick={submit}
          disabled={!accepted}
          pending={save.isPending}
        />
      </div>
    </div>
  );
}


function CompletionRing({ done, total, size = 96 }: { done: number; total: number; size?: number }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = total === 0 ? 0 : done / total;
  const dash = circ * pct;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.seam} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.volt} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ - dash}
          style={{ filter: `drop-shadow(0 0 6px ${tint(C.volt, 60)})`, transition: "stroke-dashoffset .8s ease" }} />
      </svg>
      <div style={{
        position: "absolute", inset: 0, display: "flex",
        flexDirection: "column", alignItems: "center", justifyContent: "center",
      }}>
        <div style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 800, lineHeight: 1 }}>
          {done}<span style={{ color: C.t4, fontSize: 14 }}>/{total}</span>
        </div>
        <div style={{ color: C.t4, fontSize: 8, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", marginTop: 2 }}>
          Complete
        </div>
      </div>
    </div>
  );
}

function HubView({
  assessments, currentPathway, onPick,
}: {
  assessments: ClinicalAssessment[] | undefined;
  currentPathway: PathwayKey | null;
  onPick: (t: AssessmentType) => void;
}) {
  const byType = useMemo(() => {
    const m: Partial<Record<AssessmentType, ClinicalAssessment>> = {};
    for (const a of assessments ?? []) {
      m[a.assessmentType] = a;
    }
    return m;
  }, [assessments]);
  const completedCount = ASSESSMENTS.filter((a) => byType[a.type]?.status === "complete").length;
  const aiScreenCount = ASSESSMENTS.filter((a) => a.supportsAi).length;
  const parq = byType.parq_plus;
  const showMedicalBanner = parq?.hasDisqualifier && !parq?.acknowledgedByCoach;

  return (
    <div data-testid="screen-assessments-hub">
      {/* Hero */}
      <div style={{ position: "relative", overflow: "hidden", borderBottom: `1px solid ${C.seam}` }}>
        <div style={{
          position: "absolute", inset: 0,
          background: `radial-gradient(ellipse at 20% 0%, ${tint(C.volt, 8)}, transparent 55%), radial-gradient(ellipse at 85% 70%, ${tint(C.volt, 4)}, transparent 50%), linear-gradient(170deg, #0c1600, ${C.ink})`,
        }} />
        <svg style={{ position: "absolute", inset: 0, opacity: 0.05 }} width="100%" height="100%" viewBox="0 0 430 240" preserveAspectRatio="none">
          {Array.from({ length: 16 }).map((_, i) => (
            <line key={i} x1={i * 34 - 180} y1={0} x2={i * 34 + 200} y2={240} stroke={C.volt} strokeWidth=".8" />
          ))}
        </svg>
        <div style={{
          position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
          background: `linear-gradient(180deg, transparent, ${C.volt}, transparent)`,
        }} />
        <div style={{ position: "relative", padding: "32px 16px 22px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
            <div>
              <div style={{
                fontSize: 10, fontWeight: 800, color: C.t5,
                letterSpacing: 1.8, textTransform: "uppercase", marginBottom: 6,
              }}>Clinical Screening</div>
              <div style={{
                fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                fontSize: 48, color: C.t1, letterSpacing: 1.5, lineHeight: 0.88,
              }}>ASSESS</div>
              <div style={{
                fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                fontSize: 48, color: C.volt, letterSpacing: 1.5, lineHeight: 0.88,
              }}>YOURSELF</div>
            </div>
            <div style={{ marginTop: 8, textAlign: "right" }} data-testid="text-completion-counter">
              <div style={{
                fontFamily: "'Bebas Neue','Rajdhani',sans-serif",
                fontSize: 40, color: C.volt, lineHeight: 1,
              }}>{completedCount}/{ASSESSMENTS.length}</div>
              <div style={{ fontSize: 10, fontWeight: 800, color: C.t4, textTransform: "uppercase", letterSpacing: 1 }}>
                Complete
              </div>
            </div>
          </div>
          {/* progress bar */}
          <div style={{ height: 4, background: C.seam, borderRadius: 2, overflow: "hidden" }}>
            <div style={{
              height: "100%",
              width: `${(completedCount / ASSESSMENTS.length) * 100}%`,
              background: C.volt, borderRadius: 2,
              boxShadow: completedCount > 0 ? `0 0 8px ${tint(C.volt, 60)}` : "none",
              transition: "width .35s ease",
            }} />
          </div>
        </div>
      </div>

      <div style={{ padding: 16, display: "grid", gap: 12, paddingBottom: 100 }}>
        {/* AI Vision callout */}
        <div
          data-testid="callout-ai-vision"
          style={{
            background: `linear-gradient(135deg, ${tint(C.volt, 12)} 0%, ${C.ink} 80%)`,
            border: `1px solid ${tint(C.volt, 28)}`,
            borderLeft: `3px solid ${C.volt}`,
            padding: 16, display: "flex", gap: 14, alignItems: "center",
          }}
        >
          <div style={{
            width: 44, height: 44, background: tint(C.volt, 18),
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Ic n="cpu" sz={22} col={C.volt} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ color: C.volt, fontSize: 10, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase" }}>
              AI Vision Active
            </div>
            <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, marginTop: 2, lineHeight: 1.4 }}>
              {aiScreenCount}/{ASSESSMENTS.length} screens use AI Vision — posture, movement, balance, ROM.
            </div>
            <div style={{ color: C.t4, fontSize: 11, marginTop: 4, lineHeight: 1.5 }}>
              Runs locally, no video leaves your phone. Override anything before saving.
            </div>
          </div>
        </div>

        {/* Medical disclaimer */}
        <Disclaimer />

        {/* Coach clearance banner */}
        {showMedicalBanner && (
          <div
            data-testid="banner-medical-clearance"
            style={{
              background: tint(C.crimson, 10),
              border: `1px solid ${tint(C.crimson, 32)}`,
              borderLeft: `3px solid ${C.crimson}`,
              padding: 14, display: "flex", gap: 12, alignItems: "flex-start",
            }}
          >
            <Ic n="activity" sz={18} col={C.crimson} />
            <div>
              <div style={{ color: C.crimson, fontSize: 13, fontWeight: 800, marginBottom: 4 }}>
                Medical clearance pending
              </div>
              <div style={{ color: C.t2, fontSize: 12, lineHeight: 1.5 }}>
                Your PAR-Q+ surfaced risk flags. Your coach will review and acknowledge before plan changes.
              </div>
            </div>
          </div>
        )}

        {/* Assessment cards */}
        <div style={{ display: "grid", gap: 12 }}>
          {ASSESSMENTS.map((a) => {
            const row = byType[a.type];
            const status: CardStatus =
              row?.status === "needs_reassessment" ? "needs_reassessment"
                : row?.status === "in_progress" ? "in_progress"
                : row?.status === "complete" || (row && row.completedAt) ? "complete"
                : row ? "in_progress"
                : "not_started";
            const stamp = formatRelative(row?.completedAt ?? row?.updatedAt ?? null);
            return (
              <button
                key={a.type}
                type="button"
                data-testid={`card-assessment-${a.type}`}
                onClick={() => onPick(a.type)}
                style={{
                  position: "relative", overflow: "hidden", width: "100%",
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderRadius: 18, padding: 16,
                  display: "block", cursor: "pointer", textAlign: "left",
                }}
              >
                {/* top gradient stripe */}
                <div style={{
                  position: "absolute", top: 0, left: 0, right: 0, height: 2,
                  background: `linear-gradient(90deg, ${a.color}, transparent)`,
                }} />
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <div style={{
                    width: 46, height: 46, borderRadius: 12,
                    background: tint(a.color, 14), border: `1px solid ${tint(a.color, 26)}`,
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    <Ic n={a.icon} sz={22} col={a.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                      <div style={{ color: C.t1, fontSize: 15, fontWeight: 800, fontFamily: "'DM Sans',sans-serif" }}>
                        {a.short}
                      </div>
                      <StatusBadge status={status} />
                    </div>
                    <div style={{ color: C.t3, fontSize: 12, marginBottom: 8, lineHeight: 1.4 }}>
                      {a.tagline}
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: a.supportsAi ? 10 : 0 }}>
                      <span style={{
                        fontSize: 9, fontWeight: 800, color: C.t3,
                        background: C.ink3, border: `1px solid ${C.seam}`,
                        padding: "3px 8px", borderRadius: 20, letterSpacing: 0.6,
                        display: "inline-flex", alignItems: "center", gap: 4,
                      }}>
                        <Ic n="calendar" sz={9} col={C.t3} />
                        {a.durationMin} MIN
                      </span>
                      <span style={{
                        fontSize: 9, fontWeight: 800, color: a.color,
                        background: tint(a.color, 14), border: `1px solid ${tint(a.color, 24)}`,
                        padding: "3px 8px", borderRadius: 20, letterSpacing: 0.6,
                        textTransform: "uppercase",
                      }}>{a.short.split(" ")[0]}</span>
                      {a.supportsAi && <AIBadge />}
                      {stamp && (
                        <span
                          data-testid={`text-card-stamp-${a.type}`}
                          style={{
                            fontSize: 9, fontWeight: 700, color: status === "complete" ? C.emerald : C.sapphire,
                            display: "inline-flex", alignItems: "center", padding: "3px 8px",
                          }}
                        >
                          {status === "complete" ? "Done " : "Updated "}{stamp}
                        </span>
                      )}
                    </div>
                    <div style={{
                      color: C.t3, fontSize: 12, lineHeight: 1.55,
                      marginTop: 4, marginBottom: a.supportsAi ? 10 : 0,
                    }}>
                      {a.desc}
                    </div>
                    {a.supportsAi && (
                      <div style={{
                        background: tint(C.sapphire, 8),
                        borderLeft: `3px solid ${C.sapphire}`,
                        borderRadius: 6, padding: "8px 10px",
                        color: C.sapphire, fontSize: 11, fontStyle: "italic", lineHeight: 1.4,
                      }}>
                        AI Vision: {a.capability}
                      </div>
                    )}
                  </div>
                  <Ic n="chevR" sz={14} col={C.t4} sx={{ marginTop: 6 }} />
                </div>
              </button>
            );
          })}
        </div>

        {currentPathway && PATHWAYS[currentPathway] && (
          <div style={{
            background: C.ink2, border: `1px solid ${C.seam}`, padding: 14,
            display: "flex", alignItems: "center", gap: 10,
          }}>
            <div style={{
              width: 28, height: 28, background: tint(PATHWAYS[currentPathway].color, 14),
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Ic n="trophy" sz={14} col={PATHWAYS[currentPathway].color} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>
                Current pathway
              </div>
              <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                {PATHWAYS[currentPathway].label}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


export default function AssessmentsPage() {
  const [, setLocation] = useLocation();
  const [activeType, setActiveType] = useState<AssessmentType | null>(null);
  const [recommendation, setRecommendation] = useState<{ pathway: PathwayKey; reason: string } | null>(null);

  const { data: assessments } = useQuery<ClinicalAssessment[]>({ queryKey: ["/api/assessments"] });
  const { data: profile } = useQuery<{ pathway: PathwayKey | null }>({ queryKey: ["/api/profile"] });

  const existingByType = useMemo(() => {
    const m: Partial<Record<AssessmentType, ClinicalAssessment>> = {};
    for (const a of assessments ?? []) m[a.assessmentType] = a;
    return m;
  }, [assessments]);

  const handleSaved = (rec: { pathway: PathwayKey; reason: string } | null) => {
    if (rec) {
      setRecommendation(rec);
    } else {
      // No pathway change required — just go back to the hub.
      setActiveType(null);
    }
  };

  const closeModal = (applied: boolean) => {
    setRecommendation(null);
    setActiveType(null);
  };

  const screenProps = {
    current: profile?.pathway ?? null,
    onSaved: handleSaved,
    onBack: () => setActiveType(null),
  };

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1 }}>
      {/* First-run audio coach intro — auto-opens once on the user's first
          camera-driven session and is then hidden via cueVoicePrefs.
          introCompletedAt. Mounted at the page level so it surfaces no
          matter which assessment screen the user lands on. */}
      <VoiceCoachIntro />
      {activeType === null && (
        <HubView
          assessments={assessments}
          currentPathway={profile?.pathway ?? null}
          onPick={setActiveType}
        />
      )}
      {activeType === "parq_plus" && (
        <PARQScreen existing={existingByType.parq_plus} {...screenProps} />
      )}
      {activeType === "nasm_opt" && (
        <NASMScreen existing={existingByType.nasm_opt} {...screenProps} />
      )}
      {activeType === "fms" && (
        <FMSScreen existing={existingByType.fms} {...screenProps} />
      )}
      {activeType === "y_balance" && (
        <YBalanceScreen existing={existingByType.y_balance} {...screenProps} />
      )}
      {activeType === "rom" && (
        <ROMScreen existing={existingByType.rom} {...screenProps} />
      )}
      {activeType === "adaptive" && (
        <AdaptiveScreen existing={existingByType.adaptive} {...screenProps} />
      )}

      {recommendation && (
        <PathwayModal
          rec={recommendation}
          currentPathway={profile?.pathway ?? null}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
