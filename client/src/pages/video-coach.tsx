import { useState, useRef, useCallback, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Video, Camera, Play, Square, RotateCcw, Check, X,
  Eye, AlertTriangle, TrendingUp, Target, Sparkles,
  CircleCheck, CircleAlert, Loader2, Upload, MessageSquare,
  ShieldAlert,
} from "lucide-react";
import { Link } from "wouter";
import type { Exercise } from "@shared/schema";

interface JointAngles {
  leftKnee: number;
  rightKnee: number;
  leftHip: number;
  rightHip: number;
  leftElbow: number;
  rightElbow: number;
  leftShoulder: number;
  rightShoulder: number;
  torsoAngle: number;
}

interface FormFeedback {
  analysis: string;
  score: number;
  tips: string[];
  goodPoints: string[];
}

const EXERCISE_CONFIGS: Record<string, {
  primaryJoint: string;
  downThreshold: number;
  upThreshold: number;
  formChecks: string[];
}> = {
  squat: { primaryJoint: "knee", downThreshold: 100, upThreshold: 160, formChecks: ["Knee tracking over toes", "Back angle", "Depth below parallel"] },
  "bench press": { primaryJoint: "elbow", downThreshold: 60, upThreshold: 155, formChecks: ["Elbow tuck angle", "Bar path", "Shoulder blade position"] },
  deadlift: { primaryJoint: "hip", downThreshold: 90, upThreshold: 170, formChecks: ["Back neutrality", "Hip hinge pattern", "Lockout position"] },
  "overhead press": { primaryJoint: "elbow", downThreshold: 70, upThreshold: 165, formChecks: ["Bar path overhead", "Core bracing", "Elbow position"] },
  "barbell row": { primaryJoint: "elbow", downThreshold: 100, upThreshold: 165, formChecks: ["Back angle consistency", "Pulling to hip/chest", "Elbow drive"] },
  "pull-up": { primaryJoint: "elbow", downThreshold: 60, upThreshold: 160, formChecks: ["Full range of motion", "Shoulder engagement", "Body sway"] },
  curl: { primaryJoint: "elbow", downThreshold: 50, upThreshold: 155, formChecks: ["Upper arm stability", "Wrist position", "Full extension"] },
  lunge: { primaryJoint: "knee", downThreshold: 95, upThreshold: 160, formChecks: ["Front knee tracking", "Torso upright", "Step length"] },
  default: { primaryJoint: "knee", downThreshold: 90, upThreshold: 160, formChecks: ["Range of motion", "Control and tempo", "Proper form"] },
};

function getExerciseConfig(exerciseName: string) {
  const lower = exerciseName.toLowerCase();
  for (const [key, config] of Object.entries(EXERCISE_CONFIGS)) {
    if (key !== "default" && lower.includes(key)) return config;
  }
  return EXERCISE_CONFIGS.default;
}

function calculateAngle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const ba = { x: a.x - b.x, y: a.y - b.y };
  const bc = { x: c.x - b.x, y: c.y - b.y };
  const dot = ba.x * bc.x + ba.y * bc.y;
  const magBA = Math.sqrt(ba.x * ba.x + ba.y * ba.y);
  const magBC = Math.sqrt(bc.x * bc.x + bc.y * bc.y);
  if (magBA === 0 || magBC === 0) return 180;
  const cosAngle = Math.max(-1, Math.min(1, dot / (magBA * magBC)));
  return Math.round((Math.acos(cosAngle) * 180) / Math.PI);
}

function getJointAngles(landmarks: any[]): JointAngles {
  const lHip = landmarks[23], rHip = landmarks[24];
  const lKnee = landmarks[25], rKnee = landmarks[26];
  const lAnkle = landmarks[27], rAnkle = landmarks[28];
  const lShoulder = landmarks[11], rShoulder = landmarks[12];
  const lElbow = landmarks[13], rElbow = landmarks[14];
  const lWrist = landmarks[15], rWrist = landmarks[16];
  const nose = landmarks[0];

  return {
    leftKnee: calculateAngle(lHip, lKnee, lAnkle),
    rightKnee: calculateAngle(rHip, rKnee, rAnkle),
    leftHip: calculateAngle(lShoulder, lHip, lKnee),
    rightHip: calculateAngle(rShoulder, rHip, rKnee),
    leftElbow: calculateAngle(lShoulder, lElbow, lWrist),
    rightElbow: calculateAngle(rShoulder, rElbow, rWrist),
    leftShoulder: calculateAngle(lElbow, lShoulder, lHip),
    rightShoulder: calculateAngle(rElbow, rShoulder, rHip),
    torsoAngle: calculateAngle(nose, { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 }, { x: (lHip.x + rHip.x) / 2, y: 1 }),
  };
}

function getPrimaryAngle(angles: JointAngles, joint: string): number {
  switch (joint) {
    case "knee": return Math.min(angles.leftKnee, angles.rightKnee);
    case "elbow": return Math.min(angles.leftElbow, angles.rightElbow);
    case "hip": return Math.min(angles.leftHip, angles.rightHip);
    case "shoulder": return Math.min(angles.leftShoulder, angles.rightShoulder);
    default: return Math.min(angles.leftKnee, angles.rightKnee);
  }
}

function drawSkeleton(ctx: CanvasRenderingContext2D, landmarks: any[], width: number, height: number) {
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

function LiveFormCue({ angles, config }: { angles: JointAngles | null; config: typeof EXERCISE_CONFIGS.default }) {
  if (!angles) return null;
  const primaryAngle = getPrimaryAngle(angles, config.primaryJoint);
  const isDeep = primaryAngle < config.downThreshold;
  const isLocked = primaryAngle > config.upThreshold;
  const torsoUpright = angles.torsoAngle < 30;

  const cues: { text: string; type: "good" | "warn" | "info" }[] = [];

  if (config.primaryJoint === "knee") {
    if (isDeep) cues.push({ text: "Good depth", type: "good" });
    else if (primaryAngle < config.downThreshold + 20) cues.push({ text: "Go deeper", type: "warn" });
    if (!torsoUpright && config.primaryJoint === "knee") cues.push({ text: "Keep chest up", type: "warn" });
  } else if (config.primaryJoint === "elbow") {
    if (isDeep) cues.push({ text: "Full ROM", type: "good" });
    if (isLocked) cues.push({ text: "Lockout", type: "info" });
  } else if (config.primaryJoint === "hip") {
    if (isDeep) cues.push({ text: "Good hinge", type: "good" });
    if (Math.abs(angles.torsoAngle) > 45) cues.push({ text: "Keep back neutral", type: "warn" });
  }

  if (cues.length === 0) cues.push({ text: "Keep going", type: "info" });

  return (
    <div className="absolute top-4 left-4 right-4 flex flex-col gap-1.5 z-20 pointer-events-none">
      {cues.map((cue, i) => (
        <div
          key={i}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 backdrop-blur-sm ${
            cue.type === "good" ? "bg-emerald-500/80 text-white" :
            cue.type === "warn" ? "bg-amber-500/80 text-white" :
            "bg-white/20 text-white"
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

export default function VideoCoach() {
  const { toast } = useToast();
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
  const initialExercise = (() => {
    if (typeof window === "undefined") return "Barbell Squat";
    const params = new URLSearchParams(window.location.search);
    return params.get("exercise") || "Barbell Squat";
  })();
  const [selectedExercise, setSelectedExercise] = useState<string>(initialExercise);
  const [isTracking, setIsTracking] = useState(false);
  const [repCount, setRepCount] = useState(0);
  const [setCount, setSetCount] = useState(0);
  const [completedSets, setCompletedSets] = useState<{ reps: number }[]>([]);
  const [currentPhase, setCurrentPhase] = useState<"up" | "down" | "neutral">("neutral");
  const [currentAngles, setCurrentAngles] = useState<JointAngles | null>(null);
  const [formFeedback, setFormFeedback] = useState<FormFeedback | null>(null);
  const [analyzingForm, setAnalyzingForm] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const phaseRef = useRef<"up" | "down" | "neutral">("neutral");
  const repCountRef = useRef(0);

  const { data: exercises } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });

  const exerciseConfig = getExerciseConfig(selectedExercise);

  const formAnalysisMutation = useMutation({
    mutationFn: async (data: { exercise: string; reps: number; frameData: string }) => {
      const res = await apiRequest("POST", "/api/video-coach/analyze", data);
      return res.json();
    },
    onSuccess: (data) => {
      setFormFeedback(data);
      setAnalyzingForm(false);
      setShowResults(true);
    },
    onError: () => {
      setAnalyzingForm(false);
      toast({ title: "Analysis failed", description: "Could not analyze form. Try again.", variant: "destructive" });
    },
  });

  const initPoseLandmarker = useCallback(async () => {
    setLoadingPose(true);
    try {
      const { PoseLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
      );
      let landmarker;
      try {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      poseLandmarkerRef.current = landmarker;
      setPoseReady(true);
    } catch (err) {
      console.error("MediaPipe init failed:", err);
      toast({ title: "Pose detection unavailable", description: "Your browser may not support this feature.", variant: "destructive" });
    }
    setLoadingPose(false);
  }, [toast]);

  const startCamera = useCallback(async () => {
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
      if (result.landmarks && result.landmarks.length > 0) {
        const lm = result.landmarks[0];
        const mirroredLm = lm.map((pt: any) => ({ ...pt, x: 1 - pt.x }));
        if (canvas && ctx) {
          drawSkeleton(ctx, mirroredLm, canvas.width, canvas.height);
        }
        const angles = getJointAngles(mirroredLm);
        setCurrentAngles(angles);

        if (isTracking) {
          const config = getExerciseConfig(selectedExercise);
          const primaryAngle = getPrimaryAngle(angles, config.primaryJoint);
          const prevPhase = phaseRef.current;

          if (primaryAngle < config.downThreshold) {
            phaseRef.current = "down";
          } else if (primaryAngle > config.upThreshold) {
            if (prevPhase === "down") {
              repCountRef.current += 1;
              setRepCount(repCountRef.current);
            }
            phaseRef.current = "up";
          }
          setCurrentPhase(phaseRef.current);
        }
      }
    } catch {}

    animFrameRef.current = requestAnimationFrame(detectPose);
  }, [isTracking, selectedExercise]);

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

  const startTracking = () => {
    setIsTracking(true);
    setRepCount(0);
    repCountRef.current = 0;
    phaseRef.current = "neutral";
    setCurrentPhase("neutral");
    setShowResults(false);
    setFormFeedback(null);
  };

  const finishSet = () => {
    setIsTracking(false);
    const reps = repCountRef.current;
    setCompletedSets(prev => [...prev, { reps }]);
    setSetCount(prev => prev + 1);

    setAnalyzingForm(true);
    let frameData = "";
    try {
      const captureCanvas = document.createElement("canvas");
      const video = videoRef.current;
      if (video && video.videoWidth > 0) {
        captureCanvas.width = video.videoWidth;
        captureCanvas.height = video.videoHeight;
        const captureCtx = captureCanvas.getContext("2d");
        if (captureCtx) {
          captureCtx.drawImage(video, 0, 0);
          frameData = captureCanvas.toDataURL("image/jpeg", 0.7);
        }
      }
    } catch {}
    formAnalysisMutation.mutate({ exercise: selectedExercise, reps, frameData });
  };

  const resetSession = () => {
    setRepCount(0);
    setSetCount(0);
    setCompletedSets([]);
    setFormFeedback(null);
    setShowResults(false);
    repCountRef.current = 0;
    phaseRef.current = "neutral";
  };

  const uniqueExercises = exercises
    ? Array.from(new Set(exercises.map(e => e.name))).sort()
    : [];

  if (!cameraActive) {
    return (
      <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
        <div className="space-y-1 pt-2 mb-6">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">AI-Powered</p>
          <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-video-coach-title">Video Coach</h1>
        </div>

        <Card className="overflow-hidden mb-6">
          <div className="relative gradient-hero p-8 flex flex-col items-center text-center">
            <div className="w-20 h-20 rounded-2xl gradient-primary flex items-center justify-center mb-5 shadow-lg glow-primary">
              <Video className="h-10 w-10 text-primary-foreground" />
            </div>
            <h2 className="text-lg font-bold text-white mb-2">Real-Time Form Analysis</h2>
            <p className="text-sm text-white/70 mb-6 max-w-xs">
              Record your lifts and get instant AI-powered form guidance for every rep with automatic rep counting.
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

        <div className="space-y-3 animate-fade-in-up stagger-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">How It Works</h3>
          <div className="grid gap-3">
            {[
              { icon: Camera, title: "Point your camera", desc: "Set up your phone or webcam to capture your full body during lifts" },
              { icon: Eye, title: "AI tracks your body", desc: "33-point body tracking detects joint angles in real-time" },
              { icon: Target, title: "Automatic rep counting", desc: "Reps are counted by detecting the up and down phases of each movement" },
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

  return (
    <div className="max-w-lg mx-auto animate-fade-in">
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

        <LiveFormCue angles={currentAngles} config={exerciseConfig} />

        {isTracking && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
            <div className="bg-black/70 backdrop-blur-sm rounded-2xl px-6 py-3 flex items-center gap-6">
              <div className="text-center">
                <p className="text-3xl font-extrabold text-white stat-number" data-testid="text-rep-count">{repCount}</p>
                <p className="text-[9px] text-white/60 uppercase tracking-widest font-medium">Reps</p>
              </div>
              <div className="w-px h-8 bg-white/20" />
              <div className="text-center">
                <p className="text-lg font-bold text-white stat-number">{setCount + 1}</p>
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

        <div className="absolute top-4 right-4 z-20">
          <Button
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
        <div className="flex items-center gap-3">
          <Select value={selectedExercise} onValueChange={setSelectedExercise} data-testid="select-exercise">
            <SelectTrigger className="flex-1 h-11 rounded-xl font-medium" data-testid="trigger-exercise-select">
              <SelectValue placeholder="Select exercise" />
            </SelectTrigger>
            <SelectContent className="max-h-60">
              {uniqueExercises.map(name => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex gap-3">
          {!isTracking ? (
            <Button
              className="flex-1 h-12 rounded-xl font-bold glow-primary"
              onClick={startTracking}
              disabled={!poseReady}
              data-testid="button-start-tracking"
            >
              <Play className="mr-2 h-5 w-5" />
              Start Set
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
          <Button
            variant="outline"
            size="icon"
            className="h-12 w-12 rounded-xl"
            onClick={resetSession}
            data-testid="button-reset-session"
          >
            <RotateCcw className="h-5 w-5" />
          </Button>
        </div>

        {poseReady && !isTracking && (
          <div className="flex flex-wrap gap-2">
            {exerciseConfig.formChecks.map((check, i) => (
              <Badge key={i} variant="secondary" className="text-[10px] font-medium">
                <Eye className="h-3 w-3 mr-1" />
                {check}
              </Badge>
            ))}
          </div>
        )}

        {analyzingForm && (
          <Card className="animate-scale-in">
            <CardContent className="p-5 flex items-center gap-4">
              <Loader2 className="h-6 w-6 animate-spin text-primary shrink-0" />
              <div>
                <p className="text-sm font-semibold">Analyzing your form...</p>
                <p className="text-xs text-muted-foreground">AI is reviewing your technique</p>
              </div>
            </CardContent>
          </Card>
        )}

        {showResults && formFeedback && (
          <div className="space-y-3 animate-fade-in-up">
            <Card className="overflow-hidden">
              <div className="p-4 gradient-hero">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-white/60 uppercase tracking-widest font-medium">Form Score</p>
                    <p className="text-3xl font-extrabold text-white stat-number">{formFeedback.score}/10</p>
                  </div>
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                    formFeedback.score >= 8 ? "bg-emerald-500" :
                    formFeedback.score >= 6 ? "bg-amber-500" : "bg-red-500"
                  }`}>
                    {formFeedback.score >= 8 ? <Check className="h-7 w-7 text-white" /> :
                     formFeedback.score >= 6 ? <AlertTriangle className="h-7 w-7 text-white" /> :
                     <X className="h-7 w-7 text-white" />}
                  </div>
                </div>
              </div>
              <CardContent className="p-4">
                <p className="text-sm text-foreground leading-relaxed">{formFeedback.analysis}</p>
              </CardContent>
            </Card>

            {formFeedback.goodPoints.length > 0 && (
              <Card>
                <CardContent className="p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-500 flex items-center gap-1.5">
                    <CircleCheck className="h-3.5 w-3.5" /> What you did well
                  </p>
                  {formFeedback.goodPoints.map((point, i) => (
                    <p key={i} className="text-sm text-muted-foreground pl-5">{point}</p>
                  ))}
                </CardContent>
              </Card>
            )}

            {formFeedback.tips.length > 0 && (
              <Card>
                <CardContent className="p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-500 flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5" /> Areas to improve
                  </p>
                  {formFeedback.tips.map((tip, i) => (
                    <p key={i} className="text-sm text-muted-foreground pl-5">{tip}</p>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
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
