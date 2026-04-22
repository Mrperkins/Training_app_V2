import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { C, tint } from "@/lib/volt";
import { PhoneFrame } from "./PhoneFrame";
import { PHONE_SCREENS } from "./PhoneScreens";

export function PhoneCarousel() {
  const [idx, setIdx] = useState(0);
  const total = PHONE_SCREENS.length;
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  const go = (n: number) => setIdx(((n % total) + total) % total);
  const prev = () => go(idx - 1);
  const next = () => go(idx + 1);

  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % total), 4500);
    return () => clearInterval(t);
  }, [total]);

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchEndX.current = null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };
  const onTouchEnd = () => {
    if (touchStartX.current == null || touchEndX.current == null) return;
    const dx = touchEndX.current - touchStartX.current;
    if (Math.abs(dx) > 40) (dx < 0 ? next : prev)();
    touchStartX.current = null;
    touchEndX.current = null;
  };

  const Active = PHONE_SCREENS[idx].Component;
  const label = PHONE_SCREENS[idx].label;

  return (
    <div
      style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}
      data-testid="phone-carousel"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <div style={{ position: "relative", width: "100%", display: "flex", justifyContent: "center", alignItems: "center" }}>
        <button
          onClick={prev}
          aria-label="Previous screen"
          data-testid="button-carousel-prev"
          className="hover-elevate active-elevate-2"
          style={{
            position: "absolute",
            left: 0,
            top: "50%",
            transform: "translateY(-50%)",
            background: tint(C.ink2, 70),
            border: `1px solid ${C.seam}`,
            color: C.t2,
            width: 36,
            height: 36,
            borderRadius: 999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            zIndex: 2,
          }}
        >
          <ChevronLeft style={{ width: 18, height: 18 }} />
        </button>
        <PhoneFrame label={label}>
          <Active />
        </PhoneFrame>
        <button
          onClick={next}
          aria-label="Next screen"
          data-testid="button-carousel-next"
          className="hover-elevate active-elevate-2"
          style={{
            position: "absolute",
            right: 0,
            top: "50%",
            transform: "translateY(-50%)",
            background: tint(C.ink2, 70),
            border: `1px solid ${C.seam}`,
            color: C.t2,
            width: 36,
            height: 36,
            borderRadius: 999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            zIndex: 2,
          }}
        >
          <ChevronRight style={{ width: 18, height: 18 }} />
        </button>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {PHONE_SCREENS.map((s, i) => (
          <button
            key={s.key}
            onClick={() => go(i)}
            data-testid={`dot-screen-${s.key}`}
            aria-label={`Show ${s.label} screen`}
            style={{
              width: i === idx ? 22 : 8,
              height: 8,
              borderRadius: 4,
              background: i === idx ? C.volt : C.seam,
              border: "none",
              padding: 0,
              cursor: "pointer",
              transition: "all 200ms ease",
            }}
          />
        ))}
      </div>
      <div style={{ fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", color: C.t4, fontWeight: 700 }}>
        {label}
      </div>
    </div>
  );
}
