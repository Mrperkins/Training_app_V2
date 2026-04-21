import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import {
  User, ArrowLeft, ArrowRight, Check, Target, Flame,
  Scale, Ruler, Activity, Dumbbell, ChevronRight, Beaker, Brain, Crown, Zap,
  Heart, Bike, Droplets, Music, Users, Briefcase, ClipboardList,
  RefreshCw, Shield, Sun, Sparkles
} from "lucide-react";
import { PATHWAYS, PATHWAY_KEYS, type PathwayKey } from "@shared/pathways";
import { useSubscription, getTierLabel, getTierColor } from "@/hooks/use-subscription";
import { C, Ic, Label as VLabel, tint } from "@/lib/volt";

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
  pathway: PathwayKey | null;
  targetWeightLb: number | null;
  targetTimelineWeeks: number | null;
  recommendedCalories: number | null;
  recommendedProteinG: number | null;
  recommendedCarbsG: number | null;
  recommendedFatG: number | null;
  recommendedProgramId: number | null;
  onboardingCompleted: boolean;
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

const GOAL_LABELS: Record<string, string> = {
  lose_fat: "Lose Fat",
  gain_muscle: "Build Muscle",
  recomp: "Body Recomposition",
  maintain: "Maintain Weight",
};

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
    return <OnboardingFlow existingProfile={profile} programs={programs || []} />;
  }

  return <ProfileDashboard profile={profile!} programs={programs || []} />;
}

function OnboardingFlow({ existingProfile, programs }: { existingProfile: UserProfile | null; programs: ProgramData[] }) {
  const [step, setStep] = useState(0);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [name, setName] = useState(existingProfile?.name || "");
  const [age, setAge] = useState(existingProfile?.age?.toString() || "");
  const [sex, setSex] = useState(existingProfile?.sex || "");
  const [heightFt, setHeightFt] = useState(existingProfile?.heightInches ? Math.floor(existingProfile.heightInches / 12).toString() : "");
  const [heightIn, setHeightIn] = useState(existingProfile?.heightInches ? Math.round(existingProfile.heightInches % 12).toString() : "");
  const [weight, setWeight] = useState(existingProfile?.currentWeightLb?.toString() || "");
  const [bodyFat, setBodyFat] = useState(existingProfile?.bodyFatPercent?.toString() || "");
  const [activityLevel, setActivityLevel] = useState(existingProfile?.activityLevel || "");
  const [pathway, setPathway] = useState<PathwayKey | "">(existingProfile?.pathway || "");
  const [goalType, setGoalType] = useState(existingProfile?.goalType || "");
  const [targetWeight, setTargetWeight] = useState(existingProfile?.targetWeightLb?.toString() || "");
  const [macroResult, setMacroResult] = useState<MacroResult | null>(null);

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
    postpartum: "recomp",
  };

  const canAdvanceStep = (s: number) => {
    switch (s) {
      case 0: return name.trim().length > 0 && age && sex;
      case 1: return heightFt && weight;
      case 2: return activityLevel;
      case 3: return pathway;
      case 4: return goalType;
      default: return true;
    }
  };

  // When pathway changes, pre-fill goalType (user can still override on step 4).
  const selectPathway = (p: PathwayKey) => {
    setPathway(p);
    if (!goalType) setGoalType(PATHWAY_TO_GOAL[p]);
  };

  const handleNext = () => {
    if (step === 4) {
      calcMutation.mutate({
        sex,
        age: parseInt(age),
        heightInches,
        currentWeightLb: parseFloat(weight),
        bodyFatPercent: bodyFat ? parseFloat(bodyFat) : undefined,
        activityLevel,
        goalType,
        targetWeightLb: targetWeight ? parseFloat(targetWeight) : undefined,
      });
    } else {
      setStep(s => s + 1);
    }
  };

  const handleFinish = () => {
    if (!macroResult) return;
    saveMutation.mutate({
      name: name.trim(),
      age: parseInt(age),
      sex,
      heightInches,
      currentWeightLb: parseFloat(weight),
      bodyFatPercent: bodyFat ? parseFloat(bodyFat) : undefined,
      activityLevel,
      pathway: pathway || null,
      goalType,
      targetWeightLb: targetWeight ? parseFloat(targetWeight) : undefined,
      recommendedCalories: macroResult.calories,
      recommendedProteinG: macroResult.proteinG,
      recommendedCarbsG: macroResult.carbsG,
      recommendedFatG: macroResult.fatG,
      recommendedProgramId: macroResult.recommendedProgramId,
      onboardingCompleted: true,
    });
  };

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-6 pt-2">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back-home">
          <ArrowLeft className="h-5 w-5" />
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
              <User className="h-8 w-8 text-primary" />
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
              <Ruler className="h-8 w-8 text-primary" />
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
            <Label htmlFor="weight">Current Weight (lbs)</Label>
            <Input id="weight" type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="175" data-testid="input-weight" />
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
              <Activity className="h-8 w-8 text-primary" />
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
              <Sparkles className="h-8 w-8 text-primary" />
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
                      <Badge variant="outline" className="text-[9px] uppercase font-bold tracking-wider border-current" style={{ color: def.color }}>
                        {def.badge}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mb-1">{def.tagline}</p>
                  <p className="text-[10px] text-muted-foreground/80">{def.idealFor}</p>
                  {isActive && def.contraindications.length > 0 && (
                    <p className="text-[10px] mt-1.5 text-amber-500">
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
          <div className="text-center mb-6">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <Target className="h-8 w-8 text-primary" />
            </div>
            <h2 className="text-lg font-bold">Your Goal</h2>
            <p className="text-sm text-muted-foreground">What do you want to achieve?</p>
          </div>
          <div className="space-y-2">
            {Object.entries(GOAL_LABELS).map(([key, label]) => (
              <Button
                key={key}
                variant={goalType === key ? "default" : "outline"}
                className="w-full justify-start text-left h-auto py-3 px-4"
                onClick={() => setGoalType(key)}
                data-testid={`button-goal-${key}`}
              >
                <span className="text-sm">{label}</span>
              </Button>
            ))}
          </div>
          {(goalType === "lose_fat" || goalType === "gain_muscle") && (
            <div className="space-y-2">
              <Label htmlFor="targetWeight">Target Weight (lbs, optional)</Label>
              <Input
                id="targetWeight"
                type="number"
                value={targetWeight}
                onChange={(e) => setTargetWeight(e.target.value)}
                placeholder={goalType === "lose_fat" ? "160" : "190"}
                data-testid="input-target-weight"
              />
            </div>
          )}
        </div>
      )}

      {step === 5 && macroResult && (
        <div className="space-y-5">
          <div className="text-center mb-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center mb-3">
              <Check className="h-8 w-8 text-green-500" />
            </div>
            <h2 className="text-lg font-bold">Your Personalized Plan</h2>
            <p className="text-sm text-muted-foreground">Based on your goals and measurements</p>
          </div>

          <Card>
            <CardContent className="p-4 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider">Daily Macros</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="text-center p-3 rounded-lg bg-primary/5">
                  <Flame className="h-4 w-4 text-primary mx-auto mb-1" />
                  <p className="text-2xl font-bold tabular-nums" data-testid="text-rec-calories">{macroResult.calories}</p>
                  <p className="text-[10px] text-muted-foreground">Calories</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-primary/5">
                  <Dumbbell className="h-4 w-4 text-primary mx-auto mb-1" />
                  <p className="text-2xl font-bold tabular-nums" data-testid="text-rec-protein">{macroResult.proteinG}g</p>
                  <p className="text-[10px] text-muted-foreground">Protein</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-muted/50">
                  <p className="text-xl font-bold tabular-nums" data-testid="text-rec-carbs">{macroResult.carbsG}g</p>
                  <p className="text-[10px] text-muted-foreground">Carbs</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-muted/50">
                  <p className="text-xl font-bold tabular-nums" data-testid="text-rec-fat">{macroResult.fatG}g</p>
                  <p className="text-[10px] text-muted-foreground">Fat</p>
                </div>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground pt-2 border-t border-border">
                <span>BMR: {macroResult.bmr} cal</span>
                <span>TDEE: {macroResult.tdee} cal</span>
                {macroResult.leanMassLb && <span>Lean: {macroResult.leanMassLb} lb</span>}
              </div>
            </CardContent>
          </Card>

          {macroResult.recommendedProgramId && programs.length > 0 && (
            <Card>
              <CardContent className="p-4">
                <h3 className="text-sm font-bold uppercase tracking-wider mb-2">Recommended Program</h3>
                {(() => {
                  const prog = programs.find(p => p.id === macroResult.recommendedProgramId);
                  if (!prog) return null;
                  return (
                    <div className="flex items-center gap-3" data-testid="card-recommended-program">
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                        <Dumbbell className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{prog.name}</p>
                        <p className="text-[10px] text-muted-foreground">{prog.daysPerWeek}x/week &middot; {prog.totalWeeks} weeks</p>
                      </div>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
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
              <ArrowLeft className="mr-1 h-4 w-4" /> Back
            </Button>
          )}
          <Button
            className="flex-1"
            onClick={handleNext}
            disabled={!canAdvanceStep(step) || calcMutation.isPending}
            data-testid="button-next-step"
          >
            {step === 4 ? (calcMutation.isPending ? "Calculating..." : "Calculate My Plan") : "Next"}
            {step < 4 && <ArrowRight className="ml-1 h-4 w-4" />}
          </Button>
        </div>
      )}
    </div>
  );
}

function SubscriptionCard() {
  const { data: subscription, isLoading } = useSubscription();
  const [, setLocation] = useLocation();

  if (isLoading || !subscription) return null;

  const tier = subscription.tier;
  const tierGradients: Record<string, string> = {
    free: "from-slate-500/10 to-slate-600/10",
    pro: "from-blue-500/10 to-cyan-500/10",
    elite: "from-purple-500/10 to-pink-500/10",
    lifetime: "from-amber-500/10 to-orange-500/10",
  };
  const tierBorders: Record<string, string> = {
    free: "border-border/50",
    pro: "border-blue-500/20",
    elite: "border-purple-500/20",
    lifetime: "border-amber-500/20",
  };
  const tierIcons: Record<string, any> = {
    free: Dumbbell,
    pro: Zap,
    elite: Crown,
    lifetime: Crown,
  };

  const TierIcon = tierIcons[tier] || Dumbbell;

  return (
    <Card className={`bg-gradient-to-br ${tierGradients[tier]} ${tierBorders[tier]}`} data-testid="card-subscription">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold uppercase tracking-wider">Subscription</h3>
          <Badge variant="secondary" className={`text-xs ${getTierColor(tier)}`} data-testid="badge-subscription-tier">
            <TierIcon className="h-3 w-3 mr-1" />
            {getTierLabel(tier)}
          </Badge>
        </div>
        <div className="space-y-2">
          {tier === "free" && (
            <p className="text-sm text-muted-foreground">
              Upgrade to unlock nutrition tracking, analytics, AI program generation, and more.
            </p>
          )}
          {tier === "pro" && (
            <p className="text-sm text-muted-foreground">
              You have access to nutrition, analytics, AI programs, and body recomp. Upgrade to Elite for AI video coaching.
            </p>
          )}
          {tier === "elite" && (
            <p className="text-sm text-muted-foreground">
              Full access to all features including weekly AI form check-ins.
            </p>
          )}
          {tier === "lifetime" && (
            <p className="text-sm text-muted-foreground">
              Lifetime access to all Pro features. Thank you for your support!
            </p>
          )}
          {(tier === "free" || tier === "pro") && (
            <Button variant="outline" size="sm" onClick={() => setLocation("/pricing")} className="w-full mt-2" data-testid="button-manage-subscription">
              {tier === "free" ? "View Plans" : "Upgrade Plan"}
              <ChevronRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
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
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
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
      <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">From Your Coach</h3>
      <div className="space-y-2">
        {active.map(a => (
          <Card key={a.id} className="border-amber-600/30 bg-[var(--ink-2)]" data-testid={`card-assignment-profile-${a.id}`}>
            <CardContent className="p-3.5">
              <div className="flex items-start gap-2">
                {a.programId ? (
                  <Dumbbell className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <ClipboardList className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold truncate">{a.programName || "Custom Workout"}</p>
                    {!a.seenByClient && (
                      <Badge className="text-[9px] bg-amber-500 text-black border-0 uppercase font-bold shrink-0">New</Badge>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground">From {a.coachName} · {formatAssignDate(a.assignedAt)}</p>
                  {a.note && <p className="text-[10px] text-amber-200/80 italic mt-0.5">"{a.note}"</p>}
                  {a.customWorkoutJson?.exercises?.length ? (
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {a.customWorkoutJson.exercises.length} exercise{a.customWorkoutJson.exercises.length !== 1 ? "s" : ""}
                    </p>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
        {past.slice(0, 3).map(a => (
          <Card key={a.id} className="opacity-60" data-testid={`card-past-assignment-profile-${a.id}`}>
            <CardContent className="p-3 flex items-center gap-2">
              {a.programId ? (
                <Dumbbell className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              ) : (
                <ClipboardList className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              )}
              <p className="text-xs font-medium flex-1 truncate">{a.programName || "Custom Workout"}</p>
              <p className="text-[10px] text-muted-foreground shrink-0">{formatAssignDate(a.assignedAt)}</p>
            </CardContent>
          </Card>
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
      refetch();
      toast({ title: "Coach mode activated! Head to the Coach tab to get started." });
    },
    onError: () => toast({ title: "Failed to activate coach mode", variant: "destructive" }),
  });

  const isCoach = role?.role === "coach";

  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Coach Platform</h3>
      {isCoach ? (
        <div className="space-y-2">
          <Card className="cursor-pointer hover-elevate bg-[var(--ink-2)] border-amber-800/30" onClick={() => setLocation("/coach")} data-testid="card-coach-dashboard">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                <Briefcase className="h-5 w-5 text-amber-400" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold">Coach Dashboard</p>
                <p className="text-[10px] text-muted-foreground">Manage clients & track progress</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </CardContent>
          </Card>
          <Card className="cursor-pointer hover-elevate" onClick={() => setLocation("/")} data-testid="card-my-training">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <Dumbbell className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold">My Training</p>
                <p className="text-[10px] text-muted-foreground">Log your own workouts & view progress</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="bg-[var(--ink-2)] border-amber-900/30" data-testid="card-coach-upgrade">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0 mt-0.5">
                <Users className="h-5 w-5 text-amber-400" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold mb-0.5">Become a Coach</p>
                <p className="text-[10px] text-muted-foreground mb-3">
                  Turn on coach mode to manage clients, assign programs, and get AI analytics for each person you train.
                </p>
                <Button
                  size="sm"
                  onClick={() => upgradeMutation.mutate()}
                  disabled={upgradeMutation.isPending}
                  className="w-full bg-amber-500 hover:bg-amber-400 text-black font-bold"
                  data-testid="button-become-coach"
                >
                  {upgradeMutation.isPending ? "Activating..." : "Activate Coach Mode"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ProfileDashboard({ profile, programs }: { profile: UserProfile; programs: ProgramData[] }) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);

  const { data: saturation } = useQuery<any>({
    queryKey: ["/api/creatine/saturation"],
  });

  const { data: bodyEntries } = useQuery<any[]>({
    queryKey: ["/api/body-composition"],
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

  return (
    <div style={{ padding: "16px 20px 96px", maxWidth: 512, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, paddingTop: 4 }}>
        <button
          onClick={() => setLocation("/")}
          data-testid="button-back-dashboard"
          style={{ width: 32, height: 32, background: "transparent", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <Ic n="arrow" sz={18} col={C.t2} sx={{ transform: "rotate(180deg)" }} />
        </button>
        <div style={{ flex: 1 }}>
          <h1
            data-testid="text-profile-title"
            style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 24, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.5 }}
          >Settings</h1>
          <div style={{ color: C.t4, fontSize: 11, marginTop: 2, fontFamily: "'DM Sans',sans-serif" }}>
            Personal info &amp; goals
          </div>
        </div>
        <button
          onClick={() => resetMutation.mutate()}
          data-testid="button-edit-profile"
          style={{
            padding: "6px 12px", background: "transparent",
            border: `1px solid ${C.seam}`, color: C.t2, cursor: "pointer",
            fontSize: 11, fontWeight: 700, letterSpacing: 0.6,
            textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
          }}
        >
          Edit
        </button>
      </div>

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
              style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700, lineHeight: 1.1 }}
            >{profile.name || "User"}</h2>
            <div style={{ color: C.t4, fontSize: 12, marginTop: 2, fontFamily: "'DM Sans',sans-serif" }}>
              {profile.age && `${profile.age} yrs`}
              {profile.sex && ` · ${profile.sex === "male" ? "Male" : "Female"}`}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
          {profile.heightInches && (
            <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
              <Ic n="ruler" sz={12} col={C.t4} />
              <div data-testid="text-profile-height" style={{ color: C.t1, fontFamily: "'DM Sans',sans-serif", fontSize: 14, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {formatHeight(profile.heightInches)}
              </div>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>Height</div>
            </div>
          )}
          {profile.currentWeightLb && (
            <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
              <Ic n="scale" sz={12} col={C.t4} />
              <div data-testid="text-profile-weight" style={{ color: C.t1, fontFamily: "'DM Sans',sans-serif", fontSize: 14, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {profile.currentWeightLb} lb
              </div>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>Weight</div>
            </div>
          )}
          {profile.bodyFatPercent && (
            <div style={{ background: C.ink2, padding: 10, textAlign: "center" }}>
              <Ic n="activity" sz={12} col={C.t4} />
              <div data-testid="text-profile-bodyfat" style={{ color: C.t1, fontFamily: "'DM Sans',sans-serif", fontSize: 14, fontWeight: 700, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {profile.bodyFatPercent}%
              </div>
              <div style={{ color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>Body Fat</div>
            </div>
          )}
        </div>

        {profile.activityLevel && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.seam}` }}>
            <VLabel>Activity Level</VLabel>
            <div data-testid="text-profile-activity" style={{ color: C.t1, fontSize: 13, fontWeight: 600, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
              {ACTIVITY_LABELS[profile.activityLevel] || profile.activityLevel}
            </div>
          </div>
        )}
      </div>

      <SubscriptionCard />

      {profile.goalType && (
        <Card data-testid="card-goal">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold uppercase tracking-wider">Goal</h3>
              <div className="flex items-center gap-2">
                {profile.pathway && PATHWAYS[profile.pathway] && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold uppercase tracking-wider border-0"
                    style={{
                      backgroundColor: `${PATHWAYS[profile.pathway].color}1F`,
                      color: PATHWAYS[profile.pathway].color,
                    }}
                    data-testid="badge-pathway"
                  >
                    {PATHWAYS[profile.pathway].label}
                  </Badge>
                )}
                <Badge variant="secondary" data-testid="badge-goal-type">
                  {GOAL_LABELS[profile.goalType] || profile.goalType}
                </Badge>
              </div>
            </div>
            {profile.targetWeightLb && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Current: {latestBody?.weight || profile.currentWeightLb} lb</span>
                  <span className="text-muted-foreground">Target: {profile.targetWeightLb} lb</span>
                </div>
                {goalProgress !== null && (
                  <>
                    <div className="w-full bg-border rounded-full h-2 relative overflow-hidden">
                      <div
                        className="bg-primary h-2 rounded-full transition-all duration-700 ease-out relative overflow-hidden"
                        style={{ width: `${goalProgress}%` }}
                        data-testid="progress-goal"
                      >
                        <div
                          aria-hidden
                          className="absolute inset-y-0 w-1/3"
                          style={{
                            background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)",
                            animation: "volt-progress-shimmer 2.2s ease-in-out infinite",
                          }}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-center text-muted-foreground" data-testid="text-goal-progress">
                      <span key={goalProgress} className="inline-block volt-count-pop tabular-nums">{goalProgress}%</span> progress
                    </p>
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {profile.recommendedCalories && (
        <Card data-testid="card-macros">
          <CardContent className="p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider mb-3">Daily Macros</h3>
            <div className="grid grid-cols-4 gap-2">
              <div className="text-center">
                <p className="text-lg font-bold tabular-nums text-primary" data-testid="text-daily-calories">{profile.recommendedCalories}</p>
                <p className="text-[9px] text-muted-foreground">Calories</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold tabular-nums" data-testid="text-daily-protein">{profile.recommendedProteinG}g</p>
                <p className="text-[9px] text-muted-foreground">Protein</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold tabular-nums" data-testid="text-daily-carbs">{profile.recommendedCarbsG}g</p>
                <p className="text-[9px] text-muted-foreground">Carbs</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold tabular-nums" data-testid="text-daily-fat">{profile.recommendedFatG}g</p>
                <p className="text-[9px] text-muted-foreground">Fat</p>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-border">
              <div className="flex gap-1 h-3 rounded-full overflow-hidden">
                {(() => {
                  const total = (profile.recommendedProteinG || 0) * 4 + (profile.recommendedCarbsG || 0) * 4 + (profile.recommendedFatG || 0) * 9;
                  const proteinPct = total > 0 ? ((profile.recommendedProteinG || 0) * 4 / total) * 100 : 33;
                  const carbsPct = total > 0 ? ((profile.recommendedCarbsG || 0) * 4 / total) * 100 : 33;
                  const fatPct = total > 0 ? ((profile.recommendedFatG || 0) * 9 / total) * 100 : 34;
                  return (
                    <>
                      <div className="bg-[var(--volt)] text-black rounded-l-full" style={{ width: `${proteinPct}%` }} />
                      <div className="bg-green-500" style={{ width: `${carbsPct}%` }} />
                      <div className="bg-yellow-500 rounded-r-full" style={{ width: `${fatPct}%` }} />
                    </>
                  );
                })()}
              </div>
              <div className="flex justify-between text-[9px] text-muted-foreground mt-1">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[var(--volt)] text-black" /> Protein</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" /> Carbs</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500" /> Fat</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {recommendedProgram && (
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/programs")} data-testid="card-rec-program">
          <CardContent className="p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider mb-2">Recommended Program</h3>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Dumbbell className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{recommendedProgram.name}</p>
                <p className="text-[10px] text-muted-foreground">{recommendedProgram.daysPerWeek}x/week &middot; {recommendedProgram.totalWeeks} weeks</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      )}

      {latestBody && (
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/body")} data-testid="card-body-summary">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold uppercase tracking-wider">Body Composition</h3>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              {latestBody.weight && (
                <div className="text-center">
                  <p className="text-lg font-bold tabular-nums" data-testid="text-body-weight">{latestBody.weight}</p>
                  <p className="text-[9px] text-muted-foreground">lbs</p>
                </div>
              )}
              {latestBody.bodyFatPercent && (
                <div className="text-center">
                  <p className="text-lg font-bold tabular-nums" data-testid="text-body-fat">{latestBody.bodyFatPercent}%</p>
                  <p className="text-[9px] text-muted-foreground">Body Fat</p>
                </div>
              )}
              {latestBody.weight && latestBody.bodyFatPercent && (
                <div className="text-center">
                  <p className="text-lg font-bold tabular-nums" data-testid="text-body-lean">
                    {(latestBody.weight * (1 - latestBody.bodyFatPercent / 100)).toFixed(1)}
                  </p>
                  <p className="text-[9px] text-muted-foreground">Lean Mass</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {saturation && saturation.current && (
        <Card className="hover-elevate cursor-pointer" onClick={() => setLocation("/creatine")} data-testid="card-creatine-summary">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold uppercase tracking-wider">Creatine Status</h3>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center">
                <Dumbbell className="h-4 w-4 mx-auto mb-1 text-blue-400" />
                <p className="text-lg font-bold tabular-nums" data-testid="text-creatine-muscle">
                  {Math.round(saturation.current.muscle)}%
                </p>
                <p className="text-[9px] text-muted-foreground">Muscle</p>
              </div>
              <div className="text-center">
                <Brain className="h-4 w-4 mx-auto mb-1 text-purple-400" />
                <p className="text-lg font-bold tabular-nums" data-testid="text-creatine-brain">
                  {Math.round(saturation.current.brain)}%
                </p>
                <p className="text-[9px] text-muted-foreground">Brain</p>
              </div>
            </div>
            {saturation.status && (
              <div className="mt-2 text-center">
                <Badge variant="secondary" className={`text-[10px] ${saturation.status.color}`} data-testid="badge-creatine-status">
                  {saturation.status.label}
                </Badge>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <CoachSection />

      <ClientAssignmentsSection />

      {(() => {
        const VoltRow = ({ item, kind }: { item: { href: string; icIc: string; label: string; desc: string; color: string }; kind: string }) => (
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
              <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>{item.label}</div>
              <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "'DM Sans',sans-serif" }}>{item.desc}</div>
            </div>
            <Ic n="chevR" sz={12} col={C.t4} />
          </button>
        );

        const trainingTools = [
          { href: "/assessments", icIc: "menu", label: "Assessments", desc: "PAR-Q+, FMS, NASM OPT & more", color: C.orchid },
          { href: "/program-builder", icIc: "trophy", label: "Program Builder", desc: "Build custom training programs", color: C.amber },
          { href: "/recovery", icIc: "heart", label: "Recovery Guidance", desc: "Rest & muscle recovery tips", color: "#ec4899" },
          { href: "/recovery-score", icIc: "activity", label: "Readiness Score", desc: "Daily training readiness", color: C.sapphire },
          { href: "/cardio", icIc: "activity", label: "Cardio Tracker", desc: "Log cardio sessions", color: C.crimson },
        ];

        const wellnessTools = [
          { href: "/creatine", icIc: "drop", label: "Creatine Tracker", desc: "Track saturation levels", color: C.volt },
          { href: "/workout-music", icIc: "activity", label: "Workout Music", desc: "Playlists for training", color: "#d946ef" },
          { href: "/connections", icIc: "heart", label: "Wearable Connections", desc: "Sync Garmin, WHOOP, HealthKit", color: "#ec4899" },
        ];

        return (
          <>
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
  );
}
