import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import type { PublicUser } from "@shared/models/auth";
import type { UserSupplement, Exercise } from "@shared/schema";
import { Silhouette, muscleToSilhouette } from "@/components/dashboard/silhouette";
import { Ring } from "@/components/dashboard/ring";
import { ExerciseSwapDialog } from "@/components/exercise-swap-dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const V = {
  volt: "#C8FF00",
  bg: "#090909",
  card: "#111",
  border: "#1e1e1e",
  white: "#fff",
  muted: "#666",
  dim: "#333",
  red: "#FF453A",
  orange: "#FF9F0A",
  blue: "#0A84FF",
  green: "#30D158",
  display: "'Bebas Neue','Anton',sans-serif",
  sans: "'DM Sans','Helvetica Neue',sans-serif",
};

type DashboardResp = {
  activeProgram: { id: number; currentWeek: number; currentDay: number; programId: number } | null;
  program: { name: string; daysPerWeek: number; type?: string; totalWeeks?: number } | null;
  todayExercises: { id: number; exerciseId: number; originalExerciseId?: number; isSwapped?: boolean; name: string; muscleGroup: string; sets: number; reps: string }[];
  recentWorkouts: { id: number; completedAt: string | null; duration: number | null; dayLabel: string; volume: number; totalReps: number; totalSets: number }[];
  weekdayCountsAllTime?: number[];
  completedThisWeek?: number[];
};
type AdherenceResp = { currentStreak: number; longestStreak: number; totalWorkouts: number; completionRate: number };
type RecoveryResp = {
  readinessScore: number | null;
  recommendation: string | null;
  factors: { sleep: { value: number | null; score: number }; stress: { value: number | null; score: number } } | null;
};
type ProfileResp = {
  name: string | null;
  recommendedProteinG: number | null;
} | null;
type NutritionLog = { proteinG: number | null };
type Biometric = { recordedDate: string; hrvMs: number | null; sleepHours: number | null };

const todayISO = () => new Date().toISOString().slice(0, 10);

// ── Helpers ─────────────────────────────────────────────────────────
function parseRepsHigh(reps: string): number {
  // "8-10" → 10, "max" → 10, "6" → 6
  const m = reps?.match(/(\d+)\s*-\s*(\d+)/);
  if (m) return parseInt(m[2], 10);
  const single = reps?.match(/\d+/);
  if (single) return parseInt(single[0], 10);
  return 10;
}

// ── Icons ───────────────────────────────────────────────────────────
const Ico = ({ d, size = 22, color = V.muted, sw = 1.8 }: { d: string; size?: number; color?: string; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const I = {
  swap: "M7 16V4m0 0L3 8m4-4l4 4 M17 8v12m0 0l4-4m-4 4l-4-4",
  bolt: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
};

function Skeleton({
  h,
  w,
  mb = 0,
}: {
  h: number;
  w?: number | string;
  mb?: number;
}) {
  return (
    <div
      aria-hidden
      style={{
        height: h,
        width: w ?? "100%",
        marginBottom: mb,
        borderRadius: 12,
        background: `linear-gradient(90deg, ${V.card} 0%, #1a1a1a 50%, ${V.card} 100%)`,
        backgroundSize: "200% 100%",
        animation: "voltShimmer 1.4s ease-in-out infinite",
      }}
    />
  );
}

export default function Dashboard() {
  const { user } = useAuth() as { user: PublicUser | null | undefined };

  const dashboardQ = useQuery<DashboardResp>({ queryKey: ["/api/dashboard"] });
  const { data: dashboard } = dashboardQ;
  const { data: adherence } = useQuery<AdherenceResp>({ queryKey: ["/api/adherence"] });
  const { data: recovery } = useQuery<RecoveryResp>({ queryKey: ["/api/recovery-status"] });
  const profileQ = useQuery<ProfileResp>({ queryKey: ["/api/profile"] });
  const { data: profile } = profileQ;
  const { data: biometrics } = useQuery<Biometric[]>({ queryKey: ["/api/biometrics/me"] });
  const { data: nutritionLogs } = useQuery<NutritionLog[]>({
    queryKey: ["/api/nutrition-logs", { date: todayISO() }],
    queryFn: async () => {
      const r = await fetch(`/api/nutrition-logs?date=${todayISO()}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed nutrition fetch");
      return r.json();
    },
  });
  const { data: supplements } = useQuery<(UserSupplement & { takenToday: boolean })[]>({
    queryKey: ["/api/supplements"],
  });
  // Library of all exercises — needed by the swap dialog so athletes can pick a
  // replacement directly from the home card without leaving the screen.
  const { data: exercisesLib } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  const { toast } = useToast();
  const userProgramId = dashboardQ.data?.activeProgram?.id ?? null;
  const [suppLogError, setSuppLogError] = useState<string | null>(null);
  const logSupplementMutation = useMutation({
    mutationFn: async (supplementId: number) => {
      const res = await apiRequest("POST", `/api/supplements/${supplementId}/log`, {});
      return (await res.json()) as { logged: boolean; alreadyLogged?: boolean; message?: string };
    },
    onMutate: () => { setSuppLogError(null); },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
      if (data.alreadyLogged) {
        setSuppLogError("Already logged today");
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "Could not log supplement";
      setSuppLogError(msg || "Could not log supplement");
    },
  });

  const swapMutation = useMutation({
    mutationFn: async (vars: {
      programExerciseId: number;
      originalExerciseId: number;
      replacementExerciseId: number;
      reason?: string;
    }) => {
      if (!userProgramId) throw new Error("No active program");
      return apiRequest("POST", `/api/user-programs/${userProgramId}/swaps`, vars);
    },
    onSuccess: () => {
      // In-place refresh of the home preview + customize-plan + active program
      // swap history so all surfaces reflect the new lift immediately.
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      if (userProgramId) {
        queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
      }
      toast({ title: "Exercise swapped", description: "Your next session preview is updated." });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Could not swap exercise";
      toast({ title: "Swap failed", description: msg, variant: "destructive" });
    },
  });

  // Revert mutation — clears the swap for a single program exercise so the
  // home preview falls back to the program-default lift. Driven by tapping
  // the "Swapped" badge directly (one-tap revert).
  const revertSwapMutation = useMutation({
    mutationFn: async (vars: { programExerciseId: number; originalName: string }) => {
      if (!userProgramId) throw new Error("No active program");
      return apiRequest(
        "DELETE",
        `/api/user-programs/${userProgramId}/swaps/${vars.programExerciseId}`,
      );
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      if (userProgramId) {
        queryClient.invalidateQueries({ queryKey: ["/api/user-programs", userProgramId, "swaps"] });
      }
      toast({ title: `Reverted to ${vars.originalName}` });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Could not revert swap";
      toast({ title: "Revert failed", description: msg, variant: "destructive" });
    },
  });

  // ── Derived values ───────────────────────────────────────────────
  const firstName = profile?.name?.split(" ")[0] || user?.firstName || "Athlete";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  const dateLabel = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  const readiness = recovery?.readinessScore ?? null;
  const sleepHours = recovery?.factors?.sleep?.value
    ?? (biometrics || []).find(b => b.sleepHours != null)?.sleepHours ?? null;
  const hrvMs = (biometrics || []).find(b => b.hrvMs != null)?.hrvMs ?? null;

  const recoveryColor = readiness == null
    ? V.muted
    : readiness < 40 ? V.red : readiness < 65 ? V.orange : V.green;
  const recoveryLabel = readiness == null
    ? "—"
    : readiness < 40 ? "Low" : readiness < 65 ? "Moderate" : "Optimal";

  const program = dashboard?.program || null;
  const activeProgram = dashboard?.activeProgram || null;
  const todayExercises = dashboard?.todayExercises || [];
  const hasProgram = !!activeProgram;
  const hasWorkoutToday = todayExercises.length > 0;

  // Two-line program title — split on space closest to middle if it fits.
  const programTitle = useMemo(() => {
    if (!program?.name) return ["BUILD", "YOUR PLAN"];
    const upper = program.name.toUpperCase();
    if (upper.length <= 8) return [upper, ""];
    const mid = Math.floor(upper.length / 2);
    let split = upper.indexOf(" ", mid);
    if (split === -1) split = upper.lastIndexOf(" ", mid);
    if (split === -1) return [upper, ""];
    return [upper.slice(0, split).trim(), upper.slice(split + 1).trim()];
  }, [program?.name]);

  // Hero stats from today's exercises (estimated duration & calories).
  const totalSets = todayExercises.reduce((sum, e) => sum + (e.sets || 0), 0);
  const lifts = todayExercises.length;
  const durationMin = lifts > 0 ? Math.max(15, totalSets * 3) : 0;
  const calories = lifts > 0 ? Math.round(durationMin * 7) : 0;

  const phaseTag = useMemo(() => {
    if (!program || !activeProgram) return "Get started · Open a program";
    const type = (program.type || "Strength").replace(/^\w/, c => c.toUpperCase());
    const wk = activeProgram.currentWeek;
    const total = program.totalWeeks || 0;
    const isDeload = total > 0 && wk === total;
    const phase = isDeload ? "Deload" : "Load";
    return total > 0 ? `${type} · Wk ${wk}/${total} · ${phase}` : `${type} · Wk ${wk}`;
  }, [program, activeProgram]);

  const isDeloadWeek = !!(program?.totalWeeks && activeProgram
    && activeProgram.currentWeek === program.totalWeeks);

  // Week strip: Sunday-anchored. Training days are derived from the program
  // PLAN — `daysPerWeek` distributed across the calendar week using a
  // Mon-first spread (1,3,5,2,4,6,0). The plan defines training cadence;
  // any day actually completed this week is also marked as training so the
  // strip reflects real attendance. Today is always highlighted regardless
  // of training status, but training/deload state is tracked separately so
  // a deload training day that is "today" still renders the red dot.
  const weekDays = useMemo(() => {
    const now = new Date();
    const sunday = new Date(now);
    sunday.setHours(0, 0, 0, 0);
    sunday.setDate(now.getDate() - now.getDay());
    const labels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    const dpw = program?.daysPerWeek || 0;

    const trainingIdx = new Set<number>();
    if (dpw > 0) {
      // Plan-driven: Mon, Wed, Fri, Tue, Thu, Sat, Sun rotation gives
      // sensible spreads for any 1..7 daysPerWeek.
      const slots: number[] = [1, 3, 5, 2, 4, 6, 0];
      slots.slice(0, Math.min(dpw, 7)).forEach(i => trainingIdx.add(i));
    }
    // Real completions this week always count as training.
    (dashboard?.completedThisWeek || []).forEach(i => trainingIdx.add(i));

    const todayIdx = now.getDay();
    return labels.map((label, i) => {
      const date = new Date(sunday);
      date.setDate(sunday.getDate() + i);
      const isToday = i === todayIdx;
      const isTraining = trainingIdx.has(i);
      // Track today + training/deload as orthogonal states so deload
      // signaling is preserved when today happens to be a training day.
      const status: "today" | "on" | "rest" | "deload" = isToday
        ? "today"
        : isTraining
          ? (isDeloadWeek ? "deload" : "on")
          : "rest";
      const trainingFlavor: "deload" | "on" | "rest" = isTraining
        ? (isDeloadWeek ? "deload" : "on")
        : "rest";
      return { d: label, n: date.getDate(), s: status, trainingFlavor };
    });
  }, [program?.daysPerWeek, dashboard?.completedThisWeek, isDeloadWeek]);

  // ── Status row: streak + protein ─────────────────────────────────
  const streak = adherence?.currentStreak ?? 0;
  const proteinG = (nutritionLogs || []).reduce((sum, l) => sum + (l.proteinG || 0), 0);
  const proteinTarget = profile?.recommendedProteinG ?? 0;

  // ── Featured supplement (highest-priority active row) ────────────
  const featuredSupp = useMemo(() => {
    const list = (supplements || []).filter(s => s.isActive !== false);
    if (!list.length) return null;
    const notTaken = list.find(s => !s.takenToday);
    return notTaken || list[0];
  }, [supplements]);

  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const stagger = (i: number) => ({
    opacity: on ? 1 : 0,
    transform: on ? "none" : "translateY(18px)",
    transition: `opacity .5s ease ${i * 0.08}s, transform .5s ease ${i * 0.08}s`,
  });

  const [, navigate] = useLocation();
  const openMenu = () => window.dispatchEvent(new Event("volt:open-menu"));

  const initialLoading = (dashboardQ.isLoading && !dashboard)
    || (profileQ.isLoading && !profile);
  if (initialLoading) {
    return (
      <div data-testid="page-home-loading" style={{
        maxWidth: 430, margin: "0 auto", minHeight: "100vh",
        background: V.bg, fontFamily: V.sans, color: V.white, padding: 20,
      }}>
        <Skeleton h={24} w={140} mb={10} />
        <Skeleton h={56} w={220} mb={28} />
        <Skeleton h={20} w={180} mb={10} />
        <Skeleton h={68} w="90%" mb={18} />
        <Skeleton h={52} mb={28} />
        <div style={{ display: "flex", gap: 8, marginBottom: 28 }}>
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} h={56} w={36} />
          ))}
        </div>
        <Skeleton h={22} w={120} mb={12} />
        <div style={{ display: "flex", gap: 12 }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} h={200} w={210} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        .volt-home *{box-sizing:border-box;}
        .volt-home .hscroll{display:flex;gap:12px;overflow-x:auto;padding:0 20px 2px;-ms-overflow-style:none;scrollbar-width:none;}
        .volt-home .hscroll::-webkit-scrollbar{display:none;}
        @keyframes pulseGlow{0%,100%{box-shadow:0 4px 24px ${V.volt}35;}50%{box-shadow:0 4px 32px ${V.volt}65;}}
        @keyframes blink{0%,100%{opacity:1;}50%{opacity:.3;}}
        @keyframes voltShimmer{0%{background-position:200% 0;}100%{background-position:-200% 0;}}
      `}</style>

      <div
        className="volt-home"
        style={{
          maxWidth: 430, margin: "0 auto", minHeight: "100vh",
          background: V.bg, fontFamily: V.sans, color: V.white, overflowX: "hidden",
        }}
        data-testid="page-home"
      >
        {/* ─── HERO ───────────────────────────────────────────── */}
        <div style={{ ...stagger(0), position: "relative", height: 420, overflow: "hidden" }}>
          {/* atmospheric gradient */}
          <div style={{
            position: "absolute", inset: 0,
            background: `
              radial-gradient(ellipse at 25% 0%, #1a2200 0%, transparent 55%),
              radial-gradient(ellipse at 80% 60%, #0d1500 0%, transparent 50%),
              linear-gradient(160deg, #111800 0%, #090909 100%)`,
          }} />
          {/* diagonal rule lines */}
          <svg style={{ position: "absolute", inset: 0, opacity: 0.04 }} width="100%" height="100%" viewBox="0 0 430 420" preserveAspectRatio="none">
            {Array.from({ length: 14 }).map((_, i) => (
              <line key={i} x1={i * 35 - 200} y1={0} x2={i * 35 + 220} y2={420} stroke={V.volt} strokeWidth="1" />
            ))}
          </svg>
          {/* large bolt watermark */}
          <svg style={{ position: "absolute", right: -20, top: 40, opacity: 0.04 }} width="260" height="260" viewBox="0 0 24 24">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill={V.volt} />
          </svg>
          {/* left accent */}
          <div style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
            background: `linear-gradient(180deg,transparent,${V.volt},transparent)`,
          }} />

          {/* top: hamburger + greeting + recovery chip */}
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, padding: "14px 20px 0",
            display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10,
          }}>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", minWidth: 0 }}>
              <button
                type="button"
                onClick={openMenu}
                aria-label="Open menu"
                data-testid="button-open-menu"
                style={{
                  marginTop: 2, width: 38, height: 38, borderRadius: 11,
                  background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,.08)", color: V.white,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", flexShrink: 0,
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.4" strokeLinecap="round">
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="14" y2="17" />
                </svg>
              </button>
              <div style={{ minWidth: 0 }}>
                <div data-testid="text-greeting" style={{
                  fontSize: 11, fontWeight: 600, color: "#444",
                  letterSpacing: 1.8, textTransform: "uppercase",
                }}>
                  {greeting} · {dateLabel}
                </div>
                <div data-testid="text-firstname" style={{
                  fontFamily: V.display, fontSize: 42, color: V.white,
                  letterSpacing: 1, lineHeight: 1, marginTop: 2,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                }}>
                  {firstName}.<span style={{ color: V.volt }}>_</span>
                </div>
              </div>
            </div>
            <div data-testid="chip-recovery" style={{
              background: "rgba(0,0,0,.6)", backdropFilter: "blur(12px)",
              border: `1px solid ${recoveryColor}35`, borderRadius: 22,
              padding: "6px 14px", display: "flex", alignItems: "center", gap: 8, marginTop: 8,
              flexShrink: 0,
            }}>
              <div style={{
                width: 7, height: 7, borderRadius: "50%",
                background: recoveryColor, animation: "blink 1.8s infinite",
              }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: recoveryColor, letterSpacing: 0.5 }}>
                RECOVERY {readiness ?? "—"}
              </span>
            </div>
          </div>

          {/* bottom: program title + stats + CTA — or empty state */}
          <div style={{
            position: "absolute", bottom: 0, left: 0, right: 0, padding: "0 20px 22px",
            background: "linear-gradient(180deg,transparent,rgba(9,9,9,.95) 80%)",
          }}>
            {hasProgram ? (
              <>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <span data-testid="badge-phase" style={{
                    background: `${V.volt}18`, border: `1px solid ${V.volt}35`, borderRadius: 20,
                    padding: "3px 12px", fontSize: 10, fontWeight: 700, color: V.volt,
                    letterSpacing: 1.2, textTransform: "uppercase",
                  }}>{phaseTag}</span>
                  {isDeloadWeek && (
                    <span data-testid="badge-deload" style={{
                      background: `${V.red}18`, border: `1px solid ${V.red}40`, borderRadius: 20,
                      padding: "3px 12px", fontSize: 10, fontWeight: 700, color: V.red,
                      letterSpacing: 1.2, textTransform: "uppercase",
                    }}>Deload week</span>
                  )}
                </div>
                <div data-testid="text-program-line1" style={{
                  fontFamily: V.display, fontSize: 60, color: V.white,
                  letterSpacing: 2, lineHeight: 0.88,
                }}>{programTitle[0]}</div>
                {programTitle[1] && (
                  <div data-testid="text-program-line2" style={{
                    fontFamily: V.display, fontSize: 60, color: V.volt,
                    letterSpacing: 2, lineHeight: 0.88, marginBottom: 14,
                  }}>{programTitle[1]}</div>
                )}
                {!programTitle[1] && <div style={{ marginBottom: 14 }} />}
                <div style={{ display: "flex", gap: 24, marginBottom: 18 }}>
                  {[
                    [String(lifts), "LIFTS", "stat-lifts"],
                    [String(totalSets), "SETS", "stat-sets"],
                    [`${durationMin} MIN`, "DURATION", "stat-duration"],
                    [`~${calories}`, "CALORIES", "stat-calories"],
                  ].map(([v, l, tid]) => (
                    <div key={l} data-testid={tid}>
                      <div style={{ fontFamily: V.display, fontSize: 24, color: V.white, lineHeight: 1 }}>{v}</div>
                      <div style={{ fontSize: 9, fontWeight: 700, color: "#444", letterSpacing: 1, textTransform: "uppercase" }}>{l}</div>
                    </div>
                  ))}
                </div>
                <Link href="/workout">
                  <button
                    data-testid="button-start-workout"
                    style={{
                      width: "100%", height: 52, borderRadius: 14,
                      background: V.volt, border: "none", cursor: "pointer",
                      fontFamily: V.display, fontSize: 22, letterSpacing: 2.5, color: V.bg,
                      animation: hasWorkoutToday ? "pulseGlow 2.5s ease-in-out infinite" : "none",
                    }}
                  >
                    {hasWorkoutToday ? "START WORKOUT" : "OPEN WORKOUT"}
                  </button>
                </Link>
              </>
            ) : (
              <div data-testid="empty-no-program">
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <span style={{
                    background: `${V.volt}18`, border: `1px solid ${V.volt}35`, borderRadius: 20,
                    padding: "3px 12px", fontSize: 10, fontWeight: 700, color: V.volt,
                    letterSpacing: 1.2, textTransform: "uppercase",
                  }}>Get started</span>
                </div>
                <div style={{
                  fontFamily: V.display, fontSize: 56, color: V.white,
                  letterSpacing: 2, lineHeight: 0.9,
                }}>NO PROGRAM</div>
                <div style={{
                  fontFamily: V.display, fontSize: 56, color: V.volt,
                  letterSpacing: 2, lineHeight: 0.9, marginBottom: 12,
                }}>YET</div>
                <div style={{
                  fontSize: 13, color: V.muted, marginBottom: 18, lineHeight: 1.5, maxWidth: 320,
                }}>
                  Pick a program from the library, or generate one tailored to your goals.
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <Link href="/programs" style={{ flex: 1 }}>
                    <button
                      data-testid="button-browse-programs"
                      style={{
                        width: "100%", height: 50, borderRadius: 14,
                        background: V.volt, border: "none", cursor: "pointer",
                        fontFamily: V.display, fontSize: 16, letterSpacing: 2, color: V.bg,
                      }}
                    >BROWSE PROGRAMS</button>
                  </Link>
                  <Link href="/ai-program" style={{ flex: 1 }}>
                    <button
                      data-testid="button-ai-program"
                      style={{
                        width: "100%", height: 50, borderRadius: 14,
                        background: "transparent", border: `1.5px solid ${V.volt}`, cursor: "pointer",
                        fontFamily: V.display, fontSize: 16, letterSpacing: 2, color: V.volt,
                      }}
                    >GENERATE WITH AI</button>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ─── WEEK STRIP ─────────────────────────────────────── */}
        {hasProgram && (
          <div style={{ ...stagger(1), padding: "18px 20px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              {weekDays.map((w, i) => {
                const today = w.s === "today";
                // Today's pill is always VOLT color. The dot beneath uses
                // `trainingFlavor` so deload signaling (red) is preserved
                // even when the deload training day happens to be today.
                const todayBg = V.volt;
                const dotColor =
                  w.trainingFlavor === "deload" ? V.red
                    : w.trainingFlavor === "on" ? V.volt
                      : "transparent";
                const dotVisible = w.trainingFlavor !== "rest";
                return (
                  <div key={i} data-testid={`day-${w.d.toLowerCase()}`} style={{
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 7,
                  }}>
                    <span style={{
                      fontSize: 10, fontWeight: 700,
                      color: today ? todayBg : "#444",
                      textTransform: "uppercase", letterSpacing: 0.8,
                    }}>{w.d}</span>
                    <div style={{
                      width: 34, height: 34, borderRadius: 10,
                      background: today ? todayBg : "transparent",
                      border: `1.5px solid ${today ? todayBg : "#252525"}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      boxShadow: today ? `0 0 14px ${todayBg}55` : "none",
                    }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: today ? V.bg : "#444" }}>{w.n}</span>
                    </div>
                    <div style={{
                      width: 5, height: 5, borderRadius: "50%",
                      background: dotColor, opacity: dotVisible ? 1 : 0,
                    }} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── EXERCISES ──────────────────────────────────────── */}
        {hasWorkoutToday && (
          <>
            <div style={{
              ...stagger(2), padding: "22px 20px 10px",
              display: "flex", justifyContent: "space-between", alignItems: "baseline",
            }}>
              <span style={{ fontFamily: V.display, fontSize: 22, letterSpacing: 1 }}>EXERCISES</span>
              <span data-testid="text-lift-count" style={{ fontSize: 12, fontWeight: 600, color: V.volt }}>
                {lifts} {lifts === 1 ? "lift" : "lifts"}
              </span>
            </div>
            <div className="hscroll" style={{ ...stagger(3), paddingBottom: 18 }} data-testid="list-exercises">
              {todayExercises.map((ex, i) => {
                const sil = muscleToSilhouette(ex.muscleGroup);
                const reps = parseRepsHigh(ex.reps);
                // Cards only render when hasWorkoutToday is true, but be
                // explicit in case server ever returns exercises without an
                // active program (e.g. preview/demo data) — fall back to /programs.
                const cardHref = hasProgram ? "/workout" : "/programs";
                // The dialog needs the *original* program exercise as the
                // anchor (so its `alternatives` list and muscleGroup drive the
                // recommendations), even when the home preview already shows
                // a swapped lift.
                const originalExerciseId = ex.originalExerciseId ?? ex.exerciseId;
                const originalEx = exercisesLib?.find(e => e.id === originalExerciseId);
                // The swap dialog requires the library exercise + an active
                // program. If either is missing (rare: lib still loading or
                // demo/no-program data), fall back to a deep-link so the
                // affordance never goes inert.
                const canSwapInPlace = !!originalEx && !!userProgramId && !!exercisesLib;
                return (
                  <div
                    key={ex.id}
                    data-testid={`card-exercise-${ex.id}`}
                    onClick={() => navigate(cardHref)}
                    role="link"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter") navigate(cardHref); }}
                    style={{
                      width: 210, height: 200, borderRadius: 18, overflow: "hidden",
                      position: "relative", flexShrink: 0, cursor: "pointer",
                      boxShadow: "0 8px 32px rgba(0,0,0,.7)",
                    }}
                  >
                    <Silhouette type={sil.type} />
                    <div style={{
                      position: "absolute", top: 12, left: 12,
                      background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                      border: `1px solid ${sil.accent}30`, borderRadius: 20,
                      padding: "3px 10px", fontSize: 10, fontWeight: 700,
                      color: sil.accent, letterSpacing: 1, textTransform: "uppercase",
                    }}>
                      {ex.muscleGroup}
                    </div>
                    {/* "Swapped" indicator — tap to revert to the
                        program-default lift in one action. Stops event
                        propagation so the parent card-tap doesn't navigate
                        to /workout and so the swap dialog never opens.
                        Pending state is scoped to the badge that was
                        actually tapped (via `variables.programExerciseId`)
                        so other swapped badges stay tappable. */}
                    {ex.isSwapped && (() => {
                      const isThisReverting =
                        revertSwapMutation.isPending &&
                        revertSwapMutation.variables?.programExerciseId === ex.id;
                      return (
                        <button
                          type="button"
                          aria-label={`Revert to ${originalEx?.name ?? "original lift"}`}
                          title={originalEx?.name ? `Tap to revert to ${originalEx.name}` : "Tap to revert"}
                          data-testid={`badge-swapped-${ex.id}`}
                          disabled={isThisReverting}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (isThisReverting) return;
                            revertSwapMutation.mutate({
                              programExerciseId: ex.id,
                              originalName: originalEx?.name ?? "original lift",
                            });
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{
                            position: "absolute",
                            top: 48, right: 10,
                            background: "rgba(0,0,0,.55)",
                            backdropFilter: "blur(8px)",
                            border: `1px solid ${V.volt}40`,
                            borderRadius: 14,
                            padding: "2px 8px",
                            fontSize: 9,
                            fontWeight: 700,
                            color: V.volt,
                            letterSpacing: 1,
                            textTransform: "uppercase",
                            cursor: isThisReverting ? "default" : "pointer",
                            opacity: isThisReverting ? 0.6 : 1,
                            fontFamily: "inherit",
                          }}
                        >
                          {isThisReverting ? "Reverting…" : "Swapped"}
                        </button>
                      );
                    })()}
                    {/* Swap affordance — clickable area is wrapped in a div
                        that swallows propagation so the parent card-tap doesn't
                        navigate to /workout when the dialog opens. */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      style={{ position: "absolute", top: 10, right: 10 }}
                    >
                      {canSwapInPlace && originalEx ? (
                        <ExerciseSwapDialog
                          programExerciseId={ex.id}
                          originalExercise={originalEx}
                          allExercises={exercisesLib!}
                          isSwapped={!!ex.isSwapped}
                          onSwap={(newId, reason) => {
                            swapMutation.mutate({
                              programExerciseId: ex.id,
                              originalExerciseId: originalExerciseId,
                              replacementExerciseId: newId,
                              reason,
                            });
                          }}
                          trigger={
                            <button
                              type="button"
                              aria-label="Swap exercise"
                              data-testid={`button-swap-${ex.id}`}
                              style={{
                                width: 30, height: 30, borderRadius: 9,
                                background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                                border: "1px solid rgba(255,255,255,.1)", padding: 0,
                                display: "flex", alignItems: "center", justifyContent: "center",
                                cursor: "pointer", color: V.white,
                              }}
                            >
                              <Ico d={I.swap} size={14} color={V.white} />
                            </button>
                          }
                        />
                      ) : (
                        <button
                          type="button"
                          aria-label="Swap exercise"
                          data-testid={`button-swap-${ex.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate(`/customize-plan?swap=${ex.id}`);
                          }}
                          style={{
                            width: 30, height: 30, borderRadius: 9,
                            background: "rgba(0,0,0,.55)", backdropFilter: "blur(8px)",
                            border: "1px solid rgba(255,255,255,.1)", padding: 0,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            cursor: "pointer", color: V.white,
                          }}
                        >
                          <Ico d={I.swap} size={14} color={V.white} />
                        </button>
                      )}
                    </div>
                      <div style={{
                        position: "absolute", top: 46, left: 12,
                        width: 26, height: 26, borderRadius: 7, background: sil.accent,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <span style={{ fontFamily: V.display, fontSize: 15, color: V.bg, lineHeight: 1 }}>{i + 1}</span>
                      </div>
                      <div style={{ position: "absolute", bottom: 12, left: 14, right: 14 }}>
                        <div style={{
                          fontFamily: V.display, fontSize: 20, color: V.white,
                          letterSpacing: 0.5, lineHeight: 1.1,
                          overflow: "hidden", textOverflow: "ellipsis",
                          display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                        }}>
                          {ex.name}
                        </div>
                        {/* Original lift label — only renders when swapped and
                            the original library entry differs in name from the
                            current lift, so un-swapped cards reserve no space
                            and the subtitle never echoes the active name. */}
                        {ex.isSwapped && originalEx && originalEx.name !== ex.name && (
                          <div
                            data-testid={`text-swapped-from-${ex.id}`}
                            style={{
                              fontSize: 10, color: "rgba(255,255,255,.5)",
                              marginTop: 2, fontWeight: 500, fontStyle: "italic",
                              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                            }}
                          >
                            Swapped from {originalEx.name}
                          </div>
                        )}
                        <div style={{ fontSize: 12, color: "rgba(255,255,255,.55)", marginTop: 3, fontWeight: 500 }}>
                          {ex.sets} × {reps}
                        </div>
                      </div>
                    </div>
                );
              })}
            </div>
          </>
        )}

        {/* ─── TODAY'S STATUS ─────────────────────────────────── */}
        <div style={{
          ...stagger(4), padding: "4px 20px 0",
          display: "flex", justifyContent: "space-between", alignItems: "baseline",
        }}>
          <span style={{ fontFamily: V.display, fontSize: 22, letterSpacing: 1 }}>TODAY'S STATUS</span>
        </div>

        <div style={{ ...stagger(5), display: "flex", gap: 10, padding: "12px 20px 0" }}>
          {/* readiness card */}
          <div data-testid="card-readiness" style={{
            flex: 1.5, background: V.card, border: `1px solid ${V.border}`, borderRadius: 18,
            padding: 16, position: "relative", overflow: "hidden",
          }}>
            <div style={{
              position: "absolute", top: 0, left: 0, right: 0, height: 2,
              background: `linear-gradient(90deg,${recoveryColor}80,transparent)`,
            }} />
            <div style={{
              fontSize: 10, fontWeight: 700, color: V.muted,
              textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 12,
            }}>Readiness</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ position: "relative", width: 72, height: 72, flexShrink: 0 }}>
                <Ring value={readiness} />
                <div style={{
                  position: "absolute", top: "50%", left: "50%",
                  transform: "translate(-50%,-42%)", textAlign: "center",
                }}>
                  <div data-testid="text-readiness-score" style={{ fontFamily: V.display, fontSize: 22, color: recoveryColor, lineHeight: 1 }}>
                    {readiness ?? "—"}
                  </div>
                  <div style={{ fontSize: 9, color: V.dim }}>/ 100</div>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: V.white, lineHeight: 1.2 }}>{recoveryLabel}</div>
                <div style={{ fontSize: 11, color: V.muted, marginTop: 4, lineHeight: 1.5 }}>
                  {hrvMs != null ? `HRV ${Math.round(hrvMs)} ms` : "HRV —"}<br />
                  {sleepHours != null ? `Sleep ${sleepHours.toFixed(1)} h` : "Sleep —"}
                </div>
              </div>
            </div>
          </div>

          {/* streak + protein column */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
            <div data-testid="card-streak" style={{
              flex: 1, background: V.card, border: `1px solid ${V.border}`, borderRadius: 18,
              padding: 14, position: "relative", overflow: "hidden",
            }}>
              <div style={{
                position: "absolute", top: 0, left: 0, right: 0, height: 2,
                background: `linear-gradient(90deg,${V.orange}80,transparent)`,
              }} />
              <div style={{
                fontSize: 9, fontWeight: 700, color: V.muted,
                textTransform: "uppercase", letterSpacing: 1.1, marginBottom: 4,
              }}>Streak</div>
              <div style={{ fontFamily: V.display, fontSize: 32, color: V.orange, lineHeight: 1 }}>{streak}</div>
              <div style={{ fontSize: 11, color: V.muted }}>{streak === 1 ? "day" : "days"}</div>
            </div>
            <div data-testid="card-protein" style={{
              flex: 1, background: V.card, border: `1px solid ${V.border}`, borderRadius: 18,
              padding: 14, position: "relative", overflow: "hidden",
            }}>
              <div style={{
                position: "absolute", top: 0, left: 0, right: 0, height: 2,
                background: `linear-gradient(90deg,${V.blue}80,transparent)`,
              }} />
              <div style={{
                fontSize: 9, fontWeight: 700, color: V.muted,
                textTransform: "uppercase", letterSpacing: 1.1, marginBottom: 4,
              }}>Protein</div>
              <div style={{ fontFamily: V.display, fontSize: 32, color: V.blue, lineHeight: 1 }}>
                {Math.round(proteinG)}
              </div>
              <div style={{ fontSize: 11, color: V.muted }}>
                {proteinTarget > 0 ? `of ${proteinTarget}g` : "g today"}
              </div>
            </div>
          </div>
        </div>

        {/* ─── SUPPLEMENT ─────────────────────────────────────── */}
        {featuredSupp && (() => {
          const taken = featuredSupp.takenToday;
          const timing = featuredSupp.timing?.trim() || "";
          const headline = taken
            ? "Taken today"
            : timing
              ? `Take ${timing.toLowerCase()}`
              : "Take today";
          const detailParts = [
            featuredSupp.dose,
            featuredSupp.schedule,
            featuredSupp.notes,
          ].filter((s): s is string => !!s && s.trim().length > 0);
          const accent = taken ? V.green : V.blue;
          const pending = logSupplementMutation.isPending;
          const headlineText = taken
            ? "Taken today ✓"
            : pending
              ? "Logging…"
              : headline;
          const handleTap = () => {
            if (taken || pending) return;
            logSupplementMutation.mutate(featuredSupp.id);
          };
          return (
            <div style={{ margin: "12px 20px 24px" }}>
              <button
                type="button"
                onClick={handleTap}
                disabled={taken || pending}
                data-testid={`card-supplement-${featuredSupp.id}`}
                aria-label={taken ? `${featuredSupp.name} taken today` : `Mark ${featuredSupp.name} as taken`}
                style={{
                  ...stagger(6),
                  width: "100%",
                  textAlign: "left",
                  background: "#0c0c16", border: `1px solid ${accent}20`, borderRadius: 18,
                  padding: "16px 18px", display: "flex", alignItems: "center", gap: 14,
                  cursor: taken ? "default" : pending ? "progress" : "pointer",
                  opacity: pending ? 0.85 : 1,
                  font: "inherit", color: "inherit",
                }}
              >
                <div style={{
                  width: 42, height: 42, borderRadius: 12, flexShrink: 0,
                  background: `${accent}15`, border: `1px solid ${accent}30`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <Ico d={I.bolt} size={18} color={accent} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 10, fontWeight: 700, color: accent,
                    textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 3,
                  }}>{featuredSupp.name}</div>
                  <div
                    data-testid={`text-supplement-headline-${featuredSupp.id}`}
                    style={{ fontSize: 14, fontWeight: 600, color: V.white }}
                  >
                    {headlineText}
                  </div>
                  {detailParts.length > 0 && (
                    <div
                      data-testid={`text-supplement-detail-${featuredSupp.id}`}
                      style={{
                        fontSize: 11, color: V.muted, marginTop: 2,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      }}
                    >
                      {detailParts.join(" · ")}
                    </div>
                  )}
                  {featuredSupp.insightText && (
                    <div
                      data-testid={`text-supplement-insight-${featuredSupp.id}`}
                      style={{
                        fontSize: 11, color: accent, marginTop: 4, fontWeight: 600,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      }}
                    >
                      {featuredSupp.insightText}
                    </div>
                  )}
                </div>
                {taken ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                    stroke={accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12l5 5L20 7" />
                  </svg>
                ) : (
                  <div style={{
                    fontSize: 10, fontWeight: 700, color: accent,
                    textTransform: "uppercase", letterSpacing: 1, whiteSpace: "nowrap",
                  }}>
                    {pending ? "…" : "Tap to log"}
                  </div>
                )}
              </button>
              {suppLogError && (
                <div
                  data-testid={`text-supplement-error-${featuredSupp.id}`}
                  style={{
                    marginTop: 8, fontSize: 11, color: "#ff8a8a",
                    paddingLeft: 4,
                  }}
                  role="alert"
                >
                  {suppLogError}
                </div>
              )}
            </div>
          );
        })()}

        {/* spacer so global bottom nav doesn't overlap last card */}
        <div style={{ height: 12 }} />
      </div>
    </>
  );
}
