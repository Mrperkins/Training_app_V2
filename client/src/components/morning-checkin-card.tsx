import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Sun, Moon, Battery, Activity, AlertCircle, CheckCircle2, ChevronRight, Sparkles,
} from "lucide-react";
import {
  PATHWAYS,
  ADAPTED_SESSION_LABELS,
  type PathwayKey,
  type AdaptedSessionType,
} from "@shared/pathways";

interface CheckInToday {
  id: number;
  sleepHours: number | null;
  energy: number | null;
  sorenessLevel: number | null;
  painLocation: string | null;
  adaptedSessionType: AdaptedSessionType | null;
  adaptationReason: string | null;
  recordedAt: string | null;
}

interface UserProfile {
  pathway?: PathwayKey | null;
}

const SLIDER_OPTIONS = [1, 2, 3, 4, 5];

export function MorningCheckInCard() {
  const { toast } = useToast();
  const { data: profile } = useQuery<UserProfile | null>({ queryKey: ["/api/profile"] });
  const { data: today, isLoading } = useQuery<CheckInToday | null>({
    queryKey: ["/api/check-in/today"],
  });

  const pathway = profile?.pathway || null;
  const pathwayDef = pathway ? PATHWAYS[pathway] : null;

  const [sleepHours, setSleepHours] = useState("");
  const [energy, setEnergy] = useState<number | null>(null);
  const [sorenessLevel, setSorenessLevel] = useState<number | null>(null);
  const [hasPain, setHasPain] = useState(false);
  const [painLocation, setPainLocation] = useState("");

  const adaptMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/check-in/adapt", {
        sleepHours: sleepHours ? parseFloat(sleepHours) : null,
        energy,
        sorenessLevel,
        painLocation: hasPain ? painLocation || "Unspecified" : null,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/check-in/today"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery-status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/daily-check-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/adherence"] });
      toast({
        title: "Check-in saved",
        description: ADAPTED_SESSION_LABELS[data.adaptation.adaptedSessionType as AdaptedSessionType] || "Session adapted.",
      });
    },
    onError: (e: Error) => toast({ title: "Could not save check-in", description: e.message, variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <div className="px-4 pt-3">
        <Skeleton className="h-40 w-full rounded-md" data-testid="skeleton-morning-checkin" />
      </div>
    );
  }

  // Already checked in today — render the resulting adaptation banner
  if (today) {
    return <TodayAdaptationBanner today={today} pathway={pathway} />;
  }

  const canSubmit = sleepHours.length > 0 && energy != null && sorenessLevel != null && (!hasPain || painLocation.trim().length > 0);

  return (
    <div className="px-4 pt-3 animate-fade-in-up" data-testid="card-morning-checkin">
      <Card className="border-primary/30 bg-gradient-to-br from-primary/[0.04] to-background">
        <CardContent className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-bold uppercase tracking-widest" data-testid="text-checkin-title">Morning Check-In</h3>
            </div>
            {pathwayDef && (
              <Badge
                variant="outline"
                className="text-[10px] font-bold uppercase tracking-wider border-0"
                style={{ backgroundColor: `${pathwayDef.color}1F`, color: pathwayDef.color }}
                data-testid={`badge-pathway-${pathway}`}
              >
                {pathwayDef.label}
              </Badge>
            )}
          </div>

          <p className="text-xs text-muted-foreground -mt-2">
            One minute. We'll adapt today's session to how you actually feel.
          </p>

          <div className="space-y-2">
            <Label htmlFor="sleep" className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Moon className="h-3 w-3" /> Sleep last night
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="sleep"
                type="number"
                step="0.5"
                inputMode="decimal"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                placeholder="7.5"
                className="w-24 tabular-nums"
                data-testid="input-checkin-sleep"
              />
              <span className="text-xs text-muted-foreground">hours</span>
            </div>
          </div>

          <ScaleField
            label="Energy"
            icon={<Battery className="h-3 w-3" />}
            value={energy}
            onChange={setEnergy}
            lowLabel="Drained"
            highLabel="Charged"
            testIdPrefix="energy"
          />

          <ScaleField
            label="Soreness"
            icon={<Activity className="h-3 w-3" />}
            value={sorenessLevel}
            onChange={setSorenessLevel}
            lowLabel="None"
            highLabel="Severe"
            testIdPrefix="soreness"
          />

          <div className="space-y-2">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <AlertCircle className="h-3 w-3" /> Any pain today?
            </Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={hasPain === false ? "default" : "outline"}
                size="sm"
                onClick={() => { setHasPain(false); setPainLocation(""); }}
                data-testid="button-checkin-pain-no"
              >
                No
              </Button>
              <Button
                type="button"
                variant={hasPain === true ? "default" : "outline"}
                size="sm"
                onClick={() => setHasPain(true)}
                data-testid="button-checkin-pain-yes"
              >
                Yes
              </Button>
            </div>
            {hasPain && (
              <Input
                value={painLocation}
                onChange={(e) => setPainLocation(e.target.value)}
                placeholder="Where? e.g. left knee, lower back"
                className="text-sm"
                data-testid="input-checkin-pain-location"
              />
            )}
          </div>

          <Button
            className="w-full"
            disabled={!canSubmit || adaptMutation.isPending}
            onClick={() => adaptMutation.mutate()}
            data-testid="button-checkin-submit"
          >
            {adaptMutation.isPending ? "Adapting…" : "Adapt today's session"}
            <Sparkles className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function ScaleField({
  label, icon, value, onChange, lowLabel, highLabel, testIdPrefix,
}: {
  label: string;
  icon: React.ReactNode;
  value: number | null;
  onChange: (v: number) => void;
  lowLabel: string;
  highLabel: string;
  testIdPrefix: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
        {icon} {label}
      </Label>
      <div className="grid grid-cols-5 gap-1.5">
        {SLIDER_OPTIONS.map((n) => (
          <Button
            key={n}
            type="button"
            variant={value === n ? "default" : "outline"}
            size="sm"
            className="h-9 px-0 tabular-nums font-bold"
            onClick={() => onChange(n)}
            data-testid={`button-${testIdPrefix}-${n}`}
          >
            {n}
          </Button>
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground px-0.5">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

function TodayAdaptationBanner({ today, pathway }: { today: CheckInToday; pathway: PathwayKey | null }) {
  const adapt = today.adaptedSessionType ?? "proceed";
  const isProceed = adapt === "proceed";
  const pathwayDef = pathway ? PATHWAYS[pathway] : null;
  return (
    <div className="px-4 pt-3" data-testid="banner-today-adaptation">
      <Card className={isProceed ? "border-primary/40 bg-primary/[0.05]" : "border-amber-500/40 bg-amber-500/[0.05]"}>
        <CardContent className="p-3.5">
          <div className="flex items-start gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isProceed ? "bg-primary/15" : "bg-amber-500/15"}`}>
              {isProceed ? <CheckCircle2 className="h-4.5 w-4.5 text-primary" /> : <Sparkles className="h-4.5 w-4.5 text-amber-500" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xs font-bold uppercase tracking-widest" data-testid="text-adaptation-status">
                  {ADAPTED_SESSION_LABELS[adapt]}
                </p>
                {pathwayDef && (
                  <Badge
                    variant="outline"
                    className="text-[9px] font-bold uppercase tracking-wider border-0"
                    style={{ backgroundColor: `${pathwayDef.color}1F`, color: pathwayDef.color }}
                  >
                    {pathwayDef.label}
                  </Badge>
                )}
              </div>
              {today.adaptationReason && (
                <p className="text-[11px] text-muted-foreground mt-1 leading-snug" data-testid="text-adaptation-reason">
                  {today.adaptationReason}
                </p>
              )}
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mt-2" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
