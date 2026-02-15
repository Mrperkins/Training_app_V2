import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Heart, Zap, Timer, ChevronDown, ChevronUp,
  Play, Activity, Target, TrendingUp, Bike, Footprints,
  Waves, ArrowRight, Check, Info, RefreshCw
} from "lucide-react";

interface Modality {
  id: string;
  displayName: string;
  metricHints: string[];
}

interface TestMeta {
  id: string;
  name: string;
  modalitySupport: string[];
  inputs: string[];
  recommendedRetestWeeks: number;
}

interface CardioProfile {
  id: number;
  equipment: string[];
  preferredModality: string | null;
  hrMax: number | null;
  hrRest: number | null;
  currentVo2: number | null;
  goalVo2: number | null;
  daysPerWeek: number;
  age: number | null;
  sex: string | null;
  weightLb: number | null;
}

interface TestResult {
  id: number;
  testId: string;
  testName: string;
  estimatedVo2: number | null;
  inputs: Record<string, unknown>;
  recordedAt: string;
  notes: string | null;
}

interface ZoneTarget {
  rpe: { min: number; max: number; cue: string };
  hrMaxPct: { min: number; max: number } | null;
  hrBpmFromHrMax: { min: number; max: number } | null;
  hrBpmFromHrr: { min: number; max: number } | null;
}

interface Zones {
  Z2: ZoneTarget;
  TEMPO: ZoneTarget;
  VO2: ZoneTarget;
}

interface SessionStructure {
  warmupMin: number;
  steadyMin?: number;
  cooldownMin: number;
  intervals?: { reps: number; workMin: number; recoveryMin: number };
}

interface CardioSession {
  type: string;
  title: string;
  modality: string;
  modalityId: string;
  targets: Record<string, ZoneTarget>;
  structure: SessionStructure;
  cues: Record<string, string>;
  metricHints: string[];
  notes: string[];
}

interface WeekPlan {
  week: number;
  deload: boolean;
  sessions: CardioSession[];
  retestSuggestion: string | null;
}

interface CardioPlan {
  id: number;
  plan: WeekPlan[];
  meta: Record<string, unknown>;
  isActive: boolean;
}

type TabId = "profile" | "tests" | "plan" | "zones";

const EQUIPMENT_OPTIONS: { id: string; label: string; icon: typeof Bike }[] = [
  { id: "walkingPad", label: "Walking Pad", icon: Footprints },
  { id: "treadmill", label: "Treadmill", icon: Footprints },
  { id: "outdoorWalkRun", label: "Outdoor Walk/Run", icon: Footprints },
  { id: "bike", label: "Bike", icon: Bike },
  { id: "assaultBike", label: "Air Bike", icon: Bike },
  { id: "rower", label: "Rower", icon: Waves },
  { id: "stairs", label: "Stairs", icon: TrendingUp },
  { id: "stairStepper", label: "Stair Stepper", icon: TrendingUp },
  { id: "elliptical", label: "Elliptical", icon: Activity },
];

function vo2Label(vo2: number | null): string {
  if (!vo2) return "Not tested";
  if (vo2 < 25) return "Very Low";
  if (vo2 < 35) return "Below Average";
  if (vo2 < 42) return "Average";
  if (vo2 < 50) return "Good";
  if (vo2 < 55) return "Excellent";
  return "Elite";
}

function ProfileSection() {
  const { data: profile, isLoading } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });
  const { data: modalities } = useQuery<Modality[]>({
    queryKey: ["/api/cardio/modalities"],
  });

  const { toast } = useToast();

  const [equipment, setEquipment] = useState<string[]>([]);
  const [preferredModality, setPreferredModality] = useState<string>("");
  const [hrMax, setHrMax] = useState("");
  const [hrRest, setHrRest] = useState("");
  const [currentVo2, setCurrentVo2] = useState("");
  const [goalVo2, setGoalVo2] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState("3");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState("");
  const [weightLb, setWeightLb] = useState("");
  const [initialized, setInitialized] = useState(false);

  if (!initialized && profile && !isLoading) {
    setEquipment(profile.equipment || []);
    setPreferredModality(profile.preferredModality || "");
    setHrMax(profile.hrMax ? String(profile.hrMax) : "");
    setHrRest(profile.hrRest ? String(profile.hrRest) : "");
    setCurrentVo2(profile.currentVo2 ? String(profile.currentVo2) : "");
    setGoalVo2(profile.goalVo2 ? String(profile.goalVo2) : "");
    setDaysPerWeek(String(profile.daysPerWeek || 3));
    setAge(profile.age ? String(profile.age) : "");
    setSex(profile.sex || "");
    setWeightLb(profile.weightLb ? String(profile.weightLb) : "");
    setInitialized(true);
  }

  if (!initialized && !profile && !isLoading) {
    setInitialized(true);
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/cardio/profile", {
        equipment,
        preferredModality: preferredModality || null,
        hrMax: hrMax ? parseInt(hrMax) : null,
        hrRest: hrRest ? parseInt(hrRest) : null,
        currentVo2: currentVo2 ? parseFloat(currentVo2) : null,
        goalVo2: goalVo2 ? parseFloat(goalVo2) : null,
        daysPerWeek: parseInt(daysPerWeek) || 3,
        age: age ? parseInt(age) : null,
        sex: sex || null,
        weightLb: weightLb ? parseFloat(weightLb) : null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/profile"] });
      toast({ title: "Profile saved" });
    },
    onError: () => {
      toast({ title: "Failed to save profile", variant: "destructive" });
    },
  });

  const toggleEquipment = (id: string) => {
    setEquipment(prev =>
      prev.includes(id) ? prev.filter(e => e !== id) : [...prev, id]
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-bold" data-testid="text-profile-heading">Cardio Profile</h2>
        <p className="text-xs text-muted-foreground">Set up your equipment and training preferences</p>
      </div>

      <div className="space-y-3">
        <Label className="text-xs font-bold uppercase tracking-wider">Available Equipment</Label>
        <div className="grid grid-cols-3 gap-2">
          {EQUIPMENT_OPTIONS.map((eq) => {
            const selected = equipment.includes(eq.id);
            const EqIcon = eq.icon;
            return (
              <Button
                key={eq.id}
                variant={selected ? "secondary" : "ghost"}
                className={`flex flex-col items-center gap-1 h-auto py-3 toggle-elevate ${selected ? "toggle-elevated" : ""}`}
                onClick={() => toggleEquipment(eq.id)}
                data-testid={`button-equip-${eq.id}`}
              >
                <EqIcon className="h-4 w-4" />
                <span className="text-[10px] leading-tight text-center">{eq.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {equipment.length > 0 && modalities && (
        <div className="space-y-2">
          <Label className="text-xs font-bold uppercase tracking-wider">Preferred Modality</Label>
          <Select value={preferredModality} onValueChange={setPreferredModality}>
            <SelectTrigger data-testid="select-preferred-modality">
              <SelectValue placeholder="Auto-select best option" />
            </SelectTrigger>
            <SelectContent>
              {modalities
                .filter(m => equipment.includes(m.id))
                .map(m => (
                  <SelectItem key={m.id} value={m.id}>{m.displayName}</SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Max Heart Rate</Label>
          <Input
            type="number"
            placeholder="e.g. 190"
            value={hrMax}
            onChange={e => setHrMax(e.target.value)}
            data-testid="input-hr-max"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Resting Heart Rate</Label>
          <Input
            type="number"
            placeholder="e.g. 60"
            value={hrRest}
            onChange={e => setHrRest(e.target.value)}
            data-testid="input-hr-rest"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Current VO2max</Label>
          <Input
            type="number"
            placeholder="Run a test below"
            value={currentVo2}
            onChange={e => setCurrentVo2(e.target.value)}
            data-testid="input-current-vo2"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Goal VO2max</Label>
          <Input
            type="number"
            placeholder="e.g. 50"
            value={goalVo2}
            onChange={e => setGoalVo2(e.target.value)}
            data-testid="input-goal-vo2"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Age</Label>
          <Input
            type="number"
            placeholder="e.g. 30"
            value={age}
            onChange={e => setAge(e.target.value)}
            data-testid="input-age"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Sex</Label>
          <Select value={sex} onValueChange={setSex}>
            <SelectTrigger data-testid="select-sex">
              <SelectValue placeholder="--" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="M">Male</SelectItem>
              <SelectItem value="F">Female</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Weight (lb)</Label>
          <Input
            type="number"
            placeholder="e.g. 180"
            value={weightLb}
            onChange={e => setWeightLb(e.target.value)}
            data-testid="input-weight-lb"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Cardio Days / Week</Label>
        <div className="flex gap-1.5">
          {[3, 4, 5, 6].map(d => (
            <Button
              key={d}
              variant={parseInt(daysPerWeek) === d ? "secondary" : "ghost"}
              className={`flex-1 toggle-elevate ${parseInt(daysPerWeek) === d ? "toggle-elevated" : ""}`}
              onClick={() => setDaysPerWeek(String(d))}
              data-testid={`button-days-${d}`}
            >
              {d}
            </Button>
          ))}
        </div>
      </div>

      <Button
        className="w-full"
        onClick={() => saveMutation.mutate()}
        disabled={saveMutation.isPending || equipment.length === 0}
        data-testid="button-save-profile"
      >
        {saveMutation.isPending ? "Saving..." : "Save Profile"}
      </Button>
    </div>
  );
}

function TestsSection() {
  const { data: tests } = useQuery<TestMeta[]>({
    queryKey: ["/api/cardio/tests"],
  });
  const { data: testResults, isLoading: resultsLoading } = useQuery<TestResult[]>({
    queryKey: ["/api/cardio/test-results"],
  });
  const { data: profile } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });

  const { toast } = useToast();
  const [selectedTest, setSelectedTest] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});

  const runTestMutation = useMutation({
    mutationFn: async () => {
      const numericInputs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(inputs)) {
        if (k === "sex") {
          numericInputs[k] = v;
        } else {
          numericInputs[k] = parseFloat(v);
        }
      }
      const res = await apiRequest("POST", "/api/cardio/run-test", {
        testId: selectedTest,
        inputs: numericInputs,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/test-results"] });
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/profile"] });
      if (data.estimatedVo2) {
        toast({ title: `VO2max estimated: ${data.estimatedVo2} ml/kg/min` });
      } else {
        toast({ title: "Test recorded", variant: "destructive" });
      }
      setSelectedTest(null);
      setInputs({});
    },
    onError: () => {
      toast({ title: "Failed to run test", variant: "destructive" });
    },
  });

  const selectedTestMeta = tests?.find(t => t.id === selectedTest);

  const INPUT_LABELS: Record<string, string> = {
    distance_meters: "Distance (meters)",
    time_minutes: "Time (minutes)",
    hr_end_bpm: "End HR (bpm)",
    hr_15sec_post_bpm: "Post-exercise HR (bpm)",
    age: "Age",
    sex: "Sex (M/F)",
    weight_kg_or_lb: "Weight (lb or kg)",
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-bold" data-testid="text-tests-heading">Fitness Tests</h2>
        <p className="text-xs text-muted-foreground">Run a test to estimate your VO2max</p>
      </div>

      {profile?.currentVo2 && (
        <Card data-testid="card-current-vo2">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-xs text-muted-foreground">Current VO2max</p>
                <p className="text-3xl font-bold tabular-nums" data-testid="text-current-vo2-value">
                  {profile.currentVo2}
                </p>
                <p className="text-xs text-muted-foreground">ml/kg/min</p>
              </div>
              <Badge variant="secondary" data-testid="badge-vo2-level">{vo2Label(profile.currentVo2)}</Badge>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        {tests?.map(test => (
          <Card
            key={test.id}
            className={`hover-elevate cursor-pointer ${selectedTest === test.id ? "ring-2 ring-primary" : ""}`}
            onClick={() => {
              if (selectedTest === test.id) {
                setSelectedTest(null);
                setInputs({});
              } else {
                setSelectedTest(test.id);
                const prefill: Record<string, string> = {};
                if (test.inputs.includes("age") && profile?.age) prefill.age = String(profile.age);
                if (test.inputs.includes("sex") && profile?.sex) prefill.sex = profile.sex;
                if (test.inputs.includes("weight_kg_or_lb") && profile?.weightLb) prefill.weight_kg_or_lb = String(profile.weightLb);
                setInputs(prefill);
              }
            }}
            data-testid={`card-test-${test.id}`}
          >
            <CardContent className="p-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <Play className="h-3.5 w-3.5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-medium" data-testid={`text-test-name-${test.id}`}>{test.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      Retest every {test.recommendedRetestWeeks} weeks
                    </p>
                  </div>
                </div>
                {selectedTest === test.id ? (
                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {selectedTest && selectedTestMeta && (
        <Card data-testid="card-test-form">
          <CardContent className="p-4 space-y-4">
            <div className="p-3 bg-muted/50 rounded-md">
              <div className="flex items-start gap-2">
                <Info className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground" data-testid="text-test-instructions">
                  {selectedTestMeta.id === "cooper12min" && "Warm up 10-15 min easy. Cover as much distance as possible in 12:00 at a hard sustainable effort. Record distance."}
                  {selectedTestMeta.id === "run1_5mile" && "Warm up 10-15 min easy. Run 1.5 miles as fast as you can sustain. Record total time."}
                  {selectedTestMeta.id === "rockport1mileWalk" && "Walk 1 mile as fast as possible without jogging. Record time and heart rate immediately at finish."}
                  {selectedTestMeta.id === "queensCollegeStep" && "Step up/down for 3 minutes at a steady cadence. Measure HR immediately after and enter BPM."}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {selectedTestMeta.inputs.map(inputKey => (
                <div key={inputKey} className="space-y-1.5">
                  <Label className="text-xs">{INPUT_LABELS[inputKey] || inputKey}</Label>
                  {inputKey === "sex" ? (
                    <Select value={inputs[inputKey] || ""} onValueChange={v => setInputs(prev => ({ ...prev, [inputKey]: v }))}>
                      <SelectTrigger data-testid={`select-test-${inputKey}`}>
                        <SelectValue placeholder="--" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">Male</SelectItem>
                        <SelectItem value="F">Female</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      type="number"
                      value={inputs[inputKey] || ""}
                      onChange={e => setInputs(prev => ({ ...prev, [inputKey]: e.target.value }))}
                      data-testid={`input-test-${inputKey}`}
                    />
                  )}
                </div>
              ))}
            </div>

            <Button
              className="w-full"
              onClick={() => runTestMutation.mutate()}
              disabled={runTestMutation.isPending || selectedTestMeta.inputs.some(k => !inputs[k])}
              data-testid="button-run-test"
            >
              {runTestMutation.isPending ? "Running..." : "Calculate VO2max"}
            </Button>
          </CardContent>
        </Card>
      )}

      {!resultsLoading && testResults && testResults.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold uppercase tracking-wider" data-testid="text-test-history-label">Test History</h3>
          {testResults.map(result => (
            <Card key={result.id} data-testid={`card-test-result-${result.id}`}>
              <CardContent className="p-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-sm font-medium" data-testid={`text-result-name-${result.id}`}>{result.testName}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(result.recordedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </p>
                  </div>
                  {result.estimatedVo2 && (
                    <div className="text-right">
                      <p className="text-lg font-bold tabular-nums" data-testid={`text-result-vo2-${result.id}`}>{result.estimatedVo2}</p>
                      <p className="text-[10px] text-muted-foreground">ml/kg/min</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ZonesSection() {
  const { data: zones, isLoading } = useQuery<Zones>({
    queryKey: ["/api/cardio/zones"],
  });
  const { data: profile } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!zones) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground" data-testid="text-zones-empty">Save your profile first to see training zones</p>
      </div>
    );
  }

  const hasHR = !!(profile?.hrMax);
  const hasHRR = !!(profile?.hrMax && profile?.hrRest);

  const zoneConfig: { key: keyof Zones; label: string; color: string; bgColor: string }[] = [
    { key: "Z2", label: "Zone 2 (Base)", color: "text-green-500 dark:text-green-400", bgColor: "bg-green-500/10" },
    { key: "TEMPO", label: "Tempo", color: "text-yellow-500 dark:text-yellow-400", bgColor: "bg-yellow-500/10" },
    { key: "VO2", label: "VO2max", color: "text-red-500 dark:text-red-400", bgColor: "bg-red-500/10" },
  ];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-bold" data-testid="text-zones-heading">Training Zones</h2>
        <p className="text-xs text-muted-foreground">
          {hasHRR ? "Using Heart Rate Reserve (Karvonen)" : hasHR ? "Using HR Max %" : "Using RPE only"}
        </p>
      </div>

      {zoneConfig.map(({ key, label, color, bgColor }) => {
        const zone = zones[key];
        return (
          <Card key={key} data-testid={`card-zone-${key}`}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <div className={`w-3 h-3 rounded-full ${bgColor}`} />
                <p className={`text-sm font-bold ${color}`} data-testid={`text-zone-label-${key}`}>{label}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">RPE</p>
                  <p className="text-lg font-bold tabular-nums" data-testid={`text-zone-rpe-${key}`}>
                    {zone.rpe.min}-{zone.rpe.max}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{zone.rpe.cue}</p>
                </div>

                {zone.hrBpmFromHrr ? (
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">HR (HRR)</p>
                    <p className="text-lg font-bold tabular-nums" data-testid={`text-zone-hr-${key}`}>
                      {zone.hrBpmFromHrr.min}-{zone.hrBpmFromHrr.max}
                    </p>
                    <p className="text-[10px] text-muted-foreground">bpm</p>
                  </div>
                ) : zone.hrBpmFromHrMax ? (
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">HR (Max%)</p>
                    <p className="text-lg font-bold tabular-nums" data-testid={`text-zone-hr-${key}`}>
                      {zone.hrBpmFromHrMax.min}-{zone.hrBpmFromHrMax.max}
                    </p>
                    <p className="text-[10px] text-muted-foreground">bpm</p>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function PlanSection() {
  const { data: plan, isLoading } = useQuery<CardioPlan | null>({
    queryKey: ["/api/cardio/plan"],
  });
  const { data: profile } = useQuery<CardioProfile | null>({
    queryKey: ["/api/cardio/profile"],
  });
  const { toast } = useToast();
  const [expandedWeek, setExpandedWeek] = useState<number | null>(null);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/cardio/generate-plan");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/plan"] });
      toast({ title: "Cardio plan generated" });
    },
    onError: () => {
      toast({ title: "Save your profile first", variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground" data-testid="text-plan-no-profile">Set up your profile first</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="space-y-1">
          <h2 className="text-lg font-bold" data-testid="text-plan-heading">Cardio Plan</h2>
          <p className="text-xs text-muted-foreground">
            {plan ? `${(plan.meta as any)?.weeks || 0}-week program` : "Generate a plan based on your profile"}
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending}
          data-testid="button-generate-plan"
        >
          <RefreshCw className={`h-4 w-4 mr-1.5 ${generateMutation.isPending ? "animate-spin" : ""}`} />
          {plan ? "Regenerate" : "Generate"}
        </Button>
      </div>

      {plan && plan.meta && (
        <Card data-testid="card-plan-summary">
          <CardContent className="p-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-2xl font-bold tabular-nums" data-testid="text-plan-weeks">{(plan.meta as any).weeks}</p>
                <p className="text-[10px] text-muted-foreground">Weeks</p>
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums" data-testid="text-plan-days">{(plan.meta as any).daysPerWeek}</p>
                <p className="text-[10px] text-muted-foreground">Days/Week</p>
              </div>
              <div>
                <p className="text-sm font-medium" data-testid="text-plan-modality">{(plan.meta as any).modality}</p>
                <p className="text-[10px] text-muted-foreground">Modality</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {plan && plan.plan && (
        <div className="space-y-2">
          {(Array.isArray(plan.plan) ? plan.plan : Object.values(plan.plan) as WeekPlan[]).map((week: WeekPlan) => (
            <Card
              key={week.week}
              className="hover-elevate cursor-pointer"
              onClick={() => setExpandedWeek(expandedWeek === week.week ? null : week.week)}
              data-testid={`card-week-${week.week}`}
            >
              <CardContent className="p-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <p className="text-sm font-bold" data-testid={`text-week-label-${week.week}`}>
                      Week {week.week}
                    </p>
                    {week.deload && (
                      <Badge variant="secondary" className="text-[10px]" data-testid={`badge-deload-${week.week}`}>
                        Deload
                      </Badge>
                    )}
                    {week.retestSuggestion && (
                      <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20" data-testid={`badge-retest-${week.week}`}>
                        Retest
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">{(Array.isArray(week.sessions) ? week.sessions : Object.values(week.sessions || {})).length} sessions</span>
                    {expandedWeek === week.week ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </div>

                {expandedWeek === week.week && (
                  <div className="mt-3 space-y-2" onClick={e => e.stopPropagation()}>
                    {(Array.isArray(week.sessions) ? week.sessions : Object.values(week.sessions || {}) as CardioSession[]).map((session: CardioSession, idx: number) => (
                      <SessionCard key={idx} session={session} dayNumber={idx + 1} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function SessionCard({ session, dayNumber }: { session: CardioSession; dayNumber: number }) {
  const typeColors: Record<string, string> = {
    Z2_BASE: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
    VO2_HIIT: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    TEMPO: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/20",
  };

  const badgeClass = typeColors[session.type] || "bg-muted text-muted-foreground";

  const totalMin = session.structure.warmupMin
    + (session.structure.steadyMin || 0)
    + session.structure.cooldownMin
    + (session.structure.intervals
      ? session.structure.intervals.reps * (session.structure.intervals.workMin + session.structure.intervals.recoveryMin)
      : 0);

  return (
    <div className="rounded-md border border-border p-3 space-y-2" data-testid={`card-session-${dayNumber}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] text-muted-foreground">Day {dayNumber}</span>
          <Badge variant="outline" className={`text-[10px] ${badgeClass}`} data-testid={`badge-session-type-${dayNumber}`}>
            {session.type === "Z2_BASE" ? "Zone 2" : session.type === "VO2_HIIT" ? "VO2 HIIT" : "Tempo"}
          </Badge>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">{totalMin} min</span>
      </div>

      <p className="text-sm font-medium" data-testid={`text-session-title-${dayNumber}`}>{session.title}</p>

      <div className="flex items-center gap-3 flex-wrap text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <Timer className="h-3 w-3" />
          {session.structure.warmupMin}min warm-up
        </span>
        {session.structure.steadyMin && (
          <span>{session.structure.steadyMin}min steady</span>
        )}
        {session.structure.intervals && (
          <span>
            {session.structure.intervals.reps}x{session.structure.intervals.workMin}min / {session.structure.intervals.recoveryMin}min rest
          </span>
        )}
        <span>{session.structure.cooldownMin}min cooldown</span>
      </div>

      {Object.entries(session.cues).map(([key, cue]) => (
        <div key={key} className="flex items-start gap-1.5">
          <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-[10px] text-muted-foreground" data-testid={`text-cue-${dayNumber}-${key}`}>{cue}</p>
        </div>
      ))}

      {session.notes.length > 0 && (
        <div className="pt-1 border-t border-border">
          {session.notes.map((note, i) => (
            <p key={i} className="text-[10px] text-muted-foreground italic" data-testid={`text-note-${dayNumber}-${i}`}>{note}</p>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Cardio() {
  const [activeTab, setActiveTab] = useState<TabId>("profile");

  const tabs: { id: TabId; label: string; icon: typeof Heart }[] = [
    { id: "profile", label: "Profile", icon: Target },
    { id: "tests", label: "Tests", icon: Activity },
    { id: "zones", label: "Zones", icon: Heart },
    { id: "plan", label: "Plan", icon: Zap },
  ];

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-cardio-title">Cardio</h1>
        <p className="text-sm text-muted-foreground">VO2max training and cardio programming</p>
      </div>

      <div className="px-4 pb-4">
        <div className="flex gap-1">
          {tabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <Button
                key={tab.id}
                variant={activeTab === tab.id ? "secondary" : "ghost"}
                className={`flex-1 flex items-center justify-center gap-1.5 toggle-elevate ${activeTab === tab.id ? "toggle-elevated" : ""}`}
                onClick={() => setActiveTab(tab.id)}
                data-testid={`tab-${tab.id}`}
              >
                <TabIcon className="h-3.5 w-3.5" />
                <span className="text-xs">{tab.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      <div className="px-4">
        {activeTab === "profile" && <ProfileSection />}
        {activeTab === "tests" && <TestsSection />}
        {activeTab === "zones" && <ZonesSection />}
        {activeTab === "plan" && <PlanSection />}
      </div>
    </div>
  );
}
