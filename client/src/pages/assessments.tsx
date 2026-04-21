import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import {
  ArrowLeft, ClipboardCheck, Activity, HeartPulse, Target,
  Ruler, Accessibility, ShieldAlert, Check, AlertTriangle, RefreshCw
} from "lucide-react";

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

const ASSESSMENT_META: Record<AssessmentType, { label: string; tagline: string; icon: typeof ClipboardCheck; color: string }> = {
  parq_plus: { label: "PAR-Q+", tagline: "Physical Activity Readiness", icon: HeartPulse, color: "text-rose-400" },
  nasm_opt: { label: "NASM OPT Postural", tagline: "Static & dynamic posture screen", icon: ClipboardCheck, color: "text-purple-400" },
  fms: { label: "Functional Movement Screen", tagline: "7 movement patterns, scored 0–3", icon: Activity, color: "text-cyan-400" },
  y_balance: { label: "Y-Balance Test", tagline: "Anterior, posteromedial, posterolateral", icon: Target, color: "text-amber-400" },
  rom: { label: "Range of Motion", tagline: "Joint-by-joint goniometry", icon: Ruler, color: "text-emerald-400" },
  adaptive: { label: "Disability / Adaptive", tagline: "Classification & accommodations", icon: Accessibility, color: "text-indigo-400" },
};

const ORDER: AssessmentType[] = ["parq_plus", "nasm_opt", "fms", "y_balance", "rom", "adaptive"];

function Disclaimer() {
  return (
    <div
      className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 flex gap-2 items-start"
      data-testid="banner-disclaimer"
    >
      <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
      <p className="text-[11px] text-amber-200/90 leading-relaxed">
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
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">Assessments</h1>
          <p className="text-xs text-muted-foreground">Clinical screening to personalize your plan</p>
        </div>
      </div>

      <div className="mb-4">
        <Disclaimer />
      </div>

      <div className="space-y-2.5">
        {ORDER.map(type => {
          const meta = ASSESSMENT_META[type];
          const a = assessments?.find(x => x.assessmentType === type);
          const Icon = meta.icon;
          const status =
            !a ? "Not started" :
            a.status === "needs_reassessment" ? "Needs re-assessment" :
            a.hasDisqualifier && !a.acknowledgedByCoach ? "Flagged — awaiting coach" :
            "Complete";
          const statusColor =
            !a ? "text-muted-foreground" :
            a.status === "needs_reassessment" ? "text-amber-400" :
            a.hasDisqualifier && !a.acknowledgedByCoach ? "text-rose-400" :
            "text-emerald-400";
          return (
            <button
              key={type}
              onClick={() => setActiveType(type)}
              className="w-full text-left rounded-xl border border-border/60 bg-card p-3.5 hover-elevate transition-all"
              data-testid={`button-open-${type}`}
            >
              <div className="flex items-start gap-3">
                <div className={`w-9 h-9 rounded-lg bg-muted/40 flex items-center justify-center shrink-0 ${meta.color}`}>
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="text-sm font-bold">{meta.label}</span>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider ${statusColor}`} data-testid={`text-status-${type}`}>
                      {status}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{meta.tagline}</p>
                  {a?.contraindications?.length ? (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {a.contraindications.slice(0, 3).map((c, i) => (
                        <Badge key={i} variant="outline" className="text-[9px] px-1.5 py-0 border-amber-500/40 text-amber-300">
                          {c}
                        </Badge>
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
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">{meta.label}</h1>
          <p className="text-xs text-muted-foreground">{meta.tagline}</p>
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
      {PARQ_QUESTIONS.map((q, i) => (
        <Card key={q.id} data-testid={`row-parq-${q.id}`}>
          <CardContent className="p-3 space-y-2">
            <p className="text-xs leading-relaxed"><span className="font-bold mr-1">Q{i + 1}.</span>{q.text}</p>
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
          </CardContent>
        </Card>
      ))}

      <div className="space-y-1.5">
        <Label className="text-xs">Additional notes (optional)</Label>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="text-sm"
          data-testid="input-parq-notes"
        />
      </div>

      {hasDisqualifier && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-3 flex gap-2 items-start" data-testid="banner-parq-flagged">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-rose-200 leading-relaxed">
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
        {saving ? "Saving..." : "Save PAR-Q+"}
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
  const [notes, setNotes] = useState<string>(existing?.resultJson?.notes ?? "");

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
      <p className="text-[11px] text-muted-foreground">
        Perform an overhead squat in front of a mirror. Tick any compensation you observe.
      </p>
      {NASM_CHECKS.map(c => (
        <button
          key={c.id}
          onClick={() => setChecks({ ...checks, [c.id]: !checks[c.id] })}
          className={`w-full text-left rounded-lg border p-3 transition-all ${
            checks[c.id] ? "border-amber-500/50 bg-amber-500/10" : "border-border bg-card"
          }`}
          data-testid={`button-nasm-${c.id}`}
        >
          <div className="flex items-center gap-2">
            <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checks[c.id] ? "bg-amber-400 border-amber-400" : "border-border"}`}>
              {checks[c.id] && <Check className="h-3 w-3 text-black" />}
            </div>
            <span className="text-xs">{c.text}</span>
          </div>
        </button>
      ))}
      <div className="space-y-1.5">
        <Label className="text-xs">Notes</Label>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="text-sm" data-testid="input-nasm-notes" />
      </div>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-nasm">
        {saving ? "Saving..." : "Save NASM OPT"}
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
      <p className="text-[11px] text-muted-foreground">
        Score each pattern 0–3 (0 = pain, 1 = unable, 2 = compensated, 3 = clean). Total /21.
      </p>
      {FMS_PATTERNS.map(p => (
        <Card key={p} data-testid={`row-fms-${p.replace(/\s+/g, "-").toLowerCase()}`}>
          <CardContent className="p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">{p}</span>
              <span className="text-[10px] text-muted-foreground">Score: {scores[p]}</span>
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
            <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <input
                type="checkbox"
                checked={pain[p]}
                onChange={(e) => setPain({ ...pain, [p]: e.target.checked })}
                data-testid={`checkbox-fms-pain-${p.replace(/\s+/g, "-").toLowerCase()}`}
              />
              Pain during this pattern
            </label>
          </CardContent>
        </Card>
      ))}
      <Card><CardContent className="p-3 flex items-center justify-between">
        <span className="text-xs font-semibold">Total Score</span>
        <span className="text-base font-bold tabular-nums" data-testid="text-fms-total">{total} / 21</span>
      </CardContent></Card>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-fms">
        {saving ? "Saving..." : "Save FMS"}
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
      <p className="text-[11px] text-muted-foreground">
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
      {YB_DIRECTIONS.map(([k, label]) => (
        <Card key={k}><CardContent className="p-3 space-y-2" data-testid={`row-yb-${k}`}>
          <span className="text-xs font-semibold">{label}</span>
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
        </CardContent></Card>
      ))}
      <Card><CardContent className="p-3 flex items-center justify-between">
        <span className="text-xs font-semibold">Max L/R Asymmetry</span>
        <span className={`text-base font-bold tabular-nums ${asymmetry >= 4 ? "text-amber-400" : ""}`} data-testid="text-yb-asymmetry">
          {asymmetry.toFixed(1)} cm
        </span>
      </CardContent></Card>
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-yb">
        {saving ? "Saving..." : "Save Y-Balance"}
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
      <p className="text-[11px] text-muted-foreground">
        Enter measured angles in degrees. Values below 75% of normal will flag a contraindication.
      </p>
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
            <span className="text-[10px] text-muted-foreground">/{j.normal}°</span>
          </div>
        </div>
      ))}
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-rom">
        {saving ? "Saving..." : "Save ROM"}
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
      <Button className="w-full" onClick={handleSubmit} disabled={saving} data-testid="button-submit-adaptive">
        {saving ? "Saving..." : "Save Adaptive Profile"}
      </Button>
    </div>
  );
}
