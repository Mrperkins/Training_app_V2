import { useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Briefcase, AlertCircle, CheckCircle2, Loader2, Zap } from "lucide-react";

interface MigratePayload {
  ok: boolean;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  goal: string | null;
  coach: { businessName: string | null; logoUrl: string | null };
  expiresAt: string;
}

export default function MigrateLanding() {
  const [, setLocation] = useLocation();
  const params = useParams<{ token: string }>();
  const token = params.token;
  const { toast } = useToast();

  const { data, isLoading, error } = useQuery<MigratePayload>({
    queryKey: ["/api/migrate", token],
    queryFn: async () => {
      const res = await fetch(`/api/migrate/${token}`);
      if (!res.ok) throw new Error((await res.json()).message || "Invalid link");
      return res.json();
    },
    retry: false,
    enabled: !!token,
  });

  // Magic-link activate is itself the auth: a single POST verifies the token,
  // creates/upserts the client user, joins the coach roster, and establishes a
  // logged-in session. Then we hard-redirect so React Query rehydrates with the
  // freshly-authenticated user.
  const activate = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/migrate/${token}/activate`)).json(),
    onSuccess: (d: { redirectTo?: string }) => {
      toast({ title: "You're in!", description: "Welcome to VOLT." });
      window.location.href = d.redirectTo || "/";
    },
    onError: (e: Error) => toast({ title: "Activation failed", description: e.message, variant: "destructive" }),
  });

  useEffect(() => {
    if (data && !activate.isPending && !activate.isSuccess && !activate.isError) {
      activate.mutate();
    }
  }, [data]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-3">
          <Skeleton className="h-32 w-full rounded-2xl" />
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
            <h2 className="text-lg font-bold mb-2">Link not valid</h2>
            <p className="text-sm text-muted-foreground mb-4" data-testid="text-magic-error">
              {(error as Error)?.message || "This activation link is invalid, used, or expired."}
            </p>
            <Button onClick={() => setLocation("/")} data-testid="button-magic-go-home">Go to App</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const coachName = data.coach.businessName || "Your coach";
  const greeting = data.firstName ? `Hi ${data.firstName}!` : "Welcome!";

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm space-y-4">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 flex items-center justify-center mx-auto mb-4">
            {data.coach.logoUrl ? (
              <img src={data.coach.logoUrl} alt={coachName} className="w-12 h-12 rounded-lg object-cover" />
            ) : (
              <Briefcase className="h-8 w-8 text-amber-400" />
            )}
          </div>
          <h1 className="text-2xl font-black tracking-tight" data-testid="text-magic-greeting">{greeting}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            <span className="font-bold text-foreground">{coachName}</span> moved your training to VOLT.
          </p>
        </div>

        <Card className="bg-gradient-to-br from-amber-950/40 to-orange-950/30 border-amber-800/30">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <Zap className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" fill="currentColor" />
              <p className="text-sm">
                Activate to keep your program, recovery, and coaching context in one place. Your coach can adapt your plan automatically.
              </p>
            </div>

            {activate.isSuccess ? (
              <div className="flex items-center justify-center gap-2 py-2 text-green-400" data-testid="text-magic-activated">
                <CheckCircle2 className="h-5 w-5" />
                <span className="font-semibold text-sm">Activated! Redirecting...</span>
              </div>
            ) : activate.isError ? (
              <Button
                className="w-full bg-amber-500 hover:bg-amber-400 text-black font-bold"
                onClick={() => activate.mutate()}
                data-testid="button-magic-retry"
              >
                Try again
              </Button>
            ) : (
              <div className="flex items-center justify-center gap-2 py-2 text-muted-foreground" data-testid="text-magic-pending">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-sm">Activating your account...</span>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground text-center">
              Link expires {new Date(data.expiresAt).toLocaleString()}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
