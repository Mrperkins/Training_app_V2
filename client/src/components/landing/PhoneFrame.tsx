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
            height: 28,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            paddingBottom: 4,
          }}
        >
          <div
            style={{
              position: "relative",
              width: 88,
              height: 22,
              background: "#000",
              borderRadius: 11,
              boxShadow:
                "inset 0 0 0 0.5px rgba(35,35,38,0.9), inset 0 1px 1.5px rgba(255,255,255,0.04), 0 1px 1px rgba(0,0,0,0.6)",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: "50%",
                right: 9,
                transform: "translateY(-50%)",
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: "radial-gradient(circle at 35% 30%, #1a1a1d 0%, #050506 70%)",
                boxShadow: "inset 0 0 0 0.5px rgba(255,255,255,0.04)",
              }}
            />
          </div>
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
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "34%",
            borderRadius: "28px 28px 50% 50%",
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.055) 0%, rgba(255,255,255,0.018) 38%, transparent 100%)",
            pointerEvents: "none",
            zIndex: 51,
            mixBlendMode: "screen",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 36,
            borderRadius: "0 0 28px 28px",
            background: "linear-gradient(0deg, rgba(255,255,255,0.04) 0%, transparent 100%)",
            pointerEvents: "none",
            zIndex: 51,
            mixBlendMode: "screen",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 14,
            left: "12%",
            width: "28%",
            height: 2,
            borderRadius: 2,
            background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)",
            pointerEvents: "none",
            zIndex: 52,
            filter: "blur(0.5px)",
          }}
        />
      </div>
    </div>
  );
}
