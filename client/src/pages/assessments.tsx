import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { C, Ic, Label as Eyebrow, Num, Dots, tint } from "@/lib/volt";

type AssessmentType = "nasm_opt" | "fms" | "parq_plus" | "y_balance" | "rom" | "adaptive";

type AssessmentResultJson = Record<string, unknown> & {
  summary?: string;
  notes?: string;
};

interface ClinicalAssessment {
  id: number;
  userId: string;
  assessmentType: AssessmentType;
  resultJson: AssessmentResultJson;
  contraindications: string[];
  hasDisqualifier: boolean;
  acknowledgedByCoach: boolean;
  status: string;
  completedAt: string | null;
  updatedAt: string | null;
}

const ASSESSMENT_META: Record<AssessmentType, { label: string; tagline: string; icon: string; color: string }> = {
  parq_plus: { label: "PAR-Q+", tagline: "Physical Activity Readiness", icon: "heart", color: C.crimson },
  nasm_opt: { label: "NASM OPT Postural", tagline: "Static & dynamic posture screen", icon: "check", color: C.orchid },
  fms: { label: "Functional Movement Screen", tagline: "7 movement patterns, scored 0–3", icon: "activity", color: C.sapphire },
  y_balance: { label: "Y-Balance Test", tagline: "Anterior, posteromedial, posterolateral", icon: "trend", color: C.amber },
  rom: { label: "Range of Motion", tagline: "Joint-by-joint goniometry", icon: "ruler", color: C.emerald },
  adaptive: { label: "Disability / Adaptive", tagline: "Classification & accommodations", icon: "person", color: C.orchid },
};

const ORDER: AssessmentType[] = ["parq_plus", "nasm_opt", "fms", "y_balance", "rom", "adaptive"];

function Disclaimer() {
  return (
    <div
      data-testid="banner-disclaimer"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `2px solid ${C.amber}`,
        padding: 12,
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
      }}
    >
      <Ic n="activity" sz={14} col={C.amber} />
      <p style={{ color: tint(C.amber, 90), fontSize: 11, lineHeight: 1.5, margin: 0 }}>
        VOLT is a coaching platform, <strong>not a medical provider</strong>. These assessments are
        screening tools — they are not a diagnosis. Consult a licensed physician or physical therapist
        before starting a new program if you have any health concerns.
      </p>
    </div>
  );
}

export default function AssessmentsPage() {
  const [, setLocation] = useLocation();
  const [activeType, setActiveType] = useState<AssessmentType | null>(null);

  const { data: assessments, isLoading } = useQuery<ClinicalAssessment[]>({
    queryKey: ["/api/assessments"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-3 max-w-lg mx-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (activeType) {
    const existing = assessments?.find(a => a.assessmentType === activeType) || null;
    return (
      <AssessmentForm
        type={activeType}
        existing={existing}
        onClose={() => setActiveType(null)}
      />
    );
  }

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto" data-testid="page-assessments">
      <div className="flex items-center gap-3 mb-5 pt-2">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/profile")} data-testid="button-back">
          <Ic n="arrow" sz={18} col={C.t2} sx={{ transform: "rotate(180deg)" }} />
        </Button>
        <div>
          <h1 style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, fontWeight: 700, lineHeight: 1, margin: 0 }}>
            Assessments
          </h1>
          <p style={{ color: C.t4, fontSize: 11, marginTop: 4 }}>Clinical screening to personalize your plan</p>
        </div>
      </div>

      <div className="mb-4">
        <Disclaimer />
      </div>

      <div style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1 }}>
        {ORDER.map(type => {
          const meta = ASSESSMENT_META[type];
          const a = assessments?.find(x => x.assessmentType === type);
          const status =
            !a ? "Not started" :
            a.status === "needs_reassessment" ? "Needs re-assessment" :
            a.hasDisqualifier && !a.acknowledgedByCoach ? "Flagged — awaiting coach" :
            "Complete";
          const statusColor =
            !a ? C.t4 :
            a.status === "needs_reassessment" ? C.amber :
            a.hasDisqualifier && !a.acknowledgedByCoach ? C.crimson :
            C.emerald;
          return (
            <button
              key={type}
              onClick={() => setActiveType(type)}
              data-testid={`button-open-${type}`}
              style={{
                width: "100%",
                textAlign: "left",
                background: C.ink2,
                border: "none",
                borderLeft: `2px solid ${meta.color}`,
                padding: 14,
                cursor: "pointer",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                <div style={{
                  width: 36, height: 36,
                  background: tint(meta.color, 13),
                  border: `1px solid ${tint(meta.color, 26)}`,
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                }}>
                  <Ic n={meta.icon} sz={16} col={meta.color} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                    <span style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>{meta.label}</span>
                    <span
                      data-testid={`text-status-${type}`}
                      style={{ color: statusColor, fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}
                    >
                      {status}
                    </span>
                  </div>
                  <p style={{ color: C.t4, fontSize: 11, margin: 0 }}>{meta.tagline}</p>
                  {a?.contraindications?.length ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                      {a.contraindications.slice(0, 3).map((c, i) => (
                        <span
                          key={i}
                          style={{
                            fontSize: 9,
                            padding: "2px 6px",
                            border: `1px solid ${tint(C.amber, 40)}`,
                            color: tint(C.amber, 90),
                            background: tint(C.amber, 8),
                            letterSpacing: 0.5,
                          }}
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AssessmentForm({ type, existing, onClose }: {
  type: AssessmentType;
  existing: ClinicalAssessment | null;
  onClose: () => void;
}) {
  const meta = ASSESSMENT_META[type];
  const { toast } = useToast();

  const saveMutation = useMutation({
    mutationFn: async (payload: SubmitPayload) => {
      const res = await apiRequest("PUT", `/api/assessments/${type}`, payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/assessments"] });
      toast({ title: "Assessment saved" });
      onClose();
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto" data-testid={`form-${type}`}>
      <div className="flex items-center gap-3 mb-4 pt-2">
        <Button variant="ghost" size="icon" onClick={onClose} data-testid="button-back-hub">
          <Ic n="arrow" sz={18} col={C.t2} sx={{ transform: "rotate(180deg)" }} />
        </Button>
        <div>
          <h1 style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, fontWeight: 700, lineHeight: 1, margin: 0 }}>
            {meta.label}
          </h1>
          <p style={{ color: C.t4, fontSize: 11, marginTop: 4 }}>{meta.tagline}</p>
        </div>
      </div>

      <div className="mb-4">
        <Disclaimer />
      </div>

      {type === "parq_plus" && <ParQPlusForm existing={existing} onSubmit={(p) => saveMutation.mutate(p)} saving={saveMutation.isPending} />}
      {type === "nasm_opt" && <NasmOptForm existing={existing} onSubmit={(p) => saveMutation.mutate(p)} saving={saveMutation.isPending} />}
      {type === "fms" && <FmsForm existing={existing} onSubmit={(p) => saveMutation.mutate(p)} saving={saveMutation.isPending} />}
      {type === "y_balance" && <YBalanceForm existing={existing} onSubmit={(p) => saveMutation.mutate(p)} saving={saveMutation.isPending} />}
      {type === "rom" && <RomForm existing={existing} onSubmit={(p) => saveMutation.mutate(p)} saving={saveMutation.isPending} />}
      {type === "adaptive" && <AdaptiveForm existing={existing} onSubmit={(p) => saveMutation.mutate(p)} saving={saveMutation.isPending} />}
    </div>
  );
}

type SubmitPayload = {
  resultJson: AssessmentResultJson;
  contraindications: string[];
  hasDisqualifier: boolean;
};

interface FormProps {
  existing: ClinicalAssessment | null;
  onSubmit: (p: SubmitPayload) => void;
  saving: boolean;
}

const flatPanelStyle = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  padding: 12,
} as const;

function SaveLabel({ saving, label }: { saving: boolean; label: string }) {
  if (!saving) return <>{label}</>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <Dots color="#000" size={5} />
      <span>Saving</span>
    </span>
  );
}

// ─── PAR-Q+ ─────────────────────────────────────────────────────────────────
const PARQ_QUESTIONS = [
  { id: "heartCondition", text: "Has your doctor ever said you have a heart condition or that you should only do physical activity recommended by a doctor?" },
  { id: "chestPainActivity", text: "Do you feel chest pain when you do physical activity?" },
  { id: "chestPainRest", text: "In the past month, have you had chest pain when you were not doing physical activity?" },
  { id: "balanceLoss", text: "Do you lose your balance because of dizziness or do you ever lose consciousness?" },
  { id: "boneJointProblem", text: "Do you have a bone or joint problem that could be made worse by a change in your physical activity?" },
  { id: "bloodPressureMeds", text: "Is your doctor currently prescribing drugs (e.g., water pills) for your blood pressure or heart condition?" },
  { id: "otherReason", text: "Do you know of any other reason why you should not do physical activity?" },
];

function ParQPlusForm({ existing, onSubmit, saving }: FormProps) {
  const [answers, setAnswers] = useState<Record<string, "yes" | "no" | "">>(
    () => {
      const seed: Record<string, "yes" | "no" | ""> = {};
      for (const q of PARQ_QUESTIONS) {
        const prior = existing?.resultJson?.[q.id];
        seed[q.id] = prior === "yes" || prior === "no" ? prior : "";
      }
      return seed;
    }
  );
  const [notes, setNotes] = useState<string>(
    typeof existing?.resultJson?.notes === "string" ? existing.resultJson.notes : ""
  );

  const yesCount = Object.values(answers).filter(v => v === "yes").length;
  const allAnswered = Object.values(answers).every(v => v !== "");
  const hasDisqualifier = yesCount > 0;

  const handleSubmit = () => {
    const flagged = PARQ_QUESTIONS.filter(q => answers[q.id] === "yes").map(q => q.text);
    onSubmit({
      resultJson: { ...answers, notes, flagged, summary: hasDisqualifier ? `${yesCount} risk flag(s) identified` : "Cleared, no risk flags" },
      contraindications: flagged.length ? ["medical-clearance-needed"] : [],
      hasDisqualifier,
    });
  };

  return (
    <div className="space-y-3">
      <div style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1 }}>
        {PARQ_QUESTIONS.map((q, i) => (
          <div key={q.id} data-testid={`row-parq-${q.id}`} style={{ background: C.ink2, padding: 12 }}>
            <p style={{ fontSize: 12, lineHeight: 1.5, color: C.t2, margin: 0, marginBottom: 8 }}>
              <span style={{ color: C.volt, fontWeight: 700, marginRight: 4 }}>Q{i + 1}.</span>{q.text}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={answers[q.id] === "no" ? "default" : "outline"}
                onClick={() => setAnswers({ ...answers, [q.id]: "no" })}
                className="flex-1 h-8 text-xs"
                data-testid={`button-parq-${q.id}-no`}
              >No</Button>
              <Button
                size="sm"
                variant={answers[q.id] === "yes" ? "destructive" : "outline"}
                onClick={() => setAnswers({ ...answers, [q.id]: "yes" })}
                className="flex-1 h-8 text-xs"
                data-testid={`button-parq-${q.id}-yes`}
              >Yes</Button>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <Eyebrow>Additional notes (optional)</Eyebrow>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="text-sm"
          data-testid="input-parq-notes"
        />
      </div>

      {hasDisqualifier && (
        <div
          data-testid="banner-parq-flagged"
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderLeft: `2px solid ${C.crimson}`,
            padding: 12,
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
          }}
        >
          <Ic n="activity" sz={14} col={C.crimson} />
          <p style={{ color: tint(C.crimson, 90), fontSize: 11, lineHeight: 1.5, margin: 0 }}>
            You answered <strong>YES</strong> to {yesCount} question(s). Program generation will be paused
            until your coach acknowledges medical clearance. Please consult your physician before starting.
          </p>
        </div>
      )}

      <Button
        className="w-full"
        onClick={handleSubmit}
        disabled={!allAnswered || saving}
        data-testid="button-submit-parq"
      >
        <SaveLabel saving={saving} label="Save PAR-Q+" />
      </Button>
    </div>
  );
}

// ─── NASM OPT Postural ──────────────────────────────────────────────────────
const NASM_CHECKS = [
  { id: "feetTurnOut", text: "Feet turn out", contra: "limited dorsiflexion / tight calves" },
  { id: "kneesMoveInward", text: "Knees move inward (valgus) on overhead squat", contra: "knee valgus loading" },
  { id: "lowBackArches", text: "Low back arches excessively", contra: "loaded hyperextension" },
  { id: "armsFallForward", text: "Arms fall forward on overhead squat", contra: "loaded overhead pressing" },
  { id: "shouldersElevate", text: "Shoulders elevate on pressing", contra: "heavy axial loading" },
  { id: "headForward", text: "Forward head posture", contra: "back-loaded squats" },
];

function NasmOptForm({ existing, onSubmit, saving }: FormProps) {
  const [checks, setChecks] = useState<Record<string, boolean>>(
    () => Object.fromEntries(NASM_CHECKS.map(c => [c.id, !!existing?.resultJson?.[c.id]]))
  );
  const [notes, setNotes] = useState<string>(
    typeof existing?.resultJson?.notes === "string" ? existing.resultJson.notes : ""
  );

  const handleSubmit = () => {
    const flagged = NASM_CHECKS.filter(c => checks[c.id]);
    onSubmit({
      resultJson: { ...checks, notes, flagged: flagged.map(f => f.text), summary: flagged.length ? `${flagged.length} compensations: ${flagged.map(f => f.text).join("; ")}` : "No major compensations" },
      contraindications: flagged.map(f => f.contra),
      hasDisqualifier: false,
    });
  };

  return (
    <div className="space-y-3">
      <p style={{ fontSize: 11, color: C.t4, margin: 0 }}>
        Perform an overhead squat in front of a mirror. Tick any compensation you observe.
      </p>
      <div style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1 }}>
        {NASM_CHECKS.map(c => {
          const checked = !!checks[c.id];
          return (
            <button
              key={c.id}
              onClick={() => setChecks({ ...checks, [c.id]: !checked })}
              data-testid={`button-nasm-${c.id}`}
              style={{
                width: "100%",
                textAlign: "left",
                background: checked ? tint(C.amber, 10) : C.ink2,
                borderLeft: checked ? `2px solid ${C.amber}` : `2px solid transparent`,
                border: "none",
                padding: 12,
                cursor: "pointer",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 16, height: 16,
                  background: checked ? C.amber : "transparent",
                  border: `1px solid ${checked ? C.amber : C.seam}`,
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                }}>
                  {checked && <Ic n="check" sz={11} col="#000" />}
                </div>
                <span style={{ fontSize: 12, color: C.t2 }}>{c.text}</span>
              </div>
            </button>
          );
        })}
      </div>
      <div className="space-y-1.5">
        <Eyebrow>Notes</Eyebrow>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="text-sm" data-testid="input-nasm-notes" />
      </div>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-nasm">
        <SaveLabel saving={saving} label="Save NASM OPT" />
      </Button>
    </div>
  );
}

// ─── FMS ────────────────────────────────────────────────────────────────────
const FMS_PATTERNS = [
  "Deep Squat", "Hurdle Step", "Inline Lunge",
  "Shoulder Mobility", "Active Straight-Leg Raise",
  "Trunk Stability Push-up", "Rotary Stability",
];

function FmsForm({ existing, onSubmit, saving }: FormProps) {
  const prior = existing?.resultJson as
    | { scores?: Record<string, number>; pain?: Record<string, boolean> }
    | undefined;
  const [scores, setScores] = useState<Record<string, number>>(
    () => Object.fromEntries(FMS_PATTERNS.map(p => [p, prior?.scores?.[p] ?? 2]))
  );
  const [pain, setPain] = useState<Record<string, boolean>>(
    () => Object.fromEntries(FMS_PATTERNS.map(p => [p, !!prior?.pain?.[p]]))
  );

  const total = Object.values(scores).reduce((s, v) => s + v, 0);
  const hasPain = Object.values(pain).some(Boolean);

  const handleSubmit = () => {
    const lowScorePatterns = FMS_PATTERNS.filter(p => scores[p] <= 1);
    const painPatterns = FMS_PATTERNS.filter(p => pain[p]);
    const contras: string[] = [];
    if (painPatterns.length) contras.push("loaded movement in painful patterns");
    if (lowScorePatterns.length) contras.push(`limit heavy loading in: ${lowScorePatterns.join(", ")}`);
    onSubmit({
      resultJson: {
        scores, pain, total,
        summary: `FMS total ${total}/21${hasPain ? " — pain reported" : ""}`,
      },
      contraindications: contras,
      hasDisqualifier: false,
    });
  };

  return (
    <div className="space-y-3">
      <p style={{ fontSize: 11, color: C.t4, margin: 0 }}>
        Score each pattern 0–3 (0 = pain, 1 = unable, 2 = compensated, 3 = clean). Total /21.
      </p>
      <div style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1 }}>
        {FMS_PATTERNS.map(p => (
          <div
            key={p}
            data-testid={`row-fms-${p.replace(/\s+/g, "-").toLowerCase()}`}
            style={{ background: C.ink2, padding: 12 }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.t1 }}>{p}</span>
              <span style={{ fontSize: 10, color: C.t4 }}>Score: {scores[p]}</span>
            </div>
            <div className="flex gap-1">
              {[0, 1, 2, 3].map(v => (
                <Button
                  key={v}
                  size="sm"
                  variant={scores[p] === v ? "default" : "outline"}
                  onClick={() => {
                    setScores({ ...scores, [p]: v });
                    if (v === 0) setPain({ ...pain, [p]: true });
                  }}
                  className="flex-1 h-8 text-xs"
                  data-testid={`button-fms-${p.replace(/\s+/g, "-").toLowerCase()}-${v}`}
                >{v}</Button>
              ))}
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: C.t4, marginTop: 8 }}>
              <input
                type="checkbox"
                checked={pain[p]}
                onChange={(e) => setPain({ ...pain, [p]: e.target.checked })}
                data-testid={`checkbox-fms-pain-${p.replace(/\s+/g, "-").toLowerCase()}`}
              />
              Pain during this pattern
            </label>
          </div>
        ))}
      </div>
      <div style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `2px solid ${C.volt}`,
        padding: 12,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}>
        <Eyebrow>Total Score</Eyebrow>
        <div data-testid="text-fms-total" style={{ fontVariantNumeric: "tabular-nums" }}>
          <Num size={22} color={C.volt} unit={`/ 21`} unitSize={11}>{total}</Num>
        </div>
      </div>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-fms">
        <SaveLabel saving={saving} label="Save FMS" />
      </Button>
    </div>
  );
}

// ─── Y-Balance ──────────────────────────────────────────────────────────────
const YB_DIRECTIONS: Array<["anterior" | "posteromedial" | "posterolateral", string]> = [
  ["anterior", "Anterior"],
  ["posteromedial", "Posteromedial"],
  ["posterolateral", "Posterolateral"],
];

function YBalanceForm({ existing, onSubmit, saving }: FormProps) {
  const prior = existing?.resultJson as
    | {
        left?: Record<string, string>;
        right?: Record<string, string>;
        limbLengthCm?: string;
      }
    | undefined;
  const init = (side: "left" | "right", dir: string) => prior?.[side]?.[dir] ?? "";
  const [limbLength, setLimbLength] = useState<string>(prior?.limbLengthCm ?? "");
  const [left, setLeft] = useState<Record<string, string>>(
    () => Object.fromEntries(YB_DIRECTIONS.map(([k]) => [k, init("left", k)]))
  );
  const [right, setRight] = useState<Record<string, string>>(
    () => Object.fromEntries(YB_DIRECTIONS.map(([k]) => [k, init("right", k)]))
  );

  const asymmetry = (() => {
    const diffs = YB_DIRECTIONS.map(([k]) => {
      const l = parseFloat(left[k]); const r = parseFloat(right[k]);
      return (isFinite(l) && isFinite(r)) ? Math.abs(l - r) : 0;
    });
    return Math.max(...diffs);
  })();

  const handleSubmit = () => {
    const contras = asymmetry >= 4 ? ["unilateral loading until asymmetry resolves"] : [];
    onSubmit({
      resultJson: {
        limbLengthCm: limbLength, left, right,
        summary: `Max L/R asymmetry: ${asymmetry.toFixed(1)} cm${asymmetry >= 4 ? " (>4cm risk threshold)" : ""}`,
      },
      contraindications: contras,
      hasDisqualifier: false,
    });
  };

  return (
    <div className="space-y-3">
      <p style={{ fontSize: 11, color: C.t4, margin: 0 }}>
        Reach distances in cm for each direction, both legs (asymmetry ≥4 cm flags injury risk).
      </p>
      <div className="space-y-1.5">
        <Label className="text-xs">Limb length (cm, ASIS to medial malleolus)</Label>
        <Input
          type="number"
          value={limbLength}
          onChange={(e) => setLimbLength(e.target.value)}
          placeholder="92"
          data-testid="input-yb-limb-length"
        />
      </div>
      <div style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1 }}>
        {YB_DIRECTIONS.map(([k, label]) => (
          <div key={k} data-testid={`row-yb-${k}`} style={{ background: C.ink2, padding: 12 }}>
            <div style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.t1 }}>{label}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[10px]">Left (cm)</Label>
                <Input type="number" value={left[k]} onChange={(e) => setLeft({ ...left, [k]: e.target.value })} data-testid={`input-yb-${k}-left`} />
              </div>
              <div>
                <Label className="text-[10px]">Right (cm)</Label>
                <Input type="number" value={right[k]} onChange={(e) => setRight({ ...right, [k]: e.target.value })} data-testid={`input-yb-${k}-right`} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `2px solid ${asymmetry >= 4 ? C.amber : C.emerald}`,
        padding: 12,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}>
        <Eyebrow>Max L/R Asymmetry</Eyebrow>
        <div data-testid="text-yb-asymmetry" style={{ fontVariantNumeric: "tabular-nums" }}>
          <Num size={22} color={asymmetry >= 4 ? C.amber : C.t1} unit="cm" unitSize={11}>{asymmetry.toFixed(1)}</Num>
        </div>
      </div>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-yb">
        <SaveLabel saving={saving} label="Save Y-Balance" />
      </Button>
    </div>
  );
}

// ─── ROM (Goniometry) ───────────────────────────────────────────────────────
const ROM_JOINTS = [
  { id: "shoulderFlexL", label: "Shoulder Flexion (L)", normal: 180 },
  { id: "shoulderFlexR", label: "Shoulder Flexion (R)", normal: 180 },
  { id: "hipFlexL", label: "Hip Flexion (L)", normal: 120 },
  { id: "hipFlexR", label: "Hip Flexion (R)", normal: 120 },
  { id: "ankleDorsiL", label: "Ankle Dorsiflexion (L)", normal: 20 },
  { id: "ankleDorsiR", label: "Ankle Dorsiflexion (R)", normal: 20 },
  { id: "thoracicRotL", label: "Thoracic Rotation (L)", normal: 45 },
  { id: "thoracicRotR", label: "Thoracic Rotation (R)", normal: 45 },
];

function RomForm({ existing, onSubmit, saving }: FormProps) {
  const prior = existing?.resultJson as { values?: Record<string, string> } | undefined;
  const [values, setValues] = useState<Record<string, string>>(
    () => Object.fromEntries(ROM_JOINTS.map(j => [j.id, prior?.values?.[j.id] ?? ""]))
  );

  const handleSubmit = () => {
    const limited = ROM_JOINTS.filter(j => {
      const v = parseFloat(values[j.id]);
      return isFinite(v) && v < j.normal * 0.75;
    });
    onSubmit({
      resultJson: {
        values,
        summary: limited.length ? `Limited ROM: ${limited.map(l => l.label).join(", ")}` : "ROM within functional range",
      },
      contraindications: limited.map(l => `loaded end-range work for ${l.label}`),
      hasDisqualifier: false,
    });
  };

  return (
    <div className="space-y-3">
      <p style={{ fontSize: 11, color: C.t4, margin: 0 }}>
        Enter measured angles in degrees. Values below 75% of normal will flag a contraindication.
      </p>
      <div style={flatPanelStyle}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ROM_JOINTS.map(j => (
            <div key={j.id} className="grid grid-cols-3 gap-2 items-center">
              <Label className="text-[11px] col-span-2">{j.label}</Label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  value={values[j.id]}
                  onChange={(e) => setValues({ ...values, [j.id]: e.target.value })}
                  placeholder={String(j.normal)}
                  className="h-8 text-xs"
                  data-testid={`input-rom-${j.id}`}
                />
                <span style={{ fontSize: 10, color: C.t4 }}>/{j.normal}°</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-rom">
        <SaveLabel saving={saving} label="Save ROM" />
      </Button>
    </div>
  );
}

// ─── Disability / Adaptive ──────────────────────────────────────────────────
const ADAPTIVE_CLASSES = [
  { value: "none", label: "No applicable classification" },
  { value: "mobility_lower", label: "Lower-limb mobility impairment" },
  { value: "mobility_upper", label: "Upper-limb mobility impairment" },
  { value: "wheelchair", label: "Wheelchair user" },
  { value: "amputee", label: "Amputee" },
  { value: "vision", label: "Visual impairment" },
  { value: "hearing", label: "Hearing impairment" },
  { value: "neurological", label: "Neurological condition" },
  { value: "other", label: "Other" },
];

function AdaptiveForm({ existing, onSubmit, saving }: FormProps) {
  const prior = existing?.resultJson as
    | { classification?: string; accommodations?: string; equipment?: string; contraindications?: string }
    | undefined;
  const [classification, setClassification] = useState<string>(prior?.classification ?? "none");
  const [accommodations, setAccommodations] = useState<string>(prior?.accommodations ?? "");
  const [equipment, setEquipment] = useState<string>(prior?.equipment ?? "");
  const [contraText, setContraText] = useState<string>(prior?.contraindications ?? "");

  const handleSubmit = () => {
    const contras = contraText
      ? contraText.split(",").map(s => s.trim()).filter(Boolean)
      : [];
    const labelObj = ADAPTIVE_CLASSES.find(c => c.value === classification);
    onSubmit({
      resultJson: {
        classification, accommodations, equipment, contraindications: contraText,
        summary: classification === "none"
          ? "No adaptive classification"
          : `${labelObj?.label || classification}${accommodations ? ` — accommodations: ${accommodations}` : ""}`,
      },
      contraindications: contras,
      hasDisqualifier: false,
    });
  };

  return (
    <div className="space-y-3">
      <div style={flatPanelStyle}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="space-y-1.5">
            <Label className="text-xs">Classification</Label>
            <Select value={classification} onValueChange={setClassification}>
              <SelectTrigger data-testid="select-adaptive-classification"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ADAPTIVE_CLASSES.map(c => (
                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Required accommodations</Label>
            <Textarea
              value={accommodations}
              onChange={(e) => setAccommodations(e.target.value)}
              placeholder="e.g. Seated alternatives, no overhead loading…"
              rows={2}
              className="text-sm"
              data-testid="input-adaptive-accommodations"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Equipment available</Label>
            <Input
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
              placeholder="Bands, sport wheelchair, prosthetic…"
              data-testid="input-adaptive-equipment"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Movement contraindications (comma-separated)</Label>
            <Input
              value={contraText}
              onChange={(e) => setContraText(e.target.value)}
              placeholder="e.g. overhead pressing, plyometrics"
              data-testid="input-adaptive-contras"
            />
          </div>
        </div>
      </div>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-adaptive">
        <SaveLabel saving={saving} label="Save Adaptive Profile" />
      </Button>
    </div>
  );
}
