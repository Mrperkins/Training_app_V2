import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Trophy, Target, Flame, Star, Crown, Medal, Zap, Shield, Award, Check } from "lucide-react";

interface Challenge {
  id: string;
  name: string;
  description: string;
  type: "weekly" | "monthly" | "streak" | "skill";
  target: number;
  current: number;
  joined: boolean;
  completed: boolean;
  completedAt?: string;
  icon: string;
}

interface AdherenceData {
  completionRate: number;
  exerciseCompletionRate: number;
  currentStreak: number;
  longestStreak: number;
  effortScore: number;
  totalWorkouts: number;
  totalSets: number;
  totalVolume: number;
  badges: { id: string; name: string; description: string; unlocked: boolean; icon: string }[];
}

const STORAGE_KEY = "liftiq_challenges";

const iconMap: Record<string, typeof Trophy> = {
  Trophy,
  Target,
  Flame,
  Star,
  Crown,
  Medal,
  Zap,
  Shield,
  Award,
  Check,
};

const DEFAULT_CHALLENGES: Challenge[] = [
  {
    id: "iron-warrior",
    name: "Iron Warrior",
    description: "Complete 4 workouts this week",
    type: "weekly",
    target: 4,
    current: 0,
    joined: false,
    completed: false,
    icon: "Shield",
  },
  {
    id: "volume-king",
    name: "Volume King",
    description: "Log 50,000 lbs total volume this week",
    type: "weekly",
    target: 50000,
    current: 0,
    joined: false,
    completed: false,
    icon: "Crown",
  },
  {
    id: "consistency-crown",
    name: "Consistency Crown",
    description: "Work out 16+ days this month",
    type: "monthly",
    target: 16,
    current: 0,
    joined: false,
    completed: false,
    icon: "Medal",
  },
  {
    id: "pr-hunter",
    name: "PR Hunter",
    description: "Hit 3 personal records this month",
    type: "monthly",
    target: 3,
    current: 0,
    joined: false,
    completed: false,
    icon: "Target",
  },
  {
    id: "unstoppable",
    name: "Unstoppable",
    description: "Maintain a 14-day workout streak",
    type: "streak",
    target: 14,
    current: 0,
    joined: false,
    completed: false,
    icon: "Flame",
  },
  {
    id: "form-master",
    name: "Form Master",
    description: "Get 8+ form score on 10 exercises via AI coach",
    type: "skill",
    target: 10,
    current: 0,
    joined: false,
    completed: false,
    icon: "Star",
  },
];

function loadChallenges(): Challenge[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed: Challenge[] = JSON.parse(stored);
      const existingIds = new Set(parsed.map((c) => c.id));
      const merged = [...parsed];
      for (const def of DEFAULT_CHALLENGES) {
        if (!existingIds.has(def.id)) {
          merged.push(def);
        }
      }
      return merged;
    }
  } catch {}
  return DEFAULT_CHALLENGES.map((c) => ({ ...c }));
}

function saveChallenges(challenges: Challenge[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(challenges));
}

function getTypeLabel(type: Challenge["type"]): string {
  switch (type) {
    case "weekly": return "Weekly";
    case "monthly": return "Monthly";
    case "streak": return "Streak";
    case "skill": return "Skill";
  }
}

function getTypeBadgeVariant(type: Challenge["type"]): "default" | "secondary" | "outline" {
  switch (type) {
    case "weekly": return "default";
    case "monthly": return "secondary";
    case "streak": return "outline";
    case "skill": return "outline";
  }
}

function getDaysRemaining(type: Challenge["type"]): number {
  const now = new Date();
  if (type === "weekly") {
    const dayOfWeek = now.getDay();
    return 7 - dayOfWeek;
  }
  if (type === "monthly") {
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return lastDay - now.getDate();
  }
  return 0;
}

function formatCompletedDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function ChallengeIcon({ iconName, className }: { iconName: string; className?: string }) {
  const Icon = iconMap[iconName] || Trophy;
  return <Icon className={className} />;
}

export default function Challenges() {
  const { toast } = useToast();
  const [challenges, setChallenges] = useState<Challenge[]>(loadChallenges);

  const { data: adherenceData, isLoading } = useQuery<AdherenceData>({
    queryKey: ["/api/adherence"],
  });

  const updateChallengesFromStats = useCallback((data: AdherenceData) => {
    setChallenges((prev) => {
      let changed = false;
      const updated = prev.map((c) => {
        if (!c.joined || c.completed) return c;
        let newCurrent = c.current;

        switch (c.id) {
          case "iron-warrior":
            newCurrent = Math.min(data.totalWorkouts, c.target);
            break;
          case "volume-king":
            newCurrent = Math.min(data.totalVolume, c.target);
            break;
          case "consistency-crown":
            newCurrent = Math.min(data.totalWorkouts, c.target);
            break;
          case "unstoppable":
            newCurrent = Math.min(data.currentStreak, c.target);
            break;
        }

        if (newCurrent !== c.current) {
          changed = true;
          const isNowComplete = newCurrent >= c.target;
          return {
            ...c,
            current: newCurrent,
            completed: isNowComplete,
            completedAt: isNowComplete ? new Date().toISOString() : c.completedAt,
          };
        }
        return c;
      });
      if (changed) {
        saveChallenges(updated);
      }
      return changed ? updated : prev;
    });
  }, []);

  useEffect(() => {
    if (adherenceData) {
      updateChallengesFromStats(adherenceData);
    }
  }, [adherenceData, updateChallengesFromStats]);

  useEffect(() => {
    saveChallenges(challenges);
  }, [challenges]);

  const joinChallenge = (id: string) => {
    setChallenges((prev) => {
      const updated = prev.map((c) =>
        c.id === id ? { ...c, joined: true } : c
      );
      saveChallenges(updated);
      return updated;
    });
    const challenge = challenges.find((c) => c.id === id);
    toast({ title: `Joined "${challenge?.name}" challenge!` });
  };

  const activeChallenges = challenges.filter((c) => c.joined && !c.completed);
  const availableChallenges = challenges.filter((c) => !c.joined && !c.completed);
  const completedChallenges = challenges.filter((c) => c.completed);

  if (isLoading) {
    return (
      <div className="max-w-lg mx-auto p-4 space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div
        className="relative overflow-hidden p-5 m-4 rounded-md"
        style={{
          background: "linear-gradient(135deg, hsl(var(--primary)) 0%, hsl(var(--primary) / 0.6) 50%, hsl(var(--primary) / 0.3) 100%)",
        }}
        data-testid="section-challenges-hero"
      >
        <div className="absolute inset-0 bg-black/40" />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2">
            <Trophy className="h-5 w-5 text-white" />
            <h1 className="text-2xl font-bold tracking-tight text-white" data-testid="text-challenges-title">
              Challenges
            </h1>
          </div>
          <p className="text-sm text-white/70" data-testid="text-challenges-subtitle">
            Push your limits and earn badges
          </p>
          <div className="flex items-center gap-4 mt-3">
            <div>
              <p className="text-3xl font-black text-white tabular-nums" data-testid="text-active-count">
                {activeChallenges.length}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-white/60 font-medium">Active</p>
            </div>
            <div className="w-px h-10 bg-white/20" />
            <div>
              <p className="text-3xl font-black text-white tabular-nums" data-testid="text-completed-count">
                {completedChallenges.length}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-white/60 font-medium">Completed</p>
            </div>
            <div className="w-px h-10 bg-white/20" />
            <div>
              <p className="text-3xl font-black text-white tabular-nums" data-testid="text-available-count">
                {availableChallenges.length}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-white/60 font-medium">Available</p>
            </div>
          </div>
        </div>
      </div>

      {activeChallenges.length > 0 && (
        <div className="px-4 pb-6">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-active-challenges-label">
            Active Challenges
          </h2>
          <div className="space-y-3">
            {activeChallenges.map((challenge) => {
              const progress = Math.min((challenge.current / challenge.target) * 100, 100);
              const daysLeft = getDaysRemaining(challenge.type);
              const Icon = iconMap[challenge.icon] || Trophy;

              return (
                <Card key={challenge.id} data-testid={`card-challenge-active-${challenge.id}`}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          background: "linear-gradient(135deg, hsl(var(--primary) / 0.2), hsl(var(--primary) / 0.1))",
                        }}
                      >
                        <Icon className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="text-sm font-bold" data-testid={`text-challenge-name-${challenge.id}`}>
                            {challenge.name}
                          </span>
                          <Badge variant={getTypeBadgeVariant(challenge.type)} data-testid={`badge-challenge-type-${challenge.id}`}>
                            {getTypeLabel(challenge.type)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mb-3" data-testid={`text-challenge-desc-${challenge.id}`}>
                          {challenge.description}
                        </p>
                        <Progress value={progress} className="h-2 mb-2" data-testid={`progress-challenge-${challenge.id}`} />
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs text-muted-foreground tabular-nums" data-testid={`text-challenge-progress-${challenge.id}`}>
                            {challenge.target >= 1000
                              ? `${challenge.current.toLocaleString()} / ${challenge.target.toLocaleString()}`
                              : `${challenge.current} / ${challenge.target}`}
                          </span>
                          {(challenge.type === "weekly" || challenge.type === "monthly") && (
                            <span className="text-xs text-muted-foreground" data-testid={`text-challenge-days-${challenge.id}`}>
                              {daysLeft} day{daysLeft !== 1 ? "s" : ""} left
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {availableChallenges.length > 0 && (
        <div className="px-4 pb-6">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-available-challenges-label">
            Available Challenges
          </h2>
          <div className="space-y-3">
            {availableChallenges.map((challenge) => {
              const Icon = iconMap[challenge.icon] || Trophy;

              return (
                <Card key={challenge.id} data-testid={`card-challenge-available-${challenge.id}`}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          background: "linear-gradient(135deg, hsl(var(--muted)), hsl(var(--muted) / 0.5))",
                        }}
                      >
                        <Icon className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-0.5">
                          <span className="text-sm font-bold" data-testid={`text-challenge-name-${challenge.id}`}>
                            {challenge.name}
                          </span>
                          <Badge variant={getTypeBadgeVariant(challenge.type)} data-testid={`badge-challenge-type-${challenge.id}`}>
                            {getTypeLabel(challenge.type)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground" data-testid={`text-challenge-desc-${challenge.id}`}>
                          {challenge.description}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => joinChallenge(challenge.id)}
                        data-testid={`button-join-challenge-${challenge.id}`}
                      >
                        Join
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {completedChallenges.length > 0 && (
        <div className="px-4 pb-6">
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" data-testid="text-completed-challenges-label">
            Completed Challenges & Badges
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4">
            {completedChallenges.map((challenge) => (
              <Card
                key={challenge.id}
                className="shrink-0 w-32 border-primary/30"
                data-testid={`card-challenge-completed-${challenge.id}`}
              >
                <CardContent className="p-3 flex flex-col items-center text-center gap-2">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center"
                    style={{
                      background: "linear-gradient(135deg, hsl(var(--primary) / 0.3), hsl(var(--primary) / 0.1))",
                    }}
                  >
                    <ChallengeIcon iconName={challenge.icon} className="h-6 w-6 text-primary" />
                  </div>
                  <div className="flex items-center gap-1">
                    <Check className="h-3 w-3 text-green-500" />
                  </div>
                  <p className="text-[11px] font-bold leading-tight" data-testid={`text-completed-name-${challenge.id}`}>
                    {challenge.name}
                  </p>
                  {challenge.completedAt && (
                    <p className="text-[9px] text-muted-foreground" data-testid={`text-completed-date-${challenge.id}`}>
                      {formatCompletedDate(challenge.completedAt)}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {activeChallenges.length === 0 && availableChallenges.length === 0 && completedChallenges.length === 0 && (
        <div className="px-4 py-12 text-center">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
            <Trophy className="h-8 w-8 text-primary" />
          </div>
          <p className="text-muted-foreground text-sm" data-testid="text-empty-challenges">
            No challenges available right now. Check back soon!
          </p>
        </div>
      )}
    </div>
  );
}
