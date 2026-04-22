import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { Dumbbell, ArrowRight, Star, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { applyBrandColor, PENDING_COACH_SLUG_KEY, BRANDING_QUERY_KEY, useBranding } from "@/lib/branding";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import { BookSessionModal } from "@/components/book-session-modal";

interface CoachLandingData {
  coachUserId: string;
  displayName: string;
  slug: string | null;
  bio: string | null;
  tagline: string | null;
  logoUrl: string | null;
  brandColorHex: string | null;
  accentColorHex: string | null;
  heroImageUrl: string | null;
  specialties: string[];
  coachingStyle: string | null;
  sessionRateCents: number | null;
  certifications: string[];
  location: string | null;
  pronouns: string | null;
  yearsExperience: number | null;
}

export default function CoachLanding() {
  const params = useParams<{ slug: string }>();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [joined, setJoined] = useState(false);
  const [showBookModal, setShowBookModal] = useState(false);

  // Check if athlete already has an active session request with this coach
  const { data: mySessions } = useQuery<Array<{ coachUserId: string; status: string }>>({
    queryKey: ["/api/sessions"],
    enabled: !!user,
  });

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

  const accent = data?.brandColorHex || C.volt;

  const hasActiveSession = !!(data && mySessions?.some(
    (s) => s.coachUserId === data.coachUserId && (s.status === "requested" || s.status === "confirmed")
  ));

  const ghostBtn: React.CSSProperties = {
    background: "transparent",
    border: `1px solid ${C.seam}`,
    color: C.t2,
    borderRadius: 8,
    padding: "11px 18px",
    fontFamily: "'Rajdhani',sans-serif",
    fontWeight: 700,
    letterSpacing: "0.05em",
    textTransform: "uppercase",
    fontSize: 14,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    cursor: "pointer",
  };

  const accentCta: React.CSSProperties = {
    background: accent,
    color: C.ink,
    border: "none",
    borderRadius: 8,
    padding: "14px 22px",
    fontFamily: "'Rajdhani',sans-serif",
    fontWeight: 700,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    fontSize: 15,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    cursor: "pointer",
    width: "100%",
  };

  if (isLoading) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif" }}>
        <div style={{ maxWidth: 512, margin: "0 auto", padding: "48px 16px", display: "flex", flexDirection: "column", gap: 16 }}>
          <Skeleton className="h-16 w-16 rounded-xl mx-auto" />
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-4 w-64 mx-auto" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 16, textAlign: "center" }}>
        <Dumbbell style={{ width: 48, height: 48, color: C.t4, strokeWidth: 1.6, marginBottom: 16 }} />
        <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 24, color: C.t1, marginBottom: 8, textTransform: "uppercase" }}>Coach not found</h1>
        <p style={{ fontSize: 14, color: C.t3, marginBottom: 24 }}>This coaching page doesn't exist or has been removed.</p>
        <button style={ghostBtn} onClick={() => setLocation("/")}>Go to VOLT</button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif" }} data-testid="page-coach-landing">
      {data.heroImageUrl && (
        <div style={{ position: "relative", width: "100%", height: 224, overflow: "hidden" }}>
          <img
            src={data.heroImageUrl}
            alt={data.displayName}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            loading="lazy"
          />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "45%", background: C.ink }} />
        </div>
      )}

      <div style={{ maxWidth: 512, margin: "0 auto", padding: data.heroImageUrl ? "0 16px 80px" : "64px 16px 80px", marginTop: data.heroImageUrl ? -32 : 0 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginBottom: 32 }}>
          {data.logoUrl ? (
            <img
              src={data.logoUrl}
              alt={data.displayName}
              style={{ width: 80, height: 80, borderRadius: 16, objectFit: "cover", border: `2px solid ${C.seam}`, marginBottom: 16 }}
              loading="lazy"
              data-testid="img-coach-logo"
            />
          ) : (
            <div
              style={{ width: 80, height: 80, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: accent, marginBottom: 16 }}
              data-testid="div-coach-logo-placeholder"
            >
              <Ic n="bolt" sz={40} col={C.ink} />
            </div>
          )}

          <h1
            style={{
              fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
              fontSize: 32, letterSpacing: "-0.01em", color: accent,
              textTransform: "uppercase", marginBottom: 4,
            }}
            data-testid="text-coach-name"
          >
            {data.displayName}
          </h1>

          {data.tagline && (
            <p style={{ fontSize: 15, color: C.t3, fontStyle: "italic", marginBottom: 8 }} data-testid="text-coach-tagline">
              {data.tagline}
            </p>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 2, marginBottom: 10 }}>
            {[...Array(5)].map((_, i) => (
              <Star key={i} style={{ width: 14, height: 14, fill: accent, color: accent }} />
            ))}
          </div>

          {/* Coaching style + location + rate badges */}
          {(data.coachingStyle || data.location || data.sessionRateCents) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 12 }}>
              {data.coachingStyle && (
                <span
                  style={{ padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, fontFamily: "'DM Sans',sans-serif", background: tint(accent, 15), color: accent, textTransform: "capitalize" }}
                  data-testid="badge-coaching-style"
                >
                  {data.coachingStyle === "inperson" ? "In-Person" : data.coachingStyle.charAt(0).toUpperCase() + data.coachingStyle.slice(1)}
                </span>
              )}
              {data.location && (
                <span style={{ padding: "3px 10px", borderRadius: 20, fontSize: 11, background: C.ink3, color: C.t3, border: `1px solid ${C.seam}` }} data-testid="text-coach-location">
                  {data.location}
                </span>
              )}
              {data.sessionRateCents && (
                <span style={{ padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, background: C.ink3, color: C.t2, border: `1px solid ${C.seam}` }} data-testid="text-coach-rate">
                  from ${Math.round(data.sessionRateCents / 100)}/session
                </span>
              )}
            </div>
          )}

          {/* Specialties chips — horizontal scrollable row */}
          {data.specialties && data.specialties.length > 0 && (
            <div
              style={{ display: "flex", overflowX: "auto", gap: 6, marginBottom: 8, paddingBottom: 2, WebkitOverflowScrolling: "touch", scrollbarWidth: "none" }}
              data-testid="div-specialties"
            >
              {data.specialties.map((s) => (
                <span key={s} style={{ padding: "3px 10px", borderRadius: 20, fontSize: 11, background: C.ink2, color: C.t3, border: `1px solid ${C.seam}`, flexShrink: 0 }}>
                  {s}
                </span>
              ))}
            </div>
          )}

          {/* Certifications */}
          {data.certifications && data.certifications.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center", marginBottom: 10 }} data-testid="div-certifications">
              {data.certifications.map((c) => (
                <span key={c} style={{ padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.06em", background: "transparent", color: C.t4, border: `1px solid ${C.seam}`, textTransform: "uppercase" }}>
                  {c}
                </span>
              ))}
            </div>
          )}
        </div>

        {data.bio && (
          <div style={{ marginBottom: 24, textAlign: "center" }}>
            <p style={{ fontSize: 14, lineHeight: 1.55, color: C.t3 }} data-testid="text-coach-bio">
              {data.bio}
            </p>
          </div>
        )}

        <div
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 12,
            padding: 22,
            marginBottom: 24,
            textAlign: "center",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, height: 2,
            background: accent,
          }} />
          <Label color={accent} style={{ marginBottom: 10 }}>
            {joined ? "Connected" : "Get Started"}
          </Label>
          <p style={{ fontSize: 16, fontWeight: 600, color: C.t1, marginBottom: 6 }}>
            {joined ? "You're connected!" : "Ready to transform your training?"}
          </p>
          <p style={{ fontSize: 12, color: C.t4, marginBottom: data.sessionRateCents && !joined ? 10 : 18 }}>
            {joined
              ? `You've joined ${data.displayName}'s coaching platform.`
              : !user
              ? `Sign in to join ${data.displayName}'s coaching platform and get personalized workouts, progress tracking, and AI analytics.`
              : `Join ${data.displayName}'s coaching platform and get personalized workouts, progress tracking, and AI analytics.`
            }
          </p>
          {data.sessionRateCents && !joined && (
            <p style={{ fontSize: 13, fontWeight: 700, color: accent, marginBottom: 14, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.04em" }} data-testid="text-cta-rate">
              from ${Math.round(data.sessionRateCents / 100)} / session
            </p>
          )}
          {joined ? (
            <button
              style={accentCta}
              onClick={() => setLocation("/")}
              data-testid="button-go-app"
            >
              <CheckCircle2 style={{ width: 18, height: 18, strokeWidth: 1.6 }} />
              Open App
            </button>
          ) : (
            <button
              style={{ ...accentCta, opacity: joinMutation.isPending ? 0.6 : 1 }}
              onClick={handleJoinCta}
              disabled={joinMutation.isPending}
              data-testid="button-join-coach"
            >
              {joinMutation.isPending ? (
                <Dots color={C.ink} />
              ) : (
                <>
                  <ArrowRight style={{ width: 18, height: 18, strokeWidth: 1.6 }} />
                  {user ? `Join ${data.displayName}` : "Get Started Free"}
                </>
              )}
            </button>
          )}
          {!user && (
            <p style={{ fontSize: 10, color: C.t5, marginTop: 8 }}>You'll be prompted to sign in first</p>
          )}
          {user && data.sessionRateCents && (
            <button
              style={{
                ...ghostBtn, width: "100%", marginTop: 8,
                opacity: hasActiveSession ? 0.6 : 1,
              }}
              onClick={() => setShowBookModal(true)}
              data-testid="button-book-session-landing"
            >
              <Ic n="calendar" sz={15} col={hasActiveSession ? C.amber : C.t2} />
              {hasActiveSession ? "Request Pending" : "Book a Session"}
            </button>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 32 }}>
          {[
            { label: "Personalized", sub: "workout programs" },
            { label: "AI-powered", sub: "progress analytics" },
            { label: "Direct", sub: "coach feedback" },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderRadius: 10,
                padding: 12,
                textAlign: "center",
              }}
            >
              <p style={{ fontSize: 11, fontWeight: 700, color: accent, textTransform: "uppercase", letterSpacing: "0.04em" }}>{item.label}</p>
              <p style={{ fontSize: 10, color: C.t4, marginTop: 2 }}>{item.sub}</p>
            </div>
          ))}
        </div>

        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 10, color: C.t5, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            Powered by{" "}
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, color: C.volt, letterSpacing: "0.12em" }}>VOLT</span>
          </p>
        </div>
      </div>

      {showBookModal && data && (
        <BookSessionModal
          coachUserId={data.coachUserId}
          coachName={data.displayName}
          rateCents={data.sessionRateCents}
          accent={accent}
          disabled={hasActiveSession}
          disabledReason={hasActiveSession ? "You already have a pending or confirmed session with this coach." : undefined}
          onClose={() => setShowBookModal(false)}
          onSuccess={() => setShowBookModal(false)}
        />
      )}
    </div>
  );
}
