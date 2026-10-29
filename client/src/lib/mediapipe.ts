// One MediaPipe PoseLandmarker loader for every camera feature (Video Coach,
// Form Audit, assessments).
//
// The WebAssembly runtime is bundled from the installed
// @mediapipe/tasks-vision package, so it always matches the JS API version
// and doesn't depend on a third-party CDN serving "@latest". The model file
// defaults to Google's versioned URL and can be self-hosted by setting
// VITE_POSE_MODEL_URL (e.g. "/models/pose_landmarker_lite.task").
import wasmLoaderUrl from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url";
import wasmBinaryUrl from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url";
import noSimdLoaderUrl from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url";
import noSimdBinaryUrl from "../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url";

export const POSE_MODEL_URL: string =
  (import.meta.env.VITE_POSE_MODEL_URL as string | undefined) ||
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export type RunningMode = "VIDEO" | "IMAGE";

async function supportsSimd(): Promise<boolean> {
  // Smallest module using a v128 instruction; the same probe MediaPipe uses.
  const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  try { return WebAssembly.validate(bytes); } catch { return false; }
}

/**
 * Create a PoseLandmarker. Tries the GPU delegate first and falls back to CPU
 * (some Android/iOS WebViews expose WebGL but fail delegate creation).
 */
export async function createPoseLandmarker(opts: { runningMode?: RunningMode; minConfidence?: number } = {}) {
  const { PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const simd = await supportsSimd();
  const fileset = simd
    ? { wasmLoaderPath: wasmLoaderUrl, wasmBinaryPath: wasmBinaryUrl }
    : { wasmLoaderPath: noSimdLoaderUrl, wasmBinaryPath: noSimdBinaryUrl };
  const make = (delegate: "GPU" | "CPU") => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
    runningMode: opts.runningMode ?? "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: opts.minConfidence ?? 0.5,
    minPosePresenceConfidence: opts.minConfidence ?? 0.5,
    minTrackingConfidence: opts.minConfidence ?? 0.5,
  });
  try {
    return await make("GPU");
  } catch {
    return await make("CPU");
  }
}
