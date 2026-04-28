import { type CSSProperties } from "react";
import { C, Ic, type IconName } from "@/lib/volt";

// Reusable empty-state card shown when a filter (or initial fetch) yields zero
// results across coach surfaces — roster, triage, inbox, command-center alert
// groups. Keeps the visual rhythm consistent so a filtered list reads as
// "nothing here yet" instead of "the page is broken".
export interface CoachEmptyStateProps {
  icon?: IconName;
  iconColor?: string;
  title: string;
  description?: string;
  cta?: {
    label: string;
    onClick: () => void;
    testId?: string;
  };
  testId?: string;
  compact?: boolean;
}

export function CoachEmptyState({
  icon = "activity",
  iconColor = C.t4,
  title,
  description,
  cta,
  testId,
  compact = false,
}: CoachEmptyStateProps) {
  const cardStyle: CSSProperties = {
    background: C.ink2,
    border: `1px solid ${C.seam}`,
    borderRadius: 12,
    padding: compact ? "18px 16px" : "28px 20px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: compact ? 6 : 10,
  };
  return (
    <div data-testid={testId} style={cardStyle}>
      <Ic n={icon} sz={compact ? 18 : 22} col={iconColor} />
      <p
        style={{
          color: C.t2,
          fontFamily: "'DM Sans',sans-serif",
          fontWeight: 600,
          fontSize: compact ? 12 : 13,
          margin: 0,
        }}
      >
        {title}
      </p>
      {description && (
        <p
          style={{
            color: C.t4,
            fontFamily: "'DM Sans',sans-serif",
            fontSize: compact ? 11 : 12,
            lineHeight: 1.5,
            margin: 0,
            maxWidth: 320,
          }}
        >
          {description}
        </p>
      )}
      {cta && (
        <button
          type="button"
          onClick={cta.onClick}
          data-testid={cta.testId}
          className="hover-elevate active-elevate-2"
          style={{
            marginTop: 4,
            background: "transparent",
            border: `1px solid ${C.seam}`,
            color: C.volt,
            borderRadius: 8,
            padding: "8px 14px",
            fontFamily: "'DM Sans',sans-serif",
            fontWeight: 700,
            fontSize: 11,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            cursor: "pointer",
          }}
        >
          {cta.label}
        </button>
      )}
    </div>
  );
}

export default CoachEmptyState;
