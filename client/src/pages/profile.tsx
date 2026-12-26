/**
 * client/src/pages/profile.tsx
 *
 * Page: Profile. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { WEARABLES_ENABLED } from "@shared/features";
import { brandName } from "@/lib/tenant";
import { GOAL_PROFILES, PICKABLE_TRAINING_GOALS, goalOfProfile, isClinicalPathway, secondaryGoalOf, secondaryGoalOptions, secondaryGoalSummary, secondaryGoalCalorieNote, type TrainingGoalKey } from "@shared/training-goals";
import { EquipmentScanner } from "@/components/equipment-scanner";
import { EQUIPMENT_INFO, EQUIPMENT_TOKENS } from "@shared/equipment";
import { useState, useMemo, useEffect, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetFooter } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { lbToKg, kgToLb } from "@/lib/units";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { PATHWAYS, PATHWAY_KEYS, type PathwayKey, pathwayInk } from "@shared/pathways";
import { resolveUiMode, type UiMode } from "@shared/ui-mode";
import { useSubscription, getTierLabel, getTierColor } from "@/hooks/use-subscription";
import { C, Ic, Label as VLabel, Num, ThinBar, Dots, tint } from "@/lib/volt";
import { SKINS } from "@/lib/skins";
import { useSkin } from "@/lib/theme";
import GoalSliders, { type GoalSlidersValue } from "@/components/onboarding/GoalSliders";
import VoltOnboarding from "@/components/onboarding/volt-onboarding";
import { computeProjection, GOAL_SUB_TYPE_META, AGGRESSIVENESS_LABELS, goalSubTypeOf, type GoalSubType } from "@/lib/goal-projection";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceDot } from "recharts";
import { asDate, todayKey } from "@/lib/dates";

interface UserProfile {
  id: number;
  name: string | null;
  age: number | null;
  sex: string | null;
  heightInches: number | null;
  currentWeightLb: number | null;
  bodyFatPercent: number | null;
  activityLevel: string | null;
  goalType: string | null;
  /** Canonical training goal (`shared/training-goals.ts`); null on legacy rows. */
  trainingGoal?: string | null;
  /** Optional secondary goal (`secondaryGoalOf`); null when none. */
  secondaryGoal?: string | null;
  /** Training days a week she said she can give (secondary-goal dose). */
  daysPerWeek?: number | null;
  pathway: PathwayKey | null;
  targetWeightLb: number | null;
  targetTimelineWeeks: number | null;
  recommendedCalories: number | null;
  recommendedProteinG: number | null;
  recommendedCarbsG: number | null;
  recommendedFatG: number | null;
  recommendedProgramId: number | null;
  onboardingCompleted: boolean;
  // Coach persona (tone) — drives AI voice across surfaces.
  motivationStyle: string | null;
  coachStyle: string | null;
  // App density mode (simple/pro). Null = derive from trainingExperience.
  uiMode: string | null;
  trainingExperience: string | null;
  // Enhanced goal-setting fields
  goalSubType: GoalSubType | null;
  goalTargetValue: number | null;
  goalTargetDate: string | null;
  goalAggressiveness: number | null;
  startingWeightLb: number | null;
  startingBodyFatPercent: number | null;
  startingLeanMassLb: number | null;
  // Task #279 — Postpartum capture (only set when pathway === "postpartum").
  isBreastfeeding: boolean | null;
  postpartumStartDate: string | null;
  // Task #278 — Wedding Prep anchor date (YYYY-MM-DD).
  weddingEventDate: string | null;
  // Task #413 — Equipment environments (saved travel/home/gym kits).
  equipmentEnvironments: Array<{ id: string; name: string; equipment: string[] }> | null;
}

interface MacroResult {
  bmr: number;
  tdee: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  recommendedProgramId: number | null;
  leanMassLb: number | null;
}

interface ProgramData {
  id: number;
  name: string;
  description: string | null;
  daysPerWeek: number;
  totalWeeks: number;
  type: string;
}

const ACTIVITY_LABELS: Record<string, string> = {
  sedentary: "Sedentary (desk job, little exercise)",
  lightly_active: "Lightly Active (1-3 days/week)",
  moderately_active: "Moderately Active (3-5 days/week)",
  very_active: "Very Active (6-7 days/week)",
  extremely_active: "Extremely Active (athlete/physical job)",
};

function formatHeight(inches: number): string {
  const ft = Math.floor(inches / 12);
  const remaining = Math.round(inches % 12);
  return `${ft}'${remaining}"`;
}

// Returns the default numeric target for target-based goal sub-types.
// Called when the user has not moved the slider (goalTargetValue is null) to ensure
// a valid amount is always persisted.
function defaultGoalTarget(subType: GoalSubType, bodyFatPct?: number | null): number | null {
  if (subType === "lose_weight") return 20;
  if (subType === "lose_fat_percent") return Math.max(8, (bodyFatPct ?? 20) - 5);
  if (subType === "gain_muscle") return 10;
  return null; // recomp / maintain — no numeric target
}

// Resolve the goalTargetValue to save: use explicit value if set, else default for subtype.
function resolveGoalTargetValue(subType: GoalSubType, rawValue: number | null, bodyFatPct?: number | null): number | null {
  return rawValue !== null ? rawValue : defaultGoalTarget(subType, bodyFatPct);
}

export default function ProfilePage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data: profileData, isLoading } = useQuery<UserProfile | null>({
    queryKey: ["/api/profile"],
  });
  const profile = profileData ?? null;

  const { data: programs } = useQuery<ProgramData[]>({
    queryKey: ["/api/programs"],
  });

  const showOnboarding = !isLoading && (!profile || !profile.onboardingCompleted);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-40 w-full rounded-md" />
        <Skeleton className="h-40 w-full rounded-md" />
      </div>
    );
  }

  if (showOnboarding) {
    // Task #382 — Aithōs-styled onboarding flow (3 phases: Core → Bridge →
    // optional Deep Profile → Generating). The legacy 6-step OnboardingFlow
    // function is retained below as dead code for the moment so its imports
    // (programs, MacroResult, etc.) keep type-checking — it will be removed
    // in a follow-up cleanup.
    return <VoltOnboarding existingProfile={profile} />;
  }

  return <ProfileDashboard profile={profile!} programs={programs || []} />;
}

function OnboardingFlow({ existingProfile, programs }: { existingProfile: UserProfile | null; programs: ProgramData[] }) {
  const [step, setStep] = useState(0);
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { weightUnit } = useUnits();
  const wDisp = (lb: number | null | undefined) =>
    lb == null ? "" : (weightUnit === "kg" ? lbToKg(lb).toFixed(1) : String(lb));
  const wParse = (v: string) => weightUnit === "kg" ? kgToLb(parseFloat(v)) : parseFloat(v);

  const [name, setName] = useState(existingProfile?.name || "");
  const [age, setAge] = useState(existingProfile?.age?.toString() || "");
  const [sex, setSex] = useState(existingProfile?.sex || "");
  const [heightFt, setHeightFt] = useState(existingProfile?.heightInches ? Math.floor(existingProfile.heightInches / 12).toString() : "");
  const [heightIn, setHeightIn] = useState(existingProfile?.heightInches ? Math.round(existingProfile.heightInches % 12).toString() : "");
  const [weight, setWeight] = useState(wDisp(existingProfile?.currentWeightLb));
  const [bodyFat, setBodyFat] = useState(existingProfile?.bodyFatPercent?.toString() || "");
  const [activityLevel, setActivityLevel] = useState(existingProfile?.activityLevel || "");
  const [pathway, setPathway] = useState<PathwayKey | "">(existingProfile?.pathway || "");
  const [goalType, setGoalType] = useState(existingProfile?.goalType || "");
  const [targetWeight, setTargetWeight] = useState(wDisp(existingProfile?.targetWeightLb));
  const [macroResult, setMacroResult] = useState<MacroResult | null>(null);
  // Task #279 — Postpartum-only capture. Not persisted at all when pathway
  // is anything else; the save mutation only forwards the fields when the
  // postpartum pathway is selected.
  const [isBreastfeeding, setIsBreastfeeding] = useState<boolean>(
    existingProfile?.isBreastfeeding ?? true,
  );
  const [postpartumStartDate, setPostpartumStartDate] = useState<string>(
    existingProfile?.postpartumStartDate ?? "",
  );
  // Task #278 — Wedding Prep anchor date capture (YYYY-MM-DD). Only sent
  // when the wedding pathway is selected; otherwise nulled out so a
  // pathway switch clears stale anchors instead of leaving them behind.
  const [weddingEventDate, setWeddingEventDate] = useState<string>(
    existingProfile?.weddingEventDate ?? "",
  );
  // Task #300 — Intrapartum (prenatal) due date (EDD, YYYY-MM-DD). Drives
  // the trimester trigger and only forwarded when pathway === intrapartum.
  const [dueDate, setDueDate] = useState<string>(
    (existingProfile as { dueDate?: string | null })?.dueDate ?? "",
  );

  // Enhanced goal state
  const [goalSliders, setGoalSliders] = useState<GoalSlidersValue>({
    goalSubType: existingProfile?.goalSubType || existingProfile?.goalType ? goalSubTypeOf(existingProfile) : "lose_weight",
    goalTargetValue: existingProfile?.goalTargetValue ?? null,
    goalTargetDate: existingProfile?.goalTargetDate ? new Date(existingProfile.goalTargetDate) : null,
    goalAggressiveness: existingProfile?.goalAggressiveness ?? 3,
    goalType: existingProfile?.goalType ?? "lose_fat",
  });

  const calcMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/profile/calculate-macros", data);
      return res.json();
    },
    onSuccess: (data: MacroResult) => {
      setMacroResult(data);
      setStep(5);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/profile", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "Profile saved!", description: "Your personalized plan is ready." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const totalSteps = 6;
  const heightInches = (parseInt(heightFt) || 0) * 12 + (parseInt(heightIn) || 0);

  // Pathway implies a default goal type so legacy macro/program logic still works.
  const PATHWAY_TO_GOAL: Record<PathwayKey, string> = {
    fatLoss: "lose_fat",
    hypertrophy: "gain_muscle",
    recomp: "recomp",
    rehab: "maintain",
    wedding: "lose_fat",
    intrapartum: "maintain",
    postpartum: "recomp",
    healthspan: "maintain",
  };

  const canAdvanceStep = (s: number) => {
    switch (s) {
      case 0: return name.trim().length > 0 && age && sex;
      case 1: return heightFt && weight;
      case 2: return activityLevel;
      case 3: return pathway;
      case 4: return !!goalSliders.goalSubType;
      default: return true;
    }
  };

  // When pathway changes, pre-fill goalType (user can still override on step 4).
  const selectPathway = (p: PathwayKey) => {
    setPathway(p);
    const derivedGoal = PATHWAY_TO_GOAL[p];
    if (!goalType) setGoalType(derivedGoal);
    // Also sync goalSliders subtype if it hasn't been customised.
    const subTypeMap: Record<string, GoalSubType> = {
      lose_fat: "lose_weight", gain_muscle: "gain_muscle", recomp: "recomp", maintain: "maintain",
    };
    if (subTypeMap[derivedGoal]) {
      setGoalSliders(prev => ({ ...prev, goalSubType: subTypeMap[derivedGoal], goalType: derivedGoal }));
    }
  };

  const handleNext = () => {
    if (step === 4) {
      const activeGoalType = goalSliders.goalType || GOAL_SUB_TYPE_META[goalSliders.goalSubType].baseGoalType;
      setGoalType(activeGoalType);
      const wt = wParse(weight);
      const bfNum = bodyFat ? parseFloat(bodyFat) : undefined;
      // Normalize goalTargetValue — use default if user never moved the slider
      const resolvedTV = resolveGoalTargetValue(goalSliders.goalSubType, goalSliders.goalTargetValue, bfNum);
      // Sync resolved value into slider state so handleFinish uses it too
      if (resolvedTV !== goalSliders.goalTargetValue) {
        setGoalSliders(prev => ({ ...prev, goalTargetValue: resolvedTV }));
      }
      // Convert amount-based target to absolute targetWeightLb for macro calc
      let computedTargetWeightLb: number | undefined;
      if (resolvedTV != null) {
        if (goalSliders.goalSubType === "lose_weight") computedTargetWeightLb = wt - resolvedTV;
        else if (goalSliders.goalSubType === "gain_muscle") computedTargetWeightLb = wt + resolvedTV;
      }
      computedTargetWeightLb = computedTargetWeightLb ?? (targetWeight ? wParse(targetWeight) : undefined);
      calcMutation.mutate({
        sex,
        age: parseInt(age),
        heightInches,
        currentWeightLb: wt,
        bodyFatPercent: bodyFat ? parseFloat(bodyFat) : undefined,
        activityLevel,
        goalType: activeGoalType,
        targetWeightLb: computedTargetWeightLb,
        aggressiveness: goalSliders.goalAggressiveness,
        // The pathway chosen in this wizard, so the recommended program it
        // previews is the one the save keeps (a switch to rehab previewed a
        // barbell template that the save then dropped).
        pathway: pathway || null,
      });
    } else {
      setStep(s => s + 1);
    }
  };

  const handleFinish = () => {
    if (!macroResult) return;
    // Task #279 — Without a delivery date the engine has no way to compute
    // months postpartum, so the lactation banding + weeks 0-6 core lock
    // both silently fall through to the "no add" branch. Require it now
    // so banding is deterministic from the moment the profile is saved.
    if (pathway === "postpartum" && !postpartumStartDate) {
      toast({
        title: "Add your delivery date",
        description: "We need your delivery date to stage postpartum nutrition and the weeks 0-6 core return.",
        variant: "destructive",
      });
      return;
    }
    // Task #278 — Without an event date the Wedding Prep peaking calendar
    // has nothing to reverse-engineer from; force the field rather than
    // letting the athlete onboard onto a labelled-only pathway.
    if (pathway === "wedding" && !weddingEventDate) {
      toast({
        title: "Add your event date",
        description: "We reverse-engineer your peaking block from this date — Wedding Prep needs it to schedule the final 1–2 weeks correctly.",
        variant: "destructive",
      });
      return;
    }
    const wt = wParse(weight);
    const bf = bodyFat ? parseFloat(bodyFat) : undefined;
    const leanMass = (wt && bf) ? +(wt * (1 - bf / 100)).toFixed(1) : undefined;
    // Normalize: ensure goalTargetValue is never null for target-based subtypes
    const resolvedTV = resolveGoalTargetValue(goalSliders.goalSubType, goalSliders.goalTargetValue, bf);
    let computedTargetWeightLb: number | undefined;
    if (resolvedTV != null) {
      if (goalSliders.goalSubType === "lose_weight") computedTargetWeightLb = wt - resolvedTV;
      else if (goalSliders.goalSubType === "gain_muscle") computedTargetWeightLb = wt + resolvedTV;
    }
    computedTargetWeightLb = computedTargetWeightLb ?? (targetWeight ? wParse(targetWeight) : undefined);
    saveMutation.mutate({
      name: name.trim(),
      age: parseInt(age),
      sex,
      heightInches,
      currentWeightLb: wt,
      bodyFatPercent: bf,
      activityLevel,
      pathway: pathway || null,
      goalType: goalSliders.goalType || goalType,
      targetWeightLb: computedTargetWeightLb,
      recommendedCalories: macroResult.calories,
      recommendedProteinG: macroResult.proteinG,
      recommendedCarbsG: macroResult.carbsG,
      recommendedFatG: macroResult.fatG,
      recommendedProgramId: macroResult.recommendedProgramId,
      onboardingCompleted: true,
      // Enhanced goal fields
      goalSubType: goalSliders.goalSubType,
      goalTargetValue: resolvedTV,
      goalTargetDate: goalSliders.goalTargetDate?.toISOString() ?? null,
      goalAggressiveness: goalSliders.goalAggressiveness,
      startingWeightLb: wt,
      startingBodyFatPercent: bf,
      startingLeanMassLb: leanMass,
      // Task #279 — Only forward postpartum fields when the pathway matches.
      // For any other pathway we explicitly null them so a pathway switch
      // clears stale lactation flags rather than silently leaving them set.
      isBreastfeeding: pathway === "postpartum" ? isBreastfeeding : null,
      postpartumStartDate: pathway === "postpartum" && postpartumStartDate
        ? postpartumStartDate
        : null,
      // Task #278 — Only forward the event date when the wedding pathway is
      // active; switching pathways nulls it so we never apply a stale peak
      // window to non-Wedding athletes.
      weddingEventDate: pathway === "wedding" && weddingEventDate
        ? weddingEventDate
        : null,
      // Task #300 — Only forward the EDD when the intrapartum pathway is
      // selected. Switching pathways nulls it so we don't accidentally
      // route a non-pregnant athlete through the trimester trigger.
      dueDate: pathway === "intrapartum" && dueDate ? dueDate : null,
    });
  };

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-6 pt-2">
        <Button aria-label="Back" variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back-home">
          <Ic n="chevR" sz={18} col={C.t1} sx={{ transform: "rotate(180deg)" }} />
        </Button>
        <div>
          <h1 className="text-xl font-bold" data-testid="text-onboarding-title">Set Up Your Profile</h1>
          <p className="text-xs text-muted-foreground">Step {step + 1} of {totalSteps}</p>
        </div>
      </div>

      <div className="flex gap-1 mb-6">
        {Array.from({ length: totalSteps }).map((_, i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-all ${i <= step ? "bg-primary" : "bg-border"}`}
            data-testid={`progress-step-${i}`}
          />
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-5">
          <div className="text-center mb-6">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <Ic n="person" sz={32} col={C.volt} />
            </div>
            <h2 className="text-lg font-bold">About You</h2>
            <p className="text-sm text-muted-foreground">Let's start with the basics</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" data-testid="input-name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="age">Age</Label>
            <Input id="age" type="number" value={age} onChange={(e) => setAge(e.target.value)} placeholder="25" data-testid="input-age" />
          </div>
          <div className="space-y-2">
            <Label>Sex</Label>
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant={sex === "male" ? "default" : "outline"}
                onClick={() => setSex("male")}
                className="w-full"
                data-testid="button-sex-male"
              >Male</Button>
              <Button
                variant={sex === "female" ? "default" : "outline"}
                onClick={() => setSex("female")}
                className="w-full"
                data-testid="button-sex-female"
              >Female</Button>
            </div>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5">
          <div className="text-center mb-6">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <Ic n="ruler" sz={32} col={C.volt} />
            </div>
            <h2 className="text-lg font-bold">Your Measurements</h2>
            <p className="text-sm text-muted-foreground">Current stats help us calculate your plan</p>
          </div>
          <div className="space-y-2">
            <Label>Height</Label>
            <div className="flex gap-2">
              <div className="flex-1">
                <Input type="number" value={heightFt} onChange={(e) => setHeightFt(e.target.value)} placeholder="5" data-testid="input-height-ft" />
                <span className="text-xs text-muted-foreground">ft</span>
              </div>
              <div className="flex-1">
                <Input type="number" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} placeholder="10" data-testid="input-height-in" />
                <span className="text-xs text-muted-foreground">in</span>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="weight">Current Weight ({weightUnit})</Label>
            <Input id="weight" type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder={weightUnit === "kg" ? "79" : "175"} data-testid="input-weight" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bodyFat">Body Fat % (optional)</Label>
            <Input id="bodyFat" type="number" value={bodyFat} onChange={(e) => setBodyFat(e.target.value)} placeholder="15" data-testid="input-bodyfat" />
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <div className="text-center mb-6">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <Ic n="activity" sz={32} col={C.volt} />
            </div>
            <h2 className="text-lg font-bold">Activity Level</h2>
            <p className="text-sm text-muted-foreground">How active are you outside of training?</p>
          </div>
          <div className="space-y-2">
            {Object.entries(ACTIVITY_LABELS).map(([key, label]) => (
              <Button
                key={key}
                variant={activityLevel === key ? "default" : "outline"}
                className="w-full justify-start text-left h-auto py-3 px-4"
                onClick={() => setActivityLevel(key)}
                data-testid={`button-activity-${key}`}
              >
                <span className="text-sm">{label}</span>
              </Button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="text-center mb-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <Ic n="bolt" sz={32} col={C.volt} />
            </div>
            <h2 className="text-lg font-bold">Choose Your Pathway</h2>
            <p className="text-sm text-muted-foreground">Pick the program family that fits your situation. You can change this later.</p>
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {PATHWAY_KEYS.map((key) => {
              const def = PATHWAYS[key];
              const isActive = pathway === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectPathway(key)}
                  className={`text-left rounded-xl border p-3.5 transition-all ${isActive ? "border-2" : "border-border/60 hover:border-border"}`}
                  style={isActive ? { borderColor: def.color, backgroundColor: `${def.color}10` } : undefined}
                  data-testid={`button-pathway-${key}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: def.color }}
                      />
                      <span className="text-sm font-bold uppercase tracking-wide">{def.label}</span>
                    </div>
                    {def.badge && (
                      <span style={{
                        fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
                        textTransform: "uppercase", padding: "2px 6px",
                        color: def.color, border: `1px solid ${def.color}`,
                        background: "transparent",
                        fontFamily: "var(--font-sans)",
                      }}>
                        {def.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mb-1">{def.tagline}</p>
                  <p className="text-[10px] text-muted-foreground">{def.idealFor}</p>
                  {isActive && def.contraindications.length > 0 && (
                    <p className="text-[10px] mt-1.5" style={{ color: C.amber }}>
                      Avoids: {def.contraindications.join(", ")}.
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-5">
          <div className="text-center mb-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <Ic n="trophy" sz={32} col={C.volt} />
            </div>
            <h2 className="text-lg font-bold">Your Goal</h2>
            <p className="text-sm text-muted-foreground">Pick a target and set your pace</p>
          </div>
          <GoalSliders
            currentWeightLb={wParse(weight) || 175}
            bodyFatPercent={bodyFat ? parseFloat(bodyFat) : null}
            value={goalSliders}
            onChange={setGoalSliders}
          />
          {pathway === "wedding" && (
            <div
              className="space-y-3"
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: `2px solid ${PATHWAYS.wedding.color}`,
                padding: 16,
              }}
              data-testid="card-wedding-onboarding"
            >
              <VLabel>Your Event Date</VLabel>
              <p className="text-xs text-muted-foreground">
                We reverse-engineer your training calendar from this date — the
                final 1–2 weeks switch to a peaking block automatically so you
                arrive feeling sharp instead of fatigued.
              </p>
              <div className="space-y-2">
                <label className="text-xs font-medium" htmlFor="input-wedding-event-date">
                  Event date
                </label>
                <input
                  id="input-wedding-event-date"
                  type="date"
                  value={weddingEventDate}
                  onChange={(e) => setWeddingEventDate(e.target.value)}
                  min={todayKey()}
                  className="w-full bg-background border border-border rounded px-3 py-2 text-sm"
                  data-testid="input-wedding-event-date"
                />
              </div>
            </div>
          )}
          {pathway === "postpartum" && (
            <div
              className="space-y-3"
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: `2px solid ${C.volt}`,
                padding: 16,
              }}
              data-testid="card-postpartum-onboarding"
            >
              <VLabel>Postpartum Details</VLabel>
              <p className="text-xs text-muted-foreground">
                We use these to stage your core return and to add the right
                lactation calories &amp; protein floor to your plan.
              </p>
              <div className="space-y-2">
                <label className="text-xs font-medium" htmlFor="input-postpartum-start-date">
                  Delivery date
                </label>
                <input
                  id="input-postpartum-start-date"
                  type="date"
                  value={postpartumStartDate}
                  onChange={(e) => setPostpartumStartDate(e.target.value)}
                  max={todayKey()}
                  className="w-full bg-background border border-border rounded px-3 py-2 text-sm"
                  data-testid="input-postpartum-start-date"
                />
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <div className="text-sm font-medium">Currently breastfeeding</div>
                  <div className="text-xs text-muted-foreground">
                    Adds +500 kcal (0–6 mo) or +400 kcal (6–12 mo) and lifts the protein floor.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBreastfeeding((v) => !v)}
                  className={`px-3 py-1.5 text-xs rounded border ${isBreastfeeding ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border"}`}
                  data-testid="button-toggle-breastfeeding"
                  aria-pressed={isBreastfeeding}
                >
                  {isBreastfeeding ? "Yes" : "No"}
                </button>
              </div>
            </div>
          )}
          {/* Task #300 — Intrapartum (prenatal) onboarding card. The
              trimester trigger reads dueDate to route the athlete between
              T1 base, T2/T3 modifications, and the pelvic biomechanics
              block in the last 4 weeks. */}
          {pathway === "intrapartum" && (
            <div
              className="space-y-3"
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: `2px solid ${PATHWAYS.intrapartum?.color ?? C.volt}`,
                padding: 16,
              }}
              data-testid="card-intrapartum-onboarding"
            >
              <VLabel>Pregnancy Details</VLabel>
              <p className="text-xs text-muted-foreground">
                We use your due date to stage trimester-specific
                modifications — supine position changes, balance work,
                and a final pelvic biomechanics block in the last 4
                weeks. Your coach will see ACOG screening prompts before
                each phase auto-progresses.
              </p>
              <div className="space-y-2">
                <label className="text-xs font-medium" htmlFor="input-due-date">
                  Estimated due date (EDD)
                </label>
                <input
                  id="input-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  min={todayKey()}
                  className="w-full bg-background border border-border rounded px-3 py-2 text-sm"
                  data-testid="input-due-date"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {step === 5 && macroResult && (
        <div className="space-y-5">
          <div className="text-center mb-4">
            <div
              className="mx-auto w-16 h-16 flex items-center justify-center mb-3"
              style={{ background: tint(C.emerald, 12), border: `1px solid ${tint(C.emerald, 24)}` }}
            >
              <Ic n="check" sz={32} col={C.emerald} />
            </div>
            <h2 className="text-lg font-bold">Your Personalized Plan</h2>
            <p className="text-sm text-muted-foreground">Based on your goals and measurements</p>
          </div>

          <div style={{
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderLeft: `2px solid ${C.volt}`, padding: 16,
          }}>
            <VLabel style={{ marginBottom: 12 }}>Daily Macros</VLabel>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, background: C.seam }}>
              <div style={{ background: tint(C.volt, 6), padding: 12, textAlign: "center" }}>
                <Ic n="fire" sz={14} col={C.volt} />
                <div data-testid="text-rec-calories" style={{ marginTop: 4 }}>
                  <Num size={22} color={C.t1}>{macroResult.calories}</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 10, fontFamily: "var(--font-sans)" }}>Calories</div>
              </div>
              <div style={{ background: tint(C.volt, 6), padding: 12, textAlign: "center" }}>
                <Ic n="bolt" sz={14} col={C.volt} />
                <div data-testid="text-rec-protein" style={{ marginTop: 4 }}>
                  <Num size={22} color={C.t1}>{macroResult.proteinG}g</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 10, fontFamily: "var(--font-sans)" }}>Protein</div>
              </div>
              <div style={{ background: C.ink2, padding: 12, textAlign: "center" }}>
                <div data-testid="text-rec-carbs">
                  <Num size={20} color={C.t2}>{macroResult.carbsG}g</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 10, fontFamily: "var(--font-sans)" }}>Carbs</div>
              </div>
              <div style={{ background: C.ink2, padding: 12, textAlign: "center" }}>
                <div data-testid="text-rec-fat">
                  <Num size={20} color={C.t2}>{macroResult.fatG}g</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 10, fontFamily: "var(--font-sans)" }}>Fat</div>
              </div>
            </div>
            <div style={{
              display: "flex", justifyContent: "space-between",
              fontSize: 11, color: C.t4, paddingTop: 10, marginTop: 10,
              borderTop: `1px solid ${C.seam}`, fontFamily: "var(--font-sans)",
            }}>
              <span>BMR: {macroResult.bmr} cal</span>
              <span>TDEE: {macroResult.tdee} cal</span>
              {macroResult.leanMassLb && <span>Lean: {weightUnit === "kg" ? lbToKg(macroResult.leanMassLb).toFixed(1) : macroResult.leanMassLb} {weightUnit}</span>}
            </div>
          </div>

          {macroResult.recommendedProgramId && programs.length > 0 && (
            <div style={{
              background: C.ink2, border: `1px solid ${C.seam}`,
              borderLeft: `2px solid ${C.volt}`, padding: 16,
            }}>
              <VLabel style={{ marginBottom: 10 }}>Recommended Program</VLabel>
              {(() => {
                const prog = programs.find(p => p.id === macroResult.recommendedProgramId);
                if (!prog) return null;
                return (
                  <div data-testid="card-recommended-program" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{
                      width: 40, height: 40, background: tint(C.volt, 10),
                      border: `1px solid ${tint(C.volt, 20)}`, flexShrink: 0,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <Ic n="bolt" sz={18} col={C.volt} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: C.t1, fontSize: 14, fontWeight: 600, fontFamily: "var(--font-sans)" }}>{prog.name}</div>
                      <div style={{ color: C.t4, fontSize: 10, fontFamily: "var(--font-sans)" }}>{prog.daysPerWeek}x/week · {prog.totalWeeks} weeks</div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          <Button
            className="w-full"
            size="lg"
            onClick={handleFinish}
            disabled={saveMutation.isPending}
            data-testid="button-finish-onboarding"
          >
            {saveMutation.isPending ? "Saving..." : "Save & Get Started"}
          </Button>
        </div>
      )}

      {step < 5 && (
        <div className="flex gap-3 mt-8">
          {step > 0 && (
            <Button variant="outline" onClick={() => setStep(s => s - 1)} data-testid="button-prev-step">
<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Ic n="chevR" sz={14} col="currentColor" sx={{ transform: "rotate(180deg)" }} /> Back</span>
            </Button>
          )}
          <Button
            className="flex-1"
            onClick={handleNext}
            disabled={!canAdvanceStep(step) || calcMutation.isPending}
            data-testid="button-next-step"
          >
            {step === 4 ? (calcMutation.isPending ? "Calculating..." : "Calculate My Plan") : "Next"}
            {step < 4 && <Ic n="chevR" sz={14} col="currentColor" sx={{ marginLeft: 4 }} />}
          </Button>
        </div>
      )}
    </div>
  );
}

// Task #414 — Default shift-schedule selector. Lets athletes save their
// usual rotation so the readiness engine can pre-empt heavy days even
// before the athlete remembers to flip On Shift each cycle.
const SHIFT_TYPES: { v: string; l: string }[] = [
  { v: "rotating_nights", l: "Rotating Nights" },
  { v: "fixed_nights", l: "Fixed Nights" },
  { v: "12h_days", l: "12h Days" },
  { v: "12h_nights", l: "12h Nights" },
  { v: "24h_oncall", l: "24h On-Call" },
  { v: "48h_oncall", l: "48h On-Call" },
];
function ShiftScheduleCard() {
  const { toast } = useToast();
  const q = useQuery<{
    defaultShiftSchedule: { type: string; pattern?: string | null } | null;
    currentShiftType: string | null;
    currentShiftEndsAt: string | null;
  }>({ queryKey: ["/api/shift/status"] });
  const current = q.data?.defaultShiftSchedule?.type ?? "";
  const [picked, setPicked] = useState<string>(current);
  useEffect(() => { setPicked(current); }, [current]);
  const save = useMutation({
    mutationFn: (type: string | null) => apiRequest("PATCH", "/api/shift/default-schedule", { type }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shift/status"] });
      toast({ title: "Shift schedule saved" });
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e?.message, variant: "destructive" }),
  });
  return (
    <div
      data-testid="card-shift-schedule"
      style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`, padding: 16 }}
    >
      <VLabel style={{ marginBottom: 10 }}>Default Shift Schedule</VLabel>
      <Select value={picked || "none"} onValueChange={(v) => setPicked(v === "none" ? "" : v)}>
        <SelectTrigger aria-label="Work schedule" data-testid="select-shift-schedule" style={{ background: C.ink, color: C.t1, border: `1px solid ${C.seamB}` }}>
          <SelectValue placeholder="Choose a rotation…" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none" data-testid="option-shift-none">No regular rotation</SelectItem>
          {SHIFT_TYPES.map(t => (
            <SelectItem key={t.v} value={t.v} data-testid={`option-shift-${t.v}`}>{t.l}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <Button
          size="sm"
          data-testid="button-save-shift-schedule"
          disabled={save.isPending || (picked || null) === (current || null)}
          onClick={() => save.mutate(picked || null)}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        {q.data?.currentShiftType && (
          <span data-testid="text-shift-current" style={{ alignSelf: "center", fontSize: 11, color: C.t4 }}>
            Currently on shift
          </span>
        )}
      </div>
      <div style={{ color: C.t4, fontSize: 11, marginTop: 8, lineHeight: 1.5 }}>
        Saved rotations let {brandName()} pre-empt heavy axial work and retime fueling without you flipping a switch each cycle.
      </div>
    </div>
  );
}

// Coach Persona — activates the existing motivationStyle + coachStyle fields.
// The athlete picks how their unified coach talks to them (supportive ↔
// drill-sergeant), applied across every AI surface. Saves a partial profile
// update (POST /api/profile merges).
const PERSONA_TONES: { v: string; l: string; d: string }[] = [
  { v: "gentle", l: "Supportive", d: "Warm, patient, reassuring" },
  { v: "encouraging", l: "Encouraging", d: "Positive, balanced, can-do" },
  { v: "tough", l: "Drill-Sergeant", d: "Blunt, demanding, no coddling" },
  { v: "data", l: "Just the Data", d: "Neutral, numbers-first" },
];
const PERSONA_STYLES: { v: string; l: string }[] = [
  { v: "analytical", l: "Analytical" },
  { v: "motivational", l: "Motivational" },
  { v: "direct", l: "Direct" },
  { v: "adaptive", l: "Adaptive" },
];
// App Mode — Simple trims the app (4-tab nav, advanced surfaces tucked into the
// menu) for casual users; Pro is the full experience. Saves a partial profile
// update; the bottom nav reads it live.
function AppModeCard({ profile }: { profile: UserProfile }) {
  const { toast } = useToast();
  const effective = resolveUiMode(profile.uiMode, profile.trainingExperience);
  const [mode, setMode] = useState<UiMode>(effective);
  const save = useMutation({
    mutationFn: (m: UiMode) => apiRequest("POST", "/api/profile", { uiMode: m }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "App mode updated" });
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e?.message, variant: "destructive" }),
  });
  const pick = (m: UiMode) => { setMode(m); save.mutate(m); };
  const opts: { v: UiMode; l: string; d: string }[] = [
    { v: "simple", l: "Simple", d: "Calm and focused — the essentials, advanced tools tucked in the menu." },
    { v: "pro", l: "Pro", d: "Everything on deck — recovery, analytics, and the full toolkit." },
  ];
  return (
    <div data-testid="card-app-mode" style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`, padding: 16 }}>
      <VLabel style={{ marginBottom: 4 }}>App Mode</VLabel>
      <div style={{ color: C.t4, fontSize: 11, marginBottom: 12, lineHeight: 1.5 }}>
        How much of {brandName()} to show at once. You can change this anytime — nothing is lost, just tidied away.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {opts.map((o) => (
          <button
            key={o.v}
            onClick={() => pick(o.v)}
            disabled={save.isPending}
            data-testid={`app-mode-${o.v}`}
            style={{
              textAlign: "left", padding: "11px 13px", borderRadius: 8, cursor: "pointer",
              background: mode === o.v ? "color-mix(in srgb, var(--volt) 10%, transparent)" : C.ink,
              border: `1px solid ${mode === o.v ? C.volt : C.seamB}`,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: mode === o.v ? C.volt : C.t1 }}>{o.l}</div>
            <div style={{ fontSize: 10.5, color: C.t4, marginTop: 3, lineHeight: 1.4 }}>{o.d}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function CoachPersonaCard({ profile }: { profile: UserProfile }) {
  const { toast } = useToast();
  const [tone, setTone] = useState<string>(profile.motivationStyle || "encouraging");
  const [style, setStyle] = useState<string>(profile.coachStyle || "adaptive");
  const dirty = tone !== (profile.motivationStyle || "encouraging") || style !== (profile.coachStyle || "adaptive");
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/profile", { motivationStyle: tone, coachStyle: style }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "Coach persona saved", description: "Your coach will use this tone everywhere." });
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e?.message, variant: "destructive" }),
  });
  return (
    <div data-testid="card-coach-persona" style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`, padding: 16 }}>
      <VLabel style={{ marginBottom: 4 }}>Coach Persona</VLabel>
      <div style={{ color: C.t4, fontSize: 11, marginBottom: 12, lineHeight: 1.5 }}>
        How your unified coach talks to you — same expertise, your choice of tone. Applies across chat, nutrition, and in-workout coaching.
      </div>
      <div style={{ fontSize: 11, color: C.t3, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Tone</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
        {PERSONA_TONES.map((t) => (
          <button
            key={t.v}
            onClick={() => setTone(t.v)}
            data-testid={`persona-tone-${t.v}`}
            style={{
              textAlign: "left", padding: "9px 11px", borderRadius: 8, cursor: "pointer",
              background: tone === t.v ? "color-mix(in srgb, var(--volt) 10%, transparent)" : C.ink,
              border: `1px solid ${tone === t.v ? C.volt : C.seamB}`,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: tone === t.v ? C.volt : C.t1 }}>{t.l}</div>
            <div style={{ fontSize: 10.5, color: C.t4, marginTop: 1 }}>{t.d}</div>
          </button>
        ))}
      </div>
      <div style={{ fontSize: 11, color: C.t3, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Delivery</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {PERSONA_STYLES.map((s) => (
          <button
            key={s.v}
            onClick={() => setStyle(s.v)}
            data-testid={`persona-style-${s.v}`}
            style={{
              padding: "6px 12px", borderRadius: 999, cursor: "pointer", fontSize: 12, fontWeight: 600,
              background: style === s.v ? "color-mix(in srgb, var(--volt) 10%, transparent)" : C.ink,
              border: `1px solid ${style === s.v ? C.volt : C.seamB}`,
              color: style === s.v ? C.volt : C.t2,
            }}
          >
            {s.l}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <Button size="sm" data-testid="button-save-persona" disabled={save.isPending || !dirty} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save persona"}
        </Button>
      </div>
    </div>
  );
}

function SubscriptionCard() {
  const { data: subscription, isLoading } = useSubscription();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  // `cancelStep` drives the multi-step cancel flow:
  //   null    → no modal
  //   pause   → "want to pause instead?" prompt
  //   discount→ "take 50% off 2 months instead?"
  //   confirm → final "really cancel" with portal redirect
  const [cancelStep, setCancelStep] = useState<null | "pause" | "discount" | "confirm">(null);

  const portal = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/subscription/portal", {});
      return res.json();
    },
    onSuccess: (data) => {
      if (data.url) window.location.href = data.url;
      else toast({ title: "Billing portal unavailable", description: data.message, variant: "destructive" });
    },
    onError: (err: Error) => toast({ title: "Couldn't open billing portal", description: err.message, variant: "destructive" }),
  });

  const pause = useMutation({
    mutationFn: async (months: 1 | 2 | 3) => {
      const res = await apiRequest("POST", "/api/subscription/pause", { months });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Subscription paused", description: "We'll resume billing automatically when the pause ends." });
      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
      setCancelStep(null);
    },
    onError: (err: Error) => toast({ title: "Couldn't pause", description: err.message, variant: "destructive" }),
  });

  const resume = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/subscription/resume", {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Subscription resumed" });
      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
    },
    onError: (err: Error) => toast({ title: "Couldn't resume", description: err.message, variant: "destructive" }),
  });

  const discount = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/subscription/retention-discount", {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "50% off applied to your next 2 months" });
      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
      setCancelStep(null);
    },
    onError: (err: Error) => toast({ title: "Couldn't apply discount", description: err.message, variant: "destructive" }),
  });

  if (isLoading || !subscription) return null;

  const tier = subscription.tier;
  const status = subscription.status;
  const tierAccent: Record<string, string> = {
    free: C.t4,
    starter: C.emerald,
    pro: C.sapphire,
    elite: C.orchid,
    lifetime: C.amber,
  };
  const accent = tierAccent[tier] || C.t4;

  // Trial / pause both block normal billing UI and surface their own banners.
  const trialActive = status === "trialing" && subscription.trialEndsAt;
  const trialDaysLeft = trialActive
    ? Math.max(0, Math.ceil((new Date(subscription.trialEndsAt!).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;
  const pauseActive = status === "paused" && subscription.subscriptionPausedUntil;
  const pauseUntilLabel = pauseActive
    ? new Date(subscription.subscriptionPausedUntil!).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;
  const periodEndLabel = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;

  const tierBlurb =
    subscription.coveredByCoach
      ? "Your access is included by your coach, who chooses what this app offers."
      : tier === "free"
      ? "Logging, rest timers, 1RM tracking and 10 video form checks a day. Upgrade for nutrition, records, analytics and AI programs."
      : tier === "starter"
      ? "Nutrition tracking, personal records and 15 video form checks a day. Upgrade for AI programs and analytics."
      : tier === "pro"
      ? "Nutrition, analytics, AI programs, body recomp and 30 video form checks a day. Elite raises that to 150."
      : tier === "elite"
      ? "Everything in Pro, with 150 video form checks a day."
      : `Lifetime Pro access. Thanks for backing ${brandName()}.`;

  const isPaid = tier !== "free";
  const isStripeBacked = subscription.hasActiveSubscription; // true only for sub tiers, not lifetime/trial

  return (
    <div
      data-testid="card-subscription"
      style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${accent}`, padding: 16 }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <VLabel>Subscription</VLabel>
        <div
          data-testid="badge-subscription-tier"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            background: tint(accent, 12), color: accent,
            padding: "4px 10px", fontSize: 10, fontWeight: 700, letterSpacing: 1.5,
            textTransform: "uppercase", fontFamily: "var(--font-sans)",
          }}
        >
          <Ic n="bolt" sz={11} col={accent} />
          {getTierLabel(tier)}
          {subscription.billingInterval === "year" && " · Annual"}
        </div>
      </div>

      {trialActive && (
        <div
          data-testid="banner-trial-status"
          style={{ background: tint(C.amber, 10), border: `1px solid ${tint(C.amber, 30)}`, padding: 10, marginBottom: 10, fontSize: 12, fontFamily: "var(--font-sans)", color: C.t2 }}
        >
          <strong style={{ color: C.amber }}>Trial: {trialDaysLeft} day{trialDaysLeft === 1 ? "" : "s"} left.</strong> Upgrade to keep Pro access — no card charged yet.
        </div>
      )}
      {pauseActive && (
        <div
          data-testid="banner-pause-status"
          style={{ background: tint(C.sapphire, 10), border: `1px solid ${tint(C.sapphire, 30)}`, padding: 10, marginBottom: 10, fontSize: 12, fontFamily: "var(--font-sans)", color: C.t2 }}
        >
          <strong style={{ color: C.sapphire }}>Paused until {pauseUntilLabel}.</strong> No billing during pause. Resume anytime.
        </div>
      )}
      {status === "past_due" && (
        <div
          data-testid="banner-past-due"
          style={{ background: tint(C.crimson, 10), border: `1px solid ${tint(C.crimson, 30)}`, padding: 10, marginBottom: 10, fontSize: 12, fontFamily: "var(--font-sans)", color: C.t2 }}
        >
          <strong style={{ color: C.crimson }}>Payment failed.</strong> Update your card to keep your subscription active.
        </div>
      )}

      <p style={{ color: C.t3, fontSize: 13, lineHeight: 1.5, fontFamily: "var(--font-sans)", margin: 0 }}>
        {tierBlurb}
      </p>
      {periodEndLabel && isStripeBacked && !pauseActive && (
        <p style={{ color: C.t4, fontSize: 11, marginTop: 6, fontFamily: "var(--font-sans)" }}>
          Renews {periodEndLabel}
        </p>
      )}

      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {/* Upgrade CTA: shown for free, starter, pro (not elite/lifetime). */}
        {(tier === "free" || tier === "starter" || tier === "pro") && (
          <button
            onClick={() => setLocation("/pricing")}
            data-testid="button-view-plans"
            style={{
              width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              padding: "10px 12px", background: tint(accent, 14),
              border: `1px solid ${tint(accent, 30)}`, color: accent, cursor: "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.6,
              textTransform: "uppercase", fontFamily: "var(--font-sans)",
            }}
          >
            {tier === "free" ? "View Plans" : "Upgrade"}
            <Ic n="chevR" sz={12} col={accent} />
          </button>
        )}

        {/* Manage billing — only when there's a Stripe customer to manage. */}
        {subscription.hasStripeCustomer && (
          <button
            onClick={() => portal.mutate()}
            disabled={portal.isPending}
            data-testid="button-manage-billing"
            style={{
              width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              padding: "10px 12px", background: "transparent",
              border: `1px solid ${C.seam}`, color: C.t2, cursor: "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.6,
              textTransform: "uppercase", fontFamily: "var(--font-sans)",
              opacity: portal.isPending ? 0.6 : 1,
            }}
          >
            {portal.isPending ? "Opening..." : "Manage Billing"}
          </button>
        )}

        {pauseActive && (
          <button
            onClick={() => resume.mutate()}
            disabled={resume.isPending}
            data-testid="button-resume-subscription"
            style={{
              width: "100%", padding: "10px 12px", background: tint(C.sapphire, 14),
              border: `1px solid ${tint(C.sapphire, 30)}`, color: C.sapphire, cursor: "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
            }}
          >
            {resume.isPending ? "Resuming..." : "Resume Now"}
          </button>
        )}

        {isStripeBacked && !pauseActive && (
          <button
            onClick={() => setCancelStep("pause")}
            data-testid="button-cancel-flow"
            style={{
              width: "100%", padding: "8px 12px", background: "transparent",
              border: "none", color: C.t4, cursor: "pointer",
              fontSize: 11, fontWeight: 600, letterSpacing: 0.4,
              textTransform: "uppercase", fontFamily: "var(--font-sans)",
            }}
          >
            Cancel Subscription
          </button>
        )}
      </div>

      {/* Multi-step cancel flow — pause then discount then portal redirect.
          Each step is a single overlay swap so the user always sees just one
          "save offer" instead of a wall of options. */}
      {cancelStep && (
        <div
          data-testid="modal-cancel-flow"
          onClick={() => setCancelStep(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 24, maxWidth: 460, width: "100%", fontFamily: "var(--font-sans)" }}
          >
            {cancelStep === "pause" && (
              <>
                <h3 style={{ color: C.t1, fontSize: 18, fontWeight: 700, margin: 0, marginBottom: 8 }}>Take a break instead?</h3>
                <p style={{ color: C.t3, fontSize: 13, marginBottom: 16 }}>
                  Pause your subscription for 1, 2, or 3 months. We won't bill you, and your data stays put.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 12 }}>
                  {[1, 2, 3].map((m) => (
                    <button
                      key={m}
                      onClick={() => pause.mutate(m as 1 | 2 | 3)}
                      disabled={pause.isPending}
                      data-testid={`button-pause-${m}mo`}
                      style={{ padding: "12px 8px", background: tint(C.sapphire, 14), border: `1px solid ${tint(C.sapphire, 30)}`, color: C.sapphire, cursor: "pointer", fontSize: 12, fontWeight: 700 }}
                    >
                      {m} MONTH{m > 1 ? "S" : ""}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setCancelStep("discount")}
                  data-testid="button-skip-pause"
                  style={{ width: "100%", padding: 10, background: "transparent", border: "none", color: C.t4, cursor: "pointer", fontSize: 11 }}
                >
                  No thanks, continue cancelling →
                </button>
              </>
            )}
            {cancelStep === "discount" && (
              <>
                <h3 style={{ color: C.t1, fontSize: 18, fontWeight: 700, margin: 0, marginBottom: 8 }}>50% off your next 2 months?</h3>
                <p style={{ color: C.t3, fontSize: 13, marginBottom: 16 }}>
                  Stick around at half price. Applied to your next two billing cycles automatically.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <button
                    onClick={() => discount.mutate()}
                    disabled={discount.isPending}
                    data-testid="button-accept-discount"
                    style={{ padding: 12, background: tint(C.amber, 14), border: `1px solid ${tint(C.amber, 30)}`, color: C.amber, cursor: "pointer", fontSize: 13, fontWeight: 700 }}
                  >
                    {discount.isPending ? "Applying..." : "Yes, give me 50% off"}
                  </button>
                  <button
                    onClick={() => setCancelStep("confirm")}
                    data-testid="button-skip-discount"
                    style={{ padding: 10, background: "transparent", border: "none", color: C.t4, cursor: "pointer", fontSize: 11 }}
                  >
                    No thanks, continue cancelling →
                  </button>
                </div>
              </>
            )}
            {cancelStep === "confirm" && (
              <>
                <h3 style={{ color: C.t1, fontSize: 18, fontWeight: 700, margin: 0, marginBottom: 8 }}>Cancel for real?</h3>
                <p style={{ color: C.t3, fontSize: 13, marginBottom: 16 }}>
                  You'll keep access until {periodEndLabel || "the end of your period"}, then drop to Free. The actual cancel happens in our secure billing portal.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <button
                    onClick={() => portal.mutate()}
                    disabled={portal.isPending}
                    data-testid="button-confirm-cancel"
                    style={{ padding: 12, background: tint(C.crimson, 14), border: `1px solid ${tint(C.crimson, 30)}`, color: C.crimson, cursor: "pointer", fontSize: 13, fontWeight: 700 }}
                  >
                    Open Billing Portal to Cancel
                  </button>
                  <button
                    onClick={() => setCancelStep(null)}
                    data-testid="button-keep-subscription"
                    style={{ padding: 10, background: "transparent", border: `1px solid ${C.seam}`, color: C.t2, cursor: "pointer", fontSize: 12, fontWeight: 700 }}
                  >
                    Keep my subscription
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface EnrichedAssignment {
  id: number;
  programId: number | null;
  programName: string | null;
  customWorkoutJson: { exercises: Array<{ name: string; sets: number; reps: string; rpe: number }> } | null;
  note: string | null;
  isActive: boolean;
  seenByClient: boolean;
  assignedAt: string | null;
  coachName: string;
}

function formatAssignDate(date: string | null): string {
  if (!date) return "";
  return asDate(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function ClientAssignmentsSection() {
  const { data: role } = useQuery<{ role: string }>({ queryKey: ["/api/me/role"] });
  const { data: assignments } = useQuery<EnrichedAssignment[]>({
    queryKey: ["/api/me/assignments"],
    enabled: role?.role !== "coach",
  });

  if (role?.role === "coach") return null;
  if (!assignments?.length) return null;

  const active = assignments.filter(a => a.isActive);
  const past = assignments.filter(a => !a.isActive);

  return (
    <div data-testid="section-my-assignments">
      <VLabel style={{ marginBottom: 10 }}>From Your Coach</VLabel>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {active.map(a => (
          <div
            key={a.id}
            data-testid={`card-assignment-profile-${a.id}`}
            style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`, padding: 14 }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              <div style={{ marginTop: 2, flexShrink: 0 }}>
                <Ic n={a.programId ? "trophy" : "menu"} sz={14} col={C.amber} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <p style={{ color: C.t1, fontSize: 13, fontWeight: 600, fontFamily: "var(--font-sans)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {a.programName || "Custom Workout"}
                  </p>
                  {!a.seenByClient && (
                    <span style={{
                      background: C.amber, color: C.void,
                      padding: "2px 6px", fontSize: 9, fontWeight: 800,
                      letterSpacing: 1.2, textTransform: "uppercase",
                      fontFamily: "var(--font-sans)", flexShrink: 0,
                    }}>New</span>
                  )}
                </div>
                <p style={{ color: C.t4, fontSize: 10, margin: "2px 0 0", fontFamily: "var(--font-sans)" }}>
                  From {a.coachName} · {formatAssignDate(a.assignedAt)}
                </p>
                {a.note && (
                  <p style={{ color: tint(C.amber, 80), fontSize: 10, fontStyle: "italic", margin: "2px 0 0", fontFamily: "var(--font-sans)" }}>
                    "{a.note}"
                  </p>
                )}
                {a.customWorkoutJson?.exercises?.length ? (
                  <p style={{ color: C.t4, fontSize: 10, margin: "2px 0 0", fontFamily: "var(--font-sans)" }}>
                    {a.customWorkoutJson.exercises.length} exercise{a.customWorkoutJson.exercises.length !== 1 ? "s" : ""}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ))}
        {past.slice(0, 3).map(a => (
          <div
            key={a.id}
            data-testid={`card-past-assignment-profile-${a.id}`}
            style={{
              background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.seam}`,
              padding: 12, opacity: 0.6, display: "flex", alignItems: "center", gap: 8,
            }}
          >
            <Ic n={a.programId ? "trophy" : "menu"} sz={13} col={C.t4} />
            <p style={{ color: C.t2, fontSize: 12, fontWeight: 500, flex: 1, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "var(--font-sans)" }}>
              {a.programName || "Custom Workout"}
            </p>
            <p style={{ color: C.t4, fontSize: 10, margin: 0, flexShrink: 0, fontFamily: "var(--font-sans)" }}>
              {formatAssignDate(a.assignedAt)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function CoachSection() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data: role, refetch } = useQuery<{ role: string }>({
    queryKey: ["/api/me/role"],
  });

  const upgradeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/upgrade");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/me/role"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/profile"] });
      refetch();
      setLocation("/coach/onboarding");
    },
    onError: () => toast({ title: "Failed to activate coach mode", variant: "destructive" }),
  });

  const isCoach = role?.role === "coach";

  const CoachRow = ({
    testid, onClick, icon, title, sub, accent,
  }: {
    testid: string; onClick: () => void; icon: string; title: string; sub: string; accent: string;
  }) => (
    <button
      onClick={onClick}
      data-testid={testid}
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: 12,
        padding: 14, background: C.ink2, border: `1px solid ${C.seam}`,
        borderLeft: `2px solid ${accent}`, cursor: "pointer", textAlign: "left",
      }}
    >
      <div style={{
        width: 40, height: 40, background: tint(accent, 12),
        border: `1px solid ${tint(accent, 20)}`,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      }}>
        <Ic n={icon} sz={18} col={accent} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)" }}>{title}</div>
        <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "var(--font-sans)" }}>{sub}</div>
      </div>
      <Ic n="chevR" sz={14} col={C.t4} />
    </button>
  );

  return (
    <div>
      <VLabel style={{ marginBottom: 10 }}>Coach Platform</VLabel>
      {isCoach ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <CoachRow
            testid="card-coach-dashboard"
            onClick={() => setLocation("/coach")}
            icon="person"
            title="Coach Dashboard"
            sub="Manage clients & track progress"
            accent={C.amber}
          />
          <CoachRow
            testid="card-my-training"
            onClick={() => setLocation("/")}
            icon="trophy"
            title="My Training"
            sub="Log your own workouts & view progress"
            accent={C.volt}
          />
        </div>
      ) : (
        <div
          data-testid="card-coach-upgrade"
          style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.amber}`, padding: 16 }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <div style={{
              width: 40, height: 40, background: tint(C.amber, 12),
              border: `1px solid ${tint(C.amber, 20)}`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2,
            }}>
              <Ic n="person" sz={18} col={C.amber} />
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ color: C.t1, fontSize: 13, fontWeight: 700, margin: "0 0 2px", fontFamily: "var(--font-sans)" }}>Become a Coach</p>
              <p style={{ color: C.t4, fontSize: 10, margin: "0 0 12px", fontFamily: "var(--font-sans)", lineHeight: 1.5 }}>
                Turn on coach mode to manage clients, assign programs, and get AI analytics for each person you train.
              </p>
              <button
                onClick={() => upgradeMutation.mutate()}
                disabled={upgradeMutation.isPending}
                data-testid="button-become-coach"
                style={{
                  width: "100%", padding: "10px 12px", background: C.amber, color: C.void,
                  border: "none", cursor: upgradeMutation.isPending ? "wait" : "pointer",
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.6,
                  textTransform: "uppercase", fontFamily: "var(--font-sans)",
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                  opacity: upgradeMutation.isPending ? 0.7 : 1,
                }}
              >
                {upgradeMutation.isPending ? <Dots color={C.void} /> : "Activate Coach Mode"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Task #356 — Change-pathway Sheet ──────────────────────────────────
// Discoverable, two-step flow that lets the athlete switch pathways from
// the Profile screen. Step 1 lists every pathway with its badge, tagline,
// idealFor copy, and (for clinical/specialized lanes) the contraindications
// they accept. Wedding requires an inline event date, intrapartum a due
// date, postpartum a delivery date + breastfeeding flag. Step 2 is a
// reset/preserved confirmation so users see exactly what will and won't
// carry over.
//
// The actual commit hits POST /api/profile/change-pathway, which:
//   • clears the recommended program + Fat-Loss recalibration anchors
//   • resets the active sub-program (engine re-seeds from new initial key)
//   • writes a sub_program_transitions audit row with trigger
//     "user_pathway_change"
//   • re-evaluates the engine
// Coach-only fields (rehabPathway, aclProtocol, draPhase) are NEVER touched
// from this surface — they remain protected on the server side.
//
// If the new pathway is clinical (rehab / intrapartum / postpartum) and the
// athlete has no qualifying intake on file the server returns 409 with
// `code: "INTAKE_REQUIRED"`. We persist the in-flight selection to
// sessionStorage and route them to the intake page; on return the Profile
// page re-opens the sheet pre-filled so they can confirm without re-typing.
const PATHWAY_RESETS = [
  "Recommended program (re-evaluated for the new pathway)",
  "Nutrition targets (kcal + macros recalculate on next request)",
  "Pathway-specific timers (wedding peak-week countdown, postpartum stage, rehab phase)",
  "Forced-deload window from the previous pathway",
] as const;

const PATHWAY_PRESERVED = [
  "Day-0 baseline (starting weight, body fat, lean mass)",
  "Body composition history and weigh-ins",
  "Workout logs and personal records",
  "Coach assignment and any coach-only clinical fields",
] as const;

const PENDING_PATHWAY_STORAGE_KEY = "volt.pendingPathwayChange.v1";

interface PendingPathwayChange {
  pathway: PathwayKey;
  weddingEventDate?: string;
  dueDate?: string;
  postpartumStartDate?: string;
  isBreastfeeding?: boolean;
}

function ChangePathwaySheet({
  open,
  onOpenChange,
  currentPathway,
  initialDraft,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPathway: PathwayKey | null;
  initialDraft?: PendingPathwayChange | null;
}) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [step, setStep] = useState<1 | 2>(1);
  const [picked, setPicked] = useState<PathwayKey | null>(null);
  const [weddingEventDate, setWeddingEventDate] = useState<string>("");
  const [dueDate, setDueDate] = useState<string>("");
  const [postpartumStartDate, setPostpartumStartDate] = useState<string>("");
  const [isBreastfeeding, setIsBreastfeeding] = useState<boolean>(false);

  // Hydrate from a pending draft (e.g. user just returned from the intake
  // page) the first time the sheet opens.
  useEffect(() => {
    if (open && initialDraft) {
      setPicked(initialDraft.pathway);
      setWeddingEventDate(initialDraft.weddingEventDate ?? "");
      setDueDate(initialDraft.dueDate ?? "");
      setPostpartumStartDate(initialDraft.postpartumStartDate ?? "");
      setIsBreastfeeding(!!initialDraft.isBreastfeeding);
      setStep(2);
    }
    // Intentionally only depending on `open` so we don't keep resetting
    // mid-edit if the parent re-renders with a stale draft reference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetState = () => {
    setStep(1);
    setPicked(null);
    setWeddingEventDate("");
    setDueDate("");
    setPostpartumStartDate("");
    setIsBreastfeeding(false);
  };

  const close = () => {
    onOpenChange(false);
    // Defer reset so the close animation runs against the existing state.
    setTimeout(resetState, 200);
  };

  const mutation = useMutation({
    mutationFn: async (payload: PendingPathwayChange & { reason?: string }) => {
      const res = await apiRequest("POST", "/api/profile/change-pathway", payload);
      return res.json();
    },
    onSuccess: (data) => {
      // Invalidate every surface that reads pathway-derived state so the
      // user sees the new pathway propagate immediately.
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/programs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/programs/pathway-compatibility"] });
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/targets"] });
      queryClient.invalidateQueries({ queryKey: ["/api/state-machine/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wedding-prep/timeline"] });
      sessionStorage.removeItem(PENDING_PATHWAY_STORAGE_KEY);
      toast({
        title: "Pathway changed",
        description: `Switched to ${PATHWAYS[data.toPathway as PathwayKey]?.label ?? data.toPathway}.`,
      });
      close();
    },
    onError: async (err: any) => {
      // The fetch wrapper throws Error("STATUS: body"). Try to extract the
      // server JSON to detect the INTAKE_REQUIRED gate so we can route the
      // user into the intake form instead of just showing an error.
      const message: string = err?.message ?? "";
      let code: string | undefined;
      let intakeRoute: string | undefined;
      try {
        const jsonStart = message.indexOf("{");
        if (jsonStart >= 0) {
          const parsed = JSON.parse(message.slice(jsonStart));
          code = parsed?.code;
          intakeRoute = parsed?.intakeRoute;
        }
      } catch {
        /* fall through to generic toast */
      }
      if (code === "INTAKE_REQUIRED" && intakeRoute && picked) {
        // Persist the selection so we can resume after intake.
        const draft: PendingPathwayChange = {
          pathway: picked,
          weddingEventDate: weddingEventDate || undefined,
          dueDate: dueDate || undefined,
          postpartumStartDate: postpartumStartDate || undefined,
          isBreastfeeding,
        };
        sessionStorage.setItem(PENDING_PATHWAY_STORAGE_KEY, JSON.stringify(draft));
        toast({
          title: "Clinical intake required",
          description: "Complete the intake first, then we'll resume your pathway change.",
        });
        close();
        setLocation(intakeRoute);
        return;
      }
      toast({
        title: "Could not change pathway",
        description: message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const todayISO = todayKey();

  // Date inputs return YYYY-MM-DD strings; comparing them lexicographically
  // is identical to comparing them temporally and avoids any local-vs-UTC
  // off-by-one error from `new Date(str)` parsing.
  const isFutureOrToday = (d: string) => d >= todayISO;
  const isPastOrToday = (d: string) => d <= todayISO;

  // Per-field validation messages shown inline so users see exactly why
  // the Continue button is disabled. Server enforces the same rules
  // (ANCHOR_INVALID) — these are the UX mirror.
  const weddingDateError =
    picked === "wedding" && weddingEventDate && !isFutureOrToday(weddingEventDate)
      ? "Event date must be today or in the future."
      : null;
  const dueDateError =
    picked === "intrapartum" && dueDate && !isFutureOrToday(dueDate)
      ? "Estimated due date must be today or in the future."
      : null;
  const postpartumDateError =
    picked === "postpartum" && postpartumStartDate && !isPastOrToday(postpartumStartDate)
      ? "Delivery date can't be in the future."
      : null;

  const canProceedToConfirm = (() => {
    if (!picked) return false;
    if (picked === currentPathway) return false;
    if (picked === "wedding") {
      if (!weddingEventDate || !isFutureOrToday(weddingEventDate)) return false;
    }
    if (picked === "intrapartum") {
      if (!dueDate || !isFutureOrToday(dueDate)) return false;
    }
    if (picked === "postpartum") {
      if (!postpartumStartDate || !isPastOrToday(postpartumStartDate)) return false;
    }
    return true;
  })();

  const pickedDef = picked ? PATHWAYS[picked] : null;

  return (
    <Sheet open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <SheetContent
        side="bottom"
        className="h-[92vh] overflow-y-auto"
        data-testid="sheet-change-pathway"
      >
        <SheetHeader>
          <SheetTitle>{step === 1 ? "Change pathway" : "Confirm pathway change"}</SheetTitle>
        </SheetHeader>

        {step === 1 && (
          <div className="space-y-3 mt-4">
            <p className="text-xs text-muted-foreground">
              Pick the program family that best fits your situation right now. We'll re-evaluate your active program and nutrition targets to match.
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {PATHWAY_KEYS.map((key) => {
                const def = PATHWAYS[key];
                const isCurrent = currentPathway === key;
                const isActive = picked === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPicked(key)}
                    disabled={isCurrent}
                    className={`text-left rounded-xl border p-3.5 transition-all ${isActive ? "border-2" : "border-border/60 hover:border-border"} ${isCurrent ? "opacity-60 cursor-not-allowed" : ""}`}
                    style={isActive ? { borderColor: def.color, backgroundColor: `${def.color}10` } : undefined}
                    data-testid={`button-change-pathway-${key}`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: def.color }}
                        />
                        <span className="text-sm font-bold uppercase tracking-wide">{def.label}</span>
                        {isCurrent && (
                          <span
                            data-testid={`badge-current-pathway-${key}`}
                            style={{
                              fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
                              textTransform: "uppercase", padding: "2px 6px",
                              color: C.t3, border: `1px solid ${C.seam}`,
                              fontFamily: "var(--font-sans)",
                            }}
                          >Current</span>
                        )}
                      </div>
                      {def.badge && (
                        <span style={{
                          fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
                          textTransform: "uppercase", padding: "2px 6px",
                          color: def.color, border: `1px solid ${def.color}`,
                          background: "transparent",
                          fontFamily: "var(--font-sans)",
                        }}>
                          {def.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mb-1">{def.tagline}</p>
                    <p className="text-[11px] text-muted-foreground">{def.description}</p>
                    <p className="text-[10px] text-muted-foreground mt-1">{def.idealFor}</p>
                    {isActive && def.contraindications.length > 0 && (
                      <p className="text-[10px] mt-2" style={{ color: C.amber }} data-testid={`text-contraindications-${key}`}>
                        Avoids: {def.contraindications.join(", ")}.
                      </p>
                    )}
                    {isActive && key === "wedding" && (
                      <div className="mt-3 space-y-1">
                        <label className="text-[10px] uppercase tracking-wide text-muted-foreground" htmlFor="cp-wedding-date">
                          Event date
                        </label>
                        <input
                          id="cp-wedding-date"
                          type="date"
                          min={todayISO}
                          value={weddingEventDate}
                          onChange={(e) => setWeddingEventDate(e.target.value)}
                          className="w-full bg-background border border-border rounded px-3 py-2 text-sm"
                          data-testid="input-change-wedding-date"
                          aria-invalid={!!weddingDateError}
                        />
                        {weddingDateError && (
                          <p className="text-[10px]" style={{ color: C.crimson }} data-testid="error-wedding-date">
                            {weddingDateError}
                          </p>
                        )}
                      </div>
                    )}
                    {isActive && key === "intrapartum" && (
                      <div className="mt-3 space-y-1">
                        <label className="text-[10px] uppercase tracking-wide text-muted-foreground" htmlFor="cp-due-date">
                          Estimated due date
                        </label>
                        <input
                          id="cp-due-date"
                          type="date"
                          min={todayISO}
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full bg-background border border-border rounded px-3 py-2 text-sm"
                          data-testid="input-change-due-date"
                          aria-invalid={!!dueDateError}
                        />
                        {dueDateError && (
                          <p className="text-[10px]" style={{ color: C.crimson }} data-testid="error-due-date">
                            {dueDateError}
                          </p>
                        )}
                        <p className="text-[10px] text-muted-foreground">
                          Requires PAR-Q+ medical readiness on file.
                        </p>
                      </div>
                    )}
                    {isActive && key === "postpartum" && (
                      <div className="mt-3 space-y-2">
                        <div className="space-y-1">
                          <label className="text-[10px] uppercase tracking-wide text-muted-foreground" htmlFor="cp-pp-date">
                            Delivery date
                          </label>
                          <input
                            id="cp-pp-date"
                            type="date"
                            max={todayISO}
                            value={postpartumStartDate}
                            onChange={(e) => setPostpartumStartDate(e.target.value)}
                            className="w-full bg-background border border-border rounded px-3 py-2 text-sm"
                            data-testid="input-change-postpartum-date"
                            aria-invalid={!!postpartumDateError}
                          />
                          {postpartumDateError && (
                            <p className="text-[10px]" style={{ color: C.crimson }} data-testid="error-postpartum-date">
                              {postpartumDateError}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs">Currently breastfeeding</span>
                          <button
                            type="button"
                            onClick={() => setIsBreastfeeding((v) => !v)}
                            className={`px-3 py-1 text-xs rounded border ${isBreastfeeding ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border"}`}
                            data-testid="button-change-breastfeeding"
                            aria-pressed={isBreastfeeding}
                          >{isBreastfeeding ? "Yes" : "No"}</button>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          Requires PAR-Q+ medical readiness on file.
                        </p>
                      </div>
                    )}
                    {isActive && key === "rehab" && (
                      <p className="text-[10px] text-muted-foreground mt-2">
                        Requires the rehab clinical intake on file.
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && pickedDef && (
          <div className="space-y-4 mt-4" data-testid="panel-confirm-pathway">
            <div
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: `2px solid ${pickedDef.color}`,
                padding: 14,
              }}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: pickedDef.color }} />
                <span className="text-sm font-bold uppercase tracking-wide" data-testid="text-confirm-pathway-label">{pickedDef.label}</span>
              </div>
              <p className="text-xs text-muted-foreground">{pickedDef.description}</p>
              {picked === "wedding" && weddingEventDate && (
                <p className="text-[11px] mt-2" style={{ color: pathwayInk(pickedDef.color) }} data-testid="text-confirm-wedding-date">
                  Event date: {weddingEventDate}
                </p>
              )}
              {picked === "intrapartum" && dueDate && (
                <p className="text-[11px] mt-2" style={{ color: pathwayInk(pickedDef.color) }} data-testid="text-confirm-due-date">
                  Estimated due date: {dueDate}
                </p>
              )}
              {picked === "postpartum" && postpartumStartDate && (
                <p className="text-[11px] mt-2" style={{ color: pathwayInk(pickedDef.color) }} data-testid="text-confirm-postpartum-date">
                  Delivery date: {postpartumStartDate}{isBreastfeeding ? " · Breastfeeding" : ""}
                </p>
              )}
            </div>

            <div
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                padding: 14,
              }}
              data-testid="panel-pathway-resets"
            >
              <VLabel>What resets</VLabel>
              <ul className="mt-2 space-y-1.5">
                {PATHWAY_RESETS.map((item) => (
                  <li key={item} className="text-xs flex gap-2" style={{ color: C.t2 }}>
                    <span style={{ color: C.amber }}>•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                padding: 14,
              }}
              data-testid="panel-pathway-preserved"
            >
              <VLabel>What's preserved</VLabel>
              <ul className="mt-2 space-y-1.5">
                {PATHWAY_PRESERVED.map((item) => (
                  <li key={item} className="text-xs flex gap-2" style={{ color: C.t2 }}>
                    <span style={{ color: C.emerald }}>•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <SheetFooter className="mt-6">
          {step === 1 ? (
            <button
              type="button"
              disabled={!canProceedToConfirm}
              onClick={() => setStep(2)}
              data-testid="button-pathway-continue"
              style={{
                width: "100%", padding: "12px 16px",
                background: canProceedToConfirm ? C.volt : C.seam,
                color: canProceedToConfirm ? C.void : C.t4,
                border: "none", cursor: canProceedToConfirm ? "pointer" : "not-allowed",
                fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
                fontFamily: "var(--font-sans)",
              }}
            >
              Review change
            </button>
          ) : (
            <div className="flex flex-col gap-2 w-full">
              <button
                type="button"
                disabled={mutation.isPending || !picked}
                onClick={() => {
                  if (!picked) return;
                  mutation.mutate({
                    pathway: picked,
                    weddingEventDate: weddingEventDate || undefined,
                    dueDate: dueDate || undefined,
                    postpartumStartDate: postpartumStartDate || undefined,
                    isBreastfeeding: picked === "postpartum" ? isBreastfeeding : undefined,
                  });
                }}
                data-testid="button-pathway-confirm"
                style={{
                  width: "100%", padding: "12px 16px",
                  background: C.volt, color: C.void, border: "none",
                  cursor: mutation.isPending ? "wait" : "pointer",
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                  opacity: mutation.isPending ? 0.7 : 1,
                }}
              >
                {mutation.isPending ? "Switching..." : "Confirm pathway change"}
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={mutation.isPending}
                data-testid="button-pathway-back"
                style={{
                  width: "100%", padding: "10px 16px",
                  background: "transparent", color: C.t3, border: `1px solid ${C.seam}`,
                  cursor: "pointer",
                  fontSize: 11, fontWeight: 600, letterSpacing: 0.6, textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
              >
                Back
              </button>
            </div>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Training-goal picker (P3, 2026-12-19). Her canonical goal drives the
 * recommended template, Quick Workout and the AI, but Profile never showed
 * it, and the calorie-goal sheet can't reach goals that share a calorie
 * bucket (maximal strength ↔ hypertrophy) or the goal of a healthspan-pathway
 * athlete. Return to activity isn't offered: a clinical pathway sets it.
 */
function TrainingGoalSheet({ open, onOpenChange, profile }: { open: boolean; onOpenChange: (v: boolean) => void; profile: UserProfile }) {
  const { toast } = useToast();
  const current = goalOfProfile(profile);
  const [picked, setPicked] = useState<TrainingGoalKey>(current);
  useEffect(() => { if (open) setPicked(current); }, [open, current]);
  const goalTypeLabel = profile.goalType ? GOAL_SUB_TYPE_META[goalSubTypeOf(profile)].label : null;
  const save = useMutation({
    // Only the goal: echoing the cached profile could put back a stale
    // pathway (moving her off a clinical pathway switched on another device,
    // past its intake gate) or stale body stats (cold review).
    mutationFn: async (trainingGoal: TrainingGoalKey) => (await apiRequest("POST", "/api/profile", { trainingGoal })).json(),
    onSuccess: (saved: Partial<UserProfile> | null, trainingGoal) => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      onOpenChange(false);
      // Say what the server did, not what she asked for. If a clinical
      // pathway was switched on elsewhere (another device, the rehab intake)
      // while this page was open, the goal is stored but she still reads as
      // return to activity, and her plan doesn't move (Session B, 2026-12-19).
      if (saved && isClinicalPathway(saved.pathway) && goalOfProfile(saved) !== trainingGoal) {
        const label = PATHWAYS[saved.pathway as PathwayKey]?.label ?? "clinical";
        toast({ title: "Your plan hasn't changed", description: `Your ${label} pathway sets return to activity while it lasts, so your plan stays as it is.` });
        return;
      }
      toast({ title: "Training goal updated", description: `${GOAL_PROFILES[trainingGoal].label}. Your recommended plan now follows it.` });
    },
    onError: (err: Error) => toast({ title: "Could not change your training goal", description: err.message, variant: "destructive" }),
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto" style={{ background: "var(--ink)", borderTop: `2px solid var(--volt)` }} data-testid="sheet-training-goal" onCloseAutoFocus={returnFocusTo("button-change-training-goal")}>
        <SheetHeader>
          <SheetTitle style={{ color: "var(--t1)", fontFamily: "var(--font-display)", fontSize: 16, letterSpacing: 0.5 }}>Training goal</SheetTitle>
        </SheetHeader>
        <p style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, marginTop: 8, fontFamily: "var(--font-sans)" }}>
          Your recommended plan, Quick Workout and the goal your AI coach remembers follow it. A program you're already running keeps going until you switch.
          {goalTypeLabel ? ` Your calorie goal (${goalTypeLabel}) doesn't change here.` : ""}
        </p>
        <div
          role="radiogroup"
          aria-label="Training goal"
          style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}
          onKeyDown={(e) => {
            // Standard radio group keys: arrows move the choice, one tab stop.
            const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const i = PICKABLE_TRAINING_GOALS.indexOf(picked);
            const next = PICKABLE_TRAINING_GOALS[(Math.max(i, 0) + step + PICKABLE_TRAINING_GOALS.length) % PICKABLE_TRAINING_GOALS.length];
            setPicked(next);
            (e.currentTarget.querySelector(`[data-testid="button-training-goal-${next}"]`) as HTMLElement | null)?.focus();
          }}
        >
          {PICKABLE_TRAINING_GOALS.map((key, idx) => {
            const g = GOAL_PROFILES[key];
            const isPicked = picked === key;
            const tabbable = PICKABLE_TRAINING_GOALS.includes(picked) ? isPicked : idx === 0;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={isPicked}
                tabIndex={tabbable ? 0 : -1}
                onClick={() => setPicked(key)}
                data-testid={`button-training-goal-${key}`}
                style={{
                  textAlign: "left", padding: "10px 12px", minHeight: 44, cursor: "pointer",
                  background: isPicked ? tint(C.volt, 10) : C.ink2,
                  border: `1px solid ${isPicked ? C.volt : C.seam}`,
                  fontFamily: "var(--font-sans)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>{g.label}</span>
                  {key === current && (
                    <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", padding: "2px 6px", color: C.t3, border: `1px solid ${C.seam}` }}>Current</span>
                  )}
                </div>
                <div style={{ color: C.t3, fontSize: 11, marginTop: 2 }}>{g.promise}</div>
              </button>
            );
          })}
        </div>
        {/* Sticky: with nine goals the list runs past a 320 × 844 screen, and the
            save button sat below it. */}
        {/* -bottom-6 covers the sheet's own 24 px bottom padding, where the list
            showed through under the button (Session B, 2026-12-19). */}
        <SheetFooter className="sticky -bottom-6" style={{ background: "var(--ink)", paddingBottom: 24, marginBottom: -24 }}>
          <button
            type="button"
            onClick={() => save.mutate(picked)}
            disabled={save.isPending || picked === current}
            data-testid="button-save-training-goal"
            style={{
              width: "100%", marginTop: 12, padding: "12px 16px", minHeight: 44,
              background: C.volt, color: C.void, border: "none", cursor: picked === current ? "default" : "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
              fontFamily: "var(--font-sans)", opacity: save.isPending || picked === current ? 0.5 : 1,
            }}
          >
            {save.isPending ? "Saving..." : picked === current ? "Pick a new goal" : `Train for ${GOAL_PROFILES[picked].label.toLowerCase()}`}
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// Secondary goal (P3, 2026-12-24). Stored since 2026-12-01 and read by the AI
// builder, every AI coach, coaching memory and her coach's view, but nothing
// let her set it. The main goal keeps the plan; this sheet says what the
// secondary gets (planForGoals) and posts only `secondaryGoal`.
// The goal sheets open from plain buttons (no SheetTrigger), so Radix has
// nothing to give focus back to on close and it fell to <body> (Session B,
// 2026-12-24). Give it back to the button that opened the sheet.
function returnFocusTo(testId: string) {
  return (e: Event) => {
    const el = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    if (el) { e.preventDefault(); el.focus(); }
  };
}

function SecondaryGoalSheet({ open, onOpenChange, profile }: { open: boolean; onOpenChange: (v: boolean) => void; profile: UserProfile }) {
  const { toast } = useToast();
  const primary = goalOfProfile(profile);
  const current = secondaryGoalOf(profile);
  const options = secondaryGoalOptions(primary);
  const choices: Array<TrainingGoalKey | "none"> = ["none", ...options];
  const [picked, setPicked] = useState<TrainingGoalKey | "none">(current ?? "none");
  useEffect(() => { if (open) setPicked(current ?? "none"); }, [open, current]);
  const days = profile.daysPerWeek ?? 3;
  // Calories come from her calorie goal, which this sheet doesn't change. A
  // secondary goal that eats the other way says so (Session A, 2026-12-25;
  // the sheet showed only the training trade-off).
  const calorieGoal = profile.goalType ? GOAL_SUB_TYPE_META[goalSubTypeOf(profile)].label : null;
  const unchanged = picked === (current ?? "none");
  const save = useMutation({
    // Only the secondary goal: echoing the cached profile could put back a
    // stale pathway or main goal set on another device.
    mutationFn: async (secondaryGoal: TrainingGoalKey | null) => (await apiRequest("POST", "/api/profile", { secondaryGoal })).json(),
    onSuccess: (_saved: unknown, secondaryGoal) => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      onOpenChange(false);
      toast(secondaryGoal
        ? { title: "Secondary goal set", description: [`${GOAL_PROFILES[secondaryGoal].label}.`, secondaryGoalSummary(primary, secondaryGoal, days), secondaryGoalCalorieNote(primary, secondaryGoal, calorieGoal)].filter(Boolean).join(" ") }
        : { title: "Secondary goal removed", description: `Everything follows ${GOAL_PROFILES[primary].label.toLowerCase()}.` });
    },
    onError: (err: Error) => toast({ title: "Could not change your secondary goal", description: err.message, variant: "destructive" }),
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto" style={{ background: "var(--ink)", borderTop: `2px solid var(--volt)` }} data-testid="sheet-secondary-goal" onCloseAutoFocus={returnFocusTo("button-change-secondary-goal")}>
        <SheetHeader>
          <SheetTitle style={{ color: "var(--t1)", fontFamily: "var(--font-display)", fontSize: 16, letterSpacing: 0.5 }}>Secondary goal</SheetTitle>
        </SheetHeader>
        <SheetDescription style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, marginTop: 8, fontFamily: "var(--font-sans)" }}>
          {GOAL_PROFILES[primary].label} stays your main goal. A secondary goal gets a smaller dose in programs the AI builds for you, and your AI coach keeps it in mind. Your recommended plan and Quick Workout follow your main goal.
        </SheetDescription>
        <div
          role="radiogroup"
          aria-label="Secondary goal"
          style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}
          onKeyDown={(e) => {
            const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const i = choices.indexOf(picked);
            const next = choices[(Math.max(i, 0) + step + choices.length) % choices.length];
            setPicked(next);
            (e.currentTarget.querySelector(`[data-testid="button-secondary-goal-${next}"]`) as HTMLElement | null)?.focus();
          }}
        >
          {choices.map((key) => {
            const isPicked = picked === key;
            const label = key === "none" ? "None" : GOAL_PROFILES[key].label;
            const note = key === "none" ? `Everything follows ${GOAL_PROFILES[primary].label.toLowerCase()}.` : secondaryGoalSummary(primary, key, days);
            const calorieNote = key === "none" ? null : secondaryGoalCalorieNote(primary, key, calorieGoal);
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={isPicked}
                tabIndex={isPicked ? 0 : -1}
                onClick={() => setPicked(key)}
                data-testid={`button-secondary-goal-${key}`}
                style={{
                  textAlign: "left", padding: "10px 12px", minHeight: 44, cursor: "pointer",
                  background: isPicked ? tint(C.volt, 10) : C.ink2,
                  border: `1px solid ${isPicked ? C.volt : C.seam}`,
                  fontFamily: "var(--font-sans)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>{label}</span>
                  {key === (current ?? "none") && (
                    <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", padding: "2px 6px", color: C.t3, border: `1px solid ${C.seam}` }}>Current</span>
                  )}
                </div>
                <div style={{ color: C.t3, fontSize: 11, marginTop: 2 }}>{note}</div>
                {calorieNote && (
                  <div data-testid={`text-secondary-goal-calories-${key}`} style={{ color: C.t2, fontSize: 11, marginTop: 4, lineHeight: 1.45 }}>{calorieNote}</div>
                )}
              </button>
            );
          })}
        </div>
        <SheetFooter className="sticky -bottom-6" style={{ background: "var(--ink)", paddingBottom: 24, marginBottom: -24 }}>
          <button
            type="button"
            onClick={() => save.mutate(picked === "none" ? null : picked)}
            disabled={save.isPending || unchanged}
            data-testid="button-save-secondary-goal"
            style={{
              width: "100%", marginTop: 12, padding: "12px 16px", minHeight: 44,
              background: C.volt, color: C.void, border: "none", cursor: unchanged ? "default" : "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
              fontFamily: "var(--font-sans)", opacity: save.isPending || unchanged ? 0.5 : 1,
            }}
          >
            {save.isPending ? "Saving..." : unchanged ? "Pick a secondary goal" : picked === "none" ? "Remove secondary goal" : `Add ${GOAL_PROFILES[picked].label.toLowerCase()}`}
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function GoalCard({ profile, latestBody, bodyEntries }: { profile: UserProfile; latestBody: any; bodyEntries: any[] }) {
  const { weightUnit } = useUnits();
  const wConv = (lb: number) => weightUnit === "kg" ? lbToKg(lb).toFixed(1) : String(lb);
  const [editOpen, setEditOpen] = useState(false);
  const [trainingGoalOpen, setTrainingGoalOpen] = useState(false);
  const [secondaryGoalOpen, setSecondaryGoalOpen] = useState(false);
  const trainingGoal = goalOfProfile(profile);
  const secondaryGoal = secondaryGoalOf(profile);
  const clinicalPathway = isClinicalPathway(profile.pathway);
  // Task #356 — Change-pathway sheet state. Lives on GoalCard so it sits
  // contextually next to the existing pathway badge users already look at.
  const [pathwaySheetOpen, setPathwaySheetOpen] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<PendingPathwayChange | null>(null);

  // If the user was sent to the clinical intake page mid-flow, resume the
  // change-pathway sheet pre-filled with their selection on Profile mount.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_PATHWAY_STORAGE_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as PendingPathwayChange;
      if (draft && draft.pathway) {
        setPendingDraft(draft);
        setPathwaySheetOpen(true);
      }
    } catch {
      sessionStorage.removeItem(PENDING_PATHWAY_STORAGE_KEY);
    }
  }, []);

  // Deep-link from the slide menu's "Change Pathway" entry (/profile?pathway=change):
  // open the pathway selection sheet on mount so pathway switching is one tap
  // from anywhere in the redesigned UI.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("pathway") === "change") {
      setPendingDraft(null);
      setPathwaySheetOpen(true);
    }
  }, []);

  const { toast } = useToast();

  const currentWeightLb = latestBody?.weight || profile.currentWeightLb || 175;
  const bodyFatPercent = latestBody?.bodyFatPercent || profile.bodyFatPercent;

  const goalSubType = goalSubTypeOf(profile);

  const [editGoal, setEditGoal] = useState<GoalSlidersValue>({
    goalSubType,
    goalTargetValue: profile.goalTargetValue ?? profile.targetWeightLb ?? null,
    goalTargetDate: profile.goalTargetDate ? new Date(profile.goalTargetDate) : null,
    goalAggressiveness: profile.goalAggressiveness ?? 3,
    goalType: profile.goalType ?? "lose_fat",
  });

  const saveMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/profile", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      setEditOpen(false);
      toast({ title: "Goal updated!" });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const meta = GOAL_SUB_TYPE_META[goalSubType];

  // startingWeightLb is Day 0 snapshot; fall back to profile.currentWeightLb then live weight
  const startW = profile.startingWeightLb ?? profile.currentWeightLb ?? currentWeightLb;

  const projection = useMemo(() => {
    if (!profile.goalTargetValue) return null;
    return computeProjection({
      goalSubType,
      aggressiveness: profile.goalAggressiveness ?? 3,
      startingWeightLb: startW,
      startingBodyFatPercent: profile.startingBodyFatPercent ?? bodyFatPercent,
      targetValue: profile.goalTargetValue,
      targetDate: profile.goalTargetDate ? new Date(profile.goalTargetDate) : null,
    });
  }, [profile, startW, bodyFatPercent, goalSubType]);

  // ── Projection chart axis model ─────────────────────────────────────────
  // X is a NUMERIC "weeks from now" axis (negative = past actuals, 0 = Now,
  // positive = projection). Now (x=0) is the visual anchor between past and
  // future. When the user has no logged history, x starts at 0 so "Now" is
  // also the leftmost point. When they do have history, past entries appear
  // to the left of x=0 as dot-only "Actual" markers, time-aligned with the
  // projection so the user can compare projected vs reality on one chart.

  // Past actuals: each entry plotted at x = -weeksAgo (so they sit to the
  // left of Now). Most-recent-first sort then we keep up to 12 to keep the
  // chart legible.
  const actualDots = useMemo(() => {
    if (!bodyEntries || bodyEntries.length === 0) return [] as { x: number; weight: number }[];
    const nowMs = Date.now();
    return [...bodyEntries]
      .filter(e => e?.weight != null && e?.recordedAt)
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
      .slice(0, 12)
      .map(e => {
        const weeksAgo = (nowMs - new Date(e.recordedAt).getTime()) / (7 * 86400 * 1000);
        return {
          x: +(-weeksAgo).toFixed(2),
          weight: +(e.weight as number).toFixed(1),
        };
      });
  }, [bodyEntries]);

  // Projection points on the forward (positive-x) side. week 0 → x=0 = Now.
  const projectionPts = useMemo(() => projection?.points.map(p => ({
    x: p.week,
    weight: p.weightLb,
    lean: p.leanMassLb,
    fat: p.fatMassLb,
  })) ?? [], [projection]);

  // Merged dataset for a single LineChart. Sorted by x. Each point either
  // carries `weight/lean/fat` (projection) or `actual` (logged), never both.
  const chartPts = useMemo(() => {
    const merged: { x: number; weight?: number; lean?: number; fat?: number; actual?: number }[] = [];
    for (const a of actualDots) merged.push({ x: a.x, actual: a.weight });
    for (const p of projectionPts) merged.push({ x: p.x, weight: p.weight, lean: p.lean, fat: p.fat });
    merged.sort((a, b) => a.x - b.x);
    return merged;
  }, [actualDots, projectionPts]);

  // X domain. Always include 0 (Now) so the "Now" reference line renders.
  // Use the LAST plotted projection point as the right edge — the engine
  // caps points at 52 weeks even when weeksNeeded is larger (capped ETA
  // scenarios), so using weeksNeeded directly would leave a long empty
  // tail to the right and bunch milestone labels near the last point.
  const xDomain = useMemo(() => {
    const minX = Math.min(0, ...actualDots.map(a => a.x));
    const lastPlottedWeek = projectionPts.length > 0 ? projectionPts[projectionPts.length - 1].x : 0;
    return [Math.floor(minX), Math.max(lastPlottedWeek, 4)] as [number, number];
  }, [actualDots, projectionPts]);

  // Target weight reference line. Use the projection's final point so the line
  // matches what the engine actually plots (avoids a mismatch on gain_muscle
  // where lean + fat-on-bulk make the endpoint heavier than startW + target).
  const targetWeightLine = useMemo(() => {
    if (!projection || profile.goalTargetValue == null) return null;
    if (goalSubType === "lose_weight") return +(startW - profile.goalTargetValue).toFixed(1);
    if (goalSubType === "gain_muscle" || goalSubType === "lose_fat_percent") {
      const last = projection.points[projection.points.length - 1];
      return last ? +last.weightLb.toFixed(1) : null;
    }
    return null;
  }, [projection, goalSubType, startW, profile.goalTargetValue]);

  // 25/50/75 % milestone dots positioned ON the projected weight curve at
  // the corresponding numeric X (weeks from now).
  const milestoneDots = useMemo(() => {
    if (!projection || projection.points.length < 3) return [] as { x: number; weight: number; pct: number }[];
    const total = projection.weeksNeeded;
    return [0.25, 0.5, 0.75]
      .map(frac => {
        const targetWeek = Math.round(frac * total);
        const candidate = projection.points
          .reduce<{ p: typeof projection.points[number]; d: number } | null>((best, cur) => {
            const d = Math.abs(cur.week - targetWeek);
            if (best == null || d < best.d) return { p: cur, d };
            return best;
          }, null);
        if (!candidate) return null;
        return { x: candidate.p.week, weight: candidate.p.weightLb, pct: Math.round(frac * 100) };
      })
      .filter((x): x is { x: number; weight: number; pct: number } => x !== null);
  }, [projection]);

  // The "Now" anchor weight: first projection point (= current weight).
  const nowAnchorWeight = useMemo(() => projection?.points[0]?.weightLb ?? null, [projection]);

  // X-axis tick formatter: -3 → "-3w", 0 → "Now", 8 → "+8w".
  const xTickFmt = (v: number) => v === 0 ? "Now" : (v > 0 ? `+${v}w` : `${v}w`);

  // Progress: uses goalTargetValue as amount (lbs to lose/gain)
  const targetV = profile.goalTargetValue;
  const progress = useMemo(() => {
    if (!targetV) return null;
    // For lose_weight: measure movement toward startW - targetV (i.e. lbs lost)
    if (goalSubType === "lose_weight") {
      const lostSoFar = Math.max(0, startW - currentWeightLb);
      return Math.min(100, Math.round((lostSoFar / targetV) * 100));
    }
    if (goalSubType === "gain_muscle") {
      const gainedSoFar = Math.max(0, currentWeightLb - startW);
      return Math.min(100, Math.round((gainedSoFar / targetV) * 100));
    }
    return null;
  }, [startW, targetV, currentWeightLb, goalSubType]);

  const aggrLabel = profile.goalAggressiveness ? AGGRESSIVENESS_LABELS[profile.goalAggressiveness - 1] : null;
  const AGGR_COLORS = [C.emerald, C.emerald, C.amber, C.amber, C.crimson];
  const aggrColor = profile.goalAggressiveness ? AGGR_COLORS[profile.goalAggressiveness - 1] : C.volt;

  return (
    <>
      <div
        data-testid="card-goal"
        style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`, padding: 16 }}
      >
        {/* Calorie goal (2026-12-21): the calorie bucket the AI prompts call
            "Calorie goal". Headed "GOAL" it read "GOAL · GAIN LEAN MUSCLE"
            above "Training goal: Maximal strength". It is a row like Pathway
            and Training goal below: label, badge under it, 44 px pencil. On
            one line at 320 px "Calorie goal" wrapped and the badge was cut
            to "GAIN LEAN M…". */}
        <div
          data-testid="row-calorie-goal"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "6px 12px", marginBottom: 8, background: C.ink, border: `1px solid ${C.seam}` }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)" }}>Calorie goal</div>
            <span
              data-testid="badge-goal-type"
              style={{
                display: "inline-block", marginTop: 4,
                background: tint(C.volt, 12), color: C.volt,
                padding: "3px 8px", fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
                fontFamily: "var(--font-sans)",
              }}
            >{meta.label}</span>
          </div>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            data-testid="button-edit-goal"
            aria-label="Edit calorie goal"
            style={{ flexShrink: 0, background: "transparent", border: `1px solid ${C.seam}`, cursor: "pointer", padding: 6, minWidth: 44, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <Ic n="pencil" sz={13} col={C.t2} />
          </button>
        </div>

        {/* Pathway. Task #356 — the change-pathway entry point (see
            ChangePathwaySheet above). Named as a pathway: since 2026-12-18 a
            goal change moves her goal but not her pathway. */}
        <div
          data-testid="row-pathway"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "6px 12px", marginBottom: 8, background: C.ink, border: `1px solid ${C.seam}` }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)" }}>Pathway</div>
            {profile.pathway && PATHWAYS[profile.pathway] ? (
              <span
                data-testid="badge-pathway"
                style={{
                  display: "inline-block", marginTop: 4,
                  background: tint(PATHWAYS[profile.pathway].color, 12), color: PATHWAYS[profile.pathway].color,
                  padding: "3px 8px", fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
              >{PATHWAYS[profile.pathway].label} pathway</span>
            ) : (
              <div data-testid="text-pathway-none" style={{ color: C.t3, fontSize: 12, marginTop: 3, fontFamily: "var(--font-sans)" }}>None chosen</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => { setPendingDraft(null); setPathwaySheetOpen(true); }}
            data-testid="button-change-pathway"
            aria-label="Change pathway"
            style={{
              flexShrink: 0, background: "transparent", border: `1px solid ${C.seam}`, color: C.t2,
              padding: "6px 12px", minHeight: 44, fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
              textTransform: "uppercase", fontFamily: "var(--font-sans)", cursor: "pointer",
            }}
          >Change</button>
        </div>

        {/* Training goal (P3, 2026-12-19): the goal her plan, Quick Workout
            and the AI are built around. A clinical pathway sets it to return
            to activity while it lasts, so there is nothing to pick then. */}
        <div
          data-testid="row-training-goal"
          style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, padding: "10px 12px", marginBottom: 12, background: C.ink, border: `1px solid ${C.seam}` }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)" }}>Training goal</div>
            <div data-testid="text-training-goal" style={{ color: C.t1, fontSize: 14, fontWeight: 700, marginTop: 3, fontFamily: "var(--font-sans)" }}>{GOAL_PROFILES[trainingGoal].label}</div>
            <div data-testid="text-training-goal-note" style={{ color: C.t3, fontSize: 11, marginTop: 2, lineHeight: 1.4, fontFamily: "var(--font-sans)" }}>
              {clinicalPathway
                ? `Set by your ${PATHWAYS[profile.pathway as PathwayKey]?.label ?? "clinical"} pathway while it lasts. You can pick your own goal again after you change pathway.`
                : GOAL_PROFILES[trainingGoal].promise}
            </div>
          </div>
          {!clinicalPathway && (
            <button
              type="button"
              onClick={() => setTrainingGoalOpen(true)}
              data-testid="button-change-training-goal"
              aria-label="Change training goal"
              style={{
                flexShrink: 0, background: "transparent", border: `1px solid ${C.seam}`, color: C.t2,
                padding: "6px 12px", minHeight: 44, fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
                textTransform: "uppercase", fontFamily: "var(--font-sans)", cursor: "pointer",
              }}
            >Change</button>
          )}
        </div>

        {/* Secondary goal (P3, 2026-12-24). Not offered on a clinical
            pathway or while her goal is return to activity: those limits
            come first and nothing is added on top. */}
        {!clinicalPathway && trainingGoal !== "return_to_activity" && (
          <div
            data-testid="row-secondary-goal"
            style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, padding: "10px 12px", marginTop: -4, marginBottom: 12, background: C.ink, border: `1px solid ${C.seam}` }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)" }}>Secondary goal</div>
              <div data-testid="text-secondary-goal" style={{ color: secondaryGoal ? C.t1 : C.t3, fontSize: secondaryGoal ? 14 : 12, fontWeight: secondaryGoal ? 700 : 400, marginTop: 3, fontFamily: "var(--font-sans)" }}>
                {secondaryGoal ? GOAL_PROFILES[secondaryGoal].label : "None"}
              </div>
              <div data-testid="text-secondary-goal-note" style={{ color: C.t3, fontSize: 11, marginTop: 2, lineHeight: 1.4, fontFamily: "var(--font-sans)" }}>
                {secondaryGoal
                  ? secondaryGoalSummary(trainingGoal, secondaryGoal, profile.daysPerWeek ?? 3)
                  : "Optional. Something to keep alive alongside your main goal."}
              </div>
              {secondaryGoal && (() => {
                const note = secondaryGoalCalorieNote(trainingGoal, secondaryGoal, profile.goalType ? GOAL_SUB_TYPE_META[goalSubTypeOf(profile)].label : null);
                return note ? <div data-testid="text-secondary-goal-calories" style={{ color: C.t2, fontSize: 11, marginTop: 4, lineHeight: 1.4, fontFamily: "var(--font-sans)" }}>{note}</div> : null;
              })()}
            </div>
            <button
              type="button"
              onClick={() => setSecondaryGoalOpen(true)}
              data-testid="button-change-secondary-goal"
              aria-label={secondaryGoal ? "Change secondary goal" : "Add a secondary goal"}
              style={{
                flexShrink: 0, background: "transparent", border: `1px solid ${C.seam}`, color: C.t2,
                padding: "6px 12px", minHeight: 44, fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
                textTransform: "uppercase", fontFamily: "var(--font-sans)", cursor: "pointer",
              }}
            >{secondaryGoal ? "Change" : "Add"}</button>
          </div>
        )}

        {/* Key stats row */}
        {/* Two columns when there's no target: three left an empty grey cell
            (the grid's seam colour) for every maintain/healthspan athlete. */}
        <div data-testid="goal-stats" style={{ display: "grid", gridTemplateColumns: `repeat(${targetV != null ? 3 : 2}, 1fr)`, gap: 1, background: C.seam, border: `1px solid ${C.seam}`, marginBottom: 12 }}>
          <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
            <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)", marginBottom: 4 }}>Current</div>
            <div data-testid="text-goal-current-weight" style={{ color: C.t1, fontSize: 15, fontWeight: 700, fontFamily: "var(--font-sans)", fontVariantNumeric: "tabular-nums" }}>{wConv(currentWeightLb)} {weightUnit}</div>
          </div>
          {targetV != null && (
            <div style={{ background: tint(C.volt, 6), padding: 10, textAlign: "center" }}>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)", marginBottom: 4 }}>Target</div>
              <div data-testid="text-goal-target" style={{ color: C.volt, fontSize: 15, fontWeight: 700, fontFamily: "var(--font-sans)", fontVariantNumeric: "tabular-nums" }}>{meta.unit === "lb" ? wConv(targetV) : targetV} {meta.unit === "lb" ? weightUnit : meta.unit}</div>
            </div>
          )}
          <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
            <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", fontFamily: "var(--font-sans)", marginBottom: 4 }}>ETA</div>
            <div data-testid="text-goal-eta" style={{ color: C.t2, fontSize: 12, fontWeight: 700, fontFamily: "var(--font-sans)" }}>
              {projection ? `${projection.weeksNeeded}w` : "—"}
            </div>
          </div>
        </div>

        {/* Countdown + pace */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10, color: C.t4, fontFamily: "var(--font-sans)", marginBottom: 10 }}>
          {projection?.weeksNeeded != null && (
            <span data-testid="text-goal-countdown" style={{ color: C.t3 }}>
              {projection.weeksNeeded} week{projection.weeksNeeded !== 1 ? "s" : ""} remaining
            </span>
          )}
          {aggrLabel && (
            <span data-testid="text-goal-aggressiveness" style={{ color: aggrColor, fontWeight: 700 }}>{aggrLabel}</span>
          )}
          {projection && !projection.isAchievable && (
            <span style={{ color: C.amber }}>Pace mismatch</span>
          )}
        </div>

        {/* Progress bar */}
        {progress !== null && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: C.t4, fontFamily: "var(--font-sans)", marginBottom: 6 }}>
              <span>Start: {wConv(startW)} {weightUnit}</span>
              <span data-testid="text-goal-progress">{progress}% to goal</span>
              {targetV != null && <span>Goal: {meta.unit === "lb" ? wConv(targetV) : targetV} {meta.unit === "lb" ? weightUnit : meta.unit}</span>}
            </div>
            <div data-testid="progress-goal">
              <ThinBar pct={progress / 100} color={C.volt} h={4} />
            </div>
          </div>
        )}

        {/* Projection chart — numeric "weeks from now" axis. Past actuals (if
            any) plot as dots at negative x, projection runs from x=0 (Now)
            forward. When there is no history, x=0 is the leftmost point. A
            strong "Now" reference line + dot anchor the present moment. */}
        {projectionPts.length > 2 && (
          <ResponsiveContainer width="100%" height={140}>
            <LineChart data={chartPts} margin={{ top: 12, right: 12, left: -24, bottom: 0 }}>
              <XAxis
                type="number"
                dataKey="x"
                domain={xDomain}
                tickFormatter={xTickFmt}
                tick={{ fill: "var(--t4)", fontSize: 8 }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                allowDecimals={false}
              />
              <YAxis
                domain={["auto", "auto"]}
                tick={{ fill: "var(--t4)", fontSize: 8 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{ background: "var(--ink-2)", border: "1px solid var(--seam)", fontSize: 9, fontFamily: "var(--font-sans)" }}
                itemStyle={{ color: "var(--t1)" }}
                labelFormatter={(v) => xTickFmt(v as number)}
              />

              {/* Target weight reference line */}
              {targetWeightLine != null && (
                <ReferenceLine
                  y={targetWeightLine}
                  stroke="var(--volt)"
                  strokeDasharray="4 3"
                  strokeWidth={1}
                  label={{ value: `Goal ${wConv(targetWeightLine)}${weightUnit}`, fill: "var(--volt)", fontSize: 8, position: "insideTopRight" }}
                />
              )}

              {/* "Now" vertical reference line at x=0 */}
              <ReferenceLine
                x={0}
                stroke="var(--t3)"
                strokeDasharray="2 3"
                strokeWidth={1}
                label={{ value: "Now", fill: "var(--t2)", fontSize: 9, position: "top" }}
              />

              {/* Projected weight / lean / fat — forward only (positive x) */}
              <Line type="monotone" dataKey="weight" stroke="var(--sapphire)" strokeWidth={1.5} dot={false} name="Projected" connectNulls={false} />
              <Line type="monotone" dataKey="lean"   stroke="var(--volt)"     strokeWidth={1}   dot={false} name="Lean"      connectNulls={false} />
              <Line type="monotone" dataKey="fat"    stroke="var(--amber)"    strokeWidth={1}   dot={false} name="Fat"       connectNulls={false} />

              {/* Actual logged weights — dot-only series (no connecting line so
                  it doesn't visually compete with the projection) */}
              <Line
                type="monotone"
                dataKey="actual"
                stroke="transparent"
                strokeWidth={0}
                dot={{ r: 2.8, fill: "var(--emerald)", stroke: "var(--ink-2)", strokeWidth: 1 }}
                activeDot={{ r: 3.5, fill: "var(--emerald)", stroke: "var(--ink-2)", strokeWidth: 1 }}
                name="Actual"
                connectNulls={false}
              />

              {/* "Now" anchor dot — sits exactly on the projection start so the
                  user sees current weight as the boundary between past/future. */}
              {nowAnchorWeight != null && (
                <ReferenceDot
                  x={0}
                  y={nowAnchorWeight}
                  r={3.5}
                  fill="var(--sapphire)"
                  stroke="var(--ink-2)"
                  strokeWidth={1.5}
                  ifOverflow="visible"
                />
              )}

              {/* 25/50/75% milestone DOTS positioned on the projected weight curve */}
              {milestoneDots.map((m, i) => (
                <ReferenceDot
                  key={`ms-${i}`}
                  x={m.x}
                  y={m.weight}
                  r={3}
                  fill="var(--volt)"
                  stroke="var(--ink-2)"
                  strokeWidth={1}
                  label={{ value: `${m.pct}%`, position: "top", fill: "var(--t3)", fontSize: 8 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}

        {/* Chart legend */}
        {projectionPts.length > 2 && (
          <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 6, fontSize: 9, color: C.t4, fontFamily: "var(--font-sans)", flexWrap: "wrap" }} data-testid="legend-projection-chart">
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 10, height: 1.5, background: "var(--sapphire)" }} /> Projected
            </span>
            {actualDots.length > 0 && (
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 6, height: 6, borderRadius: 3, background: "var(--emerald)", border: "1px solid var(--ink-2)" }} /> Actual
              </span>
            )}
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: 3, background: "var(--volt)", border: "1px solid var(--ink-2)" }} /> Milestone
            </span>
            {targetWeightLine != null && (
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 10, height: 1.5, background: "var(--volt)" }} /> Goal
              </span>
            )}
          </div>
        )}
      </div>

      {/* Edit Goal — Shadcn Sheet */}
      <Sheet open={editOpen} onOpenChange={setEditOpen}>
        <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto" style={{ background: "var(--ink)", borderTop: `2px solid var(--volt)` }}>
          <SheetHeader>
            <SheetTitle style={{ color: "var(--t1)", fontFamily: "var(--font-display)", fontSize: 16, letterSpacing: 0.5 }}>Edit calorie goal</SheetTitle>
          </SheetHeader>
          <div style={{ paddingTop: 16, paddingBottom: 8 }}>
            <GoalSliders
              currentWeightLb={currentWeightLb}
              bodyFatPercent={bodyFatPercent}
              value={editGoal}
              onChange={setEditGoal}
            />
          </div>
          <SheetFooter>
            <button
              onClick={() => saveMutation.mutate({
                ...profile,
                goalSubType: editGoal.goalSubType,
                goalTargetValue: resolveGoalTargetValue(editGoal.goalSubType, editGoal.goalTargetValue, bodyFatPercent),
                goalTargetDate: editGoal.goalTargetDate?.toISOString() ?? null,
                goalAggressiveness: editGoal.goalAggressiveness,
                goalType: editGoal.goalType,
              })}
              disabled={saveMutation.isPending}
              data-testid="button-save-goal-edit"
              style={{
                width: "100%", marginTop: 20, padding: "12px 16px",
                background: C.volt, color: C.void, border: "none", cursor: "pointer",
                fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
                fontFamily: "var(--font-sans)", opacity: saveMutation.isPending ? 0.7 : 1,
              }}
            >
                {saveMutation.isPending ? "Saving..." : "Save Goal"}
            </button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <TrainingGoalSheet open={trainingGoalOpen} onOpenChange={setTrainingGoalOpen} profile={profile} />
      <SecondaryGoalSheet open={secondaryGoalOpen} onOpenChange={setSecondaryGoalOpen} profile={profile} />

      {/* Task #356 — Change-pathway sheet, mounted alongside the existing
          edit-goal sheet so it shares the same contextual surface. */}
      <ChangePathwaySheet
        open={pathwaySheetOpen}
        onOpenChange={setPathwaySheetOpen}
        currentPathway={profile.pathway ?? null}
        initialDraft={pendingDraft}
      />
    </>
  );
}

function ProfileDashboard({ profile, programs }: { profile: UserProfile; programs: ProgramData[] }) {
  const { weightUnit } = useUnits();
  const wConv = (lb: number) => weightUnit === "kg" ? lbToKg(lb).toFixed(1) : String(lb);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);

  const { data: saturation } = useQuery<any>({
    queryKey: ["/api/creatine/saturation"],
  });

  const { data: bodyEntries } = useQuery<any[]>({
    queryKey: ["/api/body-composition"],
  });

  // Live progress for the Self Assessment Training Tools row.
  const { data: assessmentsList } = useQuery<Array<{ assessmentType: string }>>({
    queryKey: ["/api/assessments"],
  });

  const latestBody = bodyEntries?.[0];

  const resetMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/profile", { ...profile, onboardingCompleted: false });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
    },
  });

  const recommendedProgram = profile.recommendedProgramId
    ? programs.find(p => p.id === profile.recommendedProgramId)
    : null;

  const goalProgress = profile.targetWeightLb && profile.currentWeightLb
    ? (() => {
        const start = profile.currentWeightLb;
        const target = profile.targetWeightLb;
        const current = latestBody?.weight || start;
        const totalDiff = Math.abs(target - start);
        if (totalDiff === 0) return 100;
        const progress = Math.abs(current - start) / totalDiff;
        const direction = target > start ? (current >= start ? progress : 0) : (current <= start ? progress : 0);
        return Math.min(100, Math.round(direction * 100));
      })()
    : null;

  // ─── Hero metrics — mirror analytics/programs hero pattern ─────────
  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
  }).toUpperCase();
  const heroPathwayLabel = profile.pathway && PATHWAYS[profile.pathway]
    ? PATHWAYS[profile.pathway].label.toUpperCase()
    : GOAL_PROFILES[goalOfProfile(profile)].label.toUpperCase();
  const heroPathwayColor = profile.pathway && PATHWAYS[profile.pathway]
    ? PATHWAYS[profile.pathway].color
    : C.volt;
  const heroFirstName = (profile.name || "Athlete").split(" ")[0];
  const DISP = "var(--font-display)";

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }} data-testid="page-profile">
      <div style={{ maxWidth: 512, margin: "0 auto", display: "flex", flexDirection: "column" }}>

        {/* ══ HERO ══════════════════════════════════════════════════════ */}
        <div data-testid="profile-hero" style={{ position: "relative", overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse at 20% 0%, ${tint(C.volt, 12)}, transparent 55%),
                radial-gradient(ellipse at 85% 65%, ${tint(heroPathwayColor, 10)}, transparent 50%),
                linear-gradient(170deg, ${tint(C.volt, 5)}, ${C.ink})`,
            }}
          />
          <svg
            style={{ position: "absolute", inset: 0, opacity: 0.05 }}
            width="100%"
            height="100%"
            viewBox="0 0 430 260"
            preserveAspectRatio="none"
          >
            {Array.from({ length: 16 }).map((_, i) => (
              <line
                key={i}
                x1={i * 34 - 180}
                y1={0}
                x2={i * 34 + 200}
                y2={260}
                stroke={C.volt}
                strokeWidth={0.8}
              />
            ))}
          </svg>
          {/* Decorative person glyph */}
          <svg
            style={{ position: "absolute", right: -10, top: 24, opacity: 0.05 }}
            width={220}
            height={220}
            viewBox="0 0 24 24"
          >
            <path
              d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z"
              fill="none"
              stroke={C.volt}
              strokeWidth={1.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: 3,
              background: `linear-gradient(180deg,transparent,${C.volt},transparent)`,
            }}
          />

          <div style={{ position: "relative", padding: "16px 20px 22px" }}>
            {/* Top action row — back arrow + edit button */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <button aria-label="Back"
                onClick={() => setLocation("/")}
                data-testid="button-back-dashboard"
                style={{
                  width: 32, height: 32,
                  background: tint(C.ink, 55),
                  backdropFilter: "blur(10px)",
                  border: `1px solid ${C.seam}`,
                  borderRadius: 10,
                  cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <Ic n="arrow" sz={16} col={C.t2} sx={{ transform: "rotate(180deg)" }} />
              </button>
              <button
                onClick={() => resetMutation.mutate()}
                data-testid="button-edit-profile"
                style={{
                  padding: "7px 14px",
                  background: tint(C.ink, 55),
                  backdropFilter: "blur(10px)",
                  border: `1px solid ${C.seam}`, color: C.t2, cursor: "pointer",
                  borderRadius: 10,
                  fontSize: 10, fontWeight: 700, letterSpacing: 1,
                  textTransform: "uppercase", fontFamily: "var(--font-sans)",
                }}
              >
                Edit
              </button>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: 18,
              }}
            >
              <div data-testid="text-profile-title">
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: C.t4,
                    letterSpacing: 1.8,
                    textTransform: "uppercase",
                    marginBottom: 6,
                  }}
                  data-testid="text-hero-date"
                >
                  {todayStr} · HELLO {heroFirstName.toUpperCase()}
                </div>
                <div data-testid="text-page-title" style={{ fontFamily: "var(--font-sans)", fontSize: 26, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.15, color: "var(--t1)" }}>Your Profile</div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  alignItems: "flex-end",
                }}
              >
                <div
                  style={{
                    background: tint(C.ink, 55),
                    backdropFilter: "blur(10px)",
                    border: `1px solid ${tint(heroPathwayColor, 21)}`,
                    borderRadius: 22,
                    padding: "6px 13px",
                    maxWidth: 160,
                  }}
                  data-testid="badge-pathway"
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: pathwayInk(heroPathwayColor),
                      letterSpacing: 0.5,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "block",
                    }}
                  >
                    {heroPathwayLabel}
                  </span>
                </div>
                {profile.age && profile.sex && (
                  <div
                    style={{
                      background: tint(C.ink, 55),
                      backdropFilter: "blur(10px)",
                      border: `1px solid ${tint(C.emerald, 21)}`,
                      borderRadius: 22,
                      padding: "6px 13px",
                    }}
                    data-testid="badge-bio"
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, color: C.emerald, letterSpacing: 0.5 }}>
                      {profile.age} · {profile.sex === "male" ? "M" : "F"}
                    </span>
                  </div>
                )}
                {/* Task #299 — experience tier chip. Read-only here; the
                    classifier owns the value and the dashboard shows it
                    too. Tier always exists post-backfill, but we still
                    guard against it being null on a brand-new profile. */}
                {(profile as any).experienceTier && (
                  <div
                    style={{
                      background: tint(C.ink, 55),
                      backdropFilter: "blur(10px)",
                      border: `1px solid ${tint(C.volt, 21)}`,
                      borderRadius: 22,
                      padding: "6px 13px",
                    }}
                    data-testid="badge-experience-tier"
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, color: C.volt, letterSpacing: 0.5, textTransform: "uppercase" }}>
                      {(() => {
                        // Self-reported level is a floor until the classifier
                        // catches up (it used to say Novice after "Intermediate").
                        const rank: Record<string, number> = { novice: 0, beginner: 0, intermediate: 1, advanced: 2 };
                        const tier = (profile as any).experienceTier as string;
                        const reported = (profile as any).trainingExperience as string | null;
                        return reported && (rank[reported] ?? 0) > (rank[tier] ?? 0) ? reported : tier;
                      })()}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div
              data-testid="hero-kpi-strip"
              style={{
                display: "flex",
                background: tint(C.ink, 40),
                backdropFilter: "blur(8px)",
                border: `1px solid ${C.seamB}`,
                borderRadius: 14,
                overflow: "hidden",
              }}
            >
              <ProfileHeroKpi
                val={profile.currentWeightLb != null ? wConv(profile.currentWeightLb) : "—"}
                sub={profile.currentWeightLb != null ? `${weightUnit} now` : "Weight"}
                color={C.volt}
                borderRight
                testId="kpi-weight"
              />
              <ProfileHeroKpi
                val={profile.bodyFatPercent != null ? `${profile.bodyFatPercent}%` : "—"}
                sub="Body Fat"
                color={C.emerald}
                borderRight
                testId="kpi-bf"
              />
              <ProfileHeroKpi
                val={profile.recommendedCalories != null ? profile.recommendedCalories : "—"}
                sub="kcal/day"
                color={C.amber}
                borderRight
                testId="kpi-cals"
              />
              <ProfileHeroKpi
                val={goalProgress != null ? `${goalProgress}%` : "—"}
                sub="Goal"
                color={C.sapphire}
                borderRight={false}
                testId="kpi-goal"
              />
            </div>
          </div>
        </div>

      <div style={{ padding: "20px 20px 96px", display: "flex", flexDirection: "column", gap: 20 }}>
      {profile.pathway && PATHWAYS[profile.pathway] && (
        <PathwayExplainerPanel pathway={profile.pathway} />
      )}
      <div
        data-testid="card-personal-info"
        style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`, padding: 16 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
          <div style={{
            width: 48, height: 48, background: tint(C.volt, 8),
            border: `1px solid ${tint(C.volt, 16)}`,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Ic n="person" sz={22} col={C.volt} />
          </div>
          <div>
            <h2
              data-testid="text-profile-name"
              style={{ color: C.t1, fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, lineHeight: 1.1 }}
            >{profile.name || "User"}</h2>
            <div style={{ color: C.t4, fontSize: 12, marginTop: 2, fontFamily: "var(--font-sans)" }}>
              {profile.age && `${profile.age} yrs`}
              {profile.sex && ` · ${profile.sex === "male" ? "Male" : "Female"}`}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
          {profile.heightInches && (
            <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
              <Ic n="ruler" sz={12} col={C.t4} />
              <div data-testid="text-profile-height" style={{ color: C.t1, fontFamily: "var(--font-sans)", fontSize: 14, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {formatHeight(profile.heightInches)}
              </div>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>Height</div>
            </div>
          )}
          {profile.currentWeightLb && (
            <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
              <Ic n="scale" sz={12} col={C.t4} />
              <div data-testid="text-profile-weight" style={{ color: C.t1, fontFamily: "var(--font-sans)", fontSize: 14, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {wConv(profile.currentWeightLb)} {weightUnit}
              </div>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>Weight</div>
            </div>
          )}
          {profile.bodyFatPercent && (
            <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
              <Ic n="activity" sz={12} col={C.t4} />
              <div data-testid="text-profile-bodyfat" style={{ color: C.t1, fontFamily: "var(--font-sans)", fontSize: 14, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {profile.bodyFatPercent}%
              </div>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>Body Fat</div>
            </div>
          )}
        </div>

        {profile.activityLevel && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.seam}` }}>
            <VLabel>Activity Level</VLabel>
            <div data-testid="text-profile-activity" style={{ color: C.t1, fontSize: 13, fontWeight: 600, marginTop: 4, fontFamily: "var(--font-sans)" }}>
              {ACTIVITY_LABELS[profile.activityLevel] || profile.activityLevel}
            </div>
          </div>
        )}
      </div>

      <AppModeCard profile={profile} />

      <CoachPersonaCard profile={profile} />

      <SubscriptionCard />

      <ShiftScheduleCard />

      {profile.goalType && <GoalCard profile={profile} latestBody={latestBody} bodyEntries={bodyEntries ?? []} />}

      {profile.recommendedCalories && (
        <div
          data-testid="card-macros"
          style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`, padding: 16 }}
        >
          <VLabel style={{ marginBottom: 12 }}>Daily Macros</VLabel>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            <div style={{ textAlign: "center" }}>
              <div data-testid="text-daily-calories" style={{ fontVariantNumeric: "tabular-nums" }}>
                <Num size={22} color={C.volt}>{profile.recommendedCalories}</Num>
              </div>
              <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Calories</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div data-testid="text-daily-protein" style={{ fontVariantNumeric: "tabular-nums" }}>
                <Num size={22} color={C.t1}>{profile.recommendedProteinG}g</Num>
              </div>
              <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Protein</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div data-testid="text-daily-carbs" style={{ fontVariantNumeric: "tabular-nums" }}>
                <Num size={22} color={C.t1}>{profile.recommendedCarbsG}g</Num>
              </div>
              <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Carbs</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div data-testid="text-daily-fat" style={{ fontVariantNumeric: "tabular-nums" }}>
                <Num size={22} color={C.t1}>{profile.recommendedFatG}g</Num>
              </div>
              <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Fat</div>
            </div>
          </div>
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.seam}` }}>
            <div style={{ display: "flex", height: 4, overflow: "hidden" }}>
              {(() => {
                const total = (profile.recommendedProteinG || 0) * 4 + (profile.recommendedCarbsG || 0) * 4 + (profile.recommendedFatG || 0) * 9;
                const proteinPct = total > 0 ? ((profile.recommendedProteinG || 0) * 4 / total) * 100 : 33;
                const carbsPct = total > 0 ? ((profile.recommendedCarbsG || 0) * 4 / total) * 100 : 33;
                const fatPct = total > 0 ? ((profile.recommendedFatG || 0) * 9 / total) * 100 : 34;
                return (
                  <>
                    <div style={{ background: C.volt, width: `${proteinPct}%` }} />
                    <div style={{ background: C.emerald, width: `${carbsPct}%` }} />
                    <div style={{ background: C.amber, width: `${fatPct}%` }} />
                  </>
                );
              })()}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.t4, marginTop: 6, fontFamily: "var(--font-sans)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, background: C.volt, display: "inline-block" }} /> Protein</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, background: C.emerald, display: "inline-block" }} /> Carbs</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, background: C.amber, display: "inline-block" }} /> Fat</span>
            </div>
          </div>
        </div>
      )}

      {recommendedProgram && (
        <button
          onClick={() => setLocation("/programs")}
          data-testid="card-rec-program"
          style={{
            display: "block", width: "100%", textAlign: "left",
            background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
            padding: 14, cursor: "pointer",
          }}
        >
          <VLabel style={{ marginBottom: 10 }}>Recommended Program</VLabel>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 40, height: 40, background: tint(C.volt, 12),
              border: `1px solid ${tint(C.volt, 20)}`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Ic n="trophy" sz={18} col={C.volt} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ color: C.t1, fontSize: 13, fontWeight: 600, margin: 0, fontFamily: "var(--font-sans)" }}>{recommendedProgram.name}</p>
              <p style={{ color: C.t4, fontSize: 10, margin: "2px 0 0", fontFamily: "var(--font-sans)" }}>{recommendedProgram.daysPerWeek}x/week &middot; {recommendedProgram.totalWeeks} weeks</p>
            </div>
            <Ic n="chevR" sz={14} col={C.t4} />
          </div>
        </button>
      )}

      {latestBody && (
        <button
          onClick={() => setLocation("/body")}
          data-testid="card-body-summary"
          style={{
            display: "block", width: "100%", textAlign: "left",
            background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.sapphire}`,
            padding: 16, cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <VLabel>Body Composition</VLabel>
            <Ic n="chevR" sz={14} col={C.t4} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
            {latestBody.weight && (
              <div style={{ textAlign: "center" }}>
                <div data-testid="text-body-weight" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <Num size={22} color={C.sapphire}>{wConv(latestBody.weight)}</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>{weightUnit}</div>
              </div>
            )}
            {latestBody.bodyFatPercent && (
              <div style={{ textAlign: "center" }}>
                <div data-testid="text-body-fat" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <Num size={22} color={C.sapphire}>{latestBody.bodyFatPercent}%</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Body Fat</div>
              </div>
            )}
            {latestBody.weight && latestBody.bodyFatPercent && (
              <div style={{ textAlign: "center" }}>
                <div data-testid="text-body-lean" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <Num size={22} color={C.sapphire}>{(latestBody.weight * (1 - latestBody.bodyFatPercent / 100)).toFixed(1)}</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Lean Mass</div>
              </div>
            )}
          </div>
        </button>
      )}

      {saturation && saturation.tracking === false && (
        // Nothing logged: no modelled percentage and no red "Depleted" badge
        // for an athlete who simply doesn't take creatine.
        <button
          onClick={() => setLocation("/creatine")}
          data-testid="card-creatine-summary"
          aria-label="Creatine: not tracking. Open the creatine tracker"
          style={{
            display: "block", width: "100%", textAlign: "left",
            background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.t5}`,
            padding: 16, cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <VLabel>Creatine</VLabel>
            <Ic n="chevR" sz={14} col={C.t4} />
          </div>
          <div data-testid="text-creatine-not-tracking" style={{ color: C.t2, fontSize: 14, fontWeight: 600 }}>
            {saturation.status?.label ?? "Not tracking"}
          </div>
          <div style={{ color: C.t4, fontSize: 12, marginTop: 4, lineHeight: 1.4 }}>
            {saturation.status?.description ?? "Log a dose if you take creatine, and saturation tracking starts from there."}
          </div>
        </button>
      )}

      {saturation && saturation.tracking !== false && saturation.current && (() => {
        const colorStr: string = saturation.status?.color || "";
        const statusColor =
          /green|emerald/i.test(colorStr) ? C.emerald
          : /yellow|amber|orange/i.test(colorStr) ? C.amber
          : /red|crimson|rose/i.test(colorStr) ? C.crimson
          : /blue|cyan|sapphire/i.test(colorStr) ? C.sapphire
          : /purple|violet|orchid|pink/i.test(colorStr) ? C.orchid
          : C.volt;
        return (
          <button
            onClick={() => setLocation("/creatine")}
            data-testid="card-creatine-summary"
            style={{
              display: "block", width: "100%", textAlign: "left",
              background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
              padding: 16, cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <VLabel>Creatine Status</VLabel>
              <Ic n="chevR" sz={14} col={C.t4} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ display: "flex", justifyContent: "center", marginBottom: 6 }}>
                  <Ic n="trophy" sz={14} col={C.sapphire} />
                </div>
                <div data-testid="text-creatine-muscle" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <Num size={22} color={C.t1}>{Math.round(saturation.current.muscle)}%</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Muscle</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ display: "flex", justifyContent: "center", marginBottom: 6 }}>
                  <Ic n="cpu" sz={14} col={C.orchid} />
                </div>
                <div data-testid="text-creatine-brain" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <Num size={22} color={C.t1}>{Math.round(saturation.current.brain)}%</Num>
                </div>
                <div style={{ color: C.t4, fontSize: 9, marginTop: 4, fontFamily: "var(--font-sans)", letterSpacing: 1, textTransform: "uppercase" }}>Brain</div>
              </div>
            </div>
            {saturation.status && (
              <div style={{ marginTop: 12, textAlign: "center" }}>
                <span
                  data-testid="badge-creatine-status"
                  style={{
                    display: "inline-block",
                    background: tint(statusColor, 12), color: statusColor,
                    padding: "4px 8px", fontSize: 10, fontWeight: 700,
                    letterSpacing: 1.5, textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  {saturation.status.label}
                </span>
              </div>
            )}
          </button>
        );
      })()}

      <CoachSection />

      <ClientAssignmentsSection />

      {(() => {
        // Live count for the Assessments row so athletes can see at a glance
        // how much of the 6-screen self assessment they've finished.
        const ASSESSMENT_TOTAL = 6;
        const VoltRow = ({ item, kind }: { item: { href: string; icIc: string; label: string; desc: string; color: string; badge?: ReactNode; rightSlot?: ReactNode }; kind: string }) => (
          <button
            onClick={() => setLocation(item.href)}
            data-testid={`card-${kind}-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
            style={{
              width: "100%", display: "flex", alignItems: "center", gap: 12,
              padding: "12px 14px", background: C.ink2, border: "none",
              cursor: "pointer", textAlign: "left",
            }}
          >
            <div style={{ width: 3, height: 32, background: item.color, flexShrink: 0 }} />
            <div style={{
              width: 32, height: 32, background: tint(item.color, 8),
              border: `1px solid ${tint(item.color, 16)}`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Ic n={item.icIc} sz={15} col={item.color} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)" }}>{item.label}</div>
                {item.badge}
              </div>
              <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "var(--font-sans)" }}>{item.desc}</div>
            </div>
            {item.rightSlot ?? <Ic n="chevR" sz={12} col={C.t4} />}
          </button>
        );

        const ASSESSMENT_TYPES = ["parq_plus", "nasm_opt", "fms", "y_balance", "rom", "adaptive"];
        const completedAssessments = Array.isArray(assessmentsList)
          ? new Set(
              assessmentsList
                .filter((a) => ASSESSMENT_TYPES.includes(a.assessmentType))
                .map((a) => a.assessmentType),
            ).size
          : 0;
        const assessmentBadge = (
          <span
            data-testid="badge-assessments-ai"
            style={{
              fontSize: 8, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase",
              color: C.volt, border: `1px solid ${tint(C.volt, 40)}`,
              padding: "2px 5px",
            }}
          >AI Vision</span>
        );
        const assessmentRight = (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              data-testid="text-assessments-progress"
              style={{
                color: completedAssessments === ASSESSMENT_TOTAL ? C.emerald : C.t2,
                fontSize: 11, fontWeight: 800,
                fontFamily: "var(--font-display)",
              }}
            >
              {completedAssessments}<span style={{ color: C.t4, fontWeight: 600 }}>/{ASSESSMENT_TOTAL}</span>
            </span>
            <Ic n="chevR" sz={12} col={C.t4} />
          </div>
        );

        const trainingTools: Array<{ href: string; icIc: string; label: string; desc: string; color: string; badge?: ReactNode; rightSlot?: ReactNode }> = [
          { href: "/assessments", icIc: "person", label: "Self Assessment", desc: "PAR-Q+, NASM OPT, FMS, Y-Balance, ROM, Adaptive", color: C.orchid, badge: assessmentBadge, rightSlot: assessmentRight },
          { href: "/program-builder", icIc: "trophy", label: "Program Builder", desc: "Build custom training programs", color: C.amber },
          { href: "/recovery", icIc: "heart", label: "Recovery Guidance", desc: "Rest & muscle recovery tips", color: "#ec4899" },
          { href: "/recovery-score", icIc: "activity", label: "Readiness Score", desc: "Daily training readiness", color: C.sapphire },
          { href: "/cardio", icIc: "activity", label: "Cardio Tracker", desc: "Log cardio sessions", color: C.crimson },
        ];

        const wellnessTools = [
          { href: "/creatine", icIc: "drop", label: "Creatine Tracker", desc: "Track saturation levels", color: C.volt },
          { href: "/workout-music", icIc: "activity", label: "Workout Music", desc: "Playlists for training", color: "#d946ef" },
          ...(WEARABLES_ENABLED ? [{ href: "/connections", icIc: "heart", label: "Wearable Connections", desc: "Sync Garmin, WHOOP, HealthKit", color: "#ec4899" }] : []),
          { href: "/settings", icIc: "person", label: "Settings", desc: "Units, notifications, account, data, subscription", color: C.t2 },
        ];

        return (
          <>
            {/* ── Appearance / skin switcher ─────────────────────────── */}
            <AppearanceSection />

            {/* Task #413 — Equipment environments. Saved kits the athlete
                can pick from in the in-session swap dialog (Home gym,
                Hotel, etc). */}
            <EquipmentEnvironmentsCard profile={profile} />

            <div>
              <VLabel style={{ marginBottom: 10 }}><span data-testid="text-training-tools-label">Training Tools</span></VLabel>
              <div style={{ display: "flex", flexDirection: "column", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
                {trainingTools.map(item => <VoltRow key={item.href} item={item} kind="training" />)}
              </div>
            </div>

            <div>
              <VLabel style={{ marginBottom: 10 }}><span data-testid="text-wellness-tools-label">Wellness</span></VLabel>
              <div style={{ display: "flex", flexDirection: "column", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
                {wellnessTools.map(item => <VoltRow key={item.href} item={item} kind="wellness" />)}
              </div>
            </div>
          </>
        );
      })()}
      </div>
      </div>
    </div>
  );
}

// ─── Appearance / skin switcher ────────────────────────────────────────
function AppearanceSection() {
  const { skin, setSkin } = useSkin();
  const { toast } = useToast();

  const handleSelect = (id: typeof SKINS[number]["id"]) => {
    setSkin(id);
    const label = SKINS.find(s => s.id === id)?.label ?? id;
    toast({ title: `Switched to ${label}` });
  };

  return (
    <div data-testid="section-appearance">
      <VLabel style={{ marginBottom: 10 }}>
        <span data-testid="text-appearance-label">Appearance</span>
      </VLabel>
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10,
      }}>
        {SKINS.map(s => {
          const active = skin === s.id;
          return (
            <button
              key={s.id}
              data-testid={`card-skin-${s.id}`}
              onClick={() => handleSelect(s.id)}
              style={{
                background: s.preview.surface,
                border: `2px solid ${active ? C.volt : C.seam}`,
                borderRadius: 14,
                padding: 14,
                cursor: "pointer",
                textAlign: "left",
                transition: "border-color 0.15s",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {/* color swatch pair */}
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <div style={{
                  width: 24, height: 24, borderRadius: "50%",
                  background: s.preview.bg,
                  border: "2px solid rgba(128,128,128,0.2)",
                }} />
                <div style={{
                  width: 24, height: 24, borderRadius: "50%",
                  background: s.preview.accent,
                }} />
              </div>
              <div>
                <div style={{
                  // On the look's own surface, so in its own text colours.
                  color: s.palette[s.mode].t1,
                  fontSize: 13, fontWeight: 700, lineHeight: 1.2,
                }}>{s.label}</div>
                <div style={{ color: s.palette[s.mode].t2, fontSize: 11, marginTop: 3, lineHeight: 1.4 }}>
                  {s.description}
                </div>
              </div>
              {active && (
                <div style={{
                  alignSelf: "flex-start",
                  background: C.volt,
                  color: C.ink,
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: 1.2,
                  textTransform: "uppercase",
                  padding: "2px 8px",
                  borderRadius: 20,
                }}>Active</div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Task #413 — Equipment environments CRUD ───────────────────────────
// Stores up to N named "kits" the athlete can flip between in the
// in-session swap dialog. Persists via PATCH /api/profile (the existing
// upsert endpoint accepts the new column verbatim through drizzle-zod).
const EQUIPMENT_TOKEN_OPTIONS: { token: string; label: string }[] = EQUIPMENT_TOKENS
  .filter(t => t !== "bodyweight")
  .map(t => ({ token: t, label: EQUIPMENT_INFO[t].label }));

function EquipmentEnvironmentsCard({ profile }: { profile: UserProfile | null }) {
  const { toast } = useToast();
  const environments = profile?.equipmentEnvironments ?? [];
  const [scanning, setScanning] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftEquipment, setDraftEquipment] = useState<string[]>([]);

  const saveMutation = useMutation({
    mutationFn: async (next: Array<{ id: string; name: string; equipment: string[] }>) => {
      return apiRequest("POST", "/api/profile", { equipmentEnvironments: next });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "Equipment environments saved" });
    },
    onError: (err: any) => toast({ title: "Save failed", description: err?.message, variant: "destructive" }),
  });

  const beginNew = () => {
    setEditingId("new");
    setDraftName("");
    setDraftEquipment([]);
  };
  const beginEdit = (env: { id: string; name: string; equipment: string[] }) => {
    setEditingId(env.id);
    setDraftName(env.name);
    setDraftEquipment(env.equipment ?? []);
  };
  const cancel = () => { setEditingId(null); setDraftName(""); setDraftEquipment([]); };

  const commit = () => {
    const trimmed = draftName.trim();
    if (!trimmed) { toast({ title: "Name required", variant: "destructive" }); return; }
    let next: Array<{ id: string; name: string; equipment: string[] }>;
    if (editingId === "new") {
      const id = `env_${Date.now().toString(36)}`;
      next = [...environments, { id, name: trimmed, equipment: draftEquipment }];
    } else {
      next = environments.map(e => e.id === editingId ? { ...e, name: trimmed, equipment: draftEquipment } : e);
    }
    saveMutation.mutate(next);
    cancel();
  };

  const remove = (id: string) => {
    if (!confirm("Delete this environment?")) return;
    saveMutation.mutate(environments.filter(e => e.id !== id));
  };

  const toggleDraftToken = (token: string) => {
    setDraftEquipment(prev => prev.includes(token) ? prev.filter(t => t !== token) : [...prev, token]);
  };

  return (
    <div data-testid="card-equipment-environments">
      <VLabel style={{ marginBottom: 10 }}>
        <span data-testid="text-equipment-environments-label">Equipment Environments</span>
      </VLabel>
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 12 }}>
        <p className="text-xs text-[var(--t4)] mb-3">
          Save the kits you train with so the in-session swap dialog can recommend equipment-aware alternatives instantly.
        </p>

        <div className="space-y-2">
          {environments.length === 0 && editingId === null && (
            <p className="text-xs text-[var(--t4)] italic" data-testid="text-no-environments">
              No environments yet. Add "Home gym", "Hotel", etc.
            </p>
          )}
          {environments.map(env => (
            editingId === env.id ? (
              <EquipmentEnvironmentEditor
                key={env.id}
                draftName={draftName}
                draftEquipment={draftEquipment}
                setDraftName={setDraftName}
                toggleDraftToken={toggleDraftToken}
                onCommit={commit}
                onCancel={cancel}
                isSaving={saveMutation.isPending}
              />
            ) : (
              <div key={env.id} className="flex items-center justify-between gap-2 flex-wrap p-2.5" style={{ border: `1px solid ${C.seam}` }} data-testid={`row-environment-${env.id}`}>
                <div className="min-w-0">
                  <p className="text-sm font-medium" data-testid={`text-environment-name-${env.id}`}>{env.name}</p>
                  <p className="text-[10px] text-[var(--t4)]">{env.equipment.length} item{env.equipment.length === 1 ? "" : "s"} · {env.equipment.map(t => (EQUIPMENT_INFO as Record<string, { label: string }>)[t]?.label ?? t).join(", ") || "—"}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => beginEdit(env)} data-testid={`button-edit-environment-${env.id}`}>Edit</Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" onClick={() => remove(env.id)} data-testid={`button-delete-environment-${env.id}`}>Delete</Button>
                </div>
              </div>
            )
          ))}
          {editingId === "new" && (
            <EquipmentEnvironmentEditor
              draftName={draftName}
              draftEquipment={draftEquipment}
              setDraftName={setDraftName}
              toggleDraftToken={toggleDraftToken}
              onCommit={commit}
              onCancel={cancel}
              isSaving={saveMutation.isPending}
            />
          )}
        </div>

        {editingId === null && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setScanning(true)} data-testid="button-scan-environment">
              <Ic n="camera" sz={12} /> Scan a space
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={beginNew} data-testid="button-add-environment">
              <Ic n="plus" sz={12} /> Add manually
            </Button>
          </div>
        )}
        <EquipmentScanner
          open={scanning}
          onClose={() => setScanning(false)}
          onComplete={(r) => { setScanning(false); toast({ title: `${r.name} saved` }); }}
        />
      </div>
    </div>
  );
}

function EquipmentEnvironmentEditor({
  draftName, draftEquipment, setDraftName, toggleDraftToken, onCommit, onCancel, isSaving,
}: {
  draftName: string;
  draftEquipment: string[];
  setDraftName: (v: string) => void;
  toggleDraftToken: (t: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  isSaving: boolean;
}) {
  return (
    <div className="p-3 space-y-2" style={{ border: `1px solid ${C.volt}` }} data-testid="editor-environment">
      <Input
        placeholder="Environment name (e.g. Home gym)"
        value={draftName}
        onChange={(e) => setDraftName(e.target.value)}
        data-testid="input-environment-name"
      />
      <div>
        <p className="text-[10px] uppercase tracking-wider text-[var(--t4)] mb-1.5">Available equipment</p>
        <div className="flex flex-wrap gap-1.5">
          {EQUIPMENT_TOKEN_OPTIONS.map(t => {
            const active = draftEquipment.includes(t.token);
            return (
              <button
                key={t.token}
                type="button"
                onClick={() => toggleDraftToken(t.token)}
                className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${active ? "border-emerald-500 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground hover:border-foreground/40"}`}
                data-testid={`chip-env-equipment-${t.token}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <Button size="sm" onClick={onCommit} disabled={isSaving} data-testid="button-save-environment">
          {isSaving ? "Saving…" : "Save"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} data-testid="button-cancel-environment">Cancel</Button>
      </div>
    </div>
  );
}

// ─── Profile hero KPI cell — matches analytics/programs hero strip ─────
function ProfileHeroKpi({
  val, sub, color, borderRight, testId,
}: {
  val: ReactNode;
  sub: string;
  color: string;
  borderRight: boolean;
  testId: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        padding: "12px 8px",
        textAlign: "center",
        borderRight: borderRight ? `1px solid ${C.seamB}` : "none",
      }}
      data-testid={testId}
    >
      <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{val}</div>
      <div
        style={{
          fontSize: 9,
          fontWeight: 600,
          color: C.t4,
          textTransform: "uppercase",
          letterSpacing: 0.7,
          marginTop: 2,
        }}
      >
        {sub}
      </div>
    </div>
  );
}

// ─── Pathway explainer — shows what the user's chosen pathway changes ──
// Always-on summary line plus an expandable section with clinical context.
// Surfaces contraindications + red-flag keywords so the athlete understands
// why some exercises and programs are flagged across the rest of the app.
function PathwayExplainerPanel({ pathway }: { pathway: PathwayKey }) {
  const def = PATHWAYS[pathway];
  const [expanded, setExpanded] = useState(false);
  if (!def) return null;
  const headlineColor = def.color;
  return (
    <div
      data-testid="panel-pathway-explainer"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `2px solid ${headlineColor}`,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: 1.5,
              textTransform: "uppercase",
              color: C.t4,
              fontFamily: "var(--font-sans)",
              marginBottom: 4,
            }}
          >
            Your pathway · what this changes
          </div>
          <div
            data-testid="text-pathway-explainer-label"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              fontWeight: 700,
              color: pathwayInk(headlineColor),
              lineHeight: 1.05,
              textTransform: "uppercase",
              letterSpacing: 0.5,
            }}
          >
            {def.label}
            {def.badge && (
              <span
                style={{
                  marginLeft: 8,
                  background: tint(headlineColor, 14),
                  color: pathwayInk(headlineColor),
                  padding: "2px 7px",
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: 1.2,
                  fontFamily: "var(--font-sans)",
                  verticalAlign: "middle",
                }}
                data-testid="badge-pathway-clinical"
              >
                {def.badge}
              </span>
            )}
          </div>
          <div
            data-testid="text-pathway-tagline"
            style={{
              color: C.t2,
              fontSize: 12,
              marginTop: 4,
              fontFamily: "var(--font-sans)",
              lineHeight: 1.4,
            }}
          >
            {def.tagline}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          aria-expanded={expanded}
          data-testid="button-toggle-pathway-explainer"
          style={{
            background: tint(headlineColor, 10),
            border: `1px solid ${tint(headlineColor, 28)}`,
            color: pathwayInk(headlineColor),
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: 1,
            textTransform: "uppercase",
            padding: "6px 10px",
            cursor: "pointer",
            fontFamily: "var(--font-sans)",
            flexShrink: 0,
          }}
        >
          {expanded ? "Hide" : "Details"}
        </button>
      </div>

      {expanded && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 4 }}>
          <div>
            <VLabel>How it adapts your training</VLabel>
            <div
              data-testid="text-pathway-description"
              style={{ color: C.t2, fontSize: 12.5, marginTop: 4, lineHeight: 1.5, fontFamily: "var(--font-sans)" }}
            >
              {def.description}
            </div>
          </div>
          <div>
            <VLabel>Ideal for</VLabel>
            <div
              data-testid="text-pathway-ideal-for"
              style={{ color: C.t3, fontSize: 12.5, marginTop: 4, lineHeight: 1.5, fontFamily: "var(--font-sans)" }}
            >
              {def.idealFor}
            </div>
          </div>
          {def.contraindications.length > 0 && (
            <div>
              <VLabel>Contraindicated movements</VLabel>
              <div
                data-testid="list-pathway-contraindications"
                style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}
              >
                {def.contraindications.map((c, i) => (
                  <span
                    key={i}
                    data-testid={`chip-contraindication-${i}`}
                    style={{
                      background: tint(C.amber, 10),
                      border: `1px solid ${tint(C.amber, 28)}`,
                      color: C.amber,
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "4px 9px",
                      letterSpacing: 0.2,
                      fontFamily: "var(--font-sans)",
                    }}
                  >
                    {c}
                  </span>
                ))}
              </div>
              <div style={{ color: C.t4, fontSize: 10.5, marginTop: 6, fontFamily: "var(--font-sans)", lineHeight: 1.4 }}>
                Movements containing these patterns are flagged across the exercise library and in-workout view.
              </div>
            </div>
          )}
          {def.redFlags.length > 0 && (
            <div>
              <VLabel>Red-flag symptoms — stop and contact your coach</VLabel>
              <div
                data-testid="list-pathway-redflags"
                style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}
              >
                {def.redFlags.map((rf, i) => (
                  <span
                    key={i}
                    data-testid={`chip-redflag-${i}`}
                    style={{
                      background: tint(C.crimson, 10),
                      border: `1px solid ${tint(C.crimson, 28)}`,
                      color: C.crimson,
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "4px 9px",
                      letterSpacing: 0.2,
                      fontFamily: "var(--font-sans)",
                    }}
                  >
                    {rf}
                  </span>
                ))}
              </div>
              <div style={{ color: C.t4, fontSize: 10.5, marginTop: 6, fontFamily: "var(--font-sans)", lineHeight: 1.4 }}>
                Reporting any of these in your morning check-in switches today's session to active rest and notifies your coach.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
