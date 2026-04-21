import { useQuery, useMutation } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Program } from "@shared/schema";
import { C, Ic, Label, tint } from "@/lib/volt";

import programPowerbuilding from "../assets/images/program-powerbuilding.webp";
import programFullbody from "../assets/images/program-fullbody.webp";
import programUpperlower from "../assets/images/program-upperlower.webp";
import programBodypart from "../assets/images/program-bodypart.webp";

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
  fundamentals_upper_lower: "Classic push-pull-legs balance",
  fundamentals_bodypart: "Maximum volume per muscle",
};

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

function CoachAssignmentBanner() {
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

  const active = assignments?.filter(a => a.isActive) ?? [];
  if (!active.length) return null;

  return (
    <div data-testid="section-coach-assignments" style={{ padding: "0 20px", marginBottom: 16 }}>
      <Label color={C.amber} style={{ marginBottom: 10 }}>From Your Coach</Label>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {active.map(a => (
          <div
            key={a.id}
            data-testid={`card-coach-assignment-${a.id}`}
            style={{
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderLeft: `2px solid ${C.amber}`,
              padding: "14px 16px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <Ic n={a.programId ? "trophy" : "pencil"} sz={13} col={C.amber} />
                  <span
                    style={{ color: C.t1, fontSize: 14, fontWeight: 700, fontFamily: "'DM Sans',sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                    data-testid={`text-coach-assignment-name-${a.id}`}
                  >
                    {a.programName || "Custom Workout"}
                  </span>
                  {!a.seenByClient && (
                    <span style={{
                      background: C.amber, color: "#000", fontSize: 9, fontWeight: 800,
                      letterSpacing: 1.5, textTransform: "uppercase", padding: "2px 6px",
                      fontFamily: "'DM Sans',sans-serif",
                    }}>NEW</span>
                  )}
                </div>
                <div style={{ color: C.t4, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>From {a.coachName}</div>
                {a.note && (
                  <div style={{ color: tint(C.amber, 60), fontSize: 11, fontStyle: "italic", marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>"{a.note}"</div>
                )}
              </div>
              {!a.seenByClient && (
                <button
                  onClick={() => seenMutation.mutate(a.id)}
                  data-testid={`button-mark-seen-${a.id}`}
                  style={{
                    width: 28, height: 28, background: tint(C.amber, 8),
                    border: `1px solid ${tint(C.amber, 16)}`, cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}
                >
                  <Ic n="check" sz={14} col={C.amber} />
                </button>
              )}
            </div>

            {a.customWorkoutJson?.exercises && a.customWorkoutJson.exercises.length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${tint(C.amber, 14)}`, display: "flex", flexDirection: "column", gap: 4 }}>
                {a.customWorkoutJson.exercises.map((ex, i) => (
                  <div
                    key={i}
                    data-testid={`row-exercise-${a.id}-${i}`}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}
                  >
                    <span style={{ color: C.t2, fontWeight: 500 }}>{ex.name}</span>
                    <span style={{ color: C.t4, fontVariantNumeric: "tabular-nums" }}>
                      {ex.sets} × {ex.reps} reps · RPE {ex.rpe}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Programs() {
  const [, setLocation] = useLocation();

  const { data: programs, isLoading } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: activeProgram } = useQuery<any>({
    queryKey: ["/api/active-program"],
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-56 w-full" />)}
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 96, maxWidth: 512, margin: "0 auto" }}>
      <div style={{ padding: "16px 20px 12px" }}>
        <h1
          data-testid="text-programs-title"
          style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.5 }}
        >Library</h1>
        <div
          data-testid="text-programs-subtitle"
          style={{ color: C.t3, fontSize: 13, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}
        >Evidence-based training programs</div>
      </div>

      <CoachAssignmentBanner />

      <div style={{ padding: "8px 20px 0", display: "flex", flexDirection: "column", gap: 12 }}>
        <button
          onClick={() => setLocation("/ai-program")}
          data-testid="card-ai-program-builder"
          style={{
            width: "100%", textAlign: "left", background: C.ink2,
            border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.volt}`,
            padding: "16px 18px", cursor: "pointer", display: "flex",
            alignItems: "center", gap: 14,
          }}
        >
          <div style={{
            width: 44, height: 44, background: tint(C.volt, 10),
            border: `1px solid ${tint(C.volt, 20)}`,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Ic n="cpu" sz={20} col={C.volt} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Label color={C.volt} style={{ marginBottom: 4 }}>VOLT AI · Custom</Label>
            <div style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}>
              Custom Program Builder
            </div>
            <div style={{ color: C.t4, fontSize: 11, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
              Answer a few questions, get a personalized plan
            </div>
          </div>
          <Ic n="chevR" sz={14} col={C.t4} />
        </button>

        <button
          onClick={() => setLocation("/rehab-intake")}
          data-testid="card-rehab-intake"
          style={{
            width: "100%", textAlign: "left", background: C.ink2,
            border: `1px solid ${C.seam}`, borderLeft: `2px solid ${C.crimson}`,
            padding: "16px 18px", cursor: "pointer", display: "flex",
            alignItems: "center", gap: 14,
          }}
        >
          <div style={{
            width: 44, height: 44, background: tint(C.crimson, 10),
            border: `1px solid ${tint(C.crimson, 20)}`,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Ic n="heart" sz={20} col={C.crimson} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Label color={C.crimson} style={{ marginBottom: 4 }}>REHAB · Clinical</Label>
            <div style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}>
              Rehab Intake & Plan
            </div>
            <div style={{ color: C.t4, fontSize: 11, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
              Validated screening &rarr; tailored, pain-gated rehab program
            </div>
          </div>
          <Ic n="chevR" sz={14} col={C.t4} />
        </button>

        {programs?.map((program) => {
          const isActive = activeProgram?.programId === program.id;
          const heroImage = PROGRAM_IMAGES[program.type];
          const goal = PROGRAM_GOAL[program.type] || "TRAIN HARD";
          const subtitle = PROGRAM_SUBTITLE[program.type] || program.description || "";

          return (
            <button
              key={program.id}
              onClick={() => setLocation(`/programs/${program.id}`)}
              data-testid={`card-program-${program.id}`}
              style={{
                width: "100%", textAlign: "left", background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: isActive ? `2px solid ${C.volt}` : `1px solid ${C.seam}`,
                padding: 0, cursor: "pointer", overflow: "hidden",
              }}
            >
              <div style={{ position: "relative", aspectRatio: "3 / 2" }}>
                {heroImage ? (
                  <img
                    src={heroImage}
                    alt={program.name}
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div style={{
                    position: "absolute", inset: 0, background: C.ink3,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Ic n="trophy" sz={56} col={C.t5} />
                  </div>
                )}
                <div style={{
                  position: "absolute", inset: 0,
                  background: "linear-gradient(to top, rgba(0,0,0,.92) 0%, rgba(0,0,0,.3) 55%, rgba(0,0,0,.05) 100%)",
                }} />

                {isActive && (
                  <div style={{ position: "absolute", top: 12, left: 12 }}>
                    <span style={{
                      background: C.volt, color: "#000", fontSize: 9, fontWeight: 800,
                      letterSpacing: 1.5, textTransform: "uppercase", padding: "3px 8px",
                      fontFamily: "'DM Sans',sans-serif",
                    }}>Active</span>
                  </div>
                )}

                <div
                  data-testid={`button-view-program-${program.id}`}
                  style={{
                    position: "absolute", top: 12, right: 12, width: 28, height: 28,
                    background: "rgba(0,0,0,.5)", border: `1px solid rgba(255,255,255,.15)`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  <Ic n="chevR" sz={14} col="#fff" />
                </div>

                <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: 16 }}>
                  <Label color="#fff" style={{ marginBottom: 6, opacity: 0.85 }}>{goal}</Label>
                  <div
                    data-testid={`text-program-name-${program.id}`}
                    style={{ color: "#fff", fontFamily: "'Rajdhani',sans-serif", fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}
                  >
                    {program.name}
                  </div>
                  <div
                    data-testid={`text-program-subtitle-${program.id}`}
                    style={{ color: "rgba(255,255,255,.72)", fontSize: 12, fontWeight: 500, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}
                  >
                    {subtitle}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Ic n="bar" sz={11} col="rgba(255,255,255,.5)" />
                      <span style={{ color: "rgba(255,255,255,.55)", fontSize: 11, fontWeight: 500, fontFamily: "'DM Sans',sans-serif" }}>{program.totalWeeks} weeks</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Ic n="activity" sz={11} col="rgba(255,255,255,.5)" />
                      <span style={{ color: "rgba(255,255,255,.55)", fontSize: 11, fontWeight: 500, fontFamily: "'DM Sans',sans-serif" }}>{program.daysPerWeek}x / week</span>
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
