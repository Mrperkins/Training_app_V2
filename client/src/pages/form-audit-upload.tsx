/**
 * client/src/pages/form-audit-upload.tsx
 *
 * Page: Form Audit Upload. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useRef, useCallback } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation } from "wouter";
import {
  ArrowLeft, Upload, Video as VideoIcon, Loader2, Sparkles, CheckCircle2,
  AlertCircle, Activity, Eye, Clock,
} from "lucide-react";
import type { Exercise, VideoAudit } from "@shared/schema";

type Phase = "select" | "processing" | "uploading" | "done" | "error";

interface FrameSample {
  t: number;
  kneeMin: number | null;
  hipMin: number | null;
  elbowMin: number | null;
  torso: number | null;
  // Task #268 — tibia angle from vertical (knee → ankle vs straight
  // down). Captured here so the server can compute peak-trunk /
  // peak-tibia / trunk:tibia per rep without re-running pose.
  tibia: number | null;
}

function angle(a: any, b: any, c: any): number {
  const ba = { x: a.x - b.x, y: a.y - b.y };
  const bc = { x: c.x - b.x, y: c.y - b.y };
  const dot = ba.x * bc.x + ba.y * bc.y;
  const mBA = Math.hypot(ba.x, ba.y);
  const mBC = Math.hypot(bc.x, bc.y);
  if (!mBA || !mBC) return 180;
  return Math.round((Math.acos(Math.max(-1, Math.min(1, dot / (mBA * mBC)))) * 180) / Math.PI);
}

// Angle (deg) between segment a→b and a downward-vertical vector.
// 0° = b is directly below a (perfectly vertical), 90° = horizontal.
// MediaPipe normalized coords use +y down, so we dot with (0, 1).
function vertAngle(a: any, b: any): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const mag = Math.hypot(dx, dy);
  if (!mag) return 0;
  return Math.round((Math.acos(Math.max(-1, Math.min(1, dy / mag))) * 180) / Math.PI);
}

export default function FormAuditUpload() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [exerciseName, setExerciseName] = useState("Barbell Back Squat");
  const [reps, setReps] = useState("5");
  const [weight, setWeight] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [phase, setPhase] = useState<Phase>("select");
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: exercises } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  const uniqueExercises = exercises
    ? Array.from(new Set(exercises.map(e => e.name))).sort()
    : [];

  const submitMutation = useMutation({
    mutationFn: async (payload: {
      exerciseName: string;
      reps?: number | null;
      weightLb?: number | null;
      videoDurationSec?: number | null;
      athleteNote?: string | null;
      thumbnailDataUrl?: string | null;
      angleSeriesJson: any;
    }) => {
      const res = await apiRequest("POST", "/api/form-audits", payload);
      return res.json() as Promise<VideoAudit>;
    },
    onSuccess: (audit) => {
      queryClient.invalidateQueries({ queryKey: ["/api/form-audits/mine"] });
      setPhase("done");
      toast({
        title: "Sent to your coach",
        description: "Aithos AI is analyzing now. You'll be notified when the review is ready.",
      });
      setTimeout(() => setLocation("/coach-feedback"), 1200);
    },
    onError: (e: Error) => {
      setPhase("error");
      setErrorMsg(e.message || "Failed to upload");
    },
  });

  const handleFile = (f: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("video/")) {
      toast({ title: "Pick a video file", variant: "destructive" });
      return;
    }
    if (f.size > 80 * 1024 * 1024) {
      toast({ title: "Video too large", description: "Keep videos under 80 MB.", variant: "destructive" });
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setErrorMsg(null);
    setPhase("select");
  };

  const runAnalysis = useCallback(async () => {
    if (!file || !videoRef.current) {
      toast({ title: "Pick a video first", variant: "destructive" });
      return;
    }
    if (!exerciseName) {
      toast({ title: "Pick an exercise", variant: "destructive" });
      return;
    }
    setPhase("processing");
    setProgress(0);
    setErrorMsg(null);

    try {
      const { PoseLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm",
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

      const video = videoRef.current;
      video.muted = true;
      video.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        if (video.readyState >= 1) return resolve();
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("Video failed to load"));
        setTimeout(() => reject(new Error("Video load timeout")), 15000);
      });

      const duration = Math.min(video.duration || 30, 60);
      const frameInterval = 0.5; // seconds
      const samples: FrameSample[] = [];
      let thumbnailDataUrl: string | null = null;

      const captureCanvas = document.createElement("canvas");
      captureCanvas.width = Math.min(video.videoWidth || 640, 480);
      captureCanvas.height = Math.min(video.videoHeight || 480, 360);
      const ctx = captureCanvas.getContext("2d");

      const seekTo = (t: number) => new Promise<void>((resolve) => {
        const onSeeked = () => { video.removeEventListener("seeked", onSeeked); resolve(); };
        video.addEventListener("seeked", onSeeked);
        video.currentTime = t;
      });

      let kneeMins: number[] = [];
      let hipMins: number[] = [];
      const totalSteps = Math.max(1, Math.floor(duration / frameInterval));

      for (let i = 0; i <= totalSteps; i++) {
        const t = Math.min(i * frameInterval, duration - 0.05);
        await seekTo(t);
        const result = landmarker.detectForVideo(video, performance.now() + i);
        if (result.landmarks && result.landmarks[0]) {
          const lm = result.landmarks[0];
          const lHip = lm[23], rHip = lm[24], lKnee = lm[25], rKnee = lm[26];
          const lAnk = lm[27], rAnk = lm[28], lSh = lm[11], rSh = lm[12];
          const lEl = lm[13], rEl = lm[14], lWr = lm[15], rWr = lm[16];
          const nose = lm[0];
          const kneeMin = Math.min(angle(lHip, lKnee, lAnk), angle(rHip, rKnee, rAnk));
          const hipMin = Math.min(angle(lSh, lHip, lKnee), angle(rSh, rHip, rKnee));
          const elbowMin = Math.min(angle(lSh, lEl, lWr), angle(rSh, rEl, rWr));
          const midHip = { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 };
          const torso = angle(nose, midHip, { x: midHip.x, y: 1 });
          // Pick whichever shin leans further forward — that's the tibia
          // angle the coach actually sees in a side-view squat clip.
          const tibia = Math.max(vertAngle(lKnee, lAnk), vertAngle(rKnee, rAnk));
          samples.push({ t: +t.toFixed(2), kneeMin, hipMin, elbowMin, torso, tibia });
          kneeMins.push(kneeMin);
          hipMins.push(hipMin);
        }
        if (i === Math.floor(totalSteps / 2) && ctx) {
          ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
          thumbnailDataUrl = captureCanvas.toDataURL("image/jpeg", 0.55);
        }
        setProgress(Math.round((i / totalSteps) * 100));
      }

      // Estimate cadence from knee minima crossings
      const downThreshold = Math.min(...kneeMins) + 15;
      let crossings = 0;
      for (let i = 1; i < samples.length; i++) {
        if ((samples[i - 1].kneeMin ?? 200) > downThreshold && (samples[i].kneeMin ?? 200) <= downThreshold) {
          crossings += 1;
        }
      }
      const repsDetected = Math.max(1, crossings);
      const cadenceSec = +(duration / repsDetected).toFixed(2);

      const angleSeriesJson = {
        durationSec: +duration.toFixed(2),
        frames: samples,
        summary: {
          minKnee: kneeMins.length ? Math.min(...kneeMins) : null,
          minHip: hipMins.length ? Math.min(...hipMins) : null,
          repsDetected,
          cadenceSec,
        },
      };

      setPhase("uploading");
      submitMutation.mutate({
        exerciseName,
        reps: reps ? parseInt(reps) : null,
        weightLb: weight ? parseFloat(weight) : null,
        videoDurationSec: +duration.toFixed(2),
        athleteNote: note || null,
        thumbnailDataUrl,
        angleSeriesJson,
      });
    } catch (err: any) {
      console.error(err);
      setPhase("error");
      setErrorMsg(err?.message || "Pose analysis failed. Try a different video.");
    }
  }, [file, exerciseName, reps, weight, note, submitMutation, toast]);

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center gap-2 mb-3">
        <Link href="/video-coach">
          <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="space-y-1 mb-5">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Predictive Coaching</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-page-title">
          AI <span className="text-blue-400">Form Audit</span>
        </h1>
      </div>

      <Card className="overflow-hidden mb-5 border-blue-500/30">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <VideoIcon className="h-4 w-4 text-blue-400" />
            <p className="text-xs font-bold text-blue-400">How It Works</p>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Upload a lift video. Aithos AI analyzes bar path, tempo, depth, and joint angles, generating
            a pre-report. Your coach reviews and approves it within minutes.
          </p>
        </CardContent>
      </Card>

      <Card className="mb-5">
        <CardContent className="p-4 space-y-4">
          <div>
            <Label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 block">Exercise</Label>
            <Select value={exerciseName} onValueChange={setExerciseName}>
              <SelectTrigger className="h-11 rounded-xl" data-testid="select-exercise">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {uniqueExercises.map(name => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
                {!uniqueExercises.includes(exerciseName) && (
                  <SelectItem value={exerciseName}>{exerciseName}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 block">Reps</Label>
              <Input
                type="number"
                inputMode="numeric"
                value={reps}
                onChange={e => setReps(e.target.value)}
                className="h-11 rounded-xl text-center font-bold"
                data-testid="input-reps"
              />
            </div>
            <div>
              <Label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 block">Weight (lb)</Label>
              <Input
                type="number"
                inputMode="decimal"
                value={weight}
                placeholder="—"
                onChange={e => setWeight(e.target.value)}
                className="h-11 rounded-xl text-center font-bold"
                data-testid="input-weight"
              />
            </div>
          </div>

          <div>
            <Label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 block">Note for coach (optional)</Label>
            <Textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              rows={2}
              placeholder="What do you want feedback on?"
              className="resize-none text-sm"
              data-testid="input-note"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="mb-5 overflow-hidden">
        <CardContent className="p-0">
          {previewUrl ? (
            <div className="relative bg-black aspect-video">
              <video
                ref={videoRef}
                src={previewUrl}
                controls
                playsInline
                muted
                className="w-full h-full object-contain"
                data-testid="video-preview"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full aspect-video flex flex-col items-center justify-center gap-2 bg-muted/30 hover:bg-muted/50 transition-colors"
              data-testid="button-pick-video"
            >
              <VideoIcon className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm font-semibold">Tap to pick or record a video</p>
              <p className="text-[10px] text-muted-foreground">MP4 / MOV · ≤ 80 MB · ≤ 60s recommended</p>
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="video/*"
            capture="environment"
            className="hidden"
            onChange={e => handleFile(e.target.files?.[0] ?? null)}
            data-testid="input-file"
          />
          {previewUrl && (
            <div className="p-3 border-t border-border/30 flex justify-between items-center">
              <p className="text-xs text-muted-foreground truncate max-w-[60%]">{file?.name}</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => fileRef.current?.click()}
                className="h-7 text-xs"
                data-testid="button-replace-video"
              >
                Replace
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {phase === "processing" && (
        <Card className="mb-5 border-primary/30">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <p className="text-sm font-bold">Extracting joint angles…</p>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} data-testid="progress-bar" />
            </div>
            <p className="text-[10px] text-muted-foreground mt-1.5">{progress}% · MediaPipe Pose tracking 33 body landmarks</p>
          </CardContent>
        </Card>
      )}

      {phase === "uploading" && (
        <Card className="mb-5 border-primary/30">
          <CardContent className="p-4 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <p className="text-sm font-bold">Sending to Aithos AI…</p>
          </CardContent>
        </Card>
      )}

      {phase === "done" && (
        <Card className="mb-5 border-emerald-500/40 bg-emerald-500/5">
          <CardContent className="p-4 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            <p className="text-sm font-bold text-emerald-400">Submitted! Redirecting…</p>
          </CardContent>
        </Card>
      )}

      {phase === "error" && errorMsg && (
        <Card className="mb-5 border-red-500/40 bg-red-500/5">
          <CardContent className="p-4 flex items-start gap-2">
            <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-red-400">Couldn't process</p>
              <p className="text-xs text-muted-foreground mt-1">{errorMsg}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Button
        className="w-full h-12 rounded-xl font-bold glow-primary"
        onClick={runAnalysis}
        disabled={!file || phase === "processing" || phase === "uploading"}
        data-testid="button-submit-audit"
      >
        {phase === "processing" || phase === "uploading" ? (
          <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Working…</>
        ) : (
          <><Sparkles className="mr-2 h-4 w-4" /> Analyze & Send to Coach</>
        )}
      </Button>

      <div className="mt-6 grid gap-2">
        {[
          { icon: VideoIcon, text: "Frame your full body, side angle works best" },
          { icon: Activity, text: "33-point pose tracking runs in your browser" },
          { icon: Eye, text: "Coach sees a structured pre-report seconds later" },
          { icon: Clock, text: "Final review delivered, usually within 5–10 min" },
        ].map((s, i) => (
          <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
            <s.icon className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" />
            <span>{s.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
