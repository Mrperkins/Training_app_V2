/**
 * client/src/components/barcode-scanner.tsx
 *
 * Modal component for scanning food barcodes via camera or manual UPC entry.
 * Uses BarcodeDetector API when available; falls back to manual input.
 * Queries Open Food Facts for nutrition data once a barcode is detected.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { Camera, X, Search, Check } from "lucide-react";
import { friendlyError } from "@/lib/errors";

// ── Types ────────────────────────────────────────────────────────────────────

interface FoodData {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servingSize: string;
  /** Per-100g micronutrients (keyed by MicronutrientKey), when available. */
  micros?: Record<string, number>;
}

export interface BarcodeScannerModalProps {
  onFoodSelected: (food: FoodData) => void;
  onClose: () => void;
}

type ScanState = "idle" | "scanning" | "found" | "error";

// ── Helpers ──────────────────────────────────────────────────────────────────

const isBarcodeDetectorSupported = (): boolean =>
  typeof window !== "undefined" && "BarcodeDetector" in window;

async function fetchFoodByBarcode(barcode: string): Promise<FoodData> {
  // Server-cached lookup (Open Food Facts behind the scenes) — gives caching,
  // a fallback path, and normalized per-100g macros + micronutrients without
  // the client touching an external API directly.
  const res = await fetch(`/api/foods/barcode/${encodeURIComponent(barcode)}`, { credentials: "include" });
  if (res.status === 404) throw new Error("Product not found in the food database.");
  if (!res.ok) throw new Error(`Food lookup returned ${res.status}`);
  const food = await res.json();
  const p = food.per100g ?? {};
  return {
    name: (food.name as string)?.trim() || "Unknown Product",
    calories: Math.round(p.calories ?? 0),
    protein: Math.round((p.proteinG ?? 0) * 10) / 10,
    carbs: Math.round((p.carbsG ?? 0) * 10) / 10,
    fat: Math.round((p.fatG ?? 0) * 10) / 10,
    servingSize: food.servingG ? `${food.servingG}g` : "100g",
    micros: food.microsPer100g ?? undefined,
  };
}

// ── Macro chip ───────────────────────────────────────────────────────────────

function MacroChip({
  label,
  value,
  unit,
  color,
}: {
  label: string;
  value: number;
  unit: string;
  color: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 2,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 28%, transparent)`,
        borderRadius: 8,
        padding: "8px 10px",
        minWidth: 60,
      }}
    >
      <span style={{ fontSize: 18, fontWeight: 700, color, fontFamily: "var(--font-display)", lineHeight: 1 }}>
        {value}
      </span>
      <span style={{ fontSize: 9, color, opacity: 0.75, letterSpacing: 1, textTransform: "uppercase", fontWeight: 600 }}>
        {unit}
      </span>
      <span style={{ fontSize: 9, color: "#9ca3af", letterSpacing: 0.5 }}>{label}</span>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function BarcodeScannerModal({ onFoodSelected, onClose }: BarcodeScannerModalProps) {
  const [state, setState] = useState<ScanState>("idle");
  const [manualUpc, setManualUpc] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [foundFood, setFoundFood] = useState<FoodData | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectedBarcode, setDetectedBarcode] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<any>(null);
  const scanningRef = useRef(false);

  // ── Camera / BarcodeDetector lifecycle ───────────────────────────────────

  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const processBarcode = useCallback(
    async (barcode: string) => {
      if (!scanningRef.current) return;
      stopCamera();
      setDetectedBarcode(barcode);
      setState("scanning");
      try {
        const food = await fetchFoodByBarcode(barcode);
        setFoundFood(food);
        setState("found");
      } catch (e: any) {
        setErrorMsg(friendlyError(e, "Failed to look up product."));
        setState("error");
      }
    },
    [stopCamera],
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setDetectedBarcode(null);
    setErrorMsg("");
    setState("scanning");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // Set up BarcodeDetector polling if supported
      if (isBarcodeDetectorSupported() && !detectorRef.current) {
        try {
          detectorRef.current = new (window as any).BarcodeDetector({
            formats: ["ean_13", "upc_a", "upc_e"],
          });
        } catch {
          detectorRef.current = null;
        }
      }

      if (!detectorRef.current) {
        // No BarcodeDetector — camera preview shown, user can use manual input
        return;
      }

      scanningRef.current = true;

      const detect = async () => {
        if (!scanningRef.current || !videoRef.current) return;
        if (
          videoRef.current.readyState < videoRef.current.HAVE_ENOUGH_DATA ||
          videoRef.current.videoWidth === 0
        ) {
          rafRef.current = requestAnimationFrame(detect);
          return;
        }

        try {
          const barcodes = await detectorRef.current.detect(videoRef.current);
          if (barcodes.length > 0) {
            const rawValue: string = barcodes[0].rawValue;
            if (rawValue) {
              await processBarcode(rawValue);
              return;
            }
          }
        } catch {
          // Ignore transient detection errors and keep scanning
        }

        if (scanningRef.current) {
          rafRef.current = requestAnimationFrame(detect);
        }
      };

      rafRef.current = requestAnimationFrame(detect);
    } catch (err: any) {
      stopCamera();
      const msg =
        err.name === "NotAllowedError"
          ? "Camera access denied. Please allow camera permission and try again."
          : err.name === "NotFoundError"
          ? "No camera found on this device."
          : `Camera error: ${err.message}`;
      setCameraError(msg);
      setState("idle");
    }
  }, [processBarcode, stopCamera]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // ── Manual UPC lookup ─────────────────────────────────────────────────────

  const handleManualLookup = async () => {
    const upc = manualUpc.trim().replace(/\D/g, "");
    if (!upc) return;
    stopCamera();
    setDetectedBarcode(upc);
    setState("scanning");
    try {
      const food = await fetchFoodByBarcode(upc);
      setFoundFood(food);
      setState("found");
    } catch (e: any) {
      setErrorMsg(friendlyError(e, "Failed to look up product."));
      setState("error");
    }
  };

  const handleReset = () => {
    stopCamera();
    setState("idle");
    setFoundFood(null);
    setErrorMsg("");
    setDetectedBarcode(null);
    setManualUpc("");
    setCameraError(null);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(0,0,0,0.85)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      data-testid="barcode-scanner-modal"
    >
      <div
        style={{
          background: "#1a1a1a",
          border: "1px solid #2d2d2d",
          borderRadius: 16,
          width: "100%",
          maxWidth: 400,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 16px",
            borderBottom: "1px solid #2d2d2d",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Camera className="h-5 w-5" style={{ color: "#c8ff00" }} />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 17,
                letterSpacing: "0.07em",
                color: "#c8ff00",
              }}
            >
              SCAN BARCODE
            </span>
          </div>
          <button aria-label="Close scanner"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "#6b7280",
              cursor: "pointer",
              padding: 4,
              display: "flex",
              alignItems: "center",
            }}
            data-testid="button-close-scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>

          {/* IDLE — open camera button */}
          {state === "idle" && !foundFood && (
            <div style={{ textAlign: "center" }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: "color-mix(in srgb, var(--volt) 10%, transparent)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "8px auto 12px",
                }}
              >
                <Camera className="h-7 w-7" style={{ color: "#c8ff00" }} />
              </div>
              <p style={{ color: "#9ca3af", fontSize: 13, marginBottom: 16 }}>
                {isBarcodeDetectorSupported()
                  ? "Point your camera at a food product barcode to scan automatically."
                  : "Your browser doesn't support auto-scanning. Open camera for preview, or enter the barcode manually below."}
              </p>
              {cameraError && (
                <div
                  style={{
                    background: "rgba(239,68,68,0.1)",
                    border: "1px solid rgba(239,68,68,0.3)",
                    borderRadius: 8,
                    padding: "8px 12px",
                    color: "#ef4444",
                    fontSize: 12,
                    marginBottom: 12,
                    textAlign: "left",
                  }}
                  data-testid="text-camera-error"
                >
                  {cameraError}
                </div>
              )}
              <button
                onClick={startCamera}
                style={{
                  background: "#c8ff00",
                  color: "#111",
                  border: "none",
                  borderRadius: 8,
                  padding: "11px 20px",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 14,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  margin: "0 auto",
                }}
                data-testid="button-open-camera"
              >
                <Camera className="h-4 w-4" />
                Open Camera
              </button>
            </div>
          )}

          {/* SCANNING — video preview */}
          {state === "scanning" && !foundFood && (
            <div>
              <div
                style={{
                  position: "relative",
                  borderRadius: 10,
                  overflow: "hidden",
                  background: "#000",
                  aspectRatio: "16/9",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                data-testid="camera-preview"
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                {/* Scan reticle overlay */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    pointerEvents: "none",
                  }}
                >
                  <div
                    style={{
                      width: "70%",
                      height: 80,
                      border: "2px solid color-mix(in srgb, var(--volt) 70%, transparent)",
                      borderRadius: 8,
                      boxShadow: "0 0 0 2000px rgba(0,0,0,0.35)",
                    }}
                  />
                </div>
              </div>

              {detectedBarcode == null && (
                <p
                  style={{
                    textAlign: "center",
                    fontSize: 12,
                    color: "#9ca3af",
                    marginTop: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                  data-testid="text-scanning-status"
                >
                  {isBarcodeDetectorSupported()
                    ? "Scanning… align barcode within the frame"
                    : "Camera active — enter barcode manually below"}
                </p>
              )}

              {detectedBarcode != null && (
                <div
                  style={{
                    textAlign: "center",
                    color: "#c8ff00",
                    fontSize: 12,
                    marginTop: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                  data-testid="text-barcode-detected"
                >
                  <Search className="h-3.5 w-3.5" />
                  Barcode {detectedBarcode} detected — looking up product…
                </div>
              )}

              <button
                onClick={handleReset}
                style={{
                  background: "transparent",
                  border: "1px solid #2d2d2d",
                  color: "#6b7280",
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontSize: 12,
                  cursor: "pointer",
                  width: "100%",
                  marginTop: 8,
                  fontFamily: "var(--font-sans)",
                }}
                data-testid="button-cancel-scan"
              >
                Cancel
              </button>
            </div>
          )}

          {/* FOUND — food result */}
          {state === "found" && foundFood && (
            <div data-testid="panel-found-food">
              <div
                style={{
                  background: "color-mix(in srgb, var(--volt) 6%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--volt) 20%, transparent)",
                  borderRadius: 10,
                  padding: "12px 14px",
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 17,
                    color: "#f3f4f6",
                    marginBottom: 2,
                  }}
                  data-testid="text-food-name"
                >
                  {foundFood.name}
                </div>
                {detectedBarcode && (
                  <div style={{ color: "#6b7280", fontSize: 10, marginBottom: 10 }}>
                    Barcode: {detectedBarcode} · per {foundFood.servingSize}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <MacroChip
                    label="Calories"
                    value={foundFood.calories}
                    unit="kcal"
                    color="#c8ff00"
                  />
                  <MacroChip
                    label="Protein"
                    value={foundFood.protein}
                    unit="g"
                    color="#34d399"
                  />
                  <MacroChip
                    label="Carbs"
                    value={foundFood.carbs}
                    unit="g"
                    color="#60a5fa"
                  />
                  <MacroChip
                    label="Fat"
                    value={foundFood.fat}
                    unit="g"
                    color="#fb923c"
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={handleReset}
                  style={{
                    flex: 1,
                    background: "transparent",
                    border: "1px solid #2d2d2d",
                    color: "#9ca3af",
                    borderRadius: 8,
                    padding: "10px 14px",
                    fontSize: 13,
                    cursor: "pointer",
                    fontFamily: "var(--font-sans)",
                  }}
                  data-testid="button-scan-again"
                >
                  Scan Again
                </button>
                <button
                  onClick={() => {
                    onFoodSelected(foundFood);
                    onClose();
                  }}
                  style={{
                    flex: 2,
                    background: "#c8ff00",
                    color: "#111",
                    border: "none",
                    borderRadius: 8,
                    padding: "10px 14px",
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 14,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                  }}
                  data-testid="button-add-food"
                >
                  <Check className="h-4 w-4" />
                  Add to Log
                </button>
              </div>
            </div>
          )}

          {/* ERROR */}
          {state === "error" && (
            <div data-testid="panel-scan-error">
              <div
                style={{
                  background: "rgba(239,68,68,0.08)",
                  border: "1px solid rgba(239,68,68,0.25)",
                  borderRadius: 10,
                  padding: "14px 16px",
                  marginBottom: 12,
                  textAlign: "center",
                }}
              >
                <div style={{ color: "#ef4444", fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
                  Product Not Found
                </div>
                <p style={{ color: "#9ca3af", fontSize: 12 }} data-testid="text-error-msg">
                  {errorMsg}
                </p>
                {detectedBarcode && (
                  <p style={{ color: "#6b7280", fontSize: 11, marginTop: 4 }}>
                    Barcode: {detectedBarcode}
                  </p>
                )}
              </div>
              <button
                onClick={handleReset}
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "1px solid #2d2d2d",
                  color: "#9ca3af",
                  borderRadius: 8,
                  padding: "10px",
                  fontSize: 13,
                  cursor: "pointer",
                  fontFamily: "var(--font-sans)",
                }}
                data-testid="button-try-again"
              >
                Try Again
              </button>
            </div>
          )}

          {/* Manual UPC input — always visible except on found/error states with a result */}
          {(state === "idle" || state === "scanning") && (
            <div
              style={{
                borderTop: "1px solid #2d2d2d",
                paddingTop: 12,
              }}
              data-testid="panel-manual-input"
            >
              <div style={{ fontSize: 10, color: "#6b7280", letterSpacing: 1.5, textTransform: "uppercase", fontWeight: 600, marginBottom: 6 }}>
                Manual Entry
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Enter UPC / EAN barcode..."
                  value={manualUpc}
                  onChange={(e) => setManualUpc(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={(e) => e.key === "Enter" && manualUpc.trim().length >= 8 && handleManualLookup()}
                  style={{
                    flex: 1,
                    background: "#111",
                    border: "1px solid #2d2d2d",
                    borderRadius: 8,
                    padding: "9px 12px",
                    fontSize: 13,
                    color: "#f3f4f6",
                    outline: "none",
                    fontFamily: "var(--font-sans)",
                  }}
                  data-testid="input-manual-upc"
                />
                <button
                  onClick={handleManualLookup}
                  disabled={manualUpc.trim().length < 8}
                  style={{
                    background: manualUpc.trim().length >= 8 ? "#c8ff00" : "#2d2d2d",
                    color: manualUpc.trim().length >= 8 ? "#111" : "#4b5563",
                    border: "none",
                    borderRadius: 8,
                    padding: "9px 14px",
                    cursor: manualUpc.trim().length >= 8 ? "pointer" : "not-allowed",
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 700,
                    fontFamily: "var(--font-sans)",
                    transition: "background 0.15s",
                  }}
                  data-testid="button-manual-lookup"
                >
                  <Search className="h-4 w-4" />
                  Look Up
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
