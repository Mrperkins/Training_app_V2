import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useParams } from "wouter";
import {
  Brain, Sparkles, TrendingUp, TrendingDown, Minus,
  AlertTriangle, Lightbulb, Heart, CheckCircle2
} from "lucide-react";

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
  if (trend === "increasing") return <TrendingUp className="h-3.5 w-3.5 text-green-400" />;
  if (trend === "declining") return <TrendingDown className="h-3.5 w-3.5 text-red-400" />;
  return <Minus className="h-3.5 w-3.5 text-muted-foreground" />;
}

export default function CoachAiReport() {
  const params = useParams<{ reportId: string }>();

  const { data, isLoading, error } = useQuery<ReportResponse>({
    queryKey: ["/api/coach/ai-reports", params.reportId],
    queryFn: async () => {
      const res = await fetch(`/api/coach/ai-reports/${params.reportId}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto pt-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 max-w-lg mx-auto text-center pt-20">
        <Brain className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
        <p className="text-sm font-medium mb-2">Report not found</p>
        <p className="text-xs text-muted-foreground">This report may have been removed or the link is invalid.</p>
      </div>
    );
  }

  const r = data.reportJson;
  const generatedDate = data.generatedAt
    ? new Date(data.generatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
    : "";

  return (
    <div className="pb-16 max-w-lg mx-auto" data-testid="page-coach-ai-report">
      <div className="px-4 pt-6 pb-4 border-b border-border/30">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-9 h-9 rounded-xl bg-purple-500/20 flex items-center justify-center">
            <Brain className="h-5 w-5 text-purple-400" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">AI Coaching Report</p>
            <p className="text-xs text-muted-foreground">by {data.coachName}</p>
          </div>
        </div>
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-report-client-name">{data.clientName}</h1>
        <p className="text-xs text-muted-foreground mt-1" data-testid="text-report-date">
          {generatedDate}{r.dataWindow ? ` · Data: ${r.dataWindow}` : ""}
        </p>
      </div>

      <div className="px-4 pt-4 space-y-4">
        <Card className="border-purple-700/20 bg-gradient-to-br from-purple-950/30 to-indigo-950/20" data-testid="card-report-summary">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center gap-1.5 mb-1">
              <Sparkles className="h-3.5 w-3.5 text-purple-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider">Progress Summary</h2>
            </div>
            <p className="text-sm leading-relaxed" data-testid="text-report-summary">{r.progressSummary}</p>
          </CardContent>
        </Card>

        {r.volumeTrends?.length > 0 && (
          <Card data-testid="card-report-volume">
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 mb-3">
                <TrendingUp className="h-3.5 w-3.5 text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider">Volume Trends</h2>
              </div>
              <div className="space-y-2">
                {r.volumeTrends.map((vt, i) => (
                  <div key={i} className="flex items-start gap-2" data-testid={`row-report-trend-${i}`}>
                    <TrendIcon trend={vt.trend} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold capitalize">{vt.muscleGroup.replace(/_/g, " ")}</span>
                        <Badge variant="secondary" className={`text-[9px] px-1.5 py-0 ${
                          vt.trend === "increasing" ? "text-green-400 bg-green-400/10" :
                          vt.trend === "declining" ? "text-red-400 bg-red-400/10" :
                          "text-muted-foreground"
                        }`}>
                          {vt.trend}
                        </Badge>
                      </div>
                      <p className="text-[10px] text-muted-foreground">{vt.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card data-testid="card-report-recovery">
          <CardContent className="p-4">
            <div className="flex items-center gap-1.5 mb-2">
              <Heart className="h-3.5 w-3.5 text-pink-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider">Recovery Status</h2>
            </div>
            <p className="text-sm leading-relaxed">{r.recoveryStatus}</p>
          </CardContent>
        </Card>

        {(r.potentialPlateaus?.length > 0 || r.injuryRiskFlags?.some(f => f.toLowerCase() !== "none identified")) && (
          <Card className="border-amber-700/20 bg-amber-950/10" data-testid="card-report-flags">
            <CardContent className="p-4 space-y-3">
              {r.potentialPlateaus?.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400">Potential Plateaus</h2>
                  </div>
                  <ul className="space-y-1">
                    {r.potentialPlateaus.map((p, i) => (
                      <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                        <span className="text-amber-500 mt-0.5 shrink-0">•</span>{p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {r.injuryRiskFlags?.filter(f => f.toLowerCase() !== "none identified").length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2">
                    <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-red-400">Injury Risk Flags</h2>
                  </div>
                  <ul className="space-y-1">
                    {r.injuryRiskFlags.filter(f => f.toLowerCase() !== "none identified").map((f, i) => (
                      <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
                        <span className="text-red-500 mt-0.5 shrink-0">•</span>{f}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {r.recommendations?.length > 0 && (
          <Card className="border-green-700/20 bg-green-950/10" data-testid="card-report-recommendations">
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 mb-3">
                <Lightbulb className="h-3.5 w-3.5 text-green-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-green-400">Coaching Recommendations</h2>
              </div>
              <ol className="space-y-2">
                {r.recommendations.map((rec, i) => (
                  <li key={i} className="flex items-start gap-2" data-testid={`item-report-rec-${i}`}>
                    <span className="text-[10px] font-black text-green-400 tabular-nums mt-0.5 shrink-0">{i + 1}.</span>
                    <p className="text-xs leading-relaxed">{rec}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        )}

        {data.coachNotes && (
          <Card className="border-primary/20 bg-primary/5" data-testid="card-report-coach-notes">
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 mb-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider">Coach Notes</h2>
              </div>
              <p className="text-sm italic text-muted-foreground leading-relaxed">"{data.coachNotes}"</p>
            </CardContent>
          </Card>
        )}

        <div className="text-center pt-4 pb-2">
          <p className="text-[10px] text-muted-foreground">
            Generated by {data.coachName} via LiftIQ
          </p>
        </div>
      </div>
    </div>
  );
}
