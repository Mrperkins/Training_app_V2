import { type ReactNode } from "react";
import { C } from "@/lib/volt";
import iphoneMockupSrc from "@assets/iphone_mockup.png";

// Screen rectangle, measured from the source PNG (768 x 1408), as % of container.
// A small safety margin is baked in so the content rect sits cleanly inside the
// physical bezel curve. Content is wrapped in `overflow:hidden` with a matching
// border-radius so no corner can ever poke past the screen.
const SCREEN_INSET_L = 16.6;
const SCREEN_INSET_R = 17.6;
const SCREEN_INSET_T = 11.2;
const SCREEN_INSET_B = 8.6;

export function PhoneFrame({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div
      style={{
        width: "100%",
        maxWidth: 280,
        aspectRatio: "768 / 1408",
        position: "relative",
        filter: "drop-shadow(0 30px 40px rgba(0,0,0,0.45))",
      }}
      data-testid={`phone-frame-${(label ?? "screen").toLowerCase()}`}
    >
      {/* Layer 1: photorealistic iPhone chrome */}
      <img
        src={iphoneMockupSrc}
        alt=""
        draggable={false}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
          pointerEvents: "none",
          userSelect: "none",
          zIndex: 1,
        }}
      />
      {/* Layer 2: screen content, clipped to the rounded screen shape */}
      <div
        style={{
          position: "absolute",
          left:   `${SCREEN_INSET_L}%`,
          right:  `${SCREEN_INSET_R}%`,
          top:    `${SCREEN_INSET_T}%`,
          bottom: `${SCREEN_INSET_B}%`,
          borderRadius: "5.5%",
          overflow: "hidden",
          background: C.void,
          color: C.t1,
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Status bar gradient strip */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 22,
            zIndex: 5,
            background: "linear-gradient(to bottom, rgba(8,8,8,0.92) 50%, transparent)",
            pointerEvents: "none",
          }}
        />
        <div style={{ flex: 1, padding: 14, paddingTop: 26, overflow: "hidden" }}>{children}</div>
      </div>
      {/* Layer 3: dynamic island */}
      <div
        style={{
          position: "absolute",
          top: "3.2%",
          left: "50%",
          transform: "translateX(-50%)",
          width: "30%",
          maxWidth: 78,
          aspectRatio: "78 / 22",
          background: "#000",
          borderRadius: 999,
          zIndex: 40,
          boxShadow: "inset 0 0 0 0.5px rgba(35,35,38,0.9), 0 1px 1px rgba(0,0,0,0.6)",
        }}
      />
    </div>
  );
}
