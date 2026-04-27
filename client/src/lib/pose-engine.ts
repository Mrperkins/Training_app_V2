// Reusable MediaPipe pose engine. Lazy-loads @mediapipe/tasks-vision so the
// hub can render without a 4 MB import on first paint. Mirrors the
// configuration used in video-coach.tsx (Pose Landmarker Lite, GPU→CPU
// fallback) so any pose-driven screen behaves consistently.

import { useCallback, useEffect, useRef, useState } from "react";

export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type Landmarks33 = Landmark[];

const POSE_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: Landmarks33,
  width: number,
  height: number,
  opts?: { stroke?: string; dot?: string; lineWidth?: number; minVisibility?: number },
) {
  const stroke = opts?.stroke ?? "hsl(48, 96%, 50%)";
  const dot = opts?.dot ?? "hsl(48, 96%, 60%)";
  const lineWidth = opts?.lineWidth ?? 3;
  const min = opts?.minVisibility ?? 0.5;

  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";

  for (const [i, j] of POSE_CONNECTIONS) {
    const a = landmarks[i], b = landmarks[j];
    if (a && b && (a.visibility ?? 1) > min && (b.visibility ?? 1) > min) {
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }
  }
  ctx.fillStyle = dot;
  for (const lm of landmarks) {
    if ((lm.visibility ?? 1) > min) {
      ctx.beginPath();
      ctx.arc(lm.x * width, lm.y * height, 5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

// Standard 2D angle ABC in degrees, where B is the vertex.
export function angleDeg(a: Landmark, b: Landmark, c: Landmark): number {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (mag === 0) return 0;
  const cos = Math.min(1, Math.max(-1, dot / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

// Hook is intentionally small: caller owns the <video>/<canvas> elements,
// the loop, and any per-frame interpretation. The hook just gives them a
// pose model + camera lifecycle.
export function usePoseEngine() {
  const landmarkerRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // unmounted flag flips on cleanup so an in-flight init() can dispose the
  // landmarker it created instead of leaking a WebGL context for a dead view.
  const unmountedRef = useRef(false);

  const init = useCallback(async () => {
    if (landmarkerRef.current) return;
    setLoading(true);
    try {
      const { PoseLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm",
      );
      const modelAssetPath =
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
      let landmarker;
      try {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: "CPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      if (unmountedRef.current) {
        // Component already torn down — release the model right away so we
        // don't keep a WebGL/CPU runtime alive in the background.
        try { landmarker.close?.(); } catch { /* noop */ }
        return;
      }
      landmarkerRef.current = landmarker;
      setReady(true);
    } catch (err: any) {
      if (!unmountedRef.current) setError(err?.message || "Pose model failed to load");
    } finally {
      if (!unmountedRef.current) setLoading(false);
    }
  }, []);

  const startCamera = useCallback(async (video: HTMLVideoElement) => {
    setError(null);
    if (!navigator?.mediaDevices?.getUserMedia) {
      setError("Camera not available in this browser");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      (video as any).webkitPlaysInline = true;
      await video.play();
      setActive(true);
      if (!landmarkerRef.current) await init();
      return true;
    } catch (err: any) {
      setError(err?.message || "Could not open camera");
      return false;
    }
  }, [init]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setActive(false);
  }, []);

  // Caller invokes this every animation frame with their <video> element.
  // Returns the first detected pose's landmarks, or null.
  const detect = useCallback((video: HTMLVideoElement, t: number): Landmarks33 | null => {
    const lm = landmarkerRef.current;
    if (!lm || video.readyState < 2) return null;
    try {
      const r = lm.detectForVideo(video, t);
      if (r?.landmarks?.[0] && Array.isArray(r.landmarks[0])) {
        return r.landmarks[0] as Landmarks33;
      }
    } catch {
      /* swallow per-frame errors */
    }
    return null;
  }, []);

  useEffect(() => () => {
    unmountedRef.current = true;
    stopCamera();
    try { landmarkerRef.current?.close?.(); } catch { /* ignore */ }
    landmarkerRef.current = null;
  }, [stopCamera]);

  return { ready, loading, active, error, init, startCamera, stopCamera, detect };
}
