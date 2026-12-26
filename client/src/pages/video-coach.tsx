/**
 * client/src/pages/video-coach.tsx
 *
 * Page: Video Coach. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Video, Camera, Play, Square, RotateCcw, Check, X,
  Eye, AlertTriangle, TrendingUp, Target, Sparkles,
  CircleCheck, CircleAlert, Loader2, Upload, MessageSquare,
  ShieldAlert, Volume2, VolumeX, Settings as SettingsIcon,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Link, useLocation } from "wouter";
import type { Exercise, ProgramExercise, SetLog } from "@shared/schema";
import { effectiveExerciseId } from "@shared/exercise-swap";
import { useVoiceCues, exerciseContextKeys } from "@/lib/cue-engine";
import { useTacticalAudio, emitTacticalEvent } from "@/lib/tactical-audio";
import { VoiceSettingsSheet } from "@/components/voice-settings-sheet";
import { VoiceCoachIntro } from "@/components/voice-coach-intro";

import {
  RepTracker, resolveExercise, computeAngles, detectOrientation, trackedSide, MIN_RELIABLE_FPS,
  framingHint as engineFramingHint,
  type Angles, type SideAngles, type ExerciseProfile, type SetSummary, type RepFault, type Lm,
} from "@shared/form-engine";
import { createPoseLandmarker } from "@/lib/mediapipe";
import { FormResults, measuredFeedback, localDateKey, type FormFeedback } from "@/components/form-results";

interface Landmark { x: number; y: number; z?: number; visibility: number }

interface LiveState { angles: Angles; side: SideAngles; primary: number }

function drawSkeleton(ctx: CanvasRenderingContext2D, landmarks: Landmark[], width: number, height: number) {
  const connections = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
    [11, 23], [12, 24], [23, 24],
    [23, 25], [25, 27], [24, 26], [26, 28],
  ];

  ctx.strokeStyle = "hsl(48, 96%, 50%)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";

  for (const [i, j] of connections) {
    const a = landmarks[i], b = landmarks[j];
    if (a.visibility > 0.5 && b.visibility > 0.5) {
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "hsl(48, 96%, 60%)";
  for (const lm of landmarks) {
    if (lm.visibility > 0.5) {
      ctx.beginPath();
      ctx.arc(lm.x * width, lm.y * height, 5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

function LiveFormCue({ live, profile, lastFault }: { live: LiveState | null; profile: ExerciseProfile; lastFault: { rep: number; fault: RepFault } | null }) {
  const cues: { text: string; type: "good" | "warn" | "info" }[] = [];
  if (lastFault) {
    cues.push({ text: `Rep ${lastFault.rep}: ${lastFault.fault.cue}`, type: "warn" });
  } else if (live) {
    const p = profile;
    const angle = live.primary;
    const isDeep = angle < p.down;
    const isLocked = angle > p.up;
    if (p.primaryJoint === "knee") {
      if (isDeep) cues.push({ text: "Good depth", type: "good" });
      else if (angle < p.down + 20) cues.push({ text: "Go deeper", type: "warn" });
      if (p.checks.includes("forward_lean") && live.angles.torsoLean > 55) cues.push({ text: "Keep chest up", type: "warn" });
    } else if (p.primaryJoint === "hip") {
      if (isDeep) cues.push({ text: "Good hinge", type: "good" });
      if (p.checks.includes("hinge_knee_bend") && live.side.knee < 140) cues.push({ text: "Soft knees — push hips back", type: "warn" });
    } else if (p.primaryJoint === "elbow") {
      if (isDeep) cues.push({ text: "Full range", type: "good" });
      if (angle > 160) cues.push({ text: "Lockout", type: "info" });
    } else if (p.primaryJoint === "shoulder") {
      if (isLocked) cues.push({ text: "Shoulder height", type: "good" });
      else if (angle > p.up - 15) cues.push({ text: "Almost there", type: "info" });
    } else if (p.primaryJoint === "ankle") {
      if (isLocked) cues.push({ text: "Top of the rep", type: "good" });
      else if (angle > p.up - 10) cues.push({ text: "Push higher", type: "warn" });
    }
  }
  if (cues.length === 0) return null;

  return (
    <div className="absolute top-4 left-4 right-16 flex flex-col gap-1.5 z-20 pointer-events-none" data-testid="live-form-cues">
      {cues.map((cue, i) => (
        <div
          key={i}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 backdrop-blur-sm self-start ${
            cue.type === "good" ? "bg-emerald-600/85 text-white" :
            cue.type === "warn" ? "bg-amber-600/90 text-white" :
            "bg-black/55 text-white"
          }`}
        >
          {cue.type === "good" ? <CircleCheck className="h-3.5 w-3.5" /> :
           cue.type === "warn" ? <CircleAlert className="h-3.5 w-3.5" /> :
           <Eye className="h-3.5 w-3.5" />}
          {cue.text}
        </div>
      ))}
    </div>
  );
}

interface CameraError {
  title: string;
  message: string;
  hint?: string;
}

function describeMediaError(err: unknown): CameraError {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return {
      title: "Camera not available in this browser",
      message:
        "This browser doesn't expose camera access. This usually happens inside in-app browsers like Instagram, TikTok, or Facebook.",
      hint: "Open the menu (•••) and choose 'Open in Safari' or 'Open in Chrome', then try again.",
    };
  }
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return {
      title: "Camera blocked on insecure pages",
      message: "Browsers only allow camera access on https:// pages.",
      hint: "Open the published https:// URL of the app to use the camera.",
    };
  }
  const e = err as DOMException | null;
  switch (e?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return {
        title: "Camera permission denied",
        message: "You blocked camera access for this site.",
        hint: "Allow camera in your browser's site settings, then tap Open Camera again.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return {
        title: "No usable camera found",
        message: "We couldn't find a front-facing camera on this device.",
      };
    case "NotReadableError":
    case "TrackStartError":
      return {
        title: "Camera is busy",
        message: "Another app is already using the camera.",
        hint: "Close other camera apps (FaceTime, Zoom, etc.) and try again.",
      };
    case "AbortError":
      return {
        title: "Camera start was interrupted",
        message: "The browser cancelled the camera before it started.",
        hint: "Tap Open Camera to try again.",
      };
    default:
      return {
        title: "Camera failed to start",
        message: e?.message || "Unknown error opening the camera.",
      };
  }
}

// ---------- Voice cues (Web Speech API) ---------------------------------------------------------

const VOICE_MUTED_KEY = "voltVideoCoachMuted";

type CuePriority = "low" | "high";
type CueKind = "repCount" | "countdown" | "completion" | "aiTip";

const CUE_STORAGE_KEYS: Record<CueKind, string> = {
  repCount: "voltVideoCoach.repCounts",
  countdown: "voltVideoCoach.countdown",
  completion: "voltVideoCoach.completion",
  aiTip: "voltVideoCoach.aiTip",
};

function readCueFlag(kind: CueKind): boolean {
  if (typeof window === "undefined") return true;
  const v = localStorage.getItem(CUE_STORAGE_KEYS[kind]);
  // Default to enabled when never set.
  return v === null ? true : v === "1";
}

function useVoice() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [muted, setMutedState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(VOICE_MUTED_KEY) === "1";
  });
  const [cueEnabled, setCueEnabledState] = useState<Record<CueKind, boolean>>(() => ({
    repCount: readCueFlag("repCount"),
    countdown: readCueFlag("countdown"),
    completion: readCueFlag("completion"),
    aiTip: readCueFlag("aiTip"),
  }));
  const lastSpokenRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });

  const setMuted = useCallback((v: boolean) => {
    setMutedState(v);
    try { localStorage.setItem(VOICE_MUTED_KEY, v ? "1" : "0"); } catch {}
    if (v && supported) {
      window.speechSynthesis.cancel();
    } else if (!v && supported) {
      // User just unmuted — this click is a fresh user gesture, prime synthesis.
      try {
        const u = new SpeechSynthesisUtterance("");
        u.volume = 0;
        window.speechSynthesis.speak(u);
      } catch {}
    }
  }, [supported]);

  const setCueEnabled = useCallback((kind: CueKind, enabled: boolean) => {
    setCueEnabledState(prev => ({ ...prev, [kind]: enabled }));
    try { localStorage.setItem(CUE_STORAGE_KEYS[kind], enabled ? "1" : "0"); } catch {}
    if (!enabled && supported) {
      window.speechSynthesis.cancel();
    }
  }, [supported]);

  // Must be called from a user-gesture handler (iOS Safari requirement) so subsequent
  // synthesis calls are allowed without a fresh gesture.
  const init = useCallback(() => {
    if (!supported || muted) return;
    try {
      const u = new SpeechSynthesisUtterance("");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch {}
  }, [supported, muted]);

  const speak = useCallback((text: string, priority: CuePriority = "low", kind?: CueKind) => {
    if (!supported || muted || !text) return;
    if (kind && !cueEnabled[kind]) return;
    const now = Date.now();
    // Debounce identical low-priority cues (e.g. rep counts) within 300ms.
    if (priority === "low" && lastSpokenRef.current.text === text && now - lastSpokenRef.current.at < 300) return;
    try {
      if (priority === "high") window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05;
      u.pitch = 1.0;
      u.volume = 1.0;
      window.speechSynthesis.speak(u);
      lastSpokenRef.current = { text, at: now };
    } catch {}
  }, [supported, muted, cueEnabled]);

  return { supported, muted, setMuted, init, speak, cueEnabled, setCueEnabled };
}

// ---------- Guided-mode types ------------------------------------------------------------------

interface GuidedExerciseStep {
  programExercise: ProgramExercise;
  exercise: Exercise;
  // Sets that have already been logged for this exercise on the current workoutLog.
  completedSets: number;
  targetSets: number;
  targetReps: number;
}

function parseTargetReps(reps: string): number {
  // "10", "8-10", "6-8" — pick the upper bound so the user gets the spoken cue at the *target*.
  const matches = reps.match(/\d+/g);
  if (!matches || matches.length === 0) return 10;
  return Math.max(...matches.map(n => parseInt(n, 10)));
}

// ===============================================================================================

export default function VideoCoach() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const poseLandmarkerRef = useRef<any>(null);
  const animFrameRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const pendingStreamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<CameraError | null>(null);
  const [poseReady, setPoseReady] = useState(false);
  const [loadingPose, setLoadingPose] = useState(false);

  // Parse query params once.
  const params = useMemo(() => {
    if (typeof window === "undefined") return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);
  // Guided mode requires the full context — query flag alone isn't enough.
  // Without a workoutLogId AND a programWorkoutId we cannot fetch the
  // program steps or persist set logs, so fall back to standalone UX
  // rather than entering a partial guided state.
  const guidedWorkoutLogId = params.get("workoutLogId") ? Number(params.get("workoutLogId")) : null;
  const guidedProgramWorkoutId = params.get("programWorkoutId") ? Number(params.get("programWorkoutId")) : null;
  const guidedMode = params.get("guided") === "1"
    && Number.isFinite(guidedWorkoutLogId)
    && (guidedWorkoutLogId ?? 0) > 0
    && Number.isFinite(guidedProgramWorkoutId)
    && (guidedProgramWorkoutId ?? 0) > 0;
  // Set by /workout when the guided session is a creator's train-with session:
  // finishing it must not move any program (same rule as the logger).
  const guidedTrainWith = params.get("trainWith") === "1";
  const initialExercise = params.get("exercise") || "Barbell Squat";

  const [selectedExercise, setSelectedExercise] = useState<string>(initialExercise);

  // Audio cue engine — resolves merged catalog for the active exercise.
  // Legacy useVoice() still drives rep counts; engine handles AI lines.
  const cueContextKeys = useMemo(
    () => exerciseContextKeys(selectedExercise),
    [selectedExercise],
  );
  const cues = useVoiceCues({ contextKeys: cueContextKeys });
  const [isTracking, setIsTracking] = useState(false);
  const [repCount, setRepCount] = useState(0);
  const [setCount, setSetCount] = useState(0);
  const [completedSets, setCompletedSets] = useState<{ reps: number }[]>([]);
  const completedSetsByPeRef = useRef<Map<number, { reps: number; weight: number }[]>>(new Map());
  const [currentPhase, setCurrentPhase] = useState<"up" | "down" | "neutral">("neutral");
  const [liveState, setLiveState] = useState<LiveState | null>(null);
  const [lastFault, setLastFault] = useState<{ rep: number; fault: RepFault } | null>(null);
  const lastFaultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastSummary, setLastSummary] = useState<SetSummary | null>(null);
  const [slowTracking, setSlowTracking] = useState(false);
  const [framingHint, setFramingHint] = useState<string | null>(null);
  const [formFeedback, setFormFeedback] = useState<FormFeedback | null>(null);
  const [analyzingForm, setAnalyzingForm] = useState(false);
  const [showResults, setShowResults] = useState(false);
  // Guided: Finish with 0 counted reps asks her for the reps she did.
  const [zeroRepPrompt, setZeroRepPrompt] = useState<{ reps: string; peId: number; saving: boolean } | null>(null);
  const zeroRepTitleRef = useRef<HTMLParagraphElement>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const zeroRepOpen = !!zeroRepPrompt;
  // Focus moves to the question when it opens (Finish, which had focus, is gone).
  useEffect(() => { if (zeroRepOpen) zeroRepTitleRef.current?.focus(); }, [zeroRepOpen]);

  // Guided-mode state (set after fetching the program workout's exercises + existing logs).
  const [guidedSteps, setGuidedSteps] = useState<GuidedExerciseStep[] | null>(null);
  const [guidedIndex, setGuidedIndex] = useState(0);
  const [guidedSetsDoneThisStep, setGuidedSetsDoneThisStep] = useState(0);
  const [restCountdown, setRestCountdown] = useState<number>(0);
  const restIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Refs the rAF loop reads each frame.
  // Task #300 — Vision doming detector + camera bar-speed estimator,
  // lazy-init on first frame.
  const domingDetectorRef = useRef<import("@/lib/doming-detection").DomingDetector | null>(null);
  const lastDomingPostRef = useRef<number>(0);
  const barSpeedEstimatorRef = useRef<import("@/lib/bar-speed").BarSpeedEstimator | null>(null);
  const repCountRef = useRef(0);
  // On-device rep tracker for the current set (shared/form-engine.ts).
  const trackerRef = useRef<RepTracker | null>(null);
  // Frame at the deepest point of the rep in progress, and the keyframes
  // (first and latest rep bottoms) sent with the set for coach review.
  const bottomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const keyframesRef = useRef<{ first: string | null; last: string | null }>({ first: null, last: null });
  const trackingRef = useRef(false);
  const targetRepsRef = useRef<number>(0);
  const finishCalledRef = useRef(false);

  useEffect(() => { trackingRef.current = isTracking; }, [isTracking]);

  const voice = useVoice();
  const voiceRef = useRef(voice);
  useEffect(() => { voiceRef.current = voice; }, [voice]);

  // Mirror server-backed cueVoicePrefs into legacy useVoice() state so
  // mute + per-kind toggles stay consistent across both UIs.
  useEffect(() => {
    if (!cues.prefs) return;
    const p = cues.prefs;
    if (voice.muted !== !p.enabled) voice.setMuted(!p.enabled);
    if (voice.cueEnabled.repCount !== p.repCountsEnabled) voice.setCueEnabled("repCount", p.repCountsEnabled);
    if (voice.cueEnabled.countdown !== p.countdownEnabled) voice.setCueEnabled("countdown", p.countdownEnabled);
    if (voice.cueEnabled.completion !== p.aiTipEnabled) voice.setCueEnabled("completion", p.aiTipEnabled);
    if (voice.cueEnabled.aiTip !== p.aiTipEnabled) voice.setCueEnabled("aiTip", p.aiTipEnabled);
  }, [cues.prefs, voice]);

  const cuesRef = useRef(cues);
  useEffect(() => { cuesRef.current = cues; }, [cues]);

  // Task #421 — Tactical audio bus + scheduler. Active whenever the
  // camera/coach screen is mounted; the hook itself reads cueVoicePrefs
  // and no-ops when tacticalAudioEnabled is false.
  useTacticalAudio({ cues, active: true });
  // Last-rep velocity captured by the bar speed estimator. Recorded
  // every time the estimator detects a rep so the rep-counter can attach
  // a fresh velocity to its tactical event without a re-detect.
  const latestVelocityRef = useRef<{ velocityMps: number; t: number } | null>(null);
  // Per-set velocity samples — drained into the set-summary event.
  const setVelocitiesRef = useRef<number[]>([]);
  // Faults observed during the current set, in order of severity.
  const setFaultsRef = useRef<string[]>([]);
  // Monotonic set id — bumped on each startTracking. Async callbacks
  // (AI form analysis) compare against the live id before recording a
  // fault so a late-arriving response can't leak into the next set's
  // post-set summary.
  const setIdRef = useRef(0);

  const { data: exercises } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  // Task #300 — scope vision doming detection to postpartum Phase 2 only.
  // Other pathways must not pay false-positive cost; outside Phase 2 the
  // detector remains uninstantiated and ingest() is never called.
  const { data: stateMachineSnapshot } = useQuery<{
    pathway: string | null;
    activeSubProgramKey: string | null;
  }>({ queryKey: ["/api/state-machine/me"] });
  const domingDetectionEnabled = stateMachineSnapshot?.pathway === "postpartum"
    && stateMachineSnapshot?.activeSubProgramKey === "pp.phase2";

  const { data: videoCoachUsage } = useQuery<{
    tier: string;
    limit: number;
    used: number;
    remaining: number;
    resetsAt: string;
  }>({ queryKey: ["/api/video-coach/usage"] });
  const dailyLimitReached = !!videoCoachUsage && videoCoachUsage.remaining <= 0;

  // ----- Guided mode bootstrap ------------------------------------------------------------------

  const { data: guidedProgramExercises } = useQuery<ProgramExercise[]>({
    queryKey: ["/api/program-workouts", guidedProgramWorkoutId, "exercises"],
    enabled: guidedMode && !!guidedProgramWorkoutId,
  });

  const { data: existingSetLogs } = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", guidedWorkoutLogId, "sets"],
    enabled: guidedMode && !!guidedWorkoutLogId,
  });

  // The workout's own start, so the finished session's duration is the whole
  // workout (as the logger records it), not just the time on this page.
  const { data: guidedLog, isFetched: guidedLogFetched } = useQuery<{ startedAt: string | null; userProgramId: number | null }>({
    queryKey: ["/api/workout-logs", guidedWorkoutLogId],
    enabled: guidedMode && !!guidedWorkoutLogId,
  });

  // Swaps she made in the logger (or the pain engine made): the guided
  // session coaches and logs the replacement, as the logger shows it.
  const guidedUserProgramId = guidedLog?.userProgramId ?? null;
  const { data: guidedSwaps, isFetched: guidedSwapsFetched } = useQuery<Array<{ programExerciseId: number; replacementExerciseId: number }>>({
    queryKey: ["/api/user-programs", guidedUserProgramId, "swaps"],
    enabled: guidedMode && !!guidedUserProgramId,
  });
  const guidedSwapMap = useMemo(() => {
    const m: Record<number, number> = {};
    guidedSwaps?.forEach(sw => { m[sw.programExerciseId] = sw.replacementExerciseId; });
    return m;
  }, [guidedSwaps]);
  // A log with no program (freeform) has no swaps to wait for, and a failed
  // log or swap fetch must not stall the coach: it proceeds without swaps.
  const guidedSwapsReady = guidedLogFetched && (guidedUserProgramId == null || guidedSwapsFetched);

  // Map of "programExerciseId:exerciseId" -> last known weight, seeded from
  // prior set logs so the first guided set carries forward the user's most
  // recent load and we never persist a misleading weight: 0. Keyed by the
  // exercise too: after a swap the air squat must not inherit the squat's
  // 80 kg (cold review, 2026-12-15).
  const lastWeightByPeRef = useRef<Map<string, number>>(new Map());
  // Highest set number this page has stored per program-exercise.
  const postedSetNumberByPeRef = useRef<Map<number, number>>(new Map());
  useEffect(() => {
    if (!existingSetLogs) return;
    const m = lastWeightByPeRef.current;
    const sorted = [...existingSetLogs].sort((a, b) => a.setNumber - b.setNumber);
    for (const s of sorted) {
      if (typeof s.weight === "number" && s.weight > 0) {
        m.set(`${s.programExerciseId}:${s.exerciseId}`, s.weight);
      }
    }
  }, [existingSetLogs]);

  // When this guided session started — used for the workout-log duration on
  // finalize, mirroring workout.tsx's startTime semantics.
  const guidedStartTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!guidedMode || !guidedProgramExercises || !existingSetLogs || !exercises || !guidedSwapsReady) return;
    const exerciseById = new Map(exercises.map(e => [e.id, e]));
    const sorted = [...guidedProgramExercises].sort((a, b) => a.orderIndex - b.orderIndex);
    const steps: GuidedExerciseStep[] = sorted
      .map(pe => {
        const ex = exerciseById.get(effectiveExerciseId(pe, guidedSwapMap));
        if (!ex) return null;
        const done = existingSetLogs.filter(s => s.programExerciseId === pe.id && s.completed).length;
        return {
          programExercise: pe,
          exercise: ex,
          completedSets: done,
          targetSets: pe.sets,
          targetReps: parseTargetReps(pe.reps),
        };
      })
      .filter((s): s is GuidedExerciseStep => s !== null);
    setGuidedSteps(steps);
    // Jump to first step that still has sets remaining.
    const startIdx = steps.findIndex(s => s.completedSets < s.targetSets);
    const idx = startIdx === -1 ? steps.length - 1 : startIdx;
    setGuidedIndex(idx);
    if (steps[idx]) {
      setSelectedExercise(steps[idx].exercise.name);
      setGuidedSetsDoneThisStep(steps[idx].completedSets);
      targetRepsRef.current = steps[idx].targetReps;
    }
  }, [guidedMode, guidedProgramExercises, existingSetLogs, exercises, guidedSwapsReady, guidedSwapMap]);

  const currentGuidedStep = guidedMode && guidedSteps ? guidedSteps[guidedIndex] : null;

  // The 0-rep question belongs to one exercise: if the page moves on (a
  // doming regression), it closes instead of saving reps to the next one.
  useEffect(() => {
    setZeroRepPrompt(p => (p && p.peId !== currentGuidedStep?.programExercise.id ? null : p));
  }, [currentGuidedStep?.programExercise.id]);

  useEffect(() => {
    if (currentGuidedStep) {
      targetRepsRef.current = currentGuidedStep.targetReps;
      setSelectedExercise(currentGuidedStep.exercise.name);
    } else if (!guidedMode) {
      targetRepsRef.current = 0;
    }
  }, [currentGuidedStep, guidedMode]);

  const exerciseProfile = useMemo(() => resolveExercise(selectedExercise), [selectedExercise]);

  // ----- Mutations -----------------------------------------------------------------------------

  const formAnalysisMutation = useMutation({
    mutationFn: async (data: { exercise: string; reps: number; metrics: SetSummary; keyframes: string[]; localDate: string }) => {
      // Snapshot the current set id; the response handler compares
      // against the live ref to ignore stale results from a prior set.
      const requestSetId = setIdRef.current;
      const res = await apiRequest("POST", "/api/video-coach/analyze", data);
      const json = await res.json();
      return { ...json, requestSetId } as FormFeedback & { requestSetId: number };
    },
    onSuccess: (data: FormFeedback & { requestSetId: number }) => {
      setFormFeedback(data);
      setAnalyzingForm(false);
      setShowResults(true);
      queryClient.invalidateQueries({ queryKey: ["/api/video-coach/usage"] });
      if (data.tips && data.tips[0]) {
        // Task #421 — Fan the AI form tip into the tactical bus too so
        // hands-free listeners hear it (severity "warn" — preempts rep
        // counts and velocity callouts but not "stop"-level safety
        // cues like doming). The legacy speak() path below still runs
        // for the on-screen voice queue.
        const lowConfidence = typeof data.score === "number" && data.score < 4;
        const worstFault = data.tips[0]
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 40);
        emitTacticalEvent({
          kind: "form-fault",
          fault: worstFault || "form",
          message: data.tips[0],
          severity: lowConfidence ? "stop" : "warn",
          occurredAt: performance.now(),
        });
        // Only fold the fault into the set summary if we're still on
        // the same set the analysis was requested for — guards against
        // a late response leaking into the next set's summary.
        if (data.requestSetId === setIdRef.current) {
          setFaultsRef.current.push(worstFault || "form");
        }
      }
      if (data.tips && data.tips[0]) {
        // Task #421 — When tactical audio is on we already emitted a
        // form-fault event above, so skip the legacy form-reminder cue
        // and AI-tip speak() to avoid hearing the same coaching line
        // twice. Otherwise: speak the top AI tip once via the legacy
        // voice queue (carve-out: existing speak() path is preserved).
        // When the resolved cue library has a curated form-reminder
        // line for this exercise (coach- or user-authored — `source !==
        // "system"` since seed ships zero defaults for form-reminder),
        // fire it through the cue engine first so curated language
        // wins; then queue the AI tip with `preempt: false` so it
        // falls in line behind it.
        if (!cuesRef.current.prefs?.tacticalAudioEnabled) {
          const formCue = cuesRef.current.peek("form-reminder");
          if (formCue && formCue.source !== "system") {
            cuesRef.current.play("form-reminder", { preempt: false }).catch(() => {});
          }
          voiceRef.current.speak(data.tips[0], "high", "aiTip");
        }
      }
    },
    onError: async (err: any) => {
      // The measured results stay on screen; only the coach commentary failed.
      setAnalyzingForm(false);
      // apiRequest rejects with `${status}: ${body}`. Parse the body so we can
      // detect the structured `dailyLimitReached` payload and surface a
      // friendly message instead of message-sniffing.
      const raw = String(err?.message || "");
      const colonIdx = raw.indexOf(":");
      const bodyStr = colonIdx >= 0 ? raw.slice(colonIdx + 1).trim() : raw;
      let parsed: any = null;
      try { parsed = JSON.parse(bodyStr); } catch {}
      if (parsed?.dailyLimitReached) {
        queryClient.invalidateQueries({ queryKey: ["/api/video-coach/usage"] });
        toast({
          title: "Daily coach reviews used",
          description: "Your measured results are below. Coach reviews reset at midnight UTC.",
        });
        return;
      }
      toast({ title: "Coach review unavailable", description: "Your measured results are below." });
    },
  });

  const setLogMutation = useMutation({
    mutationFn: async (data: {
      workoutLogId: number;
      programExerciseId: number;
      exerciseId: number;
      setNumber: number;
      weight: number;
      reps: number;
      rpe: number;
      completed: boolean;
    }) => {
      const res = await apiRequest("POST", "/api/set-logs", data);
      return res.json();
    },
    onSuccess: () => {
      if (guidedWorkoutLogId) {
        queryClient.invalidateQueries({ queryKey: ["/api/workout-logs", guidedWorkoutLogId, "sets"] });
      }
    },
  });

  // ----- Pose / camera lifecycle ----------------------------------------------------------------

  const initPoseLandmarker = useCallback(async () => {
    setLoadingPose(true);
    try {
      poseLandmarkerRef.current = await createPoseLandmarker({ runningMode: "VIDEO" });
      setPoseReady(true);
    } catch (err) {
      console.error("MediaPipe init failed:", err);
      toast({ title: "Pose detection unavailable", description: "Couldn't load pose tracking on this device. Check your connection and try again.", variant: "destructive" });
    }
    setLoadingPose(false);
  }, [toast]);

  const startCamera = useCallback(async () => {
    // User gesture — warm up speech synthesis FIRST, before any await, so iOS Safari
    // doesn't drop the gesture context after the camera permission prompt.
    voiceRef.current.init();
    setCameraError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(describeMediaError(null));
      return;
    }
    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      pendingStreamRef.current = stream;
      setCameraActive(true);
      if (!poseLandmarkerRef.current) {
        initPoseLandmarker();
      }
    } catch (err) {
      setCameraStarting(false);
      setCameraError(describeMediaError(err));
    }
  }, [initPoseLandmarker]);

  const stopCamera = useCallback(() => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
    if (pendingStreamRef.current) {
      pendingStreamRef.current.getTracks().forEach(t => t.stop());
      pendingStreamRef.current = null;
    }
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (restIntervalRef.current) { clearInterval(restIntervalRef.current); restIntervalRef.current = null; }
    setCameraActive(false);
    setCameraReady(false);
    setCameraStarting(false);
    setIsTracking(false);
  }, []);

  useEffect(() => {
    if (!cameraActive) return;
    const stream = pendingStreamRef.current;
    const video = videoRef.current;
    if (!stream || !video) return;

    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    (video as any).webkitPlaysInline = true;
    pendingStreamRef.current = null;

    let cancelled = false;
    const attemptPlay = async () => {
      try {
        await video.play();
        if (!cancelled) {
          setCameraReady(true);
          setCameraStarting(false);
          // Curated setup line — engine debounces if camera reattaches.
          cuesRef.current.play("setup", { preempt: false }).catch(() => {});
        }
      } catch (err: any) {
        if (cancelled) return;
        setCameraStarting(false);
        setCameraError({
          title: "Video preview failed to start",
          message: err?.message || "The browser refused to play the camera preview.",
          hint: "Tap Open Camera again. On iOS, make sure 'Camera' is allowed in Settings → Safari.",
        });
        if (videoRef.current?.srcObject) {
          (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
          videoRef.current.srcObject = null;
        }
        pendingStreamRef.current = null;
        setCameraActive(false);
      }
    };

    if (video.readyState >= 2) {
      attemptPlay();
    } else {
      const handler = () => attemptPlay();
      video.addEventListener("loadeddata", handler, { once: true });
      return () => {
        cancelled = true;
        video.removeEventListener("loadeddata", handler);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [cameraActive]);

  // ----- Detection loop with per-exercise validators --------------------------------------------

  const handleRepIncrement = useCallback((newCount: number) => {
    const target = targetRepsRef.current;
    const v = voiceRef.current;
    const cuesEngine = cuesRef.current;
    // Route every spoken rep/final-rep line through the resolved cue
    // library so curated content (system seed, coach overrides, or user
    // overrides) drives output uniformly. The legacy `voice.speak()`
    // plumbing is preserved as the fallback path for two cases only:
    // (a) `peek()` returns no cue at all for this trigger (no catalog
    // match), or (b) `play()` rejects at runtime. The cue engine
    // already does AI→browser-TTS fallback internally on fetch
    // failure, so case (b) is rare. This honors the spec carve-out
    // (existing speak/queue plumbing untouched) while making the cue
    // library the source of truth, matching task Step 4.
    const playRep = (vars: Record<string, string | number>, legacyText: string, kind: "low" | "high" = "low", channel: "repCount" | "countdown" = "repCount") => {
      const cue = cuesEngine.peek("rep");
      if (cue) {
        cuesEngine.play("rep", { preempt: false, vars }).catch(() => {
          v.speak(legacyText, kind === "high" ? "high" : "low", channel);
        });
      } else {
        v.speak(legacyText, kind === "high" ? "high" : "low", channel);
      }
    };
    const playFinalRep = (n: number, legacyText: string) => {
      const cue = cuesEngine.peek("final-rep");
      if (cue) {
        cuesEngine.play("final-rep", { preempt: false, vars: { n } }).catch(() => {
          v.speak(legacyText, "high", "countdown");
        });
      } else {
        v.speak(legacyText, "high", "countdown");
      }
    };
    // Task #421 — When tactical audio is on, the tactical scheduler is
    // the single source of in-set rep-count speech. Suppress the legacy
    // cue-engine `rep` trigger (and its voice.speak fallback) here so
    // the user doesn't hear the same number twice. Countdowns
    // ("three more", "last one") stay on the legacy path because they
    // live on the countdown channel, which tactical audio does not own.
    const tacticalSuppressesRepCount = !!cuesEngine.prefs?.tacticalAudioEnabled;
    if (target > 0) {
      const remaining = target - newCount;
      if (remaining === 3) playFinalRep(3, "Three more");
      else if (remaining === 2) playFinalRep(2, "Two more, push through");
      else if (remaining === 1) playFinalRep(1, "Last one, finish strong");
      else if (remaining < 0) {
        // already past target — finishSet will fire below
      } else if (!tacticalSuppressesRepCount) {
        playRep({ n: newCount }, String(newCount));
      }
    } else if (!tacticalSuppressesRepCount) {
      playRep({ n: newCount }, String(newCount));
    }

    // Task #421 — Emit a rep-complete tactical event with the most recent
    // bar-speed sample (if it's fresh — within ~1.2s of this rep call).
    const latest = latestVelocityRef.current;
    const fresh = latest && (performance.now() - latest.t) < 1200 ? latest : null;
    if (fresh) setVelocitiesRef.current.push(fresh.velocityMps);
    emitTacticalEvent({
      kind: "rep-complete",
      repNumber: newCount,
      velocityMps: fresh?.velocityMps,
      occurredAt: performance.now(),
    });

    if (target > 0 && newCount >= target && !finishCalledRef.current) {
      finishCalledRef.current = true;
      // Stop the rep loop immediately so no more reps can be counted in the
      // 250ms before finishSet runs.
      trackingRef.current = false;
      setIsTracking(false);
      // Defer so the final spoken cue ("Last one, finish strong") is queued first.
      setTimeout(() => { finishSetRef.current?.(); }, 250);
    }
  }, []);

  const detectPose = useCallback(() => {
    if (!poseLandmarkerRef.current || !videoRef.current) return;
    const video = videoRef.current;
    if (video.readyState < 2) {
      animFrameRef.current = requestAnimationFrame(detectPose);
      return;
    }

    const now = performance.now();
    if (now - lastFrameTimeRef.current < 33) {
      animFrameRef.current = requestAnimationFrame(detectPose);
      return;
    }
    lastFrameTimeRef.current = now;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    try {
      const result = poseLandmarkerRef.current.detectForVideo(video, now);
      if (result?.landmarks && result.landmarks.length > 0 && Array.isArray(result.landmarks[0])) {
        const lm = result.landmarks[0] as Landmark[];
        const mirroredLm = lm.map(pt => ({ ...pt, x: 1 - pt.x }));
        if (canvas && ctx) {
          drawSkeleton(ctx, mirroredLm, canvas.width, canvas.height);
        }
        // 3D world landmarks make joint angles camera-angle independent
        // (a squat filmed from the front barely changes the 2D knee angle).
        const world = (result.worldLandmarks?.[0] as Lm[] | undefined) ?? null;
        const profile = resolveExercise(selectedExercise);
        const orientation = detectOrientation(mirroredLm);
        const angles = computeAngles(mirroredLm, world);
        const { angles: side } = trackedSide(angles, mirroredLm, profile, orientation);
        setLiveState({ angles, side, primary: side[profile.primaryJoint] });

        // Task #300 — Vision doming detection. Lazy-init the detector and
        // ingest every frame; on a positive detection, dedupe to one POST
        // per 30 s and tag source:"vision" so the coach feed can tell
        // self-reports apart from camera-detected events.
        // Doming inference only runs while the athlete is actively
        // tracking a lift (trackingRef.current). Outside an active set
        // we skip the per-frame ingest to avoid false positives during
        // setup/transition movements.
        if (domingDetectionEnabled && trackingRef.current && !domingDetectorRef.current) {
          import("@/lib/doming-detection").then(m => {
            if (!domingDetectorRef.current) {
              domingDetectorRef.current = new m.DomingDetector();
            }
          }).catch(() => {});
        }
        const detector = (domingDetectionEnabled && trackingRef.current) ? domingDetectorRef.current : null;
        if (detector) {
          const det = detector.ingest(mirroredLm as unknown as import("@/lib/pose-engine").Landmarks33);
          if (det.detected && now - lastDomingPostRef.current > 30_000) {
            lastDomingPostRef.current = now;
            // Task #300 — instant regression: consume the server's
            // regression payload, surface it to the athlete, and (in
            // guided mode) advance past the current exercise so the next
            // step's setup uses the safer variation.
            fetch("/api/postpartum/doming-flag", {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                exerciseName: selectedExercise,
                source: "vision",
                notes: `auto-detected curvature=${det.curvatureNorm.toFixed(3)}`,
              }),
            })
              .then(r => r.ok ? r.json() : null)
              .then((data: { regression?: { name: string; rationale: string } | null } | null) => {
                if (!data) return;
                if (data.regression) {
                  emitTacticalEvent({
                    kind: "form-fault",
                    fault: "doming",
                    message: `Stop — doming detected. Switching to ${data.regression.name}.`,
                    severity: "stop",
                    occurredAt: performance.now(),
                  });
                  setFaultsRef.current.push("doming");
                  toast({
                    title: "Doming detected — regressing",
                    description: `Switching to ${data.regression.name}. ${data.regression.rationale}`,
                    variant: "destructive",
                  });
                  if (guidedMode && currentGuidedStep) {
                    setIsTracking(false);
                    trackingRef.current = false;
                    setGuidedIndex(i => Math.min(i + 1, (guidedSteps?.length ?? 1) - 1));
                  }
                } else {
                  emitTacticalEvent({
                    kind: "form-fault",
                    fault: "doming",
                    message: "Stop. Doming detected. Brace and reset before the next rep.",
                    severity: "stop",
                    occurredAt: performance.now(),
                  });
                  setFaultsRef.current.push("doming");
                  toast({
                    title: "Doming detected",
                    description: "Stop the current set and rest. Re-cue your brace before the next attempt.",
                    variant: "destructive",
                  });
                }
              })
              .catch(() => {});
          }
        }

        // Task #300 — Camera bar-speed estimator. Runs only during a
        // guided VBT step where we have a programExerciseId + weight to
        // attach to the sample.
        if (!barSpeedEstimatorRef.current) {
          import("@/lib/bar-speed").then(m => {
            if (!barSpeedEstimatorRef.current) {
              barSpeedEstimatorRef.current = new m.BarSpeedEstimator();
            }
          }).catch(() => {});
        }
        const estimator = barSpeedEstimatorRef.current;
        // Task #421 — Run the camera bar-speed estimator whenever a set
        // is being tracked AND tactical-audio velocity callouts are
        // enabled, so per-rep velocity flows even outside VBT-guided
        // mode. The expensive POST /api/workout/vbt/sample only fires
        // in the original VBT-guided branch below.
        // Run the estimator whenever tactical audio is enabled — even
        // when per-rep velocity callouts are off — so the post-set
        // summary can still report average velocity.
        const tacticalVelocityActive =
          trackingRef.current && !!cuesRef.current.prefs?.tacticalAudioEnabled;
        if (estimator && (tacticalVelocityActive || (currentGuidedStep && currentGuidedStep.programExercise.progressionMode === "vbt"))) {
          const rep = estimator.ingest(
            mirroredLm as unknown as import("@/lib/pose-engine").Landmarks33,
            now,
          );
          if (rep) {
            // Always update the latest-velocity ref so handleRepIncrement
            // can attach a fresh number to its tactical event.
            latestVelocityRef.current = { velocityMps: rep.meanConcentricVelocityMps, t: now };
          }
          if (rep && currentGuidedStep && currentGuidedStep.programExercise.progressionMode === "vbt") {
            const weightLb = parseFloat(String((currentGuidedStep.programExercise as any).weight ?? "0"));
            if (Number.isFinite(weightLb) && weightLb > 0) {
              fetch("/api/workout/vbt/sample", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  programExerciseId: currentGuidedStep.programExercise.id,
                  weightLb,
                  velocityMps: rep.meanConcentricVelocityMps,
                  workoutLogId: guidedWorkoutLogId ?? null,
                }),
              })
                .then(r => r.ok ? r.json() : null)
                .then((data: { drop?: { level: "stop" | "watch" | null; dropPct: number; recommendation: string } | null } | null) => {
                  // Task #300 — Camera-path VBT auto-stop. Same contract
                  // as the BLE path in workout.tsx: on level==="stop" we
                  // halt rep tracking and toast the athlete.
                  if (data?.drop?.level === "stop") {
                    toast({
                      title: "VBT auto-stop",
                      description: `Velocity dropped ${data.drop.dropPct.toFixed(1)}% — set terminated. ${data.drop.recommendation}`,
                      variant: "destructive",
                    });
                    setIsTracking(false);
                    trackingRef.current = false;
                  } else if (data?.drop?.level === "watch") {
                    toast({
                      title: "Bar speed warning",
                      description: `${data.drop.dropPct.toFixed(1)}% velocity drop — fatigue creeping in.`,
                    });
                  }
                })
                .catch(() => {});
            }
          }
        }

        if (trackingRef.current && trackerRef.current) {
          const r = trackerRef.current.push(mirroredLm, now, world);
          setFramingHint(r.hint);
          const fps = trackerRef.current.fps;
          setSlowTracking(fps != null && fps < MIN_RELIABLE_FPS);

          // Keep the deepest frame of the rep in progress for coach review.
          if (r.newBottom && video.videoWidth > 0) {
            const c = bottomCanvasRef.current ?? (bottomCanvasRef.current = document.createElement("canvas"));
            const scale = Math.min(1, 480 / video.videoWidth);
            c.width = Math.round(video.videoWidth * scale);
            c.height = Math.round(video.videoHeight * scale);
            c.getContext("2d")?.drawImage(video, 0, 0, c.width, c.height);
          }

          if (r.rep) {
            const rep = r.rep;
            try {
              const url = bottomCanvasRef.current?.toDataURL("image/jpeg", 0.65) ?? null;
              if (rep.index === 1) keyframesRef.current.first = url;
              else keyframesRef.current.last = url;
            } catch { /* tainted canvas / memory — keyframes are optional */ }

            repCountRef.current = trackerRef.current.repCount;
            const newCount = repCountRef.current;
            setRepCount(newCount);

            // Measured faults for the rep that just finished: on screen
            // always, and through tactical audio when the athlete has it on.
            if (rep.faults.length) {
              const top = rep.faults[0];
              setLastFault({ rep: rep.index, fault: top });
              if (lastFaultTimerRef.current) clearTimeout(lastFaultTimerRef.current);
              lastFaultTimerRef.current = setTimeout(() => setLastFault(null), 2500);
              for (const f of rep.faults) setFaultsRef.current.push(f.code);
              if (cuesRef.current.prefs?.tacticalAudioEnabled && cuesRef.current.prefs?.formRemindersEnabled) {
                emitTacticalEvent({
                  kind: "form-fault",
                  fault: top.code,
                  message: top.cue,
                  severity: "warn",
                  occurredAt: performance.now(),
                });
              }
            }
            handleRepIncrement(newCount);
          }
          setCurrentPhase(r.phase);
        } else {
          // Not tracking — still surface the framing hint so the athlete knows when they're set.
          setFramingHint(engineFramingHint(mirroredLm, profile, orientation));
        }
      } else if (trackingRef.current) {
        setFramingHint("Step into frame");
      }
    } catch {}

    animFrameRef.current = requestAnimationFrame(detectPose);
  }, [selectedExercise, handleRepIncrement]);

  useEffect(() => {
    if (cameraReady && poseReady) {
      animFrameRef.current = requestAnimationFrame(detectPose);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [cameraReady, poseReady, detectPose]);

  useEffect(() => {
    return () => { stopCamera(); };
  }, [stopCamera]);

  // ----- Set lifecycle --------------------------------------------------------------------------

  const startTracking = () => {
    setIsTracking(true);
    setRepCount(0);
    repCountRef.current = 0;
    trackerRef.current = new RepTracker(selectedExercise);
    keyframesRef.current = { first: null, last: null };
    setLastFault(null);
    setLastSummary(null);
    setSlowTracking(false);
    finishCalledRef.current = false;
    setCurrentPhase("neutral");
    setShowResults(false);
    setFormFeedback(null);
    // Task #421 — reset per-set tactical buffers and bump the set id
    // so any in-flight async fault callbacks (AI tips) for the prior
    // set can detect they're stale and skip aggregation.
    setVelocitiesRef.current = [];
    setFaultsRef.current = [];
    latestVelocityRef.current = null;
    setIdRef.current += 1;
    voiceRef.current.speak(currentGuidedStep ? `${currentGuidedStep.exercise.name}, set ${guidedSetsDoneThisStep + 1}` : "Start", "high", "completion");
    cuesRef.current.play("start", { preempt: true }).catch(() => {});
    // Schedule a single motivational mid-set cue ~12s in. The engine
    // debounces so we won't double-fire if the user re-starts a set.
    setTimeout(() => {
      if (trackingRef.current) cuesRef.current.play("motivational").catch(() => {});
    }, 12_000);
  };

  // finishSet needs a stable ref because handleRepIncrement (created early) calls it.
  const finishSetRef = useRef<(manualReps?: number) => void>();
  const finishingRef = useRef(false);
  finishSetRef.current = async (manualReps?: number) => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setIsTracking(false);
    trackingRef.current = false;
    const reps = manualReps ?? repCountRef.current;
    // Guided mode with no counted reps (nobody in frame, a bad angle): don't
    // store a completed 0-rep set. Ask her what she did; she either enters her
    // reps or goes back to the set (nothing is saved).
    const guidedSave = !!(guidedMode && currentGuidedStep && guidedWorkoutLogId);
    if (guidedSave && reps <= 0) {
      // Blank, not the target: a one-tap default would store reps she may not have done.
      setZeroRepPrompt({ reps: "", peId: currentGuidedStep!.programExercise.id, saving: false });
      voiceRef.current.speak("The camera didn't count any reps", "high", "completion");
      finishCalledRef.current = false;
      finishingRef.current = false;
      return;
    }
    if (manualReps != null) setZeroRepPrompt(p => (p ? { ...p, saving: true } : p));
    // In guided mode the set joins the on-screen list once it is saved (a
    // failed save used to leave a set on screen that was never stored).
    if (!guidedSave) {
      setCompletedSets(prev => [...prev, { reps }]);
      setSetCount(prev => prev + 1);
    }
    voiceRef.current.speak("Good job", "high", "completion");
    cuesRef.current.play("complete", { preempt: false }).catch(() => {});

    // Task #421 — Tactical post-set summary. Average the captured rep
    // velocities and surface the worst observed fault. The scheduler
    // gates on prefs.postSetSummaryEnabled internally.
    {
      const vs = setVelocitiesRef.current;
      const avg = vs.length > 0 ? vs.reduce((a, b) => a + b, 0) / vs.length : undefined;
      const worst = setFaultsRef.current[0] ?? null;
      emitTacticalEvent({
        kind: "set-complete",
        reps,
        avgVelocityMps: avg,
        worstFault: worst,
        occurredAt: performance.now(),
      });
    }

    // Results from the on-device measurements appear immediately; the
    // coach's commentary on them follows when a review is available. Sets
    // with no tracked reps aren't sent (nothing to review, no check used).
    // A set whose reps she entered herself has no camera measurements.
    const summary = manualReps == null ? trackerRef.current?.summary() ?? null : null;
    if (summary) {
      setLastSummary(summary);
      const kf = [keyframesRef.current.first, keyframesRef.current.last].filter((x): x is string => !!x);
      const canReview = summary.reps > 0 && kf.length > 0;
      setFormFeedback(measuredFeedback(summary,
        canReview && dailyLimitReached ? "You've used today's coach reviews, so this is what the camera measured." : ""));
      setShowResults(true);
      if (canReview && !dailyLimitReached) {
        setAnalyzingForm(true);
        formAnalysisMutation.mutate({ exercise: selectedExercise, reps: summary.reps, metrics: summary, keyframes: kf, localDate: localDateKey() });
      }
    }

    // Guided mode: persist set + auto-advance.
    if (guidedMode && currentGuidedStep && guidedWorkoutLogId) {
      // Carry forward the user's most recent weight for this exercise so guided
      // logs match what /workout would have written. Falls back to 0 only if
      // there is no prior set anywhere for this program-exercise.
      const peId = currentGuidedStep.programExercise.id;
      const carriedWeight = lastWeightByPeRef.current.get(`${peId}:${currentGuidedStep.exercise.id}`) ?? 0;
      // The stored set number follows the sets this workout already has for
      // the exercise (logged here or in the logger), not the on-screen
      // counter: the server keeps one row per set number, so reusing one
      // would replace a set she logged earlier.
      const storedMax = Math.max(0, ...(existingSetLogs ?? []).filter(s => s.programExerciseId === peId).map(s => s.setNumber ?? 0));
      const nextSetNumber = Math.max(storedMax, postedSetNumberByPeRef.current.get(peId) ?? 0) + 1;
      // Await persistence before advancing/finalizing — matches the awaited
      // saveSetMutation pattern in workout.tsx so we never advance past a
      // failed write or finalize a workout missing its last set.
      try {
        await setLogMutation.mutateAsync({
          workoutLogId: guidedWorkoutLogId,
          programExerciseId: peId,
          exerciseId: currentGuidedStep.exercise.id,
          setNumber: nextSetNumber,
          weight: carriedWeight,
          reps,
          rpe: currentGuidedStep.programExercise.rpe ?? 7,
          completed: true,
        });
      } catch {
        toast({ title: "Couldn't save set", description: "Network error — set was not logged. Please retry.", variant: "destructive" });
        // Reps she entered herself stay on screen to retry.
        if (manualReps != null) setZeroRepPrompt(p => (p ? { ...p, saving: false } : p));
        finishCalledRef.current = false;
        finishingRef.current = false;
        return;
      }

      postedSetNumberByPeRef.current.set(peId, nextSetNumber);
      setZeroRepPrompt(null);
      setCompletedSets(prev => [...prev, { reps }]);
      setSetCount(prev => prev + 1);
      // Track for the end-of-workout summary so we can show duration + volume + reps.
      const peLog = completedSetsByPeRef.current.get(peId) ?? [];
      peLog.push({ reps, weight: carriedWeight });
      completedSetsByPeRef.current.set(peId, peLog);

      const newSetsDone = guidedSetsDoneThisStep + 1;
      const lastSetOfExercise = newSetsDone >= currentGuidedStep.targetSets;
      const lastExercise = guidedSteps && guidedIndex >= guidedSteps.length - 1;

      // Start rest timer (skip after last set of last exercise).
      if (!(lastSetOfExercise && lastExercise)) {
        startRestCountdown(parseRest(currentGuidedStep.programExercise.restTime));
      }

      if (lastSetOfExercise) {
        if (lastExercise) {
          // Finish the workout with the same single request as /workout's
          // Finish button: `isFinished` makes it finished history (it used to
          // send only `duration`, so a guided session stayed open and never
          // counted as Last Session, progression or PRs), and the server moves
          // the program this workout belongs to in the same transaction (it
          // used to be a second client PATCH on the *active* program, which
          // could be lost). A creator's train-with session isn't her program.
          setTimeout(async () => {
            voiceRef.current.speak("Workout complete", "high", "completion");
            try {
              const started = guidedLog?.startedAt ? new Date(guidedLog.startedAt).getTime() : NaN;
              const startMs = Number.isFinite(started) && started <= Date.now() ? started : guidedStartTimeRef.current;
              const duration = Math.round((Date.now() - startMs) / 60000);
              // Counted like the logger: exercises with at least one completed
              // set (before this page or on it) out of the workout's exercises.
              // A doming regression can move past an exercise, so not every
              // exercise is necessarily done.
              const exercisesTotal = guidedProgramExercises?.length ?? guidedSteps?.length ?? 0;
              const exercisesCompleted = (guidedProgramExercises ?? []).filter(pe =>
                (existingSetLogs ?? []).some(s => s.programExerciseId === pe.id && s.completed)
                || (completedSetsByPeRef.current.get(pe.id)?.length ?? 0) > 0).length;
              const finishRes = await apiRequest("PATCH", `/api/workout-logs/${guidedWorkoutLogId}`, {
                duration,
                isFinished: true,
                advanceProgram: !guidedTrainWith,
                endedEarly: exercisesCompleted < exercisesTotal,
                exercisesCompleted,
                exercisesTotal,
              });
              // The summary reads this log from the cache: replace the copy
              // read before finishing (duration 0) with the saved one (Codex on #51).
              const finished = await finishRes.json().catch(() => null);
              if (finished) queryClient.setQueryData(["/api/workout-logs", guidedWorkoutLogId], finished);
              queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
              queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
              queryClient.invalidateQueries({ queryKey: ["/api/workout-logs/in-progress"] });
              // Prefix match: the log and its sets.
              queryClient.invalidateQueries({ queryKey: ["/api/workout-logs", guidedWorkoutLogId] });
              if (guidedTrainWith) queryClient.invalidateQueries({ queryKey: ["/api/train-with/following"] });
            } catch {
              toast({ title: "Couldn't finalize workout", description: "Your sets are saved. Open the workout tab to finish manually.", variant: "destructive" });
            }
            // Stop the camera/pose loop, then hand off to the workout-summary
            // route. workout.tsx renders the share card directly from the
            // persisted set logs when ?summary= is present, matching the
            // post-finish UX of the regular Finish-Workout flow.
            try {
              const stream = videoRef.current?.srcObject as MediaStream | null;
              stream?.getTracks().forEach(t => t.stop());
            } catch {}
            setLocation(`/workout?summary=${guidedWorkoutLogId}`);
          }, 1500);
        } else {
          // Advance to next exercise after a brief pause.
          setTimeout(() => {
            const nextIdx = guidedIndex + 1;
            setGuidedIndex(nextIdx);
            // Sets she already logged for the next exercise still count.
            setGuidedSetsDoneThisStep(guidedSteps?.[nextIdx]?.completedSets ?? 0);
            setRepCount(0);
            repCountRef.current = 0;
            finishCalledRef.current = false;
            finishingRef.current = false;
          }, 1500);
        }
      } else {
        setGuidedSetsDoneThisStep(newSetsDone);
        finishCalledRef.current = false;
        finishingRef.current = false;
      }
    } else {
      // Standalone mode — release the lock so the next set can start.
      finishCalledRef.current = false;
      finishingRef.current = false;
    }
  };

  const finishSet = () => finishSetRef.current?.();

  const parseRest = (restTime: string | null | undefined): number => {
    if (!restTime) return 90;
    const m = restTime.match(/(\d+)\s*(s|sec|m|min)?/i);
    if (!m) return 90;
    const num = parseInt(m[1], 10);
    const unit = (m[2] || "").toLowerCase();
    return unit.startsWith("m") ? num * 60 : (unit === "" && num <= 10 ? num * 60 : num);
  };

  const startRestCountdown = (seconds: number) => {
    if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    setRestCountdown(seconds);
    restIntervalRef.current = setInterval(() => {
      setRestCountdown(prev => {
        if (prev <= 1) {
          if (restIntervalRef.current) { clearInterval(restIntervalRef.current); restIntervalRef.current = null; }
          voiceRef.current.speak("Rest complete, ready when you are", "high", "completion");
          cuesRef.current.play("rest-end").catch(() => {});
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const skipRest = () => {
    if (restIntervalRef.current) { clearInterval(restIntervalRef.current); restIntervalRef.current = null; }
    setRestCountdown(0);
  };

  const resetSession = () => {
    setRepCount(0);
    setSetCount(0);
    setCompletedSets([]);
    setFormFeedback(null);
    setLastSummary(null);
    setShowResults(false);
    repCountRef.current = 0;
    trackerRef.current = null;
    finishCalledRef.current = false;
  };

  const uniqueExercises = exercises
    ? Array.from(new Set(exercises.map(e => e.name))).sort()
    : [];

  // ---------- Render: pre-camera --------------------------------------------------------------

  if (!cameraActive) {
    return (
      <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
        <div className="space-y-1 pt-2 mb-6">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">AI-Powered</p>
          <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-video-coach-title">Video Coach</h1>
          {guidedMode && currentGuidedStep && (
            <p className="text-sm text-muted-foreground" data-testid="text-guided-context">
              Guided session · {guidedSteps?.length || 0} exercises
            </p>
          )}
        </div>

        <Card className="overflow-hidden mb-6">
          <div className="relative gradient-hero p-8 flex flex-col items-center text-center">
            <div className="w-20 h-20 rounded-2xl gradient-primary flex items-center justify-center mb-5 shadow-lg glow-primary">
              <Video className="h-10 w-10 text-primary-foreground" />
            </div>
            <h2 className="text-lg font-bold text-foreground mb-2">
              {guidedMode ? "Guided Workout with AI Coach" : "Real-Time Form Analysis"}
            </h2>
            <p className="text-sm text-muted-foreground mb-6 max-w-xs">
              {guidedMode
                ? "We'll count your reps, call out the last few, and log every set automatically."
                : "Record your lifts and get instant AI-powered form guidance for every rep with automatic rep counting."}
            </p>
            <Button
              size="lg"
              className="h-12 px-8 rounded-xl font-bold glow-primary"
              onClick={startCamera}
              disabled={cameraStarting}
              data-testid="button-start-camera"
            >
              {cameraStarting ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Starting camera...
                </>
              ) : (
                <>
                  <Camera className="mr-2 h-5 w-5" />
                  Open Camera
                </>
              )}
            </Button>
            {videoCoachUsage && (
              <p
                className="mt-4 text-xs text-muted-foreground"
                data-testid="text-video-coach-quota"
              >
                {dailyLimitReached ? (
                  <span className="text-red-300 font-semibold">
                    Daily AI form-check limit reached ({videoCoachUsage.limit}/day) — resets at midnight UTC.
                  </span>
                ) : (
                  <>
                    AI form checks today: <span className="font-semibold text-foreground">{videoCoachUsage.used}/{videoCoachUsage.limit}</span> · {videoCoachUsage.remaining} left
                  </>
                )}
              </p>
            )}
          </div>
        </Card>

        {cameraError && (
          <Card className="mb-6 border-red-500/40 bg-red-500/5" data-testid="panel-camera-error">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-none bg-red-500/15 border border-red-500/40 flex items-center justify-center shrink-0">
                <ShieldAlert className="h-4 w-4 text-red-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-red-300" data-testid="text-camera-error-title">{cameraError.title}</p>
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-camera-error-message">{cameraError.message}</p>
                {cameraError.hint && (
                  <p className="text-xs text-foreground/80 mt-2" data-testid="text-camera-error-hint">{cameraError.hint}</p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {!guidedMode && (
          <div className="grid grid-cols-2 gap-3 mb-6">
            <Link href="/form-audit">
              <Card className="cursor-pointer hover-elevate active-elevate-2 border-blue-500/30 h-full" data-testid="card-form-audit">
                <CardContent className="p-4 flex flex-col items-start gap-2">
                  <div className="w-9 h-9 rounded-none bg-[var(--ink-2)] border border-[var(--ink-5)] flex items-center justify-center">
                    <Upload className="h-4 w-4 text-blue-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Form Audit</p>
                    <p className="text-[10px] text-muted-foreground">Upload a lift for coach review</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
            <Link href="/coach-feedback">
              <Card className="cursor-pointer hover-elevate active-elevate-2 h-full" data-testid="card-coach-feedback">
                <CardContent className="p-4 flex flex-col items-start gap-2">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center">
                    <MessageSquare className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Coach Feedback</p>
                    <p className="text-[10px] text-muted-foreground">See your latest reviews</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          </div>
        )}

        <div className="space-y-3 animate-fade-in-up stagger-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">How It Works</h3>
          <div className="grid gap-3">
            {[
              { icon: Camera, title: "Point your camera", desc: "Set up your phone or webcam to capture your full body during lifts" },
              { icon: Eye, title: "AI tracks your body", desc: "33-point body tracking with visibility checks so only real reps count" },
              { icon: Target, title: "Voice-guided counting", desc: "Hear your reps spoken aloud plus three-two-one cues at the finish" },
              { icon: Sparkles, title: "Form feedback", desc: "After each set, AI analyzes your form and gives specific coaching tips" },
            ].map((step, i) => (
              <Card key={i} className="premium-card">
                <CardContent className="p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                    <step.icon className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{step.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{step.desc}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {completedSets.length > 0 && (
          <div className="mt-6 animate-fade-in-up">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Session Summary</h3>
            <Card>
              <CardContent className="p-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="text-center">
                    <p className="text-2xl font-extrabold stat-number">{completedSets.length}</p>
                    <p className="text-[10px] text-muted-foreground font-medium">Sets</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-extrabold stat-number">{completedSets.reduce((s, c) => s + c.reps, 0)}</p>
                    <p className="text-[10px] text-muted-foreground font-medium">Total Reps</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    );
  }

  // ---------- Render: in-camera ---------------------------------------------------------------

  return (
    <div className="max-w-lg mx-auto animate-fade-in">
      {/* First-run modal — auto-hidden after introCompletedAt is set. */}
      <VoiceCoachIntro />
      <div className="relative bg-black overflow-hidden" style={{ aspectRatio: "4/3" }}>
        <video
          ref={videoRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: "scaleX(-1)", WebkitTransform: "scaleX(-1)", willChange: "transform" }}
          playsInline
          autoPlay
          muted
          data-testid="video-camera-feed"
        />
        {poseReady && (
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full"
            style={{ pointerEvents: "none", willChange: "contents" }}
            data-testid="canvas-pose-overlay"
          />
        )}

        {!cameraReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-black z-30" data-testid="overlay-camera-starting">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-white font-medium">Starting camera...</p>
            </div>
          </div>
        )}

        {cameraReady && loadingPose && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-30">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-white font-medium">Loading AI pose detection...</p>
            </div>
          </div>
        )}

        {framingHint && cameraReady && poseReady && (
          <div className="absolute top-1/2 left-4 right-4 -translate-y-1/2 z-30 pointer-events-none flex justify-center">
            <div className="bg-amber-500/90 text-white text-xs font-bold px-3 py-2 rounded-lg backdrop-blur-sm flex items-center gap-2" data-testid="text-framing-hint">
              <Eye className="h-3.5 w-3.5" />
              {framingHint}
            </div>
          </div>
        )}

        {isTracking && slowTracking && !framingHint && (
          <div className="absolute bottom-24 left-4 right-4 z-20 pointer-events-none flex justify-center">
            <div className="bg-black/70 text-white text-[11px] font-medium px-3 py-1.5 rounded-lg" data-testid="text-slow-tracking">
              Tracking is running slowly on this device — some reps may be missed
            </div>
          </div>
        )}

        {isTracking && <LiveFormCue live={liveState} profile={exerciseProfile} lastFault={lastFault} />}

        {isTracking && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
            <div className="bg-black/70 backdrop-blur-sm rounded-2xl px-6 py-3 flex items-center gap-6">
              <div className="text-center">
                <p className="text-3xl font-extrabold text-white stat-number" data-testid="text-rep-count">{repCount}</p>
                <p className="text-[9px] text-white/60 uppercase tracking-widest font-medium">
                  {targetRepsRef.current > 0 ? `Reps · target ${targetRepsRef.current}` : "Reps"}
                </p>
              </div>
              <div className="w-px h-8 bg-white/20" />
              <div className="text-center">
                <p className="text-lg font-bold text-white stat-number">
                  {currentGuidedStep ? `${guidedSetsDoneThisStep + 1}/${currentGuidedStep.targetSets}` : setCount + 1}
                </p>
                <p className="text-[9px] text-white/60 uppercase tracking-widest font-medium">Set</p>
              </div>
              <div className="w-px h-8 bg-white/20" />
              <div className={`w-3 h-3 rounded-full ${
                currentPhase === "down" ? "bg-amber-400" :
                currentPhase === "up" ? "bg-emerald-400" :
                "bg-white/40"
              }`} />
            </div>
          </div>
        )}

        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="bg-black/50 text-white rounded-full h-9 w-9 backdrop-blur-sm"
            onClick={() => voice.setMuted(!voice.muted)}
            data-testid="button-toggle-voice"
            title={voice.muted ? "Unmute coach voice" : "Mute coach voice"}
          >
            {voice.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
          {/* Shared settings sheet — also surfaces the cue library editor. */}
          <VoiceSettingsSheet
            contextKeys={cueContextKeys}
            pageLabel={selectedExercise}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                className="bg-black/50 text-white rounded-full h-9 w-9 backdrop-blur-sm"
                data-testid="button-voice-settings"
                title="Voice cue settings"
              >
                <SettingsIcon className="h-4 w-4" />
              </Button>
            }
          />
          <Button aria-label="Stop camera"
            variant="ghost"
            size="icon"
            className="bg-black/50 text-white rounded-full h-9 w-9 backdrop-blur-sm"
            onClick={stopCamera}
            data-testid="button-stop-camera"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div className="p-4 pb-24 space-y-4">
        {currentGuidedStep ? (
          <div
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border"
            style={{ borderColor: "hsl(var(--border))", background: "hsl(var(--muted) / 0.4)" }}
            data-testid="banner-guided-current"
          >
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Now</p>
              <p className="text-sm font-bold truncate">{currentGuidedStep.exercise.name}</p>
              <p className="text-[11px] text-muted-foreground">
                Set {guidedSetsDoneThisStep + 1} of {currentGuidedStep.targetSets} · target {currentGuidedStep.targetReps} reps
              </p>
            </div>
            <Badge variant="secondary" className="text-[10px]">
              {guidedIndex + 1}/{guidedSteps?.length || 0}
            </Badge>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <Select value={selectedExercise} onValueChange={setSelectedExercise} data-testid="select-exercise">
              <SelectTrigger aria-label="Exercise" className="flex-1 h-11 rounded-xl font-medium" data-testid="trigger-exercise-select">
                <SelectValue placeholder="Select exercise" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {uniqueExercises.map(name => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {restCountdown > 0 && (
          <div
            className="flex items-center justify-between gap-3 px-3 py-2 rounded-md border"
            style={{ borderColor: "hsl(var(--border))", background: "hsl(var(--accent) / 0.2)" }}
            data-testid="banner-rest-countdown"
          >
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Rest</p>
              <p className="text-lg font-extrabold tabular-nums" data-testid="text-rest-countdown">
                {Math.floor(restCountdown / 60)}:{(restCountdown % 60).toString().padStart(2, "0")}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={skipRest} data-testid="button-skip-rest">Skip rest</Button>
          </div>
        )}

        {zeroRepPrompt && currentGuidedStep && (() => {
          const n = Number(zeroRepPrompt.reps);
          const valid = /^\d{1,3}$/.test(zeroRepPrompt.reps.trim()) && n > 0 && !zeroRepPrompt.saving;
          return (
            <div
              role="group"
              aria-labelledby="zero-rep-title"
              aria-describedby="zero-rep-help"
              className="px-3 py-3 rounded-md border space-y-3"
              style={{ borderColor: "hsl(var(--border))", background: "hsl(var(--muted) / 0.4)" }}
              data-testid="panel-zero-rep-prompt"
            >
              <div>
                <p id="zero-rep-title" ref={zeroRepTitleRef} tabIndex={-1} aria-live="polite" className="text-sm font-bold outline-none">The camera didn't count any reps</p>
                <p id="zero-rep-help" className="text-xs text-muted-foreground mt-1">
                  If you did set {guidedSetsDoneThisStep + 1}, enter your reps to save it. Otherwise go back to the set; nothing is saved.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="input-zero-rep-reps" className="text-xs font-semibold shrink-0">Reps</Label>
                <input
                  id="input-zero-rep-reps"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className="h-11 w-20 rounded-md border bg-background px-3 text-base font-bold tabular-nums"
                  value={zeroRepPrompt.reps}
                  aria-label={`Reps for set ${guidedSetsDoneThisStep + 1}`}
                  disabled={zeroRepPrompt.saving}
                  onChange={e => { const reps = e.target.value.replace(/[^0-9]/g, "").slice(0, 3); setZeroRepPrompt(p => (p ? { ...p, reps } : p)); }}
                  data-testid="input-zero-rep-reps"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  className="flex-1 h-11 rounded-xl font-bold"
                  disabled={!valid}
                  onClick={() => { if (valid) finishSetRef.current?.(n); }}
                  data-testid="button-zero-rep-save"
                >
                  {zeroRepPrompt.saving ? "Saving…" : valid ? `Save set · ${n} reps` : "Save set"}
                </Button>
                <Button
                  variant="outline"
                  className="flex-1 h-11 rounded-xl font-bold"
                  disabled={zeroRepPrompt.saving}
                  onClick={() => { setZeroRepPrompt(null); setTimeout(() => startButtonRef.current?.focus(), 0); }}
                  data-testid="button-zero-rep-back"
                >
                  Back to set
                </Button>
              </div>
            </div>
          );
        })()}

        {!zeroRepPrompt && <div className="flex gap-3">
          {!isTracking ? (
            <Button
              ref={startButtonRef}
              className="flex-1 h-12 rounded-xl font-bold glow-primary"
              onClick={startTracking}
              disabled={!poseReady || restCountdown > 0}
              data-testid="button-start-tracking"
            >
              <Play className="mr-2 h-5 w-5" />
              {currentGuidedStep ? `Start Set ${guidedSetsDoneThisStep + 1}` : "Start Set"}
            </Button>
          ) : (
            <Button
              className="flex-1 h-12 rounded-xl font-bold"
              variant="destructive"
              onClick={finishSet}
              data-testid="button-finish-set"
            >
              <Square className="mr-2 h-5 w-5" />
              Finish Set ({repCount} reps)
            </Button>
          )}
          {!guidedMode && (
            <Button aria-label="Reset session"
              variant="outline"
              size="icon"
              className="h-12 w-12 rounded-xl"
              onClick={resetSession}
              data-testid="button-reset-session"
            >
              <RotateCcw className="h-5 w-5" />
            </Button>
          )}
        </div>}

        {poseReady && !isTracking && (
          <div className="flex flex-wrap gap-2">
            {exerciseProfile.formChecks.map((check, i) => (
              <Badge key={i} variant="secondary" className="text-[10px] font-medium">
                <Eye className="h-3 w-3 mr-1" />
                {check}
              </Badge>
            ))}
          </div>
        )}

        {showResults && formFeedback && (
          <FormResults feedback={formFeedback} summary={lastSummary} reviewing={analyzingForm} />
        )}

        {completedSets.length > 0 && (
          <div className="animate-fade-in-up">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Completed Sets</h3>
            <Card>
              <CardContent className="p-0 divide-y divide-border/50">
                {completedSets.map((set, i) => (
                  <div key={i} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
                        <span className="text-[10px] font-bold text-primary">{i + 1}</span>
                      </div>
                      <span className="text-sm font-semibold">Set {i + 1}</span>
                    </div>
                    <Badge variant="secondary" className="font-bold">{set.reps} reps</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
