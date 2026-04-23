import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { Exercise, SetLog } from "@shared/schema";
import { C, Ic, Label, tint } from "@/lib/volt";

function ExerciseGif({ exerciseId, exerciseName }: { exerciseId: number; exerciseName: string }) {
  const { data, isLoading } = useQuery<{ gifUrl: string | null }>({
    queryKey: ["/api/exercises", exerciseId, "gif"],
  });

  if (isLoading) {
    return <Skeleton className="w-full rounded" style={{ height: 200 }} data-testid={`gif-loading-${exerciseId}`} />;
  }
  if (!data?.gifUrl) return null;

  return (
    <div
      data-testid={`gif-container-${exerciseId}`}
      style={{ background: "#0a0a0a", borderRadius: 4, overflow: "hidden", textAlign: "center", border: `1px solid ${C.seam}` }}
    >
      <img
        src={data.gifUrl}
        alt={`${exerciseName} form demonstration`}
        data-testid={`img-gif-${exerciseId}`}
        style={{ width: "100%", maxHeight: 260, objectFit: "contain" }}
        loading="lazy"
      />
    </div>
  );
}

import imgChest from "@/assets/images/exercise-chest.webp";
import imgBack from "@/assets/images/exercise-back.webp";
import imgShoulders from "@/assets/images/exercise-shoulders.webp";
import imgQuads from "@/assets/images/exercise-quads.webp";
import imgHamstrings from "@/assets/images/exercise-hamstrings.webp";
import imgGlutes from "@/assets/images/exercise-glutes.webp";
import imgBiceps from "@/assets/images/exercise-biceps.webp";
import imgTriceps from "@/assets/images/exercise-triceps.webp";
import imgCore from "@/assets/images/exercise-core.webp";
import imgCalves from "@/assets/images/exercise-calves.webp";
import imgTraps from "@/assets/images/exercise-traps.webp";
import imgDefault from "@/assets/images/exercise-default.webp";

const MUSCLE_IMAGES: Record<string, string> = {
  chest: imgChest, back: imgBack, shoulders: imgShoulders,
  quads: imgQuads, hamstrings: imgHamstrings, glutes: imgGlutes,
  biceps: imgBiceps, triceps: imgTriceps, core: imgCore,
  calves: imgCalves, traps: imgTraps, full_body: imgDefault,
};

const MUSCLE_GROUP_LABELS: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  biceps: "Biceps",
  triceps: "Triceps",
  core: "Core",
  calves: "Calves",
  traps: "Traps",
  forearms: "Forearms",
  full_body: "Full Body",
};

const MUSCLE_GROUP_COLORS: Record<string, string> = {
  chest: "bg-red-500",
  back: "bg-[var(--volt)] text-black",
  shoulders: "bg-orange-500",
  quads: "bg-emerald-500",
  hamstrings: "bg-teal-500",
  glutes: "bg-pink-500",
  biceps: "bg-violet-500",
  triceps: "bg-indigo-500",
  core: "bg-yellow-500",
  calves: "bg-lime-500",
  traps: "bg-cyan-500",
  forearms: "bg-amber-500",
  full_body: "bg-fuchsia-500",
};

// Per-muscle data-vis tints (hex values, not Tailwind utility classes) so they
// participate in the VOLT inline-style idiom rather than the global palette.
const MUSCLE_GROUP_TEXT_COLORS: Record<string, string> = {
  chest: "#ef4444", back: "#3b82f6", shoulders: "#f97316",
  quads: "#10b981", hamstrings: "#14b8a6", glutes: "#ec4899",
  biceps: "#8b5cf6", triceps: "#6366f1", core: "#facc15",
  calves: "#84cc16", traps: "#06b6d4", forearms: "#f59e0b",
  full_body: "#d946ef",
};

const MUSCLE_DOT_HEX: Record<string, string> = {
  chest: "#ef4444", back: C.volt, shoulders: "#f59e0b", quads: C.emerald,
  hamstrings: "#14b8a6", glutes: "#ec4899", biceps: "#8b5cf6",
  triceps: "#6366f1", core: "#facc15", calves: "#84cc16",
  traps: "#06b6d4", forearms: "#f59e0b", full_body: "#d946ef",
};

function MuscleGroupDot({ muscleGroup }: { muscleGroup: string }) {
  const color = MUSCLE_DOT_HEX[muscleGroup] || C.t4;
  return (
    <span
      data-testid={`dot-muscle-${muscleGroup}`}
      style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0 }}
    />
  );
}

function MuscleGroupIndicator({ muscleGroup }: { muscleGroup: string }) {
  const color = MUSCLE_GROUP_TEXT_COLORS[muscleGroup] || C.t4;
  const label = MUSCLE_GROUP_LABELS[muscleGroup] || muscleGroup;

  return (
    <div className="flex items-center gap-2" data-testid={`indicator-muscle-${muscleGroup}`}>
      <svg width="32" height="32" viewBox="0 0 32 32" className="shrink-0" style={{ color }}>
        <circle cx="16" cy="8" r="4" fill="currentColor" opacity="0.3" />
        <rect x="12" y="12" width="8" height="10" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="7" y="13" width="5" height="8" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="20" y="13" width="5" height="8" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="11" y="22" width="4" height="8" rx="2" fill="currentColor" opacity="0.3" />
        <rect x="17" y="22" width="4" height="8" rx="2" fill="currentColor" opacity="0.3" />
        {(muscleGroup === "chest") && <rect x="12" y="12" width="8" height="4" rx="1" fill="currentColor" />}
        {(muscleGroup === "back") && <rect x="12" y="14" width="8" height="6" rx="1" fill="currentColor" />}
        {(muscleGroup === "shoulders") && <><rect x="7" y="12" width="5" height="4" rx="2" fill="currentColor" /><rect x="20" y="12" width="5" height="4" rx="2" fill="currentColor" /></>}
        {(muscleGroup === "biceps" || muscleGroup === "triceps" || muscleGroup === "forearms") && <><rect x="7" y="14" width="5" height="7" rx="2" fill="currentColor" /><rect x="20" y="14" width="5" height="7" rx="2" fill="currentColor" /></>}
        {(muscleGroup === "quads") && <><rect x="11" y="22" width="4" height="5" rx="1" fill="currentColor" /><rect x="17" y="22" width="4" height="5" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "hamstrings") && <><rect x="11" y="25" width="4" height="5" rx="1" fill="currentColor" /><rect x="17" y="25" width="4" height="5" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "glutes") && <rect x="11" y="19" width="10" height="4" rx="2" fill="currentColor" />}
        {(muscleGroup === "calves") && <><rect x="11" y="27" width="4" height="3" rx="1" fill="currentColor" /><rect x="17" y="27" width="4" height="3" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "core") && <rect x="13" y="16" width="6" height="6" rx="1" fill="currentColor" />}
        {(muscleGroup === "traps") && <><rect x="10" y="10" width="5" height="4" rx="1" fill="currentColor" /><rect x="17" y="10" width="5" height="4" rx="1" fill="currentColor" /></>}
        {(muscleGroup === "full_body") && <>
          <circle cx="16" cy="8" r="4" fill="currentColor" />
          <rect x="12" y="12" width="8" height="10" rx="2" fill="currentColor" />
          <rect x="7" y="13" width="5" height="8" rx="2" fill="currentColor" />
          <rect x="20" y="13" width="5" height="8" rx="2" fill="currentColor" />
          <rect x="11" y="22" width="4" height="8" rx="2" fill="currentColor" />
          <rect x="17" y="22" width="4" height="8" rx="2" fill="currentColor" />
        </>}
      </svg>
      <div className="flex items-center gap-1.5">
        <span className="inline-block w-2 h-2" style={{ background: color, flexShrink: 0 }} />
        <span className="text-xs" style={{ color: C.t4 }}>Targets: {label}</span>
      </div>
    </div>
  );
}

function ExerciseHistory({ exerciseId }: { exerciseId: number }) {
  const [showHistory, setShowHistory] = useState(false);

  const { data: lastSets, isLoading } = useQuery<SetLog[]>({
    queryKey: ["/api/exercises", exerciseId, "last-sets"],
    enabled: showHistory,
  });

  if (!showHistory) {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); setShowHistory(true); }}
        data-testid={`button-view-history-${exerciseId}`}
        style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          padding: "6px 10px", background: "transparent",
          border: `1px solid ${C.seam}`, color: C.t2, cursor: "pointer",
          fontSize: 11, fontWeight: 600, fontFamily: "'DM Sans',sans-serif",
        }}
      >
        <Ic n="activity" sz={12} col={C.t3} />
        View History
      </button>
    );
  }

  if (isLoading) {
    return (
      <div data-testid={`history-loading-${exerciseId}`}>
        <Label style={{ marginBottom: 8 }}>Recent Sets</Label>
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-5 w-full mb-1" />)}
      </div>
    );
  }

  if (!lastSets || lastSets.length === 0) {
    return (
      <div data-testid={`history-empty-${exerciseId}`}>
        <Label style={{ marginBottom: 6 }}>Recent Sets</Label>
        <div style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>No logged sets yet</div>
      </div>
    );
  }

  return (
    <div data-testid={`history-sets-${exerciseId}`}>
      <Label style={{ marginBottom: 8 }}>Recent Sets</Label>
      <div>
        {lastSets.slice(0, 5).map((set, i, arr) => (
          <div
            key={set.id || i}
            data-testid={`history-set-${exerciseId}-${i}`}
            style={{
              display: "flex", alignItems: "center", gap: 14,
              padding: "6px 0",
              borderBottom: i < arr.length - 1 ? `1px solid ${C.seam}` : "none",
              fontSize: 12, color: C.t3, fontFamily: "'DM Sans',sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span style={{ color: C.t1, fontWeight: 600 }}>Set {set.setNumber}</span>
            <span>{set.weight ? `${set.weight} lbs` : "--"}</span>
            <span>{set.reps ? `${set.reps} reps` : "--"}</span>
            {set.rpe ? <span>RPE {set.rpe}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const MUSCLE_GROUP_FORM_CUES: Record<string, string[]> = {
  chest: ["Retract shoulder blades", "Control the eccentric", "Drive through the floor"],
  back: ["Initiate with shoulder blades", "Squeeze at contraction", "Avoid momentum"],
  shoulders: ["Keep core tight", "Control the negative", "Don't arch excessively"],
  quads: ["Push knees out", "Keep chest up", "Full depth below parallel"],
  hamstrings: ["Push knees out", "Keep chest up", "Full depth below parallel"],
  glutes: ["Push knees out", "Keep chest up", "Full depth below parallel"],
  biceps: ["Keep elbows pinned", "Full extension at bottom", "Squeeze at top"],
  triceps: ["Lock out fully", "Keep elbows stable", "Control the negative"],
};

const DEFAULT_FORM_CUES = ["Maintain control", "Full range of motion", "Breathe rhythmically"];

function getFormCuesForMuscle(muscleGroup: string): string[] {
  return MUSCLE_GROUP_FORM_CUES[muscleGroup] || DEFAULT_FORM_CUES;
}

function parseFormCues(instructions: string): string[] {
  const lines = instructions.split("\n").flatMap(line => {
    if (line.includes(". ")) {
      return line.split(". ").filter(s => s.trim().length > 0).map(s => s.trim().replace(/\.$/, ""));
    }
    return [line.trim()];
  }).filter(s => s.length > 0);
  return lines;
}

export default function ExercisesPage() {
  const [search, setSearch] = useState("");
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data: exercises, isLoading } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const muscleGroups = useMemo(() => {
    if (!exercises) return [];
    const groups = Array.from(
      new Set(exercises.map(e => e.muscleGroup.toLowerCase().replace(/\s+/g, "_")))
    ).sort();
    return groups;
  }, [exercises]);

  const filtered = useMemo(() => {
    if (!exercises) return [];
    let result = exercises;
    if (selectedMuscle) {
      result = result.filter(e => e.muscleGroup.toLowerCase().replace(/\s+/g, "_") === selectedMuscle);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.muscleGroup.toLowerCase().includes(q) ||
        e.equipment.toLowerCase().includes(q)
      );
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, selectedMuscle, search]);

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-10 w-full" />
        {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-16 w-full" />)}
      </div>
    );
  }

  const chipBase = (active: boolean): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", gap: 6,
    padding: "6px 10px", cursor: "pointer", flexShrink: 0,
    background: active ? C.volt : C.ink2,
    color: active ? "#000" : C.t2,
    border: active ? `1px solid ${C.volt}` : `1px solid ${C.seam}`,
    fontSize: 11, fontWeight: 700,
    letterSpacing: 0.4, fontFamily: "'DM Sans',sans-serif",
  });

  return (
    <div style={{ padding: "16px 20px 96px", maxWidth: 512, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h1
          data-testid="text-exercises-title"
          style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 28, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.5 }}
        >Exercises</h1>
        <div style={{ color: C.t3, fontSize: 13, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
          {exercises?.length || 0} exercises in the library
        </div>
      </div>

      <div style={{ position: "relative" }}>
        <div style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }}>
          <Ic n="grip" sz={14} col={C.t4} />
        </div>
        <input
          placeholder="Search exercises..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          data-testid="input-search-exercises"
          style={{
            width: "100%", padding: "10px 36px 10px 34px",
            background: C.ink2, border: `1px solid ${C.seam}`,
            color: C.t1, fontSize: 13, fontFamily: "'DM Sans',sans-serif",
            outline: "none",
          }}
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            data-testid="button-clear-search"
            style={{
              position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)",
              width: 26, height: 26, background: "transparent", border: "none", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Ic n="close" sz={12} col={C.t3} />
          </button>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button
          onClick={() => setSelectedMuscle(null)}
          data-testid="button-filter-all"
          style={chipBase(selectedMuscle === null)}
        >
          All
        </button>
        {muscleGroups.map(mg => (
          <button
            key={mg}
            onClick={() => setSelectedMuscle(mg === selectedMuscle ? null : mg)}
            data-testid={`button-filter-${mg}`}
            style={chipBase(selectedMuscle === mg)}
          >
            <MuscleGroupDot muscleGroup={mg} />
            {MUSCLE_GROUP_LABELS[mg] || mg}
          </button>
        ))}
      </div>

      <Label>{filtered.length} exercise{filtered.length !== 1 ? "s" : ""}</Label>

      <div style={{ display: "flex", flexDirection: "column", gap: 1, background: C.seam, border: `1px solid ${C.seam}` }}>
        {filtered.map(exercise => {
          const isExpanded = expandedId === exercise.id;
          const dotColor = MUSCLE_DOT_HEX[exercise.muscleGroup.toLowerCase().replace(/\s+/g, "_")] || C.t4;
          return (
            <div
              key={exercise.id}
              style={{ background: C.ink2 }}
            >
              <button
                onClick={() => setExpandedId(isExpanded ? null : exercise.id)}
                data-testid={`card-exercise-${exercise.id}`}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 12,
                  padding: "12px 14px", background: "none", border: "none",
                  cursor: "pointer", textAlign: "left",
                }}
              >
                <div style={{ width: 3, height: 36, background: dotColor, flexShrink: 0 }} />
                <div style={{ width: 40, height: 40, overflow: "hidden", flexShrink: 0 }}>
                  <img
                    src={MUSCLE_IMAGES[exercise.muscleGroup] || imgDefault}
                    alt={exercise.muscleGroup}
                    loading="lazy"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    color: C.t1, fontSize: 14, fontWeight: 700,
                    fontFamily: "'DM Sans',sans-serif",
                    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  }}>{exercise.name}</div>
                  <div style={{
                    color: C.t4, fontSize: 9, fontWeight: 600, letterSpacing: 1.5,
                    textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
                    marginTop: 3,
                  }}>{exercise.muscleGroup.replace(/_/g, " ")}</div>
                </div>
                <Ic n="chevD" sz={12} col={C.t4} sx={{ transform: isExpanded ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
              </button>

              {isExpanded && (
                <div style={{ padding: "0 14px 16px 30px", display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ height: 1, background: C.seam }} />

                  <div>
                    <span
                      data-testid={`badge-equipment-${exercise.id}`}
                      style={{
                        display: "inline-flex", alignItems: "center", gap: 5,
                        padding: "3px 8px", border: `1px solid ${C.seam}`,
                        color: C.t3, fontSize: 10, fontWeight: 600,
                        letterSpacing: 0.6, fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      <Ic n="trophy" sz={10} col={C.t4} />
                      {exercise.equipment}
                    </span>
                  </div>

                  <MuscleGroupIndicator muscleGroup={exercise.muscleGroup} />

                  <ExerciseGif exerciseId={exercise.id} exerciseName={exercise.name} />

                  {exercise.description && (
                    <div
                      data-testid={`text-description-${exercise.id}`}
                      style={{ color: C.t3, fontSize: 13, lineHeight: 1.5, fontFamily: "'DM Sans',sans-serif" }}
                    >{exercise.description}</div>
                  )}

                  <div data-testid={`section-form-cues-${exercise.id}`}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                      <Ic n="activity" sz={12} col={C.t4} />
                      <Label>Form Cues</Label>
                    </div>
                    {exercise.instructions && (
                      <ul style={{ margin: 0, paddingLeft: 16, marginBottom: 8 }}>
                        {parseFormCues(exercise.instructions).map((cue, i) => (
                          <li
                            key={i}
                            data-testid={`text-cue-${exercise.id}-${i}`}
                            style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, fontFamily: "'DM Sans',sans-serif" }}
                          >{cue}</li>
                        ))}
                      </ul>
                    )}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {getFormCuesForMuscle(exercise.muscleGroup).map((cue, i) => (
                        <span
                          key={i}
                          data-testid={`badge-form-cue-${exercise.id}-${i}`}
                          style={{
                            padding: "2px 6px", border: `1px solid ${C.seam}`,
                            color: C.t3, fontSize: 10, fontFamily: "'DM Sans',sans-serif",
                          }}
                        >{cue}</span>
                      ))}
                    </div>
                  </div>

                  {exercise.notes && (
                    <div
                      data-testid={`text-notes-${exercise.id}`}
                      style={{ color: C.t4, fontSize: 12, fontStyle: "italic", fontFamily: "'DM Sans',sans-serif" }}
                    >{exercise.notes}</div>
                  )}

                  {exercise.alternatives && exercise.alternatives.length > 0 && (
                    <div data-testid={`section-alternatives-${exercise.id}`}>
                      <Label style={{ marginBottom: 8 }}>Alternative Exercises</Label>
                      <div>
                        {exercise.alternatives.map((alt, i, arr) => (
                          <div
                            key={i}
                            data-testid={`alt-exercise-${exercise.id}-${i}`}
                            style={{
                              display: "flex", alignItems: "center", gap: 8, padding: "5px 0",
                              borderBottom: i < arr.length - 1 ? `1px solid ${C.seam}` : "none",
                            }}
                          >
                            <Ic n="arrow" sz={11} col={C.t4} />
                            <span style={{ color: C.t2, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>{alt}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {exercise.videoUrl && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span
                        data-testid={`badge-demo-${exercise.id}`}
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 5,
                          padding: "3px 8px", background: tint(C.volt, 8),
                          border: `1px solid ${tint(C.volt, 16)}`, color: C.volt,
                          fontSize: 10, fontWeight: 700, letterSpacing: 0.6,
                          textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
                        }}
                      >Demo</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open(exercise.videoUrl!, "_blank", "noopener,noreferrer");
                        }}
                        data-testid={`button-video-${exercise.id}`}
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 6,
                          padding: "6px 10px", background: "transparent",
                          border: `1px solid ${C.seam}`, color: C.t2, cursor: "pointer",
                          fontSize: 11, fontWeight: 600, fontFamily: "'DM Sans',sans-serif",
                        }}
                      >
                        <Ic n="activity" sz={11} col={C.t3} />
                        Watch Form Guide
                        <Ic n="arrow" sz={10} col={C.t4} />
                      </button>
                    </div>
                  )}

                  <ExerciseHistory exerciseId={exercise.id} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
