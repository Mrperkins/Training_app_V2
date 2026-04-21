import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useParams } from "wouter";
import {
  ArrowLeft, Sparkles, Play, Clock, CheckCircle2, MessageSquare,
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

function FeedbackList() {
  const { data: audits, isLoading } = useQuery<VideoAudit[]>({
    queryKey: ["/api/form-audits/mine"],
  });
  const sent = (audits ?? []).filter(a => a.status === "sent");
  const pending = (audits ?? []).filter(a => a.status !== "sent");

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center gap-2 mb-3">
        <Link href="/video-coach">
          <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="space-y-1 mb-5">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">From Your Coach</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-page-title">
          Coach <span className="text-blue-400">Feedback</span>
        </h1>
      </div>

      <div className="flex justify-end mb-4">
        <Link href="/form-audit">
          <Button size="sm" className="h-9 rounded-xl glow-primary" data-testid="button-new-audit">
            <Sparkles className="mr-2 h-4 w-4" /> Submit New Lift
          </Button>
        </Link>
      </div>

      {isLoading && <Skeleton className="h-40 w-full" />}

      {!isLoading && (audits ?? []).length === 0 && (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center">
            <MessageSquare className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
            <p className="text-sm font-semibold mb-1">No feedback yet</p>
            <p className="text-xs text-muted-foreground mb-4">
              Submit a lift video and your coach will review it within minutes.
            </p>
            <Link href="/form-audit">
              <Button size="sm" className="h-9 rounded-xl">
                <Sparkles className="mr-2 h-4 w-4" /> Submit Your First Lift
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {pending.length > 0 && (
        <div className="mb-5">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">In Review</h3>
          <div className="space-y-2">
            {pending.map(a => (
              <Card key={a.id} className="border-amber-400/30">
                <CardContent className="p-3 flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-amber-400/10 border border-amber-400/30 flex items-center justify-center shrink-0">
                    <Clock className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{a.exerciseName}</p>
                    <p className="text-[10px] text-muted-foreground">Coach is reviewing…</p>
                  </div>
                  <Badge variant="outline" className="text-[9px] text-amber-400 border-amber-400/40">{a.status.toUpperCase()}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {sent.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">Delivered</h3>
          <div className="space-y-2">
            {sent.map(a => (
              <Link key={a.id} href={`/coach-feedback/${a.id}`}>
                <Card className="cursor-pointer hover-elevate active-elevate-2 border-blue-500/30" data-testid={`card-feedback-${a.id}`}>
                  <CardContent className="p-3 flex items-center gap-3">
                    <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-gradient-to-br from-blue-500/30 to-blue-500/10 border border-blue-500/40 flex items-center justify-center">
                      {a.thumbnailDataUrl ? (
                        <img src={a.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Play className="h-4 w-4 text-blue-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold truncate">{a.exerciseName}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {a.weightLb ? `${a.weightLb}×${a.reps ?? "?"}` : a.reps ? `${a.reps} reps` : ""}
                      </p>
                      <p className="text-[10px] text-blue-400 mt-0.5">Sent {timeAgo(a.sentAt)}</p>
                    </div>
                    <Badge variant="outline" className="text-[9px] text-blue-400 border-blue-400/40">REVIEW</Badge>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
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

  if (isLoading) return <div className="p-4 max-w-lg mx-auto"><Skeleton className="h-64 w-full" /></div>;
  if (!audit) {
    return (
      <div className="p-6 max-w-lg mx-auto text-center text-sm text-muted-foreground">
        Review not available yet. Try again in a minute.
      </div>
    );
  }

  const report = (audit.coachReportJson ?? audit.reportJson ?? {}) as ReportShape;

  return (
    <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
      <div className="flex items-center gap-2 mb-3">
        <Link href="/coach-feedback">
          <Button variant="ghost" size="sm" className="h-8 px-2 -ml-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
        </Link>
      </div>

      <div className="space-y-1 mb-4">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">From Your Coach</p>
        <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-page-title">
          {audit.exerciseName}
        </h1>
        <p className="text-xs text-muted-foreground">
          {audit.weightLb ? `${audit.weightLb} lb · ` : ""}{audit.reps ?? "?"} reps · Reviewed {timeAgo(audit.sentAt)}
        </p>
      </div>

      {audit.thumbnailDataUrl && (
        <Card className="mb-4 overflow-hidden">
          <img src={audit.thumbnailDataUrl} alt="lift frame" className="w-full object-cover" />
        </Card>
      )}

      <Card
        className="mb-4 overflow-hidden border-blue-500/40"
        style={{ boxShadow: "0 0 30px rgba(59, 130, 246, 0.15)" }}
        data-testid="card-coach-feedback"
      >
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="h-4 w-4 text-blue-400" />
            <p className="text-xs font-bold text-blue-400 tracking-wider">FORM REVIEW</p>
            {typeof report.confidence === "number" && (
              <Badge variant="outline" className="text-[9px] ml-auto text-blue-400 border-blue-400/40">
                {report.confidence}% conf
              </Badge>
            )}
          </div>

          <div className="space-y-3 text-xs leading-relaxed text-blue-100/90 whitespace-pre-wrap">
            {report.tempo && <Section label="Tempo" body={report.tempo} />}
            {report.barPath && <Section label="Bar Path" body={report.barPath} />}
            {report.depthRom && <Section label="Depth & ROM" body={report.depthRom} />}
            {report.cues && report.cues.length > 0 && (
              <div>
                <p className="text-[10px] uppercase tracking-widest text-blue-400 font-bold mb-1">Cues to Work On</p>
                <ol className="space-y-1.5">
                  {report.cues.map((c, i) => (
                    <li key={i} className="flex gap-2" data-testid={`text-cue-${i}`}>
                      <span className="text-blue-400 font-bold tabular-nums">{i + 1}.</span>
                      <span>{c}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {report.summary && <Section label="Coach Summary" body={report.summary} />}
          </div>
        </CardContent>
      </Card>

      <Card className="border-emerald-500/40 bg-emerald-500/5">
        <CardContent className="p-3 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <p className="text-xs font-bold text-emerald-400">Reviewed by your coach</p>
        </CardContent>
      </Card>
    </div>
  );
}

function Section({ label, body }: { label: string; body: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-blue-400 font-bold mb-1">{label}</p>
      <p>{body}</p>
    </div>
  );
}

export default function CoachFeedback() {
  const params = useParams<{ id?: string }>();
  if (params.id) return <FeedbackDetail id={parseInt(params.id)} />;
  return <FeedbackList />;
}
