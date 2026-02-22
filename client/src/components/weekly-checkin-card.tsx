import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSubscription } from "@/hooks/use-subscription";
import { useLocation } from "wouter";
import { Video, Lock, Clock, Zap, ChevronRight } from "lucide-react";

function CountdownTimer({ targetDate }: { targetDate: string }) {
  const [timeLeft, setTimeLeft] = useState("");

  useEffect(() => {
    function update() {
      const now = new Date().getTime();
      const target = new Date(targetDate).getTime();
      const diff = target - now;

      if (diff <= 0) {
        setTimeLeft("Available now!");
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

      if (days > 0) {
        setTimeLeft(`${days}d ${hours}h ${minutes}m`);
      } else if (hours > 0) {
        setTimeLeft(`${hours}h ${minutes}m`);
      } else {
        setTimeLeft(`${minutes}m`);
      }
    }

    update();
    const interval = setInterval(update, 60000);
    return () => clearInterval(interval);
  }, [targetDate]);

  return <span className="font-mono text-lg font-bold">{timeLeft}</span>;
}

export function WeeklyCheckinCard() {
  const { data: subscription, isLoading } = useSubscription();
  const [, navigate] = useLocation();

  if (isLoading) return null;
  if (!subscription) return null;

  const { tier, canUseFormCheck, nextCheckAvailable } = subscription;

  if (tier !== "elite") {
    return (
      <Card className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border-purple-500/20 overflow-hidden" data-testid="card-checkin-upgrade">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center shrink-0">
              <Lock className="h-5 w-5 text-purple-500" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="font-bold text-sm">Weekly AI Form Check-In</h3>
                <Badge variant="secondary" className="text-[10px]">Elite</Badge>
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                Submit your heaviest lift for a comprehensive biomechanical breakdown by your AI Coach.
              </p>
              <Button size="sm" variant="outline" className="border-purple-500/30 text-purple-600 dark:text-purple-400" onClick={() => navigate("/pricing")} data-testid="button-upgrade-checkin">
                Upgrade to Elite
                <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (canUseFormCheck) {
    return (
      <Card className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border-green-500/20 overflow-hidden" data-testid="card-checkin-available">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center shrink-0 relative">
              <Video className="h-5 w-5 text-green-500" />
              <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full border-2 border-background" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="font-bold text-sm">Weekly Form Check-In</h3>
                <Badge className="bg-green-500/20 text-green-600 dark:text-green-400 border-0 text-[10px]">Ready</Badge>
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                Your AI Coach is ready! Submit your heaviest lift of the week for a comprehensive form analysis.
              </p>
              <Button size="sm" className="gradient-primary text-primary-foreground" onClick={() => navigate("/video-coach")} data-testid="button-use-checkin">
                <Zap className="h-3.5 w-3.5 mr-1" />
                Start Form Check-In
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 border-blue-500/20 overflow-hidden" data-testid="card-checkin-countdown">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5 text-blue-500" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-bold text-sm">Next Form Check-In</h3>
              <Badge variant="secondary" className="text-[10px]">Cooldown</Badge>
            </div>
            <p className="text-xs text-muted-foreground mb-2">
              Your AI Coach is reviewing your progress. Next check-in available in:
            </p>
            {nextCheckAvailable && (
              <div className="flex items-center gap-2">
                <CountdownTimer targetDate={nextCheckAvailable} />
                <span className="text-xs text-muted-foreground">
                  ({new Date(nextCheckAvailable).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })})
                </span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
