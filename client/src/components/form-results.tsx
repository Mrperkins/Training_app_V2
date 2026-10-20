// Results of one analysed set — shared by the live Video Coach and the
// uploaded-clip Form Audit so both show the same measured numbers.
import { Card, CardContent } from "@/components/ui/card";
import { Check, AlertTriangle, X, Loader2, Sparkles, Eye, Target, CircleCheck, TrendingUp } from "lucide-react";
import { describeSummary, type SetSummary } from "@shared/form-engine";

export interface FormFeedback {
  analysis: string;
  /** Measured from the tracked reps; null when the set couldn't be judged. */
  score: number | null;
  scoreNote?: string;
  tips: string[];
  goodPoints: string[];
  /** True once the coach (AI) has commented on the measurements. */
  aiUsed: boolean;
}

/** The athlete's local calendar day, for the team's shared memory. */
export function localDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Feedback straight from the on-device measurements (no AI). */
export function measuredFeedback(s: SetSummary, note = "", source: "camera" | "video" = "camera"): FormFeedback {
  const d = describeSummary(s);
  return {
    analysis: [s.reps === 0 ? `No full reps were tracked in this ${source === "video" ? "clip" : "set"}.` : d.lines.join(" "), note].filter(Boolean).join(" "),
    score: s.score,
    scoreNote: s.scoreNote,
    goodPoints: d.goodPoints,
    tips: s.reps === 0
      ? [source === "video"
          ? "Use a clip that shows full reps with the joints for this lift in frame the whole time (side-on for squats and hinges)."
          : "Check the framing hint before you start — the camera needs to see the joints it's tracking.", ...d.tips].slice(0, 3)
      : d.tips,
    aiUsed: false,
  };
}

export function FormResults({ feedback, summary, reviewing, source = "camera" }: {
  feedback: FormFeedback;
  summary: SetSummary | null;
  reviewing: boolean;
  source?: "camera" | "video";
}) {
  const measuredBy = source === "video" ? "Measured from your video" : "Measured by the camera";
  return (
    <div className="space-y-3 animate-fade-in-up" data-testid="panel-form-results">
      <Card className="overflow-hidden">
        <div className="p-4 pb-0">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-widest font-medium">Form Score</p>
              <p className="text-3xl font-extrabold text-foreground stat-number" data-testid="text-form-score">
                {feedback.score != null ? `${feedback.score}/10` : "Not scored"}
              </p>
            </div>
            {feedback.score != null && (
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                feedback.score >= 8 ? "bg-emerald-600" :
                feedback.score >= 6 ? "bg-amber-600" : "bg-red-600"
              }`}>
                {feedback.score >= 8 ? <Check className="h-7 w-7 text-white" /> :
                 feedback.score >= 6 ? <AlertTriangle className="h-7 w-7 text-white" /> :
                 <X className="h-7 w-7 text-white" />}
              </div>
            )}
          </div>
          {feedback.scoreNote && (
            <p className="text-[11px] text-muted-foreground mt-1" data-testid="text-score-note">{feedback.scoreNote}</p>
          )}
        </div>
        <CardContent className="p-4 space-y-3">
          <p className="text-sm text-foreground leading-relaxed" data-testid="text-form-analysis">{feedback.analysis}</p>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {reviewing ? (
              <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Coach is reviewing your reps…</>
            ) : feedback.aiUsed ? (
              <><Sparkles className="h-3.5 w-3.5" /> Coach reviewed · score {measuredBy.charAt(0).toLowerCase() + measuredBy.slice(1)}</>
            ) : (
              <><Eye className="h-3.5 w-3.5" /> {measuredBy}</>
            )}
          </div>
        </CardContent>
      </Card>

      {summary && summary.reps > 0 && (
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
              <Target className="h-3.5 w-3.5" /> Measured
            </p>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-lg font-extrabold stat-number" data-testid="text-measured-reps">{summary.reps}</p>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
                  Full reps{summary.partialReps ? ` · ${summary.partialReps} partial` : ""}
                </p>
              </div>
              <div>
                <p className="text-lg font-extrabold stat-number">
                  {summary.avgEccentricMs != null ? `${(summary.avgEccentricMs / 1000).toFixed(1)}s` : "—"}
                </p>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Avg lowering</p>
              </div>
              <div>
                <p className="text-lg font-extrabold stat-number">
                  {summary.reps >= 3 && summary.romConsistencyPct != null ? `±${summary.romConsistencyPct}%` : "—"}
                </p>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">ROM variation</p>
              </div>
            </div>
            {summary.faults.length > 0 && (
              <div className="mt-3 pt-3 border-t border-border/50 space-y-1.5" data-testid="list-measured-faults">
                {summary.faults.map((f) => (
                  <div key={f.code} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">{f.label}</span>
                    <span className="text-muted-foreground">rep{f.reps.length > 1 ? "s" : ""} {f.reps.join(", ")}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {feedback.goodPoints.length > 0 && (
        <Card>
          <CardContent className="p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-500 flex items-center gap-1.5">
              <CircleCheck className="h-3.5 w-3.5" /> What you did well
            </p>
            {feedback.goodPoints.map((point, i) => (
              <p key={i} className="text-sm text-muted-foreground pl-5">{point}</p>
            ))}
          </CardContent>
        </Card>
      )}

      {feedback.tips.length > 0 && (
        <Card>
          <CardContent className="p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-500 flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5" /> Areas to improve
            </p>
            {feedback.tips.map((tip, i) => (
              <p key={i} className="text-sm text-muted-foreground pl-5">{tip}</p>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
