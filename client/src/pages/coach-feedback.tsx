/**
 * client/src/pages/coach-feedback.tsx
 *
 * Page: Coach Feedback. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useParams } from "wouter";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import type { VideoAudit } from "@shared/schema";
import { asDate } from "@/lib/dates";

interface ReportShape {
  tempo?: string;
  barPath?: string;
  depthRom?: string;
  cues?: string[];
  summary?: string;
  confidence?: number;
}

function timeAgo(iso: string | Date | null): string {
  if (!iso) return "";
  const ms = Date.now() - asDate(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const cardStyle = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};

const ghostBtnStyle = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-sans)",
  fontSize: 12,
  fontWeight: 600,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  cursor: "pointer",
} as const;

const voltBtnStyle = {
  background: C.volt,
  color: C.ink,
  border: "none",
  borderRadius: 8,
  padding: "12px 16px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  fontSize: 13,
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  cursor: "pointer",
} as const;

function StatusPill({ label, color }: { label: string; color: string }) {
  return (
    <span style={{
      display: "inline-flex",
      alignItems: "center",
      padding: "3px 8px",
      borderRadius: 4,
      background: tint(color, 13),
      color,
      fontSize: 9,
      fontWeight: 700,
      letterSpacing: 2,
      textTransform: "uppercase",
      fontFamily: "var(--font-sans)",
    }}>{label}</span>
  );
}

function FeedbackList() {
  const { data: audits, isLoading } = useQuery<VideoAudit[]>({
    queryKey: ["/api/form-audits/mine"],
  });
  const sent = (audits ?? []).filter(a => a.status === "sent");

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="p-4 pb-24 max-w-lg mx-auto">
        <div className="flex items-center gap-2 mb-3">
          <Link href="/video-coach">
            <button style={ghostBtnStyle} data-testid="button-back">
              <Ic n="arrow" sz={14} sx={{ transform: "rotate(180deg)" }} col={C.t2} /> Back
            </button>
          </Link>
        </div>

        <div className="space-y-1 mb-5">
          <Label color={C.t4}>From Your Coach</Label>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 32,
              letterSpacing: -0.5,
              color: C.t1,
              lineHeight: 1.1,
            }}
            data-testid="text-page-title"
          >
            Coach <span style={{ color: C.sapphire }}>Feedback</span>
          </h1>
        </div>

        <div className="flex justify-end mb-4">
          <Link href="/form-audit">
            <button style={voltBtnStyle} data-testid="button-new-audit">
              <Ic n="plus" sz={14} col={C.ink} /> Submit New Lift
            </button>
          </Link>
        </div>

        {isLoading && (
          <div style={{ ...cardStyle, padding: 24, display: "flex", justifyContent: "center" }}>
            <Dots />
          </div>
        )}

        {!isLoading && (audits ?? []).length === 0 && (
          <div style={{ ...cardStyle, padding: 32, textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
              <Ic n="pencil" sz={28} col={C.t4} />
            </div>
            <p style={{ color: C.t2, fontSize: 13, fontWeight: 600, marginBottom: 6 }}>No feedback yet</p>
            <p style={{ color: C.t4, fontSize: 12, marginBottom: 16 }}>
              Submit a lift video and your coach will review it, usually within a day or two.
            </p>
            <Link href="/form-audit">
              <button style={voltBtnStyle}>
                <Ic n="plus" sz={14} col={C.ink} /> Submit Your First Lift
              </button>
            </Link>
          </div>
        )}

        {sent.length > 0 && (
          <div>
            <div style={{ marginBottom: 10 }}>
              <Label color={C.t4}>Delivered</Label>
            </div>
            <div className="space-y-2">
              {sent.map(a => (
                <Link key={a.id} href={`/coach-feedback/${a.id}`}>
                  <div
                    className="hover-elevate active-elevate-2"
                    style={{
                      ...cardStyle,
                      borderLeft: `3px solid ${C.sapphire}`,
                      padding: 12,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      cursor: "pointer",
                    }}
                    data-testid={`card-feedback-${a.id}`}
                  >
                    <div style={{
                      width: 56, height: 56, borderRadius: 8,
                      overflow: "hidden", flexShrink: 0,
                      background: tint(C.sapphire, 13),
                      border: `1px solid ${C.seam}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      {a.thumbnailDataUrl ? (
                        <img src={a.thumbnailDataUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <Ic n="activity" sz={16} col={C.sapphire} />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {a.exerciseName}
                      </p>
                      <p style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>
                        {a.weightLb ? `${a.weightLb}×${a.reps ?? "?"}` : a.reps ? `${a.reps} reps` : ""}
                      </p>
                      <p style={{ color: C.sapphire, fontSize: 10, marginTop: 2, fontWeight: 600 }}>
                        Sent {timeAgo(a.sentAt)}
                      </p>
                    </div>
                    <StatusPill label="Review" color={C.sapphire} />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FeedbackDetail({ id }: { id: number }) {
  const { data: audit, isLoading } = useQuery<VideoAudit>({
    queryKey: ["/api/form-audits", id],
    queryFn: async () => {
      const res = await fetch(`/api/form-audits/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh" }}>
        <div className="p-4 max-w-lg mx-auto">
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }
  if (!audit) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh" }}>
        <div className="p-6 max-w-lg mx-auto text-center" style={{ color: C.t4, fontSize: 13 }}>
          Review not available yet. Try again in a minute.
        </div>
      </div>
    );
  }

  const report = (audit.coachReportJson ?? audit.reportJson ?? {}) as ReportShape;

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="p-4 pb-24 max-w-lg mx-auto">
        <div className="flex items-center gap-2 mb-3">
          <Link href="/coach-feedback">
            <button style={ghostBtnStyle} data-testid="button-back">
              <Ic n="arrow" sz={14} sx={{ transform: "rotate(180deg)" }} col={C.t2} /> Back
            </button>
          </Link>
        </div>

        <div className="space-y-1 mb-4">
          <Label color={C.t4}>From Your Coach</Label>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 28,
              letterSpacing: -0.5,
              color: C.t1,
              lineHeight: 1.1,
            }}
            data-testid="text-page-title"
          >
            {audit.exerciseName}
          </h1>
          <p style={{ color: C.t4, fontSize: 11 }}>
            {audit.weightLb ? `${audit.weightLb} lb · ` : ""}{audit.reps ?? "?"} reps · Reviewed {timeAgo(audit.sentAt)}
          </p>
        </div>

        {audit.thumbnailDataUrl && (
          <div style={{ ...cardStyle, overflow: "hidden", marginBottom: 16 }}>
            <img src={audit.thumbnailDataUrl} alt="lift frame" style={{ width: "100%", display: "block", objectFit: "cover" }} />
          </div>
        )}

        <div
          style={{
            ...cardStyle,
            borderLeft: `3px solid ${C.sapphire}`,
            overflow: "hidden",
            marginBottom: 16,
            position: "relative",
          }}
          data-testid="card-coach-feedback"
        >
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, height: 1.5,
            background: C.sapphire,
          }} />
          <div style={{ padding: 16 }}>
            <div className="flex items-center gap-2 mb-3">
              <Ic n="cpu" sz={14} col={C.sapphire} />
              <Label color={C.sapphire}>Form Review</Label>
              {typeof report.confidence === "number" && (
                <div style={{ marginLeft: "auto" }}>
                  <StatusPill label={`${report.confidence}% Conf`} color={C.sapphire} />
                </div>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {report.tempo && <Section label="Tempo" body={report.tempo} />}
              {report.barPath && <Section label="Bar Path" body={report.barPath} />}
              {report.depthRom && <Section label="Depth & ROM" body={report.depthRom} />}
              {report.cues && report.cues.length > 0 && (
                <div>
                  <div style={{ marginBottom: 6 }}>
                    <Label color={C.sapphire}>Cues to Work On</Label>
                  </div>
                  <ol style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0, padding: 0, listStyle: "none" }}>
                    {report.cues.map((c, i) => (
                      <li
                        key={i}
                        style={{ display: "flex", gap: 8, color: C.t2, fontSize: 12, lineHeight: 1.6 }}
                        data-testid={`text-cue-${i}`}
                      >
                        <span style={{
                          color: C.sapphire,
                          fontFamily: "var(--font-display)",
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                        }}>
                          <Num size={14} color={C.sapphire}>{i + 1}</Num>
                        </span>
                        <span>{c}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {report.summary && <Section label="Coach Summary" body={report.summary} />}
            </div>
          </div>
        </div>

        <div
          style={{
            ...cardStyle,
            borderLeft: `3px solid ${C.emerald}`,
            padding: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Ic n="check" sz={16} col={C.emerald} />
          <p style={{ color: C.emerald, fontSize: 12, fontWeight: 700, fontFamily: "var(--font-sans)" }}>
            Reviewed by your coach
          </p>
        </div>
      </div>
    </div>
  );
}

function Section({ label, body }: { label: string; body: string }) {
  return (
    <div>
      <div style={{ marginBottom: 4 }}>
        <Label color={C.sapphire}>{label}</Label>
      </div>
      <p style={{ color: C.t2, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{body}</p>
    </div>
  );
}

export default function CoachFeedback() {
  const params = useParams<{ id?: string }>();
  if (params.id) return <FeedbackDetail id={parseInt(params.id)} />;
  return <FeedbackList />;
}
