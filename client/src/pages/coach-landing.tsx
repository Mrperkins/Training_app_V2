import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dumbbell, ArrowRight, Star, CheckCircle2, Loader2, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { applyBrandColor, PENDING_COACH_SLUG_KEY, BRANDING_QUERY_KEY, useBranding } from "@/lib/branding";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface CoachLandingData {
  displayName: string;
  slug: string | null;
  bio: string | null;
  tagline: string | null;
  logoUrl: string | null;
  brandColorHex: string | null;
  accentColorHex: string | null;
  heroImageUrl: string | null;
}

export default function CoachLanding() {
  const params = useParams<{ slug: string }>();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [joined, setJoined] = useState(false);

  const { branding: providerBranding } = useBranding();

  const { data, isLoading, error } = useQuery<CoachLandingData>({
    queryKey: ["/api/c", params.slug],
    queryFn: async () => {
      const res = await fetch(`/api/c/${params.slug}`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  useEffect(() => {
    if (data?.brandColorHex) applyBrandColor(data.brandColorHex);
    return () => {
      const restoredColor = providerBranding?.brandColorHex ?? null;
      applyBrandColor(restoredColor);
    };
  }, [data?.brandColorHex]);

  const joinMutation = useMutation({
    mutationFn: async (): Promise<{ alreadyJoined?: boolean; message?: string }> => {
      const res = await apiRequest("POST", `/api/c/${params.slug}/join`);
      return res.json();
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: BRANDING_QUERY_KEY });
      setJoined(true);
      if (result.alreadyJoined) {
        toast({ title: "Already connected", description: `You're already on ${data?.displayName}'s roster.` });
      } else {
        toast({ title: "Joined!", description: `You're now connected with ${data?.displayName}.` });
      }
      setTimeout(() => setLocation("/"), 1500);
    },
    onError: (err: Error) => {
      toast({ title: "Couldn't join", description: err.message, variant: "destructive" });
    },
  });

  const handleJoinCta = () => {
    if (!user) {
      sessionStorage.setItem(PENDING_COACH_SLUG_KEY, params.slug);
      setLocation("/");
      return;
    }
    joinMutation.mutate();
  };

  const primaryColor = data?.brandColorHex || "hsl(var(--primary))";

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col max-w-lg mx-auto px-4 pt-12 space-y-4">
        <Skeleton className="h-16 w-16 rounded-xl mx-auto" />
        <Skeleton className="h-8 w-48 mx-auto" />
        <Skeleton className="h-4 w-64 mx-auto" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4 text-center">
        <Dumbbell className="h-12 w-12 text-muted-foreground mb-4" />
        <h1 className="text-xl font-bold mb-2">Coach not found</h1>
        <p className="text-sm text-muted-foreground mb-6">This coaching page doesn't exist or has been removed.</p>
        <Button variant="outline" onClick={() => setLocation("/")}>Go to VOLT</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background" data-testid="page-coach-landing">
      {data.heroImageUrl && (
        <div className="relative w-full h-56 overflow-hidden">
          <img
            src={data.heroImageUrl}
            alt={data.displayName}
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background" />
        </div>
      )}

      <div className={`max-w-lg mx-auto px-4 pb-20 ${data.heroImageUrl ? "-mt-8" : "pt-16"}`}>
        <div className="flex flex-col items-center text-center mb-8">
          {data.logoUrl ? (
            <img
              src={data.logoUrl}
              alt={data.displayName}
              className="w-20 h-20 rounded-2xl object-cover shadow-lg border-2 border-border mb-4"
              loading="lazy"
              data-testid="img-coach-logo"
            />
          ) : (
            <div
              className="w-20 h-20 rounded-2xl flex items-center justify-center shadow-lg mb-4"
              style={{ backgroundColor: primaryColor }}
              data-testid="div-coach-logo-placeholder"
            >
              <Zap className="h-10 w-10 text-white" fill="currentColor" />
            </div>
          )}

          <h1
            className="text-3xl font-black tracking-tight mb-1"
            style={{ color: primaryColor }}
            data-testid="text-coach-name"
          >
            {data.displayName}
          </h1>

          {data.tagline && (
            <p className="text-base text-muted-foreground italic mb-2" data-testid="text-coach-tagline">
              {data.tagline}
            </p>
          )}

          <div className="flex items-center gap-0.5 mb-4">
            {[...Array(5)].map((_, i) => (
              <Star key={i} className="h-3.5 w-3.5 fill-current" style={{ color: primaryColor }} />
            ))}
          </div>
        </div>

        {data.bio && (
          <div className="mb-8 text-center">
            <p className="text-sm leading-relaxed text-muted-foreground" data-testid="text-coach-bio">
              {data.bio}
            </p>
          </div>
        )}

        <div
          className="rounded-2xl p-6 mb-6 text-center"
          style={{ backgroundColor: `${primaryColor}15`, border: `1px solid ${primaryColor}30` }}
        >
          <p className="text-base font-semibold mb-1">
            {joined ? "You're connected!" : "Ready to transform your training?"}
          </p>
          <p className="text-xs text-muted-foreground mb-4">
            {joined
              ? `You've joined ${data.displayName}'s coaching platform.`
              : !user
              ? `Sign in to join ${data.displayName}'s coaching platform and get personalized workouts, progress tracking, and AI analytics.`
              : `Join ${data.displayName}'s coaching platform and get personalized workouts, progress tracking, and AI analytics.`
            }
          </p>
          {joined ? (
            <Button
              className="w-full font-bold text-base py-6"
              style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
              onClick={() => setLocation("/")}
              data-testid="button-go-app"
            >
              <CheckCircle2 className="mr-2 h-5 w-5" />
              Open App
            </Button>
          ) : (
            <Button
              className="w-full font-bold text-base py-6"
              style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
              onClick={handleJoinCta}
              disabled={joinMutation.isPending}
              data-testid="button-join-coach"
            >
              {joinMutation.isPending ? (
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              ) : (
                <ArrowRight className="mr-2 h-5 w-5" />
              )}
              {user ? `Join ${data.displayName}` : "Get Started Free"}
            </Button>
          )}
          {!user && (
            <p className="text-[10px] text-muted-foreground mt-2">You'll be prompted to sign in first</p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 mb-8">
          {[
            { label: "Personalized", sub: "workout programs" },
            { label: "AI-powered", sub: "progress analytics" },
            { label: "Direct", sub: "coach feedback" },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl p-3 text-center"
              style={{ backgroundColor: `${primaryColor}10` }}
            >
              <p className="text-xs font-bold" style={{ color: primaryColor }}>{item.label}</p>
              <p className="text-[10px] text-muted-foreground">{item.sub}</p>
            </div>
          ))}
        </div>

        <div className="text-center">
          <p className="text-[10px] text-muted-foreground">
            Powered by{" "}
            <span className="font-semibold text-primary">VOLT</span>
          </p>
        </div>
      </div>
    </div>
  );
}
