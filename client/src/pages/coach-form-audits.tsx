import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useLocation, useParams } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Sparkles, Send, Loader2, Play, Clock,
  Edit3, CheckCircle2, AlertCircle, Activity,
} from "lucide-react";
import type { VideoAudit } from "@shared/schema";

interface ReportShape {
  tempo?: string;
  barPath?: string;
  depthRom?: string;
  cues?: string[];
  summary?: string;
  confidence?: number;
}

interface AuditWithAthlete extends VideoAudit {
  athleteName?: string;
  athleteAvatarUrl?: string | null;
}

function statusBadge(s: string) {
  switch (s) {
    case "analyzing": return { label: "ANALYZING", color: "text-amber-400 border-amber-400/40 bg-amber-400/10" };
    case "ready": return { label: "READY TO REVIEW", color: "text-blue-400 border-blue-400/40 bg-blue-400/10" };
    case "sent": return { label: "SENT", color: "text-emerald-400 border-emerald-400/40 bg-emerald-400/10" };
    case "failed": return { label: "FAILED", color: "text-red-400 border-red-400/40 bg-red-400/10" };
    default: return { label: "PENDING", color: "text-muted-foreground border-border bg-muted/30" };
  }
}

function timeAgo(iso: string | Date | null): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function FormAuditList() {
  const { data: audits, isLoading } = useQuery<AuditWithAthlete[]>({
    queryKey: ["/api/coach/form-audits"],
  });

  const grouped = {
    ready: (audits ?? []).filter(a => a.status === "ready"),
    analyzing: (audits ?? []).filter(a => a.status === "analyzing" || a.status === "pending"),
    sent: (audits ?? []).filter(a => a.status === "sent"),
    failed: (audits ?? []).filter(a => a.status === "failed"),
  };

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center gap-2 mb-3">
        <Link href="/coach">
          <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="space-y-1 mb-5">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Predictive Coaching</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-page-title">
          AI <span className="text-blue-400">Form Audit</span>
        </h1>
      </div>

      <Card className="overflow-hidden mb-5 border-blue-500/30" style={{ boxShadow: "0 0 30px rgba(59, 130, 246, 0.1)" }}>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-base">🎥</span>
            <p className="text-xs font-bold text-blue-400">How Form Audit Works</p>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Clients upload lift videos. VOLT AI analyzes bar path, tempo, depth, and joint angles, generating a
            pre-report. You add the human touch and approve corrections. Saves 5–10 minutes per review.
          </p>
        </CardContent>
      </Card>

      {isLoading && <Skeleton className="h-32 w-full" />}

      {!isLoading && (audits ?? []).length === 0 && (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center">
            <Activity className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
            <p className="text-sm font-semibold mb-1">No form audits yet</p>
            <p className="text-xs text-muted-foreground">When a client uploads a lift video, it appears here.</p>
          </CardContent>
        </Card>
      )}

      <Section title={`📥 Pending Review (${grouped.ready.length})`} audits={grouped.ready} highlight />
      <Section title={`⏳ Analyzing (${grouped.analyzing.length})`} audits={grouped.analyzing} />
      <Section title={`✓ Sent (${grouped.sent.length})`} audits={grouped.sent} />
      {grouped.failed.length > 0 && <Section title={`⚠ Failed (${grouped.failed.length})`} audits={grouped.failed} />}
    </div>
  );
}

function Section({ title, audits, highlight = false }: { title: string; audits: AuditWithAthlete[]; highlight?: boolean }) {
  if (audits.length === 0) return null;
  return (
    <div className="mb-5">
      <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">{title}</h3>
      <div className="space-y-2">
        {audits.map(a => {
          const sb = statusBadge(a.status);
          return (
            <Link key={a.id} href={`/coach/form-audit/${a.id}`}>
              <Card
                className={`cursor-pointer hover-elevate active-elevate-2 transition-all ${highlight ? "border-blue-500/40" : ""}`}
                data-testid={`card-audit-${a.id}`}
              >
                <CardContent className="p-3 flex gap-3 items-center">
                  <div className="w-14 h-14 rounded-lg flex items-center justify-center shrink-0 overflow-hidden bg-gradient-to-br from-blue-500/30 to-blue-500/10 border border-blue-500/40">
                    {a.thumbnailDataUrl ? (
                      <img src={a.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Play className="h-5 w-5 text-blue-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold truncate" data-testid={`text-athlete-${a.id}`}>{a.athleteName}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {a.exerciseName}
                      {a.weightLb ? ` · ${a.weightLb}×${a.reps ?? "?"}` : a.reps ? ` · ${a.reps} reps` : ""}
                      {a.videoDurationSec ? ` · ${a.videoDurationSec.toFixed(0)}s` : ""}
                    </p>
                    <p className="text-[10px] text-blue-400 mt-0.5">Uploaded {timeAgo(a.createdAt)}</p>
                  </div>
                  <Badge variant="outline" className={`text-[9px] ${sb.color}`} data-testid={`badge-status-${a.id}`}>
                    {sb.label}
                  </Badge>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function FormAuditDetail({ id }: { id: number }) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ReportShape>({});

  const { data: audit, isLoading } = useQuery<AuditWithAthlete>({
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

  if (isLoading) return <div className="p-4 max-w-lg mx-auto"><Skeleton className="h-64 w-full" /></div>;
  if (!audit) return <div className="p-4 max-w-lg mx-auto text-center text-sm text-muted-foreground">Audit not found</div>;

  const report = (audit.coachReportJson ?? audit.reportJson ?? {}) as ReportShape;
  const sb = statusBadge(audit.status);

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center gap-2 mb-3">
        <Link href="/coach/form-audit">
          <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="space-y-1 mb-4">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Predictive Coaching</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-page-title">
          AI <span className="text-blue-400">Form Audit</span>
        </h1>
      </div>

      <Card className="mb-4 overflow-hidden">
        <CardContent className="p-3 flex gap-3 items-center">
          <div className="w-16 h-16 rounded-lg flex items-center justify-center shrink-0 overflow-hidden bg-gradient-to-br from-blue-500/30 to-blue-500/10 border border-blue-500/40">
            {audit.thumbnailDataUrl ? (
              <img src={audit.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <Play className="h-5 w-5 text-blue-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold truncate" data-testid="text-athlete-name">{audit.athleteName}</p>
            <p className="text-xs text-muted-foreground truncate">
              {audit.exerciseName}
              {audit.weightLb ? ` · ${audit.weightLb}×${audit.reps ?? "?"}` : audit.reps ? ` · ${audit.reps} reps` : ""}
              {audit.videoDurationSec ? ` · ${audit.videoDurationSec.toFixed(0)}s` : ""}
            </p>
            <div className="flex items-center gap-1 mt-1 text-[10px] text-muted-foreground">
              <Clock className="h-3 w-3" /> {timeAgo(audit.createdAt)}
            </div>
          </div>
          <Badge variant="outline" className={`text-[9px] ${sb.color}`}>{sb.label}</Badge>
        </CardContent>
      </Card>

      {audit.athleteNote && (
        <Card className="mb-4 bg-muted/30">
          <CardContent className="p-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium mb-1">Athlete note</p>
            <p className="text-xs italic" data-testid="text-athlete-note">"{audit.athleteNote}"</p>
          </CardContent>
        </Card>
      )}

      {audit.status === "analyzing" && (
        <Card className="mb-4 border-amber-400/40">
          <CardContent className="p-4 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            <p className="text-sm font-bold">VOLT AI is analyzing this set…</p>
          </CardContent>
        </Card>
      )}

      {audit.status === "failed" && (
        <Card className="mb-4 border-red-500/40 bg-red-500/5">
          <CardContent className="p-4 flex items-start gap-2">
            <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-red-400">Analysis failed</p>
              <p className="text-xs text-muted-foreground mt-1">{audit.failureReason || "Try asking the athlete to re-upload."}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {(audit.status === "ready" || audit.status === "sent") && (
        <>
          <Card
            className="mb-4 overflow-hidden border-blue-500/40"
            style={{ boxShadow: "0 0 30px rgba(59, 130, 246, 0.15)" }}
            data-testid="card-pre-report"
          >
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="h-4 w-4 text-blue-400" />
                <p className="text-xs font-bold text-blue-400 tracking-wider">VOLT AI FORM PRE-REPORT</p>
                {typeof report.confidence === "number" && (
                  <Badge variant="outline" className="text-[9px] ml-auto text-blue-400 border-blue-400/40">
                    {report.confidence}% conf
                  </Badge>
                )}
              </div>

              {!editing ? (
                <div className="space-y-3 text-xs leading-relaxed text-blue-100/90 whitespace-pre-wrap" style={{ maxHeight: 360, overflowY: "auto" }}>
                  <ReportSection label="Tempo" body={report.tempo} />
                  <ReportSection label="Bar Path" body={report.barPath} />
                  <ReportSection label="Depth & ROM" body={report.depthRom} />
                  {report.cues && report.cues.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase tracking-widest text-blue-400 font-bold mb-1">Cues</p>
                      <ol className="space-y-1">
                        {report.cues.map((c, i) => (
                          <li key={i} className="flex gap-2" data-testid={`text-cue-${i}`}>
                            <span className="text-blue-400 font-bold tabular-nums">{i + 1}.</span>
                            <span>{c}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {report.summary && <ReportSection label="Summary" body={report.summary} />}
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <EditField label="Tempo" value={draft.tempo ?? ""} onChange={v => setDraft(d => ({ ...d, tempo: v }))} />
                  <EditField label="Bar Path" value={draft.barPath ?? ""} onChange={v => setDraft(d => ({ ...d, barPath: v }))} />
                  <EditField label="Depth & ROM" value={draft.depthRom ?? ""} onChange={v => setDraft(d => ({ ...d, depthRom: v }))} />
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-blue-400 font-bold mb-1">Cues</p>
                    <div className="space-y-1.5">
                      {[0, 1, 2].map(i => (
                        <div key={i} className="flex gap-2 items-start">
                          <span className="text-blue-400 font-bold tabular-nums pt-2">{i + 1}.</span>
                          <Textarea
                            value={draft.cues?.[i] ?? ""}
                            onChange={e => {
                              const next = [...(draft.cues ?? ["", "", ""])];
                              next[i] = e.target.value;
                              setDraft(d => ({ ...d, cues: next }));
                            }}
                            rows={1}
                            className="text-xs resize-none"
                            data-testid={`input-cue-${i}`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <EditField label="Summary" value={draft.summary ?? ""} onChange={v => setDraft(d => ({ ...d, summary: v }))} />
                </div>
              )}
            </CardContent>
          </Card>

          {!editing && audit.status === "ready" && (
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 h-12 rounded-xl text-sm font-medium"
                onClick={startEdit}
                data-testid="button-edit-notes"
              >
                <Edit3 className="mr-2 h-4 w-4" /> EDIT NOTES
              </Button>
              <Button
                className="flex-[2] h-12 rounded-xl bg-blue-500 hover:bg-blue-400 text-black font-bold tracking-wide"
                onClick={() => sendMutation.mutate()}
                disabled={sendMutation.isPending}
                data-testid="button-send-to-client"
              >
                {sendMutation.isPending ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> SENDING…</>
                ) : (
                  <><Send className="mr-2 h-4 w-4" /> SEND TO CLIENT →</>
                )}
              </Button>
            </div>
          )}

          {editing && (
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1 h-12 rounded-xl text-sm"
                onClick={() => setEditing(false)}
                data-testid="button-cancel-edit"
              >
                Cancel
              </Button>
              <Button
                className="flex-[2] h-12 rounded-xl glow-primary"
                onClick={() => editMutation.mutate({ ...draft, cues: (draft.cues ?? []).filter(c => c.trim()) })}
                disabled={editMutation.isPending}
                data-testid="button-save-edit"
              >
                {editMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                Save
              </Button>
            </div>
          )}

          {audit.status === "sent" && (
            <Card className="border-emerald-500/40 bg-emerald-500/5">
              <CardContent className="p-3 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <p className="text-xs font-bold text-emerald-400">Delivered {timeAgo(audit.sentAt)}</p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function ReportSection({ label, body }: { label: string; body?: string }) {
  if (!body) return null;
  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-blue-400 font-bold mb-1">{label}</p>
      <p>{body}</p>
    </div>
  );
}

function EditField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-blue-400 font-bold mb-1">{label}</p>
      <Textarea value={value} onChange={e => onChange(e.target.value)} rows={2} className="text-xs resize-none" data-testid={`input-${label.toLowerCase().replace(/\s/g, "-")}`} />
    </div>
  );
}

export default function CoachFormAudits() {
  const params = useParams<{ id?: string }>();
  if (params.id) return <FormAuditDetail id={parseInt(params.id)} />;
  return <FormAuditList />;
}
