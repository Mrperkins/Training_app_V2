/**
 * client/src/pages/programs.tsx
 *
 * Page: Programs. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { useState, useMemo, useEffect, type CSSProperties, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import ExercisesPage from "@/pages/exercises";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, tint } from "@/lib/volt";
import type { Program, UserProgram, UserProfile, WorkoutLog } from "@shared/schema";
import { PATHWAYS, type PathwayKey, pathwayMatchesText, pathwayInk } from "@shared/pathways";
import { programMetaFor, type ProgramMeta } from "@shared/catalog/programs";
import { tokensFromLabels, hasEquipment } from "@shared/equipment";

// ─── Pathway compatibility (server-side screen) ─────────────────────────
// One row per program for the caller's active pathway. `conflicts` lists
// every distinct exercise in the program that `exerciseConflictsWithPathway`
// flagged, with the matched contraindication phrase so the expand panel
// can show *why* each lift is restricted.
interface PathwayCompatibilityResponse {
  pathway: PathwayKey | null;
  programs: Record<
    string,
    {
      programId: number;
      totalExercises: number;
      conflicts: Array<{ exerciseId: number; exerciseName: string; phrase: string }>;
    }
  >;
}

import programPowerbuilding from "../assets/images/program-powerbuilding.webp";
import programFullbody from "../assets/images/program-fullbody.webp";
import programUpperlower from "../assets/images/program-upperlower.webp";
import programBodypart from "../assets/images/program-bodypart.webp";

// ─── Local design tokens — mirror Progress page palette over Aithōs ──────
const D = {
  bg: C.ink,
  card: C.ink2,
  card2: C.ink3,
  border: C.seam,
  border2: C.seamB,

  volt: C.volt,
  white: C.t1,
  off: C.t2,
  soft: C.t3,
  muted: C.t4,

  red: C.crimson,
  orange: C.amber,
  blue: C.sapphire,
  green: C.emerald,
  purple: C.orchid,

  disp: "var(--font-display)",
  sans: "var(--font-sans)",
};

// ─── Static program metadata (parallel to programs.tsx today) ──────────
const PROGRAM_IMAGES: Record<string, string> = {
  powerbuilding: programPowerbuilding,
  fundamentals_fullbody: programFullbody,
  fundamentals_upper_lower: programUpperlower,
  fundamentals_bodypart: programBodypart,
};
const PROGRAM_GOAL: Record<string, string> = {
  powerbuilding: "BUILD STRENGTH",
  fundamentals_fullbody: "GET FIT",
  fundamentals_upper_lower: "BUILD MUSCLE",
  fundamentals_bodypart: "GET LEAN",
};
const PROGRAM_SUBTITLE: Record<string, string> = {
  powerbuilding: "Strength meets size",
  fundamentals_fullbody: "Train every muscle, every session",
  fundamentals_upper_lower: "Upper / lower, four days a week",
  fundamentals_bodypart: "Maximum volume per muscle",
};
const PROGRAM_ACCENT: Record<string, string> = {
  powerbuilding: D.volt,
  fundamentals_fullbody: D.green,
  fundamentals_upper_lower: D.blue,
  fundamentals_bodypart: D.orange,
};

// Typed, client-side program-type → pathway affinity map. Used as a
// fallback when a row in `programs` predates task #225 and still has a
// null `pathway` column (e.g. user-imported / custom programs). For the
// seeded catalog, `programs.pathway` is populated and takes precedence.
const PROGRAM_PATHWAY_AFFINITY: Record<string, PathwayKey[]> = {
  powerbuilding: ["hypertrophy", "recomp"],
  fundamentals_fullbody: ["fatLoss", "recomp"],
  fundamentals_upper_lower: ["hypertrophy", "recomp"],
  fundamentals_bodypart: ["hypertrophy", "fatLoss"],
  recomp: ["recomp", "fatLoss"],
  hypertrophy: ["hypertrophy", "recomp"],
};

function programMatchesPathway(
  program: Program,
  pathway: PathwayKey | null,
): boolean {
  if (!pathway) return false;
  // Prefer the per-row pathway tag when present (set on every seeded
  // catalog program by server/seed.ts). Fall back to the type→affinity
  // table for legacy rows that haven't been backfilled.
  if (program.pathway) {
    return program.pathway === pathway;
  }
  return (PROGRAM_PATHWAY_AFFINITY[program.type] ?? []).includes(pathway);
}

// ─── Backend types ─────────────────────────────────────────────────────
interface EnrichedAssignment {
  id: number;
  programId: number | null;
  programName: string | null;
  customWorkoutJson: { exercises: Array<{ name: string; sets: number; reps: string; rpe: number }> } | null;
  note: string | null;
  isActive: boolean;
  seenByClient: boolean;
  assignedAt: string | null;
  coachName: string;
}

// ─── Card shell — copy of Progress page's ProgCard ─────────────────────
function ProgCard({
  accent,
  open,
  onToggle,
  children,
  testId,
  style,
}: {
  accent: string;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
  testId?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        background: D.card,
        border: `1px solid ${open ? tint(accent, 31) : D.border}`,
        borderRadius: 18,
        overflow: "hidden",
        position: "relative",
        transition: "border-color .2s",
        ...style,
      }}
      data-testid={testId}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: `linear-gradient(90deg,${tint(accent, 50)},transparent)`,
          pointerEvents: "none",
        }}
      />
      <div style={{ cursor: onToggle ? "pointer" : "default" }} onClick={onToggle}>
        {children}
      </div>
    </div>
  );
}

// ─── Hero stat strip cell ──────────────────────────────────────────────
function HeroStat({
  val,
  sub,
  color,
  borderRight,
  testId,
}: {
  val: ReactNode;
  sub: string;
  color: string;
  borderRight: boolean;
  testId: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        padding: "12px 8px",
        textAlign: "center",
        borderRight: borderRight ? `1px solid ${D.border2}` : "none",
      }}
      data-testid={testId}
    >
      <div style={{ fontFamily: D.disp, fontSize: 22, color, lineHeight: 1 }}>{val}</div>
      <div
        style={{
          fontSize: 9,
          fontWeight: 600,
          color: D.muted,
          textTransform: "uppercase",
          letterSpacing: 0.7,
          marginTop: 2,
        }}
      >
        {sub}
      </div>
    </div>
  );
}

// ─── Section title — Progress page style ───────────────────────────────
const SectionTitle = ({ children, testId }: { children: ReactNode; testId?: string }) => (
  <div
    style={{
      fontFamily: "var(--font-mono, ui-monospace, monospace)",
      fontSize: 11,
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      fontWeight: 500,
      marginBottom: 10,
      color: "var(--t3)",
    }}
    data-testid={testId}
  >
    {children}
  </div>
);

const Chev = ({ open, color = D.muted }: { open: boolean; color?: string }) => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2.5}
    strokeLinecap="round"
    style={{
      transform: open ? "rotate(180deg)" : "none",
      transition: "transform .2s",
      flexShrink: 0,
    }}
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

// ─── Coach assignments expandable card ─────────────────────────────────
function CoachAssignments() {
  const [openId, setOpenId] = useState<number | null>(null);

  const { data: assignments } = useQuery<EnrichedAssignment[]>({
    queryKey: ["/api/me/assignments"],
  });

  const seenMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/me/assignments/${id}/seen`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/me/assignments"] });
    },
  });

  const active = assignments?.filter((a) => a.isActive) ?? [];
  if (!active.length) return null;

  return (
    <div style={{ marginBottom: 18 }}>
      <SectionTitle testId="title-coach-assignments">FROM YOUR COACH</SectionTitle>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {active.map((a) => {
          const isOpen = openId === a.id;
          const exercises = a.customWorkoutJson?.exercises || [];
          const hasExercises = exercises.length > 0;
          return (
            <ProgCard
              key={a.id}
              accent={D.orange}
              open={isOpen}
              onToggle={hasExercises ? () => setOpenId(isOpen ? null : a.id) : undefined}
              testId={`card-coach-assignment-${a.id}`}
              style={{ borderLeft: `2px solid ${D.orange}` }}
            >
              <div style={{ padding: 14 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: D.orange,
                        textTransform: "uppercase",
                        letterSpacing: 1.2,
                        marginBottom: 4,
                      }}
                    >
                      {a.programId ? "Coach Program" : "Custom Workout"}
                      {!a.seenByClient && (
                        <span
                          style={{
                            marginLeft: 8,
                            background: D.orange,
                            color: "#000",
                            fontSize: 9,
                            fontWeight: 800,
                            letterSpacing: 1.5,
                            padding: "2px 6px",
                            borderRadius: 4,
                          }}
                        >
                          NEW
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        color: D.white,
                        fontFamily: "var(--font-display)",
                        fontSize: 18,
                        fontWeight: 700,
                        lineHeight: 1.1,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      data-testid={`text-coach-assignment-name-${a.id}`}
                    >
                      {a.programName || "Custom Workout"}
                    </div>
                    <div
                      style={{
                        color: D.muted,
                        fontSize: 10,
                        marginTop: 3,
                        fontFamily: D.sans,
                      }}
                    >
                      From {a.coachName}
                    </div>
                    {a.note && (
                      <div
                        style={{
                          color: tint(D.orange, 70),
                          fontSize: 11,
                          fontStyle: "italic",
                          marginTop: 6,
                          fontFamily: D.sans,
                        }}
                      >
                        “{a.note}”
                      </div>
                    )}
                  </div>
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}
                  >
                    {!a.seenByClient && (
                      <button aria-label="Mark seen"
                        onClick={(e) => {
                          e.stopPropagation();
                          seenMutation.mutate(a.id);
                        }}
                        data-testid={`button-mark-seen-${a.id}`}
                        style={{
                          width: 28,
                          height: 28,
                          background: tint(D.orange, 10),
                          border: `1px solid ${tint(D.orange, 25)}`,
                          borderRadius: 6,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Ic n="check" sz={14} col={D.orange} />
                      </button>
                    )}
                    {hasExercises && <Chev open={isOpen} color={D.orange} />}
                  </div>
                </div>
              </div>
              {isOpen && hasExercises && (
                <div
                  style={{
                    borderTop: `1px solid ${tint(D.orange, 18)}`,
                    padding: "10px 14px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {exercises.map((ex, i) => (
                    <div
                      key={i}
                      data-testid={`row-exercise-${a.id}-${i}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontSize: 11,
                        fontFamily: D.sans,
                      }}
                    >
                      <span style={{ color: D.off, fontWeight: 500 }}>{ex.name}</span>
                      <span style={{ color: D.muted, fontVariantNumeric: "tabular-nums" }}>
                        {ex.sets} × {ex.reps} · RPE {ex.rpe}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </ProgCard>
          );
        })}
      </div>
    </div>
  );
}

// ─── Side-tile (AI Builder / Rehab Intake) ─────────────────────────────
const META_ACCENT: Record<ProgramMeta["accent"], string> = {
  volt: D.volt, emerald: D.green, sapphire: D.blue, amber: D.orange, orchid: D.purple, crimson: D.red,
};

// Typographic hero for templates without photography: accent wash, a
// big sessions-per-week numeral.
function ProgramArt({ program, accent }: { program: Program; accent: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        background: `radial-gradient(120% 120% at 100% 0%, ${tint(accent, 34)} 0%, transparent 55%), radial-gradient(90% 80% at 0% 100%, ${tint(accent, 14)} 0%, transparent 60%), ${D.card2}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `repeating-linear-gradient(135deg, ${tint(accent, 8)} 0 1px, transparent 1px 14px)`,
          opacity: 0.7,
        }}
      />
      <div
        style={{
          position: "absolute",
          right: 18,
          top: "50%",
          transform: "translateY(-58%)",
          fontFamily: "var(--font-display)",
          fontSize: 88,
          fontWeight: 800,
          lineHeight: 0.8,
          color: tint(accent, 45),
          letterSpacing: "-0.04em",
          textAlign: "right",
        }}
      >
        {program.daysPerWeek}
        <div style={{ fontSize: 11, letterSpacing: 2.4, fontWeight: 700, color: tint(accent, 75), marginTop: 6, textTransform: "uppercase" }}>
          days / wk
        </div>
      </div>
    </div>
  );
}

function SideTile({
  accent,
  icon,
  label,
  title,
  subtitle,
  onClick,
  testId,
}: {
  accent: string;
  icon: string;
  label: string;
  title: string;
  subtitle: string;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      onClick={onClick}
      data-testid={testId}
      style={{
        width: "100%",
        textAlign: "left",
        background: D.card,
        border: `1px solid ${D.border}`,
        borderLeft: `2px solid ${accent}`,
        borderRadius: 14,
        padding: "14px 14px",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 12,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: `linear-gradient(90deg,${tint(accent, 50)},transparent)`,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          width: 40,
          height: 40,
          background: tint(accent, 10),
          border: `1px solid ${tint(accent, 22)}`,
          borderRadius: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Ic n={icon} sz={18} col={accent} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 9,
            fontWeight: 700,
            color: accent,
            textTransform: "uppercase",
            letterSpacing: 1.2,
            marginBottom: 3,
          }}
        >
          {label}
        </div>
        <div
          style={{
            color: D.white,
            fontFamily: "var(--font-display)",
            fontSize: 16,
            fontWeight: 700,
            lineHeight: 1.1,
          }}
        >
          {title}
        </div>
        <div
          style={{
            color: D.muted,
            fontSize: 10.5,
            marginTop: 3,
            fontFamily: D.sans,
            lineHeight: 1.3,
          }}
        >
          {subtitle}
        </div>
      </div>
      <Ic n="chevR" sz={14} col={D.muted} />
    </button>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────
type LibraryTab = "programs" | "exercises";

function readTabFromUrl(): LibraryTab {
  if (typeof window === "undefined") return "programs";
  // Hash-routed builds (the static preview) carry the query inside the hash.
  const hashQuery = window.location.hash.includes("?") ? window.location.hash.slice(window.location.hash.indexOf("?")) : "";
  const q = new URLSearchParams(window.location.search).get("tab") ?? new URLSearchParams(hashQuery).get("tab");
  return q === "exercises" ? "exercises" : "programs";
}

export default function Programs() {
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<LibraryTab>(() => readTabFromUrl());

  // Keep tab synced with the URL when navigation happens elsewhere
  // (e.g. /exercises redirects to /programs?tab=exercises while this
  // page is already mounted).
  useEffect(() => {
    const sync = () => setTab(readTabFromUrl());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const onSelectTab = (next: LibraryTab) => {
    setTab(next);
    const url = next === "exercises" ? "/programs?tab=exercises" : "/programs";
    setLocation(url);
  };

  const TabBar = (
    <div
      data-testid="nav-library-tabs"
      style={{
        position: "sticky", top: 0, zIndex: 45,
        display: "flex",
        background: tint(D.bg, 94),
        backdropFilter: "blur(18px) saturate(180%)",
        WebkitBackdropFilter: "blur(18px) saturate(180%)",
        borderBottom: `1px solid ${D.border}`,
        maxWidth: 512,
        margin: "0 auto",
      }}
    >
      {[
        { id: "programs" as const, label: "Programs" },
        { id: "exercises" as const, label: "Exercises" },
      ].map(t => {
        const isActive = tab === t.id;
        return (
          <button
            key={t.id}
            onClick={() => onSelectTab(t.id)}
            data-testid={`tab-${t.id}`}
            style={{
              flex: 1,
              padding: "12px 4px 10px",
              fontSize: 11, fontWeight: 700,
              letterSpacing: 1.1, textTransform: "uppercase",
              background: isActive ? tint(D.volt, 5) : "transparent",
              color: isActive ? D.volt : D.muted,
              border: "none",
              borderBottom: `2px solid ${isActive ? D.volt : "transparent"}`,
              cursor: "pointer",
              transition: "color 120ms, background 120ms",
              fontFamily: D.sans,
            }}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );

  if (tab === "exercises") {
    return (
      <div style={{ background: D.bg, minHeight: "100vh" }} data-testid="page-library-exercises">
        {TabBar}
        <ExercisesPage />
      </div>
    );
  }

  return (
    <>
      {TabBar}
      <ProgramsTabContent />
    </>
  );
}

function ProgramsTabContent() {
  const [, setLocation] = useLocation();

  const { data: programs, isLoading } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: activeProgram } = useQuery<UserProgram | null>({
    queryKey: ["/api/active-program"],
  });

  // User profile — needed to surface the pathway advisory above the program
  // catalog when the athlete is on a clinical pathway (rehab/postpartum) so
  // they understand catalog programs may include contraindicated movements.
  const { data: userProfile } = useQuery<UserProfile | null>({
    queryKey: ["/api/profile"],
  });
  const userPathway = (userProfile?.pathway || null) as PathwayKey | null;
  const userPathwayDef = userPathway ? PATHWAYS[userPathway] : null;
  const isClinicalPathway = userPathwayDef?.clinical === true;

  // Real per-program pathway compatibility — only fetched when the athlete
  // is on a clinical pathway (server returns an empty body otherwise so
  // gating client-side keeps general users' bundle unchanged in practice
  // and avoids a wasted round-trip).
  const { data: pathwayCompat } = useQuery<PathwayCompatibilityResponse>({
    queryKey: ["/api/programs/pathway-compatibility"],
    enabled: isClinicalPathway,
  });

  // Filter toggle: hide programs with any restricted move. Only meaningful
  // when the user is on a clinical pathway and the screen has loaded.
  const [pathwaySafeOnly, setPathwaySafeOnly] = useState(false);
  // Per-card expanded state for the conflict-reasons panel. Map of
  // program id → bool. Independent of the program-detail navigation
  // because tapping the badge should reveal *why* without leaving the
  // library.
  const [expandedConflicts, setExpandedConflicts] = useState<Record<number, boolean>>({});
  // Library filter: where the program can be run, or "fits" = everything
  // it needs is in the athlete's profile equipment.
  const [settingFilter, setSettingFilter] = useState<"all" | "fits" | "Gym" | "Home" | "Anywhere">("all");
  const myKit = useMemo(() => new Set<string>(tokensFromLabels(userProfile?.equipment)), [userProfile?.equipment]);
  const fitsKit = (p: Program) => {
    const meta = programMetaFor(p.type);
    return meta ? hasEquipment(myKit, meta.needs) : false;
  };

  const { data: activeLogs } = useQuery<WorkoutLog[]>({
    queryKey: ["/api/user-programs", activeProgram?.id, "workout-logs"],
    queryFn: async () => {
      if (!activeProgram?.id) return [];
      const res = await fetch(`/api/user-programs/${activeProgram.id}/workout-logs`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
    enabled: !!activeProgram?.id,
  });

  const todayStr = useMemo(
    () =>
      new Date().toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
    [],
  );

  const activeProgramDetail = useMemo<Program | null>(() => {
    if (!activeProgram?.programId || !programs) return null;
    return programs.find((p) => p.id === activeProgram.programId) || null;
  }, [activeProgram, programs]);

  const sessionsCompleted = activeLogs?.length ?? 0;

  // Hero KPIs — honest dashes when no active program
  const totalWeeks = activeProgramDetail?.totalWeeks ?? null;
  const currentWeek = activeProgram?.currentWeek ?? null;
  const weeksLeft =
    totalWeeks != null && currentWeek != null
      ? Math.max(0, totalWeeks - currentWeek + 1)
      : null;
  const daysPerWeek = activeProgramDetail?.daysPerWeek ?? null;

  if (isLoading) {
    // Loading state mirrors the real layout below: tinted hero with the two
    // 52pt PROGRAM/LIBRARY title rows, two stacked badges on the right, a
    // four-cell HeroStat strip, then the ACTIVE NOW card (16:7 image hero +
    // copy block) followed by two EXPLORE sections. Matching the real
    // structure prevents the page-shift "pop" when data resolves.
    return (
      <div
        style={{ background: D.bg, minHeight: "100vh", color: D.white, fontFamily: D.sans }}
        data-testid="page-programs-loading"
      >
        <div className="max-w-lg mx-auto" style={{ position: "relative" }}>
          {/* Hero */}
          <div style={{ position: "relative", overflow: "hidden" }}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: `radial-gradient(ellipse at 20% 0%, ${tint(D.volt, 12)}, transparent 55%),
                  radial-gradient(ellipse at 85% 65%, ${tint(D.volt, 8)}, transparent 50%),
                  linear-gradient(170deg, ${tint(D.volt, 5)}, ${D.bg})`,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: 3,
                background: `linear-gradient(180deg,transparent,${D.volt},transparent)`,
              }}
            />
            <div style={{ position: "relative", padding: "24px 20px 22px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginBottom: 18,
                }}
              >
                <div style={{ flex: 1 }}>
                  <Skeleton className="h-3 w-28 mb-2" />
                  <Skeleton className="h-12 w-40 mb-1" />
                  <Skeleton className="h-12 w-44" />
                </div>
                <div
                  style={{
                    marginTop: 8,
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                    alignItems: "flex-end",
                  }}
                >
                  <Skeleton className="h-6 w-32 rounded-full" />
                  <Skeleton className="h-6 w-24 rounded-full" />
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  background: tint(D.bg, 40),
                  border: `1px solid ${D.border2}`,
                  borderRadius: 14,
                  overflow: "hidden",
                }}
              >
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      padding: "12px 8px",
                      textAlign: "center",
                      borderRight: i < 3 ? `1px solid ${D.border2}` : "none",
                    }}
                  >
                    <Skeleton className="h-5 w-10 mx-auto mb-1.5" />
                    <Skeleton className="h-2 w-12 mx-auto" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ padding: "20px 20px 16px" }}>
            {/* ACTIVE NOW card */}
            <div
              style={{
                background: D.card,
                border: `1px solid ${D.border2}`,
                borderRadius: 14,
                overflow: "hidden",
                marginBottom: 20,
              }}
            >
              <div style={{ aspectRatio: "16/7", position: "relative" }}>
                <Skeleton className="absolute inset-0 w-full h-full rounded-none" />
              </div>
              <div style={{ padding: "14px 16px 16px" }}>
                <Skeleton className="h-3 w-20 mb-2" />
                <Skeleton className="h-5 w-3/4 mb-3" />
                <Skeleton className="h-3 w-full mb-1.5" />
                <Skeleton className="h-3 w-5/6 mb-3" />
                <Skeleton className="h-9 w-full rounded-md" />
              </div>
            </div>

            {/* EXPLORE sections × 2 */}
            {[0, 1].map((s) => (
              <div key={s} style={{ marginBottom: s === 0 ? 24 : 0 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                  }}
                >
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-12" />
                </div>
                <div className="flex gap-3 overflow-hidden">
                  {[0, 1, 2].map((c) => (
                    <div
                      key={c}
                      style={{
                        minWidth: 200,
                        background: D.card,
                        border: `1px solid ${D.border2}`,
                        borderRadius: 12,
                        overflow: "hidden",
                      }}
                    >
                      <Skeleton className="h-24 w-full rounded-none" />
                      <div style={{ padding: 12 }}>
                        <Skeleton className="h-3 w-16 mb-2" />
                        <Skeleton className="h-4 w-32" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        background: D.bg,
        minHeight: "100vh",
        color: D.white,
        fontFamily: D.sans,
        paddingBottom: 32,
      }}
      data-testid="page-programs"
    >
      <div className="max-w-lg mx-auto" style={{ position: "relative" }}>
        {/* ══ HERO ══════════════════════════════════════════════════ */}
        <div style={{ position: "relative", overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse at 20% 0%, ${tint(D.volt, 12)}, transparent 55%),
                radial-gradient(ellipse at 85% 65%, ${tint(D.volt, 8)}, transparent 50%),
                linear-gradient(170deg, ${tint(D.volt, 5)}, ${D.bg})`,
            }}
          />
          <svg
            style={{ position: "absolute", inset: 0, opacity: 0.05 }}
            width="100%"
            height="100%"
            viewBox="0 0 430 260"
            preserveAspectRatio="none"
          >
            {Array.from({ length: 16 }).map((_, i) => (
              <line
                key={i}
                x1={i * 34 - 180}
                y1={0}
                x2={i * 34 + 200}
                y2={260}
                stroke={D.volt}
                strokeWidth={0.8}
              />
            ))}
          </svg>
          <svg
            style={{ position: "absolute", right: -10, top: 24, opacity: 0.05 }}
            width={220}
            height={220}
            viewBox="0 0 24 24"
          >
            <path
              d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M12 17v5M6 4h12v9a6 6 0 01-12 0z"
              fill="none"
              stroke={D.volt}
              strokeWidth={1.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: 3,
              background: `linear-gradient(180deg,transparent,${D.volt},transparent)`,
            }}
          />

          <div style={{ position: "relative", padding: "24px 20px 22px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: 18,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: D.muted,
                    letterSpacing: 1.8,
                    textTransform: "uppercase",
                    marginBottom: 6,
                  }}
                  data-testid="text-hero-date"
                >
                  {todayStr}
                  {currentWeek != null ? ` · Week ${currentWeek}` : ""}
                </div>
                <div data-testid="text-programs-title" style={{ fontFamily: "var(--font-sans)", fontSize: 26, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.15, color: "var(--t1)" }}>Program Library</div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  alignItems: "flex-end",
                }}
              >
                {activeProgram && activeProgramDetail ? (
                  <>
                    <div
                      style={{
                        background: tint(D.bg, 55),
                        backdropFilter: "blur(10px)",
                        border: `1px solid ${tint(D.volt, 21)}`,
                        borderRadius: 22,
                        padding: "6px 13px",
                        maxWidth: 160,
                      }}
                      data-testid="badge-active-program"
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: D.volt,
                          letterSpacing: 0.5,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          display: "block",
                        }}
                      >
                        {activeProgramDetail.name}
                      </span>
                    </div>
                    <div
                      style={{
                        background: tint(D.bg, 55),
                        backdropFilter: "blur(10px)",
                        border: `1px solid ${tint(D.green, 21)}`,
                        borderRadius: 22,
                        padding: "6px 13px",
                      }}
                      data-testid="badge-current-day"
                    >
                      <span style={{ fontSize: 10, fontWeight: 700, color: D.green, letterSpacing: 0.5 }}>
                        Day {activeProgram.currentDay} · Wk {activeProgram.currentWeek}
                      </span>
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      background: tint(D.bg, 55),
                      backdropFilter: "blur(10px)",
                      border: `1px solid ${tint(D.muted, 28)}`,
                      borderRadius: 22,
                      padding: "6px 13px",
                    }}
                    data-testid="badge-no-program"
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, color: D.muted, letterSpacing: 0.5 }}>
                      No program enrolled
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                background: tint(D.bg, 40),
                backdropFilter: "blur(8px)",
                border: `1px solid ${D.border2}`,
                borderRadius: 14,
                overflow: "hidden",
              }}
            >
              <HeroStat
                val={weeksLeft != null ? weeksLeft : "—"}
                sub="Wks left"
                color={D.volt}
                borderRight
                testId="kpi-weeks-left"
              />
              <HeroStat
                val={activeProgram ? sessionsCompleted : "—"}
                sub="Sessions"
                color={D.green}
                borderRight
                testId="kpi-sessions"
              />
              <HeroStat
                val={daysPerWeek != null ? `${daysPerWeek}×` : "—"}
                sub="per week"
                color={D.blue}
                borderRight
                testId="kpi-days-per-week"
              />
              <HeroStat
                val={totalWeeks != null ? totalWeeks : "—"}
                sub="Total wks"
                color={D.orange}
                borderRight={false}
                testId="kpi-total-weeks"
              />
            </div>
          </div>
        </div>

        <div style={{ padding: "20px 20px 16px" }}>
          {/* ══ ACTIVE PROGRAM ════════════════════════════════════ */}
          {activeProgram && activeProgramDetail && (
            <div style={{ marginBottom: 18 }}>
              <SectionTitle testId="title-active">ACTIVE NOW</SectionTitle>
              <ProgCard
                accent={D.volt}
                testId="card-active-program"
                onToggle={() => setLocation(`/programs/${activeProgramDetail.id}`)}
              >
                <div style={{ position: "relative" }}>
                  {PROGRAM_IMAGES[activeProgramDetail.type] ? (
                    <div style={{ position: "relative", aspectRatio: "16 / 7" }}>
                      <img
                        src={PROGRAM_IMAGES[activeProgramDetail.type]}
                        alt={activeProgramDetail.name}
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background:
                            "linear-gradient(to top, rgba(0,0,0,.95) 0%, rgba(0,0,0,.45) 60%, rgba(0,0,0,.1) 100%)",
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: 12,
                          left: 12,
                          background: D.volt,
                          color: "#000",
                          fontSize: 9,
                          fontWeight: 800,
                          letterSpacing: 1.5,
                          textTransform: "uppercase",
                          padding: "3px 8px",
                          borderRadius: 4,
                        }}
                      >
                        Active
                      </div>
                      <div
                        style={{
                          position: "absolute",
                          left: 14,
                          right: 14,
                          bottom: 12,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            color: tint(D.volt, 80),
                            textTransform: "uppercase",
                            letterSpacing: 1.4,
                            marginBottom: 4,
                          }}
                        >
                          {PROGRAM_GOAL[activeProgramDetail.type] || "TRAIN HARD"}
                        </div>
                        <div
                          style={{
                            color: "#fff",
                            fontFamily: "var(--font-display)",
                            fontSize: 22,
                            fontWeight: 700,
                            lineHeight: 1.1,
                          }}
                          data-testid="text-active-program-name"
                        >
                          {activeProgramDetail.name}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
                <div style={{ padding: 14 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 8,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: D.muted,
                        textTransform: "uppercase",
                        letterSpacing: 1,
                      }}
                    >
                      Progress
                    </div>
                    <div
                      style={{ fontSize: 11, color: D.soft, fontVariantNumeric: "tabular-nums" }}
                      data-testid="text-active-week-of"
                    >
                      Week {currentWeek} / {totalWeeks}
                    </div>
                  </div>
                  <div
                    style={{
                      height: 6,
                      background: D.card2,
                      borderRadius: 3,
                      overflow: "hidden",
                      marginBottom: 12,
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${
                          totalWeeks
                            ? Math.min(100, Math.max(0, ((currentWeek || 0) / totalWeeks) * 100))
                            : 0
                        }%`,
                        background: D.volt,
                        boxShadow: `0 0 8px ${tint(D.volt, 50)}`,
                        transition: "width .8s ease",
                      }}
                      data-testid="bar-active-progress"
                    />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      alignItems: "center",
                      marginBottom: 12,
                      fontSize: 11,
                      color: D.soft,
                    }}
                  >
                    <Ic n="calendar" sz={12} col={D.muted} />
                    <span data-testid="text-next-session">
                      Next: Day {activeProgram.currentDay} · {sessionsCompleted} session
                      {sessionsCompleted === 1 ? "" : "s"} logged
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setLocation("/workout");
                      }}
                      data-testid="button-start-next-workout"
                      style={{
                        flex: 1,
                        background: D.volt,
                        color: "#000",
                        border: "none",
                        borderRadius: 10,
                        padding: "11px 0",
                        fontFamily: D.sans,
                        fontSize: 12,
                        fontWeight: 800,
                        letterSpacing: 1,
                        textTransform: "uppercase",
                        cursor: "pointer",
                        boxShadow: `0 0 16px ${tint(D.volt, 35)}`,
                      }}
                    >
                      Start next workout
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setLocation(`/programs/${activeProgramDetail.id}`);
                      }}
                      data-testid="button-open-active-program"
                      style={{
                        flex: 1,
                        background: "transparent",
                        color: D.volt,
                        border: `1px solid ${tint(D.volt, 30)}`,
                        borderRadius: 10,
                        padding: "10px 0",
                        fontFamily: D.sans,
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: 1,
                        textTransform: "uppercase",
                        cursor: "pointer",
                      }}
                    >
                      Open program
                    </button>
                  </div>
                </div>
              </ProgCard>
            </div>
          )}

          {/* ══ COACH ASSIGNMENTS ═════════════════════════════════ */}
          <CoachAssignments />

          {/* ══ QUICK START ═══════════════════════════════════════ */}
          <div style={{ marginBottom: 18 }}>
            <SectionTitle testId="title-quick-start">QUICK START</SectionTitle>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 10,
              }}
            >
              <SideTile
                accent={D.green}
                icon="bolt"
                label="TRAIN NOW · 10–60 MIN"
                title="Quick Workout"
                subtitle="Your time + your kit → session in seconds"
                onClick={() => setLocation("/quick-workout")}
                testId="card-quick-workout"
              />
              <SideTile
                accent={D.blue}
                icon="camera"
                label="SPACE SCANNER"
                title="Scan Your Space"
                subtitle="Photo your gym or room → workouts that fit it"
                onClick={() => setLocation("/quick-workout?scan=1")}
                testId="card-scan-space"
              />
              <SideTile
                accent={D.volt}
                icon="cpu"
                label={`${brandName()} AI · CUSTOM`}
                title="Program Builder"
                subtitle="A few questions → personalized plan"
                onClick={() => setLocation("/ai-program")}
                testId="card-ai-program-builder"
              />
              <SideTile
                accent={D.red}
                icon="heart"
                label="REHAB · CLINICAL"
                title="Rehab Intake"
                subtitle="Screening → pain-gated rehab plan"
                onClick={() => setLocation("/rehab-intake")}
                testId="card-rehab-intake"
              />
            </div>
          </div>

          {/* ══ TEMPLATES ═════════════════════════════════════════ */}
          <div>
            {userPathwayDef && (
              <div
                data-testid="banner-pathway-programs"
                style={{
                  marginBottom: 14,
                  background: D.card,
                  border: `1px solid ${D.border}`,
                  borderLeft: `2px solid ${userPathwayDef.color}`,
                  borderRadius: 10,
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 12,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 9, fontWeight: 800, color: pathwayInk(userPathwayDef.color),
                      letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 4,
                      fontFamily: D.sans,
                    }}
                  >
                    Programs filtered for · {userPathwayDef.label}
                    {userPathwayDef.badge && (
                      <span style={{
                        marginLeft: 6,
                        background: `${userPathwayDef.color}1f`, color: pathwayInk(userPathwayDef.color),
                        padding: "1px 5px", borderRadius: 3, fontSize: 8,
                        letterSpacing: 1, fontWeight: 800,
                      }}>{userPathwayDef.badge}</span>
                    )}
                  </div>
                  <div
                    data-testid="text-pathway-programs-message"
                    style={{ fontSize: 12, color: D.soft, lineHeight: 1.45, fontFamily: D.sans }}
                  >
                    {isClinicalPathway
                      ? `Catalog programs are general-purpose and may include movements flagged for ${userPathwayDef.label.toLowerCase()} (${userPathwayDef.contraindications.slice(0, 2).join(", ")}). For a plan engineered around your pathway, generate one with AI — it screens every lift for safety.`
                      : `${userPathwayDef.tagline} Browse the catalog or generate a custom plan tuned to your pathway.`}
                  </div>
                </div>
                <Link
                  href="/ai-program"
                  data-testid="button-pathway-programs-ai"
                  style={{
                    background: userPathwayDef.color,
                    color: "#000",
                    border: "none",
                    fontSize: 10, fontWeight: 800,
                    letterSpacing: 1.2, textTransform: "uppercase",
                    padding: "8px 12px", borderRadius: 8, cursor: "pointer",
                    flexShrink: 0, fontFamily: D.sans,
                    whiteSpace: "nowrap", textDecoration: "none",
                    display: "inline-flex", alignItems: "center",
                  }}
                >
                  Generate
                </Link>
              </div>
            )}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 10,
              }}
            >
              <SectionTitle testId="title-templates">CHOOSE A TEMPLATE</SectionTitle>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: D.muted,
                  textTransform: "uppercase",
                  letterSpacing: 1,
                }}
                data-testid="text-templates-count"
              >
                {programs?.length ?? 0} {programs?.length === 1 ? "program" : "programs"}
              </div>
            </div>

            {/* Pathway-safe filter — only shown for clinical pathways
                once the screen has loaded (otherwise we'd be hiding
                programs before knowing their conflict counts). */}
            {isClinicalPathway && userPathwayDef && pathwayCompat && (
              <div
                data-testid="row-pathway-filter"
                style={{
                  marginBottom: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  onClick={() => setPathwaySafeOnly(v => !v)}
                  data-testid="toggle-pathway-safe-only"
                  aria-pressed={pathwaySafeOnly}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    background: pathwaySafeOnly ? userPathwayDef.color : "transparent",
                    color: pathwaySafeOnly ? "#000" : pathwayInk(userPathwayDef.color),
                    border: `1px solid ${pathwaySafeOnly ? userPathwayDef.color : tint(userPathwayDef.color, 35)}`,
                    borderRadius: 999,
                    padding: "6px 12px",
                    fontFamily: D.sans,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: 1,
                    textTransform: "uppercase",
                    cursor: "pointer",
                  }}
                >
                  <Ic n="check" sz={11} col={pathwaySafeOnly ? "#000" : pathwayInk(userPathwayDef.color)} />
                  Pathway-safe only
                </button>
                {pathwaySafeOnly && (
                  <span
                    data-testid="text-pathway-filter-active"
                    style={{
                      fontSize: 10,
                      color: D.muted,
                      fontFamily: D.sans,
                      letterSpacing: 0.4,
                    }}
                  >
                    Showing programs with no restricted moves
                  </span>
                )}
              </div>
            )}

            <div
              data-testid="row-program-filters"
              style={{ display: "flex", gap: 6, overflowX: "auto", margin: "0 0 12px", paddingBottom: 2 }}
            >
              {([
                ["all", "All"],
                ["fits", "Fits my equipment"],
                ["Gym", "Gym"],
                ["Home", "Home"],
                ["Anywhere", "Anywhere"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSettingFilter(id)}
                  aria-pressed={settingFilter === id}
                  data-testid={`filter-programs-${id.toLowerCase()}`}
                  style={{
                    flexShrink: 0,
                    padding: "7px 12px",
                    borderRadius: 999,
                    border: `1px solid ${settingFilter === id ? D.volt : D.border2}`,
                    background: settingFilter === id ? tint(D.volt, 14) : "transparent",
                    color: settingFilter === id ? D.white : D.soft,
                    fontSize: 12,
                    fontWeight: settingFilter === id ? 700 : 500,
                    fontFamily: D.sans,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {(() => {
                // Sort: programs whose type has affinity for the user's
                // pathway come first, the rest preserve catalog order.
                // Then optionally drop programs with any pathway conflict
                // when the safe-only filter is active.
                let list = (programs || []).slice();
                if (userPathway) {
                  list.sort((a, b) => {
                    const am = programMatchesPathway(a, userPathway) ? 0 : 1;
                    const bm = programMatchesPathway(b, userPathway) ? 0 : 1;
                    return am - bm;
                  });
                }
                if (settingFilter === "fits") list = list.filter(fitsKit);
                else if (settingFilter !== "all") {
                  list = list.filter(p => (programMetaFor(p.type)?.setting ?? "Gym") === settingFilter
                    || (settingFilter === "Home" && programMetaFor(p.type)?.setting === "Anywhere"));
                }
                if (pathwaySafeOnly && pathwayCompat) {
                  list = list.filter(p => {
                    const summary = pathwayCompat.programs[String(p.id)];
                    // Programs with no screen data are conservatively
                    // hidden — better to under-show than expose a program
                    // we couldn't verify.
                    return summary && summary.conflicts.length === 0;
                  });
                }
                return list;
              })().map((program) => {
                const isActive = activeProgram?.programId === program.id;
                const heroImage = PROGRAM_IMAGES[program.type];
                const meta = programMetaFor(program.type);
                const goal = PROGRAM_GOAL[program.type] || meta?.goal || "TRAIN HARD";
                const subtitle =
                  PROGRAM_SUBTITLE[program.type] || meta?.subtitle || program.description || "";
                const accent = isActive
                  ? D.volt
                  : PROGRAM_ACCENT[program.type] || (meta ? META_ACCENT[meta.accent] : D.volt);
                const fits = fitsKit(program);
                // Pathway awareness:
                //  - matchesPathway → program type has affinity for the user's pathway
                //  - compatSummary → real per-exercise screen for this program (only
                //    present on clinical pathways once the compatibility query resolves).
                //  - clinicalConflict → true when the screen found ≥1 restricted exercise.
                //    Falls back to the legacy name/description heuristic only while the
                //    screen is still loading so the UI doesn't flash a misleading "safe".
                const matchesPathway = programMatchesPathway(program, userPathway);
                const compatSummary = pathwayCompat?.programs[String(program.id)] ?? null;
                const clinicalConflict = isClinicalPathway
                  ? compatSummary
                    ? compatSummary.conflicts.length > 0
                    : pathwayMatchesText(
                        userPathway,
                        `${program.name} ${program.description ?? ""}`,
                      )
                  : false;
                const conflictCount = compatSummary?.conflicts.length ?? 0;
                const isExpanded = !!expandedConflicts[program.id];

                return (
                  <ProgCard
                    key={program.id}
                    accent={matchesPathway && userPathwayDef ? userPathwayDef.color : accent}
                    onToggle={() => setLocation(`/programs/${program.id}`)}
                    testId={`card-program-${program.id}`}
                  >
                    <div
                      style={{
                        position: "relative",
                        aspectRatio: "16 / 9",
                        // Muted treatment for clinical conflicts — still
                        // clickable, just visually de-prioritised.
                        opacity: clinicalConflict ? 0.55 : 1,
                        filter: clinicalConflict ? "saturate(0.6)" : undefined,
                      }}
                    >
                      {heroImage ? (
                        <img
                          src={heroImage}
                          alt={program.name}
                          style={{
                            position: "absolute",
                            inset: 0,
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                        />
                      ) : (
                        <ProgramArt program={program} accent={accent} />
                      )}
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background:
                            "linear-gradient(to top, rgba(0,0,0,.95) 0%, rgba(0,0,0,.35) 55%, rgba(0,0,0,.05) 100%)",
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: 12,
                          left: 12,
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                          alignItems: "flex-start",
                        }}
                      >
                        {isActive && (
                          <div
                            style={{
                              background: D.volt,
                              color: "#000",
                              fontSize: 9,
                              fontWeight: 800,
                              letterSpacing: 1.5,
                              textTransform: "uppercase",
                              padding: "3px 8px",
                              borderRadius: 4,
                            }}
                          >
                            Active
                          </div>
                        )}
                        {matchesPathway && userPathwayDef && (
                          <div
                            data-testid={`pill-pathway-match-${program.id}`}
                            style={{
                              background: "transparent",
                              border: "1px solid var(--seam-b)",
                              color: "var(--t2)",
                              fontSize: 9,
                              fontWeight: 800,
                              letterSpacing: 1.2,
                              textTransform: "uppercase",
                              padding: "3px 8px",
                              borderRadius: 4,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <Ic n="check" sz={9} col="var(--t2)" />
                            Matches your pathway
                          </div>
                        )}
                        {/* Real per-exercise pathway screen result.
                            Only renders for clinical pathways once the
                            screen has resolved. The badge is itself a
                            tap target — pressing it toggles the reason
                            panel below the card without navigating away
                            from the library. */}
                        {isClinicalPathway && userPathwayDef && compatSummary && (
                          conflictCount === 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedConflicts(prev => ({ ...prev, [program.id]: !prev[program.id] }));
                              }}
                              data-testid={`pill-pathway-safe-${program.id}`}
                              aria-expanded={isExpanded}
                              style={{
                                background: D.green,
                                color: "#000",
                                fontSize: 9,
                                fontWeight: 800,
                                letterSpacing: 1.2,
                                textTransform: "uppercase",
                                padding: "3px 8px",
                                borderRadius: 4,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                border: "none",
                                cursor: "pointer",
                                fontFamily: D.sans,
                              }}
                            >
                              <Ic n="check" sz={9} col="#000" />
                              Pathway-safe
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedConflicts(prev => ({ ...prev, [program.id]: !prev[program.id] }));
                              }}
                              data-testid={`pill-pathway-restricted-${program.id}`}
                              aria-expanded={isExpanded}
                              style={{
                                background: userPathwayDef.color,
                                color: "#000",
                                fontSize: 9,
                                fontWeight: 800,
                                letterSpacing: 1.2,
                                textTransform: "uppercase",
                                padding: "3px 8px",
                                borderRadius: 4,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                border: "none",
                                cursor: "pointer",
                                fontFamily: D.sans,
                              }}
                            >
                              <Ic n="close" sz={9} col="#000" />
                              Contains restricted moves
                            </button>
                          )
                        )}
                      </div>
                      <div
                        style={{
                          position: "absolute",
                          top: 12,
                          right: 12,
                          width: 28,
                          height: 28,
                          background: "rgba(0,0,0,.5)",
                          border: "1px solid rgba(255,255,255,.18)",
                          borderRadius: 8,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Ic n="chevR" sz={14} col="#fff" />
                      </div>
                      <div
                        style={{
                          position: "absolute",
                          left: 14,
                          right: 14,
                          bottom: 12,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            color: tint(accent, 80),
                            textTransform: "uppercase",
                            letterSpacing: 1.4,
                            marginBottom: 4,
                          }}
                        >
                          {goal}
                        </div>
                        <div
                          data-testid={`text-program-name-${program.id}`}
                          style={{
                            color: "#fff",
                            fontFamily: "var(--font-display)",
                            fontSize: 22,
                            fontWeight: 700,
                            lineHeight: 1.1,
                          }}
                        >
                          {program.name}
                        </div>
                        <div
                          data-testid={`text-program-subtitle-${program.id}`}
                          style={{
                            color: "rgba(255,255,255,.72)",
                            fontSize: 11.5,
                            fontWeight: 500,
                            marginTop: 4,
                            fontFamily: D.sans,
                          }}
                        >
                          {subtitle}
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderTop: `1px solid ${D.border}`,
                        fontSize: 11,
                        color: D.soft,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <Ic n="calendar" sz={12} col={D.muted} />
                          <span data-testid={`text-program-weeks-${program.id}`}>
                            {program.totalWeeks} wks
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <Ic n="activity" sz={12} col={D.muted} />
                          <span data-testid={`text-program-days-${program.id}`}>
                            {program.daysPerWeek}× / week
                          </span>
                        </div>
                        {meta && (
                          <span
                            data-testid={`text-program-setting-${program.id}`}
                            style={{ color: fits ? D.green : D.soft, display: "inline-flex", alignItems: "center", gap: 4 }}
                          >
                            {fits && <Ic n="check" sz={11} col={D.green} />}
                            {fits ? "Fits your kit" : meta.setting}
                          </span>
                        )}
                      </div>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: accent,
                          textTransform: "uppercase",
                          letterSpacing: 1,
                        }}
                      >
                        {isActive ? "In progress →" : "Start →"}
                      </span>
                    </div>
                    {/* Heuristic-only warning (used when the screen
                        hasn't loaded for this clinical pathway yet).
                        Once compatSummary is present the badge above
                        carries the same signal more accurately. */}
                    {clinicalConflict && userPathwayDef && !compatSummary && (
                      <div
                        data-testid={`caption-pathway-warning-${program.id}`}
                        style={{
                          padding: "8px 14px 10px",
                          borderTop: `1px solid ${D.border}`,
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: 1,
                          textTransform: "uppercase",
                          color: pathwayInk(userPathwayDef.color),
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Ic n="activity" sz={11} col={pathwayInk(userPathwayDef.color)} />
                        Not recommended for {userPathwayDef.label}
                      </div>
                    )}

                    {/* Tap-to-expand reason panel. Lists every conflicting
                        exercise with the matching pathway rule (e.g.
                        "Back Squat — heavy axial loading"). For the
                        pathway-safe path the panel acknowledges the
                        clean screen so tapping the badge isn't a no-op. */}
                    {isClinicalPathway && userPathwayDef && compatSummary && isExpanded && (
                      <div
                        data-testid={`panel-pathway-conflicts-${program.id}`}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          padding: "12px 14px",
                          borderTop: `1px solid ${D.border}`,
                          background: tint(D.bg, 30),
                          fontFamily: D.sans,
                        }}
                      >
                        {conflictCount === 0 ? (
                          <div
                            data-testid={`text-pathway-clean-${program.id}`}
                            style={{
                              fontSize: 11,
                              color: D.soft,
                              lineHeight: 1.4,
                            }}
                          >
                            All {compatSummary.totalExercises} exercises in this program were screened against
                            the {userPathwayDef.label.toLowerCase()} pathway and none flagged as restricted.
                          </div>
                        ) : (
                          <>
                            <div
                              style={{
                                fontSize: 9,
                                fontWeight: 800,
                                letterSpacing: 1.4,
                                textTransform: "uppercase",
                                color: pathwayInk(userPathwayDef.color),
                                marginBottom: 8,
                              }}
                            >
                              Restricted for {userPathwayDef.label}
                            </div>
                            <ul
                              style={{
                                listStyle: "none",
                                padding: 0,
                                margin: 0,
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              {compatSummary.conflicts.map(c => (
                                <li
                                  key={c.exerciseId}
                                  data-testid={`item-pathway-conflict-${program.id}-${c.exerciseId}`}
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 8,
                                    fontSize: 11.5,
                                    color: D.off,
                                    lineHeight: 1.35,
                                  }}
                                >
                                  <span
                                    style={{
                                      marginTop: 5,
                                      width: 5,
                                      height: 5,
                                      borderRadius: "50%",
                                      background: userPathwayDef.color,
                                      flexShrink: 0,
                                    }}
                                  />
                                  <span>
                                    <span style={{ color: D.white, fontWeight: 600 }}>{c.exerciseName}</span>
                                    <span style={{ color: D.muted }}> — {c.phrase}</span>
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <div
                              style={{
                                marginTop: 10,
                                fontSize: 10,
                                color: D.muted,
                                lineHeight: 1.4,
                              }}
                            >
                              Generate a custom plan from the AI Builder to swap these moves for pathway-appropriate alternatives.
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </ProgCard>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
