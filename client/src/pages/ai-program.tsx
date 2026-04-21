import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import {
  Brain, Dumbbell, Zap, Target, Heart, ChevronRight,
  ChevronLeft, Sparkles, Check, Loader2, Crown, Shield,
  Timer, Activity, TrendingUp
} from "lucide-react";

interface QuizData {
  experienceLevel: "beginner" | "intermediate" | "advanced";
  primaryGoal: "strength" | "hypertrophy" | "recomp" | "fat_loss" | "general_fitness";
  daysPerWeek: number;
  sessionLengthMin: number;
  equipment: string[];
  includeCardio: boolean;
  cardioGoal: "vo2max" | "endurance" | "general" | "none";
  cardioDaysPerWeek: number;
  currentLifts: {
    benchPress?: number;
    squat?: number;
    deadlift?: number;
    ohp?: number;
  };
  currentVo2max?: number;
  weakPoints: string[];
  injuries: string;
}

interface GeneratedExercise {
  name: string;
  muscleGroup: string;
  equipment: string;
  sets: number;
  reps: string;
  rpe: number;
  restTime: string;
  notes: string;
}

interface GeneratedWorkout {
  dayNumber: number;
  dayLabel: string;
  exercises: GeneratedExercise[];
}

interface CardioSession {
  dayLabel: string;
  type: string;
  modality: string;
  durationMin: number;
  notes: string;
}

interface GeneratedProgram {
  programName: string;
  description: string;
  totalWeeks: number;
  type: string;
  workouts: GeneratedWorkout[];
  cardioSessions: CardioSession[];
  progressionNotes: string;
}

const STEPS = ["Experience", "Goals", "Schedule", "Equipment", "Lifts", "Cardio", "Details"];

const EQUIPMENT_OPTIONS = [
  "Barbell", "Dumbbell", "Cable", "Machine", "Bodyweight",
  "Band", "Kettlebell", "Pull-up Bar", "Bench",
];

const MUSCLE_WEAK_POINTS = [
  "Chest", "Back", "Shoulders", "Arms", "Core", "Quads", "Hamstrings", "Glutes", "Calves",
];

const GOAL_INFO: Record<string, { label: string; icon: typeof Target; desc: string; color: string }> = {
  strength: { label: "Strength", icon: Crown, desc: "Maximize 1RM on big lifts", color: "text-red-400" },
  hypertrophy: { label: "Hypertrophy", icon: Shield, desc: "Build maximum muscle size", color: "text-purple-400" },
  recomp: { label: "Recomposition", icon: Activity, desc: "Build muscle & lose fat", color: "text-cyan-400" },
  fat_loss: { label: "Fat Loss", icon: Zap, desc: "Lean out while keeping muscle", color: "text-orange-400" },
  general_fitness: { label: "General Fitness", icon: Heart, desc: "Well-rounded conditioning", color: "text-green-400" },
};

function StepIndicator({ currentStep, totalSteps }: { currentStep: number; totalSteps: number }) {
  return (
    <div className="flex items-center gap-1 mb-6" data-testid="step-indicator">
      {Array.from({ length: totalSteps }).map((_, i) => (
        <div
          key={i}
          className={`h-1 flex-1 rounded-full transition-all duration-300 ${
            i <= currentStep ? "bg-gradient-to-r from-purple-500 to-cyan-400" : "bg-slate-800"
          }`}
        />
      ))}
    </div>
  );
}

function ExperienceStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  const levels: Array<{ value: "beginner" | "intermediate" | "advanced"; label: string; desc: string; icon: typeof Target }> = [
    { value: "beginner", label: "Beginner", desc: "Less than 1 year of consistent training", icon: Target },
    { value: "intermediate", label: "Intermediate", desc: "1-3 years of consistent training", icon: Shield },
    { value: "advanced", label: "Advanced", desc: "3+ years of structured training", icon: Crown },
  ];

  return (
    <div className="space-y-3">
      <h3 className="text-lg font-bold text-white">What's your training experience?</h3>
      <p className="text-sm text-slate-400">This helps us set the right intensity and volume</p>
      <div className="space-y-2 mt-4">
        {levels.map(({ value, label, desc, icon: Icon }) => (
          <button
            key={value}
            className={`w-full text-left p-4 rounded-xl border transition-all ${
              quiz.experienceLevel === value
                ? "border-purple-500/50 bg-purple-500/10"
                : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
            }`}
            onClick={() => setQuiz({ ...quiz, experienceLevel: value })}
            data-testid={`button-experience-${value}`}
          >
            <div className="flex items-center gap-3">
              <Icon className="h-6 w-6 text-purple-400" />
              <div>
                <div className="font-bold text-white">{label}</div>
                <div className="text-xs text-slate-400">{desc}</div>
              </div>
              {quiz.experienceLevel === value && <Check className="h-5 w-5 text-purple-400 ml-auto" />}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function GoalsStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  return (
    <div className="space-y-3">
      <h3 className="text-lg font-bold text-white">What's your primary goal?</h3>
      <p className="text-sm text-slate-400">We'll optimize your program for this</p>
      <div className="space-y-2 mt-4">
        {Object.entries(GOAL_INFO).map(([key, { label, icon: Icon, desc, color }]) => (
          <button
            key={key}
            className={`w-full text-left p-4 rounded-xl border transition-all ${
              quiz.primaryGoal === key
                ? "border-purple-500/50 bg-purple-500/10"
                : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
            }`}
            onClick={() => setQuiz({ ...quiz, primaryGoal: key as QuizData["primaryGoal"] })}
            data-testid={`button-goal-${key}`}
          >
            <div className="flex items-center gap-3">
              <Icon className={`h-5 w-5 ${color}`} />
              <div>
                <div className="font-bold text-white">{label}</div>
                <div className="text-xs text-slate-400">{desc}</div>
              </div>
              {quiz.primaryGoal === key && <Check className="h-5 w-5 text-purple-400 ml-auto" />}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function ScheduleStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-white">How much time do you have?</h3>
      <p className="text-sm text-slate-400">We'll fit your program to your schedule</p>

      <div>
        <Label className="text-xs text-slate-400 uppercase tracking-wider">Training days per week</Label>
        <div className="flex gap-2 mt-2">
          {[2, 3, 4, 5, 6].map(d => (
            <button
              key={d}
              className={`flex-1 py-3 rounded-xl text-center font-bold transition-all ${
                quiz.daysPerWeek === d
                  ? "bg-purple-500/20 border border-purple-500/50 text-purple-300"
                  : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
              onClick={() => setQuiz({ ...quiz, daysPerWeek: d })}
              data-testid={`button-days-${d}`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label className="text-xs text-slate-400 uppercase tracking-wider">Session length (minutes)</Label>
        <div className="flex gap-2 mt-2">
          {[30, 45, 60, 75, 90].map(m => (
            <button
              key={m}
              className={`flex-1 py-3 rounded-xl text-center font-bold text-sm transition-all ${
                quiz.sessionLengthMin === m
                  ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-300"
                  : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
              onClick={() => setQuiz({ ...quiz, sessionLengthMin: m })}
              data-testid={`button-session-${m}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function EquipmentStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  const toggle = (item: string) => {
    const current = quiz.equipment;
    setQuiz({
      ...quiz,
      equipment: current.includes(item) ? current.filter(e => e !== item) : [...current, item],
    });
  };

  return (
    <div className="space-y-3">
      <h3 className="text-lg font-bold text-white">What equipment do you have?</h3>
      <p className="text-sm text-slate-400">Select all that apply</p>
      <div className="grid grid-cols-3 gap-2 mt-4">
        {EQUIPMENT_OPTIONS.map(eq => (
          <button
            key={eq}
            className={`p-3 rounded-xl text-center text-xs font-medium transition-all ${
              quiz.equipment.includes(eq)
                ? "bg-purple-500/20 border border-purple-500/50 text-purple-300"
                : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
            }`}
            onClick={() => toggle(eq)}
            data-testid={`button-equip-${eq.toLowerCase().replace(/\s+/g, "-")}`}
          >
            {quiz.equipment.includes(eq) && <Check className="h-3 w-3 inline mr-1" />}
            {eq}
          </button>
        ))}
      </div>
    </div>
  );
}

function LiftsStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  const updateLift = (key: keyof QuizData["currentLifts"], val: string) => {
    setQuiz({
      ...quiz,
      currentLifts: { ...quiz.currentLifts, [key]: val ? Number(val) : undefined },
    });
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-white">Current strength levels</h3>
      <p className="text-sm text-slate-400">Enter approximate 1RM in lbs (optional)</p>
      <div className="grid grid-cols-2 gap-3 mt-4">
        {[
          { key: "benchPress" as const, label: "Bench Press" },
          { key: "squat" as const, label: "Squat" },
          { key: "deadlift" as const, label: "Deadlift" },
          { key: "ohp" as const, label: "OHP" },
        ].map(({ key, label }) => (
          <div key={key}>
            <Label className="text-[10px] text-slate-500 uppercase tracking-wider">{label}</Label>
            <Input
              type="number"
              placeholder="lbs"
              value={quiz.currentLifts[key] || ""}
              onChange={(e) => updateLift(key, e.target.value)}
              className="bg-slate-900 border-slate-800 text-white mt-1"
              data-testid={`input-lift-${key}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function CardioStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-white">Cardio & Conditioning</h3>
      <p className="text-sm text-slate-400">Include cardiovascular training in your program?</p>

      <div className="flex gap-3 mt-4">
        <button
          className={`flex-1 p-4 rounded-xl text-center transition-all ${
            quiz.includeCardio
              ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-300"
              : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
          }`}
          onClick={() => setQuiz({ ...quiz, includeCardio: true })}
          data-testid="button-cardio-yes"
        >
          <Heart className="h-5 w-5 mx-auto mb-1" />
          <div className="text-sm font-bold">Yes</div>
        </button>
        <button
          className={`flex-1 p-4 rounded-xl text-center transition-all ${
            !quiz.includeCardio
              ? "bg-slate-700/50 border border-slate-600 text-slate-300"
              : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
          }`}
          onClick={() => setQuiz({ ...quiz, includeCardio: false })}
          data-testid="button-cardio-no"
        >
          <Dumbbell className="h-5 w-5 mx-auto mb-1" />
          <div className="text-sm font-bold">Lifting Only</div>
        </button>
      </div>

      {quiz.includeCardio && (
        <div className="space-y-3 mt-2">
          <div>
            <Label className="text-xs text-slate-400 uppercase tracking-wider">Cardio Goal</Label>
            <div className="grid grid-cols-2 gap-2 mt-2">
              {[
                { value: "vo2max" as const, label: "VO2max", icon: Zap },
                { value: "endurance" as const, label: "Endurance", icon: Timer },
                { value: "general" as const, label: "General Health", icon: Heart },
              ].map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  className={`p-3 rounded-xl flex items-center gap-2 transition-all ${
                    quiz.cardioGoal === value
                      ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-300"
                      : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                  onClick={() => setQuiz({ ...quiz, cardioGoal: value })}
                  data-testid={`button-cardio-goal-${value}`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-xs font-medium">{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs text-slate-400 uppercase tracking-wider">Cardio days per week</Label>
            <div className="flex gap-2 mt-2">
              {[1, 2, 3, 4, 5].map(d => (
                <button
                  key={d}
                  className={`flex-1 py-2.5 rounded-xl text-center font-bold transition-all ${
                    quiz.cardioDaysPerWeek === d
                      ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-300"
                      : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                  onClick={() => setQuiz({ ...quiz, cardioDaysPerWeek: d })}
                  data-testid={`button-cardio-days-${d}`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-[10px] text-slate-500 uppercase tracking-wider">Current VO2max (optional)</Label>
            <Input
              type="number"
              placeholder="e.g. 42"
              value={quiz.currentVo2max || ""}
              onChange={(e) => setQuiz({ ...quiz, currentVo2max: e.target.value ? Number(e.target.value) : undefined })}
              className="bg-slate-900 border-slate-800 text-white mt-1"
              data-testid="input-vo2max"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function DetailsStep({ quiz, setQuiz }: { quiz: QuizData; setQuiz: (q: QuizData) => void }) {
  const toggleWeak = (point: string) => {
    const current = quiz.weakPoints;
    setQuiz({
      ...quiz,
      weakPoints: current.includes(point) ? current.filter(p => p !== point) : [...current, point],
    });
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-white">Any weak points or limitations?</h3>
      <p className="text-sm text-slate-400">Help us customize your program further</p>

      <div>
        <Label className="text-xs text-slate-400 uppercase tracking-wider">Weak muscle groups</Label>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {MUSCLE_WEAK_POINTS.map(wp => (
            <button
              key={wp}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                quiz.weakPoints.includes(wp)
                  ? "bg-orange-500/20 border border-orange-500/50 text-orange-300"
                  : "bg-slate-900 border border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
              onClick={() => toggleWeak(wp)}
              data-testid={`button-weak-${wp.toLowerCase()}`}
            >
              {wp}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label className="text-[10px] text-slate-500 uppercase tracking-wider">Injuries / Limitations</Label>
        <Input
          placeholder="e.g. Lower back pain, bad knees..."
          value={quiz.injuries}
          onChange={(e) => setQuiz({ ...quiz, injuries: e.target.value })}
          className="bg-slate-900 border-slate-800 text-white mt-1"
          data-testid="input-injuries"
        />
      </div>
    </div>
  );
}

function ProgramPreview({ program, onSave, saving }: {
  program: GeneratedProgram;
  onSave: () => void;
  saving: boolean;
}) {
  const [expandedDay, setExpandedDay] = useState<number | null>(0);

  return (
    <div className="space-y-4" data-testid="section-program-preview">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-950 p-6">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-4 right-4 w-32 h-32 rounded-full bg-purple-500/30 blur-3xl" />
        </div>
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">AI Generated</span>
          </div>
          <h2 className="text-xl font-black text-white mb-1" data-testid="text-program-name">{program.programName}</h2>
          <p className="text-xs text-slate-400 leading-relaxed mb-3" data-testid="text-program-desc">{program.description}</p>
          <div className="flex gap-2">
            <Badge variant="outline" className="text-[10px] border-purple-500/30 text-purple-300">
              {program.totalWeeks} Weeks
            </Badge>
            <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-300">
              {program.workouts.length} Days/Week
            </Badge>
            {program.cardioSessions.length > 0 && (
              <Badge variant="outline" className="text-[10px] border-green-500/30 text-green-300">
                + {program.cardioSessions.length} Cardio
              </Badge>
            )}
          </div>
        </div>
      </div>

      {program.workouts.map((workout, idx) => (
        <Card key={idx} className="border-0 bg-gradient-to-br from-slate-900 to-slate-950">
          <CardContent className="p-0">
            <button
              className="w-full p-4 flex items-center justify-between text-left"
              onClick={() => setExpandedDay(expandedDay === idx ? null : idx)}
              data-testid={`button-day-${idx}`}
            >
              <div>
                <div className="text-sm font-bold text-white">Day {workout.dayNumber}: {workout.dayLabel}</div>
                <div className="text-[10px] text-slate-500">{workout.exercises.length} exercises</div>
              </div>
              {expandedDay === idx ? <ChevronLeft className="h-4 w-4 text-slate-500 rotate-90" /> : <ChevronRight className="h-4 w-4 text-slate-500 rotate-90" />}
            </button>

            {expandedDay === idx && (
              <div className="px-4 pb-4 space-y-2">
                {workout.exercises.map((ex, i) => (
                  <div key={i} className="bg-white/5 rounded-lg p-3" data-testid={`exercise-${idx}-${i}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white">{ex.name}</span>
                      <Badge variant="outline" className="text-[8px] px-1.5 py-0 h-4 border-slate-700 text-slate-400">
                        {ex.equipment}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-slate-400">
                      <span>{ex.sets} × {ex.reps}</span>
                      {ex.rpe && <span>RPE {ex.rpe}</span>}
                      {ex.restTime && <span>Rest {ex.restTime}</span>}
                    </div>
                    {ex.notes && <div className="text-[9px] text-slate-500 mt-1">{ex.notes}</div>}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {program.cardioSessions.length > 0 && (
        <Card className="border-0 bg-gradient-to-br from-emerald-950 to-slate-950">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <Heart className="h-4 w-4 text-emerald-400" />
              <span className="text-sm font-bold text-white">Cardio Sessions</span>
            </div>
            <div className="space-y-2">
              {program.cardioSessions.map((s, i) => (
                <div key={i} className="bg-white/5 rounded-lg p-3" data-testid={`cardio-session-${i}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-white">{s.dayLabel}</span>
                    <Badge variant="outline" className="text-[8px] border-emerald-500/30 text-emerald-300">{s.type}</Badge>
                  </div>
                  <div className="text-[10px] text-slate-400">{s.modality} · {s.durationMin} min</div>
                  {s.notes && <div className="text-[9px] text-slate-500 mt-1">{s.notes}</div>}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {program.progressionNotes && (
        <Card className="border-0 bg-gradient-to-br from-amber-950/50 to-slate-950">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="h-4 w-4 text-amber-400" />
              <span className="text-sm font-bold text-white">Progression Plan</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed" data-testid="text-progression">{program.progressionNotes}</p>
          </CardContent>
        </Card>
      )}

      <Button
        className="w-full bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-bold py-6 text-base"
        onClick={onSave}
        disabled={saving}
        data-testid="button-save-program"
      >
        {saving ? (
          <>
            <Loader2 className="h-5 w-5 mr-2 animate-spin" />
            Saving Program...
          </>
        ) : (
          <>
            <Check className="h-5 w-5 mr-2" />
            Save & Start Program
          </>
        )}
      </Button>
    </div>
  );
}

export default function AIProgramBuilder() {
  const [step, setStep] = useState(0);
  const [generatedProgram, setGeneratedProgram] = useState<GeneratedProgram | null>(null);
  const { toast } = useToast();
  const [, navigate] = useLocation();

  const [quiz, setQuiz] = useState<QuizData>({
    experienceLevel: "intermediate",
    primaryGoal: "hypertrophy",
    daysPerWeek: 4,
    sessionLengthMin: 60,
    equipment: ["Barbell", "Dumbbell", "Cable", "Machine", "Bench"],
    includeCardio: false,
    cardioGoal: "general",
    cardioDaysPerWeek: 2,
    currentLifts: {},
    weakPoints: [],
    injuries: "",
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const payload: any = { ...quiz };
      if (!quiz.includeCardio) {
        delete payload.cardioGoal;
        delete payload.cardioDaysPerWeek;
        delete payload.currentVo2max;
      }
      const res = await fetch("/api/ai-program/generate", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        program?: GeneratedProgram;
        message?: string;
        code?: string;
        detail?: string;
      };
      if (!res.ok) {
        const err = new Error(data.message || "Failed to generate") as Error & {
          code?: string;
          detail?: string;
        };
        err.code = data.code;
        err.detail = data.detail;
        throw err;
      }
      return data as { program: GeneratedProgram };
    },
    onSuccess: (data: { program: GeneratedProgram }) => {
      setGeneratedProgram(data.program);
    },
    onError: (e: Error & { code?: string; detail?: string }) => {
      if (e.code === "PARQ_GATE") {
        toast({
          title: "Medical clearance required",
          description: e.detail || "Your PAR-Q+ flagged a contraindication. A coach must acknowledge clearance before generating a plan.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Generation failed", description: "Could not generate program. Try again.", variant: "destructive" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ai-program/save", { program: generatedProgram });
      return res.json();
    },
    onSuccess: (data: { programId: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/programs"] });
      toast({ title: "Program saved!", description: "Your custom program is ready to go." });
      navigate(`/programs/${data.programId}`);
    },
    onError: () => {
      toast({ title: "Save failed", description: "Could not save program.", variant: "destructive" });
    },
  });

  const canAdvance = () => {
    switch (step) {
      case 3: return quiz.equipment.length > 0;
      default: return true;
    }
  };

  const handleNext = () => {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      generateMutation.mutate();
    }
  };

  if (generateMutation.isPending) {
    return (
      <div className="max-w-lg mx-auto p-4">
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <div className="relative">
            <div className="h-20 w-20 rounded-full border-4 border-purple-500/20 border-t-purple-500 animate-spin" />
            <Brain className="h-8 w-8 text-purple-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          </div>
          <h3 className="text-lg font-bold text-white">Building Your Program</h3>
          <p className="text-sm text-slate-400 text-center max-w-xs">
            AI is designing a custom {quiz.daysPerWeek}-day {GOAL_INFO[quiz.primaryGoal]?.label.toLowerCase()} program tailored to your profile...
          </p>
          <div className="flex gap-1 mt-2">
            {[0, 1, 2].map(i => (
              <div key={i} className="w-2 h-2 rounded-full bg-purple-500 animate-bounce" style={{ animationDelay: `${i * 0.2}s` }} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (generatedProgram) {
    return (
      <div className="max-w-lg mx-auto p-4" data-testid="page-ai-program-preview">
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-slate-400 mb-4"
          onClick={() => { setGeneratedProgram(null); setStep(STEPS.length - 1); }}
          data-testid="button-back-quiz"
        >
          <ChevronLeft className="h-3 w-3 mr-1" /> Back to Quiz
        </Button>
        <ProgramPreview
          program={generatedProgram}
          onSave={() => saveMutation.mutate()}
          saving={saveMutation.isPending}
        />
      </div>
    );
  }

  const stepComponents = [
    <ExperienceStep quiz={quiz} setQuiz={setQuiz} />,
    <GoalsStep quiz={quiz} setQuiz={setQuiz} />,
    <ScheduleStep quiz={quiz} setQuiz={setQuiz} />,
    <EquipmentStep quiz={quiz} setQuiz={setQuiz} />,
    <LiftsStep quiz={quiz} setQuiz={setQuiz} />,
    <CardioStep quiz={quiz} setQuiz={setQuiz} />,
    <DetailsStep quiz={quiz} setQuiz={setQuiz} />,
  ];

  return (
    <div className="max-w-lg mx-auto p-4" data-testid="page-ai-program">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-950 p-5 mb-4">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-2 right-2 w-24 h-24 rounded-full bg-purple-500/30 blur-3xl" />
          <div className="absolute bottom-2 left-2 w-16 h-16 rounded-full bg-cyan-500/20 blur-2xl" />
        </div>
        <div className="relative z-10 flex items-center gap-3">
          <div className="bg-purple-500/20 rounded-xl p-2.5">
            <Brain className="h-6 w-6 text-purple-400" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white">AI Program Builder</h2>
            <p className="text-[10px] text-slate-400">Personalized training, powered by AI</p>
          </div>
        </div>
      </div>

      <StepIndicator currentStep={step} totalSteps={STEPS.length} />

      <div className="min-h-[320px]">
        {stepComponents[step]}
      </div>

      <div className="flex gap-3 mt-6">
        {step > 0 && (
          <Button
            variant="outline"
            className="flex-1 border-slate-800 text-slate-300"
            onClick={() => setStep(step - 1)}
            data-testid="button-prev-step"
          >
            <ChevronLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        )}
        <Button
          className={`flex-1 bg-gradient-to-r from-purple-600 to-cyan-500 text-white font-bold ${step === 0 ? "w-full" : ""}`}
          onClick={handleNext}
          disabled={!canAdvance()}
          data-testid="button-next-step"
        >
          {step === STEPS.length - 1 ? (
            <>
              <Sparkles className="h-4 w-4 mr-1" /> Generate Program
            </>
          ) : (
            <>
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
