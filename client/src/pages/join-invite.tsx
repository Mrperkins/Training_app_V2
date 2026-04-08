import { useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation, useParams } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { Briefcase, Users, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

function extractTokenFromPath(path: string): string | undefined {
  const match = path.match(/\/join\/([^/]+)/);
  return match?.[1];
}

interface InviteData {
  invite: {
    token: string;
    coachUserId: string;
    expiresAt: string;
    usedAt: string | null;
  };
  coachProfile: {
    businessName: string | null;
    bio: string | null;
  } | null;
}

export default function JoinInvite() {
  const [location, setLocation] = useLocation();
  const params = useParams<{ token: string }>();
  const token = params.token ?? extractTokenFromPath(location);
  const { toast } = useToast();
  const { user } = useAuth();

  const { data, isLoading, error } = useQuery<InviteData>({
    queryKey: ["/api/coach/invite", token],
    queryFn: async () => {
      const res = await fetch(`/api/coach/invite/${token}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Invalid invite");
      }
      return res.json();
    },
    retry: false,
  });

  const acceptMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/invite/${token}/accept`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to accept invite");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "You've joined your coach's roster!" });
      setLocation("/");
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to accept invite", variant: "destructive" }),
  });

  useEffect(() => {
    if (user && data && !data.invite.usedAt && !acceptMutation.isPending && !acceptMutation.isSuccess && !acceptMutation.isError) {
      acceptMutation.mutate();
    }
  }, [user, data]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-4">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardContent className="p-8 text-center">
            <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-lg font-bold mb-2">Invite Not Valid</h2>
            <p className="text-sm text-muted-foreground mb-4">
              {(error as Error)?.message || "This invite link is invalid, expired, or has already been used."}
            </p>
            <Button onClick={() => setLocation("/")} data-testid="button-go-home">Go to App</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const coachName = data.coachProfile?.businessName || "Your Coach";

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm space-y-4">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 flex items-center justify-center mx-auto mb-4">
            <Briefcase className="h-8 w-8 text-amber-400" />
          </div>
          <h1 className="text-2xl font-black tracking-tight" data-testid="text-invite-coach-name">
            {coachName}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">has invited you to their coaching roster</p>
        </div>

        <Card className="bg-gradient-to-br from-amber-950/40 to-orange-950/30 border-amber-800/30">
          <CardContent className="p-5 space-y-4">
            {data.coachProfile?.bio && (
              <p className="text-sm text-muted-foreground text-center italic">"{data.coachProfile.bio}"</p>
            )}

            <div className="flex items-start gap-3">
              <Users className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
              <p className="text-sm">
                Joining <span className="font-semibold">{coachName}</span>'s roster lets your coach view your workout data, recovery trends, and nutrition — and assign you personalized programs.
              </p>
            </div>

            {!user ? (
              <Button
                className="w-full bg-amber-500 hover:bg-amber-400 text-black font-bold"
                onClick={() => { window.location.href = `/api/login?returnTo=/join/${token}`; }}
                data-testid="button-login-to-accept"
              >
                Sign In to Accept Invite
              </Button>
            ) : acceptMutation.isSuccess ? (
              <div className="flex items-center justify-center gap-2 py-2 text-green-400" data-testid="text-invite-accepted">
                <CheckCircle2 className="h-5 w-5" />
                <span className="font-semibold text-sm">Joined! Redirecting...</span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 py-2 text-muted-foreground" data-testid="text-invite-processing">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-sm">Accepting invite...</span>
              </div>
            )}

            <p className="text-[10px] text-muted-foreground text-center">
              Expires {new Date(data.invite.expiresAt).toLocaleDateString()}
            </p>
          </CardContent>
        </Card>

        <Button variant="ghost" className="w-full" onClick={() => setLocation("/")} data-testid="button-decline">
          Decline
        </Button>
      </div>
    </div>
  );
}
