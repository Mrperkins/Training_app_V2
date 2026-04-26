import { type ReactNode } from "react";
import { C } from "@/lib/volt";

export function PhoneFrame({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div
      style={{
        width: "100%",
        maxWidth: 280,
        aspectRatio: "9 / 19",
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 36,
        padding: 8,
        boxShadow: "0 30px 60px rgba(0,0,0,0.45), 0 1px 0 rgba(255,255,255,0.04) inset",
        position: "relative",
        overflow: "hidden",
      }}
      data-testid={`phone-frame-${(label ?? "screen").toLowerCase()}`}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          background: C.void,
          borderRadius: 28,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            position: "relative",
            height: 22,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            paddingBottom: 4,
          }}
        >
          <div style={{ width: 80, height: 16, background: C.ink, borderRadius: 12 }} />
        </div>
        <div style={{ flex: 1, padding: 14, overflow: "hidden", color: C.t1 }}>{children}</div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 28,
            pointerEvents: "none",
            zIndex: 50,
            boxShadow: "inset 0 0 0 2px #000, inset 0 0 0 3px rgba(60,60,62,0.9), inset 0 0 0 4px rgba(255,255,255,0.06), inset 0 4px 14px rgba(0,0,0,0.95), inset 0 -3px 10px rgba(0,0,0,0.8), inset 0 0 36px rgba(0,0,0,0.85)",
          }}
        />
      </div>
    </div>
  );
}
