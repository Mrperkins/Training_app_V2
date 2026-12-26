/**
 * client/src/pages/rehab-intake.tsx
 *
 * Page: Rehab Intake. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, AlertTriangle, ShieldCheck, Loader2, Sparkles, Stethoscope } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

type Region =
  | "neck" | "shoulder_left" | "shoulder_right"
  | "back_upper" | "back_lower"
  | "hip_left" | "hip_right"
  | "knee_left" | "knee_right"
  | "ankle_left" | "ankle_right"
  | "wrist_left" | "wrist_right" | "elbow_left" | "elbow_right"
  | "other";

const REGION_LABELS: Record<Region, string> = {
  neck: "Neck",
  shoulder_left: "Left shoulder",
  shoulder_right: "Right shoulder",
  back_upper: "Upper back",
  back_lower: "Lower back",
  hip_left: "Left hip",
  hip_right: "Right hip",
  knee_left: "Left knee",
  knee_right: "Right knee",
  ankle_left: "Left ankle",
  ankle_right: "Right ankle",
  wrist_left: "Left wrist",
  wrist_right: "Right wrist",
  elbow_left: "Left elbow",
  elbow_right: "Right elbow",
  other: "Other",
};

interface PainRegionState {
  region: Region;
  nprs: number;
  onsetWeeks: number;
  aggravatedBy: string;
  relievedBy: string;
}

const ODI_ITEMS: Array<{ key: keyof IntakeState["odi"]; label: string }> = [
  { key: "painIntensity", label: "Pain intensity right now" },
  { key: "personalCare", label: "Personal care (washing, dressing)" },
  { key: "lifting", label: "Lifting objects" },
  { key: "walking", label: "Walking" },
  { key: "sleeping", label: "Sleeping" },
];

const ODI_OPTIONS = [
  { v: 0, l: "0 — No limitation" },
  { v: 1, l: "1 — Very mild" },
  { v: 2, l: "2 — Mild" },
  { v: 3, l: "3 — Moderate" },
  { v: 4, l: "4 — Severe" },
  { v: 5, l: "5 — Unable" },
];

const MOVEMENT_ITEMS: Array<{ key: keyof IntakeState["movement"]; label: string }> = [
  { key: "overheadReach", label: "Reach both arms overhead" },
  { key: "deepSquat", label: "Squat to a chair / deep" },
  { key: "forwardBend", label: "Forward bend / touch toes" },
  { key: "singleLegStance", label: "Stand on one leg 10s" },
  { key: "rotation", label: "Rotate trunk / turn neck" },
];

const MOVEMENT_OPTIONS = [
  { v: 0, l: "Painless & full" },
  { v: 1, l: "Limited or compensated" },
  { v: 2, l: "Painful" },
];

const PARQ_ITEMS: Array<{ key: keyof IntakeState["parq"]; label: string }> = [
  { key: "heartCondition", label: "I have a diagnosed heart condition" },
  { key: "chestPainAtRest", label: "I have had chest pain at rest in the last month" },
  { key: "chestPainWithExertion", label: "I have had chest pain during physical activity in the last month" },
  { key: "losesBalance", label: "I lose balance from dizziness or have lost consciousness" },
  { key: "boneOrJoint", label: "I have a bone/joint problem made worse by activity" },
  { key: "bloodPressureMeds", label: "I am on blood pressure or heart medication" },
  { key: "otherReason", label: "I have another reason physical activity may be unsafe for me" },
];

const RED_FLAG_ITEMS: Array<{ key: keyof IntakeState["redFlags"]; label: string }> = [
  { key: "unrelentingNightPain", label: "Unrelenting night pain (not relieved by changing position)" },
  { key: "bowelOrBladderChange", label: "Recent change in bowel or bladder control" },
  { key: "saddleAnesthesia", label: "Numbness in the saddle or inner-thigh area" },
  { key: "progressiveWeakness", label: "Progressive weakness or foot drop in a limb" },
  { key: "unexplainedWeightLoss", label: "Unexplained weight loss with persistent pain" },
  { key: "recentTrauma", label: "Recent significant trauma or fall" },
  { key: "feverWithBackPain", label: "Fever or chills with back pain" },
];

interface IntakeState {
  primaryRegion: Region;
  painRegions: PainRegionState[];
  odi: { painIntensity: number; personalCare: number; lifting: number; walking: number; sleeping: number };
  movement: { overheadReach: number; deepSquat: number; forwardBend: number; singleLegStance: number; rotation: number };
  parq: { heartCondition: boolean; chestPainAtRest: boolean; chestPainWithExertion: boolean; losesBalance: boolean; boneOrJoint: boolean; bloodPressureMeds: boolean; otherReason: boolean };
  redFlags: { unrelentingNightPain: boolean; bowelOrBladderChange: boolean; saddleAnesthesia: boolean; progressiveWeakness: boolean; unexplainedWeightLoss: boolean; recentTrauma: boolean; feverWithBackPain: boolean };
  goal: string;
  trainingExperience: "none" | "beginner" | "intermediate" | "advanced";
  daysPerWeek: number;
  underCareOfClinician: boolean;
  clinicianNote: string;
}

const initialState: IntakeState = {
  primaryRegion: "back_lower",
  painRegions: [{ region: "back_lower", nprs: 4, onsetWeeks: 4, aggravatedBy: "", relievedBy: "" }],
  odi: { painIntensity: 0, personalCare: 0, lifting: 0, walking: 0, sleeping: 0 },
  movement: { overheadReach: 0, deepSquat: 0, forwardBend: 0, singleLegStance: 0, rotation: 0 },
  parq: { heartCondition: false, chestPainAtRest: false, chestPainWithExertion: false, losesBalance: false, boneOrJoint: false, bloodPressureMeds: false, otherReason: false },
  redFlags: { unrelentingNightPain: false, bowelOrBladderChange: false, saddleAnesthesia: false, progressiveWeakness: false, unexplainedWeightLoss: false, recentTrauma: false, feverWithBackPain: false },
  goal: "",
  trainingExperience: "beginner",
  daysPerWeek: 3,
  underCareOfClinician: false,
  clinicianNote: "",
};

interface Review {
  odiScore: number;
  avgPain: number;
  redFlagReasons: string[];
  parqFlags: string[];
  tier: "isometric_only" | "regression" | "moderate" | "loaded";
  cleared: boolean;
  gateMessage: string;
}

interface GeneratedProgram {
  name: string;
  description: string;
  daysPerWeek: number;
  totalWeeks: number;
  type: string;
  workouts: Array<{
    dayNumber: number;
    dayLabel: string;
    exercises: Array<{ name: string; muscleGroup: string; equipment: string; sets: number; reps: string; rpe: number | null; restTime: string; notes: string }>;
  }>;
}

const TIER_LABEL: Record<Review["tier"], string> = {
  isometric_only: "Isometric / pain-free ROM only",
  regression: "Regression — light, controlled",
  moderate: "Moderate — bodyweight & light load",
  loaded: "Loaded — full hypertrophy structure",
};

export default function RehabIntake() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [state, setState] = useState<IntakeState>(initialState);
  const [review, setReview] = useState<Review | null>(null);
  const [program, setProgram] = useState<GeneratedProgram | null>(null);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/rehab-program/generate", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      });
      const data = await res.json();
      if (!res.ok) {
        const err: any = new Error(data?.message || "Failed to generate rehab program");
        err.review = data?.review;
        throw err;
      }
      return data as { program: GeneratedProgram; review: Review };
    },
    onSuccess: ({ program, review }) => {
      setReview(review);
      setProgram(program);
      toast({ title: "Rehab plan ready", description: `Tier: ${TIER_LABEL[review.tier]}` });
    },
    onError: (e: any) => {
      if (e?.review) setReview(e.review);
      setProgram(null);
      toast({ title: "Action required", description: e.message, variant: "destructive" });
    },
  });

  const importMutation = useMutation({
    mutationFn: async (p: GeneratedProgram) => {
      const res = await apiRequest("POST", "/api/programs/import", p);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/programs"] });
      toast({ title: "Rehab program saved", description: "Find it in your Programs list." });
      setLocation("/programs");
    },
    onError: (e: Error) => {
      toast({ title: "Could not save program", description: e.message, variant: "destructive" });
    },
  });

  function setPainRegion(idx: number, patch: Partial<PainRegionState>) {
    setState((s) => ({
      ...s,
      painRegions: s.painRegions.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  }

  function addPainRegion() {
    setState((s) => ({
      ...s,
      painRegions: [...s.painRegions, { region: "other", nprs: 3, onsetWeeks: 2, aggravatedBy: "", relievedBy: "" }],
    }));
  }

  function removePainRegion(idx: number) {
    setState((s) => ({
      ...s,
      painRegions: s.painRegions.length > 1 ? s.painRegions.filter((_, i) => i !== idx) : s.painRegions,
    }));
  }

  const anyRedFlag = Object.values(state.redFlags).some(Boolean);
  const anyParq = Object.values(state.parq).some(Boolean);

  return (
    <div className="pb-24 max-w-2xl mx-auto">
      <div className="p-4 space-y-1">
        <Button variant="ghost" size="sm" onClick={() => setLocation("/programs")} data-testid="button-back-rehab">
          <ArrowLeft className="h-4 w-4 mr-1" /> Programs
        </Button>
        <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-rehab-title">
          <Stethoscope className="h-6 w-6" /> Rehab Intake
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="text-rehab-subtitle">
          A few screening questions, then a conservative plan that pauses when pain rises. It isn't a diagnosis and doesn't replace a physical therapist.
        </p>
        <p className="text-[11px] text-muted-foreground pt-1">
          Built on PAR-Q+ (CSEP 2017), NPRS (Hawker 2011), Modified Oswestry (Fairbank 2000), and SFMA-style self-report (Cook et al. 2014). This is a screening tool, not a diagnosis.
        </p>
      </div>

      <div className="space-y-4 px-4">
        {/* Task #269 — Sub-pathway awareness card. Specialised rehab
            sub-pathways (Post-ACL, Postpartum-DRA) are coach-assigned
            from the coach client view; intake covers the general
            pain-region screen below. */}
        <Card data-testid="card-rehab-subpathway-info">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" /> Specialised sub-pathways
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground space-y-1">
            <p>
              If your coach has flagged you for a specialised rehab sub-pathway,
              {brandName()} layers extra structure on top of this intake:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              <li><strong>Post-ACL</strong> — jump/run/agility lockout until LSI ≥ 90% and H:Q ≥ 60% are recorded.</li>
              <li><strong>Postpartum DRA</strong> — 4-phase loading model (Breath → Bodyweight → Loaded → High-impact), criteria-gated promotions.</li>
            </ul>
            <p>Your dashboard will show the active sub-pathway and what's allowed in your current phase.</p>
          </CardContent>
        </Card>
        {/* ─────────────── Red flags ─────────────── */}
        <Card data-testid="card-red-flags">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" /> Red flag screen
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">Check any that apply. Any check routes you to a physical therapist or physician before {brandName()} will generate a plan.</p>
            {RED_FLAG_ITEMS.map((it) => (
              <label key={it.key} className="flex items-start gap-2 text-sm" data-testid={`label-redflag-${it.key}`}>
                <Checkbox
                  checked={state.redFlags[it.key]}
                  onCheckedChange={(v) => setState((s) => ({ ...s, redFlags: { ...s.redFlags, [it.key]: !!v } }))}
                  data-testid={`checkbox-redflag-${it.key}`}
                />
                <span>{it.label}</span>
              </label>
            ))}
            {anyRedFlag && (
              <p className="text-xs text-destructive font-medium" data-testid="text-redflag-warning">
                One or more red flags reported. Please consult a licensed Physical Therapist or physician before continuing.
              </p>
            )}
          </CardContent>
        </Card>

        {/* ─────────────── PAR-Q+ ─────────────── */}
        <Card data-testid="card-parq">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">PAR-Q+ medical readiness</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {PARQ_ITEMS.map((it) => (
              <label key={it.key} className="flex items-start gap-2 text-sm" data-testid={`label-parq-${it.key}`}>
                <Checkbox
                  checked={state.parq[it.key]}
                  onCheckedChange={(v) => setState((s) => ({ ...s, parq: { ...s.parq, [it.key]: !!v } }))}
                  data-testid={`checkbox-parq-${it.key}`}
                />
                <span>{it.label}</span>
              </label>
            ))}
            {anyParq && (
              <p className="text-xs text-amber-600 dark:text-amber-400 font-medium" data-testid="text-parq-warning">
                Medical clearance required from your physician before {brandName()} generates a loaded plan.
              </p>
            )}
          </CardContent>
        </Card>

        {/* ─────────────── Painful regions ─────────────── */}
        <Card data-testid="card-pain-regions">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Painful regions (NPRS 0–10)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label className="text-xs">Primary painful region</Label>
              <Select value={state.primaryRegion} onValueChange={(v) => setState((s) => ({ ...s, primaryRegion: v as Region }))}>
                <SelectTrigger aria-label="Primary region" className="mt-1" data-testid="select-primary-region"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(REGION_LABELS) as Region[]).map((r) => (
                    <SelectItem key={r} value={r}>{REGION_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            {state.painRegions.map((p, idx) => (
              <div key={idx} className="space-y-3 border rounded-md p-3" data-testid={`block-pain-region-${idx}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1">
                    <Label className="text-xs">Region</Label>
                    <Select value={p.region} onValueChange={(v) => setPainRegion(idx, { region: v as Region })}>
                      <SelectTrigger aria-label="Body region" className="mt-1" data-testid={`select-region-${idx}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(REGION_LABELS) as Region[]).map((r) => (
                          <SelectItem key={r} value={r}>{REGION_LABELS[r]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {state.painRegions.length > 1 && (
                    <Button variant="ghost" size="sm" onClick={() => removePainRegion(idx)} data-testid={`button-remove-region-${idx}`}>Remove</Button>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Pain right now</Label>
                    <span className="text-xs font-mono" data-testid={`text-nprs-${idx}`}>{p.nprs}/10</span>
                  </div>
                  <Slider min={0} max={10} step={1} value={[p.nprs]} onValueChange={(v) => setPainRegion(idx, { nprs: v[0] ?? 0 })} className="mt-2" aria-label="Pain from 0 to 10" data-testid={`slider-nprs-${idx}`} />
                </div>

                <div>
                  <Label className="text-xs">Onset (weeks ago)</Label>
                  <Input type="number" min={0} max={520} value={p.onsetWeeks} onChange={(e) => setPainRegion(idx, { onsetWeeks: Math.max(0, parseInt(e.target.value || "0", 10)) })} className="mt-1" aria-label="Weeks since it started" data-testid={`input-onset-${idx}`} />
                </div>

                <div>
                  <Label className="text-xs">Aggravated by</Label>
                  <Input value={p.aggravatedBy} placeholder="e.g. sitting > 30 min, squatting" onChange={(e) => setPainRegion(idx, { aggravatedBy: e.target.value })} className="mt-1" data-testid={`input-aggravated-${idx}`} />
                </div>

                <div>
                  <Label className="text-xs">Relieved by</Label>
                  <Input value={p.relievedBy} placeholder="e.g. walking, ice" onChange={(e) => setPainRegion(idx, { relievedBy: e.target.value })} className="mt-1" data-testid={`input-relieved-${idx}`} />
                </div>
              </div>
            ))}

            <Button variant="outline" size="sm" onClick={addPainRegion} data-testid="button-add-region">+ Add another region</Button>
          </CardContent>
        </Card>

        {/* ─────────────── Modified ODI ─────────────── */}
        <Card data-testid="card-odi">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Functional limitation (Modified ODI)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {ODI_ITEMS.map((it) => (
              <div key={it.key}>
                <Label className="text-xs">{it.label}</Label>
                <Select value={String(state.odi[it.key])} onValueChange={(v) => setState((s) => ({ ...s, odi: { ...s.odi, [it.key]: parseInt(v, 10) } }))}>
                  <SelectTrigger aria-label="Answer" className="mt-1" data-testid={`select-odi-${it.key}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ODI_OPTIONS.map((o) => <SelectItem key={o.v} value={String(o.v)}>{o.l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* ─────────────── Movement screen ─────────────── */}
        <Card data-testid="card-movement">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Movement self-report</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {MOVEMENT_ITEMS.map((it) => (
              <div key={it.key}>
                <Label className="text-xs">{it.label}</Label>
                <Select value={String(state.movement[it.key])} onValueChange={(v) => setState((s) => ({ ...s, movement: { ...s.movement, [it.key]: parseInt(v, 10) } }))}>
                  <SelectTrigger aria-label="Movement" className="mt-1" data-testid={`select-movement-${it.key}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MOVEMENT_OPTIONS.map((o) => <SelectItem key={o.v} value={String(o.v)}>{o.l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* ─────────────── Goal & context ─────────────── */}
        <Card data-testid="card-context">
          <CardHeader className="pb-2"><CardTitle className="text-base">Your goal & context</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label className="text-xs">What do you want to be able to do again?</Label>
              <Textarea value={state.goal} onChange={(e) => setState((s) => ({ ...s, goal: e.target.value }))} placeholder="e.g. run pain-free for 30 min, deadlift bodyweight, pick up my child without back pain" className="mt-1" data-testid="textarea-goal" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Training experience</Label>
                <Select value={state.trainingExperience} onValueChange={(v) => setState((s) => ({ ...s, trainingExperience: v as IntakeState["trainingExperience"] }))}>
                  <SelectTrigger aria-label="Training experience" className="mt-1" data-testid="select-experience"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="beginner">Beginner</SelectItem>
                    <SelectItem value="intermediate">Intermediate</SelectItem>
                    <SelectItem value="advanced">Advanced</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Days per week</Label>
                <Select value={String(state.daysPerWeek)} onValueChange={(v) => setState((s) => ({ ...s, daysPerWeek: parseInt(v, 10) }))}>
                  <SelectTrigger aria-label="Days per week" className="mt-1" data-testid="select-days"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[2, 3, 4, 5].map((d) => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <label className="flex items-start gap-2 text-sm" data-testid="label-clinician">
              <Checkbox
                checked={state.underCareOfClinician}
                onCheckedChange={(v) => setState((s) => ({ ...s, underCareOfClinician: !!v }))}
                data-testid="checkbox-clinician"
              />
              <span>I'm currently under the care of a Physical Therapist, physician, or licensed clinician.</span>
            </label>

            {state.underCareOfClinician && (
              <div>
                <Label className="text-xs">Clinician note (restrictions, diagnosis, instructions)</Label>
                <Textarea value={state.clinicianNote} onChange={(e) => setState((s) => ({ ...s, clinicianNote: e.target.value }))} placeholder="e.g. Dr. Smith — L4-L5 disc bulge, no axial loading > 50% BW, prefers hip-hinge progressions" className="mt-1" data-testid="textarea-clinician-note" />
              </div>
            )}
          </CardContent>
        </Card>

        {/* ─────────────── Submit ─────────────── */}
        <Button
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending || !state.goal.trim()}
          className="w-full"
          size="lg"
          data-testid="button-generate-rehab"
        >
          {generateMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
          Generate my rehab plan
        </Button>

        {/* ─────────────── Review & program ─────────────── */}
        {review && (
          <Card data-testid="card-review">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                {review.cleared ? <ShieldCheck className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-destructive" />}
                Review
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary" data-testid="badge-tier">Tier: {TIER_LABEL[review.tier]}</Badge>
                <Badge variant="outline" data-testid="badge-odi">ODI: {review.odiScore}/100</Badge>
                <Badge variant="outline" data-testid="badge-pain">Avg pain: {review.avgPain.toFixed(1)}/10</Badge>
              </div>
              <p className="text-sm" data-testid="text-gate-message">{review.gateMessage}</p>
              {review.redFlagReasons.length > 0 && (
                <div data-testid="block-redflag-reasons">
                  <p className="text-xs font-semibold text-destructive mt-2">Red flags reported:</p>
                  <ul className="list-disc pl-5 text-xs text-muted-foreground">
                    {review.redFlagReasons.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                </div>
              )}
              {review.parqFlags.length > 0 && (
                <div data-testid="block-parq-reasons">
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-2">PAR-Q+ flags requiring clearance:</p>
                  <ul className="list-disc pl-5 text-xs text-muted-foreground">
                    {review.parqFlags.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {program && (
          <Card data-testid="card-program">
            <CardHeader className="pb-2">
              <CardTitle className="text-base" data-testid="text-program-name">{program.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground" data-testid="text-program-desc">{program.description}</p>
              <div className="text-xs text-muted-foreground">{program.totalWeeks} weeks · {program.daysPerWeek} days/week</div>
              <div className="space-y-3">
                {program.workouts.map((w, wi) => (
                  <div key={wi} data-testid={`block-program-day-${wi}`}>
                    <h4 className="text-sm font-semibold mb-1">Day {w.dayNumber}: {w.dayLabel}</h4>
                    <ul className="space-y-1">
                      {w.exercises.map((ex, ei) => (
                        <li key={ei} className="text-xs text-muted-foreground" data-testid={`text-program-exercise-${wi}-${ei}`}>
                          <span className="text-foreground font-medium">{ex.name}</span> — {ex.sets}×{ex.reps}
                          {ex.rpe ? ` @RPE ${ex.rpe}` : ""} · {ex.equipment}
                          {ex.notes ? <div className="opacity-70">↳ {ex.notes}</div> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <Button
                onClick={() => importMutation.mutate(program)}
                disabled={importMutation.isPending}
                className="w-full"
                data-testid="button-save-rehab-program"
              >
                {importMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Save as a program
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
