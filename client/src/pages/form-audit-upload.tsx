/**
 * client/src/pages/form-audit-upload.tsx
 *
 * Page: Form Audit Upload. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { C } from "@/lib/volt";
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
import { RepTracker, computeAngles, detectOrientation, trackedSide, resolveExercise, type Lm, type SetSummary } from "@shared/form-engine";
import { createPoseLandmarker } from "@/lib/mediapipe";
import { FormResults, measuredFeedback, localDateKey, type FormFeedback } from "@/components/form-results";
import { friendlyError } from "@/lib/errors";

type Phase = "select" | "processing" | "uploading" | "reviewing" | "done" | "error";

// Sampling rate for uploaded clips. 2 fps (the old rate) missed the bottom
// of most reps; 6 fps catches reps down to ~1 s while staying quick.
const SAMPLE_FPS = 6;
const MAX_CLIP_SEC = 60;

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
  // Form Audit goes to the athlete's human coach; solo athletes get the
  // measured results plus an AI review instead.
  const { data: myCoach, isLoading: coachLoading } = useQuery<{ rel: unknown } | null>({ queryKey: ["/api/me/coach"] });
  const hasCoach = !!myCoach;
  const [summary, setSummary] = useState<SetSummary | null>(null);
  const [feedback, setFeedback] = useState<FormFeedback | null>(null);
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
        description: "Your coach will get a measured pre-report to review. You'll be notified when their review is ready.",
      });
      setTimeout(() => setLocation("/coach-feedback"), 1200);
    },
    onError: (e: Error) => {
      setPhase("error");
      setErrorMsg(friendlyError(e, "Failed to upload"));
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
    setSummary(null);
    setFeedback(null);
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
      const landmarker = await createPoseLandmarker({ runningMode: "VIDEO" });

      const video = videoRef.current;
      video.muted = true;
      video.playsInline = true;
      await new Promise<void>((resolve, reject) => {
        if (video.readyState >= 1) return resolve();
        video.onloadedmetadata = () => resolve();
        const unreadable = new Error("This browser can't read this video's format. Try recording again in the app, or export it as MP4 (H.264).");
        video.onerror = () => reject(unreadable);
        setTimeout(() => reject(unreadable), 15000);
      });

      const duration = Math.min(video.duration || 30, MAX_CLIP_SEC);
      const samples: FrameSample[] = [];
      const tracker = new RepTracker(exerciseName);
      const profile = resolveExercise(exerciseName);

      const scale = Math.min(1, 480 / (video.videoWidth || 640));
      const frameCanvas = document.createElement("canvas");
      frameCanvas.width = Math.round((video.videoWidth || 640) * scale);
      frameCanvas.height = Math.round((video.videoHeight || 480) * scale);
      const fctx = frameCanvas.getContext("2d");
      const grab = () => {
        if (!fctx) return null;
        fctx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);
        try { return frameCanvas.toDataURL("image/jpeg", 0.6); } catch { return null; }
      };
      let bottomFrame: string | null = null;
      const keyframes: { first: string | null; last: string | null } = { first: null, last: null };
      let midFrame: string | null = null;

      // A clip the browser can't decode (e.g. HEVC .mov outside Safari)
      // never fires "seeked" — fail clearly instead of hanging.
      const seekTo = (t: number) => new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          video.removeEventListener("seeked", onSeeked);
          reject(new Error("This browser can't read this video's format. Try recording again in the app, or export it as MP4 (H.264)."));
        }, 5000);
        const onSeeked = () => { clearTimeout(timer); video.removeEventListener("seeked", onSeeked); resolve(); };
        video.addEventListener("seeked", onSeeked);
        video.currentTime = t;
      });

      const totalSteps = Math.max(1, Math.floor(duration * SAMPLE_FPS));
      for (let i = 0; i <= totalSteps; i++) {
        const t = Math.min(i / SAMPLE_FPS, duration - 0.05);
        await seekTo(t);
        const tMs = Math.round(t * 1000) + i; // strictly increasing for VIDEO mode
        const result = landmarker.detectForVideo(video, tMs);
        const lm = result.landmarks?.[0] as Lm[] | undefined;
        const world = (result.worldLandmarks?.[0] as Lm[] | undefined) ?? null;
        if (lm && lm.length >= 33) {
          const r = tracker.push(lm, tMs, world);
          if (r.newBottom) bottomFrame = grab();
          if (r.rep) {
            if (r.rep.index === 1) keyframes.first = bottomFrame;
            else keyframes.last = bottomFrame;
          }
          // Per-frame angles kept for the coach's squat leverage analysis.
          const orientation = detectOrientation(lm);
          const a = computeAngles(lm, world);
          const { angles: side } = trackedSide(a, lm, profile, orientation);
          const tibia = Math.max(vertAngle(lm[25], lm[27]), vertAngle(lm[26], lm[28]));
          samples.push({
            t: +t.toFixed(2),
            kneeMin: Math.round(side.knee), hipMin: Math.round(side.hip), elbowMin: Math.round(side.elbow),
            torso: Math.round(a.torsoLean), tibia,
          });
        } else {
          tracker.push([], tMs);
        }
        if (i === Math.floor(totalSteps / 2)) midFrame = grab();
        setProgress(Math.round((i / totalSteps) * 100));
      }
      landmarker.close?.();

      const s = tracker.summary();
      setSummary(s);
      setFeedback(measuredFeedback(s, "", "video"));
      const kf = [keyframes.first, keyframes.last].filter((x): x is string => !!x);
      const kneeVals = samples.map((f) => f.kneeMin).filter((x): x is number => x != null);
      const hipVals = samples.map((f) => f.hipMin).filter((x): x is number => x != null);
      const repSec = s.avgEccentricMs != null && s.avgConcentricMs != null ? (s.avgEccentricMs + s.avgConcentricMs) / 1000 : null;

      const angleSeriesJson = {
        durationSec: +duration.toFixed(2),
        sampleFps: SAMPLE_FPS,
        frames: samples,
        summary: {
          minKnee: kneeVals.length ? Math.min(...kneeVals) : null,
          minHip: hipVals.length ? Math.min(...hipVals) : null,
          repsDetected: s.reps,
          cadenceSec: repSec != null ? +repSec.toFixed(2) : null,
          engine: s,
        },
      };

      if (hasCoach) {
        setPhase("uploading");
        submitMutation.mutate({
          exerciseName,
          reps: reps ? parseInt(reps) : (s.reps || null),
          weightLb: weight ? parseFloat(weight) : null,
          videoDurationSec: +duration.toFixed(2),
          athleteNote: note || null,
          thumbnailDataUrl: kf[0] ?? midFrame,
          angleSeriesJson,
        });
        return;
      }

      // Solo athlete: measured results now, AI commentary when there are reps to review.
      if (s.reps === 0 || kf.length === 0) { setPhase("done"); return; }
      setPhase("reviewing");
      try {
        const res = await apiRequest("POST", "/api/video-coach/analyze", { exercise: exerciseName, reps: s.reps, metrics: s, keyframes: kf, localDate: localDateKey() });
        setFeedback(await res.json());
        queryClient.invalidateQueries({ queryKey: ["/api/video-coach/usage"] });
      } catch (e: any) {
        const limit = String(e?.message || "").includes("dailyLimitReached");
        setFeedback(measuredFeedback(s, limit
          ? "You've used today's coach reviews, so this is what the video measured."
          : "Coach commentary is unavailable right now, so this is what the video measured.", "video"));
      }
      setPhase("done");
    } catch (err: any) {
      console.error(err);
      setPhase("error");
      setErrorMsg(friendlyError(err, "Pose analysis failed. Try a different video."));
    }
  }, [file, exerciseName, reps, weight, note, submitMutation, toast, hasCoach]);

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
          AI <span style={{ color: C.volt }}>Form Audit</span>
        </h1>
      </div>

      <Card className="overflow-hidden mb-5 border-blue-500/30">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <VideoIcon className="h-4 w-4 text-blue-400" />
            <p className="text-xs font-bold text-blue-400">How It Works</p>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed" data-testid="text-how-it-works">
            {hasCoach
              ? "Upload a lift video. Pose tracking counts your reps and measures depth, tempo and joint angles in your browser, then Aithos drafts a report for your coach to review and send back."
              : "Upload a lift video. Pose tracking counts your reps and measures depth, tempo and joint angles in your browser, then your Aithos coach reviews the measurements and the bottom of your reps."}
          </p>
        </CardContent>
      </Card>

      <Card className="mb-5">
        <CardContent className="p-4 space-y-4">
          <div>
            <Label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 block">Exercise</Label>
            <Select value={exerciseName} onValueChange={setExerciseName}>
              <SelectTrigger aria-label="Exercise" className="h-11 rounded-xl" data-testid="select-exercise">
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
                aria-label="Reps" data-testid="input-reps"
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

          {hasCoach && <div>
            <Label className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1.5 block">Note for coach (optional)</Label>
            <Textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              rows={2}
              placeholder="What do you want feedback on?"
              className="resize-none text-sm"
              data-testid="input-note"
            />
          </div>}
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
              <p className="text-sm font-bold">Tracking your reps…</p>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} data-testid="progress-bar" />
            </div>
            <p className="text-[10px] text-muted-foreground mt-1.5">{progress}% · runs on this device</p>
          </CardContent>
        </Card>
      )}

      {summary && feedback && !hasCoach && (
        <div className="mb-5">
          <FormResults feedback={feedback} summary={summary} reviewing={phase === "reviewing"} source="video" />
        </div>
      )}

      {phase === "uploading" && (
        <Card className="mb-5 border-primary/30">
          <CardContent className="p-4 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <p className="text-sm font-bold">Sending to your coach…</p>
          </CardContent>
        </Card>
      )}

      {phase === "done" && hasCoach && (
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
        disabled={!file || coachLoading || phase === "processing" || phase === "uploading" || phase === "reviewing"}
        data-testid="button-submit-audit"
      >
        {phase === "processing" || phase === "uploading" || phase === "reviewing" ? (
          <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Working…</>
        ) : hasCoach ? (
          <><Sparkles className="mr-2 h-4 w-4" /> Analyze & Send to Coach</>
        ) : (
          <><Sparkles className="mr-2 h-4 w-4" /> {phase === "done" ? "Analyze again" : "Analyze video"}</>
        )}
      </Button>

      <div className="mt-6 grid gap-2">
        {[
          { icon: VideoIcon, text: "Film from the side for squats, hinges and rows; from the front for presses and raises. Keep the whole body in frame." },
          { icon: Activity, text: "Pose tracking runs on your device — only the measurements and a couple of still frames are sent, never the video" },
          ...(hasCoach
            ? [
                { icon: Eye, text: "Your coach gets a measured pre-report to review" },
                { icon: Clock, text: "You're notified when their review is ready" },
              ]
            : [{ icon: Eye, text: "Reviews count toward your daily form checks; measured results never do" }]),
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
