import { useCallback, useEffect, useRef, useState } from "react";
import type { PoseLandmarker as PoseLandmarkerT } from "@mediapipe/tasks-vision";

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

export function angleDeg(a: Landmark, b: Landmark, c: Landmark): number {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (mag === 0) return 0;
  const cos = Math.min(1, Math.max(-1, dot / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function usePoseEngine() {
  const landmarkerRef = useRef<PoseLandmarkerT | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const unmountedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      let landmarker: PoseLandmarkerT;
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
        landmarker.close();
        return;
      }
      landmarkerRef.current = landmarker;
      setReady(true);
    } catch (err) {
      if (!unmountedRef.current) {
        const message = err instanceof Error ? err.message : "Pose model failed to load";
        setError(message);
      }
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
      (video as HTMLVideoElement & { webkitPlaysInline?: boolean }).webkitPlaysInline = true;
      await video.play();
      setActive(true);
      if (!landmarkerRef.current) await init();
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not open camera";
      setError(message);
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

  const detect = useCallback((video: HTMLVideoElement, t: number): Landmarks33 | null => {
    const lm = landmarkerRef.current;
    if (!lm || video.readyState < 2) return null;
    try {
      const r = lm.detectForVideo(video, t);
      const first = r?.landmarks?.[0];
      if (first && Array.isArray(first)) {
        return first as Landmarks33;
      }
    } catch {
      return null;
    }
    return null;
  }, []);

  useEffect(() => () => {
    unmountedRef.current = true;
    stopCamera();
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
  }, [stopCamera]);

  return { ready, loading, active, error, init, startCamera, stopCamera, detect };
}
