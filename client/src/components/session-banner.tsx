// Unified in-session status banner for the workout logger (and other live
// screens). One visual grammar for every alert — flat tinted fill, 1px seam
// border, 2px accent left edge, square corners — per the Aithos system.
// Colors are CSS-var-backed via the C token map so all skins retint them.
import { type CSSProperties, type ReactNode } from "react";
import { C, tint, Ic, type IconName } from "@/lib/volt";

export type SessionBannerTone = "info" | "success" | "warning" | "danger";

const TONE_COLOR: Record<SessionBannerTone, string> = {
  info: C.sapphire,
  success: C.emerald,
  warning: C.amber,
  danger: C.crimson,
};

interface SessionBannerProps {
  tone?: SessionBannerTone;
  /** Overrides the tone color (e.g. a pathway's brand color). */
  accent?: string;
  /** Rendered in the unified micro-label style. */
  title?: ReactNode;
  /** Body copy — 12px, secondary text color. */
  children?: ReactNode;
  /** Trailing action slot (button etc.), vertically centered. */
  action?: ReactNode;
  icon?: IconName;
  /** When set, the whole banner renders as a button. */
  onClick?: () => void;
  onDismiss?: () => void;
  testid: string;
  className?: string;
  style?: CSSProperties;
}

export function SessionBanner({
  tone = "info",
  accent,
  title,
  children,
  action,
  icon,
  onClick,
  onDismiss,
  testid,
  className,
  style,
}: SessionBannerProps) {
  const color = accent ?? TONE_COLOR[tone];

  const containerStyle: CSSProperties = {
    background: tint(color, 8),
    border: `1px solid ${tint(color, 30)}`,
    borderLeft: `2px solid ${color}`,
    padding: "10px 12px",
    display: "flex",
    alignItems: "center",
    gap: 10,
    // Callers pass margins via className (e.g. "mx-4"); width:100% plus a
    // margin pushed the banner 2×margin past the viewport (12–32px of
    // horizontal scroll on the workout screen). The block div fills its
    // container on its own; the button variant is wrapped instead.
    boxSizing: "border-box",
    maxWidth: "100%",
    textAlign: "left",
    lineHeight: 1.45,
    ...(onClick ? { cursor: "pointer" } : {}),
    ...style,
  };

  const body = (
    <>
      {icon && <Ic n={icon} sz={14} col={color} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && (
          <div
            style={{
              color,
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: 1.2,
              textTransform: "uppercase",
              fontFamily: "var(--font-sans)",
            }}
          >
            {title}
          </div>
        )}
        {children && (
          <div style={{ color: C.t2, fontSize: 12, marginTop: title ? 3 : 0 }}>
            {children}
          </div>
        )}
      </div>
      {action}
      {onDismiss && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Dismiss"
          data-testid={`${testid}-dismiss`}
          style={{
            background: "transparent",
            border: "none",
            cursor: "pointer",
            padding: 4,
            display: "flex",
            flexShrink: 0,
          }}
        >
          <Ic n="close" sz={12} col={C.t4} />
        </button>
      )}
    </>
  );

  if (onClick) {
    return (
      <div className={className}>
        <button onClick={onClick} data-testid={testid} style={{ ...containerStyle, width: "100%" }}>
          {body}
        </button>
      </div>
    );
  }
  return (
    <div data-testid={testid} className={className} style={containerStyle}>
      {body}
    </div>
  );
}
