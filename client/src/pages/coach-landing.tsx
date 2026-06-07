/**
 * client/src/pages/coach-landing.tsx
 *
 * Page: Coach Landing. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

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
import type { CoachRate, CoachPromo, CoachAccolade, CoachCertification } from "@shared/schema";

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
  certificationsLegacy: string[];
  location: string | null;
  pronouns: string | null;
  yearsExperience: number | null;
  // Task #195
  rates: CoachRate[];
  promo: CoachPromo | null;
  accolades: CoachAccolade[];
  certifications: CoachCertification[];
  // Task #260 — public weekly availability windows
  availability?: Array<{ dayOfWeek: number; startHour: number; endHour: number }>;
  defaultBufferMinutes?: number;
  minLeadHours?: number;
}

const LANDING_DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function fmtLandingHour(h: number): string {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  if (h === 24) return "12 AM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

const CADENCE_LABEL: Record<string, string> = {
  per_session: "/ session",
  per_pack: "/ pack",
  per_month: "/ month",
  one_time: "one-time",
};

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

  // Prefer the explicit `accentColorHex` (the wizard / settings "Accent
  // Color" picker) for chrome — header bar + badges. Fall back to
  // brandColorHex (the app theme color) and finally Volt yellow so coaches
  // who never picked anything still get a sensible accent.
  const accent = data?.accentColorHex || data?.brandColorHex || C.volt;

  // Prefer structured rates for "from $X" — fall back to legacy sessionRateCents.
  const activeRates = data?.rates?.filter((r) => r.isActive) ?? [];
  const minRateCents = activeRates.length > 0
    ? Math.min(...activeRates.map((r) => r.priceCents))
    : (data?.sessionRateCents ?? null);
  const bookingRateCents = data?.sessionRateCents ?? minRateCents ?? null;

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
        <button style={ghostBtn} onClick={() => setLocation("/")}>Go to Aithos.Fit</button>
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
          {(data.coachingStyle || data.location || (minRateCents != null && minRateCents > 0)) && (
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
              {minRateCents != null && minRateCents > 0 && (
                <span style={{ padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, background: C.ink3, color: C.t2, border: `1px solid ${C.seam}` }} data-testid="text-coach-rate">
                  from ${Math.round(minRateCents / 100)}/session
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

          {/* Certification quick-tags (titles only) */}
          {data.certifications && data.certifications.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center", marginBottom: 10 }} data-testid="div-cert-tags">
              {data.certifications.slice(0, 6).map((c) => (
                <span key={c.id} style={{ padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.06em", background: "transparent", color: C.t4, border: `1px solid ${C.seam}`, textTransform: "uppercase" }}>
                  {c.title}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Promo banner — Task #195 */}
        {data.promo && (
          <div
            data-testid="banner-promo"
            style={{
              marginBottom: 20,
              padding: "14px 16px",
              borderRadius: 12,
              border: `1px solid ${tint(accent, 35)}`,
              background: `linear-gradient(135deg, ${tint(accent, 14)}, ${tint(accent, 6)})`,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div style={{
              flexShrink: 0, width: 36, height: 36, borderRadius: 8,
              background: tint(accent, 22), display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <Ic n="fire" sz={18} col={accent} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase",
                color: accent, fontFamily: "'Rajdhani',sans-serif", marginBottom: 2,
              }}>
                {data.promo.headline}
              </div>
              {data.promo.description && (
                <div style={{ fontSize: 12, lineHeight: 1.45, color: C.t2 }}>
                  {data.promo.description}
                </div>
              )}
            </div>
          </div>
        )}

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
          <p style={{ fontSize: 12, color: C.t4, marginBottom: minRateCents && !joined ? 10 : 18 }}>
            {joined
              ? `You've joined ${data.displayName}'s coaching platform.`
              : !user
              ? `Sign in to join ${data.displayName}'s coaching platform and get personalized workouts, progress tracking, and AI analytics.`
              : `Join ${data.displayName}'s coaching platform and get personalized workouts, progress tracking, and AI analytics.`
            }
          </p>
          {minRateCents != null && minRateCents > 0 && !joined && (
            <p style={{ fontSize: 13, fontWeight: 700, color: accent, marginBottom: 14, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.04em" }} data-testid="text-cta-rate">
              from ${Math.round(minRateCents / 100)} / session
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
          {user && bookingRateCents != null && bookingRateCents > 0 && (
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

        {/* Weekly Availability — Task #260 */}
        {data.availability && data.availability.length > 0 && (
          <div style={{ marginBottom: 24 }} data-testid="section-availability">
            <Label color={accent} style={{ marginBottom: 10, display: "block", textAlign: "center" }}>
              Weekly Availability
            </Label>
            <div
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderRadius: 12,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {LANDING_DOW.map((dayName, dayIdx) => {
                const wins = data.availability!
                  .filter((w) => w.dayOfWeek === dayIdx)
                  .sort((a, b) => a.startHour - b.startHour);
                const hasWins = wins.length > 0;
                return (
                  <div
                    key={dayIdx}
                    data-testid={`row-public-availability-${dayIdx}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "6px 4px",
                      borderBottom: dayIdx < 6 ? `1px solid ${tint(C.seam, -10)}` : "none",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Rajdhani',sans-serif",
                        fontWeight: 700,
                        fontSize: 12,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: hasWins ? C.t1 : C.t5,
                        minWidth: 90,
                      }}
                    >
                      {dayName}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        color: hasWins ? C.t2 : C.t5,
                        fontStyle: hasWins ? "normal" : "italic",
                        textAlign: "right",
                        flex: 1,
                      }}
                    >
                      {hasWins
                        ? wins
                            .map((w) => `${fmtLandingHour(w.startHour)}–${fmtLandingHour(w.endHour)}`)
                            .join(", ")
                        : "Closed"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Pricing & Packages — Task #195 */}
        {activeRates.length > 0 && (
          <div style={{ marginBottom: 24 }} data-testid="section-rates">
            <Label color={accent} style={{ marginBottom: 10, display: "block", textAlign: "center" }}>
              Pricing & Packages
            </Label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {activeRates.map((r) => (
                <div
                  key={r.id}
                  data-testid={`row-rate-${r.id}`}
                  style={{
                    background: C.ink2,
                    border: `1px solid ${C.seam}`,
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: C.t1 }}>{r.title}</div>
                    {r.description && (
                      <div style={{ fontSize: 11, color: C.t4, marginTop: 2, lineHeight: 1.4 }}>{r.description}</div>
                    )}
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: accent, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.02em" }}>
                      ${(r.priceCents / 100).toFixed(0)}
                    </div>
                    <div style={{ fontSize: 10, color: C.t5, marginTop: 1 }}>
                      {CADENCE_LABEL[r.cadence] || r.cadence}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Accolades — Task #195 */}
        {data.accolades && data.accolades.length > 0 && (
          <div style={{ marginBottom: 24 }} data-testid="section-accolades">
            <Label color={accent} style={{ marginBottom: 10, display: "block", textAlign: "center" }}>
              Accolades
            </Label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.accolades.map((a) => (
                <div
                  key={a.id}
                  data-testid={`row-accolade-${a.id}`}
                  style={{
                    background: C.ink2,
                    border: `1px solid ${C.seam}`,
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div style={{
                    flexShrink: 0, width: 32, height: 32, borderRadius: 8,
                    background: tint(accent, 18), display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Ic n="trophy" sz={16} col={accent} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: C.t1 }}>{a.title}</div>
                    {a.year && (
                      <div style={{ fontSize: 11, color: C.t4, marginTop: 1 }}>{a.year}</div>
                    )}
                  </div>
                  {a.fileUrl && (
                    <a
                      href={a.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-testid={`link-accolade-file-${a.id}`}
                      style={{
                        flexShrink: 0,
                        padding: "5px 10px",
                        borderRadius: 6,
                        border: `1px solid ${C.seam}`,
                        color: C.t3,
                        background: C.ink3,
                        fontSize: 10,
                        fontWeight: 700,
                        fontFamily: "'Rajdhani',sans-serif",
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Ic n="ruler" sz={11} col={C.t3} />
                      View
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Certifications (structured) — Task #195 */}
        {data.certifications && data.certifications.length > 0 && (
          <div style={{ marginBottom: 24 }} data-testid="section-certifications">
            <Label color={accent} style={{ marginBottom: 10, display: "block", textAlign: "center" }}>
              Certifications
            </Label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.certifications.map((c) => (
                <div
                  key={c.id}
                  data-testid={`row-certification-${c.id}`}
                  style={{
                    background: C.ink2,
                    border: `1px solid ${C.seam}`,
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div style={{
                    flexShrink: 0, width: 32, height: 32, borderRadius: 8,
                    background: tint(accent, 18), display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Ic n="check" sz={16} col={accent} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: C.t1 }}>{c.title}</div>
                    {(c.issuer || c.year) && (
                      <div style={{ fontSize: 11, color: C.t4, marginTop: 1 }}>
                        {[c.issuer, c.year].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                  {c.fileUrl && (
                    <a
                      href={c.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-testid={`link-certification-file-${c.id}`}
                      style={{
                        flexShrink: 0,
                        padding: "5px 10px",
                        borderRadius: 6,
                        border: `1px solid ${C.seam}`,
                        color: C.t3,
                        background: C.ink3,
                        fontSize: 10,
                        fontWeight: 700,
                        fontFamily: "'Rajdhani',sans-serif",
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Ic n="ruler" sz={11} col={C.t3} />
                      View
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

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
            <span style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, color: C.volt, letterSpacing: "0.12em" }}>Aithos.Fit</span>
          </p>
        </div>
      </div>

      {showBookModal && data && (
        <BookSessionModal
          coachUserId={data.coachUserId}
          coachName={data.displayName}
          rateCents={bookingRateCents}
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
