/**
 * client/src/pages/challenges.tsx
 *
 * Page: Challenges. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch as UiSwitch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Trophy, Target, Flame, Star, Crown, Medal, Zap, Shield, Award, Check,
  Users, UserPlus, Link2, Hand, MoreHorizontal, X, Copy, Lock,
} from "lucide-react";
import { asDate } from "@/lib/dates";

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

const STORAGE_KEY = "volt_challenges";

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
  const d = asDate(dateStr);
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
      <Tabs defaultValue="solo" className="w-full">
        <div className="px-4 pt-4">
          <TabsList className="grid grid-cols-3 w-full" data-testid="tabs-challenges">
            <TabsTrigger value="solo" data-testid="tab-solo">Solo</TabsTrigger>
            <TabsTrigger value="friends" data-testid="tab-friends">Friends</TabsTrigger>
            <TabsTrigger value="feed" data-testid="tab-feed">Feed</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="solo">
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
        </TabsContent>
        <TabsContent value="friends" className="px-4 pt-4">
          <FriendsTab />
        </TabsContent>
        <TabsContent value="feed" className="px-4 pt-4">
          <FeedTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Task #399 — Friends, leaderboards, streak challenges, feed.
// ────────────────────────────────────────────────────────────────────────────

type FriendCard = {
  id: string;
  name: string;
  username: string | null;
  avatar: string | null;
  weeklyVolume: number | null;
  weeklySessions: number | null;
  currentStreak: number | null;
  lastWorkoutAt: string | null;
  hidden: boolean;
};

type FriendRequest = { id: number; from: { id: string; name: string; username: string | null; avatar: string | null }; createdAt: string };

type LeaderboardRow = {
  id: string; name: string; username: string | null; avatar: string | null;
  hidden: boolean; volume: number; sessions: number; recovery: number | null;
};

type LeaderboardResp = {
  weekStart: string;
  volume: LeaderboardRow[];
  sessions: LeaderboardRow[];
  recovery: LeaderboardRow[];
};

type GroupRow = { id: number; name: string; owner_user_id: string; member_count: number; created_at: string };

type SocialChallengeRow = {
  id: number; groupId: number | null; createdByUserId: string; name: string;
  type: "streak" | "volume" | "sessions" | "recovery"; target: number;
  startsAt: string; endsAt: string;
  progress: { id: string; name: string; avatar: string | null; value: number }[];
  completed: boolean; winner: { id: string; name: string } | null;
  youJoined: boolean;
};

type FeedItem = {
  id: number; userId: string; type: string; payload: Record<string, any>;
  createdAt: string;
  author: { id: string; name: string; username: string | null; avatar: string | null };
  reactionCount: number; youReacted: boolean;
};

function initials(name: string): string {
  return name.split(/\s+/).map(s => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
}

function FriendsTab() {
  const { toast } = useToast();
  const [usernameInput, setUsernameInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [showPrivacyDialog, setShowPrivacyDialog] = useState(false);
  const [showChallengeDialog, setShowChallengeDialog] = useState(false);
  const [groupId, setGroupId] = useState<string>("all");

  const { data: me } = useQuery<{ username: string | null; hideStats: boolean }>({ queryKey: ["/api/social/me"] });
  const { data: friends, isLoading: friendsLoading } = useQuery<FriendCard[]>({ queryKey: ["/api/social/friends"] });
  const { data: requests } = useQuery<FriendRequest[]>({ queryKey: ["/api/social/requests"] });
  const { data: groups } = useQuery<GroupRow[]>({ queryKey: ["/api/social/groups"] });
  const lbKey = useMemo(() =>
    groupId === "all" ? ["/api/social/leaderboards"] : ["/api/social/leaderboards", { groupId: Number(groupId) }],
    [groupId]);
  const { data: leaderboards } = useQuery<LeaderboardResp>({
    queryKey: lbKey,
    queryFn: async () => {
      const url = groupId === "all" ? "/api/social/leaderboards" : `/api/social/leaderboards?groupId=${groupId}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });
  const { data: socialChallenges } = useQuery<SocialChallengeRow[]>({ queryKey: ["/api/social/challenges"] });

  const sendRequest = useMutation({
    mutationFn: async (body: { username?: string; email?: string }) => apiRequest("POST", "/api/social/requests", body),
    onSuccess: async (res: any) => {
      const j = await res.json().catch(() => ({}));
      toast({ title: j?.status === "accepted" ? "Friend added!" : "Request sent" });
      setUsernameInput("");
      setEmailInput("");
      queryClient.invalidateQueries({ queryKey: ["/api/social/friends"] });
      queryClient.invalidateQueries({ queryKey: ["/api/social/requests"] });
    },
    onError: (e: any) => toast({ title: "Couldn't send request", description: e.message, variant: "destructive" }),
  });

  const acceptReq = useMutation({
    mutationFn: async (id: number) => apiRequest("POST", `/api/social/requests/${id}/accept`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/social/requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/social/friends"] });
    },
  });
  const declineReq = useMutation({
    mutationFn: async (id: number) => apiRequest("POST", `/api/social/requests/${id}/decline`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/social/requests"] }),
  });

  const removeFriend = useMutation({
    mutationFn: async (uid: string) => apiRequest("DELETE", `/api/social/friends/${uid}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/social/friends"] }),
  });
  const blockUser = useMutation({
    mutationFn: async (uid: string) => apiRequest("POST", `/api/social/block/${uid}`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/social/friends"] });
      toast({ title: "User blocked" });
    },
  });

  const createInvite = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/social/invites", {}),
    onSuccess: async (res: any) => {
      const j = await res.json();
      try { await navigator.clipboard.writeText(j.url); } catch {}
      toast({ title: "Invite link copied", description: j.url });
      setShowInviteDialog(false);
    },
  });

  return (
    <div className="space-y-6 pb-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-bold" data-testid="text-friends-heading">Friends</h2>
        </div>
        <div className="flex items-center gap-1">
          <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline" data-testid="button-invite-link"><Link2 className="h-4 w-4 mr-1" />Invite</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Invite a friend</DialogTitle></DialogHeader>
              <p className="text-sm text-muted-foreground">Generate a private link valid for 14 days.</p>
              <DialogFooter>
                <Button onClick={() => createInvite.mutate()} disabled={createInvite.isPending} data-testid="button-create-invite">
                  <Copy className="h-4 w-4 mr-2" />Copy invite link
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button aria-label="Privacy settings" size="icon" variant="ghost" onClick={() => setShowPrivacyDialog(true)} data-testid="button-open-privacy">
            <Lock className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <PrivacyDialog open={showPrivacyDialog} onOpenChange={setShowPrivacyDialog} me={me} />

      {/* Add by username or email */}
      <Card>
        <CardContent className="p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Input
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="Add by username"
              data-testid="input-add-username"
            />
            <Button
              size="sm"
              onClick={() => usernameInput.trim() && sendRequest.mutate({ username: usernameInput.trim() })}
              disabled={sendRequest.isPending || !usernameInput.trim()}
              data-testid="button-send-request"
            >
              <UserPlus className="h-4 w-4 mr-1" />Send
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="Add by email"
              type="email"
              data-testid="input-add-email"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => emailInput.trim() && sendRequest.mutate({ email: emailInput.trim() })}
              disabled={sendRequest.isPending || !emailInput.trim()}
              data-testid="button-send-request-email"
            >
              <UserPlus className="h-4 w-4 mr-1" />Send
            </Button>
          </div>
        </CardContent>
      </Card>

      {!me?.username && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground mb-2">Pick a username so friends can find you.</p>
            <Button size="sm" variant="outline" onClick={() => setShowPrivacyDialog(true)} data-testid="button-set-username">
              Set username
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Pending requests */}
      {requests && requests.length > 0 && (
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider mb-2">Requests</h3>
          <div className="space-y-2">
            {requests.map(r => (
              <Card key={r.id} data-testid={`card-friend-request-${r.id}`}>
                <CardContent className="p-3 flex items-center gap-3">
                  <Avatar className="h-9 w-9">
                    {r.from.avatar && <AvatarImage src={r.from.avatar} />}
                    <AvatarFallback>{initials(r.from.name)}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" data-testid={`text-request-name-${r.id}`}>{r.from.name}</p>
                    {r.from.username && <p className="text-xs text-muted-foreground truncate">@{r.from.username}</p>}
                  </div>
                  <Button size="sm" onClick={() => acceptReq.mutate(r.id)} data-testid={`button-accept-${r.id}`}>Accept</Button>
                  <Button aria-label="Decline" size="sm" variant="ghost" onClick={() => declineReq.mutate(r.id)} data-testid={`button-decline-${r.id}`}>
                    <X className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Friends list */}
      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider mb-2">Your friends</h3>
        {friendsLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : !friends || friends.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-testid="text-no-friends">No friends yet — invite someone above.</p>
        ) : (
          <div className="space-y-2">
            {friends.map(f => (
              <Card key={f.id} data-testid={`card-friend-${f.id}`}>
                <CardContent className="p-3 flex items-center gap-3">
                  <Avatar className="h-9 w-9">
                    {f.avatar && <AvatarImage src={f.avatar} />}
                    <AvatarFallback>{initials(f.name)}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" data-testid={`text-friend-name-${f.id}`}>{f.name}</p>
                    {f.hidden ? (
                      <p className="text-[11px] text-muted-foreground italic">Stats hidden</p>
                    ) : (
                      <>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {f.weeklySessions ?? 0} sess · {(f.weeklyVolume ?? 0).toLocaleString()} vol · {f.currentStreak ?? 0}d streak
                        </p>
                        <p className="text-[10px] text-muted-foreground" data-testid={`text-friend-last-${f.id}`}>
                          {f.lastWorkoutAt
                            ? `Last workout ${new Date(f.lastWorkoutAt).toLocaleDateString()}`
                            : "No workouts yet"}
                        </p>
                      </>
                    )}
                  </div>
                  <FriendActions friend={f} onRemove={() => removeFriend.mutate(f.id)} onBlock={() => blockUser.mutate(f.id)} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Group selector + leaderboards */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold uppercase tracking-wider">Leaderboards</h3>
          <Select value={groupId} onValueChange={setGroupId}>
            <SelectTrigger aria-label="Leaderboard group" className="w-40 h-8" data-testid="select-leaderboard-group">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All friends</SelectItem>
              {(groups ?? []).map(g => (
                <SelectItem key={g.id} value={String(g.id)}>{g.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-[11px] text-muted-foreground mb-2">
          Week of {leaderboards?.weekStart ? asDate(leaderboards.weekStart).toLocaleDateString() : "—"} · resets Mon
        </p>
        <Tabs defaultValue="volume">
          <TabsList className="grid grid-cols-3 w-full">
            <TabsTrigger value="volume" data-testid="tab-lb-volume">Volume</TabsTrigger>
            <TabsTrigger value="sessions" data-testid="tab-lb-sessions">Sessions</TabsTrigger>
            <TabsTrigger value="recovery" data-testid="tab-lb-recovery">Recovery</TabsTrigger>
          </TabsList>
          {(["volume", "sessions", "recovery"] as const).map(metric => (
            <TabsContent key={metric} value={metric}>
              <LeaderboardList rows={leaderboards?.[metric] ?? []} metric={metric} />
            </TabsContent>
          ))}
        </Tabs>
      </div>

      {/* Groups */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold uppercase tracking-wider">Groups</h3>
          <CreateGroupButton friends={friends ?? []} />
        </div>
        {(!groups || groups.length === 0) ? (
          <p className="text-xs text-muted-foreground" data-testid="text-no-groups">No groups yet.</p>
        ) : (
          <div className="space-y-2">
            {groups.map(g => (
              <Card key={g.id} data-testid={`card-group-${g.id}`}>
                <CardContent className="p-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium" data-testid={`text-group-name-${g.id}`}>{g.name}</p>
                    <p className="text-[11px] text-muted-foreground">{g.member_count} members</p>
                  </div>
                  <Button size="sm" variant="ghost" data-testid={`button-leave-group-${g.id}`}
                    onClick={async () => {
                      await apiRequest("POST", `/api/social/groups/${g.id}/leave`, {});
                      queryClient.invalidateQueries({ queryKey: ["/api/social/groups"] });
                      queryClient.invalidateQueries({ queryKey: ["/api/social/leaderboards"] });
                    }}>Leave</Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Social challenges */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold uppercase tracking-wider">Streak Competitions</h3>
          <Dialog open={showChallengeDialog} onOpenChange={setShowChallengeDialog}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline" disabled={!groups || groups.length === 0} data-testid="button-open-create-challenge">
                <Flame className="h-4 w-4 mr-1" />New
              </Button>
            </DialogTrigger>
            <DialogContent>
              <NewChallengeForm groups={groups ?? []} onClose={() => setShowChallengeDialog(false)} />
            </DialogContent>
          </Dialog>
        </div>
        {(!socialChallenges || socialChallenges.length === 0) ? (
          <p className="text-xs text-muted-foreground" data-testid="text-no-social-challenges">
            Create a group, then start a streak competition.
          </p>
        ) : (
          <div className="space-y-3">
            {socialChallenges.map(c => <SocialChallengeCard key={c.id} c={c} />)}
          </div>
        )}
      </div>

      {/* Recent activity — embedded feed for friends-tab visibility. */}
      <div className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Recent Activity</h2>
        <FeedTab />
      </div>
    </div>
  );
}

function FriendActions({ friend, onRemove, onBlock }: { friend: FriendCard; onRemove: () => void; onBlock: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button aria-label="More options" size="icon" variant="ghost" data-testid={`button-friend-actions-${friend.id}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{friend.name}</DialogTitle></DialogHeader>
        <div className="flex flex-col gap-2">
          <Button variant="outline" onClick={() => { onRemove(); setOpen(false); }} data-testid={`button-remove-friend-${friend.id}`}>
            Remove friend
          </Button>
          <Button variant="destructive" onClick={() => { onBlock(); setOpen(false); }} data-testid={`button-block-friend-${friend.id}`}>
            Block
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PrivacyDialog({ open, onOpenChange, me }: { open: boolean; onOpenChange: (v: boolean) => void; me?: { username: string | null; hideStats: boolean } }) {
  const { toast } = useToast();
  const [username, setUsername] = useState(me?.username ?? "");
  const [hideStats, setHideStats] = useState(me?.hideStats ?? false);
  useEffect(() => { setUsername(me?.username ?? ""); setHideStats(me?.hideStats ?? false); }, [me]);

  const save = useMutation({
    mutationFn: async () => apiRequest("PATCH", "/api/social/me", {
      username: username || undefined, hideStats,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/social/me"] });
      toast({ title: "Settings saved" });
      onOpenChange(false);
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Privacy & username</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="username">Username (3–20 chars, letters/numbers/_)</Label>
            <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} data-testid="input-username" />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="hide-stats">Hide my stats from friends</Label>
            <UiSwitch id="hide-stats" checked={hideStats} onCheckedChange={setHideStats} data-testid="switch-hide-stats" />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending} data-testid="button-save-privacy">Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LeaderboardList({ rows, metric }: { rows: LeaderboardRow[]; metric: "volume" | "sessions" | "recovery" }) {
  if (rows.length === 0) return <p className="text-xs text-muted-foreground py-3" data-testid={`text-empty-lb-${metric}`}>No data yet this week.</p>;
  return (
    <div className="space-y-2 mt-2">
      {rows.map((r, i) => (
        <Card key={r.id} data-testid={`row-lb-${metric}-${r.id}`}>
          <CardContent className="p-3 flex items-center gap-3">
            <span className="text-xs font-bold w-5 text-center text-muted-foreground tabular-nums">{i + 1}</span>
            <Avatar className="h-8 w-8">
              {r.avatar && <AvatarImage src={r.avatar} />}
              <AvatarFallback>{initials(r.name)}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{r.name}</p>
              {r.hidden && <p className="text-[10px] italic text-muted-foreground">Stats hidden</p>}
            </div>
            <span className="text-sm font-bold tabular-nums" data-testid={`value-lb-${metric}-${r.id}`}>
              {metric === "volume" ? r.volume.toLocaleString() : metric === "sessions" ? r.sessions : (r.recovery ?? "—")}
            </span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function CreateGroupButton({ friends }: { friends: FriendCard[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/social/groups", { name, memberUserIds: selected }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/social/groups"] });
      setOpen(false); setName(""); setSelected([]);
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" data-testid="button-create-group"><Users className="h-4 w-4 mr-1" />New</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Create group</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name" data-testid="input-group-name" />
          <p className="text-xs text-muted-foreground">Select friends</p>
          <div className="max-h-60 overflow-y-auto space-y-1">
            {friends.map(f => (
              <label key={f.id} className="flex items-center gap-2 p-2 rounded hover-elevate cursor-pointer">
                <input type="checkbox" checked={selected.includes(f.id)} data-testid={`checkbox-group-member-${f.id}`}
                  onChange={(e) => setSelected(prev => e.target.checked ? [...prev, f.id] : prev.filter(x => x !== f.id))} />
                <span className="text-sm">{f.name}</span>
              </label>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => create.mutate()} disabled={!name.trim() || create.isPending} data-testid="button-confirm-group">Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewChallengeForm({ groups, onClose }: { groups: GroupRow[]; onClose: () => void }) {
  const { toast } = useToast();
  const [groupId, setGroupId] = useState<string>(groups[0] ? String(groups[0].id) : "");
  const [name, setName] = useState("");
  const [type, setType] = useState<"streak" | "sessions" | "volume" | "recovery">("streak");
  const [target, setTarget] = useState("14");
  const [days, setDays] = useState("28");

  const create = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/social/challenges", {
      groupId: Number(groupId), name, type, target: Number(target), durationDays: Number(days),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/social/challenges"] });
      queryClient.invalidateQueries({ queryKey: ["/api/social/feed"] });
      toast({ title: "Competition started!" });
      onClose();
    },
    onError: (e: any) => toast({ title: "Couldn't create", description: e.message, variant: "destructive" }),
  });

  return (
    <>
      <DialogHeader><DialogTitle>New streak competition</DialogTitle></DialogHeader>
      <div className="space-y-2">
        <div>
          <Label>Group</Label>
          <Select value={groupId} onValueChange={setGroupId}>
            <SelectTrigger aria-label="Challenge group" data-testid="select-challenge-group"><SelectValue placeholder="Pick a group" /></SelectTrigger>
            <SelectContent>
              {groups.map(g => <SelectItem key={g.id} value={String(g.id)}>{g.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="ch-name">Name</Label>
          <Input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="14-day streak war" data-testid="input-challenge-name" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as any)}>
              <SelectTrigger aria-label="Challenge type" data-testid="select-challenge-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="streak">Streak (days)</SelectItem>
                <SelectItem value="sessions">Sessions</SelectItem>
                <SelectItem value="volume">Volume</SelectItem>
                <SelectItem value="recovery">Recovery</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="ch-target">Target</Label>
            <Input id="ch-target" type="number" value={target} onChange={(e) => setTarget(e.target.value)} data-testid="input-challenge-target" />
          </div>
        </div>
        <div>
          <Label htmlFor="ch-days">Duration (days)</Label>
          <Input id="ch-days" type="number" value={days} onChange={(e) => setDays(e.target.value)} data-testid="input-challenge-days" />
        </div>
      </div>
      <DialogFooter>
        <Button onClick={() => create.mutate()} disabled={!groupId || !name.trim() || create.isPending} data-testid="button-confirm-challenge">Start</Button>
      </DialogFooter>
    </>
  );
}

function SocialChallengeCard({ c }: { c: SocialChallengeRow }) {
  const sorted = [...c.progress].sort((a, b) => b.value - a.value);
  const join = useMutation({
    mutationFn: async ({ leave }: { leave: boolean }) =>
      apiRequest("POST", `/api/social/challenges/${c.id}/${leave ? "leave" : "join"}`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/social/challenges"] }),
  });
  return (
    <Card data-testid={`card-social-challenge-${c.id}`}>
      <CardContent className="p-3">
        <div className="flex items-center gap-2 mb-1">
          <Flame className="h-4 w-4 text-primary" />
          <span className="font-bold text-sm flex-1 truncate" data-testid={`text-sc-name-${c.id}`}>{c.name}</span>
          <Badge variant="outline">{c.type}</Badge>
          {c.completed && <Badge>Done</Badge>}
          {!c.completed && (
            <Button
              size="sm"
              variant={c.youJoined ? "outline" : "default"}
              className="h-6 px-2 text-[11px]"
              onClick={() => join.mutate({ leave: c.youJoined })}
              disabled={join.isPending}
              data-testid={`button-sc-${c.youJoined ? "leave" : "join"}-${c.id}`}
            >
              {c.youJoined ? "Leave" : "Join"}
            </Button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground mb-2">
          Target {c.target} · ends {new Date(c.endsAt).toLocaleDateString()}
        </p>
        <div className="space-y-1">
          {sorted.map((p, i) => {
            const pct = Math.min(100, (p.value / c.target) * 100);
            return (
              <div key={p.id} className="flex items-center gap-2" data-testid={`row-sc-progress-${c.id}-${p.id}`}>
                <span className="text-[10px] w-4 text-muted-foreground tabular-nums">{i + 1}</span>
                <Avatar className="h-6 w-6">
                  {p.avatar && <AvatarImage src={p.avatar} />}
                  <AvatarFallback className="text-[9px]">{initials(p.name)}</AvatarFallback>
                </Avatar>
                <span className="text-xs flex-1 truncate">{p.name}</span>
                <Progress value={pct} className="h-1.5 w-20" />
                <span className="text-[11px] tabular-nums w-10 text-right">{p.value}</span>
              </div>
            );
          })}
        </div>
        {c.winner && <p className="text-xs mt-2 text-primary font-medium">Winner: {c.winner.name}</p>}
      </CardContent>
    </Card>
  );
}

function FeedTab() {
  const { data: items, isLoading } = useQuery<FeedItem[]>({ queryKey: ["/api/social/feed"] });
  const react = useMutation({
    mutationFn: async ({ id, reacted }: { id: number; reacted: boolean }) =>
      apiRequest(reacted ? "DELETE" : "POST", `/api/social/feed/${id}/react`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/social/feed"] }),
  });

  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (!items || items.length === 0) {
    return <p className="text-xs text-muted-foreground" data-testid="text-empty-feed">Friends' workouts will show up here.</p>;
  }

  return (
    <div className="space-y-2 pb-6">
      {items.map((it) => (
        <Card key={it.id} data-testid={`card-feed-${it.id}`}>
          <CardContent className="p-3">
            <div className="flex items-center gap-2 mb-1">
              <Avatar className="h-8 w-8">
                {it.author.avatar && <AvatarImage src={it.author.avatar} />}
                <AvatarFallback>{initials(it.author.name)}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate" data-testid={`text-feed-author-${it.id}`}>{it.author.name}</p>
                <p className="text-[10px] text-muted-foreground">{new Date(it.createdAt).toLocaleString()}</p>
              </div>
              <Badge variant="outline" className="text-[10px]">{it.type.replace("_", " ")}</Badge>
            </div>
            <FeedPayload type={it.type} payload={it.payload} />
            <div className="mt-2 flex items-center gap-2">
              <Button size="sm" variant={it.youReacted ? "default" : "outline"}
                onClick={() => react.mutate({ id: it.id, reacted: it.youReacted })}
                data-testid={`button-react-${it.id}`}>
                <Hand className="h-4 w-4 mr-1" />
                {it.reactionCount > 0 ? it.reactionCount : "Clap"}
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function FeedPayload({ type, payload }: { type: string; payload: Record<string, any> }) {
  if (type === "workout_completed" || type === "shared_summary") {
    if (payload.statsHidden) {
      return (
        <div className="text-xs text-muted-foreground italic">
          {payload.note && <p className="text-foreground not-italic">"{payload.note}"</p>}
          Completed a workout · stats hidden
        </div>
      );
    }
    return (
      <div className="text-xs text-muted-foreground space-y-0.5">
        {payload.note && <p className="text-foreground italic">"{payload.note}"</p>}
        <p>
          {payload.durationMin ?? 0} min · {(payload.totalVolume ?? 0).toLocaleString()} vol · {payload.totalReps ?? 0} reps
        </p>
        {payload.topSet && <p>Top set: {payload.topSet.weight} × {payload.topSet.reps}</p>}
        {Array.isArray(payload.prs) && payload.prs.length > 0 && (
          <div className="pt-1 space-y-0.5">
            {payload.prs.slice(0, 3).map((pr: any, i: number) => (
              <p key={i} className="text-foreground">PR {pr.exercise}: {pr.weight} × {pr.reps} <span className="text-muted-foreground">(was {pr.prevBest})</span></p>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (type === "streak_milestone") {
    return <p className="text-sm">Hit a {payload.days}-day streak!</p>;
  }
  if (type === "challenge_started") {
    return <p className="text-sm">Started "{payload.name}" ({payload.type}, target {payload.target})</p>;
  }
  if (type === "personal_record") {
    return <p className="text-sm">New PR on {payload.exercise}: {payload.weight} × {payload.reps}</p>;
  }
  if (type === "weekly_rollup") {
    const start = payload.weekStart ? asDate(payload.weekStart).toLocaleDateString() : "last week";
    return (
      <div className="text-xs text-muted-foreground space-y-0.5">
        <p className="text-foreground">Week of {start}</p>
        <p>
          {payload.sessions ?? 0} sessions · {(payload.volume ?? 0).toLocaleString()} vol
          {typeof payload.streakDays === "number" ? ` · ${payload.streakDays}d streak` : ""}
        </p>
      </div>
    );
  }
  if (type === "challenge_won") {
    return <p className="text-sm">Won "{payload.name}"!</p>;
  }
  return <p className="text-xs text-muted-foreground">{JSON.stringify(payload)}</p>;
}
