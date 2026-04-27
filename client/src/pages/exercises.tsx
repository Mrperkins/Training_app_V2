import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import { useLocation } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Exercise, SetLog, UserProfile } from "@shared/schema";
import { C, Ic, Label, tint, Dots } from "@/lib/volt";
import { PATHWAYS, type PathwayKey, exerciseConflictsWithPathway } from "@shared/pathways";
import type { ReactNode } from "react";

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

import imgBackSquat from "@/assets/images/exercises/back-squat.jpg";
import imgBenchPress from "@/assets/images/exercises/barbell-bench-press.jpg";
import imgBarbellCurl from "@/assets/images/exercises/barbell-curl.jpg";
import imgBarbellRow from "@/assets/images/exercises/barbell-row.jpg";
import imgBulgarianSplit from "@/assets/images/exercises/bulgarian-split-squat.jpg";
import imgCableFly from "@/assets/images/exercises/cable-fly.jpg";
import imgCalfRaise from "@/assets/images/exercises/calf-raise.jpg";
import imgDeadlift from "@/assets/images/exercises/deadlift.jpg";
import imgDip from "@/assets/images/exercises/dip.jpg";
import imgDumbbellCurl from "@/assets/images/exercises/dumbbell-curl.jpg";
import imgFacePull from "@/assets/images/exercises/face-pull.jpg";
import imgFrontSquat from "@/assets/images/exercises/front-squat.jpg";
import imgGoodMorning from "@/assets/images/exercises/good-morning.jpg";
import imgHammerCurl from "@/assets/images/exercises/hammer-curl.jpg";
import imgHangingLeg from "@/assets/images/exercises/hanging-leg-raise.jpg";
import imgHipThrust from "@/assets/images/exercises/hip-thrust.jpg";
import imgInclinePress from "@/assets/images/exercises/incline-press.jpg";
import imgLateralRaise from "@/assets/images/exercises/lateral-raise.jpg";
import imgLatPulldown from "@/assets/images/exercises/lat-pulldown.jpg";
import imgLegCurl from "@/assets/images/exercises/leg-curl.jpg";
import imgLegExtension from "@/assets/images/exercises/leg-extension.jpg";
import imgLegPress from "@/assets/images/exercises/leg-press.jpg";
import imgOverheadPress from "@/assets/images/exercises/overhead-press.jpg";
import imgPlank from "@/assets/images/exercises/plank.jpg";
import imgPullUp from "@/assets/images/exercises/pull-up.jpg";
import imgPushUp from "@/assets/images/exercises/push-up.jpg";
import imgRdl from "@/assets/images/exercises/romanian-deadlift.jpg";
import imgShrug from "@/assets/images/exercises/shrug.jpg";
import imgSkullCrusher from "@/assets/images/exercises/skull-crusher.jpg";
import imgTricepsPressdown from "@/assets/images/exercises/triceps-pressdown.jpg";

// ─── Hero KPI cell — matches analytics/programs hero strip ───────────
function HeroKpi({
  val, sub, color, borderRight, testId,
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
        borderRight: borderRight ? `1px solid ${C.seamB}` : "none",
      }}
      data-testid={testId}
    >
      <div style={{ fontFamily: "'Bebas Neue','Rajdhani',sans-serif", fontSize: 22, color, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{val}</div>
      <div
        style={{
          fontSize: 9,
          fontWeight: 600,
          color: C.t4,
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

const MUSCLE_IMAGES: Record<string, string> = {
  chest: imgChest, back: imgBack, shoulders: imgShoulders,
  quads: imgQuads, hamstrings: imgHamstrings, glutes: imgGlutes,
  biceps: imgBiceps, triceps: imgTriceps, core: imgCore,
  calves: imgCalves, traps: imgTraps, full_body: imgDefault,
};

// Per-exercise stock photos. Keyed by lowercase exercise name (the same form
// used in the seed list). The lookup falls back to the muscle-group webp when
// no specific image is mapped, so unmapped exercises still get visuals.
const NAME_TO_IMAGE: Record<string, string> = {
  // Squats
  "back squat": imgBackSquat,
  "low-bar back squat": imgBackSquat,
  "pause high-bar squat": imgBackSquat,
  "sumo box squat": imgBackSquat,
  "front squat": imgFrontSquat,
  // Bench / chest press
  "barbell bench press": imgBenchPress,
  "pause barbell bench press": imgBenchPress,
  "flat-back barbell bench press": imgBenchPress,
  "barbell floor press": imgBenchPress,
  "close-grip bench press": imgBenchPress,
  "dumbbell incline press": imgInclinePress,
  "incline barbell press": imgInclinePress,
  "incline dumbbell press": imgInclinePress,
  "standing arnold dumbbell press": imgOverheadPress,
  "dumbbell seated shoulder press": imgOverheadPress,
  // Deadlift family
  "deadlift": imgDeadlift,
  "pause deadlift": imgDeadlift,
  "block pull": imgDeadlift,
  "romanian deadlift": imgRdl,
  "snatch-grip romanian deadlift": imgRdl,
  "pull-through": imgRdl,
  // Overhead press
  "overhead press": imgOverheadPress,
  "military press": imgOverheadPress,
  // Pull-ups / chin-ups
  "weighted pull-up": imgPullUp,
  "neutral grip pull-up": imgPullUp,
  "eccentric-accentuated pull-up": imgPullUp,
  "chin-up": imgPullUp,
  "single-arm lat pulldown": imgLatPulldown,
  "lat pulldown": imgLatPulldown,
  "behind-neck lat pulldown": imgLatPulldown,
  "neutral-grip pulldown": imgLatPulldown,
  "lat pullover": imgLatPulldown,
  // Dips
  "weighted dip": imgDip,
  "assisted dip": imgDip,
  // Rows
  "pendlay row": imgBarbellRow,
  "helms row": imgBarbellRow,
  "chest-supported dumbbell row": imgBarbellRow,
  "chest-supported t-bar row": imgBarbellRow,
  "dumbbell row": imgBarbellRow,
  "single-arm row": imgBarbellRow,
  // Hip / glute
  "hip thrust": imgHipThrust,
  "hip abduction": imgHipThrust,
  "band lateral walk": imgHipThrust,
  "barbell 45 degree hyperextension": imgGoodMorning,
  "good morning": imgGoodMorning,
  // Bulgarian / lunge
  "bulgarian split squat": imgBulgarianSplit,
  "dumbbell walking lunge": imgBulgarianSplit,
  // Leg machines
  "leg extension": imgLegExtension,
  "single-leg leg extension": imgLegExtension,
  "leg curl": imgLegCurl,
  "lying leg curl": imgLegCurl,
  "nordic ham curl": imgLegCurl,
  "glute ham raise": imgLegCurl,
  // Curl family
  "barbell curl": imgBarbellCurl,
  "ez bar curl": imgBarbellCurl,
  "single-arm cable curl": imgBarbellCurl,
  "dumbbell supinated curl": imgDumbbellCurl,
  "incline dumbbell curl": imgDumbbellCurl,
  "concentration bicep curl": imgDumbbellCurl,
  "hammer curl": imgHammerCurl,
  // Triceps
  "triceps pressdown": imgTricepsPressdown,
  "single-arm rope tricep extension": imgTricepsPressdown,
  "barbell skull crusher": imgSkullCrusher,
  "floor skull crusher": imgSkullCrusher,
  // Lateral raise / shoulders / face pull
  "dumbbell lateral raise": imgLateralRaise,
  "lean-away lateral raise": imgLateralRaise,
  "cable lateral raise": imgLateralRaise,
  "upright row": imgLateralRaise,
  "face pull": imgFacePull,
  "seated face pull": imgFacePull,
  "band pull-apart": imgFacePull,
  // Chest flye / pec
  "pec flye": imgCableFly,
  "pec deck": imgCableFly,
  "reverse pec deck": imgCableFly,
  "cable flye": imgCableFly,
  // Push-up / plank
  "deficit push-up": imgPushUp,
  // Calves
  "standing calf raise": imgCalfRaise,
  "seated calf raise": imgCalfRaise,
  // Traps
  "dumbbell shrug": imgShrug,
  "incline shrug": imgShrug,
  // Core
  "hanging leg raise": imgHangingLeg,
  "v sit-up": imgHangingLeg,
  "bicycle crunch": imgHangingLeg,
  "neck flexion/extension": imgDefault,
};

function imageForExercise(ex: { name: string; muscleGroup: string }): string {
  const k = ex.name.toLowerCase().trim();
  if (NAME_TO_IMAGE[k]) return NAME_TO_IMAGE[k];
  const mg = ex.muscleGroup.toLowerCase().replace(/\s+/g, "_");
  return MUSCLE_IMAGES[mg] || imgDefault;
}

function muscleSlug(mg: string): string {
  return mg.toLowerCase().replace(/\s+/g, "_");
}

const MUSCLE_GROUP_LABELS: Record<string, string> = {
  chest: "Chest", back: "Back", shoulders: "Shoulders",
  quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes",
  biceps: "Biceps", triceps: "Triceps", core: "Core",
  calves: "Calves", traps: "Traps", forearms: "Forearms",
  full_body: "Full Body",
};

const MUSCLE_GROUP_TEXT_COLORS: Record<string, string> = {
  chest: "#ef4444", back: "#3b82f6", shoulders: "#f97316",
  quads: "#10b981", hamstrings: "#14b8a6", glutes: "#ec4899",
  biceps: "#8b5cf6", triceps: "#6366f1", core: "#facc15",
  calves: "#84cc16", traps: "#06b6d4", forearms: "#f59e0b",
  full_body: "#d946ef",
};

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
  return instructions
    .split("\n")
    .flatMap(line => line.includes(". ")
      ? line.split(". ").map(s => s.trim().replace(/\.$/, ""))
      : [line.trim()])
    .filter(s => s.length > 0);
}

function ExerciseGif({
  exerciseId, exerciseName, fallbackImg,
}: {
  exerciseId: number;
  exerciseName: string;
  fallbackImg: string;
}) {
  const { data, isLoading } = useQuery<{ gifUrl: string | null }>({
    queryKey: ["/api/exercises", exerciseId, "gif"],
  });

  if (isLoading) {
    return (
      <div
        data-testid={`gif-loading-${exerciseId}`}
        style={{
          background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 14,
          height: 200, display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <Dots />
      </div>
    );
  }

  // When no animated GIF exists (or the lookup failed) we still need to show
  // the user something useful, so render the muscle / exercise still image
  // in the same demo slot. The container keeps the same demo testid so test
  // automation that relies on it continues to work.
  if (!data?.gifUrl) {
    return (
      <div
        data-testid={`badge-demo-${exerciseId}`}
        style={{
          background: C.ink2, borderRadius: 14, overflow: "hidden",
          border: `1px solid ${C.seam}`, position: "relative",
        }}
      >
        <img
          src={fallbackImg}
          alt={`${exerciseName} reference photo`}
          data-testid={`img-gif-fallback-${exerciseId}`}
          style={{ width: "100%", maxHeight: 300, objectFit: "cover", display: "block" }}
          loading="lazy"
        />
        <div
          style={{
            position: "absolute", top: 8, left: 8,
            background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)",
            borderRadius: 7, padding: "3px 7px",
            fontSize: 9, fontWeight: 700, color: C.t3,
            textTransform: "uppercase", letterSpacing: 0.8,
            fontFamily: "'DM Sans',sans-serif",
          }}
        >Reference</div>
      </div>
    );
  }

  return (
    <div
      data-testid={`gif-container-${exerciseId}`}
      style={{
        background: C.ink2, borderRadius: 14, overflow: "hidden",
        textAlign: "center", border: `1px solid ${C.seam}`,
      }}
    >
      <span data-testid={`badge-demo-${exerciseId}`} hidden />
      <img
        src={data.gifUrl}
        alt={`${exerciseName} form demonstration`}
        data-testid={`img-gif-${exerciseId}`}
        style={{ width: "100%", maxHeight: 300, objectFit: "contain" }}
        loading="lazy"
      />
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
        onClick={() => setShowHistory(true)}
        data-testid={`button-view-history-${exerciseId}`}
        style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          padding: "8px 12px", background: "transparent",
          border: `1px solid ${C.seam}`, borderRadius: 10,
          color: C.t2, cursor: "pointer",
          fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans',sans-serif",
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
        <div style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>
          No logged sets yet
        </div>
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
              padding: "8px 0",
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

// ── Card grid item ────────────────────────────────────────────────────
function ExerciseCard({
  ex, onOpen, onToggleFav, isFav, contraindication, pathwayLabel,
}: {
  ex: Exercise;
  onOpen: () => void;
  onToggleFav: () => void;
  isFav: boolean;
  contraindication?: string | null;
  pathwayLabel?: string | null;
}) {
  const img = imageForExercise(ex);
  const muscleSlugStr = muscleSlug(ex.muscleGroup);
  const muscleLabel = MUSCLE_GROUP_LABELS[muscleSlugStr] || ex.muscleGroup;
  return (
    <button
      onClick={onOpen}
      data-testid={`card-exercise-${ex.id}`}
      style={{
        display: "block", textAlign: "left", padding: 0,
        borderRadius: 16, overflow: "hidden", cursor: "pointer",
        background: C.ink2,
        border: contraindication
          ? `1px solid ${tint(C.amber, 60)}`
          : `1px solid ${C.seam}`,
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute", top: 0, left: 0, right: 0, height: 2,
          background: contraindication
            ? `linear-gradient(90deg, ${tint(C.amber, 60)}, transparent)`
            : `linear-gradient(90deg, ${tint(C.volt, 35)}, transparent)`,
          zIndex: 2,
        }}
      />
      <div
        style={{
          aspectRatio: "1 / 1", position: "relative",
          background: C.ink2, overflow: "hidden",
        }}
      >
        <img
          src={img}
          alt={ex.name}
          loading="lazy"
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        {/* equipment tag */}
        <div
          data-testid={`badge-equipment-${ex.id}`}
          style={{
            position: "absolute", top: 9, left: 9,
            background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)",
            borderRadius: 7, padding: "3px 7px",
            fontSize: 9, fontWeight: 700, color: C.t2,
            textTransform: "uppercase", letterSpacing: 0.8,
            fontFamily: "'DM Sans',sans-serif",
          }}
        >{ex.equipment}</div>
        {/* favourite */}
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => { e.stopPropagation(); onToggleFav(); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); onToggleFav(); } }}
          data-testid={`button-fav-${ex.id}`}
          style={{
            position: "absolute", top: 7, right: 7,
            width: 28, height: 28, borderRadius: 8,
            background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)",
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer",
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill={isFav ? C.volt : "none"}
            stroke={isFav ? C.volt : C.t3} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
        </div>
        {/* bottom gradient */}
        <div
          style={{
            position: "absolute", bottom: 0, left: 0, right: 0, height: "45%",
            background: "linear-gradient(transparent, rgba(17,17,17,0.96))",
          }}
        />
        {contraindication && (
          <div
            data-testid={`chip-contraindication-${ex.id}`}
            aria-label={`Caution: ${pathwayLabel ?? "Pathway"} — ${contraindication}`}
            title={contraindication}
            style={{
              position: "absolute", bottom: 9, right: 9,
              background: tint(C.amber, 30),
              color: "#000",
              borderRadius: 6, padding: "3px 6px",
              fontSize: 8, fontWeight: 800,
              textTransform: "uppercase", letterSpacing: 1,
              fontFamily: "'DM Sans',sans-serif",
              display: "flex", alignItems: "center", gap: 3,
              zIndex: 2,
              maxWidth: "calc(100% - 18px)",
            }}
          >
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            Caution{pathwayLabel ? `: ${pathwayLabel}` : ""}
          </div>
        )}
      </div>
      <div style={{ padding: "10px 12px 12px" }}>
        <div
          data-testid={`text-exercise-name-${ex.id}`}
          style={{
            fontSize: 13, fontWeight: 700, color: C.t1,
            lineHeight: 1.3, marginBottom: 4,
            fontFamily: "'DM Sans',sans-serif",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          }}
        >{ex.name}</div>
        <div
          data-testid={`indicator-muscle-${muscleSlugStr}`}
          style={{
            display: "flex", alignItems: "center", gap: 6,
          }}
        >
          <span
            aria-hidden
            data-testid={`dot-muscle-${muscleSlugStr}`}
            style={{
              width: 6, height: 6, borderRadius: "50%",
              background: MUSCLE_GROUP_TEXT_COLORS[muscleSlugStr] || C.volt,
              flexShrink: 0,
            }}
          />
          <div
            data-testid={`text-muscle-${ex.id}`}
            style={{
              fontSize: 10, fontWeight: 600, color: C.t4,
              textTransform: "uppercase", letterSpacing: 0.8,
              fontFamily: "'DM Sans',sans-serif",
            }}
          >{muscleLabel}</div>
        </div>
      </div>
    </button>
  );
}

// ── Bottom sheet ──────────────────────────────────────────────────────
function ExerciseDetailSheet({
  exercise, allExercises, onClose, onJumpTo, onAddToWorkout, addPending,
}: {
  exercise: Exercise;
  allExercises: Exercise[];
  onClose: () => void;
  onJumpTo: (ex: Exercise) => void;
  onAddToWorkout: () => void;
  addPending: boolean;
}) {
  const [view, setView] = useState<"detail" | "variations">("detail");
  // Reset to detail view whenever the sheet shifts to a different exercise.
  useEffect(() => { setView("detail"); }, [exercise.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const muscleSlugStr = muscleSlug(exercise.muscleGroup);
  const muscleLabel = MUSCLE_GROUP_LABELS[muscleSlugStr] || exercise.muscleGroup;
  const accent = MUSCLE_GROUP_TEXT_COLORS[muscleSlugStr] || C.volt;
  const cueBadges = getFormCuesForMuscle(exercise.muscleGroup);
  const altList = exercise.alternatives || [];

  // Resolve alternative names (case-insensitive) to actual Exercise rows.
  const altExercises: Array<{ alt: string; ex: Exercise | null }> = altList.map(alt => {
    const match = allExercises.find(e => e.name.toLowerCase() === alt.toLowerCase());
    return { alt, ex: match || null };
  });

  return (
    <>
      <style>{`
        @keyframes voltSheetFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes voltSheetUp {
          from { transform: translate(-50%, 100%); }
          to   { transform: translate(-50%, 0); }
        }
      `}</style>
      <div
        onClick={onClose}
        data-testid="sheet-scrim"
        style={{
          position: "fixed", inset: 0, zIndex: 80,
          background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)",
          animation: "voltSheetFadeIn 0.18s ease",
        }}
      />
      <div
        data-testid={`sheet-exercise-${exercise.id}`}
        style={{
          position: "fixed", bottom: 0, left: "50%",
          width: "100%", maxWidth: 480, zIndex: 90,
          background: "#141414", borderRadius: "24px 24px 0 0",
          border: `1px solid ${C.seam}`, borderBottom: "none",
          height: "min(92vh, 760px)",
          display: "flex", flexDirection: "column",
          animation: "voltSheetUp 0.25s cubic-bezier(.32,0,.67,0) forwards",
          transform: "translateX(-50%)",
        }}
      >
        {/* drag handle */}
        <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 4px", flexShrink: 0 }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: C.seamB }} />
        </div>

        {/* scrollable body */}
        <div
          data-testid="sheet-body"
          style={{ flex: 1, overflowY: "auto", padding: "12px 24px 24px" }}
        >
          {view === "detail" ? (
            <DetailView
              exercise={exercise}
              accent={accent}
              muscleLabel={muscleLabel}
              cueBadges={cueBadges}
              altList={altList}
              onClose={onClose}
            />
          ) : (
            <VariationsView
              exercise={exercise}
              altExercises={altExercises}
              onClose={onClose}
              onBack={() => setView("detail")}
              onPick={(ex) => onJumpTo(ex)}
            />
          )}
        </div>

        {/* sticky CTA footer */}
        <div
          style={{
            padding: "12px 24px 22px",
            borderTop: `1px solid ${C.seam}`,
            background: "#141414",
            display: "flex", gap: 10, flexShrink: 0,
          }}
        >
          <button
            onClick={onAddToWorkout}
            disabled={addPending}
            data-testid={`button-add-to-workout-${exercise.id}`}
            style={{
              flex: 1, height: 50, borderRadius: 14,
              background: addPending ? tint(C.volt, 60) : C.volt,
              color: "#000", border: "none",
              fontFamily: "'Rajdhani',sans-serif", fontSize: 18,
              fontWeight: 700, letterSpacing: 1.5,
              cursor: addPending ? "wait" : "pointer",
              boxShadow: `0 4px 20px ${tint(C.volt, 30)}`,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            {addPending ? <Dots color="#000" /> : <>ADD TO WORKOUT</>}
          </button>
          <button
            onClick={() => setView(view === "variations" ? "detail" : "variations")}
            data-testid={`button-variations-${exercise.id}`}
            style={{
              minWidth: 110, height: 50, borderRadius: 14,
              background: view === "variations" ? tint(C.volt, 14) : C.ink2,
              border: `1px solid ${view === "variations" ? tint(C.volt, 35) : C.seam}`,
              color: view === "variations" ? C.volt : C.t2,
              cursor: "pointer",
              fontFamily: "'Rajdhani',sans-serif", fontSize: 14,
              fontWeight: 700, letterSpacing: 1.4,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              padding: "0 14px",
            }}
          >
            <Ic n="refresh" sz={14} col={view === "variations" ? C.volt : C.t3} />
            VARIATIONS
          </button>
        </div>
      </div>
    </>
  );
}

function DetailView({
  exercise, accent, muscleLabel, cueBadges, altList, onClose,
}: {
  exercise: Exercise;
  accent: string;
  muscleLabel: string;
  cueBadges: string[];
  altList: string[];
  onClose: () => void;
}) {
  return (
    <>
      {/* header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 18 }}>
        <div style={{ flex: 1, paddingRight: 12 }}>
          <div
            data-testid={`text-sheet-muscle-eyebrow-${exercise.id}`}
            style={{
              fontSize: 10, fontWeight: 700, color: accent,
              textTransform: "uppercase", letterSpacing: 1.3, marginBottom: 6,
              fontFamily: "'DM Sans',sans-serif",
            }}
          >{muscleLabel}</div>
          <div
            data-testid={`text-sheet-name-${exercise.id}`}
            style={{
              fontFamily: "'Rajdhani',sans-serif", fontSize: 30,
              color: C.t1, letterSpacing: 0.5, lineHeight: 0.95, fontWeight: 700,
              textTransform: "uppercase",
            }}
          >{exercise.name}</div>
        </div>
        <button
          onClick={onClose}
          data-testid="button-close-sheet"
          style={{
            width: 32, height: 32, borderRadius: 10, flexShrink: 0,
            background: C.ink2, border: `1px solid ${C.seam}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer",
          }}
        >
          <Ic n="close" sz={14} col={C.t3} />
        </button>
      </div>

      {/* equipment + muscle chips */}
      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        <SheetChip k="Equipment" v={exercise.equipment} testid={`chip-equipment-${exercise.id}`} />
        <SheetChip k="Muscle" v={muscleLabel} testid={`chip-muscle-${exercise.id}`} />
      </div>

      {/* about */}
      {exercise.description && (
        <div
          data-testid={`text-description-${exercise.id}`}
          style={{
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderRadius: 14, padding: "14px 16px", marginBottom: 18,
          }}
        >
          <Label style={{ marginBottom: 8 }}>About</Label>
          <div style={{
            fontSize: 13, color: C.t3, lineHeight: 1.65,
            fontFamily: "'DM Sans',sans-serif",
          }}>{exercise.description}</div>
        </div>
      )}

      {/* media: animated GIF if available, else static reference image */}
      <div style={{ marginBottom: 18 }}>
        <ExerciseGif
          exerciseId={exercise.id}
          exerciseName={exercise.name}
          fallbackImg={imageForExercise(exercise)}
        />
      </div>

      {/* form cues */}
      <div data-testid={`section-form-cues-${exercise.id}`} style={{
        background: C.ink2, border: `1px solid ${C.seam}`,
        borderRadius: 14, padding: "14px 16px", marginBottom: 18,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
          <Ic n="activity" sz={12} col={accent} />
          <Label>Form Cues</Label>
        </div>
        {exercise.instructions && (
          <ul style={{ margin: 0, paddingLeft: 16, marginBottom: 10 }}>
            {parseFormCues(exercise.instructions).map((cue, i) => (
              <li
                key={i}
                data-testid={`text-cue-${exercise.id}-${i}`}
                style={{ color: C.t3, fontSize: 13, lineHeight: 1.55, fontFamily: "'DM Sans',sans-serif" }}
              >{cue}</li>
            ))}
          </ul>
        )}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {cueBadges.map((cue, i) => (
            <span
              key={i}
              data-testid={`badge-form-cue-${exercise.id}-${i}`}
              style={{
                padding: "4px 8px", borderRadius: 8,
                border: `1px solid ${C.seam}`, color: C.t3,
                fontSize: 10, fontFamily: "'DM Sans',sans-serif",
              }}
            >{cue}</span>
          ))}
        </div>
      </div>

      {altList.length > 0 && (
        <div
          data-testid={`section-alternatives-${exercise.id}`}
          style={{
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderRadius: 14, padding: "14px 16px", marginBottom: 18,
          }}
        >
          <Label style={{ marginBottom: 10 }}>Alternatives</Label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {altList.map((alt, i) => (
              <span
                key={i}
                data-testid={`alt-exercise-${exercise.id}-${i}`}
                style={{
                  padding: "4px 8px", borderRadius: 8,
                  border: `1px solid ${C.seam}`, background: C.ink,
                  color: C.t2, fontSize: 11, fontFamily: "'DM Sans',sans-serif",
                }}
              >{alt}</span>
            ))}
          </div>
        </div>
      )}

      {exercise.notes && (
        <div
          data-testid={`text-notes-${exercise.id}`}
          style={{
            color: C.t4, fontSize: 12, fontStyle: "italic",
            fontFamily: "'DM Sans',sans-serif", marginBottom: 18, lineHeight: 1.6,
          }}
        >{exercise.notes}</div>
      )}

      {exercise.videoUrl && (
        <div style={{ marginBottom: 18 }}>
          <button
            onClick={() => window.open(exercise.videoUrl!, "_blank", "noopener,noreferrer")}
            data-testid={`button-video-${exercise.id}`}
            style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              padding: "10px 14px", background: tint(C.volt, 8),
              border: `1px solid ${tint(C.volt, 22)}`, borderRadius: 10,
              color: C.volt, cursor: "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.5,
              textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif",
            }}
          >
            <Ic n="activity" sz={12} col={C.volt} />
            Watch Form Guide
            <Ic n="arrow" sz={11} col={C.volt} />
          </button>
        </div>
      )}

      <ExerciseHistory exerciseId={exercise.id} />
    </>
  );
}

function SheetChip({ k, v, testid }: { k: string; v: string; testid: string }) {
  return (
    <div
      data-testid={testid}
      style={{
        background: C.ink2, border: `1px solid ${C.seam}`,
        borderRadius: 12, padding: "9px 14px",
      }}
    >
      <div style={{
        fontSize: 9, fontWeight: 700, color: C.t4,
        textTransform: "uppercase", letterSpacing: 1, marginBottom: 3,
        fontFamily: "'DM Sans',sans-serif",
      }}>{k}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.t2, fontFamily: "'DM Sans',sans-serif" }}>{v}</div>
    </div>
  );
}

function VariationsView({
  exercise, altExercises, onBack, onClose, onPick,
}: {
  exercise: Exercise;
  altExercises: Array<{ alt: string; ex: Exercise | null }>;
  onBack: () => void;
  onClose: () => void;
  onPick: (ex: Exercise) => void;
}) {
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
        <button
          onClick={onBack}
          data-testid="button-variations-back"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            background: "transparent", border: "none",
            color: C.t2, cursor: "pointer", padding: "4px 0",
            fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans',sans-serif",
            letterSpacing: 0.4, textTransform: "uppercase",
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke={C.t3} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </button>
        <button
          onClick={onClose}
          data-testid="button-close-sheet-variations"
          style={{
            width: 32, height: 32, borderRadius: 10,
            background: C.ink2, border: `1px solid ${C.seam}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer",
          }}
        >
          <Ic n="close" sz={14} col={C.t3} />
        </button>
      </div>

      <div style={{
        fontSize: 10, fontWeight: 700, color: C.volt,
        textTransform: "uppercase", letterSpacing: 1.3, marginBottom: 6,
        fontFamily: "'DM Sans',sans-serif",
      }}>Variations of</div>
      <div
        data-testid="text-variations-source"
        style={{
          fontFamily: "'Rajdhani',sans-serif", fontSize: 26,
          color: C.t1, letterSpacing: 0.5, lineHeight: 1, fontWeight: 700,
          textTransform: "uppercase", marginBottom: 18,
        }}
      >{exercise.name}</div>

      {altExercises.length === 0 ? (
        <div
          data-testid="empty-variations"
          style={{
            padding: "40px 16px", textAlign: "center",
            background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 14,
          }}
        >
          <div style={{
            fontFamily: "'Rajdhani',sans-serif", fontSize: 24, color: C.t4,
            letterSpacing: 1, marginBottom: 8, fontWeight: 700,
          }}>NO VARIATIONS YET</div>
          <div style={{
            fontSize: 13, color: C.t4, fontFamily: "'DM Sans',sans-serif",
          }}>Coach hasn't tagged alternatives for this lift.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {altExercises.map(({ alt, ex }, i) => {
            if (!ex) {
              return (
                <div
                  key={i}
                  data-testid={`variation-untracked-${i}`}
                  style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: 12, borderRadius: 12,
                    background: C.ink2, border: `1px solid ${C.seam}`,
                  }}
                >
                  <div style={{
                    width: 56, height: 56, borderRadius: 10, flexShrink: 0,
                    background: C.ink, display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <Ic n="grip" sz={16} col={C.t4} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: 13, fontWeight: 600, color: C.t2,
                      fontFamily: "'DM Sans',sans-serif",
                    }}>{alt}</div>
                    <div style={{
                      fontSize: 10, fontWeight: 600, color: C.t4,
                      textTransform: "uppercase", letterSpacing: 0.6,
                      marginTop: 3, fontFamily: "'DM Sans',sans-serif",
                    }}>Reference only</div>
                  </div>
                </div>
              );
            }
            const muscle = MUSCLE_GROUP_LABELS[muscleSlug(ex.muscleGroup)] || ex.muscleGroup;
            return (
              <button
                key={ex.id}
                onClick={() => onPick(ex)}
                data-testid={`variation-card-${ex.id}`}
                style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: 12, borderRadius: 12, textAlign: "left",
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  cursor: "pointer",
                }}
              >
                <div style={{
                  width: 56, height: 56, borderRadius: 10,
                  flexShrink: 0, overflow: "hidden", background: C.ink,
                }}>
                  <img
                    src={imageForExercise(ex)}
                    alt={ex.name}
                    loading="lazy"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 13, fontWeight: 700, color: C.t1,
                    fontFamily: "'DM Sans',sans-serif",
                    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  }}>{ex.name}</div>
                  <div style={{
                    display: "flex", gap: 8, marginTop: 4,
                    fontSize: 10, fontWeight: 600, color: C.t4,
                    textTransform: "uppercase", letterSpacing: 0.6,
                    fontFamily: "'DM Sans',sans-serif",
                  }}>
                    <span>{muscle}</span>
                    <span>·</span>
                    <span>{ex.equipment}</span>
                  </div>
                </div>
                <Ic n="chevR" sz={14} col={C.t4} />
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

// ── Main page ────────────────────────────────────────────────────────
const FAV_STORAGE_KEY = "volt:exercise-favs";

function loadFavs(): Set<number> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return new Set(arr.filter((n: unknown) => typeof n === "number"));
  } catch {}
  return new Set();
}

function saveFavs(favs: Set<number>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(Array.from(favs)));
  } catch {}
}

export default function ExercisesPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [favs, setFavs] = useState<Set<number>>(() => loadFavs());
  // Persisted "hide contraindicated" toggle — defaults OFF so the first
  // paint of the library shows everything; the athlete opts in to filter.
  const [hideContraindicated, setHideContraindicated] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const raw = window.localStorage.getItem("volt.exercises.hideContra");
    return raw === "1";
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("volt.exercises.hideContra", hideContraindicated ? "1" : "0");
  }, [hideContraindicated]);

  const { data: exercises, isLoading } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  const { data: activeProgram } = useQuery<{ id?: number } | null>({
    queryKey: ["/api/active-program"],
  });

  // User pathway — drives the per-card caution chip and the "hide
  // contraindicated" toggle. Empty pathway falls through as no-op.
  const { data: userProfile } = useQuery<UserProfile | null>({
    queryKey: ["/api/profile"],
  });
  const userPathway = (userProfile?.pathway || null) as PathwayKey | null;
  const userPathwayDef = userPathway ? PATHWAYS[userPathway] : null;
  const pathwayHasFlags = !!(userPathwayDef && userPathwayDef.contraindications.length > 0);

  const muscleGroups = useMemo(() => {
    if (!exercises) return [];
    return Array.from(
      new Set(exercises.map(e => muscleSlug(e.muscleGroup)))
    ).sort();
  }, [exercises]);

  // Pre-compute the contraindication phrase for each exercise once per
  // pathway change so the card grid doesn't repeat the keyword scan.
  const conflictByExerciseId = useMemo(() => {
    const map = new Map<number, string>();
    if (!exercises || !userPathway) return map;
    for (const ex of exercises) {
      const conflict = exerciseConflictsWithPathway(userPathway, ex);
      if (conflict) map.set(ex.id, conflict);
    }
    return map;
  }, [exercises, userPathway]);
  const cautionCount = conflictByExerciseId.size;

  const filtered = useMemo(() => {
    if (!exercises) return [];
    let result = exercises;
    if (selectedMuscle) {
      result = result.filter(e => muscleSlug(e.muscleGroup) === selectedMuscle);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.muscleGroup.toLowerCase().includes(q) ||
        e.equipment.toLowerCase().includes(q)
      );
    }
    if (pathwayHasFlags && hideContraindicated) {
      result = result.filter(e => !conflictByExerciseId.has(e.id));
    }
    return result.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, selectedMuscle, search, pathwayHasFlags, hideContraindicated, conflictByExerciseId]);

  const activeExercise = useMemo(
    () => activeId != null ? (exercises?.find(e => e.id === activeId) ?? null) : null,
    [exercises, activeId],
  );

  const toggleFav = (id: number) => {
    setFavs(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      saveFavs(next);
      return next;
    });
  };

  const addToWorkoutMutation = useMutation({
    mutationFn: async (exerciseId: number) => exerciseId,
    onSuccess: (exerciseId) => {
      // Always route into the workout/customize-plan entry point with the
      // exercise pre-selected via the addExercise query param. If the user
      // has no active program, customize-plan renders its own empty state
      // with a "Browse Programs" CTA, so the deep-link is non-destructive.
      const hasActive = !!activeProgram?.id;
      toast({
        title: hasActive ? "Pick a slot to replace" : "Add to workout",
        description: hasActive
          ? `${activeExercise?.name ?? "Exercise"} is ready to swap into your active program.`
          : `${activeExercise?.name ?? "Exercise"} will be added once you start a program.`,
      });
      setActiveId(null);
      setLocation(`/customize-plan?addExercise=${exerciseId}`);
    },
    onError: (err: Error) => {
      toast({
        title: "Could not add exercise",
        description: err.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  if (isLoading) {
    return (
      <div style={{ padding: "16px 20px 96px", maxWidth: 480, margin: "0 auto" }}>
        <Skeleton className="h-12 w-48 mb-4" />
        <Skeleton className="h-11 w-full mb-3" />
        <div style={{ display: "flex", gap: 8, marginBottom: 16, overflow: "hidden" }}>
          {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-9 w-20 rounded-full" />)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="aspect-square w-full rounded-2xl" />)}
        </div>
      </div>
    );
  }

  // ─── Hero metrics — mirror analytics/programs page pattern ─────────
  const totalCount = exercises?.length ?? 0;
  const groupCount = muscleGroups.length;
  const favCount = favs.size;
  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
  }).toUpperCase();
  const activeMuscleLabel = selectedMuscle
    ? (MUSCLE_GROUP_LABELS[selectedMuscle] || selectedMuscle).toUpperCase()
    : "ALL MUSCLES";
  const DISP = "'Bebas Neue','Rajdhani',sans-serif";

  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }}>
      {/* ══ HERO ══════════════════════════════════════════════════════ */}
      <div data-testid="exercises-hero" style={{ position: "relative", overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(ellipse at 20% 0%, ${tint(C.volt, 12)}, transparent 55%),
              radial-gradient(ellipse at 85% 65%, ${tint(C.volt, 8)}, transparent 50%),
              linear-gradient(170deg, ${tint(C.volt, 5)}, ${C.ink})`,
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
              stroke={C.volt}
              strokeWidth={0.8}
            />
          ))}
        </svg>
        {/* Decorative dumbbell glyph */}
        <svg
          style={{ position: "absolute", right: -10, top: 24, opacity: 0.05 }}
          width={220}
          height={220}
          viewBox="0 0 24 24"
        >
          <path
            d="M6.5 6.5L17.5 17.5M3 9l3-3M21 15l-3 3M5.5 11.5l-2 2 4 4 2-2M18.5 12.5l2-2-4-4-2 2"
            fill="none"
            stroke={C.volt}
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
            background: `linear-gradient(180deg,transparent,${C.volt},transparent)`,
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
            <div data-testid="text-exercises-title">
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: C.t4,
                  letterSpacing: 1.8,
                  textTransform: "uppercase",
                  marginBottom: 6,
                }}
                data-testid="text-hero-date"
              >
                {todayStr} · {totalCount} EXERCISE{totalCount === 1 ? "" : "S"}
              </div>
              <div
                data-testid="text-display-title-line1"
                style={{
                  fontFamily: DISP,
                  fontSize: 52,
                  color: C.t1,
                  letterSpacing: 1.5,
                  lineHeight: 0.88,
                  fontWeight: 700,
                  textTransform: "uppercase",
                }}
              >
                EXERCISE
              </div>
              <div
                data-testid="text-display-title-line2"
                style={{
                  fontFamily: DISP,
                  fontSize: 52,
                  color: C.volt,
                  letterSpacing: 1.5,
                  lineHeight: 0.88,
                  fontWeight: 700,
                  textTransform: "uppercase",
                }}
              >
                LIBRARY
              </div>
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
              <div
                style={{
                  background: tint(C.ink, 55),
                  backdropFilter: "blur(10px)",
                  border: `1px solid ${tint(C.volt, 21)}`,
                  borderRadius: 22,
                  padding: "6px 13px",
                  maxWidth: 160,
                }}
                data-testid="badge-active-filter"
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: C.volt,
                    letterSpacing: 0.5,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "block",
                  }}
                >
                  {activeMuscleLabel}
                </span>
              </div>
              {favCount > 0 && (
                <div
                  style={{
                    background: tint(C.ink, 55),
                    backdropFilter: "blur(10px)",
                    border: `1px solid ${tint(C.emerald, 21)}`,
                    borderRadius: 22,
                    padding: "6px 13px",
                  }}
                  data-testid="badge-favorites"
                >
                  <span style={{ fontSize: 10, fontWeight: 700, color: C.emerald, letterSpacing: 0.5 }}>
                    {favCount} saved ★
                  </span>
                </div>
              )}
            </div>
          </div>

          <div
            data-testid="hero-kpi-strip"
            style={{
              display: "flex",
              background: tint(C.ink, 40),
              backdropFilter: "blur(8px)",
              border: `1px solid ${C.seamB}`,
              borderRadius: 14,
              overflow: "hidden",
            }}
          >
            <HeroKpi val={totalCount} sub="Total" color={C.volt} borderRight testId="kpi-total" />
            <HeroKpi val={filtered.length} sub="Showing" color={C.emerald} borderRight testId="kpi-filtered" />
            {pathwayHasFlags ? (
              <HeroKpi val={cautionCount} sub="Caution" color={C.amber} borderRight testId="kpi-caution" />
            ) : (
              <HeroKpi val={favCount} sub="Saved" color={C.amber} borderRight testId="kpi-saved" />
            )}
            <HeroKpi val={groupCount} sub="Muscles" color={C.sapphire} borderRight={false} testId="kpi-groups" />
          </div>
        </div>
      </div>

      {/* ── Search + muscle filter row ─────────────────────────────── */}
      <div
        data-testid="exercises-controls"
        style={{
          position: "sticky", top: 56, zIndex: 40,
          background: tint(C.ink, 94),
          backdropFilter: "blur(18px) saturate(180%)",
          borderBottom: `1px solid ${C.seam}`,
        }}
      >
        <div style={{ padding: "14px 20px 10px", position: "relative" }}>
          <div style={{ position: "absolute", left: 32, top: "50%", transform: "translateY(-50%)" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
              stroke={C.t4} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </div>
          <input
            placeholder="Search exercises..."
            value={search}
            onChange={e => { setSearch(e.target.value); }}
            data-testid="input-search-exercises"
            style={{
              width: "100%", height: 44,
              background: C.ink2, border: `1px solid ${C.seam}`,
              borderRadius: 12, color: C.t1,
              paddingLeft: 42, paddingRight: search ? 42 : 16,
              fontSize: 14, outline: "none",
              fontFamily: "'DM Sans',sans-serif",
            }}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              data-testid="button-clear-search"
              style={{
                position: "absolute", right: 28, top: "50%", transform: "translateY(-50%)",
                background: "transparent", border: "none", padding: 6, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <Ic n="close" sz={13} col={C.t3} />
            </button>
          )}
        </div>

        <div
          data-testid="muscle-chip-row"
          style={{
            display: "flex", gap: 8, overflowX: "auto",
            padding: "0 20px 12px", scrollbarWidth: "none",
          }}
        >
          {pathwayHasFlags && (
            <button
              type="button"
              onClick={() => setHideContraindicated(v => !v)}
              data-testid="toggle-hide-contraindicated"
              aria-pressed={hideContraindicated}
              title={`${hideContraindicated ? "Hiding" : "Showing"} ${cautionCount} flagged for ${userPathwayDef?.label}`}
              style={{
                flexShrink: 0, height: 34, padding: "0 13px", borderRadius: 20,
                background: hideContraindicated ? tint(C.amber, 22) : C.ink2,
                border: `1px solid ${hideContraindicated ? tint(C.amber, 50) : C.seam}`,
                fontSize: 11, fontWeight: 700,
                color: hideContraindicated ? C.amber : C.t3,
                letterSpacing: 0.3, whiteSpace: "nowrap",
                cursor: "pointer",
                fontFamily: "'DM Sans',sans-serif",
                display: "flex", alignItems: "center", gap: 6,
              }}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              {hideContraindicated ? `Hiding ${cautionCount}` : "Show all"}
            </button>
          )}
          {(["all", ...muscleGroups]).map(mg => {
            const active = mg === "all" ? selectedMuscle === null : selectedMuscle === mg;
            const label = mg === "all" ? "All" : (MUSCLE_GROUP_LABELS[mg] || mg);
            // Keep the original `button-filter-all` testid alongside the new
            // `button-filter-${mg}` pattern for backward compatibility.
            const testid = mg === "all" ? "button-filter-all" : `button-filter-${mg}`;
            return (
              <button
                key={mg}
                onClick={() => setSelectedMuscle(mg === "all" ? null : mg)}
                data-testid={testid}
                style={{
                  flexShrink: 0, height: 34, padding: "0 15px", borderRadius: 20,
                  background: active ? C.volt : C.ink2,
                  border: `1px solid ${active ? C.volt : C.seam}`,
                  fontSize: 12, fontWeight: 700,
                  color: active ? "#000" : C.t3,
                  letterSpacing: 0.3, whiteSpace: "nowrap",
                  boxShadow: active ? `0 0 12px ${tint(C.volt, 35)}` : "none",
                  cursor: "pointer",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >{label}</button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: "14px 0 96px" }}>
        {filtered.length === 0 ? (
          <div
            data-testid="empty-results"
            style={{ padding: "60px 24px", textAlign: "center" }}
          >
            <div style={{
              fontFamily: "'Rajdhani',sans-serif", fontSize: 28, color: C.t4,
              letterSpacing: 1, marginBottom: 8, fontWeight: 700,
              textTransform: "uppercase",
            }}>No Results</div>
            <div style={{ fontSize: 13, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
              Try a different search or filter
            </div>
          </div>
        ) : (
          <div
            data-testid="exercise-grid"
            style={{
              display: "grid", gridTemplateColumns: "1fr 1fr",
              gap: 10, padding: "0 20px",
            }}
          >
            {filtered.map(ex => (
              <ExerciseCard
                key={ex.id}
                ex={ex}
                isFav={favs.has(ex.id)}
                onOpen={() => setActiveId(ex.id)}
                onToggleFav={() => toggleFav(ex.id)}
                contraindication={conflictByExerciseId.get(ex.id) ?? null}
                pathwayLabel={userPathwayDef?.label ?? null}
              />
            ))}
          </div>
        )}
      </div>

      {activeExercise && (
        <ExerciseDetailSheet
          exercise={activeExercise}
          allExercises={exercises || []}
          onClose={() => setActiveId(null)}
          onJumpTo={(ex) => setActiveId(ex.id)}
          onAddToWorkout={() => addToWorkoutMutation.mutate(activeExercise.id)}
          addPending={addToWorkoutMutation.isPending}
        />
      )}
    </div>
  );
}
