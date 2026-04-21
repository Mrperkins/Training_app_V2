import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Zap, ArrowLeft, Sparkles, Timer, CheckCircle2, Loader2, Activity, Heart, Flame } from "lucide-react";
import type { MicroSession } from "@shared/schema";

type Intent = "mobility" | "strength" | "cardio";
type Equip = "bodyweight" | "dumbbells" | "bands" | "kettlebell" | "bench";

interface MicroPlan {
  name: string;
  summary: string;
  exercises: Array<{
    name: string;
    sets: number;
    reps: string;
    restSeconds: number;
    notes?: string;
  }>;
}

const DURATIONS = [10, 15, 20] as const;
const INTENTS: { value: Intent; label: string; icon: typeof Activity }[] = [
  { value: "mobility", label: "Mobility", icon: Activity },
  { value: "strength", label: "Strength", icon: Flame },
  { value: "cardio", label: "Cardio", icon: Heart },
];
const EQUIP_LABELS: Record<Equip, string> = {
  bodyweight: "Bodyweight",
  dumbbells: "Dumbbells",
  bands: "Bands",
  kettlebell: "Kettlebell",
  bench: "Bench",
};

export default function MicroSessionPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [duration, setDuration] = useState<10 | 15 | 20>(15);
  const [intent, setIntent] = useState<Intent>("strength");
  const [equipment, setEquipment] = useState<Equip[]>(["bodyweight"]);
  const [session, setSession] = useState<MicroSession | null>(null);
  const [plan, setPlan] = useState<MicroPlan | null>(null);
  const [completed, setCompleted] = useState<Record<number, boolean>>({});
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/workouts/micro-session", {
        durationMinutes: duration,
        intent,
        equipment,
      });
      return res.json() as Promise<{ session: MicroSession; plan: MicroPlan }>;
    },
    onSuccess: (data) => {
      setSession(data.session);
      setPlan(data.plan);
      setStartedAt(Date.now());
      setCompleted({});
    },
    onError: () => toast({ title: "Generation failed", description: "Try again in a moment.", variant: "destructive" }),
  });

  const completeMutation = useMutation({
    mutationFn: async () => {
      if (!session || !startedAt) throw new Error("No session");
      const durationSeconds = Math.round((Date.now() - startedAt) / 1000);
      const res = await apiRequest("POST", `/api/workouts/micro-session/${session.id}/complete`, {
        durationSeconds,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/me/nsvs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/adherence"] });
      queryClient.invalidateQueries({ queryKey: ["/api/workout-history"] });
      toast({ title: "Session logged", description: "Nice work — that counts toward your streak." });
      setLocation("/");
    },
    onError: () => toast({ title: "Save failed", variant: "destructive" }),
  });

  const allDone = plan && plan.exercises.every((_, i) => completed[i]);

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="px-4 pt-4 flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/")} data-testid="button-back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-lg font-black uppercase tracking-tight" data-testid="text-page-title">Micro Session</h1>
        <Badge className="ml-auto bg-amber-500/15 text-amber-400 border-0 text-[10px] font-bold uppercase tracking-wider">
          <Zap className="h-3 w-3 mr-1" />AI
        </Badge>
      </div>

      {!plan ? (
        <div className="px-4 pt-4 space-y-4">
          <Card data-testid="card-config">
            <CardContent className="p-4 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Duration</p>
                <ToggleGroup
                  type="single"
                  value={String(duration)}
                  onValueChange={(v) => v && setDuration(parseInt(v, 10) as 10 | 15 | 20)}
                  className="grid grid-cols-3 gap-2"
                >
                  {DURATIONS.map(d => (
                    <ToggleGroupItem
                      key={d}
                      value={String(d)}
                      className="flex-col h-auto py-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      data-testid={`button-duration-${d}`}
                    >
                      <span className="text-lg font-black">{d}</span>
                      <span className="text-[9px] uppercase tracking-wider">min</span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Intent</p>
                <ToggleGroup
                  type="single"
                  value={intent}
                  onValueChange={(v) => v && setIntent(v as Intent)}
                  className="grid grid-cols-3 gap-2"
                >
                  {INTENTS.map(({ value, label, icon: Icon }) => (
                    <ToggleGroupItem
                      key={value}
                      value={value}
                      className="flex-col h-auto py-3 gap-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      data-testid={`button-intent-${value}`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-xs font-semibold">{label}</span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Equipment</p>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(EQUIP_LABELS) as Equip[]).map(e => {
                    const on = equipment.includes(e);
                    return (
                      <button
                        key={e}
                        type="button"
                        onClick={() => setEquipment(prev => on ? prev.filter(x => x !== e) : [...prev, e])}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold border ${on ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border/40 text-muted-foreground"}`}
                        data-testid={`button-equipment-${e}`}
                      >
                        {EQUIP_LABELS[e]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          <Button
            className="w-full h-12 font-black uppercase tracking-wider"
            disabled={equipment.length === 0 || generateMutation.isPending}
            onClick={() => generateMutation.mutate()}
            data-testid="button-generate"
          >
            {generateMutation.isPending ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Building…</>
            ) : (
              <><Sparkles className="h-4 w-4 mr-2" /> Generate Session</>
            )}
          </Button>
        </div>
      ) : (
        <div className="px-4 pt-4 space-y-4">
          <Card className="border-primary/30 bg-gradient-to-br from-primary/10 to-transparent" data-testid="card-plan-header">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-black tracking-tight" data-testid="text-plan-name">{plan.name}</h2>
                  <p className="text-xs text-muted-foreground mt-1">{plan.summary}</p>
                </div>
                <Badge className="text-[10px] bg-primary/20 text-primary border-0 font-bold shrink-0">
                  <Timer className="h-3 w-3 mr-1" />{duration}m
                </Badge>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {plan.exercises.map((ex, i) => (
              <Card
                key={i}
                className={completed[i] ? "border-primary/40 bg-primary/5" : ""}
                data-testid={`card-micro-exercise-${i}`}
              >
                <CardContent className="p-3 flex items-start gap-3">
                  <Checkbox
                    checked={!!completed[i]}
                    onCheckedChange={(v) => setCompleted(prev => ({ ...prev, [i]: !!v }))}
                    className="mt-1"
                    data-testid={`checkbox-micro-${i}`}
                  />
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-bold ${completed[i] ? "line-through text-muted-foreground" : ""}`} data-testid={`text-micro-name-${i}`}>
                      {ex.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {ex.sets} × {ex.reps} · rest {ex.restSeconds}s
                    </p>
                    {ex.notes && <p className="text-[11px] text-muted-foreground italic mt-1">{ex.notes}</p>}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Button
            className="w-full h-12 font-black uppercase tracking-wider"
            disabled={!allDone || completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
            data-testid="button-finish"
          >
            {completeMutation.isPending ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving…</>
            ) : (
              <><CheckCircle2 className="h-4 w-4 mr-2" /> Finish Session</>
            )}
          </Button>

          <Button
            variant="ghost"
            className="w-full text-xs text-muted-foreground"
            onClick={() => { setPlan(null); setSession(null); setCompleted({}); setStartedAt(null); }}
            data-testid="button-regenerate"
          >
            Regenerate
          </Button>
        </div>
      )}
    </div>
  );
}
