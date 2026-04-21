import { useMemo } from "react";
import { C } from "@/lib/volt";

export function CelebrateBurst({
  size = 140,
  color = C.volt,
  particles = 12,
  testId,
}: {
  size?: number;
  color?: string;
  particles?: number;
  testId?: string;
}) {
  const dots = useMemo(() => {
    return Array.from({ length: particles }).map((_, i) => {
      const angle = (i / particles) * Math.PI * 2 + (Math.random() * 0.4 - 0.2);
      const dist = size * 0.45 + Math.random() * size * 0.15;
      return {
        id: i,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist,
        delay: Math.random() * 0.12,
        sz: 3 + Math.round(Math.random() * 3),
      };
    });
  }, [particles, size]);

  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      style={{
        position: "absolute", inset: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div style={{ position: "relative", width: size, height: size }}>
        {dots.map(d => (
          <span
            key={d.id}
            style={{
              position: "absolute",
              top: "50%", left: "50%",
              width: d.sz, height: d.sz,
              background: color,
              borderRadius: "50%",
              animation: `volt-sparkle 0.85s ease-out ${d.delay}s both`,
              ["--dx" as any]: `${d.dx}px`,
              ["--dy" as any]: `${d.dy}px`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
