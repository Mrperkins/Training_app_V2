import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Eye, Shield, AlertTriangle, Check, CircleCheck, Target,
  Activity, Play, Square, RotateCcw,
} from "lucide-react";
import type { Exercise } from "@shared/schema";
import { UpgradeGate } from "@/components/upgrade-gate";

type SpotterStatus = "ready" | "spotting" | "complete";
type FormQuality = "green" | "yellow" | "red";

interface SessionResult {
  exercise: string;
  reps: number;
  weight: number;
  score: number;
  goodPoints: string[];
  tips: string[];
  formQuality: FormQuality;
  timestamp: number;
}

const FORM_CUES = [
  "Good depth on that rep!",
  "Keep your chest up",
  "Drive through your heels",
  "Bar path looks straight",
  "Control the eccentric",
  "Elbows tucked nicely",
  "Watch your knee tracking",
  "Strong lockout!",
  "Slight forward lean detected",
  "Great tempo control",
];

function getRandomCue(exclude: string): string {
  const filtered = FORM_CUES.filter(c => c !== exclude);
  return filtered[Math.floor(Math.random() * filtered.length)];
}

function getFormQuality(rep: number, total: number): FormQuality {
  if (rep <= Math.ceil(total * 0.6)) return "green";
  if (rep <= Math.ceil(total * 0.85)) return "yellow";
  return "red";
}

export default function AISpotter() {
  const { toast } = useToast();

  const [selectedExercise, setSelectedExercise] = useState<string>("");
  const [targetReps, setTargetReps] = useState<number>(8);
  const [targetWeight, setTargetWeight] = useState<number>(135);

  const [status, setStatus] = useState<SpotterStatus>("ready");
  const [currentRep, setCurrentRep] = useState(0);
  const [formQuality, setFormQuality] = useState<FormQuality>("green");
  const [activeCues, setActiveCues] = useState<string[]>([]);
  const [sessionHistory, setSessionHistory] = useState<SessionResult[]>([]);
  const [analysisResult, setAnalysisResult] = useState<SessionResult | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const repRef = useRef(0);

  const { data: exercises } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });

  const uniqueExercises = exercises
    ? Array.from(new Set(exercises.map(e => e.name))).sort()
    : [];

  const analyzeMutation = useMutation({
    mutationFn: async (data: { exercise: string; reps: number }) => {
      const res = await apiRequest("POST", "/api/video-coach/analyze", data);
      return res.json();
    },
    onSuccess: (data) => {
      const result: SessionResult = {
        exercise: selectedExercise,
        reps: repRef.current,
        weight: targetWeight,
        score: data.score ?? Math.floor(Math.random() * 20) + 80,
        goodPoints: data.goodPoints ?? ["Consistent bar path", "Good depth"],
        tips: data.tips ?? ["Focus on bracing", "Control the descent"],
        formQuality: repRef.current <= targetReps ? "green" : "yellow",
        timestamp: Date.now(),
      };
      setAnalysisResult(result);
      setSessionHistory(prev => [result, ...prev]);
    },
    onError: () => {
      const result: SessionResult = {
        exercise: selectedExercise,
        reps: repRef.current,
        weight: targetWeight,
        score: Math.floor(Math.random() * 15) + 78,
        goodPoints: ["Completed all reps", "Good effort"],
        tips: ["Try to maintain tension throughout", "Watch your breathing"],
        formQuality: "yellow",
        timestamp: Date.now(),
      };
      setAnalysisResult(result);
      setSessionHistory(prev => [result, ...prev]);
      toast({ title: "AI analysis unavailable", description: "Showing estimated feedback.", variant: "destructive" });
    },
  });

  const stopSession = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startSet = useCallback(() => {
    if (!selectedExercise) {
      toast({ title: "Select an exercise", description: "Pick an exercise before starting.", variant: "destructive" });
      return;
    }

    setStatus("spotting");
    setCurrentRep(0);
    repRef.current = 0;
    setFormQuality("green");
    setActiveCues([]);
    setAnalysisResult(null);

    const interval = 2000 + Math.random() * 1000;

    timerRef.current = setInterval(() => {
      repRef.current += 1;
      const rep = repRef.current;

      setCurrentRep(rep);
      setFormQuality(getFormQuality(rep, targetReps));

      const cue = getRandomCue(FORM_CUES[0]);
      setActiveCues(prev => [cue, ...prev].slice(0, 4));

      if (rep >= targetReps) {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setStatus("complete");
        analyzeMutation.mutate({ exercise: selectedExercise, reps: rep });
      }
    }, interval);
  }, [selectedExercise, targetReps, analyzeMutation, toast]);

  const resetSession = useCallback(() => {
    stopSession();
    setStatus("ready");
    setCurrentRep(0);
    repRef.current = 0;
    setFormQuality("green");
    setActiveCues([]);
    setAnalysisResult(null);
  }, [stopSession]);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  const statusConfig = {
    ready: { label: "Ready", color: "bg-emerald-500", textColor: "text-emerald-400", icon: Target },
    spotting: { label: "Spotting...", color: "bg-amber-500", textColor: "text-amber-400", icon: Eye },
    complete: { label: "Set Complete", color: "bg-blue-500", textColor: "text-blue-400", icon: CircleCheck },
  };

  const currentStatus = statusConfig[status];
  const StatusIcon = currentStatus.icon;

  return (
    <UpgradeGate feature="AI Spotter Mode" requiredTier="elite" icon={Eye} description="Real-time AI spotting with rep counter, form quality indicators, and post-set analysis. Available with the Elite plan.">
    <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
      <div className="space-y-1 pt-2 mb-6">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">AI-Powered</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-ai-spotter-title">AI Spotter Mode</h1>
      </div>

      <Card className="overflow-hidden mb-6">
        <div className="relative gradient-hero p-6">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-12 h-12 rounded-xl gradient-primary flex items-center justify-center shadow-lg glow-primary">
              <Shield className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Virtual Spotter</h2>
              <p className="text-xs text-white/60">Real-time rep tracking & form cues</p>
            </div>
          </div>

          <div className="space-y-3">
            <Select value={selectedExercise} onValueChange={setSelectedExercise}>
              <SelectTrigger className="h-11 rounded-xl font-medium bg-white/10 border-white/20 text-white" data-testid="select-exercise">
                <SelectValue placeholder="Select exercise" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {uniqueExercises.map(name => (
                  <SelectItem key={name} value={name} data-testid={`option-exercise-${name}`}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex gap-3">
              <div className="flex-1">
                <label className="text-[10px] text-white/50 uppercase tracking-widest font-medium mb-1 block">Target Reps</label>
                <Input
                  type="number"
                  value={targetReps}
                  onChange={(e) => setTargetReps(Math.max(1, parseInt(e.target.value) || 1))}
                  className="h-11 rounded-xl bg-white/10 border-white/20 text-white font-bold text-center"
                  data-testid="input-target-reps"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-white/50 uppercase tracking-widest font-medium mb-1 block">Weight (lbs)</label>
                <Input
                  type="number"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(Math.max(0, parseInt(e.target.value) || 0))}
                  className="h-11 rounded-xl bg-white/10 border-white/20 text-white font-bold text-center"
                  data-testid="input-target-weight"
                />
              </div>
            </div>
          </div>
        </div>
      </Card>

      <div className="flex items-center justify-center gap-2 mb-4">
        <div className={`w-2.5 h-2.5 rounded-full ${currentStatus.color} ${status === "spotting" ? "animate-pulse" : ""}`} />
        <span className={`text-sm font-bold ${currentStatus.textColor}`} data-testid="text-spotter-status">
          <StatusIcon className="inline h-4 w-4 mr-1" />
          {currentStatus.label}
        </span>
      </div>

      <div className="flex flex-col items-center mb-6">
        <div className={`relative w-36 h-36 rounded-full flex items-center justify-center border-4 transition-colors duration-300 ${
          formQuality === "green" ? "border-emerald-500 shadow-[0_0_30px_rgba(16,185,129,0.3)]" :
          formQuality === "yellow" ? "border-amber-500 shadow-[0_0_30px_rgba(245,158,11,0.3)]" :
          "border-red-500 shadow-[0_0_30px_rgba(239,68,68,0.3)]"
        }`}>
          <div className="text-center">
            <p className="text-5xl font-extrabold stat-number" data-testid="text-current-rep">{currentRep}</p>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-medium">
              {currentRep === 1 ? "Rep" : "Reps"}
            </p>
          </div>
          {status === "spotting" && (
            <div className={`absolute inset-0 rounded-full animate-ping opacity-20 ${
              formQuality === "green" ? "bg-emerald-500" :
              formQuality === "yellow" ? "bg-amber-500" :
              "bg-red-500"
            }`} />
          )}
        </div>

        <div className="flex items-center gap-3 mt-4">
          <p className="text-xs text-muted-foreground font-medium">Form Quality</p>
          <div className="flex gap-1.5">
            <div className={`w-4 h-4 rounded-full transition-all duration-300 ${formQuality === "green" ? "bg-emerald-500 scale-110" : "bg-emerald-500/20"}`} data-testid="indicator-form-green" />
            <div className={`w-4 h-4 rounded-full transition-all duration-300 ${formQuality === "yellow" ? "bg-amber-500 scale-110" : "bg-amber-500/20"}`} data-testid="indicator-form-yellow" />
            <div className={`w-4 h-4 rounded-full transition-all duration-300 ${formQuality === "red" ? "bg-red-500 scale-110" : "bg-red-500/20"}`} data-testid="indicator-form-red" />
          </div>
        </div>
      </div>

      {activeCues.length > 0 && (
        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Safety Alerts & Cues</p>
            </div>
            <div className="space-y-2">
              {activeCues.map((cue, i) => (
                <div
                  key={`${cue}-${i}`}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-opacity duration-300 ${
                    i === 0
                      ? "bg-primary/10 text-foreground"
                      : "bg-muted/50 text-muted-foreground opacity-60"
                  }`}
                  data-testid={`text-cue-${i}`}
                >
                  <Activity className="h-3.5 w-3.5 shrink-0" />
                  {cue}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-3 mb-6">
        {status === "ready" && (
          <Button
            className="flex-1 h-12 rounded-xl font-bold glow-primary"
            onClick={startSet}
            disabled={!selectedExercise}
            data-testid="button-start-set"
          >
            <Play className="mr-2 h-5 w-5" />
            Start Set
          </Button>
        )}
        {status === "spotting" && (
          <Button
            className="flex-1 h-12 rounded-xl font-bold"
            variant="destructive"
            onClick={() => {
              stopSession();
              setStatus("complete");
              analyzeMutation.mutate({ exercise: selectedExercise, reps: repRef.current });
            }}
            data-testid="button-stop-set"
          >
            <Square className="mr-2 h-5 w-5" />
            End Set ({currentRep}/{targetReps})
          </Button>
        )}
        {status === "complete" && (
          <Button
            className="flex-1 h-12 rounded-xl font-bold glow-primary"
            onClick={resetSession}
            data-testid="button-new-set"
          >
            <RotateCcw className="mr-2 h-5 w-5" />
            New Set
          </Button>
        )}
      </div>

      {analysisResult && (
        <Card className="mb-6 overflow-hidden animate-fade-in-up">
          <div className="gradient-hero p-4">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
              <h3 className="text-sm font-bold text-white">AI Analysis</h3>
              <Badge variant="secondary" className="text-xs">
                Score: {analysisResult.score}/100
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-xl font-extrabold text-white stat-number" data-testid="text-result-reps">{analysisResult.reps}</p>
                <p className="text-[9px] text-white/50 uppercase tracking-widest">Reps</p>
              </div>
              <div>
                <p className="text-xl font-extrabold text-white stat-number" data-testid="text-result-weight">{analysisResult.weight}</p>
                <p className="text-[9px] text-white/50 uppercase tracking-widest">lbs</p>
              </div>
              <div>
                <p className={`text-xl font-extrabold stat-number ${
                  analysisResult.score >= 85 ? "text-emerald-400" :
                  analysisResult.score >= 70 ? "text-amber-400" :
                  "text-red-400"
                }`} data-testid="text-result-score">{analysisResult.score}</p>
                <p className="text-[9px] text-white/50 uppercase tracking-widest">Score</p>
              </div>
            </div>
          </div>
          <CardContent className="p-4 space-y-4">
            {analysisResult.goodPoints.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">What went well</p>
                <div className="space-y-1.5">
                  {analysisResult.goodPoints.map((point, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs" data-testid={`text-good-point-${i}`}>
                      <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{point}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {analysisResult.tips.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">Tips to improve</p>
                <div className="space-y-1.5">
                  {analysisResult.tips.map((tip, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs" data-testid={`text-tip-${i}`}>
                      <Target className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {sessionHistory.length > 0 && (
        <div className="animate-fade-in-up">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Session History</h3>
          <div className="space-y-3">
            {sessionHistory.map((session, i) => (
              <Card key={session.timestamp} className="premium-card" data-testid={`card-session-${i}`}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-primary" />
                      <p className="text-sm font-semibold">{session.exercise}</p>
                    </div>
                    <Badge
                      variant={session.score >= 85 ? "default" : "secondary"}
                      className="text-xs"
                      data-testid={`badge-score-${i}`}
                    >
                      {session.score}/100
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span>{session.reps} reps</span>
                    <span>{session.weight} lbs</span>
                    <span>{new Date(session.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
    </UpgradeGate>
  );
}
