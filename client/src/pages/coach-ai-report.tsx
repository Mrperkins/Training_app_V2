/**
 * client/src/pages/coach-ai-report.tsx
 *
 * Page: Coach Ai Report. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { useParams } from "wouter";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";

interface AiReportJson {
  progressSummary: string;
  volumeTrends: Array<{ muscleGroup: string; trend: "increasing" | "maintaining" | "declining"; detail: string }>;
  recoveryStatus: string;
  potentialPlateaus: string[];
  injuryRiskFlags: string[];
  recommendations: string[];
  dataWindow: string;
}

interface ReportResponse {
  id: number;
  reportJson: AiReportJson;
  coachNotes: string | null;
  generatedAt: string | null;
  clientName: string;
  coachName: string;
}

function TrendIcon({ trend }: { trend: string }) {
  if (trend === "increasing") return <TrendingUp style={{ width: 14, height: 14, color: C.emerald, strokeWidth: 1.6 }} />;
  if (trend === "declining") return <TrendingDown style={{ width: 14, height: 14, color: C.crimson, strokeWidth: 1.6 }} />;
  return <Minus style={{ width: 14, height: 14, color: C.t4, strokeWidth: 1.6 }} />;
}

const cardSx = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
  padding: 16,
};

function SectionHeader({ icon, label, color = C.t3 }: { icon: React.ReactNode; label: string; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
      {icon}
      <Label color={color}>{label}</Label>
    </div>
  );
}

export default function CoachAiReport() {
  const params = useParams<{ reportId: string }>();

  const { data, isLoading, error } = useQuery<ReportResponse>({
    queryKey: ["/api/coach/ai-reports/share", params.reportId],
    queryFn: async () => {
      const res = await fetch(`/api/coach/ai-reports/share/${params.reportId}`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh" }}>
        <div className="p-4 space-y-4 max-w-lg mx-auto pt-8">
          <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
            <Dots />
          </div>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh" }}>
        <div className="p-8 max-w-lg mx-auto text-center pt-20">
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
            <Ic n="cpu" sz={36} col={C.t4} />
          </div>
          <p style={{ color: C.t1, fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Report not found</p>
          <p style={{ color: C.t4, fontSize: 12 }}>This report may have been removed or the link is invalid.</p>
        </div>
      </div>
    );
  }

  const r = data.reportJson;
  const generatedDate = data.generatedAt
    ? new Date(data.generatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
    : "";

  const hasFlags = (r.potentialPlateaus?.length > 0) ||
    r.injuryRiskFlags?.some(f => f.toLowerCase() !== "none identified");

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }} data-testid="page-coach-ai-report">
      <div className="pb-16 max-w-lg mx-auto">
        <div style={{ padding: "24px 16px 16px", borderBottom: `1px solid ${C.seam}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 8,
              background: tint(C.orchid, 13),
              border: `1px solid ${tint(C.orchid, 24)}`,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <Ic n="cpu" sz={18} col={C.orchid} />
            </div>
            <div>
              <Label>AI Coaching Report</Label>
              <p style={{ color: C.t4, fontSize: 11, marginTop: 4 }}>by {data.coachName}</p>
            </div>
          </div>
          <h1
            style={{ color: C.t1, fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 28, letterSpacing: -0.5, lineHeight: 1.1 }}
            data-testid="text-report-client-name"
          >
            {data.clientName}
          </h1>
          <p style={{ color: C.t4, fontSize: 11, marginTop: 6 }} data-testid="text-report-date">
            {generatedDate}{r.dataWindow ? ` · Data: ${r.dataWindow}` : ""}
          </p>
        </div>

        <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{ ...cardSx, position: "relative", overflow: "hidden" }}
            data-testid="card-report-summary"
          >
            <div style={{
              position: "absolute", top: 0, left: 0, right: 0, height: 1.5,
              background: "var(--volt)",
            }} />
            <SectionHeader
              icon={<Ic n="bolt" sz={14} col={C.volt} />}
              label="Progress Summary"
            />
            <p style={{ color: C.t2, fontSize: 13, lineHeight: 1.6 }} data-testid="text-report-summary">
              {r.progressSummary}
            </p>
          </div>

          {r.volumeTrends?.length > 0 && (
            <div style={cardSx} data-testid="card-report-volume">
              <SectionHeader icon={<Ic n="trend" sz={14} col={C.t3} />} label="Volume Trends" />
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {r.volumeTrends.map((vt, i) => {
                  const trendColor = vt.trend === "increasing" ? C.emerald
                    : vt.trend === "declining" ? C.crimson : C.t4;
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }} data-testid={`row-report-trend-${i}`}>
                      <div style={{ marginTop: 2 }}><TrendIcon trend={vt.trend} /></div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ color: C.t1, fontSize: 12, fontWeight: 600, textTransform: "capitalize" }}>
                            {vt.muscleGroup.replace(/_/g, " ")}
                          </span>
                          <span style={{
                            fontSize: 9, fontWeight: 700, letterSpacing: 1.5,
                            textTransform: "uppercase",
                            padding: "2px 6px", borderRadius: 3,
                            color: trendColor,
                            background: tint(trendColor, 13),
                          }}>
                            {vt.trend}
                          </span>
                        </div>
                        <p style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>{vt.detail}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={cardSx} data-testid="card-report-recovery">
            <SectionHeader icon={<Ic n="heart" sz={14} col={C.emerald} />} label="Recovery Status" />
            <p style={{ color: C.t2, fontSize: 13, lineHeight: 1.6 }}>{r.recoveryStatus}</p>
          </div>

          {hasFlags && (
            <div
              style={{ ...cardSx, borderLeft: `3px solid ${C.amber}` }}
              data-testid="card-report-flags"
            >
              {r.potentialPlateaus?.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <SectionHeader
                    icon={<Ic n="bar" sz={14} col={C.amber} />}
                    label="Potential Plateaus"
                    color={C.amber}
                  />
                  <ul style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {r.potentialPlateaus.map((p, i) => (
                      <li key={i} style={{ color: C.t3, fontSize: 12, display: "flex", alignItems: "flex-start", gap: 8 }}>
                        <span style={{ color: C.amber, marginTop: 2, flexShrink: 0 }}>•</span>{p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {r.injuryRiskFlags?.filter(f => f.toLowerCase() !== "none identified").length > 0 && (
                <div>
                  <SectionHeader
                    icon={<Ic n="drop" sz={14} col={C.crimson} />}
                    label="Injury Risk Flags"
                    color={C.crimson}
                  />
                  <ul style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {r.injuryRiskFlags.filter(f => f.toLowerCase() !== "none identified").map((f, i) => (
                      <li key={i} style={{ color: C.t3, fontSize: 12, display: "flex", alignItems: "flex-start", gap: 8 }}>
                        <span style={{ color: C.crimson, marginTop: 2, flexShrink: 0 }}>•</span>{f}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {r.recommendations?.length > 0 && (
            <div
              style={{ ...cardSx, borderLeft: `3px solid ${C.volt}` }}
              data-testid="card-report-recommendations"
            >
              <SectionHeader
                icon={<Ic n="bolt" sz={14} col={C.volt} />}
                label="Coaching Recommendations"
                color={C.volt}
              />
              <ol style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {r.recommendations.map((rec, i) => (
                  <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }} data-testid={`item-report-rec-${i}`}>
                    <span style={{
                      color: C.volt, fontFamily: "'Rajdhani',sans-serif",
                      fontWeight: 700, fontSize: 13, marginTop: 1, flexShrink: 0, minWidth: 14,
                    }}>
                      {i + 1}.
                    </span>
                    <p style={{ color: C.t2, fontSize: 12, lineHeight: 1.6 }}>{rec}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {data.coachNotes && (
            <div
              style={{ ...cardSx, borderLeft: `3px solid ${C.sapphire}` }}
              data-testid="card-report-coach-notes"
            >
              <SectionHeader
                icon={<Ic n="check" sz={14} col={C.sapphire} />}
                label="Coach Notes"
                color={C.sapphire}
              />
              <p style={{ color: C.t3, fontSize: 13, fontStyle: "italic", lineHeight: 1.6 }}>
                "{data.coachNotes}"
              </p>
            </div>
          )}

          <div style={{ textAlign: "center", paddingTop: 12, paddingBottom: 8 }}>
            <p style={{ color: C.t4, fontSize: 10 }}>
              Generated by {data.coachName} via Aithos.Fit
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
