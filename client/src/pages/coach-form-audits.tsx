import { CoachDataNotice } from "@/components/coach-data-notice";
/**
 * client/src/pages/coach-form-audits.tsx
 *
 * Page: Coach Form Audits. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useLocation, useParams } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Play, Clock, Edit3, Send, Video, Activity, AlertCircle } from "lucide-react";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import type { VideoAudit } from "@shared/schema";
import { asDate } from "@/lib/dates";

interface ReportShape {
  tempo?: string;
  barPath?: string;
  depthRom?: string;
  cues?: string[];
  summary?: string;
  confidence?: number;
  // Task #268 — pre-filled rules-based coaching note for squat-pattern
  // lifts. Server places it at cues[0] but also surfaces it here so the
  // UI can highlight it explicitly.
  anthropometryNote?: string;
}

// Task #268 — server-derived per-rep peaks + leverage summary, persisted
// inside angleSeriesJson.summary so the coach view can render the table
// without re-running pose detection.
interface RepBreakdownRow {
  rep: number;
  peakTrunk: number | null;
  peakTibia: number | null;
  trunkTibiaRatio: number | null;
}
interface SquatAuditSummary {
  repBreakdown?: RepBreakdownRow[];
  peakTrunk?: number | null;
  peakTibia?: number | null;
  meanTrunkTibiaRatio?: number | null;
  femurTorsoRatio?: number | null;
  leverageBucket?: "long_femur" | "short_femur" | "balanced" | "unknown";
  anthropometryNote?: string | null;
}

interface AuditWithAthlete extends VideoAudit {
  athleteName?: string;
  athleteAvatarUrl?: string | null;
}

function statusPill(s: string): { label: string; color: string } {
  switch (s) {
    case "analyzing": return { label: "ANALYZING", color: C.amber };
    case "ready": return { label: "READY", color: C.sapphire };
    case "sent": return { label: "SENT", color: C.emerald };
    case "failed": return { label: "FAILED", color: C.crimson };
    default: return { label: "PENDING", color: C.amber };
  }
}

function StatusPill({ status, testId }: { status: string; testId?: string }) {
  const sb = statusPill(status);
  return (
    <span
      data-testid={testId}
      style={{
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: 1.5,
        textTransform: "uppercase",
        padding: "3px 7px",
        borderRadius: 4,
        color: sb.color,
        background: tint(sb.color, 13),
        border: `1px solid ${tint(sb.color, 30)}`,
        fontFamily: "var(--font-sans)",
        whiteSpace: "nowrap",
      }}
    >
      {sb.label}
    </span>
  );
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

const cardSx = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};

function FormAuditList() {
  const { data: audits, isLoading, isError, isFetching, refetch } = useQuery<AuditWithAthlete[]>({
    queryKey: ["/api/coach/form-audits"],
  });

  const grouped = {
    ready: (audits ?? []).filter(a => a.status === "ready"),
    analyzing: (audits ?? []).filter(a => a.status === "analyzing" || a.status === "pending"),
    sent: (audits ?? []).filter(a => a.status === "sent"),
    failed: (audits ?? []).filter(a => a.status === "failed"),
  };

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto" style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="flex items-center gap-2 mb-3">
        <Link href="/coach">
          <Button variant="ghost" size="sm" className="-ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="mb-5">
        <Label color={C.t4} style={{ marginBottom: 6 }}>Predictive Coaching</Label>
        <h1
          data-testid="text-page-title"
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: 28,
            color: C.t1,
            letterSpacing: -0.5,
            lineHeight: 1.05,
          }}
        >
          AI <span style={{ color: C.sapphire }}>Form Audit</span>
        </h1>
      </div>

      {/* Featured info card with sapphire accent */}
      <div
        className="mb-5 overflow-hidden"
        style={{
          ...cardSx,
          borderLeft: `3px solid ${C.sapphire}`,
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0, left: 0, right: 0, height: 1.5,
            background: C.sapphire,
          }}
        />
        <div style={{ padding: 16 }}>
          <div className="flex items-center gap-2 mb-2">
            <Video className="h-4 w-4" style={{ color: C.sapphire }} />
            <Label color={C.sapphire}>How Form Audit Works</Label>
          </div>
          <p style={{ color: C.t3, fontSize: 12, lineHeight: 1.55 }}>
            Clients upload lift videos. Aithos AI analyzes bar path, tempo, depth, and joint angles, generating a
            pre-report. You add the human touch and approve corrections. Saves 5–10 minutes per review.
          </p>
        </div>
      </div>

      {isLoading && <Skeleton className="h-32 w-full" />}

      {isError && <CoachDataNotice testId="error-coach-form-audits" title="Form audits unavailable" description="The review queue could not be loaded. Try again to check for athlete uploads." onRetry={() => { void refetch(); }} retrying={isFetching} />}

      {!isLoading && !isError && (audits ?? []).length === 0 && (
        <div style={{ ...cardSx, borderStyle: "dashed", padding: 32, textAlign: "center" }}>
          <Activity className="h-8 w-8 mx-auto mb-2" style={{ color: C.t4 }} />
          <p style={{ color: C.t2, fontSize: 13, fontWeight: 600, marginBottom: 4 }}>No form audits yet</p>
          <p style={{ color: C.t4, fontSize: 12 }}>When a client uploads a lift video, it appears here.</p>
        </div>
      )}

      <Section title={`Pending Review (${grouped.ready.length})`} audits={grouped.ready} />
      <Section title={`Analyzing (${grouped.analyzing.length})`} audits={grouped.analyzing} />
      <Section title={`Sent (${grouped.sent.length})`} audits={grouped.sent} />
      {grouped.failed.length > 0 && <Section title={`Failed (${grouped.failed.length})`} audits={grouped.failed} />}
    </div>
  );
}

function Section({ title, audits }: { title: string; audits: AuditWithAthlete[] }) {
  if (audits.length === 0) return null;
  return (
    <div className="mb-5">
      <Label color={C.t4} style={{ marginBottom: 8 }}>{title}</Label>
      <div className="space-y-2">
        {audits.map(a => (
          <Link key={a.id} href={`/coach/form-audit/${a.id}`}>
            <div
              className="cursor-pointer hover-elevate active-elevate-2"
              style={{ ...cardSx, borderLeft: `3px solid ${C.sapphire}` }}
              data-testid={`card-audit-${a.id}`}
            >
              <div style={{ padding: 12, display: "flex", gap: 12, alignItems: "center" }}>
                <div
                  style={{
                    width: 56, height: 56, borderRadius: 8, overflow: "hidden", flexShrink: 0,
                    background: tint(C.sapphire, 13),
                    border: `1px solid ${tint(C.sapphire, 30)}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  {a.thumbnailDataUrl ? (
                    <img src={a.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Play className="h-5 w-5" style={{ color: C.sapphire }} />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p
                    data-testid={`text-athlete-${a.id}`}
                    style={{ color: C.t1, fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                  >
                    {a.athleteName}
                  </p>
                  <p style={{ color: C.t3, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {a.exerciseName}
                    {a.weightLb ? ` · ${a.weightLb}×${a.reps ?? "?"}` : a.reps ? ` · ${a.reps} reps` : ""}
                    {a.videoDurationSec ? ` · ${a.videoDurationSec.toFixed(0)}s` : ""}
                  </p>
                  <p style={{ color: C.sapphire, fontSize: 10, marginTop: 2 }}>Uploaded {timeAgo(a.createdAt)}</p>
                </div>
                <StatusPill status={a.status} testId={`badge-status-${a.id}`} />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function FormAuditDetail({ id }: { id: number }) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ReportShape>({});

  const { data: audit, isLoading, isError, isFetching, refetch } = useQuery<AuditWithAthlete>({
    queryKey: ["/api/coach/form-audits", id],
    queryFn: async () => {
      const res = await fetch(`/api/coach/form-audits/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    refetchInterval: (q) => {
      const d = q.state.data as AuditWithAthlete | undefined;
      return d && (d.status === "analyzing" || d.status === "pending") ? 3000 : false;
    },
  });

  const editMutation = useMutation({
    mutationFn: async (changes: ReportShape) => {
      const res = await apiRequest("PATCH", `/api/coach/form-audits/${id}`, { coachReportJson: changes });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/form-audits", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/form-audits"] });
      setEditing(false);
      toast({ title: "Notes saved" });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/form-audits/${id}/send`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/form-audits", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/form-audits"] });
      toast({ title: "Sent to client!" });
      setLocation("/coach/form-audit");
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const startEdit = () => {
    const r = (audit?.coachReportJson ?? audit?.reportJson ?? {}) as ReportShape;
    setDraft({
      tempo: r.tempo ?? "",
      barPath: r.barPath ?? "",
      depthRom: r.depthRom ?? "",
      cues: r.cues ?? ["", "", ""],
      summary: r.summary ?? "",
    });
    setEditing(true);
  };

  if (isLoading) {
    return (
      <div className="p-4 max-w-lg mx-auto" style={{ background: C.ink, minHeight: "100vh" }}>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (isError) return <div className="p-4"><CoachDataNotice testId="error-coach-form-audit-detail" title="Couldn't load this form audit" description="The audit could not be retrieved. Try again or return to the review queue." onRetry={() => { void refetch(); }} retrying={isFetching} /></div>;
  if (!audit) {
    return (
      <div className="p-4 max-w-lg mx-auto text-center" style={{ background: C.ink, minHeight: "100vh", color: C.t3, fontSize: 13 }}>
        Audit not found
      </div>
    );
  }

  const report = (audit.coachReportJson ?? audit.reportJson ?? {}) as ReportShape;

  // Task #268 — pull anthropometry-aware analysis off the persisted angle
  // series. Only present for squat-pattern lifts where the upload included
  // tibia angles; absent for legacy audits.
  const squatSummary = (audit.angleSeriesJson as { summary?: SquatAuditSummary } | null)?.summary;
  const repBreakdown = squatSummary?.repBreakdown ?? [];
  const anthropometryNote =
    report.anthropometryNote ?? squatSummary?.anthropometryNote ?? null;
  const leverageLabel: Record<string, string> = {
    long_femur: "Long femur",
    short_femur: "Short femur",
    balanced: "Balanced",
    unknown: "Build unknown",
  };
  const leverageColor: Record<string, string> = {
    long_femur: C.amber,
    short_femur: C.sapphire,
    balanced: C.emerald,
    unknown: C.t4,
  };

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto" style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="flex items-center gap-2 mb-3">
        <Link href="/coach/form-audit">
          <Button variant="ghost" size="sm" className="-ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="mb-4">
        <Label color={C.t4} style={{ marginBottom: 6 }}>Predictive Coaching</Label>
        <h1
          data-testid="text-page-title"
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: 28,
            color: C.t1,
            letterSpacing: -0.5,
            lineHeight: 1.05,
          }}
        >
          AI <span style={{ color: C.sapphire }}>Form Audit</span>
        </h1>
      </div>

      <div style={{ ...cardSx, marginBottom: 16 }}>
        <div style={{ padding: 12, display: "flex", gap: 12, alignItems: "center" }}>
          <div
            style={{
              width: 64, height: 64, borderRadius: 8, overflow: "hidden", flexShrink: 0,
              background: tint(C.sapphire, 13),
              border: `1px solid ${tint(C.sapphire, 30)}`,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            {audit.thumbnailDataUrl ? (
              <img src={audit.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <Play className="h-5 w-5" style={{ color: C.sapphire }} />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p
              data-testid="text-athlete-name"
              style={{ color: C.t1, fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >
              {audit.athleteName}
            </p>
            <p style={{ color: C.t3, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {audit.exerciseName}
              {audit.weightLb ? ` · ${audit.weightLb}×${audit.reps ?? "?"}` : audit.reps ? ` · ${audit.reps} reps` : ""}
              {audit.videoDurationSec ? ` · ${audit.videoDurationSec.toFixed(0)}s` : ""}
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4, color: C.t4, fontSize: 10 }}>
              <Clock className="h-3 w-3" /> {timeAgo(audit.createdAt)}
            </div>
          </div>
          <StatusPill status={audit.status} />
        </div>
      </div>

      {audit.athleteNote && (
        <div style={{ ...cardSx, background: C.ink3, marginBottom: 16, padding: 12 }}>
          <Label color={C.t4} style={{ marginBottom: 4 }}>Athlete note</Label>
          <p data-testid="text-athlete-note" style={{ color: C.t2, fontSize: 12, fontStyle: "italic" }}>
            "{audit.athleteNote}"
          </p>
        </div>
      )}

      {audit.status === "analyzing" && (
        <div style={{ ...cardSx, borderColor: tint(C.amber, 40), marginBottom: 16, padding: 16, display: "flex", alignItems: "center", gap: 10 }}>
          <Dots color={C.amber} />
          <p style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>Aithos AI is analyzing this set…</p>
        </div>
      )}

      {audit.status === "failed" && (
        <div style={{ ...cardSx, borderColor: tint(C.crimson, 40), background: tint(C.crimson, 5), marginBottom: 16, padding: 16, display: "flex", alignItems: "flex-start", gap: 10 }}>
          <AlertCircle className="h-5 w-5" style={{ color: C.crimson, flexShrink: 0, marginTop: 2 }} />
          <div>
            <p style={{ color: C.crimson, fontSize: 13, fontWeight: 700 }}>Analysis failed</p>
            <p style={{ color: C.t3, fontSize: 12, marginTop: 4 }}>{audit.failureReason || "Try asking the athlete to re-upload."}</p>
          </div>
        </div>
      )}

      {(audit.status === "ready" || audit.status === "sent") && repBreakdown.length > 0 && (
        <div
          data-testid="card-squat-anthropometry"
          style={{
            ...cardSx,
            borderLeft: `3px solid ${leverageColor[squatSummary?.leverageBucket ?? "unknown"]}`,
            marginBottom: 16,
            padding: 16,
          }}
        >
          <div className="flex items-center gap-2 mb-3">
            <Activity className="h-3.5 w-3.5" style={{ color: leverageColor[squatSummary?.leverageBucket ?? "unknown"] }} />
            <Label color={leverageColor[squatSummary?.leverageBucket ?? "unknown"]}>Squat Anthropometry</Label>
            {squatSummary?.femurTorsoRatio != null && (
              <span
                style={{
                  marginLeft: "auto", fontSize: 9, fontWeight: 700, letterSpacing: 1.5,
                  color: leverageColor[squatSummary?.leverageBucket ?? "unknown"],
                  background: tint(leverageColor[squatSummary?.leverageBucket ?? "unknown"], 13),
                  border: `1px solid ${tint(leverageColor[squatSummary?.leverageBucket ?? "unknown"], 30)}`,
                  padding: "3px 7px", borderRadius: 4, textTransform: "uppercase",
                }}
                data-testid="badge-leverage-bucket"
              >
                {leverageLabel[squatSummary?.leverageBucket ?? "unknown"]} · F:T {squatSummary.femurTorsoRatio.toFixed(2)}
              </span>
            )}
          </div>

          {anthropometryNote && (
            <p
              data-testid="text-anthropometry-note"
              style={{
                color: C.t1, fontSize: 12, lineHeight: 1.5, marginBottom: 12,
                padding: 10, background: C.ink3, borderRadius: 6,
                borderLeft: `2px solid ${leverageColor[squatSummary?.leverageBucket ?? "unknown"]}`,
              }}
            >
              {anthropometryNote}
            </p>
          )}

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", fontSize: 11, color: C.t2, borderCollapse: "collapse" }} data-testid="table-rep-breakdown">
              <thead>
                <tr style={{ color: C.t4, textTransform: "uppercase", letterSpacing: 1.2, fontSize: 9 }}>
                  <th style={{ textAlign: "left", padding: "6px 8px", borderBottom: `1px solid ${C.seam}` }}>Rep</th>
                  <th style={{ textAlign: "right", padding: "6px 8px", borderBottom: `1px solid ${C.seam}` }}>Peak Trunk</th>
                  <th style={{ textAlign: "right", padding: "6px 8px", borderBottom: `1px solid ${C.seam}` }}>Peak Tibia</th>
                  <th style={{ textAlign: "right", padding: "6px 8px", borderBottom: `1px solid ${C.seam}` }}>T:Ti</th>
                </tr>
              </thead>
              <tbody>
                {repBreakdown.map((r) => (
                  <tr key={r.rep} data-testid={`row-rep-${r.rep}`}>
                    <td style={{ padding: "6px 8px", color: C.t3, fontWeight: 700 }}>{r.rep}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }} data-testid={`text-peak-trunk-${r.rep}`}>
                      {r.peakTrunk != null ? `${r.peakTrunk}°` : "—"}
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }} data-testid={`text-peak-tibia-${r.rep}`}>
                      {r.peakTibia != null ? `${r.peakTibia}°` : "—"}
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }} data-testid={`text-trunk-tibia-${r.rep}`}>
                      {r.trunkTibiaRatio != null ? r.trunkTibiaRatio.toFixed(2) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(squatSummary?.peakTrunk != null || squatSummary?.peakTibia != null || squatSummary?.meanTrunkTibiaRatio != null) && (
            <div
              style={{
                marginTop: 10, padding: "8px 10px", background: C.ink3, borderRadius: 6,
                display: "flex", gap: 12, flexWrap: "wrap", fontSize: 10, color: C.t3,
              }}
              data-testid="text-squat-summary"
            >
              {squatSummary?.peakTrunk != null && <span>Set peak trunk <b style={{ color: C.t1 }}>{squatSummary.peakTrunk}°</b></span>}
              {squatSummary?.peakTibia != null && <span>Set peak tibia <b style={{ color: C.t1 }}>{squatSummary.peakTibia}°</b></span>}
              {squatSummary?.meanTrunkTibiaRatio != null && <span>Mean T:Ti <b style={{ color: C.t1 }}>{squatSummary.meanTrunkTibiaRatio.toFixed(2)}</b></span>}
            </div>
          )}
        </div>
      )}

      {(audit.status === "ready" || audit.status === "sent") && (
        <>
          {/* Featured AI pre-report card with sapphire accent */}
          <div
            data-testid="card-pre-report"
            style={{
              ...cardSx,
              borderLeft: `3px solid ${C.sapphire}`,
              marginBottom: 16,
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 0, left: 0, right: 0, height: 1.5,
                background: C.sapphire,
              }}
            />
            <div style={{ padding: 16 }}>
              <div className="flex items-center gap-2 mb-3">
                <Ic n="cpu" sz={14} col={C.sapphire} />
                <Label color={C.sapphire}>Aithos AI Form Pre-Report</Label>
                {typeof report.confidence === "number" && (
                  <span style={{
                    marginLeft: "auto",
                    fontSize: 9, fontWeight: 700, letterSpacing: 1.5,
                    color: C.sapphire,
                    background: tint(C.sapphire, 13),
                    border: `1px solid ${tint(C.sapphire, 30)}`,
                    padding: "3px 7px", borderRadius: 4,
                  }}>
                    {report.confidence}% CONF
                  </span>
                )}
              </div>

              {!editing ? (
                <div style={{ maxHeight: 360, overflowY: "auto", color: C.t2, fontSize: 12, lineHeight: 1.6 }}>
                  <ReportSection label="Tempo" body={report.tempo} />
                  <ReportSection label="Bar Path" body={report.barPath} />
                  <ReportSection label="Depth & ROM" body={report.depthRom} />
                  {report.cues && report.cues.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <Label color={C.sapphire} style={{ marginBottom: 6 }}>Cues</Label>
                      <ol style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {report.cues.map((c, i) => (
                          <li key={i} data-testid={`text-cue-${i}`} style={{ display: "flex", gap: 8 }}>
                            <span style={{ color: C.sapphire, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{i + 1}.</span>
                            <span>{c}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {report.summary && <ReportSection label="Summary" body={report.summary} />}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <EditField label="Tempo" value={draft.tempo ?? ""} onChange={v => setDraft(d => ({ ...d, tempo: v }))} />
                  <EditField label="Bar Path" value={draft.barPath ?? ""} onChange={v => setDraft(d => ({ ...d, barPath: v }))} />
                  <EditField label="Depth & ROM" value={draft.depthRom ?? ""} onChange={v => setDraft(d => ({ ...d, depthRom: v }))} />
                  <div>
                    <Label color={C.sapphire} style={{ marginBottom: 6 }}>Cues</Label>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {[0, 1, 2].map(i => (
                        <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                          <span style={{ color: C.sapphire, fontWeight: 700, fontVariantNumeric: "tabular-nums", paddingTop: 8 }}>{i + 1}.</span>
                          <Textarea
                            value={draft.cues?.[i] ?? ""}
                            onChange={e => {
                              const next = [...(draft.cues ?? ["", "", ""])];
                              next[i] = e.target.value;
                              setDraft(d => ({ ...d, cues: next }));
                            }}
                            rows={1}
                            className="text-xs resize-none"
                            style={{ background: C.ink3, borderColor: C.seam, borderRadius: 8 }}
                            data-testid={`input-cue-${i}`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <EditField label="Summary" value={draft.summary ?? ""} onChange={v => setDraft(d => ({ ...d, summary: v }))} />
                </div>
              )}
            </div>
          </div>

          {!editing && audit.status === "ready" && (
            <div className="flex gap-2">
              <button
                onClick={startEdit}
                data-testid="button-edit-notes"
                className="hover-elevate active-elevate-2"
                style={{
                  flex: 1,
                  background: "transparent",
                  border: `1px solid ${C.seam}`,
                  color: C.t2,
                  borderRadius: 8,
                  padding: "12px 14px",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  fontSize: 13,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  cursor: "pointer",
                }}
              >
                <Edit3 className="h-4 w-4" /> Edit Notes
              </button>
              <button
                onClick={() => sendMutation.mutate()}
                disabled={sendMutation.isPending}
                data-testid="button-send-to-client"
                className="hover-elevate active-elevate-2"
                style={{
                  flex: 2,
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
                  justifyContent: "center",
                  gap: 8,
                  cursor: sendMutation.isPending ? "wait" : "pointer",
                  opacity: sendMutation.isPending ? 0.7 : 1,
                }}
              >
                {sendMutation.isPending ? (
                  <><Dots color={C.ink} /> Sending…</>
                ) : (
                  <><Send className="h-4 w-4" /> Send to Client</>
                )}
              </button>
            </div>
          )}

          {editing && (
            <div className="flex gap-2">
              <button
                onClick={() => setEditing(false)}
                data-testid="button-cancel-edit"
                className="hover-elevate active-elevate-2"
                style={{
                  flex: 1,
                  background: "transparent",
                  border: `1px solid ${C.seam}`,
                  color: C.t2,
                  borderRadius: 8,
                  padding: "12px 14px",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => editMutation.mutate({ ...draft, cues: (draft.cues ?? []).filter(c => c.trim()) })}
                disabled={editMutation.isPending}
                data-testid="button-save-edit"
                className="hover-elevate active-elevate-2"
                style={{
                  flex: 2,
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
                  justifyContent: "center",
                  gap: 8,
                  cursor: editMutation.isPending ? "wait" : "pointer",
                  opacity: editMutation.isPending ? 0.7 : 1,
                }}
              >
                {editMutation.isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={16} col={C.ink} />}
                Save
              </button>
            </div>
          )}

          {audit.status === "sent" && (
            <div style={{
              ...cardSx,
              borderColor: tint(C.emerald, 40),
              background: tint(C.emerald, 5),
              padding: 12,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}>
              <Ic n="check" sz={16} col={C.emerald} />
              <p style={{ color: C.emerald, fontSize: 12, fontWeight: 700 }}>Delivered {timeAgo(audit.sentAt)}</p>
            </div>
          )}
        </>
      )}

      <VideoComments auditId={id} />
    </div>
  );
}

const CUE_TAGS = ["cue", "praise", "correction", "question"] as const;
type CueTag = typeof CUE_TAGS[number];

interface VideoComment {
  id: number;
  timestampSec: number;
  comment: string;
  cueTag: string | null;
  coachUserId: string;
}

const cueColors: Record<string, string> = {
  cue: C.volt,
  praise: C.emerald,
  correction: C.crimson,
  question: C.amber,
};

function VideoComments({ auditId }: { auditId: number }) {
  const { toast } = useToast();
  const [ts, setTs] = useState("");
  const [comment, setComment] = useState("");
  const [cueTag, setCueTag] = useState<CueTag>("cue");

  const { data: comments = [] } = useQuery<VideoComment[]>({
    queryKey: ["/api/coach/form-audits", auditId, "comments"],
    queryFn: async () => {
      const r = await fetch(`/api/coach/form-audits/${auditId}/comments`, { credentials: "include" });
      if (!r.ok) return [];
      return r.json();
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/coach/form-audits/${auditId}/comments`, {
        timestampSec: parseFloat(ts) || 0,
        comment,
        cueTag,
      });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/form-audits", auditId, "comments"] });
      setComment(""); setTs("");
      toast({ title: "Comment added" });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const cardSx = { background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 10, padding: "12px 14px", marginTop: 12 };

  return (
    <div style={{ marginTop: 20 }} data-testid="section-video-comments">
      <Label color={C.sapphire} style={{ marginBottom: 8 }}>Timestamped Coaching Cues</Label>

      {comments.length === 0 && (
        <div style={{ color: C.t4, fontSize: 11, marginBottom: 8 }}>No cues yet. Add one below.</div>
      )}

      {comments.map(c => (
        <div key={c.id} style={{ ...cardSx, borderLeft: `2px solid ${cueColors[c.cueTag || "cue"] || C.volt}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: C.t4 }}>{c.timestampSec.toFixed(1)}s</span>
            {c.cueTag && (
              <span style={{
                fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8,
                color: cueColors[c.cueTag] || C.volt,
                background: `${cueColors[c.cueTag] || C.volt}18`,
                padding: "1px 6px", borderRadius: 4,
              }}>{c.cueTag}</span>
            )}
          </div>
          <p style={{ color: C.t1, fontSize: 12, margin: 0 }}>{c.comment}</p>
        </div>
      ))}

      <div style={{ ...cardSx, marginTop: 16 }}>
        <Label color={C.t4} style={{ marginBottom: 6 }}>Add Cue</Label>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input
            type="number"
            placeholder="0.0s"
            value={ts}
            onChange={e => setTs(e.target.value)}
            style={{
              width: 72, padding: "6px 8px", background: C.ink3, border: `1px solid ${C.seam}`,
              borderRadius: 6, color: C.t1, fontSize: 12,
            }}
          />
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {CUE_TAGS.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setCueTag(t)}
                style={{
                  padding: "4px 10px", fontSize: 10, fontWeight: 700, cursor: "pointer",
                  textTransform: "uppercase", letterSpacing: 0.8, border: "1px solid",
                  borderRadius: 4,
                  borderColor: cueTag === t ? cueColors[t] : C.seam,
                  background: cueTag === t ? `${cueColors[t]}18` : "transparent",
                  color: cueTag === t ? cueColors[t] : C.t3,
                }}
              >{t}</button>
            ))}
          </div>
        </div>
        <Textarea
          value={comment}
          onChange={e => setComment(e.target.value)}
          placeholder="Type coaching cue…"
          rows={2}
          className="text-xs resize-none mb-2"
          style={{ background: C.ink3, borderColor: C.seam, borderRadius: 6 }}
        />
        <Button
          size="sm"
          onClick={() => { if (comment.trim()) addMutation.mutate(); }}
          disabled={!comment.trim() || addMutation.isPending}
          style={{ width: "100%", background: C.volt, color: C.ink, border: "none" }}
          data-testid="button-add-video-comment"
        >
          <Send className="h-3 w-3 mr-1" /> Add Cue
        </Button>
      </div>
    </div>
  );
}

function ReportSection({ label, body }: { label: string; body?: string }) {
  if (!body) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <Label color={C.sapphire} style={{ marginBottom: 6 }}>{label}</Label>
      <p style={{ color: C.t2, whiteSpace: "pre-wrap" }}>{body}</p>
    </div>
  );
}

function EditField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <Label color={C.sapphire} style={{ marginBottom: 6 }}>{label}</Label>
      <Textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        rows={2}
        className="text-xs resize-none"
        style={{ background: C.ink3, borderColor: C.seam, borderRadius: 8 }}
        data-testid={`input-${label.toLowerCase().replace(/\s/g, "-")}`}
      />
    </div>
  );
}

export default function CoachFormAudits() {
  const params = useParams<{ id?: string }>();
  if (params.id) return <FormAuditDetail id={parseInt(params.id)} />;
  return <FormAuditList />;
}

