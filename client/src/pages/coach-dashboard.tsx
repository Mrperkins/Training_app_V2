import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Users, UserPlus, Copy, ChevronRight, Dumbbell,
  Clock, Briefcase, Activity, CheckCircle2, Link2, Palette, Upload, CreditCard
} from "lucide-react";
import { useState } from "react";
import { PATHWAYS, type PathwayKey, ADAPTED_SESSION_LABELS, type AdaptedSessionType } from "@shared/pathways";

interface EnrichedClient {
  id: number;
  coachUserId: string;
  clientUserId: string;
  notes: string | null;
  joinedAt: string | null;
  lastWorkout: string | null;
  programName: string | null;
  totalWorkouts: number;
  displayName: string | null;
  avatarUrl: string | null;
  pathway: PathwayKey | null;
  latestAdaptation: { type: string; reason: string; recordedAt: string | null } | null;
}

interface CoachProfile {
  id: number;
  coachUserId: string;
  businessName: string | null;
  bio: string | null;
}

function timeAgo(date: string | null): string {
  if (!date) return "Never";
  const diff = Date.now() - new Date(date).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export default function CoachDashboard() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [showLinkCopied, setShowLinkCopied] = useState(false);

  const { data: clients, isLoading: clientsLoading } = useQuery<EnrichedClient[]>({
    queryKey: ["/api/coach/clients"],
  });

  const { data: coachProfile } = useQuery<CoachProfile | null>({
    queryKey: ["/api/coach/profile"],
  });

  const { data: role } = useQuery<{ role: string }>({
    queryKey: ["/api/me/role"],
  });

  const generateInviteMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/invite");
      return res.json();
    },
    onSuccess: (data) => {
      const link = `${window.location.origin}/join/${data.token}`;
      setInviteLink(link);
    },
    onError: () => toast({ title: "Failed to generate invite", variant: "destructive" }),
  });

  const copyLink = async () => {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink);
    setShowLinkCopied(true);
    setTimeout(() => setShowLinkCopied(false), 2000);
    toast({ title: "Invite link copied!" });
  };

  if (role?.role !== "coach") {
    return (
      <div className="p-6 max-w-lg mx-auto text-center pt-20">
        <Briefcase className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
        <h2 className="text-lg font-bold mb-2">Not a Coach</h2>
        <p className="text-sm text-muted-foreground mb-4">Activate coach mode from your profile settings.</p>
        <Button onClick={() => setLocation("/profile")} data-testid="button-go-profile">Go to Settings</Button>
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="space-y-1 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-amber-400" />
            <h1 className="text-2xl font-black tracking-tight" data-testid="text-coach-title">
              {coachProfile?.businessName || "Coach Dashboard"}
            </h1>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => setLocation("/coach/migration")}
              data-testid="button-coach-migration"
            >
              <Upload className="h-4 w-4 mr-1.5" />
              Import
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => setLocation("/coach/settings")}
              data-testid="button-coach-settings"
            >
              <Palette className="h-4 w-4 mr-1.5" />
              Brand
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => setLocation("/coach/billing")}
              data-testid="button-coach-billing"
            >
              <CreditCard className="h-4 w-4 mr-1.5" />
              Billing
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {clients?.length ?? 0} client{(clients?.length ?? 0) !== 1 ? "s" : ""} on your roster
        </p>
      </div>

      <Card className="bg-gradient-to-br from-amber-950/40 to-orange-950/30 border-amber-800/30" data-testid="card-invite">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <UserPlus className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold">Add a Client</h3>
          </div>
          {!inviteLink ? (
            <Button
              className="w-full bg-amber-500 hover:bg-amber-400 text-black font-bold"
              onClick={() => generateInviteMutation.mutate()}
              disabled={generateInviteMutation.isPending}
              data-testid="button-generate-invite"
            >
              {generateInviteMutation.isPending ? "Generating..." : "Generate Invite Link"}
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 bg-background/50 rounded-lg p-2.5 border border-border/50">
                <Link2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="text-[11px] text-muted-foreground flex-1 truncate" data-testid="text-invite-link">{inviteLink}</span>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-bold"
                  onClick={copyLink}
                  data-testid="button-copy-invite"
                >
                  {showLinkCopied ? <><CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Copied!</> : <><Copy className="h-3.5 w-3.5 mr-1.5" />Copy Link</>}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => { setInviteLink(null); generateInviteMutation.mutate(); }}
                  data-testid="button-new-invite"
                >
                  New Link
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center">Link expires in 7 days · Single use</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div>
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3" data-testid="text-clients-label">
          Your Clients
        </h3>
        {clientsLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
          </div>
        ) : clients && clients.length > 0 ? (
          <div className="space-y-2">
            {clients.map((client) => (
              <Card
                key={client.id}
                className="cursor-pointer hover-elevate"
                onClick={() => setLocation(`/coach/client/${client.clientUserId}`)}
                data-testid={`card-client-${client.id}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0 overflow-hidden">
                      {client.avatarUrl ? (
                        <img src={client.avatarUrl} alt={client.displayName || "Client"} className="w-10 h-10 object-cover" loading="lazy" />
                      ) : (
                        <Users className="h-5 w-5 text-primary" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate" data-testid={`text-client-name-${client.id}`}>
                        {client.displayName || `Client #${client.clientUserId.slice(0, 8)}`}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        {client.pathway && PATHWAYS[client.pathway] && (
                          <Badge
                            variant="outline"
                            className="text-[9px] h-4 px-1.5 font-bold uppercase tracking-wider border-0"
                            style={{
                              backgroundColor: `${PATHWAYS[client.pathway].color}1F`,
                              color: PATHWAYS[client.pathway].color,
                            }}
                            data-testid={`badge-client-pathway-${client.id}`}
                          >
                            {PATHWAYS[client.pathway].label}
                          </Badge>
                        )}
                        {client.programName && (
                          <Badge variant="secondary" className="text-[9px] h-4 px-1.5">
                            <Dumbbell className="h-2.5 w-2.5 mr-1" />{client.programName}
                          </Badge>
                        )}
                        {client.latestAdaptation && (
                          <Badge
                            variant="outline"
                            className="text-[9px] h-4 px-1.5 border-amber-500/40 text-amber-500 bg-amber-500/10"
                            data-testid={`badge-client-adaptation-${client.id}`}
                          >
                            {ADAPTED_SESSION_LABELS[client.latestAdaptation.type as AdaptedSessionType] || "Adapted"}
                          </Badge>
                        )}
                        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Last workout: {timeAgo(client.lastWorkout)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold tabular-nums" data-testid={`text-client-workouts-${client.id}`}>{client.totalWorkouts}</p>
                      <p className="text-[9px] text-muted-foreground">sessions</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground ml-1" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card data-testid="card-no-clients">
            <CardContent className="p-8 text-center">
              <Activity className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm font-medium mb-1">No clients yet</p>
              <p className="text-xs text-muted-foreground">Generate an invite link above and share it with your clients to get started.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
