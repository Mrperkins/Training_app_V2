import { CoachDataNotice } from "@/components/coach-data-notice";
import { WEARABLES_ENABLED } from "@shared/features";
import { GOAL_PROFILES, goalOfProfile, isClinicalPathway, secondaryGoalOf, secondaryGoalSummary } from "@shared/training-goals";
import { SecondaryGoalSheet } from "@/components/secondary-goal-sheet";
import { getCoachPlanRestriction } from "@shared/coach-plan-status";
import { loadChangeText } from "@shared/weight-entry";
/**
 * client/src/pages/coach-client-detail.tsx
 *
 * Page: Coach Client Detail. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label as FormLabel } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLocation, useParams } from "wouter";
import { RemoveClient } from "@/components/remove-client";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Dumbbell, Moon, Flame, Heart, BarChart2, Users,
  Plus, Trash2, ClipboardList, CheckCircle2, Check, X, Brain, Sparkles,
  TrendingUp, TrendingDown, Minus, AlertTriangle, Lightbulb, Link2,
  ChevronDown, ChevronUp, Trophy, Calendar, Pencil, Ruler, ShieldAlert, Volume2,
  type LucideIcon
} from "lucide-react";
import { C, Dots, Label, Num, tint } from "@/lib/volt";
import type { Program, BiomarkerPanel, BiomarkerTier } from "@shared/schema";
import { PATHWAYS, type PathwayKey, ADAPTED_SESSION_LABELS, type AdaptedSessionType } from "@shared/pathways";
import { weeksPostpartum, monthsPostpartum, lactationAdjustment } from "@shared/postpartum";
import { asDate, todayKey } from "@/lib/dates";

// Task #266: shape returned by /api/coach/clients/:id/biomarker-triage. Mirrors
// `BiomarkerTriageResult` in server/biomarker-triage.ts but lives here so the
// client bundle never imports the compute module's drizzle dependency.
type BiomarkerMicronutrientFlag = {
  label: string;
  key: "ferritin" | "vitamin_d" | "hs_crp" | "hemoglobin";
  value: number;
  unit: string;
  status: "optimal" | "watch" | "low" | "deficient" | "high" | "unknown";
  note: string;
};
type BiomarkerTriagePayload = {
  latest: BiomarkerPanel | null;
  triage: {
    tcRatio: number | null;
    tier: BiomarkerTier;
    tierLabel: string;
    recommendedAction: string;
    rationale: string;
    micronutrientFlags: BiomarkerMicronutrientFlag[];
    hasMicronutrientFlag: boolean;
  } | null;
};

  // Aithōs button + pill primitives (file-local — keeps prop surface simple)
  function VoltBtn({ style, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
      <button
        {...rest}
        style={{
          background: "var(--volt)", color: "var(--ink)", borderRadius: 8,
          padding: "10px 14px", fontFamily: "var(--font-display)",
          fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase",
          border: "none", cursor: "pointer",
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
          fontSize: 12,
          ...style,
        }}
      >
        {children}
      </button>
    );
  }
  function GhostBtn({ style, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
      <button
        {...rest}
        style={{
          background: "transparent", border: "1px solid var(--seam)",
          color: "var(--t2)", borderRadius: 8, padding: "10px 14px",
          fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 600,
          cursor: "pointer", display: "inline-flex", alignItems: "center",
          justifyContent: "center", gap: 6,
          ...style,
        }}
      >
        {children}
      </button>
    );
  }
  function IconBtn({ style, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
      <button
        {...rest}
        style={{
          background: "transparent", border: "none", color: "var(--t3)",
          width: 32, height: 32, borderRadius: 8, cursor: "pointer",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          ...style,
        }}
      >
        {children}
      </button>
    );
  }
  function Pill({ color, bg, children, style }: { color: string; bg?: string; children: React.ReactNode; style?: React.CSSProperties }) {
    return (
      <span style={{
        display: "inline-flex", alignItems: "center", gap: 4,
        background: bg ?? `color-mix(in srgb, ${color} 13%, transparent)`,
        color, borderRadius: 4, padding: "2px 6px",
        fontSize: 9, fontWeight: 700, letterSpacing: "0.08em",
        textTransform: "uppercase", lineHeight: 1.2,
        ...style,
      }}>{children}</span>
    );
  }
  

interface AiReportJson {
  progressSummary: string;
  volumeTrends: Array<{ muscleGroup: string; trend: "increasing" | "maintaining" | "declining"; detail: string }>;
  recoveryStatus: string;
  potentialPlateaus: string[];
  injuryRiskFlags: string[];
  recommendations: string[];
  dataWindow: string;
}

interface CoachAiReport {
  id: number;
  coachUserId: string;
  clientUserId: string;
  reportJson: AiReportJson;
  coachNotes: string | null;
  shareToken: string | null;
  generatedAt: string | null;
}

interface SetLogEntry {
  id: number;
  exerciseId: number | null;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  completed: boolean | null;
}

interface WorkoutSetGroup {
  workoutLogId: number;
  completedAt: string | null;
  sets: SetLogEntry[];
}

interface EnrichedAssignment {
  id: number;
  coachUserId: string;
  clientUserId: string;
  programId: number | null;
  programName: string | null;
  customWorkoutJson: { exercises: CustomExercise[] } | null;
  note: string | null;
  isActive: boolean;
  seenByClient: boolean;
  assignedAt: string | null;
}

interface CustomExercise {
  name: string;
  sets: number;
  reps: string;
  rpe: number;
}

// Subset of UserProfile that the coach-client-detail page renders. Add a
// field here when the UI starts reading it; keeping it explicit avoids
// `as any` casts at the consumer sites.
interface CoachClientProfile {
  name?: string; age?: number; sex?: string; currentWeightLb?: number;
  goalType?: string; goalSubType?: string | null; trainingGoal?: string | null; secondaryGoal?: string | null; secondaryGoalSetBy?: string | null;
  pathway?: string | null; recommendedCalories?: number; role?: string; daysPerWeek?: number | null;
  nutritionMode?: string | null; fatFreeMassLb?: number | null;
  trainingDayPattern?: boolean[] | null; lactationStage?: string | null;
  // Task #279 — Postpartum capture surfaced in the triage card.
  isBreastfeeding?: boolean | null;
  postpartumStartDate?: string | null;
  recommendedProteinG?: number | null;
}
interface ClientDetail {
  rel: { coachUserId: string; clientUserId: string; joinedAt: string | null; notes: string | null };
  profile: CoachClientProfile | null;
  displayName: string | null;
  avatarUrl: string | null;
  pathway: PathwayKey | null;
  latestAdaptation: { type: string; reason: string; recordedAt: string | null } | null;
  energyAvailability: {
    ea: number | null;
    tier: "optimal" | "reduced" | "low_clinical" | "insufficient_data";
    daysCounted: number;
    fatFreeMassKg: number;
    avgIntakeKcal: number;
    avgExerciseKcal: number;
    recommendation: string;
  } | null;
  shiftStatus: {
    currentShiftType: string | null;
    currentShiftLabel: string | null;
    currentShiftStartedAt: string | null;
    currentShiftEndsAt: string | null;
    lastLongHaulTravelAt: string | null;
    disruption: { severity: "none" | "mild" | "severe"; reasons: string[]; axialSwap: boolean; swapHeavyAxial?: boolean; retimeMacros?: boolean };
  } | null;
  recentWorkouts: Array<{ id: number; completedAt: string | null; duration: number | null; notes: string | null }>;
  recentSetLogs: WorkoutSetGroup[];
  // Task #413 — equipment-aware swap events surfaced on the coach view.
  recentSwaps?: Array<{
    id: number;
    createdAt: string | null;
    reason: string | null;
    equipmentContext: {
      environmentName?: string | null;
      equipment?: string[];
      loadAdjustmentLb?: number | null;
      reasonCode?: string | null;
    } | null;
    originalExerciseName: string | null;
    replacementExerciseName: string | null;
  }>;
  recentCheckIns: Array<{ id: number; recordedAt: string | null; sleepHours: number | null; mood: number | null; stressLevel: number | null; sorenessLevel: number | null; energy: number | null }>;
  recentBodyComp: Array<{ id: number; recordedAt: string | null; weight: number | null; bodyFatPercent: number | null }>;
  recentNutrition: Array<{ id: number; logDate: string; foodName: string; calories: number; proteinG: number | null }>;
  activeProgram: { id: number; programId: number; programName: string | null; currentWeek: number; currentDay: number } | null;
  stats: { totalWorkouts: number; lastWorkout: string | null; avgSleep: number | null; avgMood: number | null };
}

/** Loads logged in kilograms are stored as pounds with long decimals. */
const showLb = (lb: number) => String(Math.round(lb * 10) / 10);

function TrendIcon({ trend }: { trend: string }) {
  if (trend === "increasing") return <TrendingUp className="h-3.5 w-3.5" style={{ color: C.emerald }} />;
  if (trend === "declining") return <TrendingDown className="h-3.5 w-3.5" style={{ color: C.crimson }} />;
  return <Minus className="h-3.5 w-3.5" style={{ color: C.t4 }} />;
}

function AiReportView({
  report, clientId, editingNotes, setEditingNotes, onSaveNotes, isSavingNotes
}: {
  report: CoachAiReport;
  clientId: string;
  editingNotes: string | null;
  setEditingNotes: (v: string | null) => void;
  onSaveNotes: (notes: string) => void;
  isSavingNotes: boolean;
}) {
  const r = report.reportJson;

  const handleCopyLink = () => {
    if (!report.shareToken) return;
    const url = `${window.location.origin}/coach/report/${report.shareToken}`;
    navigator.clipboard.writeText(url).then(() => {
      alert("Link copied! Share it with your client.");
    });
  };

  return (
    <div className="space-y-3" data-testid="section-ai-report-view">
      <div className="flex items-center justify-between">
        <p className="text-[10px] text-[var(--t4)]">
          {report.generatedAt ? new Date(report.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""}
          {r.dataWindow ? ` · ${r.dataWindow}` : ""}
        </p>
        <GhostBtn
          style={{ padding: "4px 8px", fontSize: 10 }}
          onClick={handleCopyLink}
          data-testid="button-copy-report-link"
        >
          <Link2 className="h-3 w-3" strokeWidth={1.6} /> Share
        </GhostBtn>
      </div>

      <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.orchid}` }} data-testid="card-progress-summary">
        <div className="p-4 space-y-2">
          <div className="flex items-center gap-1.5 mb-1">
            <Sparkles className="h-3.5 w-3.5" style={{ color: C.orchid }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">Progress Summary</h4>
          </div>
          <p className="text-sm leading-relaxed" data-testid="text-progress-summary">{r.progressSummary}</p>
        </div>
      </div>

      {r.volumeTrends?.length > 0 && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-volume-trends">
          <div className="p-4">
            <div className="flex items-center gap-1.5 mb-3">
              <TrendingUp className="h-3.5 w-3.5" style={{ color: C.volt }} />
              <h4 className="text-xs font-bold uppercase tracking-wider">Volume Trends</h4>
            </div>
            <div className="space-y-2">
              {r.volumeTrends.map((vt, i) => {
                const tcol = vt.trend === "increasing" ? C.emerald : vt.trend === "declining" ? C.crimson : C.t4;
                return (
                <div key={i} className="flex items-start gap-2" data-testid={`row-volume-trend-${i}`}>
                  <TrendIcon trend={vt.trend} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold capitalize">{vt.muscleGroup.replace(/_/g, " ")}</span>
                      <Pill color={tcol}>{vt.trend}</Pill>
                    </div>
                    <p className="text-[10px] text-[var(--t4)]">{vt.detail}</p>
                  </div>
                </div>
              );
              })}
            </div>
          </div>
        </div>
      )}

      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-recovery-status">
        <div className="p-4">
          <div className="flex items-center gap-1.5 mb-2">
            <Heart className="h-3.5 w-3.5" style={{ color: C.emerald }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">Recovery Status</h4>
          </div>
          <p className="text-sm leading-relaxed" data-testid="text-recovery-status">{r.recoveryStatus}</p>
        </div>
      </div>

      {((r.potentialPlateaus?.length > 0) || (r.injuryRiskFlags?.length > 0)) && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.amber}` }} data-testid="card-flags">
          <div className="p-4 space-y-3">
            {r.potentialPlateaus?.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 mb-2">
                  <AlertTriangle className="h-3.5 w-3.5" style={{ color: C.amber }} />
                  <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: C.amber }}>Potential Plateaus</h4>
                </div>
                <ul className="space-y-1">
                  {r.potentialPlateaus.map((p, i) => (
                    <li key={i} className="text-xs text-[var(--t4)] flex items-start gap-1.5" data-testid={`item-plateau-${i}`}>
                      <span className="mt-0.5 shrink-0" style={{ color: C.amber }}>•</span>{p}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {r.injuryRiskFlags?.length > 0 && r.injuryRiskFlags.some(f => f.toLowerCase() !== "none identified") && (
              <div>
                <div className="flex items-center gap-1.5 mb-2">
                  <AlertTriangle className="h-3.5 w-3.5" style={{ color: C.crimson }} />
                  <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: C.crimson }}>Injury Risk Flags</h4>
                </div>
                <ul className="space-y-1">
                  {r.injuryRiskFlags.map((f, i) => (
                    <li key={i} className="text-xs text-[var(--t4)] flex items-start gap-1.5" data-testid={`item-risk-${i}`}>
                      <span className="mt-0.5 shrink-0" style={{ color: C.crimson }}>•</span>{f}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {r.recommendations?.length > 0 && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.emerald}` }} data-testid="card-recommendations">
          <div className="p-4">
            <div className="flex items-center gap-1.5 mb-3">
              <Lightbulb className="h-3.5 w-3.5" style={{ color: C.emerald }} />
              <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: C.emerald }}>Coaching Recommendations</h4>
            </div>
            <ol className="space-y-2">
              {r.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2" data-testid={`item-rec-${i}`}>
                  <span className="text-[10px] font-black tabular-nums mt-0.5 shrink-0" style={{ color: C.emerald }}>{i + 1}.</span>
                  <p className="text-xs leading-relaxed">{rec}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-coach-notes">
        <div className="p-4">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider">Coach Notes</h4>
            {editingNotes === null && (
              <button
                className="text-[10px] hover:underline font-medium"
                style={{ color: C.volt }}
                onClick={() => setEditingNotes(report.coachNotes || "")}
                data-testid="button-edit-notes"
              >
                {report.coachNotes ? "Edit" : "Add note"}
              </button>
            )}
          </div>
          {editingNotes !== null ? (
            <div className="space-y-2">
              <Textarea
                value={editingNotes}
                onChange={e => setEditingNotes(e.target.value)}
                placeholder="Add your coaching notes, observations, or adjustments..."
                className="text-sm resize-none"
                rows={4}
                autoFocus
                data-testid="input-coach-notes"
              />
              <div className="flex gap-2">
                <VoltBtn
                  style={{ flex: 1, padding: "8px 12px", fontSize: 11 }}
                  onClick={() => onSaveNotes(editingNotes)}
                  disabled={isSavingNotes}
                  data-testid="button-save-notes"
                >
                  {isSavingNotes ? "Saving..." : "Save"}
                </VoltBtn>
                <GhostBtn
                  style={{ padding: "8px 12px", fontSize: 11 }}
                  onClick={() => setEditingNotes(null)}
                  data-testid="button-cancel-notes"
                >
                  Cancel
                </GhostBtn>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--t4)] italic" data-testid="text-coach-notes">
              {report.coachNotes || "No notes yet."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function StatBox({ label, value, unit, icon: Icon, color }: { label: string; value: string | number | null; unit?: string; icon: LucideIcon; color: string }) {
  return (
    <div className="text-center p-3 rounded-md" style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
      <Icon className="h-4 w-4 mx-auto mb-1" style={{ color }} />
      <p className="text-base tabular-nums" style={{ fontFamily: "var(--font-display)", fontWeight: 700, color: C.t1 }}>{value ?? "—"}{unit && value ? unit : ""}</p>
      <p className="text-[9px] leading-tight" style={{ color: C.t4 }}>{label}</p>
    </div>
  );
}

function formatDate(date: string | null): string {
  if (!date) return "—";
  return asDate(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function moodLabel(v: number | null): string {
  if (!v) return "—";
  return ["", "Low", "Down", "OK", "Good", "Great"][Math.min(5, Math.round(v))] || "—";
}

interface WorkoutSummaryExercise {
  exerciseId: number;
  exerciseName: string;
  muscleGroup: string;
  setsCompleted: number;
  setsTotal: number;
  bestWeight: number;
  bestReps: number;
  isSessionPR: boolean;
  volume: number;
}

interface WorkoutSummaryData {
  exercises: WorkoutSummaryExercise[];
  setsCompleted: number;
  setsTotal: number;
  volumeByMuscleGroup: Array<{ muscleGroup: string; volumeLbs: number; percent: number }>;
  prExercises: string[];
  previousSession: {
    totalVolume: number;
    setsCompleted: number;
    duration: number | null;
    completedAt: string;
  } | null;
}

interface ExerciseHistorySet {
  setNumber: number;
  weight: number;
  reps: number;
  rpe: number | null;
  isPR: boolean;
}

interface ExerciseHistorySession {
  workoutLogId: number;
  date: string | null;
  sets: ExerciseHistorySet[];
}

interface ExerciseHistoryData {
  exerciseName: string;
  sessions: ExerciseHistorySession[];
}

function ExerciseHistoryModal({
  clientId,
  exerciseId,
  exerciseName,
  onClose,
}: {
  clientId: string;
  exerciseId: number;
  exerciseName: string;
  onClose: () => void;
}) {
  const { data, isLoading, error } = useQuery<ExerciseHistoryData>({
    queryKey: ["/api/coach/clients", clientId, "exercises", exerciseId, "history"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/exercises/${exerciseId}/history`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const formatDate = (iso: string | null) => {
    if (!iso) return "—";
    return asDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        style={{ background: C.ink, border: `1px solid ${C.seam}`, maxWidth: 520, maxHeight: "80vh", overflowY: "auto" }}
        data-testid={`modal-exercise-history-${exerciseId}`}
      >
        <DialogHeader>
          <DialogTitle style={{ color: C.t1, fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, letterSpacing: "0.04em" }}>
            {exerciseName}
          </DialogTitle>
          <p className="text-[11px]" style={{ color: C.t4 }}>Set-by-set history · last 10 sessions</p>
        </DialogHeader>

        {isLoading && (
          <div className="space-y-3 pt-2" data-testid={`history-loading-${exerciseId}`}>
            {[1, 2, 3].map(i => (
              <div key={i} className="space-y-1.5">
                <div className="h-3 rounded" style={{ background: C.seam, width: "40%" }} />
                <div className="h-2.5 rounded" style={{ background: C.seam, width: "80%" }} />
                <div className="h-2.5 rounded" style={{ background: C.seam, width: "70%" }} />
              </div>
            ))}
          </div>
        )}

        {error && (
          <p className="text-[11px] text-center py-4" style={{ color: C.crimson }} data-testid={`history-error-${exerciseId}`}>
            Could not load history.
          </p>
        )}

        {data && data.sessions.length === 0 && (
          <p className="text-[11px] text-center py-6" style={{ color: C.t4 }} data-testid={`history-empty-${exerciseId}`}>
            No logged sets found for this exercise.
          </p>
        )}

        {data && data.sessions.length > 0 && (
          <div className="space-y-4 pt-1" data-testid={`history-sessions-${exerciseId}`}>
            {data.sessions.map((session) => (
              <div key={session.workoutLogId} data-testid={`history-session-${session.workoutLogId}`}>
                <p className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: C.t4 }}>
                  {formatDate(session.date)}
                </p>
                <div className="space-y-1">
                  {session.sets.map((s) => (
                    <div
                      key={s.setNumber}
                      className="flex items-center justify-between text-[11px]"
                      style={{
                        background: s.isPR ? `color-mix(in srgb, ${C.volt} 8%, transparent)` : "transparent",
                        borderRadius: 4,
                        padding: "2px 6px",
                        border: s.isPR ? `1px solid color-mix(in srgb, ${C.volt} 25%, transparent)` : "1px solid transparent",
                      }}
                      data-testid={`history-set-${session.workoutLogId}-${s.setNumber}`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums" style={{ color: C.t4, width: 18 }}>S{s.setNumber}</span>
                        <span className="tabular-nums font-semibold" style={{ color: C.t1 }}>
                          {s.weight > 0 ? `${showLb(s.weight)} lbs` : "BW"} × {s.reps}
                        </span>
                        {s.rpe != null && (
                          <span className="tabular-nums" style={{ color: C.t4 }}>RPE {s.rpe}</span>
                        )}
                      </div>
                      {s.isPR && (
                        <span
                          style={{ background: `color-mix(in srgb, ${C.volt} 20%, transparent)`, color: C.volt, borderRadius: 3, padding: "1px 5px", fontSize: 8, fontWeight: 800, letterSpacing: "0.07em", textTransform: "uppercase" }}
                          data-testid={`badge-pr-set-${session.workoutLogId}-${s.setNumber}`}
                        >
                          PR
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function WorkoutBreakdownPanel({ workoutLogId, clientId }: { workoutLogId: number; clientId: string }) {
  const [historyExercise, setHistoryExercise] = useState<{ id: number; name: string } | null>(null);

  const { data, isLoading, error } = useQuery<WorkoutSummaryData>({
    queryKey: ["/api/workout-logs", workoutLogId, "summary"],
    queryFn: async () => {
      const res = await fetch(`/api/workout-logs/${workoutLogId}/summary`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="pt-2 pl-6 space-y-1.5" data-testid={`breakdown-loading-${workoutLogId}`}>
        <div className="h-3 rounded" style={{ background: C.seam, width: "60%" }} />
        <div className="h-3 rounded" style={{ background: C.seam, width: "80%" }} />
        <div className="h-3 rounded" style={{ background: C.seam, width: "50%" }} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <p className="text-[10px] pl-6 pt-2" style={{ color: C.t4 }} data-testid={`breakdown-error-${workoutLogId}`}>
        Could not load breakdown.
      </p>
    );
  }

  const sessionVolume = data.volumeByMuscleGroup.reduce((s, m) => s + m.volumeLbs, 0);
  const prevVolume = data.previousSession?.totalVolume ?? null;
  const volumeDelta = prevVolume != null && sessionVolume > 0
    ? Math.round(((sessionVolume - prevVolume) / (prevVolume || 1)) * 100)
    : null;

  const completedExercises = data.exercises.filter(e => e.setsCompleted > 0);

  return (
    <div className="pt-2 space-y-2" data-testid={`breakdown-panel-${workoutLogId}`}>
      {data.prExercises.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pl-6">
          <Trophy className="h-3 w-3 flex-shrink-0" style={{ color: C.volt }} />
          {data.prExercises.map(name => (
            <span
              key={name}
              style={{ background: `color-mix(in srgb, ${C.volt} 15%, transparent)`, color: C.volt, borderRadius: 3, padding: "1px 5px", fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase" }}
              data-testid={`badge-pr-${workoutLogId}-${name}`}
            >
              {name} PR
            </span>
          ))}
        </div>
      )}

      {volumeDelta != null && (
        <div className="flex items-center gap-1 pl-6 text-[10px]" style={{ color: volumeDelta >= 0 ? C.emerald : C.crimson }} data-testid={`text-volume-delta-${workoutLogId}`}>
          {volumeDelta >= 0
            ? <TrendingUp className="h-3 w-3" />
            : <TrendingDown className="h-3 w-3" />}
          <span>{volumeDelta >= 0 ? "+" : ""}{volumeDelta}% vs prev session · {sessionVolume.toLocaleString()} lbs total volume</span>
        </div>
      )}
      {volumeDelta == null && sessionVolume > 0 && (
        <p className="pl-6 text-[10px]" style={{ color: C.t4 }} data-testid={`text-volume-${workoutLogId}`}>
          {sessionVolume.toLocaleString()} lbs total volume
        </p>
      )}

      {completedExercises.length > 0 && (
        <div className="space-y-0.5 pl-6" data-testid={`table-exercises-${workoutLogId}`}>
          {completedExercises.map(ex => (
            <button
              key={ex.exerciseId}
              onClick={() => setHistoryExercise({ id: ex.exerciseId, name: ex.exerciseName })}
              className="w-full flex items-start justify-between gap-2 text-[11px] text-left rounded-md px-2 py-1 -mx-2 transition-colors"
              style={{ background: "transparent", border: "none", cursor: "pointer" }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = C.ink3; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
              data-testid={`row-exercise-${workoutLogId}-${ex.exerciseId}`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span className="font-medium truncate" style={{ color: C.t2 }}>{ex.exerciseName}</span>
                {ex.isSessionPR && (
                  <span style={{ background: `color-mix(in srgb, ${C.volt} 15%, transparent)`, color: C.volt, borderRadius: 3, padding: "1px 4px", fontSize: 8, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", flexShrink: 0 }}>
                    PR
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-right flex-shrink-0" style={{ color: C.t3 }}>
                <span className="tabular-nums">{ex.setsCompleted}/{ex.setsTotal} sets</span>
                <span className="tabular-nums font-semibold" style={{ color: C.t2 }}>
                  {ex.bestWeight > 0 ? `${showLb(ex.bestWeight)} lbs` : "BW"} × {ex.bestReps}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {historyExercise && (
        <ExerciseHistoryModal
          clientId={clientId}
          exerciseId={historyExercise.id}
          exerciseName={historyExercise.name}
          onClose={() => setHistoryExercise(null)}
        />
      )}

      {data.volumeByMuscleGroup.length > 0 && (
        <div className="pl-6 flex flex-wrap gap-1 pt-0.5">
          {data.volumeByMuscleGroup.slice(0, 4).map(m => (
            <span
              key={m.muscleGroup}
              style={{ background: C.ink3, color: C.t4, borderRadius: 3, padding: "1px 5px", fontSize: 9, letterSpacing: "0.04em" }}
              data-testid={`badge-muscle-${workoutLogId}-${m.muscleGroup}`}
            >
              {m.muscleGroup.replace(/_/g, " ")} {m.percent}%
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const EMPTY_EXERCISE: CustomExercise = { name: "", sets: 3, reps: "8-10", rpe: 7 };

// Task #300 — Coach-side state-machine snapshot for the active client.
// Reads the same /api/state-machine/me payload the athlete dashboard uses
// (server resolves user from cookie); coach views need to call a coach-
// scoped version that takes a clientId. We use the dedicated
// /api/coach/clients/:clientId/state-machine endpoint here so a coach can
// see what the engine has decided WITHOUT impersonating the athlete.
interface CoachClientStateMachineSnapshot {
  forcedRestUntil?: string | null;
  activeSubProgramKey: string | null;
  activeSubProgramLabel: string | null;
  activeSubProgramRationale: string | null;
  activeSubProgramLockedExercises: string[];
  activeSubProgramIntensityBand: string | null;
  activeSubProgramVolumeBand: string | null;
  activeSubProgramGates: string[];
  activeSubProgramTags: string[];
  subProgramTrigger: string | null;
  coachOverrideSubProgramKey: string | null;
  coachBlockedTransitions: boolean;
}

function useCoachClientStateMachine(clientId: string) {
  return useQuery<CoachClientStateMachineSnapshot | null>({
    queryKey: ["/api/coach/clients", clientId, "state-machine"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/state-machine`, { credentials: "include" });
      if (!res.ok) throw new Error("Couldn't load training restrictions");
      return res.json();
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

function CoachClientSubProgramBlock({ clientId }: { clientId: string }) {
  const { data, isLoading, isError } = useCoachClientStateMachine(clientId);
  if (isError) return null; // The prominent plan banner owns the retry notice.
  if (isLoading) {
    return (
      <div
        className="text-[11px] text-muted-foreground"
        data-testid="text-coach-sub-program-loading"
      >
        Loading state-machine snapshot…
      </div>
    );
  }
  if (!data?.activeSubProgramKey) return null;
  return (
    <div data-testid="block-coach-sub-program">
      <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] mb-2">
        Active Training Block
      </h3>
      <div
        style={{
          background: C.ink2,
          color: C.t1,
          border: `1px solid ${C.seam}`,
          borderLeft: `3px solid ${C.volt}`,
          padding: 12,
        }}
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <div>
            <div className="text-sm font-bold" data-testid="text-coach-sub-program-label">
              {data.activeSubProgramLabel ?? data.activeSubProgramKey}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            {data.coachOverrideSubProgramKey && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded border"
                data-testid="badge-coach-override-pinned"
              >
                Pinned by you
              </span>
            )}
            {data.coachBlockedTransitions && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded border"
                data-testid="badge-coach-transitions-blocked"
              >
                Transitions paused
              </span>
            )}
          </div>
        </div>
        {data.activeSubProgramRationale && (
          <p
            className="text-xs leading-relaxed text-muted-foreground mb-2"
            data-testid="text-coach-sub-program-rationale"
          >
            {data.activeSubProgramRationale}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 text-[11px] mb-2">
          {data.activeSubProgramIntensityBand && (
            <div data-testid="text-coach-sub-program-intensity">
              <span className="text-muted-foreground">Intensity:</span>{" "}
              <span className="font-medium">{data.activeSubProgramIntensityBand}</span>
            </div>
          )}
          {data.activeSubProgramVolumeBand && (
            <div data-testid="text-coach-sub-program-volume">
              <span className="text-muted-foreground">Volume:</span>{" "}
              <span className="font-medium">{data.activeSubProgramVolumeBand}</span>
            </div>
          )}
        </div>
        {data.activeSubProgramGates.length > 0 && (
          <div className="text-[11px] mb-1.5" data-testid="list-coach-sub-program-gates">
            <span className="text-muted-foreground">Needed to move on: </span>
            <span className="font-medium">{data.activeSubProgramGates.map(gateLabel).join(", ")}</span>
          </div>
        )}
        {data.activeSubProgramLockedExercises.length > 0 && (
          <div className="text-[11px]" data-testid="list-coach-sub-program-locked">
            <span className="text-muted-foreground">Locked: </span>
            <span className="font-medium">{data.activeSubProgramLockedExercises.join(", ")}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// Gate keys are camelCase flags ("parqCleared", "painFree7d"); show words.
const GATE_LABELS: Record<string, string> = {
  parqCleared: "health questionnaire cleared",
  medicalClearance: "medical clearance",
  painFree: "pain-free",
};
function gateLabel(key: string): string {
  if (GATE_LABELS[key]) return GATE_LABELS[key];
  return key.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/[_.-]+/g, " ").toLowerCase();
}

function Sparkline({ values, color, width = 80, height = 24 }: { values: (number | null)[]; color: string; width?: number; height?: number }) {
  const pts = values.filter((v): v is number => v != null);
  if (pts.length < 2) return <span style={{ color: C.t5, fontSize: 10 }}>—</span>;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = max - min || 1;
  const step = width / (pts.length - 1);
  const points = pts.map((v, i) => {
    const x = i * step;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(" ");
  const lastIdx = pts.length - 1;
  const lastX = lastIdx * step;
  const lastY = height - ((pts[lastIdx] - min) / range) * (height - 4) - 2;
  return (
    <svg width={width} height={height} style={{ overflow: "visible" }}>
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lastX} cy={lastY} r={2.5} fill={color} />
    </svg>
  );
}

// Task #415 — Healthspan coach view. Compact trajectory strip + drift
// findings for the active client. Hidden when there's no biomarker
// history yet so it doesn't add noise to non-longevity coaching.
function HealthspanCoachSection({ clientId }: { clientId: string }) {
  interface CoachDashResp {
    cards: Array<{
      key: string; label: string; unit: string;
      latest: { date: string; value: number } | null;
      previous: { date: string; value: number } | null;
      target: { optimal: number; unit: string; direction: string } | null;
      status: "optimal" | "warn" | "off" | "unknown";
      summary: string;
    }>;
    compositeStatus: "optimal" | "warn" | "off" | "unknown";
  }
  const q = useQuery<CoachDashResp>({
    queryKey: ["/api/coach/clients", clientId, "healthspan-dashboard"],
    queryFn: async () => {
      const r = await fetch(`/api/coach/clients/${encodeURIComponent(clientId)}/healthspan-dashboard`, { credentials: "include" });
      if (!r.ok) throw new Error("fetch failed");
      return r.json();
    },
  });
  if (q.isLoading || !q.data || q.data.cards.length === 0) return null;
  const TEAL = "#14B8A6";
  const statusColor = (s: string) =>
    s === "optimal" ? C.emerald : s === "warn" ? C.amber : s === "off" ? C.crimson : C.t3;
  return (
    <div data-testid="section-healthspan-coach" style={{ marginBottom: 24 }}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">
          Healthspan Trajectories
        </h3>
        <span style={{
          fontSize: 10, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
          color: statusColor(q.data.compositeStatus),
        }}>
          {q.data.compositeStatus === "optimal" ? "On Target"
            : q.data.compositeStatus === "warn" ? "Approaching"
            : q.data.compositeStatus === "off" ? "Off Target" : "—"}
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px,1fr))", gap: 8 }}>
        {q.data.cards.map(c => {
          const color = statusColor(c.status);
          return (
            <div
              key={c.key}
              data-testid={`coach-trajectory-${c.key}`}
              style={{
                background: C.ink2, border: `1px solid ${C.seam}`,
                borderLeft: `2px solid ${color}`, padding: 10,
              }}
            >
              <div style={{ fontSize: 10, color: C.t4, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase" }}>
                {c.label}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginTop: 2 }}>
                <span style={{ fontFamily: "var(--font-display)", fontSize: 18, color: C.t1, fontWeight: 700 }}>
                  {c.latest ? c.latest.value : "—"}
                </span>
                <span style={{ fontSize: 10, color: C.t4 }}>{c.unit}</span>
              </div>
              {c.target && (
                <div style={{ fontSize: 9, color: C.t4, marginTop: 2 }}>
                  target {c.target.optimal}
                </div>
              )}
              <div style={{ fontSize: 9, color, marginTop: 4, fontWeight: 600 }}>{c.summary}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Unified Daily Synthesis — coach-facing banner. Shows the same fused
// cross-domain plan the athlete sees (train / eat / recover) so the coach gets
// one at-a-glance read instead of cross-referencing the training, nutrition,
// and recovery tabs. Self-hides until a synthesis exists.
function CoachSynthesisBanner({ clientId }: { clientId: string }) {
  const stateQuery = useCoachClientStateMachine(clientId);
  const { data } = useQuery<{
    headline: string;
    priority: "normal" | "elevated" | "high";
    training: { directive: string; loadPct: number };
    nutrition: { kcalDelta: number };
    recovery: { modalities: string[] };
    flags: string[];
  }>({
    queryKey: ["/api/coach/clients", clientId, "daily-synthesis"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/daily-synthesis`, { credentials: "include" });
      if (!res.ok) throw new Error("no synthesis");
      return res.json();
    },
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (stateQuery.isPending) return <p role="status" className="text-sm p-3">Checking training restrictions…</p>;
  if (stateQuery.isError) return <CoachDataNotice testId="error-coach-plan-status" title="Training restrictions unavailable" description="Check the athlete's current plan before assigning training." onRetry={() => { void stateQuery.refetch(); }} retrying={stateQuery.isFetching} />;
  const restriction = getCoachPlanRestriction(stateQuery.data);
  if (restriction) return <div role="alert" data-testid="card-coach-plan-restriction" className="p-4 rounded-lg border space-y-2" style={{ borderColor: C.amber, background: C.ink2, color: C.t1 }}>
    <p className="text-sm font-bold">{restriction}</p>
    <p className="text-sm">{stateQuery.data?.activeSubProgramRationale || "Review the active training block before assigning training."}</p>
    <p className="text-xs" style={{ color: C.t2 }}>An active restriction takes precedence over the daily summary. Review the athlete's plan before proceeding.</p>
  </div>;
  if (!data || !data.headline) return null;
  const accent = data.priority === "high" ? C.crimson : data.priority === "elevated" ? C.amber : C.volt;
  const train = data.training.directive === "rest" ? "Rest"
    : data.training.directive === "full" ? "Train · full"
    : `${data.training.directive === "deload" ? "Deload" : "Train"} · ${data.training.loadPct}%`;
  const eat = data.nutrition.kcalDelta > 0 ? `+${data.nutrition.kcalDelta} kcal` : data.nutrition.kcalDelta < 0 ? `${data.nutrition.kcalDelta} kcal` : "On target";
  const recover = data.recovery.modalities.length ? data.recovery.modalities.slice(0, 2).map(m => m.replace(/_/g, " ")).join(", ") : "Standard";
  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${accent}` }} data-testid="card-coach-synthesis" className="p-3.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Today's Plan</span>
        {data.priority !== "normal" && (
          <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: accent, border: `1px solid ${tint(accent, 40)}`, borderRadius: 999, padding: "1px 6px" }}>{data.priority}</span>
        )}
      </div>
      <p className="text-sm font-bold mt-1 leading-snug" style={{ color: C.t1 }} data-testid="text-coach-synthesis-headline">{data.headline}</p>
      <div className="flex gap-1.5 mt-2 flex-wrap">
        {[`Train · ${train.replace(/^Train · /, "")}`, `Eat · ${eat}`, `Recover · ${recover}`].map((t, i) => (
          <span key={i} style={{ fontSize: 10, fontWeight: 700, color: C.t2, background: tint(C.t4, 8), border: `1px solid ${C.seam}`, borderRadius: 6, padding: "3px 8px" }}>{t}</span>
        ))}
      </div>
      {data.flags.length > 0 && (
        <div className="flex gap-1.5 mt-2 flex-wrap">
          {data.flags.map((f, i) => (
            <span key={i} style={{ fontSize: 10, fontWeight: 700, color: accent, background: tint(accent, 12), border: `1px solid ${tint(accent, 40)}`, borderRadius: 999, padding: "2px 8px" }}>{f}</span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CoachClientDetail() {
  const [, setLocation] = useLocation();
  const params = useParams<{ clientId: string }>();
  const clientId = params.clientId;
  const { toast } = useToast();

  const [showProgramDialog, setShowProgramDialog] = useState(false);
  const [showCustomDialog, setShowCustomDialog] = useState(false);
  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(null);
  const [assignNote, setAssignNote] = useState("");
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([{ ...EMPTY_EXERCISE }]);
  const [customNote, setCustomNote] = useState("");
  const [selectedReport, setSelectedReport] = useState<CoachAiReport | null>(null);
  const [editingNotes, setEditingNotes] = useState<string | null>(null);
  const [showReportHistory, setShowReportHistory] = useState(false);
  const [trainerMealOpen, setTrainerMealOpen] = useState(false);
  const [tmName, setTmName] = useState("");
  const [tmCalories, setTmCalories] = useState("");
  const [tmProtein, setTmProtein] = useState("");
  const [tmCarbs, setTmCarbs] = useState("");
  const [tmFat, setTmFat] = useState("");
  const [tmMealType, setTmMealType] = useState("Lunch");
  // Task #265: nutrition mode dialog state
  const [nutritionModeOpen, setNutritionModeOpen] = useState(false);
  const [nmMode, setNmMode] = useState<"standard" | "recomp" | "postpartum_lactating">("standard");
  const [nmFfm, setNmFfm] = useState("");
  const [nmStage, setNmStage] = useState<"exclusive" | "partial" | "weaning">("exclusive");
  const [nmPattern, setNmPattern] = useState<boolean[]>([true, true, true, true, false, true, false]);
  const [activeTab, setActiveTab] = useState<"plan" | "biometrics" | "auto-progression">("plan");
  const [showCheckinDialog, setShowCheckinDialog] = useState(false);
  const [checkinNote, setCheckinNote] = useState("");
  const [showCheckinHistory, setShowCheckinHistory] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [expandedWorkoutId, setExpandedWorkoutId] = useState<number | null>(null);
  // Task #266: Biomarker triage dialog state. Inputs are kept as raw strings so
  // an empty field stays distinguishable from `0` (a valid lab value); we coerce
  // them to numbers right before the mutation fires.
  const [bmOpen, setBmOpen] = useState(false);
  const [bmShowHistory, setBmShowHistory] = useState(false);
  const [bmDate, setBmDate] = useState<string>(() => todayKey());
  const [bmSex, setBmSex] = useState<"" | "male" | "female">("");
  const [bmFreeT, setBmFreeT] = useState("");
  const [bmCort, setBmCort] = useState("");
  const [bmFerritin, setBmFerritin] = useState("");
  const [bmVitD, setBmVitD] = useState("");
  const [bmHsCrp, setBmHsCrp] = useState("");
  const [bmHgb, setBmHgb] = useState("");
  const [bmNotes, setBmNotes] = useState("");

  const { data, isLoading, error } = useQuery<ClientDetail>({
    queryKey: ["/api/coach/clients", clientId],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const { data: programs } = useQuery<Program[]>({
    queryKey: ["/api/programs"],
  });

  const { data: assignments, refetch: refetchAssignments } = useQuery<EnrichedAssignment[]>({
    queryKey: ["/api/coach/clients", clientId, "assignments"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/assignments`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const assignProgramMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assignments`, {
        programId: selectedProgramId,
        note: assignNote || null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Program assigned!" });
      setShowProgramDialog(false);
      setSelectedProgramId(null);
      setAssignNote("");
      refetchAssignments();
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to assign", variant: "destructive" }),
  });

  const assignCustomMutation = useMutation({
    mutationFn: async () => {
      const validExercises = customExercises.filter(e => e.name.trim());
      if (!validExercises.length) throw new Error("Add at least one exercise");
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assignments`, {
        customWorkoutJson: { exercises: validExercises },
        note: customNote || null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Custom workout assigned!" });
      setShowCustomDialog(false);
      setCustomExercises([{ ...EMPTY_EXERCISE }]);
      setCustomNote("");
      refetchAssignments();
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to assign", variant: "destructive" }),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/coach/clients/${clientId}/assignments/${id}`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Assignment removed" });
      refetchAssignments();
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const { data: aiReports, refetch: refetchReports } = useQuery<CoachAiReport[]>({
    queryKey: ["/api/coach/clients", clientId, "ai-reports"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/ai-reports`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const generateReportMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/ai-report`);
      if (!res.ok) throw new Error(await res.text());
      return res.json() as Promise<CoachAiReport>;
    },
    onSuccess: (report) => {
      toast({ title: "AI analysis generated!" });
      setSelectedReport(report);
      refetchReports();
    },
    onError: (e: Error) => toast({ title: e.message || "Analysis failed", variant: "destructive" }),
  });

  const updateNotesMutation = useMutation({
    mutationFn: async ({ reportId, notes }: { reportId: number; notes: string }) => {
      const res = await apiRequest("PATCH", `/api/coach/ai-reports/${reportId}/notes`, { notes });
      if (!res.ok) throw new Error(await res.text());
      return res.json() as Promise<CoachAiReport>;
    },
    onSuccess: (updated) => {
      toast({ title: "Notes saved" });
      setSelectedReport(updated);
      setEditingNotes(null);
      refetchReports();
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const { data: checkinHistory, refetch: refetchCheckins } = useQuery<Array<{
    id: number; sentAt: string; status: string; customNote: string | null;
    response: { adherenceScore: number | null; energyScore: number | null; bodyWeightLb: number | null; notes: string | null; photoUrl: string | null; respondedAt: string } | null;
  }>>({
    queryKey: ["/api/coach/clients", clientId, "checkins"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/checkins`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const { data: checkinTemplate } = useQuery<{ checkinTemplateNote: string | null }>({
    queryKey: ["/api/coach/clients", clientId, "checkin-template"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/checkin-template`, { credentials: "include" });
      if (!res.ok) return { checkinTemplateNote: null };
      return res.json();
    },
  });

  const sendCheckinMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/checkins`, {
        customNote: checkinNote.trim() || null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Check-in sent!" });
      setShowCheckinDialog(false);
      setCheckinNote("");
      refetchCheckins();
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to send check-in", variant: "destructive" }),
  });

  const saveTemplateMutation = useMutation({
    mutationFn: async (note: string) => {
      const res = await apiRequest("PUT", `/api/coach/clients/${clientId}/checkin-template`, {
        checkinTemplateNote: note.trim() || null,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "checkin-template"] });
      setSavingTemplate(false);
      toast({ title: "Template saved", description: "This note will auto-fill next time." });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const trainerLogMealMutation = useMutation({
    mutationFn: async () => {
      if (!clientId) throw new Error("No client");
      const today = todayKey();
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/nutrition-logs`, {
        logDate: today,
        foodName: tmName,
        calories: parseInt(tmCalories) || 0,
        proteinG: tmProtein ? parseFloat(tmProtein) : null,
        carbsG: tmCarbs ? parseFloat(tmCarbs) : null,
        fatG: tmFat ? parseFloat(tmFat) : null,
        mealType: tmMealType,
      });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId] });
      toast({ title: "Meal logged for client" });
      setTmName(""); setTmCalories(""); setTmProtein(""); setTmCarbs(""); setTmFat("");
      setTrainerMealOpen(false);
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  // Task #265: nutrition-mode update mutation
  const updateNutritionModeMutation = useMutation({
    mutationFn: async () => {
      if (!clientId) throw new Error("No client");
      const body: Record<string, unknown> = {
        nutritionMode: nmMode,
        trainingDayPattern: nmPattern,
      };
      const ffmNum = nmFfm ? parseFloat(nmFfm) : NaN;
      if (Number.isFinite(ffmNum) && ffmNum > 0) body.fatFreeMassLb = ffmNum;
      else if (nmFfm === "") body.fatFreeMassLb = null;
      if (nmMode === "postpartum_lactating") body.lactationStage = nmStage;
      const res = await apiRequest("PATCH", `/api/coach/clients/${clientId}/nutrition-mode`, body);
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId] });
      toast({ title: "Nutrition mode updated" });
      setNutritionModeOpen(false);
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  // ── Task #266: Biomarker triage data + mutations ──────────────────────────
  const biomarkerTriageQuery = useQuery<BiomarkerTriagePayload>({
    queryKey: ["/api/coach/clients", clientId, "biomarker-triage"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/biomarker-triage`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });

  const biomarkerPanelsQuery = useQuery<BiomarkerPanel[]>({
    queryKey: ["/api/coach/clients", clientId, "biomarker-panels"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/biomarker-panels`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });

  // Task #344 — In-place lab history for the coach. Lists this client's
  // recent lab uploads (any status) so the coach can see the full picture
  // without leaving the detail view; the "Open" link still hands off to
  // /lab-uploads?clientId=… for review/confirm/delete.
  type LabReportRow = {
    id: number;
    type: "dexa" | "rmr" | "vo2max" | "blood_panel";
    status: "draft" | "confirmed";
    testDate: string | null;
    fileName: string | null;
    createdAt: string | null;
    confirmedAt: string | null;
  };
  const labReportsQuery = useQuery<LabReportRow[]>({
    queryKey: ["/api/coach/clients", clientId, "lab-reports"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/lab-reports`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });

  // Task #273 — per-client churn-risk drill-down. The endpoint refreshes
  // snapshots older than 6h on demand so coaches always see fresh signals
  // when they open a client detail view.
  const churnRiskQuery = useQuery<{
    clientUserId: string;
    riskLevel: "low" | "medium" | "high";
    score: number;
    insufficientData: boolean;
    signals: Array<{
      key: string;
      label: string;
      severity: "none" | "moderate" | "severe";
      detail: string;
      recentCount: number;
      historicalMedian: number;
      deltaPct: number;
    }>;
    computedAt: string | null;
  }>({
    queryKey: ["/api/coach/clients", clientId, "churn-risk"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/churn-risk`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });

  const createBiomarkerMutation = useMutation({
    mutationFn: async () => {
      if (!clientId) throw new Error("No client");
      // Coerce blank strings to null so the server's "at least one value"
      // check fires correctly. parseFloat("") is NaN, which we also reject.
      const num = (s: string) => {
        if (s.trim() === "") return null;
        const n = parseFloat(s);
        return Number.isFinite(n) ? n : null;
      };
      const body = {
        labDate: bmDate,
        sex: bmSex || null,
        freeTestosteroneNgDl: num(bmFreeT),
        cortisolUgDl: num(bmCort),
        ferritinNgMl: num(bmFerritin),
        vitaminDNgMl: num(bmVitD),
        hsCrpMgL: num(bmHsCrp),
        hemoglobinGDl: num(bmHgb),
        notes: bmNotes.trim() || null,
      };
      const hasAny = [body.freeTestosteroneNgDl, body.cortisolUgDl, body.ferritinNgMl, body.vitaminDNgMl, body.hsCrpMgL, body.hemoglobinGDl].some(v => v != null);
      if (!hasAny) throw new Error("Enter at least one lab value.");
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/biomarker-panels`, body);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "biomarker-triage"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "biomarker-panels"] });
      // Refresh roster-wide alerts so the new tier shows up in the command-
      // center triage list right away.
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: "Lab panel saved" });
      setBmOpen(false);
      setBmFreeT(""); setBmCort(""); setBmFerritin(""); setBmVitD(""); setBmHsCrp(""); setBmHgb(""); setBmNotes("");
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to save panel", variant: "destructive" }),
  });

  const deleteBiomarkerMutation = useMutation({
    mutationFn: async (panelId: number) => {
      if (!clientId) throw new Error("No client");
      const res = await apiRequest("DELETE", `/api/coach/clients/${clientId}/biomarker-panels/${panelId}`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "biomarker-triage"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "biomarker-panels"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: "Panel removed" });
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to delete panel", variant: "destructive" }),
  });

  // ── Task #277: Rehab progression + ACL gate (coach view) ─────────────
  // Three queries: pain check-in history + next-session decision; ACL
  // tests + computed gate; both also drive the inline forms below.
  const planChangesQuery = useQuery<Array<{ id: number; domain: string; rule: string; change: string; trigger: Record<string, unknown>; createdAt: string }>>({
    queryKey: ["/api/coach/clients", clientId, "plan-changes"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/plan-changes?limit=20`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });
  const rehabProgressionQuery = useQuery<{
    pathway: string | null;
    isRehab: boolean;
    checkins: Array<{ id: number; workoutLogId: number | null; painLevel: number; painDuringSession: boolean; recordedAt: string | null; notes: string | null }>;
    decision: { decision: "advance" | "hold" | "regress"; loadChangePct: number; restDays: number; reasoning: string };
  }>({
    queryKey: ["/api/coach/clients", clientId, "rehab-progression"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/rehab-progression`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });
  const aclTestsQuery = useQuery<{
    aclProtocol: boolean;
    tests: Array<{ id: number; lsiPercent: number | null; hopTestType: string | null; hqRatioPercent: number | null; notes: string | null; recordedAt: string | null }>;
    gate: {
      enabled: boolean; unlocked: boolean;
      lsi: { value: number | null; threshold: number; pass: boolean; recordedAt: string | null };
      hq: { value: number | null; threshold: number; pass: boolean; recordedAt: string | null };
      checklist: string[];
      hqRiskNote: string;
      hqRiskMultiplier: number;
    };
  }>({
    queryKey: ["/api/coach/clients", clientId, "acl-tests"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/acl-tests`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });

  const aclProtocolMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const res = await apiRequest("PATCH", `/api/coach/clients/${clientId}/acl-protocol`, { enabled });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "acl-tests"] });
      toast({ title: "ACL protocol updated" });
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to update", variant: "destructive" }),
  });

  // ── Task #269 — Rehab sub-pathway picker + DRA tracker (coach view) ──
  type RehabPathwayValue = "none" | "post-acl" | "postpartum-dra" | "tendinopathy" | "general";
  type DraPhaseDef = {
    phase: 1 | 2 | 3 | 4;
    label: string; entryGoal: string;
    allowedFamilies: string[]; avoidFamilies: string[];
    promotionCriteria: { key: "noDoming"|"controlledIap"|"noSymptomRegression"; label: string }[];
  };
  const draPhaseQuery = useQuery<{
    rehabPathway: RehabPathwayValue | null;
    draPhase: number | null;
    draPhaseUpdatedAt: string | null;
    currentDef: DraPhaseDef | null;
    phases: DraPhaseDef[];
    history: Array<{ id: number; fromPhase: number | null; toPhase: number; action: string; note: string | null; recordedAt: string | null }>;
  }>({
    queryKey: ["/api/coach/clients", clientId, "dra-phase"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/dra-phase`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!clientId,
  });
  const setRehabPathwayMutation = useMutation({
    mutationFn: async (rehabPathway: RehabPathwayValue) => {
      const res = await apiRequest("PATCH", `/api/coach/clients/${clientId}/rehab-pathway`, { rehabPathway });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "dra-phase"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "rehab-progression"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "acl-tests"] });
      toast({ title: "Rehab pathway updated" });
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to set pathway", variant: "destructive" }),
  });
  const [draPromoteOpen, setDraPromoteOpen] = useState(false);
  const [draNoDoming, setDraNoDoming] = useState(false);
  const [draControlledIap, setDraControlledIap] = useState(false);
  const [draNoSymptom, setDraNoSymptom] = useState(false);
  const [draNote, setDraNote] = useState("");
  const draPhaseMutation = useMutation({
    mutationFn: async (body: { action: "set"|"promote"|"regress"; toPhase: number; criteriaConfirmed?: { noDoming: boolean; controlledIap: boolean; noSymptomRegression: boolean }; note?: string }) => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/dra-phase`, body);
      if (!res.ok) {
        // Surface the server's structured `message` (and `missing` list,
        // when the promotion criteria gate fires) so the coach toast
        // explains *why* the request was refused. The previous nested
        // try/catch swallowed JSON.parse exceptions back into the raw
        // text path, dropping the structured fields.
        const text = await res.text();
        let message = text;
        try {
          const j = JSON.parse(text);
          message = j.message || text;
          if (Array.isArray(j.missing) && j.missing.length) {
            message += ` (missing: ${j.missing.join(", ")})`;
          }
        } catch { /* not JSON — fall back to raw text */ }
        throw new Error(message);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "dra-phase"] });
      toast({ title: "DRA phase updated" });
      setDraPromoteOpen(false);
      setDraNoDoming(false); setDraControlledIap(false); setDraNoSymptom(false); setDraNote("");
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to update phase", variant: "destructive" }),
  });
  const [aclLsiInput, setAclLsiInput] = useState("");
  const [aclHopTypeInput, setAclHopTypeInput] = useState("");
  const [aclHqInput, setAclHqInput] = useState("");
  const [aclNotesInput, setAclNotesInput] = useState("");
  const recordAclTestMutation = useMutation({
    mutationFn: async () => {
      const num = (s: string) => {
        if (s.trim() === "") return null;
        const n = parseFloat(s);
        return Number.isFinite(n) ? n : null;
      };
      const body = {
        lsiPercent: num(aclLsiInput),
        hopTestType: aclHopTypeInput.trim() || undefined,
        hqRatioPercent: num(aclHqInput),
        notes: aclNotesInput.trim() || undefined,
      };
      if (body.lsiPercent == null && body.hqRatioPercent == null) {
        throw new Error("Enter LSI %, H:Q ratio %, or both.");
      }
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/acl-tests`, body);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "acl-tests"] });
      toast({ title: "Test result saved" });
      setAclLsiInput(""); setAclHopTypeInput(""); setAclHqInput(""); setAclNotesInput("");
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to save test", variant: "destructive" }),
  });

  // ── Task #272: client supplement dosing ────────────────────────────────
  // Coach-facing view of the client's supplement stack with the ISSN
  // weight-based dose engine output and any active overrides. Coach can
  // set/clear an override per row.
  const supplementsQuery = useQuery<{
    items: Array<{
      id: number;
      name: string | null;
      dose: string | null;
      schedule: string | null;
      timing: string | null;
      supplementKey: string | null;
      loadingStartDate: string | null;
      overrideDailyDoseG: number | null;
      overrideReason: string | null;
      overrideSetBy: string | null;
      overrideSetAt: string | null;
      isActive: boolean | null;
      dosing: {
        supplementKey: string;
        displayName: string;
        dailyDoseG: number;
        phase: "loading" | "maintenance" | "single";
        loadingDaysTotal: number;
        loadingDaysRemaining: number;
        formula: string;
        schedule: { label: string; amount: string; note?: string }[];
        evidenceNote: string;
        overridden: boolean;
        warnings: string[];
      } | null;
    }>;
    context: {
      hasBodyWeight: boolean;
      bodyWeightKg: number | null;
      isTrainingDayToday: boolean;
    };
  }>({
    queryKey: ["/api/coach/clients", clientId, "supplements"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/supplements`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load client supplements");
      return res.json();
    },
    enabled: Boolean(clientId),
  });

  const [supplementOverrides, setSupplementOverrides] = useState<Record<number, { dose: string; reason: string }>>({});
  const updateSupplementDosingMutation = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: Record<string, unknown> }) => {
      const res = await apiRequest("PATCH", `/api/coach/clients/${clientId}/supplements/${id}/dosing`, body);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "supplements"] });
      toast({ title: "Dose updated" });
    },
    onError: (e: Error) => toast({
      title: "Failed to update dose",
      description: e.message,
      variant: "destructive",
    }),
  });

  // Tier → color map for the badge / accent border. Hard Stop reuses crimson
  // but the badge layer renders an extra solid-fill chip to distinguish it.
  const BIOMARKER_TIER_COLOR: Record<BiomarkerTier, string> = {
    green: C.emerald,
    yellow: C.volt,
    orange: C.amber,
    red: C.crimson,
    hard_stop: C.crimson,
  };

  function openBiomarkerDialog() {
    setBmDate(todayKey());
    // Carry forward last-known sex so coaches don't re-pick it every visit.
    const lastSex = biomarkerTriageQuery.data?.latest?.sex as ("male" | "female" | null | undefined);
    setBmSex(lastSex ?? "");
    setBmFreeT(""); setBmCort(""); setBmFerritin(""); setBmVitD(""); setBmHsCrp(""); setBmHgb(""); setBmNotes("");
    setBmOpen(true);
  }

  function openNutritionModeDialog() {
    const p = data?.profile;
    setNmMode((p?.nutritionMode as "standard" | "recomp" | "postpartum_lactating" | null) ?? "standard");
    setNmFfm(p?.fatFreeMassLb != null ? String(p.fatFreeMassLb) : "");
    setNmStage((p?.lactationStage as "exclusive" | "partial" | "weaning" | null) ?? "exclusive");
    setNmPattern(Array.isArray(p?.trainingDayPattern) && p!.trainingDayPattern!.length === 7
      ? (p!.trainingDayPattern as boolean[])
      : [true, true, true, true, false, true, false]);
    setNutritionModeOpen(true);
  }

  const updateCustomExercise = (i: number, field: keyof CustomExercise, value: string | number) => {
    setCustomExercises(prev => prev.map((ex, idx) => idx === i ? { ...ex, [field]: value } : ex));
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 max-w-lg mx-auto text-center pt-16">
        <Users className="h-10 w-10 text-[var(--t4)] mx-auto mb-3" />
        <p className="text-sm text-[var(--t4)] mb-4">Client not found or not in your roster.</p>
        <VoltBtn onClick={() => setLocation("/coach")} data-testid="button-back-coach">Back to Dashboard</VoltBtn>
      </div>
    );
  }

  const { profile, displayName, avatarUrl, pathway, latestAdaptation, recentWorkouts, recentSetLogs, recentCheckIns, recentBodyComp, recentNutrition, activeProgram, stats, energyAvailability, shiftStatus } = data;
  const recentSwaps = data.recentSwaps ?? [];
  const shiftSeverity = shiftStatus?.disruption?.severity ?? "none";
  const shiftColor = shiftSeverity === "severe" ? C.crimson : shiftSeverity === "mild" ? C.amber : C.t4;
  const eaTier = energyAvailability?.tier;
  const eaRiskColor = eaTier === "low_clinical" ? C.crimson : eaTier === "reduced" ? C.amber : C.t4;
  const eaRiskLabel = eaTier === "low_clinical" ? "EA RISK" : eaTier === "reduced" ? "EA WATCH" : null;

  const totalCaloriesToday = recentNutrition
    .filter(n => n.logDate === todayKey())
    .reduce((s, n) => s + n.calories, 0);

  const activeAssignments = assignments?.filter(a => a.isActive) ?? [];
  const pastAssignments = assignments?.filter(a => !a.isActive) ?? [];

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      <div className="flex items-center gap-3 pt-2">
        <IconBtn aria-label="Back" onClick={() => setLocation("/coach")} data-testid="button-back-coach">
          <ArrowLeft className="h-5 w-5" strokeWidth={1.6} />
        </IconBtn>
        <div className="w-10 h-10 rounded-full bg-[color-mix(in_srgb,var(--volt)_10%,transparent)] flex items-center justify-center shrink-0 overflow-hidden">
          {avatarUrl ? (
            <img src={avatarUrl} alt={displayName || "Client"} className="w-10 h-10 object-cover" loading="lazy" />
          ) : (
            <Users className="h-5 w-5 text-[var(--volt)]" />
          )}
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-black tracking-tight" data-testid="text-client-name">
            {displayName || profile?.name || "Client"}
          </h1>
          <p className="text-xs text-[var(--t4)]" data-testid="text-client-goal">
            {profile?.age && `${profile.age} yrs · `}
            {profile && GOAL_PROFILES[goalOfProfile(profile)].label}
            {/* The secondary goal in force, as she and her AI coaches read it:
                none on a clinical pathway or on top of return to activity. */}
            {(() => { const sec = profile ? secondaryGoalOf(profile) : null; return sec ? ` + ${GOAL_PROFILES[sec].label.toLowerCase()}` : ""; })()}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {pathway && PATHWAYS[pathway] && (
            <Pill
              color={PATHWAYS[pathway].color}
              bg={`${PATHWAYS[pathway].color}1F`}
              style={{ fontSize: 10 }}
            >
              <span data-testid="badge-client-pathway">{PATHWAYS[pathway].label}</span>
            </Pill>
          )}
          {eaRiskLabel && (
            <Pill
              color={eaRiskColor}
              bg={`${eaRiskColor}1F`}
              style={{ fontSize: 10 }}
            >
              <AlertTriangle className="h-3 w-3" strokeWidth={1.8} />
              <span data-testid="badge-client-ea-risk">
                {eaRiskLabel}{energyAvailability?.ea != null ? ` · ${energyAvailability.ea}` : ""}
              </span>
            </Pill>
          )}
          {(shiftStatus?.currentShiftLabel || shiftSeverity !== "none") && (
            <Pill
              color={shiftColor}
              bg={`${shiftColor}1F`}
              style={{ fontSize: 10 }}
            >
              <span data-testid="badge-client-shift">
                {shiftStatus?.currentShiftLabel ? `On Shift · ${shiftStatus.currentShiftLabel}` : "Circadian"}
                {shiftSeverity !== "none" ? ` · ${shiftSeverity}` : ""}
              </span>
            </Pill>
          )}
          {activeProgram?.programName && (
            <Pill color={C.t2} bg={C.ink3} style={{ fontSize: 10, textTransform: "none", letterSpacing: 0 }}>
              <Dumbbell className="h-3 w-3" strokeWidth={1.6} />
              {activeProgram.programName}
            </Pill>
          )}
        </div>
      </div>

      {shiftStatus?.disruption && shiftStatus.disruption.severity !== "none" && (
        <div
          data-testid="card-client-shift-disruption"
          style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${shiftColor}`, marginTop: 8 }}
        >
          <div className="p-3.5 flex items-start gap-3">
            <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: `${shiftColor}1F` }}>
              <AlertTriangle className="h-4 w-4" style={{ color: shiftColor }} />
            </div>
            <div className="flex-1 min-w-0">
              <div style={{ fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase", color: shiftColor, fontWeight: 800 }}>
                Shift adaptation · {shiftStatus.disruption.severity}
              </div>
              <div style={{ color: C.t1, fontSize: 13, marginTop: 4, lineHeight: 1.4 }} data-testid="text-client-shift-reasons">
                {shiftStatus.disruption.reasons.join(" ") || "Training and macros are retiming around the shift window."}
              </div>
              {(shiftStatus.disruption.swapHeavyAxial || shiftStatus.disruption.retimeMacros) && (
                <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                  {shiftStatus.disruption.swapHeavyAxial && (
                    <Pill color={shiftColor} bg={`${shiftColor}1F`} style={{ fontSize: 10 }}>
                      <span data-testid="badge-client-shift-axial-swap">Heavy axial → machine/unilateral</span>
                    </Pill>
                  )}
                  {shiftStatus.disruption.retimeMacros && (
                    <Pill color={shiftColor} bg={`${shiftColor}1F`} style={{ fontSize: 10 }}>
                      <span data-testid="badge-client-shift-macros">Nutrition retimed to shift window</span>
                    </Pill>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {latestAdaptation && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.amber}` }} data-testid="card-client-latest-adaptation">
          <div className="p-3.5 flex items-start gap-3">
            <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0" style={{ background: tint(C.amber, 13) }}>
              <Sparkles className="h-4 w-4" style={{ color: C.amber }} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest" style={{ color: C.amber }} data-testid="text-client-adaptation-label">
                Today: {ADAPTED_SESSION_LABELS[latestAdaptation.type as AdaptedSessionType] || "Adapted"}
              </p>
              <p className="text-[11px] text-[var(--t4)] mt-0.5 leading-snug" data-testid="text-client-adaptation-reason">
                {latestAdaptation.reason}
              </p>
            </div>
          </div>
        </div>
      )}

      <CoachSynthesisBanner clientId={clientId} />

      <div className="grid grid-cols-4 gap-2" data-testid="grid-client-stats">
        <StatBox label="Sessions" value={stats.totalWorkouts} icon={Dumbbell} color={C.volt} />
        <StatBox label="Avg Sleep" value={stats.avgSleep ? stats.avgSleep.toFixed(1) : null} unit="h" icon={Moon} color={C.sapphire} />
        <StatBox label="Avg Mood" value={stats.avgMood ? moodLabel(Math.round(stats.avgMood)) : null} icon={Heart} color={C.emerald} />
        <StatBox label="Calories" value={totalCaloriesToday || null} unit="cal" icon={Flame} color={C.amber} />
      </div>

      <ClientNsvStrip clientId={clientId} />

      {profile && <ClientTrainingGoalCard clientId={clientId} profile={profile} name={displayName || profile.name || "Your client"} coachUserId={data?.rel?.coachUserId ?? null} />}

      <ClientGoalsPanel clientId={clientId} />

      <div className="w-full" data-testid="tabs-client-detail">
      <div className="grid grid-cols-3 gap-1.5 mb-3">
        {(["plan","biometrics","auto-progression"] as const).map(t => {
          const labels: Record<typeof t, string> = { plan: "Plan", biometrics: "Biometrics", "auto-progression": "Progression" };
          const active = activeTab === t;
          return (
            <button
              key={t}
              onClick={() => setActiveTab(t)}
              data-testid={`tab-${t}`}
              style={{
                background: active ? "var(--volt)" : "transparent",
                color: active ? "var(--ink)" : "var(--t2)",
                border: active ? "none" : "1px solid var(--seam)",
                borderRadius: 8, padding: "8px 10px",
                fontFamily: "var(--font-display)", fontWeight: 700,
                letterSpacing: "0.05em", textTransform: "uppercase",
                fontSize: 11, cursor: "pointer",
              }}
            >
              {labels[t]}
            </button>
          );
        })}
      </div>

      {activeTab === "auto-progression" && (
      <div className="space-y-4 mt-0">
        <ClientAutoProgression clientUserId={clientId} />
      </div>
      )}

      {activeTab === "biometrics" && (
      <div className="space-y-4 mt-0">
        <ClientParqClearanceCard clientId={clientId} />
        <ClientParqClearanceHistory clientId={clientId} />
        <ClientReadinessCard clientId={clientId} />
        <ClientTrainingEmphasisCard clientId={clientId} />
        <ClientBiometricsCard clientId={clientId} />
        {WEARABLES_ENABLED && <ClientGhostModeCard clientId={clientId} />}
        <ClientAnthropometryCard clientId={clientId} />
        <ClientHealthFlagsCard clientId={clientId} />
        <ClientAssessmentsSection clientId={clientId} />
        <ClientPainLogSection clientId={clientId} />
      {/* Task #273 — Churn-risk drill-down panel. Renders the latest snapshot
          (recomputed inline if older than 6h server-side) with the four
          behavioural signals broken out so the coach can see exactly which
          adherence dimension dropped vs the client's own historical median. */}
      <div data-testid="section-churn-risk" style={{ marginBottom: 24 }}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Churn Risk</h3>
        </div>
        {churnRiskQuery.isLoading ? (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}><div className="p-4"><Skeleton className="h-20 w-full" /></div></div>
        ) : churnRiskQuery.data ? (
          (() => {
            const r = churnRiskQuery.data;
            const accent = r.insufficientData
              ? C.t5
              : r.riskLevel === "high"
                ? C.crimson
                : r.riskLevel === "medium"
                  ? C.amber
                  : C.emerald;
            const levelLabel = r.insufficientData ? "Insufficient data" : r.riskLevel.toUpperCase();
            return (
              <div
                data-testid="card-churn-risk"
                style={{
                  background: C.ink2,
                  border: `1px solid ${C.seam}`,
                  borderLeft: `3px solid ${accent}`,
                }}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          data-testid="badge-churn-level"
                          style={{
                            background: accent,
                            color: r.insufficientData ? C.t1 : C.ink,
                            borderRadius: 4,
                            padding: "3px 8px",
                            fontSize: 10,
                            fontWeight: 800,
                            letterSpacing: 1.5,
                            textTransform: "uppercase",
                            fontFamily: "var(--font-sans)",
                          }}
                        >
                          {levelLabel}
                        </span>
                        <span
                          data-testid="text-churn-score"
                          style={{
                            color: C.t4,
                            fontSize: 11,
                            fontFamily: "var(--font-sans)",
                          }}
                        >
                          Score {r.score}/8
                        </span>
                      </div>
                      <p style={{ color: C.t3, fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>
                        {r.insufficientData
                          ? "Not enough history yet — need at least 28 days of activity to compare against the client's own baseline."
                          : "14-day rolling adherence vs this client's own historical median across four behavioural signals."}
                      </p>
                    </div>
                    {r.computedAt && (
                      <span style={{ color: C.t5, fontSize: 10, fontFamily: "var(--font-sans)" }}>
                        Updated {new Date(r.computedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 8 }}>
                    {r.signals.map((sig) => {
                      const sigColor = sig.severity === "severe"
                        ? C.crimson
                        : sig.severity === "moderate"
                          ? C.amber
                          : C.t4;
                      return (
                        <div
                          key={sig.key}
                          data-testid={`signal-${sig.key}`}
                          style={{
                            background: C.ink3,
                            border: `1px solid ${tint(sigColor, 28)}`,
                            borderLeft: `2px solid ${sigColor}`,
                            borderRadius: 6,
                            padding: 10,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 9,
                              fontWeight: 700,
                              letterSpacing: 1.5,
                              textTransform: "uppercase",
                              color: sigColor,
                              fontFamily: "var(--font-sans)",
                            }}
                          >
                            {sig.label}
                          </div>
                          <div
                            style={{
                              color: C.t1,
                              fontFamily: "var(--font-display)",
                              fontWeight: 700,
                              fontSize: 18,
                              marginTop: 4,
                            }}
                          >
                            {sig.recentCount}
                            <span style={{ color: C.t4, fontSize: 11, marginLeft: 4, fontWeight: 500 }}>
                              vs {sig.historicalMedian.toFixed(0)} med
                            </span>
                          </div>
                          <p style={{ color: C.t3, fontSize: 11, marginTop: 4, lineHeight: 1.4 }}>
                            {sig.detail}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 16 }}>
            <p style={{ color: C.t4, fontSize: 12 }}>No churn-risk snapshot available yet.</p>
          </div>
        )}
      </div>

      {/* Task #266: Biomarker Triage card. Coach manually enters Free T,
          cortisol, ferritin, 25(OH)D, hs-CRP and hemoglobin per date. The
          server derives a 5-tier Free T:C tier and athletic-optimal
          micronutrient flags; we render the latest tier with color-coded chip
          + a coach action line, and let the coach drill into history. */}
      <div data-testid="section-biomarker-triage">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Biomarker Triage</h3>
          <div className="flex items-center gap-2">
            {/* Task #344 — quick path for the coach to upload a DEXA / RMR /
                VO₂max / blood-panel report on behalf of this client. The
                lab-uploads page reads ?clientId= and writes back into the
                client's body-comp / VO₂ / biomarker tables. */}
            <GhostBtn
              style={{ padding: "6px 10px", fontSize: 11 }}
              onClick={() => { window.location.href = `/lab-uploads?clientId=${encodeURIComponent(clientId)}`; }}
              data-testid="link-lab-uploads"
            >
              Upload lab report
            </GhostBtn>
            <GhostBtn style={{ padding: "6px 10px", fontSize: 11 }} onClick={openBiomarkerDialog} data-testid="button-add-biomarker-panel">
              <Plus className="h-3 w-3" strokeWidth={1.6} />Add panel
            </GhostBtn>
          </div>
        </div>

        {biomarkerTriageQuery.isLoading ? (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}><div className="p-4"><Skeleton className="h-20 w-full" /></div></div>
        ) : biomarkerTriageQuery.data?.triage && biomarkerTriageQuery.data.latest ? (
          (() => {
            const latest = biomarkerTriageQuery.data!.latest!;
            const triage = biomarkerTriageQuery.data!.triage!;
            const tierColor = BIOMARKER_TIER_COLOR[triage.tier];
            return (
              <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${tierColor}` }} data-testid="card-biomarker-latest">
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Pill
                        color={triage.tier === "hard_stop" ? C.ink : tierColor}
                        bg={triage.tier === "hard_stop" ? tierColor : undefined}
                        style={triage.tier === "hard_stop" ? { textTransform: "uppercase", fontWeight: 800, letterSpacing: "0.1em" } : undefined}
                      >
                        <span data-testid="badge-biomarker-tier">{triage.tierLabel}</span>
                      </Pill>
                      {triage.tcRatio != null && (
                        <span className="text-[10px] text-[var(--t4)]" data-testid="text-tc-ratio">
                          T:C ratio <span className="tabular-nums font-bold text-[var(--t2)]">{triage.tcRatio.toFixed(2)}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[var(--t4)]" data-testid="text-biomarker-lab-date">Lab date {latest.labDate}</p>
                  </div>

                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-[var(--t4)] mb-1">Recommended action</p>
                    <p className="text-xs leading-snug" data-testid="text-biomarker-action">{triage.recommendedAction}</p>
                    <p className="text-[10px] text-[var(--t4)] mt-1 leading-snug" data-testid="text-biomarker-rationale">{triage.rationale}</p>
                  </div>

                  {triage.micronutrientFlags.length > 0 && (
                    <div className="border-t pt-3" style={{ borderColor: C.seam }}>
                      <p className="text-[10px] uppercase tracking-widest text-[var(--t4)] mb-2">Micronutrient panel</p>
                      <div className="grid grid-cols-2 gap-2">
                        {triage.micronutrientFlags.map((f) => {
                          // Status → color: green (optimal) / volt-yellow (watch) /
                          // amber (low) / crimson (deficient/high). "unknown"
                          // shouldn't actually appear because the compute
                          // module only emits a flag when the value is set.
                          const statusColor =
                            f.status === "optimal" ? C.emerald
                            : f.status === "watch" ? C.volt
                            : f.status === "low" ? C.amber
                            : f.status === "deficient" ? C.crimson
                            : f.status === "high" ? C.crimson
                            : C.t4;
                          return (
                            <div
                              key={f.key}
                              className="p-2"
                              style={{ background: C.ink, border: `1px solid ${C.seam}`, borderRadius: 6 }}
                              data-testid={`card-micronutrient-${f.key}`}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">{f.label}</p>
                                <span
                                  className="text-[9px] font-bold uppercase"
                                  style={{ color: statusColor }}
                                  data-testid={`status-micronutrient-${f.key}`}
                                >
                                  {f.status === "optimal" ? "OK" : f.status}
                                </span>
                              </div>
                              <p className="text-sm font-bold tabular-nums" data-testid={`value-micronutrient-${f.key}`}>
                                {f.value} <span className="text-[10px] font-normal text-[var(--t4)]">{f.unit}</span>
                              </p>
                              <p className="text-[10px] text-[var(--t4)] mt-1 leading-snug">{f.note}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {latest.notes && (
                    <p className="text-[10px] text-[var(--t4)] italic border-t pt-2" style={{ borderColor: C.seam }} data-testid="text-biomarker-notes">"{latest.notes}"</p>
                  )}

                  {biomarkerPanelsQuery.data && biomarkerPanelsQuery.data.length > 1 && (
                    <div className="border-t pt-2" style={{ borderColor: C.seam }}>
                      <button
                        type="button"
                        onClick={() => setBmShowHistory((v) => !v)}
                        className="text-[10px] uppercase tracking-widest text-[var(--t4)] flex items-center gap-1"
                        data-testid="button-toggle-biomarker-history"
                      >
                        {bmShowHistory ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        Panel history ({biomarkerPanelsQuery.data.length})
                      </button>
                      {bmShowHistory && (
                        <div className="mt-2 space-y-1">
                          {biomarkerPanelsQuery.data.map((p) => (
                            <div key={p.id} className="flex items-center justify-between text-[11px]" data-testid={`row-biomarker-panel-${p.id}`}>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="tabular-nums text-[var(--t2)]">{p.labDate}</span>
                                {p.freeTestosteroneNgDl != null && p.cortisolUgDl != null && p.cortisolUgDl > 0 && (
                                  <span className="text-[var(--t4)]">T:C {(p.freeTestosteroneNgDl / p.cortisolUgDl).toFixed(2)}</span>
                                )}
                                {p.ferritinNgMl != null && <span className="text-[var(--t4)]">Fer {p.ferritinNgMl}</span>}
                                {p.vitaminDNgMl != null && <span className="text-[var(--t4)]">VitD {p.vitaminDNgMl}</span>}
                                {p.hsCrpMgL != null && <span className="text-[var(--t4)]">CRP {p.hsCrpMgL}</span>}
                                {p.hemoglobinGDl != null && <span className="text-[var(--t4)]">Hgb {p.hemoglobinGDl}</span>}
                              </div>
                              <IconBtn
                                onClick={() => {
                                  if (window.confirm(`Delete panel from ${p.labDate}?`)) {
                                    deleteBiomarkerMutation.mutate(p.id);
                                  }
                                }}
                                disabled={deleteBiomarkerMutation.isPending}
                                data-testid={`button-delete-biomarker-panel-${p.id}`}
                                title="Delete panel"
                              >
                                <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                              </IconBtn>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-biomarker-empty">
            <div className="p-4 text-xs text-[var(--t4)] text-center">
              No lab panels recorded yet. Use "Add panel" to enter Free T, cortisol and micronutrient values.
            </div>
          </div>
        )}
      </div>

      {/* Task #415 — Healthspan trajectory section. Renders the longitudinal
          biomarker cards (VO2 max, ApoB, hs-CRP, BMD, RMR, lipids) with the
          longevity-optimal target line for any client tracked, regardless
          of pathway. Hidden when the client has no biomarker_history rows
          so it never adds noise to non-longevity coaching. */}
      <HealthspanCoachSection clientId={clientId} />

      {/* Task #344 — Embedded "Lab History" so the coach can see every
          DEXA / RMR / VO₂max / blood-panel upload right inside the client
          detail view. The full review/confirm/delete flow still lives on
          /lab-uploads?clientId=… (deep-linked via the row "Open" button
          and the section "View all" link). */}
      <div data-testid="section-lab-history">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Lab History</h3>
          <GhostBtn
            style={{ padding: "6px 10px", fontSize: 11 }}
            onClick={() => { window.location.href = `/lab-uploads?clientId=${encodeURIComponent(clientId)}`; }}
            data-testid="link-lab-history-view-all"
          >
            View all
          </GhostBtn>
        </div>
        {labReportsQuery.isLoading ? (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}><div className="p-4"><Skeleton className="h-16 w-full" /></div></div>
        ) : labReportsQuery.data && labReportsQuery.data.length > 0 ? (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
            <ul className="divide-y" style={{ borderColor: C.seam }}>
              {labReportsQuery.data.slice(0, 6).map((r) => {
                const typeLabel: Record<LabReportRow["type"], string> = {
                  dexa: "DEXA",
                  rmr: "RMR",
                  vo2max: "VO₂max",
                  blood_panel: "Blood panel",
                };
                const dateLabel = r.testDate || (r.confirmedAt ?? r.createdAt ?? "").slice(0, 10) || "—";
                return (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5" data-testid={`row-lab-history-${r.id}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: C.t2 }} data-testid={`text-lab-history-type-${r.id}`}>
                          {typeLabel[r.type]}
                        </span>
                        <Pill
                          color={r.status === "confirmed" ? C.ink : C.t3}
                          bg={r.status === "confirmed" ? "#9bd34a" : undefined}
                          style={{ fontSize: 9, padding: "1px 6px" }}
                        >
                          <span data-testid={`badge-lab-history-status-${r.id}`}>{r.status === "confirmed" ? "Confirmed" : "Draft"}</span>
                        </Pill>
                        <span className="text-[10px] text-[var(--t4)]" data-testid={`text-lab-history-date-${r.id}`}>{dateLabel}</span>
                      </div>
                      {r.fileName && (
                        <div className="mt-0.5 truncate text-[10px]" style={{ color: C.t4 }} data-testid={`text-lab-history-file-${r.id}`}>
                          {r.fileName}
                        </div>
                      )}
                    </div>
                    <GhostBtn
                      style={{ padding: "4px 8px", fontSize: 10 }}
                      onClick={() => { window.location.href = `/lab-uploads?clientId=${encodeURIComponent(clientId)}`; }}
                      data-testid={`button-lab-history-open-${r.id}`}
                    >
                      Open
                    </GhostBtn>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-lab-history-empty">
            <div className="p-4 text-xs text-[var(--t4)] text-center">
              No lab uploads yet. Use "Upload lab report" above to add a DEXA, RMR, VO₂max or blood panel.
            </div>
          </div>
        )}
      </div>

      {/* Task #272 — Supplement dosing for this client. Lists the athlete's
          stack with the engine-recommended dose alongside any active
          override, plus inline coach controls to set/clear an override. */}
      <div data-testid="section-client-supplements">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Supplement Dosing</h3>
          {supplementsQuery.data?.context.bodyWeightKg != null && (
            <span className="text-[10px] text-[var(--t4)]" data-testid="text-supplement-context-weight">
              {supplementsQuery.data.context.bodyWeightKg.toFixed(1)} kg ·
              {supplementsQuery.data.context.isTrainingDayToday ? " training day" : " rest day"}
            </span>
          )}
        </div>
        {supplementsQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : supplementsQuery.data && supplementsQuery.data.items.length > 0 ? (
          <div className="space-y-2">
            {!supplementsQuery.data.context.hasBodyWeight && (
              <div
                className="p-3 text-[11px]"
                style={{
                  background: tint(C.amber, 0.1),
                  border: `1px solid ${tint(C.amber, 0.3)}`,
                  color: C.amber,
                }}
                data-testid="banner-coach-supplements-no-weight"
              >
                Athlete has no body weight on file — weight-based doses (mg/kg) cannot be computed.
              </div>
            )}
            {supplementsQuery.data.items.map((s) => {
              const draft = supplementOverrides[s.id] ?? {
                dose: s.overrideDailyDoseG != null ? String(s.overrideDailyDoseG) : "",
                reason: s.overrideReason ?? "",
              };
              const setDraft = (patch: Partial<typeof draft>) =>
                setSupplementOverrides((p) => ({ ...p, [s.id]: { ...draft, ...patch } }));
              const isFreeForm = !s.dosing;
              const overrideActive = !!s.dosing?.overridden;
              return (
                <div
                  key={s.id}
                  style={{
                    background: C.ink2,
                    border: `1px solid ${overrideActive ? tint(C.amber, 0.4) : C.seam}`,
                    padding: 12,
                  }}
                  data-testid={`card-coach-supplement-${s.id}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold" data-testid={`text-supplement-name-${s.id}`}>
                        {s.name ?? "—"}
                      </span>
                      <span className="text-[10px] text-[var(--t4)] uppercase tracking-wider">
                        {s.supplementKey ?? "free-form"}
                        {s.isActive === false ? " · inactive" : ""}
                      </span>
                    </div>
                    {s.dosing && (
                      <div className="text-right">
                        <div className="text-base font-bold" data-testid={`text-supplement-dose-${s.id}`}>
                          {s.dosing.dailyDoseG} g
                          <span className="text-[10px] font-medium text-[var(--t4)]">/day</span>
                        </div>
                        <div className="text-[10px] text-[var(--t4)] uppercase tracking-wider">
                          {s.dosing.phase}
                          {s.dosing.phase === "loading" && s.dosing.loadingDaysRemaining > 0
                            ? ` · ${s.dosing.loadingDaysRemaining}d left`
                            : ""}
                        </div>
                      </div>
                    )}
                  </div>
                  {s.dosing && (
                    <p className="text-[10px] text-[var(--t4)] font-mono mb-2" data-testid={`text-supplement-formula-${s.id}`}>
                      {s.dosing.formula}
                    </p>
                  )}
                  {s.dosing?.warnings.map((w, i) => (
                    <p
                      key={i}
                      className="text-[11px] mb-1"
                      style={{ color: C.amber }}
                      data-testid={`text-supplement-warning-${s.id}-${i}`}
                    >
                      {w}
                    </p>
                  ))}
                  {overrideActive && (
                    <p className="text-[10px] text-[var(--t4)] mb-2" data-testid={`text-supplement-override-meta-${s.id}`}>
                      Override active — set by {s.overrideSetBy ?? "unknown"}
                      {s.overrideReason ? ` · "${s.overrideReason}"` : ""}
                    </p>
                  )}
                  {!isFreeForm && (
                    <div className="flex gap-2 items-end mt-2">
                      <div className="flex-1">
                        <FormLabel className="text-[10px] text-[var(--t4)]">Override dose (g)</FormLabel>
                        <Input
                          type="number"
                          inputMode="decimal"
                          value={draft.dose}
                          onChange={(e) => setDraft({ dose: e.target.value })}
                          placeholder="Leave blank to use formula"
                          className="h-8 text-xs"
                          data-testid={`input-coach-override-dose-${s.id}`}
                        />
                      </div>
                      <div className="flex-1">
                        <FormLabel className="text-[10px] text-[var(--t4)]">Reason</FormLabel>
                        <Input
                          value={draft.reason}
                          onChange={(e) => setDraft({ reason: e.target.value })}
                          placeholder="e.g. GI tolerance"
                          className="h-8 text-xs"
                          data-testid={`input-coach-override-reason-${s.id}`}
                        />
                      </div>
                      <GhostBtn
                        style={{ padding: "6px 10px", fontSize: 11 }}
                        onClick={() => {
                          const trimmed = draft.dose.trim();
                          const overrideDailyDoseG = trimmed === "" ? null : Number(trimmed);
                          if (trimmed !== "" && (!Number.isFinite(overrideDailyDoseG!) || overrideDailyDoseG! < 0)) {
                            toast({ title: "Enter a valid dose in grams", variant: "destructive" });
                            return;
                          }
                          updateSupplementDosingMutation.mutate({
                            id: s.id,
                            body: {
                              overrideDailyDoseG,
                              overrideReason: overrideDailyDoseG == null ? null : (draft.reason.trim() || null),
                            },
                          });
                        }}
                        disabled={updateSupplementDosingMutation.isPending}
                        data-testid={`button-coach-save-override-${s.id}`}
                      >
                        {draft.dose.trim() === "" ? "Use formula" : "Save"}
                      </GhostBtn>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{ background: C.ink2, border: `1px solid ${C.seam}` }}
            data-testid="card-coach-supplements-empty"
          >
            <div className="p-4 text-xs text-[var(--t4)] text-center">
              Athlete has not added any supplements yet.
            </div>
          </div>
        )}
      </div>

      {/* Task #277 — Rehab progression card. Visible whenever the
          athlete is on the Rehab pathway: shows the engine's current
          next-session decision (advance / hold / regress + load %)
          alongside the pain check-in history that drove it. */}
      {rehabProgressionQuery.data?.isRehab && (
        <div data-testid="section-rehab-progression">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Rehab Progression</h3>
          </div>
          {(() => {
            const d = rehabProgressionQuery.data!.decision;
            const accent = d.decision === "advance" ? C.emerald : d.decision === "regress" ? C.crimson : C.t4;
            const sign = d.loadChangePct > 0 ? "+" : "";
            return (
              <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${accent}` }} data-testid="card-rehab-decision">
                <div className="p-4 space-y-2">
                  <div className="flex items-baseline gap-3 flex-wrap">
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 22, color: accent, letterSpacing: "0.05em", textTransform: "uppercase" }} data-testid="text-coach-rehab-decision">
                      Next session: {d.decision}
                    </span>
                    {d.loadChangePct !== 0 && (
                      <span className="text-xs text-[var(--t2)]" data-testid="text-coach-rehab-load">{sign}{d.loadChangePct}% load</span>
                    )}
                    {d.restDays > 0 && (
                      <span className="text-xs font-bold" style={{ color: C.amber }} data-testid="text-coach-rehab-rest">{d.restDays} rest day{d.restDays === 1 ? "" : "s"}</span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--t3)] leading-relaxed" data-testid="text-coach-rehab-reasoning">{d.reasoning}</p>
                </div>
              </div>
            );
          })()}

          <div className="mt-3" style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
            <div className="p-4">
              <div className="text-xs uppercase tracking-widest text-[var(--t4)] mb-2">24-h Pain Check-ins</div>
              {rehabProgressionQuery.data!.checkins.length === 0 ? (
                <div className="text-xs text-[var(--t4)]" data-testid="text-rehab-empty">No pain check-ins logged yet.</div>
              ) : (
                <ul className="space-y-1" data-testid="list-rehab-checkins">
                  {rehabProgressionQuery.data!.checkins.slice(0, 8).map(c => (
                    <li key={c.id} className="flex items-center gap-3 text-xs" data-testid={`row-rehab-checkin-${c.id}`}>
                      <span className="text-[var(--t4)] tabular-nums" style={{ minWidth: 90 }}>
                        {c.recordedAt ? new Date(c.recordedAt).toLocaleDateString() : "—"}
                      </span>
                      <span style={{
                        color: c.painLevel > 2 || c.painDuringSession ? C.crimson : C.emerald,
                        fontWeight: 700, minWidth: 38,
                      }}>
                        {c.painLevel}/10
                      </span>
                      {c.painDuringSession && <span className="text-[var(--t4)]">(during session)</span>}
                      {c.notes && <span className="text-[var(--t3)] truncate">— {c.notes}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Automatic plan changes: what the engines changed, the rule, and the data behind it. */}
      {(planChangesQuery.data?.length ?? 0) > 0 && (
        <div data-testid="section-plan-changes">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Automatic plan changes</h3>
          </div>
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
            {planChangesQuery.data!.map((c, i) => (
              <details key={c.id} data-testid={`row-plan-change-${c.id}`}
                style={{ padding: "10px 16px", borderTop: i ? `1px solid ${C.seam}` : "none" }}>
                <summary style={{ cursor: "pointer", fontSize: 13, color: C.t1, listStyle: "none", display: "flex", gap: 10, justifyContent: "space-between" }}>
                  <span style={{ minWidth: 0 }}>{c.change}</span>
                  <span style={{ flex: "0 0 auto", fontSize: 11, color: C.t3 }}>
                    {new Date(c.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                </summary>
                <div style={{ marginTop: 6, fontSize: 11, color: C.t3, lineHeight: 1.5 }}>
                  <div>Rule: {c.rule} · {c.domain}</div>
                  <pre style={{ margin: "4px 0 0", whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "var(--font-data, ui-monospace, monospace)", fontSize: 10.5 }}>
                    {JSON.stringify(c.trigger, null, 1)}
                  </pre>
                </div>
              </details>
            ))}
          </div>
        </div>
      )}

      {/* Task #269 — Rehab sub-pathway picker. Always rendered when the
          athlete is on the Rehab pathway so the coach can flip between
          generic rehab, post-ACL (also forces ACL protocol on), and
          postpartum-DRA tracker. */}
      {rehabProgressionQuery.data?.isRehab && (
        <div data-testid="section-rehab-pathway-picker">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Rehab Sub-Pathway</h3>
          </div>
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
            <div className="p-4 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {([
                  ["none",            "None (clear sub-pathway)"],
                  ["post-acl",        "Post-ACL"],
                  ["postpartum-dra",  "Postpartum DRA"],
                  ["tendinopathy",    "Tendinopathy (pain-monitoring)"],
                  ["general",         "General rehab overlay"],
                ] as const).map(([val, lbl]) => {
                  const active = (draPhaseQuery.data?.rehabPathway ?? "none") === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      data-testid={`button-rehab-pathway-${val}`}
                      disabled={setRehabPathwayMutation.isPending}
                      onClick={() => setRehabPathwayMutation.mutate(val)}
                      style={{
                        padding: "8px 10px", textAlign: "left",
                        background: active ? tint(C.volt, 12) : C.ink,
                        border: `1px solid ${active ? tint(C.volt, 35) : C.seam}`,
                        color: active ? C.volt : C.t2,
                        fontSize: 12, fontWeight: active ? 700 : 500,
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--t4)] leading-relaxed">
                Choose the protocol overlay for this athlete. Post-ACL also forces the ACL Return-to-Sport gate on. Postpartum DRA enrols at Phase 1 and surfaces the four-phase tracker below.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Task #269 — Postpartum DRA phase tracker. Renders only when the
          athlete is on the postpartum-dra sub-pathway. Shows the current
          phase, allowed / avoid families, a coach-gated promotion modal
          with the three-criteria checklist, and the chronological audit
          trail. */}
      {rehabProgressionQuery.data?.isRehab && draPhaseQuery.data?.rehabPathway === "postpartum-dra" && (
        <div data-testid="section-dra-tracker">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Postpartum DRA Tracker</h3>
            <div className="flex gap-2">
              {draPhaseQuery.data.draPhase != null && draPhaseQuery.data.draPhase < 4 && (
                <GhostBtn
                  data-testid="button-dra-promote-open"
                  style={{ padding: "6px 8px", fontSize: 10 }}
                  onClick={() => setDraPromoteOpen(true)}
                >
                  Promote →
                </GhostBtn>
              )}
              {draPhaseQuery.data.draPhase != null && draPhaseQuery.data.draPhase > 1 && (
                <GhostBtn
                  data-testid="button-dra-regress"
                  style={{ padding: "6px 8px", fontSize: 10, borderColor: tint(C.amber, 40), color: C.amber }}
                  disabled={draPhaseMutation.isPending}
                  onClick={() => {
                    const cur = draPhaseQuery.data!.draPhase!;
                    if (window.confirm(`Regress this athlete from Phase ${cur} to Phase ${cur - 1}?`)) {
                      draPhaseMutation.mutate({ action: "regress", toPhase: cur - 1 });
                    }
                  }}
                >
                  ← Regress
                </GhostBtn>
              )}
            </div>
          </div>

          {draPhaseQuery.data.currentDef ? (
            <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.volt}` }} data-testid="card-dra-current">
              <div className="p-4 space-y-3">
                <div>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color: C.volt, letterSpacing: "0.05em", textTransform: "uppercase" }} data-testid="text-dra-phase-label">
                    {draPhaseQuery.data.currentDef.label}
                  </div>
                  <p className="text-xs text-[var(--t3)] leading-relaxed mt-1" data-testid="text-dra-entry-goal">{draPhaseQuery.data.currentDef.entryGoal}</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div data-testid="dra-allowed-families">
                    <div className="text-[10px] uppercase tracking-widest text-[var(--t4)] mb-1">Allowed</div>
                    <ul className="text-[11px] text-[var(--t2)] space-y-1 list-disc pl-4">
                      {draPhaseQuery.data.currentDef.allowedFamilies.map((f, i) => (
                        <li key={i} data-testid={`text-dra-allowed-${i}`}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <div data-testid="dra-avoid-families">
                    <div className="text-[10px] uppercase tracking-widest text-[var(--t4)] mb-1">Avoid</div>
                    <ul className="text-[11px] text-[var(--t2)] space-y-1 list-disc pl-4">
                      {draPhaseQuery.data.currentDef.avoidFamilies.map((f, i) => (
                        <li key={i} data-testid={`text-dra-avoid-${i}`}>{f}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-dra-empty">
              <div className="p-4 text-xs text-[var(--t4)] text-center">
                Athlete is on the postpartum-DRA pathway but no phase has been set yet.
              </div>
            </div>
          )}

          {draPhaseQuery.data.history.length > 0 && (
            <div className="mt-3" style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
              <div className="p-4">
                <div className="text-xs uppercase tracking-widest text-[var(--t4)] mb-2">Phase History</div>
                <ul className="space-y-1" data-testid="list-dra-history">
                  {draPhaseQuery.data.history.slice(0, 8).map(h => (
                    <li key={h.id} className="flex items-center gap-3 text-xs" data-testid={`row-dra-history-${h.id}`}>
                      <span className="text-[var(--t4)] tabular-nums" style={{ minWidth: 90 }}>
                        {h.recordedAt ? new Date(h.recordedAt).toLocaleDateString() : "—"}
                      </span>
                      <span style={{ color: h.action === "promote" ? C.emerald : h.action === "regress" ? C.amber : C.t2, fontWeight: 700 }}>
                        {h.action.toUpperCase()}
                      </span>
                      <span className="text-[var(--t2)]">
                        {h.fromPhase != null ? `P${h.fromPhase}→` : ""}P{h.toPhase}
                      </span>
                      {h.note && <span className="text-[var(--t3)] truncate">— {h.note}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Promotion modal — gates advance with the three-criteria
              checklist server-side too. Local state mirrors the API
              shape so we can preview "missing" feedback in the toast. */}
          {draPromoteOpen && draPhaseQuery.data.draPhase != null && draPhaseQuery.data.currentDef && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ background: "rgba(0,0,0,0.7)" }}
              data-testid="modal-dra-promote"
              onClick={(e) => { if (e.target === e.currentTarget) setDraPromoteOpen(false); }}
            >
              <div
                className="w-full max-w-md p-5 space-y-4"
                style={{ background: C.ink, border: `1px solid ${C.seam}` }}
              >
                <div>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color: C.volt, letterSpacing: "0.05em", textTransform: "uppercase" }}>
                    Promote → Phase {draPhaseQuery.data.draPhase + 1}
                  </div>
                  <p className="text-xs text-[var(--t3)] mt-1">Confirm all three criteria before advancing.</p>
                </div>
                <div className="space-y-2">
                  {draPhaseQuery.data.currentDef.promotionCriteria.map(c => {
                    const checked = c.key === "noDoming" ? draNoDoming : c.key === "controlledIap" ? draControlledIap : draNoSymptom;
                    const setter = c.key === "noDoming" ? setDraNoDoming : c.key === "controlledIap" ? setDraControlledIap : setDraNoSymptom;
                    return (
                      <label key={c.key} className="flex items-start gap-2 text-xs text-[var(--t2)] cursor-pointer" data-testid={`label-dra-criterion-${c.key}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setter(e.target.checked)}
                          data-testid={`input-dra-criterion-${c.key}`}
                          className="mt-0.5"
                        />
                        <span>{c.label}</span>
                      </label>
                    );
                  })}
                </div>
                <div>
                  <FormLabel className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Coach note (optional)</FormLabel>
                  <Textarea data-testid="textarea-dra-note" value={draNote} onChange={(e) => setDraNote(e.target.value)} rows={2} />
                </div>
                <div className="flex gap-2">
                  <GhostBtn data-testid="button-dra-promote-cancel" style={{ flex: 1 }} onClick={() => setDraPromoteOpen(false)}>Cancel</GhostBtn>
                  <VoltBtn
                    data-testid="button-dra-promote-confirm"
                    style={{ flex: 1 }}
                    disabled={draPhaseMutation.isPending || !(draNoDoming && draControlledIap && draNoSymptom)}
                    onClick={() => draPhaseMutation.mutate({
                      action: "promote",
                      toPhase: draPhaseQuery.data!.draPhase! + 1,
                      criteriaConfirmed: { noDoming: draNoDoming, controlledIap: draControlledIap, noSymptomRegression: draNoSymptom },
                      note: draNote.trim() || undefined,
                    })}
                  >
                    {draPhaseMutation.isPending ? "Saving…" : "Confirm Promotion"}
                  </VoltBtn>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Task #277 — ACL Return-to-Sport gate card. Always rendered so
          the coach can flip the protocol on without navigating away.
          When enabled, shows the LSI/H:Q gate status, history, an
          inline test-entry form, and the H:Q risk multiplier note. */}
      <div data-testid="section-acl-protocol">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">ACL Return-to-Sport</h3>
          <label className="flex items-center gap-2 text-xs text-[var(--t3)]" data-testid="toggle-acl-protocol-label">
            <input
              type="checkbox"
              data-testid="toggle-acl-protocol"
              checked={!!aclTestsQuery.data?.aclProtocol}
              disabled={aclProtocolMutation.isPending}
              onChange={(e) => aclProtocolMutation.mutate(e.target.checked)}
            />
            ACL protocol
          </label>
        </div>

        {aclTestsQuery.data?.aclProtocol ? (
          <>
            {(() => {
              const g = aclTestsQuery.data!.gate;
              const accent = g.unlocked ? C.emerald : C.amber;
              return (
                <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${accent}` }} data-testid="card-acl-gate-coach">
                  <div className="p-4 space-y-3">
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <span style={{ fontFamily: "var(--font-display)", fontSize: 20, color: accent, letterSpacing: "0.05em", textTransform: "uppercase" }} data-testid="text-acl-gate-status">
                        {g.unlocked ? "Gate met — jump/run/agility unlocked" : "Gate not met — jump/run/agility locked"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div data-testid="metric-coach-lsi">
                        <div className="text-[10px] uppercase tracking-widest text-[var(--t4)]">LSI (hop test)</div>
                        <div style={{ color: g.lsi.pass ? C.emerald : C.t2, fontFamily: "var(--font-display)", fontSize: 22 }}>
                          {g.lsi.value != null ? `${g.lsi.value.toFixed(0)}%` : "—"}
                          <span className="text-[10px] text-[var(--t4)] ml-1">/ ≥{g.lsi.threshold}%</span>
                        </div>
                      </div>
                      <div data-testid="metric-coach-hq">
                        <div className="text-[10px] uppercase tracking-widest text-[var(--t4)]">H:Q ratio (60°/s)</div>
                        <div style={{ color: g.hq.pass ? C.emerald : C.t2, fontFamily: "var(--font-display)", fontSize: 22 }}>
                          {g.hq.value != null ? `${g.hq.value.toFixed(0)}%` : "—"}
                          <span className="text-[10px] text-[var(--t4)] ml-1">/ ≥{g.hq.threshold}%</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs leading-relaxed p-3 rounded" style={{ background: C.ink, border: `1px solid ${C.seam}`, color: C.t2 }} data-testid="text-hq-risk-note">
                      <AlertTriangle className="inline h-3 w-3 mr-1" style={{ color: C.amber }} />
                      {g.hqRiskNote}
                    </div>
                    {!g.unlocked && g.checklist.length > 0 && (
                      <ul className="text-xs text-[var(--t3)] space-y-1 list-disc pl-4" data-testid="list-coach-acl-checklist">
                        {g.checklist.map((line, i) => <li key={i} data-testid={`text-coach-acl-checklist-${i}`}>{line}</li>)}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="mt-3" style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
              <div className="p-4 space-y-3">
                <div className="text-xs uppercase tracking-widest text-[var(--t4)]">Record Test Result</div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FormLabel className="text-[10px] uppercase tracking-widest text-[var(--t4)]">LSI %</FormLabel>
                    <Input
                      data-testid="input-acl-lsi"
                      value={aclLsiInput}
                      onChange={(e) => setAclLsiInput(e.target.value)}
                      placeholder="e.g. 92"
                      inputMode="decimal"
                    />
                  </div>
                  <div>
                    <FormLabel className="text-[10px] uppercase tracking-widest text-[var(--t4)]">H:Q ratio %</FormLabel>
                    <Input
                      data-testid="input-acl-hq"
                      value={aclHqInput}
                      onChange={(e) => setAclHqInput(e.target.value)}
                      placeholder="e.g. 62"
                      inputMode="decimal"
                    />
                  </div>
                  <div className="col-span-2">
                    <FormLabel className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Hop test type (optional)</FormLabel>
                    <Input
                      data-testid="input-acl-hop-type"
                      value={aclHopTypeInput}
                      onChange={(e) => setAclHopTypeInput(e.target.value)}
                      placeholder="single-leg, triple, crossover, 6m timed…"
                    />
                  </div>
                  <div className="col-span-2">
                    <FormLabel className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Notes (optional)</FormLabel>
                    <Textarea
                      data-testid="textarea-acl-notes"
                      value={aclNotesInput}
                      onChange={(e) => setAclNotesInput(e.target.value)}
                      rows={2}
                    />
                  </div>
                </div>
                <VoltBtn
                  data-testid="button-record-acl-test"
                  disabled={recordAclTestMutation.isPending}
                  onClick={() => recordAclTestMutation.mutate()}
                >
                  {recordAclTestMutation.isPending ? "Saving…" : "Save Test"}
                </VoltBtn>
              </div>
            </div>

            {aclTestsQuery.data!.tests.length > 0 && (
              <div className="mt-3" style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
                <div className="p-4">
                  <div className="text-xs uppercase tracking-widest text-[var(--t4)] mb-2">Test History</div>
                  <ul className="space-y-1" data-testid="list-acl-tests">
                    {aclTestsQuery.data!.tests.slice(0, 8).map(t => (
                      <li key={t.id} className="flex items-center gap-3 text-xs" data-testid={`row-acl-test-${t.id}`}>
                        <span className="text-[var(--t4)] tabular-nums" style={{ minWidth: 90 }}>
                          {t.recordedAt ? new Date(t.recordedAt).toLocaleDateString() : "—"}
                        </span>
                        {t.lsiPercent != null && (
                          <span className="text-[var(--t2)]">LSI {t.lsiPercent.toFixed(0)}%{t.hopTestType ? ` (${t.hopTestType})` : ""}</span>
                        )}
                        {t.hqRatioPercent != null && (
                          <span className="text-[var(--t2)]">H:Q {t.hqRatioPercent.toFixed(0)}%</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </>
        ) : (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-acl-disabled">
            <div className="p-4 text-xs text-[var(--t4)] text-center">
              ACL Return-to-Sport protocol off. Toggle on to start tracking LSI hop tests + H:Q strength ratios; jump/run/agility movements stay locked in the program builder until both clear (LSI ≥ 90%, H:Q ≥ 60%).
            </div>
          </div>
        )}
      </div>
      </div>
      )}

      {activeTab === "plan" && (
      <div className="space-y-4 mt-0">
        {/* Task #300 — State machine sub-program block. Surfaces the
            engine's current key, label, rationale, gates, and tags so
            the coach sees exactly what auto-routing has done before
            they assign new work. Pulled from the same /api/state-machine/me
            endpoint the athlete dashboard uses, fetched per-client. */}
        <CoachClientSubProgramBlock clientId={clientId} />
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Assignments</h3>
          <div className="flex flex-wrap gap-2 min-w-0">
            <GhostBtn style={{ padding: "6px 8px", fontSize: 10, borderColor: tint(C.orchid, 40), color: C.orchid }} onClick={() => setShowCheckinDialog(true)} data-testid="button-send-checkin">
              <Calendar className="h-3 w-3" strokeWidth={1.6} /> Check-In
            </GhostBtn>
            <GhostBtn style={{ padding: "6px 8px", fontSize: 10, borderColor: tint(C.sapphire, 40), color: C.sapphire }} onClick={() => setLocation("/coach/form-audit")} data-testid="button-form-audits">
              <Sparkles className="h-3 w-3" strokeWidth={1.6} /> Form Audits
            </GhostBtn>
            {/* Per-client cue library editor. */}
            <GhostBtn
              style={{ padding: "6px 8px", fontSize: 10, borderColor: tint(C.volt, 40), color: C.volt }}
              onClick={() => setLocation(`/coach/client/${clientId}/cues`)}
              data-testid="button-voice-cues"
            >
              <Volume2 className="h-3 w-3" strokeWidth={1.6} /> Voice Cues
            </GhostBtn>
            <GhostBtn style={{ padding: "6px 8px", fontSize: 10 }} onClick={() => setShowCustomDialog(true)} data-testid="button-assign-custom">
              <Plus className="h-3 w-3" strokeWidth={1.6} /> Custom
            </GhostBtn>
            <VoltBtn style={{ padding: "6px 10px", fontSize: 10 }} onClick={() => setShowProgramDialog(true)} data-testid="button-assign-program">
              <Dumbbell className="h-3 w-3" strokeWidth={1.6} /> Assign Program
            </VoltBtn>
          </div>
        </div>

        {activeAssignments.length > 0 ? (
          <div className="space-y-2">
            {activeAssignments.map(a => (
              <div key={a.id} style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.volt}` }} data-testid={`card-assignment-${a.id}`}>
                <div className="p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        {a.programId ? (
                          <Dumbbell className="h-3.5 w-3.5 shrink-0" style={{ color: C.volt }} />
                        ) : (
                          <ClipboardList className="h-3.5 w-3.5 shrink-0" style={{ color: C.amber }} />
                        )}
                        <p className="text-sm font-semibold truncate" data-testid={`text-assignment-name-${a.id}`}>
                          {a.programName || "Custom Workout"}
                        </p>
                      </div>
                      {a.note && <p className="text-[10px] text-[var(--t4)] italic">"{a.note}"</p>}
                      {a.customWorkoutJson?.exercises && (
                        <p className="text-[10px] text-[var(--t4)] mt-0.5">
                          {a.customWorkoutJson.exercises.length} exercise{a.customWorkoutJson.exercises.length !== 1 ? "s" : ""}
                        </p>
                      )}
                      <p className="text-[9px] text-[var(--t4)] mt-1">Assigned {formatDate(a.assignedAt)}</p>
                    </div>
                    <IconBtn aria-label="Remove assignment"
                      style={{ width: 28, height: 28, color: C.t4 }}
                      onClick={() => deactivateMutation.mutate(a.id)}
                      disabled={deactivateMutation.isPending}
                      data-testid={`button-remove-assignment-${a.id}`}
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </IconBtn>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[var(--t4)] text-center py-3" data-testid="text-no-assignments">No active assignments — use the buttons above to assign a program or custom workout.</p>
        )}
      </div>

      {/* Weekly check-in history */}
      {checkinHistory && checkinHistory.length > 0 && (
        <div data-testid="section-checkin-history">
          <button
            onClick={() => setShowCheckinHistory(v => !v)}
            className="w-full flex items-center justify-between mb-2"
            style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }}
            data-testid="button-toggle-checkin-history"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] flex items-center gap-1.5">
              <Calendar className="h-3 w-3" style={{ color: C.orchid }} />
              Check-in History
              <span style={{ color: C.orchid, fontFamily: "var(--font-display)", fontWeight: 700 }}>
                ({checkinHistory.length})
              </span>
            </h3>
            {showCheckinHistory
              ? <ChevronUp className="h-3.5 w-3.5 text-[var(--t4)]" />
              : <ChevronDown className="h-3.5 w-3.5 text-[var(--t4)]" />
            }
          </button>
          {showCheckinHistory && (() => {
            const responded = checkinHistory.filter(ci => ci.response);
            const adherenceVals = responded.map(ci => ci.response?.adherenceScore ?? null).reverse();
            const energyVals = responded.map(ci => ci.response?.energyScore ?? null).reverse();
            const weightVals = responded.map(ci => ci.response?.bodyWeightLb ?? null).reverse();
            return (
              <div className="space-y-2">
                {responded.length >= 2 && (
                  <div
                    data-testid="section-checkin-trends"
                    style={{
                      background: C.ink2, border: `1px solid ${C.seam}`,
                      borderRadius: 8, padding: "10px 12px",
                    }}
                  >
                    <div style={{ color: C.t5, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase", fontFamily: "var(--font-sans)", marginBottom: 8 }}>Trends ({responded.length} check-ins)</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                      {[
                        { label: "Adherence", vals: adherenceVals, color: C.volt },
                        { label: "Energy", vals: energyVals, color: C.emerald },
                        { label: "Weight (lbs)", vals: weightVals, color: C.sapphire },
                      ].map(t => (
                        <div key={t.label} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                          <span style={{ color: C.t5, fontSize: 9, fontFamily: "var(--font-sans)" }}>{t.label}</span>
                          <Sparkline values={t.vals} color={t.color} width={72} height={22} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {checkinHistory.slice(0, 8).map(ci => {
                  const statusColor = ci.status === "responded" ? C.emerald : ci.status === "pending" ? C.amber : C.t4;
                  const statusLabel = ci.status === "responded" ? "Responded" : ci.status === "pending" ? "Pending" : "Dismissed";
                  return (
                    <div key={ci.id} style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${statusColor}` }} data-testid={`card-checkin-${ci.id}`}>
                      <div className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold" style={{ color: C.t2 }}>{formatDate(ci.sentAt)}</span>
                          <span style={{
                            background: `color-mix(in srgb, ${statusColor} 13%, transparent)`,
                            color: statusColor, borderRadius: 4, padding: "1px 6px",
                            fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase",
                          }}>{statusLabel}</span>
                        </div>
                        {ci.customNote && (
                          <p className="text-[11px] text-[var(--t4)] italic">Note: "{ci.customNote}"</p>
                        )}
                        {ci.response && (
                          <>
                            <div className="grid grid-cols-3 gap-2 pt-1">
                              {[
                                { label: "Adherence", val: ci.response.adherenceScore, color: C.volt, suffix: "/5" },
                                { label: "Energy", val: ci.response.energyScore, color: C.emerald, suffix: "/5" },
                                { label: "Weight", val: ci.response.bodyWeightLb, color: C.sapphire, suffix: " lbs" },
                              ].map(m => (
                                <div key={m.label} className="text-center p-2 rounded" style={{ background: C.ink4 }}>
                                  <div style={{ color: m.color, fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700 }}>
                                    {m.val != null ? `${m.val}${m.suffix}` : "—"}
                                  </div>
                                  <div style={{ color: C.t5, fontSize: 9 }}>{m.label}</div>
                                </div>
                              ))}
                            </div>
                            {ci.response.notes && (
                              <p className="text-[11px] text-[var(--t4)]">"{ci.response.notes}"</p>
                            )}
                            {ci.response.photoUrl && (
                              <img
                                src={ci.response.photoUrl}
                                alt="Progress photo"
                                data-testid={`img-checkin-photo-${ci.id}`}
                                style={{
                                  width: "100%", maxHeight: 160, objectFit: "cover",
                                  borderRadius: 6, border: `1px solid ${C.seam}`, marginTop: 4,
                                }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {activeProgram && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-active-program">
          <div className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Dumbbell className="h-3.5 w-3.5" style={{ color: C.volt }} /> Active Program
              </h3>
            </div>
            <p className="text-base font-semibold" data-testid="text-program-name">{activeProgram.programName}</p>
            <p className="text-xs text-[var(--t4)]">Week {activeProgram.currentWeek} · Day {activeProgram.currentDay}</p>
          </div>
        </div>
      )}

      {recentSwaps.length > 0 && (
        <div data-testid="panel-recent-swaps">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] mb-3">Equipment-aware swaps</h3>
          <div className="space-y-2">
            {recentSwaps.slice(0, 6).map(s => {
              const ctx = s.equipmentContext;
              return (
                <div
                  key={s.id}
                  className="p-3"
                  style={{ background: C.ink2, border: `1px solid ${C.seam}` }}
                  data-testid={`row-swap-${s.id}`}
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-sm font-medium" data-testid={`text-swap-pair-${s.id}`}>
                        {s.originalExerciseName ?? "—"} → <span style={{ color: C.volt }}>{s.replacementExerciseName ?? "—"}</span>
                      </p>
                      <p className="text-[10px] text-[var(--t4)] mt-0.5">
                        {formatDate(s.createdAt)}
                        {ctx?.environmentName && <> · Env: <span className="font-medium">{ctx.environmentName}</span></>}
                        {typeof ctx?.loadAdjustmentLb === "number" && ctx.loadAdjustmentLb > 0 && (
                          <> · Suggested {ctx.loadAdjustmentLb} lb</>
                        )}
                        {ctx?.reasonCode && <> · {String(ctx.reasonCode).replace(/_/g, " ")}</>}
                      </p>
                      {ctx?.equipment && ctx.equipment.length > 0 && (
                        <p className="text-[10px] text-[var(--t4)]/80 mt-0.5" data-testid={`text-swap-equipment-${s.id}`}>
                          Equipment: {ctx.equipment.join(", ")}
                        </p>
                      )}
                      {s.reason && <p className="text-[10px] text-[var(--t4)]/80 italic mt-0.5">"{s.reason}"</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Task #419 — Commitment Contract panel for this client */}
      <CommitmentContractCoachPanel clientUserId={clientId} />

      {recentWorkouts.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] mb-3">Recent Workouts</h3>
          <div className="space-y-2">
            {recentWorkouts.slice(0, 5).map((w) => {
              const setGroup = recentSetLogs.find(sg => sg.workoutLogId === w.id);
              const completedSets = setGroup?.sets.filter(s => s.completed) ?? [];
              const isExpanded = expandedWorkoutId === w.id;
              return (
                <div key={w.id} style={{ background: C.ink2, border: `1px solid ${isExpanded ? C.volt : C.seam}`, transition: "border-color 0.15s" }} data-testid={`card-workout-${w.id}`}>
                  <div className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Dumbbell className="h-4 w-4" style={{ color: C.volt }} />
                        <div>
                          <p className="text-sm font-medium">{formatDate(w.completedAt)}</p>
                          {w.duration && <p className="text-[10px] text-[var(--t4)]">{w.duration} min</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {completedSets.length > 0 && (
                          <span className="text-[10px] text-[var(--t4)] tabular-nums" data-testid={`text-sets-${w.id}`}>
                            {completedSets.length} sets
                          </span>
                        )}
                        <button
                          onClick={() => setExpandedWorkoutId(isExpanded ? null : w.id)}
                          style={{ background: "transparent", border: "none", cursor: "pointer", color: C.t4, display: "flex", alignItems: "center", gap: 3, padding: "2px 4px", borderRadius: 4 }}
                          data-testid={`button-expand-workout-${w.id}`}
                          aria-label={isExpanded ? "Collapse breakdown" : "View breakdown"}
                        >
                          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: isExpanded ? C.volt : C.t4 }}>
                            {isExpanded ? "Hide" : "Breakdown"}
                          </span>
                          {isExpanded
                            ? <ChevronUp className="h-3 w-3" style={{ color: C.volt }} />
                            : <ChevronDown className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>
                    {!isExpanded && completedSets.length > 0 && (
                      <div className="space-y-1 pl-6">
                        {completedSets.slice(0, 4).map((s, i) => (
                          <div key={s.id} className="flex items-center gap-2 text-[11px]" data-testid={`row-set-${s.id}`}>
                            <span className="text-[var(--t4)] w-4 text-right tabular-nums">{i + 1}.</span>
                            <span className="font-medium tabular-nums">
                              {s.weight ? `${showLb(s.weight)} lbs` : "BW"} × {s.reps ?? "—"} reps
                            </span>
                            {s.rpe && <span className="text-[var(--t4)]">RPE {s.rpe}</span>}
                          </div>
                        ))}
                        {completedSets.length > 4 && (
                          <p className="text-[10px] text-[var(--t4)] pl-4">+{completedSets.length - 4} more sets</p>
                        )}
                      </div>
                    )}
                    {isExpanded && <WorkoutBreakdownPanel workoutLogId={w.id} clientId={clientId} />}
                    {w.notes && <p className="text-[10px] text-[var(--t4)] pl-6 italic">{w.notes}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {recentCheckIns.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] mb-3">Recovery Check-ins</h3>
          <div className="space-y-2">
            {recentCheckIns.slice(0, 5).map((c) => (
              <div key={c.id} style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid={`card-checkin-${c.id}`}>
                <div className="p-3.5">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs text-[var(--t4)]">{formatDate(c.recordedAt)}</p>
                    {c.mood && <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: C.t3 }}>{moodLabel(c.mood)}</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {c.sleepHours != null && (
                      <div>
                        <p className="text-sm font-bold tabular-nums">{c.sleepHours}h</p>
                        <p className="text-[9px] text-[var(--t4)]">Sleep</p>
                      </div>
                    )}
                    {c.stressLevel != null && (
                      <div>
                        <p className="text-sm font-bold tabular-nums">{c.stressLevel}/5</p>
                        <p className="text-[9px] text-[var(--t4)]">Stress</p>
                      </div>
                    )}
                    {c.sorenessLevel != null && (
                      <div>
                        <p className="text-sm font-bold tabular-nums">{c.sorenessLevel}/5</p>
                        <p className="text-[9px] text-[var(--t4)]">Soreness</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {recentBodyComp.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] mb-3">Body Composition</h3>
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
            <div className="p-4">
              <div className="space-y-2">
                {recentBodyComp.slice(0, 3).map((b) => (
                  <div key={b.id} className="flex items-center justify-between" data-testid={`row-bodycomp-${b.id}`}>
                    <p className="text-xs text-[var(--t4)]">{formatDate(b.recordedAt)}</p>
                    <div className="flex gap-4">
                      {b.weight && (
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums">{showLb(b.weight)} lbs</p>
                        </div>
                      )}
                      {b.bodyFatPercent && (
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums">{b.bodyFatPercent}%</p>
                          <p className="text-[9px] text-[var(--t4)]">BF%</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Task #279 — Lactation & DRA triage card. Surfaces breastfeeding
          status, months postpartum, lactation kcal/protein add, and the
          last 5 doming/sinking flags so the coach can see where the
          athlete is sitting in the postpartum return. Only renders for
          athletes on the postpartum pathway. */}
      {pathway === "postpartum" && (
        <PostpartumTriageCard clientId={clientId} profile={profile} />
      )}

      {/* Task #275 — Hypertrophy autoreg card. Renders only for athletes
          on the hypertrophy pathway. Surfaces APRE adoption across the
          active program, a one-click "Tag main lifts with APRE-10" action,
          and the live creatine phase + recommended dose so the coach can
          see at a glance what's autoregulating and where supplementation
          stands. */}
      {pathway === "hypertrophy" && (
        <HypertrophyAutoregCard clientId={clientId} />
      )}

      {/* Task #265: Nutrition mode + EA snapshot card */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Nutrition Pathway</h3>
          <GhostBtn style={{ padding: "6px 10px", fontSize: 11 }} onClick={openNutritionModeDialog} data-testid="button-edit-nutrition-mode">
            <Pencil className="h-3 w-3" strokeWidth={1.6} />Configure
          </GhostBtn>
        </div>
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-nutrition-mode">
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Mode</p>
                <p className="text-sm font-bold" data-testid="text-nutrition-mode">
                  {profile?.nutritionMode === "recomp" ? "Body Recomposition"
                    : profile?.nutritionMode === "postpartum_lactating" ? "Postpartum / Lactating"
                    : "Standard"}
                </p>
                {profile?.nutritionMode === "postpartum_lactating" && profile?.lactationStage && (
                  <p className="text-[10px] text-[var(--t4)] capitalize" data-testid="text-lactation-stage">{profile.lactationStage}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Fat-Free Mass</p>
                <p className="text-sm font-bold tabular-nums" data-testid="text-ffm">
                  {profile?.fatFreeMassLb ? `${profile.fatFreeMassLb} lb` : "Not set"}
                </p>
              </div>
            </div>
            {energyAvailability && (
              <div className="border-t pt-3" style={{ borderColor: C.seam }}>
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Energy Availability (7-day)</p>
                  <span
                    className="text-[10px] font-bold uppercase"
                    style={{ color: eaTier === "low_clinical" ? C.crimson : eaTier === "reduced" ? C.amber : eaTier === "optimal" ? C.emerald : C.t4 }}
                    data-testid="text-ea-tier"
                  >
                    {eaTier === "low_clinical" ? "Low EA" : eaTier === "reduced" ? "Reduced" : eaTier === "optimal" ? "Optimal" : "Insufficient data"}
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span
                    className="text-2xl font-black tabular-nums"
                    style={{ color: eaTier === "low_clinical" ? C.crimson : eaTier === "reduced" ? C.amber : eaTier === "optimal" ? C.emerald : C.t4 }}
                    data-testid="text-ea-number"
                  >
                    {energyAvailability.ea != null ? energyAvailability.ea.toFixed(1) : "—"}
                  </span>
                  <span className="text-[10px] text-[var(--t4)]">kcal / kg FFM / day</span>
                </div>
                <p className="text-[10px] text-[var(--t4)] mt-1 leading-snug" data-testid="text-ea-coach-note">
                  {energyAvailability.recommendation}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Recent Nutrition</h3>
          <GhostBtn style={{ padding: "6px 10px", fontSize: 11 }} onClick={() => setTrainerMealOpen(true)} data-testid="button-trainer-log-meal">
            <Plus className="h-3 w-3" strokeWidth={1.6} />Log meal
          </GhostBtn>
        </div>
        {recentNutrition.length > 0 ? (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}>
            <div className="p-4">
              <div className="space-y-2">
                {recentNutrition.slice(0, 5).map((n) => (
                  <div key={n.id} className="flex items-center justify-between" data-testid={`row-nutrition-${n.id}`}>
                    <div>
                      <p className="text-xs font-medium">{n.foodName}</p>
                      <p className="text-[10px] text-[var(--t4)]">{n.logDate}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold tabular-nums">{n.calories} kcal</p>
                      {n.proteinG && <p className="text-[9px] text-[var(--t4)]">{n.proteinG}g protein</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }}><div className="p-4 text-xs text-[var(--t4)] text-center">No nutrition logged yet.</div></div>
        )}
      </div>

      {pastAssignments.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] mb-3">Assignment History</h3>
          <div className="space-y-2">
            {pastAssignments.slice(0, 5).map(a => (
              <div key={a.id} className="opacity-70" style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid={`card-past-assignment-${a.id}`}>
                <div className="p-3 flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md flex items-center justify-center shrink-0" style={{ background: C.ink3 }}>
                    {a.programId ? <Dumbbell className="h-3 w-3 text-[var(--t4)]" /> : <ClipboardList className="h-3 w-3 text-[var(--t4)]" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{a.programName || "Custom Workout"}</p>
                    {a.note && <p className="text-[10px] text-[var(--t4)] italic truncate">"{a.note}"</p>}
                  </div>
                  <p className="text-[9px] text-[var(--t4)] shrink-0">{formatDate(a.assignedAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {recentWorkouts.length === 0 && recentCheckIns.length === 0 && recentBodyComp.length === 0 && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-no-data">
          <div className="p-8 text-center">
            <BarChart2 className="h-10 w-10 text-[var(--t4)] mx-auto mb-3" />
            <p className="text-sm font-medium mb-1">No data yet</p>
            <p className="text-xs text-[var(--t4)]">This client hasn't logged any activity yet. Share the app with them to get started.</p>
          </div>
        </div>
      )}

      <div data-testid="section-ai-insights">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4" style={{ color: C.orchid }} />
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">AI Insights</h3>
          </div>
          <VoltBtn
            style={{ padding: "6px 10px", fontSize: 10 }}
            onClick={() => generateReportMutation.mutate()}
            disabled={generateReportMutation.isPending}
            data-testid="button-generate-ai-report"
          >
            <Sparkles className="h-3 w-3" strokeWidth={1.6} />
            {generateReportMutation.isPending ? "Analyzing..." : "Generate Analysis"}
          </VoltBtn>
        </div>

        {generateReportMutation.isPending && (
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.orchid}` }} data-testid="card-ai-loading">
            <div className="p-6 text-center space-y-3">
              <div className="flex justify-center"><Dots color={C.orchid} /></div>
              <p className="text-sm font-medium">Analyzing 4 weeks of training data...</p>
              <p className="text-xs text-[var(--t4)]">GPT-4o is reviewing workouts, recovery, and nutrition</p>
            </div>
          </div>
        )}

        {selectedReport && !generateReportMutation.isPending && (
          <AiReportView
            report={selectedReport}
            clientId={clientId}
            editingNotes={editingNotes}
            setEditingNotes={setEditingNotes}
            onSaveNotes={(notes) => updateNotesMutation.mutate({ reportId: selectedReport.id, notes })}
            isSavingNotes={updateNotesMutation.isPending}
          />
        )}

        {!selectedReport && !generateReportMutation.isPending && aiReports && aiReports.length > 0 && (
          <div style={{ background: C.ink2, border: `1px dashed ${C.seam}` }} data-testid="card-no-selected-report">
            <div className="p-4 text-center">
              <p className="text-xs text-[var(--t4)]">
                {aiReports.length} past report{aiReports.length !== 1 ? "s" : ""} available.{" "}
                <button
                  className="hover:underline font-medium"
                  style={{ color: C.orchid }}
                  onClick={() => { setShowReportHistory(true); }}
                  data-testid="button-view-history"
                >
                  View history
                </button>
                {" "}or generate a new analysis.
              </p>
            </div>
          </div>
        )}

        {!selectedReport && !generateReportMutation.isPending && (!aiReports || aiReports.length === 0) && (
          <div style={{ background: C.ink2, border: `1px dashed ${C.seam}` }} data-testid="card-ai-empty">
            <div className="p-5 text-center space-y-2">
              <Sparkles className="h-6 w-6 mx-auto" style={{ color: tint(C.orchid, 60) }} />
              <p className="text-xs text-[var(--t4)]">No reports yet. Generate an AI analysis to get personalized coaching insights for this client.</p>
            </div>
          </div>
        )}

        {aiReports && aiReports.length > 0 && (
          <div className="mt-3">
            <button
              className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[var(--t4)] hover:text-[var(--t1)] transition-colors"
              onClick={() => setShowReportHistory(!showReportHistory)}
              data-testid="button-toggle-report-history"
            >
              {showReportHistory ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              Report History ({aiReports.length})
            </button>
            {showReportHistory && (
              <div className="mt-2 space-y-1.5">
                {aiReports.map(r => (
                  <button
                    key={r.id}
                    className="w-full text-left p-3 rounded-md transition-colors flex items-center justify-between hover-elevate"
                    style={{
                      background: selectedReport?.id === r.id ? tint(C.orchid, 13) : C.ink2,
                      border: `1px solid ${selectedReport?.id === r.id ? C.orchid : C.seam}`,
                    }}
                    onClick={() => { setSelectedReport(r); setEditingNotes(null); }}
                    data-testid={`button-select-report-${r.id}`}
                  >
                    <div>
                      <p className="text-xs font-semibold">
                        {r.generatedAt ? new Date(r.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Report"}
                      </p>
                      {r.coachNotes && <p className="text-[10px] text-[var(--t4)] truncate max-w-[200px] italic">"{r.coachNotes}"</p>}
                    </div>
                    <Brain className="h-4 w-4 shrink-0" style={{ color: C.orchid }} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog open={showProgramDialog} onOpenChange={setShowProgramDialog}>
        <DialogContent className="max-w-sm mx-auto max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assign Program</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              {programs?.map(p => (
                <button
                  key={p.id}
                  onClick={() => setSelectedProgramId(selectedProgramId === p.id ? null : p.id)}
                  className="w-full text-left p-3 rounded-md transition-colors hover-elevate"
                  style={{
                    background: selectedProgramId === p.id ? tint(C.volt, 13) : C.ink2,
                    border: `1px solid ${selectedProgramId === p.id ? C.volt : C.seam}`,
                  }}
                  data-testid={`button-select-program-${p.id}`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{p.name}</p>
                      <p className="text-[10px] text-[var(--t4)]">{p.totalWeeks} weeks · {p.daysPerWeek}x/week</p>
                    </div>
                    {selectedProgramId === p.id && <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: C.volt }} />}
                  </div>
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <FormLabel htmlFor="assign-note" className="text-xs">Coach Note (optional)</FormLabel>
              <Textarea
                id="assign-note"
                value={assignNote}
                onChange={e => setAssignNote(e.target.value)}
                placeholder="e.g. Focus on form this week, keep RPE under 7"
                className="text-sm resize-none"
                rows={3}
                data-testid="input-assign-note"
              />
            </div>
            <VoltBtn
              style={{ width: "100%" }}
              onClick={() => assignProgramMutation.mutate()}
              disabled={!selectedProgramId || assignProgramMutation.isPending}
              data-testid="button-confirm-assign-program"
            >
              {assignProgramMutation.isPending ? "Assigning..." : "Assign Program"}
            </VoltBtn>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showCustomDialog} onOpenChange={setShowCustomDialog}>
        <DialogContent className="max-w-sm mx-auto max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assign Custom Workout</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-3">
              {customExercises.map((ex, i) => (
                <div key={i} className="p-3 rounded-xl border border-[var(--seam)]/50 space-y-2" data-testid={`form-exercise-${i}`}>
                  <div className="flex items-center justify-between">
                    <FormLabel className="text-xs font-bold">Exercise {i + 1}</FormLabel>
                    {customExercises.length > 1 && (
                      <IconBtn aria-label="Remove exercise"
                        style={{ width: 24, height: 24, color: C.t4 }}
                        onClick={() => setCustomExercises(prev => prev.filter((_, idx) => idx !== i))}
                        data-testid={`button-remove-exercise-${i}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </IconBtn>
                    )}
                  </div>
                  <Input
                    value={ex.name}
                    onChange={e => updateCustomExercise(i, "name", e.target.value)}
                    placeholder="Exercise name"
                    className="text-sm h-8"
                    data-testid={`input-exercise-name-${i}`}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <FormLabel className="text-[10px] text-[var(--t4)]">Sets</FormLabel>
                      <Input
                        type="number"
                        value={ex.sets}
                        onChange={e => updateCustomExercise(i, "sets", Number(e.target.value))}
                        className="text-sm h-8"
                        min={1}
                        max={20}
                        data-testid={`input-exercise-sets-${i}`}
                      />
                    </div>
                    <div>
                      <FormLabel className="text-[10px] text-[var(--t4)]">Reps</FormLabel>
                      <Input
                        value={ex.reps}
                        onChange={e => updateCustomExercise(i, "reps", e.target.value)}
                        placeholder="8-10"
                        className="text-sm h-8"
                        data-testid={`input-exercise-reps-${i}`}
                      />
                    </div>
                    <div>
                      <FormLabel className="text-[10px] text-[var(--t4)]">RPE</FormLabel>
                      <Input
                        type="number"
                        value={ex.rpe}
                        onChange={e => updateCustomExercise(i, "rpe", Number(e.target.value))}
                        className="text-sm h-8"
                        min={1}
                        max={10}
                        data-testid={`input-exercise-rpe-${i}`}
                      />
                    </div>
                  </div>
                </div>
              ))}
              <GhostBtn
                style={{ width: "100%" }}
                onClick={() => setCustomExercises(prev => [...prev, { ...EMPTY_EXERCISE }])}
                data-testid="button-add-exercise"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.6} /> Add Exercise
              </GhostBtn>
            </div>
            <div className="space-y-1.5">
              <FormLabel htmlFor="custom-note" className="text-xs">Coach Note (optional)</FormLabel>
              <Textarea
                id="custom-note"
                value={customNote}
                onChange={e => setCustomNote(e.target.value)}
                placeholder="e.g. Focus on eccentric tempo, 3-second lowering"
                className="text-sm resize-none"
                rows={3}
                data-testid="input-custom-note"
              />
            </div>
            <VoltBtn
              style={{ width: "100%" }}
              onClick={() => assignCustomMutation.mutate()}
              disabled={assignCustomMutation.isPending || !customExercises.some(e => e.name.trim())}
              data-testid="button-confirm-assign-custom"
            >
              {assignCustomMutation.isPending ? "Assigning..." : "Assign Workout"}
            </VoltBtn>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={trainerMealOpen} onOpenChange={setTrainerMealOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Log meal for {displayName}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-[var(--t4)]">This meal will appear in the client's nutrition feed marked "Trainer logged".</p>
            <div><FormLabel htmlFor="tm-name">Food</FormLabel><Input id="tm-name" value={tmName} onChange={(e) => setTmName(e.target.value)} data-testid="input-trainer-meal-name" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><FormLabel htmlFor="tm-cal">Calories</FormLabel><Input id="tm-cal" type="number" value={tmCalories} onChange={(e) => setTmCalories(e.target.value)} data-testid="input-trainer-meal-calories" /></div>
              <div>
                <FormLabel htmlFor="tm-meal">Meal</FormLabel>
                <select id="tm-meal" value={tmMealType} onChange={(e) => setTmMealType(e.target.value)} className="w-full rounded-md border bg-[var(--ink)] px-3 py-2 text-sm" data-testid="select-trainer-meal-type">
                  {["Breakfast","Lunch","Dinner","Snack"].map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div><FormLabel htmlFor="tm-p">Protein g</FormLabel><Input id="tm-p" type="number" value={tmProtein} onChange={(e) => setTmProtein(e.target.value)} data-testid="input-trainer-meal-protein" /></div>
              <div><FormLabel htmlFor="tm-c">Carbs g</FormLabel><Input id="tm-c" type="number" value={tmCarbs} onChange={(e) => setTmCarbs(e.target.value)} data-testid="input-trainer-meal-carbs" /></div>
              <div><FormLabel htmlFor="tm-f">Fat g</FormLabel><Input id="tm-f" type="number" value={tmFat} onChange={(e) => setTmFat(e.target.value)} data-testid="input-trainer-meal-fat" /></div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GhostBtn onClick={() => setTrainerMealOpen(false)}>Cancel</GhostBtn>
            <VoltBtn
              onClick={() => trainerLogMealMutation.mutate()}
              disabled={!tmName || !tmCalories || trainerLogMealMutation.isPending}
              data-testid="button-trainer-meal-submit"
            >Log meal</VoltBtn>
          </div>
        </DialogContent>
      </Dialog>

      {/* Task #265: Nutrition Mode Dialog */}
      <Dialog open={nutritionModeOpen} onOpenChange={setNutritionModeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nutrition pathway · {displayName}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <FormLabel htmlFor="nm-mode">Mode</FormLabel>
              <select
                id="nm-mode"
                value={nmMode}
                onChange={(e) => setNmMode(e.target.value as "standard" | "recomp" | "postpartum_lactating")}
                className="w-full rounded-md border bg-[var(--ink)] px-3 py-2 text-sm"
                data-testid="select-nutrition-mode"
              >
                <option value="standard">Standard (default)</option>
                <option value="recomp">Body Recomposition (carb cycling)</option>
                <option value="postpartum_lactating">Postpartum / Lactating</option>
              </select>
            </div>
            <div>
              <FormLabel htmlFor="nm-ffm">Fat-Free Mass (lb)</FormLabel>
              <Input
                id="nm-ffm"
                type="number"
                step="0.1"
                value={nmFfm}
                onChange={(e) => setNmFfm(e.target.value)}
                placeholder="Required for EA calculation"
                data-testid="input-ffm"
              />
              <p className="text-[10px] text-[var(--t4)] mt-1">Used to compute Energy Availability (kcal/kg FFM/day).</p>
            </div>
            {nmMode === "recomp" && (
              <div>
                <FormLabel>Training day pattern</FormLabel>
                <div className="flex gap-1 mt-1">
                  {["M","T","W","T","F","S","S"].map((label, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setNmPattern(prev => prev.map((v, idx) => idx === i ? !v : v))}
                      className="flex-1 py-2 text-[11px] font-bold rounded-md border transition-colors"
                      style={{
                        background: nmPattern[i] ? `${C.volt}33` : C.ink3,
                        borderColor: nmPattern[i] ? C.volt : C.seam,
                        color: nmPattern[i] ? C.volt : C.t4,
                      }}
                      data-testid={`button-training-day-${i}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--t4)] mt-1">Training days: +40% carbs · Rest days: -40% carbs (energy balanced).</p>
              </div>
            )}
            {nmMode === "postpartum_lactating" && (
              <div>
                <FormLabel htmlFor="nm-stage">Lactation stage</FormLabel>
                <select
                  id="nm-stage"
                  value={nmStage}
                  onChange={(e) => setNmStage(e.target.value as "exclusive" | "partial" | "weaning")}
                  className="w-full rounded-md border bg-[var(--ink)] px-3 py-2 text-sm"
                  data-testid="select-lactation-stage"
                >
                  <option value="exclusive">Exclusive (+500 kcal)</option>
                  <option value="partial">Partial (+330 kcal)</option>
                  <option value="weaning">Weaning (no add)</option>
                </select>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GhostBtn onClick={() => setNutritionModeOpen(false)}>Cancel</GhostBtn>
            <VoltBtn
              onClick={() => updateNutritionModeMutation.mutate()}
              disabled={updateNutritionModeMutation.isPending}
              data-testid="button-save-nutrition-mode"
            >
              {updateNutritionModeMutation.isPending ? "Saving..." : "Save"}
            </VoltBtn>
          </div>
        </DialogContent>
      </Dialog>

      {/* Task #266: Biomarker panel entry dialog. All numeric fields are
          optional — at least one is required by the server. The displayed
          tier and micronutrient flags refresh from /biomarker-triage on save. */}
      <Dialog open={bmOpen} onOpenChange={setBmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Lab panel · {displayName}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-[var(--t4)]">Enter values from the latest blood draw. The Free T:C ratio drives the traffic-light tier; micronutrients are flagged against athletic-optimal ranges.</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FormLabel htmlFor="bm-date">Lab date</FormLabel>
                <Input id="bm-date" type="date" value={bmDate} onChange={(e) => setBmDate(e.target.value)} data-testid="input-biomarker-date" />
              </div>
              <div>
                <FormLabel htmlFor="bm-sex">Sex (for Hgb range)</FormLabel>
                <select
                  id="bm-sex"
                  value={bmSex}
                  onChange={(e) => setBmSex(e.target.value as "" | "male" | "female")}
                  className="w-full rounded-md border bg-[var(--ink)] px-3 py-2 text-sm"
                  data-testid="select-biomarker-sex"
                >
                  <option value="">—</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
              <div>
                <FormLabel htmlFor="bm-ft">Free T (ng/dL)</FormLabel>
                <Input id="bm-ft" type="number" inputMode="decimal" step="0.01" value={bmFreeT} onChange={(e) => setBmFreeT(e.target.value)} placeholder="e.g. 18" data-testid="input-biomarker-free-t" />
              </div>
              <div>
                <FormLabel htmlFor="bm-cort">Cortisol (µg/dL)</FormLabel>
                <Input id="bm-cort" type="number" inputMode="decimal" step="0.01" value={bmCort} onChange={(e) => setBmCort(e.target.value)} placeholder="e.g. 14" data-testid="input-biomarker-cortisol" />
              </div>
              <div>
                <FormLabel htmlFor="bm-fer">Ferritin (ng/mL)</FormLabel>
                <Input id="bm-fer" type="number" inputMode="decimal" step="0.1" value={bmFerritin} onChange={(e) => setBmFerritin(e.target.value)} data-testid="input-biomarker-ferritin" />
              </div>
              <div>
                <FormLabel htmlFor="bm-vd">Vitamin D 25(OH) (ng/mL)</FormLabel>
                <Input id="bm-vd" type="number" inputMode="decimal" step="0.1" value={bmVitD} onChange={(e) => setBmVitD(e.target.value)} data-testid="input-biomarker-vitamin-d" />
              </div>
              <div>
                <FormLabel htmlFor="bm-crp">hs-CRP (mg/L)</FormLabel>
                <Input id="bm-crp" type="number" inputMode="decimal" step="0.01" value={bmHsCrp} onChange={(e) => setBmHsCrp(e.target.value)} data-testid="input-biomarker-hs-crp" />
              </div>
              <div>
                <FormLabel htmlFor="bm-hgb">Hemoglobin (g/dL)</FormLabel>
                <Input id="bm-hgb" type="number" inputMode="decimal" step="0.1" value={bmHgb} onChange={(e) => setBmHgb(e.target.value)} data-testid="input-biomarker-hemoglobin" />
              </div>
            </div>
            <div>
              <FormLabel htmlFor="bm-notes">Notes (optional)</FormLabel>
              <Textarea id="bm-notes" rows={2} value={bmNotes} onChange={(e) => setBmNotes(e.target.value)} placeholder="Lab vendor, fasting status, anything to remember…" data-testid="input-biomarker-notes" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GhostBtn onClick={() => setBmOpen(false)} data-testid="button-biomarker-cancel">Cancel</GhostBtn>
            <VoltBtn
              onClick={() => createBiomarkerMutation.mutate()}
              disabled={createBiomarkerMutation.isPending}
              data-testid="button-biomarker-submit"
            >
              {createBiomarkerMutation.isPending ? "Saving..." : "Save panel"}
            </VoltBtn>
          </div>
        </DialogContent>
      </Dialog>

      {/* Send Weekly Check-in Dialog */}
      <Dialog open={showCheckinDialog} onOpenChange={(open) => {
        setShowCheckinDialog(open);
        if (open && checkinNote === "") {
          setCheckinNote(checkinTemplate?.checkinTemplateNote ?? "");
        }
        if (!open) { setCheckinNote(""); setSavingTemplate(false); }
      }}>
        <DialogContent className="max-w-sm mx-auto">
          <DialogHeader>
            <DialogTitle>Send Weekly Check-In</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <p className="text-xs text-[var(--t4)]">
              Send a weekly check-in to <strong>{displayName || "this athlete"}</strong>. They'll see it on their dashboard and can reply with their adherence, energy, weight, and a progress photo.
            </p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <FormLabel className="text-xs uppercase tracking-wider text-[var(--t4)]">Note for athlete</FormLabel>
                {checkinTemplate?.checkinTemplateNote && (
                  <button
                    onClick={() => setCheckinNote(checkinTemplate.checkinTemplateNote!)}
                    data-testid="button-load-template"
                    style={{ background: "none", border: "none", cursor: "pointer", color: C.orchid, fontSize: 10, fontFamily: "var(--font-sans)", fontWeight: 600 }}
                  >
                    Load template
                  </button>
                )}
              </div>
              <Textarea
                value={checkinNote}
                onChange={e => setCheckinNote(e.target.value)}
                placeholder="e.g. Focus on how recovery has felt this week…"
                rows={3}
                className="text-sm resize-none"
                data-testid="input-checkin-coach-note"
              />
              <button
                onClick={() => { setSavingTemplate(true); saveTemplateMutation.mutate(checkinNote); }}
                disabled={saveTemplateMutation.isPending}
                data-testid="button-save-template"
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  color: savingTemplate && saveTemplateMutation.isPending ? C.t4 : C.orchid,
                  fontSize: 10, fontFamily: "var(--font-sans)", fontWeight: 600, padding: "2px 0",
                }}
              >
                {saveTemplateMutation.isPending ? "Saving…" : "Save as default template"}
              </button>
            </div>
            <div className="flex gap-2">
              <VoltBtn
                style={{ flex: 1, padding: "10px 12px", fontSize: 11 }}
                onClick={() => sendCheckinMutation.mutate()}
                disabled={sendCheckinMutation.isPending}
                data-testid="button-confirm-send-checkin"
              >
                {sendCheckinMutation.isPending ? "Sending…" : "Send Check-In"}
              </VoltBtn>
              <GhostBtn
                style={{ padding: "10px 12px", fontSize: 11 }}
                onClick={() => { setShowCheckinDialog(false); setCheckinNote(""); }}
                data-testid="button-cancel-send-checkin"
              >
                Cancel
              </GhostBtn>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      </div>
      )}
      <RemoveClient clientId={clientId!} name={displayName || profile?.name || "this client"} onRemoved={() => setLocation("/coach")} />
      </div>
    </div>
  );
}

interface ClientProgressionRow {
  id: number;
  liftLabel: string;
  currentWeight: number | null;
  proposedWeight: number | null;
  proposedReps: number | null;
  reasoning: string;
  confidence: number;
  status: string;
  edited: boolean;
  clientUnit?: "lb" | "kg";
}

function clientConfTone(c: number) {
  if (c >= 92) return { color: C.emerald };
  if (c >= 80) return { color: C.volt };
  if (c >= 70) return { color: C.amber };
  return { color: C.t4 };
}

function ClientAutoProgression({ clientUserId }: { clientUserId: string }) {
  const { toast } = useToast();
  const suggestionsQuery = useQuery<ClientProgressionRow[]>({
    queryKey: ["/api/coach/progression/suggestions", { status: "pending", clientUserId }],
    queryFn: async () => {
      const res = await fetch(`/api/coach/progression/suggestions?status=pending&clientUserId=${encodeURIComponent(clientUserId)}`, { credentials: "include" });
      return res.json();
    },
  });

  const approve = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Pushed to client" });
    },
  });
  const dismiss = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/dismiss`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Dismissed" });
    },
  });
  const bulk = useMutation<{ approved?: number }, Error, void>({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/progression/suggestions/bulk-approve`, { clientUserId });
      return (await res.json()) as { approved?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Bulk approved", description: `${r?.approved ?? 0} suggestions pushed` });
    },
  });

  const list = suggestionsQuery.data ?? [];

  return (
    <div data-testid="section-client-auto-progression">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)] inline-flex items-center gap-1.5">
          <Sparkles className="h-3 w-3" style={{ color: C.volt }} /> Auto-Progression
        </h3>
        {list.length > 1 && (
          <VoltBtn
            style={{ padding: "6px 10px", fontSize: 10 }}
            onClick={() => bulk.mutate()}
            disabled={bulk.isPending}
            data-testid="button-bulk-approve-client"
          >
            <Check className="h-3 w-3" strokeWidth={1.6} /> Approve all
          </VoltBtn>
        )}
      </div>
      <div className="mb-3" style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.volt}` }}>
        <div className="p-3 text-[12px] text-[var(--t4)] leading-relaxed">
          Based on the latest RPE data, Aithos AI proposes the following progressions. Approve to push to this client's next session.
        </div>
      </div>
      {suggestionsQuery.isLoading ? (
        <div className="text-xs text-[var(--t4)]"><Dots /></div>
      ) : list.length === 0 ? (
        <div style={{ background: C.ink2, border: `1px dashed ${C.seam}` }}>
          <div className="p-4 text-center text-xs text-[var(--t4)]">
            No pending progression suggestions for this client.
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {list.map(s => {
            const tone = clientConfTone(s.confidence);
            return (
              <div key={s.id} style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${tone.color}` }} data-testid={`card-client-suggestion-${s.id}`}>
                <div className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold" style={{ color: C.t1 }}>{s.liftLabel}</div>
                      <div className="text-[12px] mt-0.5" style={{ color: tone.color }}>
                        {loadChangeText(s.currentWeight, s.proposedWeight, s.clientUnit === "kg" ? "kg" : "lb")} ({s.proposedReps} reps)
                        {s.edited && <span className="ml-2 text-[10px] uppercase text-[var(--t4)]">edited</span>}
                      </div>
                      <div className="text-[11px] text-[var(--t4)] italic mt-1">{s.reasoning}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <Num size={18} color={tone.color}>{s.confidence}</Num>
                      <div className="text-[9px] text-[var(--t4)]">confidence</div>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => approve.mutate(s.id)}
                      disabled={approve.isPending}
                      data-testid={`button-client-approve-${s.id}`}
                      className="flex-1 rounded-md text-[11px] font-bold py-1.5 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 hover-elevate"
                      style={{ background: tone.color, color: C.ink, fontFamily: "var(--font-display)", letterSpacing: "0.05em", textTransform: "uppercase" }}
                    >
                      <Check className="h-3 w-3" /> Approve
                    </button>
                    <button aria-label="Dismiss"
                      onClick={() => dismiss.mutate(s.id)}
                      disabled={dismiss.isPending}
                      data-testid={`button-client-dismiss-${s.id}`}
                      className="rounded-md text-[11px] px-2.5 py-1.5 hover-elevate inline-flex items-center justify-center"
                      style={{ border: `1px solid ${C.seam}`, color: C.t3, background: "transparent" }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ClientNsv {
  id: number;
  type: string;
  title: string;
  description: string | null;
  shared: boolean;
  createdAt: string;
}

// Task #405 — Read-only goals panel on the coach client detail page.
// Coaches see every active goal their athlete has set, with computed
// progress + milestone hits. No edit affordances — coaches can use this
// to coach the conversation but the athlete owns the goal lifecycle.
type CoachGoalProgress = {
  goal: { id: number; title: string; metricKey: string; targetValue: number; startValue: number; targetDate: string; status: string };
  currentValue: number | null;
  percent: number;
  daysRemaining: number;
  milestones: Array<{ id: number; idx: number; label: string; hitAt: string | null }>;
};
// P3 (2026-12-28): her training goal and secondary goal, and the coach can
// set the secondary goal (the athlete's own Profile sheet, `who: coach`). Not
// offered on a clinical pathway or on top of return to activity: the card
// says why instead. Who set it is shown, so the coach knows whose call it is.
function ClientTrainingGoalCard({ clientId, profile, name, coachUserId }: { clientId: string; profile: CoachClientProfile; name: string; coachUserId: string | null }) {
  const [open, setOpen] = useState(false);
  const primary = goalOfProfile(profile);
  const secondary = secondaryGoalOf(profile);
  const blocked = isClinicalPathway(profile.pathway) || primary === "return_to_activity";
  const firstName = name.split(" ")[0] || name;
  const setBy = !secondary ? null : profile.secondaryGoalSetBy
    ? (profile.secondaryGoalSetBy === coachUserId ? "Set by you." : "Set by another coach.")
    : `Set by ${firstName}.`;
  return (
    <div data-testid="card-client-training-goal" style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: "10px 12px" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>Training goal</div>
          <div data-testid="text-client-training-goal" style={{ color: C.t1, fontSize: 14, fontWeight: 700, marginTop: 3 }}>{GOAL_PROFILES[primary].label}</div>
          <div style={{ color: C.t4, fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", marginTop: 10 }}>Secondary goal</div>
          <div data-testid="text-client-secondary-goal" style={{ color: secondary ? C.t1 : C.t3, fontSize: secondary ? 14 : 12, fontWeight: secondary ? 700 : 400, marginTop: 3 }}>
            {secondary ? GOAL_PROFILES[secondary].label : "None"}
          </div>
          <div data-testid="text-client-secondary-goal-note" style={{ color: C.t3, fontSize: 11, marginTop: 2, lineHeight: 1.4 }}>
            {blocked
              ? "None on return to activity: the pathway's limits come first."
              : secondary ? secondaryGoalSummary(primary, secondary, profile.daysPerWeek ?? 3) : `Everything follows ${GOAL_PROFILES[primary].label.toLowerCase()}.`}
          </div>
          {setBy && <div data-testid="text-client-secondary-goal-set-by" style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>{setBy}</div>}
        </div>
        {!blocked && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            data-testid="button-client-secondary-goal"
            aria-label={secondary ? `Change ${firstName}'s secondary goal` : `Add a secondary goal for ${firstName}`}
            style={{
              flexShrink: 0, background: "transparent", border: `1px solid ${C.seam}`, color: C.t2,
              padding: "6px 12px", minHeight: 44, fontSize: 9, fontWeight: 700, letterSpacing: 1.2,
              textTransform: "uppercase", cursor: "pointer",
            }}
          >{secondary ? "Change" : "Add"}</button>
        )}
      </div>
      {!blocked && (
        <SecondaryGoalSheet open={open} onOpenChange={setOpen} profile={profile} who={{ kind: "coach", clientId, name: firstName }} returnFocusTestId="button-client-secondary-goal" />
      )}
    </div>
  );
}

function ClientGoalsPanel({ clientId }: { clientId: string }) {
  const { data, isLoading } = useQuery<CoachGoalProgress[]>({
    queryKey: ["/api/coach/clients", clientId, "goals"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/goals`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });
  if (isLoading) return null;
  const active = (data ?? []).filter(p => p.goal.status === "active");
  if (active.length === 0) return null;
  return (
    <div data-testid="panel-client-goals" style={{ marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <Trophy className="h-3.5 w-3.5" style={{ color: C.volt }} />
        <h3 style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: C.t3, margin: 0 }}>
          Goals
        </h3>
        <span style={{ fontSize: 10, color: C.t4 }}>(read-only)</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {active.map(p => {
          const pctInt = Math.round(p.percent * 100);
          const accent = pctInt >= 75 ? C.emerald : C.volt;
          const next = p.milestones.find(m => !m.hitAt);
          const hits = p.milestones.filter(m => !!m.hitAt).length;
          return (
            <div
              key={p.goal.id}
              data-testid={`coach-goal-${p.goal.id}`}
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderLeft: `3px solid ${accent}`,
                borderRadius: 8,
                padding: "10px 12px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.t1 }}>{p.goal.title}</div>
                  <div style={{ fontSize: 10.5, color: C.t4, marginTop: 2 }}>
                    {p.currentValue != null ? Math.round(p.currentValue * 10) / 10 : "—"}
                    {" → "}{p.goal.targetValue}
                    {" · "}{p.daysRemaining}d left
                    {" · "}{hits}/{p.milestones.length} milestones
                  </div>
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, color: accent, fontFamily: "var(--font-display)" }}>{pctInt}%</div>
              </div>
              <div style={{ marginTop: 6, height: 4, background: C.ink, borderRadius: 2, overflow: "hidden" }}>
                <div style={{ width: `${pctInt}%`, height: "100%", background: accent }} />
              </div>
              {next && (
                <div style={{ fontSize: 10.5, color: C.t4, marginTop: 6 }}>
                  Next: {next.label}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ClientNsvStrip({ clientId }: { clientId: string }) {
  const { data, isLoading } = useQuery<ClientNsv[]>({
    queryKey: ["/api/coach/clients", clientId, "nsvs"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/nsvs?limit=10`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) return <Skeleton className="h-20 w-full" data-testid="skeleton-client-nsvs" />;
  if (!data || data.length === 0) return null;

  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.amber}` }} data-testid="card-client-nsvs">
      <div className="p-3 space-y-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-3.5 w-3.5" style={{ color: C.amber }} />
          <h3 className="text-[11px] font-bold uppercase tracking-widest" style={{ color: C.amber }}>Recent Wins</h3>
          <span className="text-[10px] text-[var(--t4)] ml-auto" data-testid="text-nsv-count">{data.length}</span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {data.slice(0, 8).map(nsv => (
            <div
              key={nsv.id}
              className="shrink-0 w-44 rounded-md p-2.5"
              style={{ background: C.ink3, border: `1px solid ${C.seam}` }}
              data-testid={`card-client-nsv-${nsv.id}`}
            >
              <div className="flex items-center gap-1 mb-1">
                <Sparkles className="h-3 w-3 shrink-0" style={{ color: C.amber }} />
                <span className="text-[9px] font-bold uppercase tracking-wider truncate" style={{ color: tint(C.amber, 80) }}>
                  {nsv.type.replace(/_/g, " ")}
                </span>
              </div>
              <p className="text-xs font-bold leading-snug line-clamp-2" data-testid={`text-client-nsv-title-${nsv.id}`}>
                {nsv.title}
              </p>
              {nsv.description && (
                <p className="text-[10px] text-[var(--t4)] mt-1 leading-snug line-clamp-2">{nsv.description}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Task #279 — Lactation & DRA triage card for the coach client view.
// Pulls the athlete's nutrition targets (which already includes the new
// lactation band/note from the postpartum engine) and the last N doming
// flags so the coach can see at a glance what's happening in the
// postpartum return without leaving the client detail page.
interface CoachDomingFlag {
  id: number;
  exerciseName: string;
  action: "regressed" | "acknowledged";
  regressedToExerciseName: string | null;
  notes: string | null;
  recordedAt: string | null;
}
function PostpartumTriageCard({ clientId, profile }: { clientId: string; profile: CoachClientProfile | null }) {
  // Doming flag history pulled from the dedicated coach route (last 5).
  const flagsQ = useQuery<{ flags: CoachDomingFlag[] }>({
    queryKey: ["/api/coach/clients", clientId, "doming-flags"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/doming-flags?limit=5`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  // Lactation kcal/protein numbers are derived right here using the shared
  // helpers — the inputs (weight, breastfeeding, delivery date, baseline
  // protein) all live on the profile the coach detail endpoint already
  // returns, so we don't need an extra round trip.
  const isBf = !!profile?.isBreastfeeding;
  const startDate = profile?.postpartumStartDate as string | null | undefined;
  const weightKg = profile?.currentWeightLb != null ? profile.currentWeightLb * 0.453592 : null;
  // Mirror the server-side default — when an older client profile lacks a
  // recommendedProteinG (legacy nutrition_engine path) we use weight*1.6 as
  // the implicit baseline so the triage card never shows a misleading "no
  // adjustment" line for a breastfeeding athlete.
  const baselineProteinG = profile?.recommendedProteinG ?? (weightKg != null ? Math.round(weightKg * 1.6) : null);
  const weeksPp = weeksPostpartum(startDate ?? null);
  const monthsPp = monthsPostpartum(startDate ?? null);
  const lact = (weightKg != null && baselineProteinG != null)
    ? lactationAdjustment(isBf, monthsPp, weightKg, baselineProteinG)
    : null;
  const flags = flagsQ.data?.flags ?? [];

  return (
    <div data-testid="card-postpartum-triage">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Lactation & DRA Triage</h3>
      </div>
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.volt}` }}>
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Breastfeeding</p>
              <p className="text-sm font-bold" data-testid="text-triage-breastfeeding">{isBf ? "Yes" : "No"}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Months PP</p>
              <p className="text-sm font-bold tabular-nums" data-testid="text-triage-months">
                {monthsPp != null ? monthsPp : "—"}
              </p>
              {startDate && (
                <p className="text-[9px] text-[var(--t4)]" data-testid="text-triage-start-date">since {startDate}</p>
              )}
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Weeks PP</p>
              <p className="text-sm font-bold tabular-nums" data-testid="text-triage-weeks">
                {weeksPp != null ? weeksPp : "—"}
              </p>
            </div>
          </div>

          <div className="border-t pt-3 grid grid-cols-3 gap-3" style={{ borderColor: C.seam }}>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Lactation kcal add</p>
              <p className="text-sm font-bold tabular-nums" data-testid="text-triage-kcal-add">
                {lact ? `+${lact.kcalAdd}` : "+0"}
                <span className="text-[10px] text-[var(--t4)] ml-1">({lact?.band ?? "none"})</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Protein floor</p>
              <p className="text-sm font-bold tabular-nums" data-testid="text-triage-protein-floor">
                {lact?.proteinFloorG != null ? `${lact.proteinFloorG} g` : (baselineProteinG != null ? `${Math.round(baselineProteinG)} g` : "—")}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Daily target</p>
              <p className="text-sm font-bold tabular-nums" data-testid="text-triage-calories">
                {profile?.recommendedCalories != null
                  ? `${Math.round(profile.recommendedCalories + (lact?.kcalAdd ?? 0))} kcal`
                  : "—"}
              </p>
            </div>
          </div>

          {lact?.note && (
            <div className="border-t pt-3" style={{ borderColor: C.seam }}>
              <p className="text-[11px] leading-snug text-[var(--t2)]" data-testid="text-triage-lactation-note">{lact.note}</p>
            </div>
          )}

          <div className="border-t pt-3" style={{ borderColor: C.seam }}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Recent doming/sinking flags</p>
              <span className="text-[10px] text-[var(--t4)] tabular-nums" data-testid="text-triage-flag-count">{flags.length}</span>
            </div>
            {flagsQ.isLoading ? (
              <Skeleton className="h-12 w-full" data-testid="skeleton-triage-flags" />
            ) : flags.length === 0 ? (
              <p className="text-[11px] text-[var(--t4)]" data-testid="text-triage-no-flags">No core/loaded-compound flags logged.</p>
            ) : (
              <ul className="space-y-1.5" data-testid="list-triage-flags">
                {flags.map(f => (
                  <li
                    key={f.id}
                    className="text-[11px] leading-snug flex items-start justify-between gap-2"
                    data-testid={`row-triage-flag-${f.id}`}
                  >
                    <div className="min-w-0">
                      <span className="font-bold" data-testid={`text-triage-flag-exercise-${f.id}`}>{f.exerciseName}</span>
                      <span className="text-[var(--t4)]"> · </span>
                      {f.action === "regressed" && f.regressedToExerciseName ? (
                        <span data-testid={`text-triage-flag-regressed-${f.id}`}>swapped → {f.regressedToExerciseName}</span>
                      ) : (
                        <span data-testid={`text-triage-flag-acknowledged-${f.id}`}>acknowledged (set stopped)</span>
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--t4)] shrink-0 tabular-nums" data-testid={`text-triage-flag-date-${f.id}`}>
                      {f.recordedAt ? formatDate(f.recordedAt) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Task #275 — Hypertrophy autoreg coach card ───
interface HypertrophySummary {
  pathway: string | null;
  program: {
    userProgramId: number;
    programId: number;
    programName: string;
    programPathway: string | null;
    apreModeCount: number;
    vbtModeCount: number;
    apreModeBreakdown: { "apre-3": number; "apre-6": number; "apre-10": number };
    mainLiftCandidateCount: number;
    untaggedMainLifts: Array<{ programExerciseId: number; name: string; muscleGroup: string }>;
    taggedMainLifts: Array<{
      programExerciseId: number;
      name: string;
      muscleGroup: string;
      mode: "apre-3" | "apre-6" | "apre-10" | "vbt";
    }>;
  } | null;
  creatinePhase: {
    phase: "not_started" | "loading" | "maintenance";
    phaseStartDate: string | null;
    daysIntoPhase: number;
    daysRemainingInPhase: number | null;
    recommendedDoseG: number;
    todayDoseG: number;
    weekAdherenceCount: number;
    summary: string;
  };
  creatineProtocol: {
    userId: string;
    startDate: string;
    loadingDays: number;
    loadingDoseG: number;
    maintenanceDoseG: number;
    updatedAt: string | null;
  } | null;
  recentLogsLast7: Array<{ logDate: string; doseG: number }>;
}

function HypertrophyAutoregCard({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const summaryQ = useQuery<HypertrophySummary>({
    queryKey: ["/api/coach/clients", clientId, "hypertrophy-summary"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/hypertrophy-summary`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const applyApreMutation = useMutation({
    mutationFn: async (userProgramId: number) => {
      const res = await apiRequest(
        "POST",
        `/api/coach/clients/${clientId}/programs/${userProgramId}/apply-apre-defaults`,
        {},
      );
      return res.json() as Promise<{ updated: number; skipped: number; programName: string }>;
    },
    onSuccess: (data) => {
      toast({
        title: data.updated > 0 ? `Tagged ${data.updated} main lift${data.updated === 1 ? "" : "s"}` : "Nothing to tag",
        description:
          data.updated > 0
            ? `APRE-10 enabled on ${data.updated} exercise${data.updated === 1 ? "" : "s"} in ${data.programName}, for this client only. ${data.skipped} skipped (already on APRE/VBT).`
            : `${data.programName}: every detected main lift is already on an autoregulated mode.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "hypertrophy-summary"] });
    },
    onError: (e: Error) =>
      toast({ title: "Failed to apply APRE defaults", description: e.message, variant: "destructive" }),
  });

  const data = summaryQ.data;
  const phase = data?.creatinePhase;
  const program = data?.program ?? null;
  const phaseColor = phase?.phase === "loading" ? C.volt : phase?.phase === "maintenance" ? C.emerald : C.t4;

  return (
    <div data-testid="card-hypertrophy-autoreg">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Hypertrophy Autoreg</h3>
      </div>
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.volt}` }}>
        <div className="p-4 space-y-3">
          {summaryQ.isLoading ? (
            <Skeleton className="h-32 w-full" data-testid="skeleton-hypertrophy-summary" />
          ) : !data ? (
            <p className="text-[11px] text-[var(--t4)]" data-testid="text-hypertrophy-empty">
              Could not load hypertrophy summary.
            </p>
          ) : (
            <>
              {/* APRE adoption block */}
              <div>
                <p className="text-[10px] uppercase tracking-widest text-[var(--t4)] mb-1">Auto-progression (APRE / VBT)</p>
                {program ? (
                  <>
                    <div className="flex items-baseline gap-3 mb-2 flex-wrap">
                      <p className="text-sm font-bold tabular-nums" data-testid="text-apre-mode-count">
                        {program.apreModeCount}
                        <span className="text-[10px] text-[var(--t4)] ml-1">on APRE</span>
                      </p>
                      {program.vbtModeCount > 0 && (
                        <p className="text-sm font-bold tabular-nums" data-testid="text-vbt-mode-count">
                          {program.vbtModeCount}
                          <span className="text-[10px] text-[var(--t4)] ml-1">on VBT</span>
                        </p>
                      )}
                      <p className="text-sm font-bold tabular-nums" data-testid="text-candidate-count">
                        {program.mainLiftCandidateCount}
                        <span className="text-[10px] text-[var(--t4)] ml-1">main-lift slots</span>
                      </p>
                    </div>
                    {/* Per-protocol breakdown — APRE-3/6/10 are distinct
                        matrices, so coaches need to see WHICH variant is
                        active per main lift, not just an aggregate. */}
                    {program.apreModeCount > 0 && (
                      <div className="flex items-center gap-2 mb-2 flex-wrap" data-testid="row-apre-breakdown">
                        {(["apre-10", "apre-6", "apre-3"] as const).map((m) =>
                          program.apreModeBreakdown[m] > 0 ? (
                            <span
                              key={m}
                              className="text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 tabular-nums"
                              style={{ background: C.ink2, border: `1px solid ${C.seam}`, color: C.volt }}
                              data-testid={`badge-breakdown-${m}`}
                            >
                              {m.replace("apre-", "APRE-")}
                              <span className="ml-1 text-[var(--t2)]">×{program.apreModeBreakdown[m]}</span>
                            </span>
                          ) : null,
                        )}
                      </div>
                    )}
                    <p className="text-[11px] text-[var(--t4)]" data-testid="text-program-name">
                      {program.programName}
                      {program.programPathway && ` · ${program.programPathway}`}
                    </p>
                    {/* Per-lift mode roster so the coach can spot
                        mismatches like "OHP on apre-10 but everything
                        else on apre-6". */}
                    {program.taggedMainLifts.length > 0 && (
                      <div className="mt-2">
                        <p className="text-[10px] text-[var(--t4)] mb-1">Main lifts on auto-progression:</p>
                        <ul className="text-[11px] leading-snug space-y-0.5" data-testid="list-tagged-lifts">
                          {program.taggedMainLifts.slice(0, 10).map((t) => (
                            <li
                              key={t.programExerciseId}
                              className="flex justify-between gap-2"
                              data-testid={`row-tagged-${t.programExerciseId}`}
                            >
                              <span>· {t.name}</span>
                              <span className="text-[10px] uppercase tracking-widest" style={{ color: C.volt }}>
                                {t.mode === "vbt" ? "VBT" : t.mode.replace("apre-", "APRE-")}
                              </span>
                            </li>
                          ))}
                          {program.taggedMainLifts.length > 10 && (
                            <li className="text-[var(--t4)]">+ {program.taggedMainLifts.length - 10} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                    {program.untaggedMainLifts.length > 0 && (
                      <div className="mt-2">
                        <p className="text-[10px] text-[var(--t4)] mb-1">Main lifts without auto-progression:</p>
                        <ul className="text-[11px] leading-snug space-y-0.5" data-testid="list-untagged-lifts">
                          {program.untaggedMainLifts.slice(0, 6).map((u) => (
                            <li key={u.programExerciseId} data-testid={`row-untagged-${u.programExerciseId}`}>
                              · {u.name}
                            </li>
                          ))}
                          {program.untaggedMainLifts.length > 6 && (
                            <li className="text-[var(--t4)]">+ {program.untaggedMainLifts.length - 6} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => applyApreMutation.mutate(program.userProgramId)}
                      disabled={applyApreMutation.isPending || program.untaggedMainLifts.length === 0}
                      className="mt-3 inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors"
                      style={{
                        background: program.untaggedMainLifts.length === 0 ? "transparent" : C.volt,
                        color: program.untaggedMainLifts.length === 0 ? C.t4 : "#0a0a0a",
                        border: `1px solid ${program.untaggedMainLifts.length === 0 ? C.seam : C.volt}`,
                        cursor: program.untaggedMainLifts.length === 0 ? "default" : "pointer",
                      }}
                      data-testid="button-apply-apre-defaults"
                    >
                      {applyApreMutation.isPending
                        ? "Tagging…"
                        : program.untaggedMainLifts.length === 0
                          ? "All main lifts tagged"
                          : `Tag ${program.untaggedMainLifts.length} lift${program.untaggedMainLifts.length === 1 ? "" : "s"} with APRE-10`}
                    </button>
                  </>
                ) : (
                  <p className="text-[11px] text-[var(--t4)]" data-testid="text-no-active-program">
                    No active program assigned. APRE bulk-tag is unavailable until you assign a hypertrophy program.
                  </p>
                )}
              </div>

              {/* Creatine phase block */}
              {phase && (
                <div className="border-t pt-3" style={{ borderColor: C.seam }}>
                  <div className="flex items-baseline justify-between gap-3 mb-1">
                    <p className="text-[10px] uppercase tracking-widest text-[var(--t4)]">Creatine phase</p>
                    <span
                      className="text-[10px] font-bold uppercase tracking-widest"
                      style={{ color: phaseColor }}
                      data-testid="text-creatine-phase"
                    >
                      {phase.phase === "not_started" ? "Not started" : phase.phase}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <p className="text-[9px] uppercase tracking-widest text-[var(--t4)]">Today rec.</p>
                      <p className="text-sm font-bold tabular-nums" data-testid="text-creatine-rec-dose">
                        {phase.recommendedDoseG}<span className="text-[10px] text-[var(--t4)] ml-0.5">g</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-widest text-[var(--t4)]">Logged today</p>
                      <p className="text-sm font-bold tabular-nums" data-testid="text-creatine-today-logged">
                        {phase.todayDoseG}<span className="text-[10px] text-[var(--t4)] ml-0.5">g</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-widest text-[var(--t4)]">Last 7 days</p>
                      <p className="text-sm font-bold tabular-nums" data-testid="text-creatine-week-adherence">
                        {phase.weekAdherenceCount}<span className="text-[10px] text-[var(--t4)] ml-0.5">/7</span>
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--t2)] mt-2" data-testid="text-creatine-summary">
                    {phase.summary}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface AssessmentRecord {
  id: number;
  assessmentType: "nasm_opt" | "fms" | "parq_plus" | "y_balance" | "rom" | "adaptive";
  resultJson: { summary?: string } & Record<string, unknown>;
  contraindications: string[];
  hasDisqualifier: boolean;
  acknowledgedByCoach: boolean;
  acknowledgedAt: string | null;
  acknowledgedByUserId: string | null;
  // Free-form note the coach attached when clearing PAR-Q+. Surfaced on
  // the audit history and the athlete's own assessments page.
  clearanceNote: string | null;
  status: string;
  completedAt: string | null;
}

// One row from the coach clearance audit endpoint. Returned newest-first.
// `coachDisplayName` is server-resolved so the UI never has to do a second
// lookup to render "Cleared by Coach Jane".
interface ClearanceHistoryRow {
  id: number;
  recordedAt: string;
  version: number;
  acknowledgedByUserId: string | null;
  coachDisplayName: string;
  clearanceNote: string | null;
  contraindications: string[];
}

const ASSESSMENT_LABELS: Record<string, string> = {
  parq_plus: "PAR-Q+",
  nasm_opt: "NASM OPT",
  fms: "FMS",
  y_balance: "Y-Balance",
  rom: "ROM",
  adaptive: "Adaptive",
};

interface BiometricRow {
  id: number;
  recordedDate: string;
  source: string;
  hrvMs: number | null;
  restingHrBpm: number | null;
  sleepHours: number | null;
  recoveryScore: number | null;
}

function ClientBiometricsCard({ clientId }: { clientId: string }) {
  const { data, isLoading } = useQuery<BiometricRow[]>({
    queryKey: ["/api/coach/clients", clientId, "biometrics"],
  });

  if (isLoading) {
    return (
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-biometrics-loading">
        <div className="p-4 text-xs text-[var(--t4)] inline-flex items-center gap-2"><Dots /> Loading biometrics…</div>
      </div>
    );
  }

  const rows = (data || []).slice().sort((a, b) => (a.recordedDate < b.recordedDate ? 1 : -1));
  const latest = rows[0];

  if (!latest) {
    return (
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-biometrics-empty">
        <div className="p-4">
          <div className="flex items-center gap-1.5 mb-2">
            <Heart className="h-3.5 w-3.5" style={{ color: C.sapphire }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">Biometrics</h4>
          </div>
          <p className="text-xs text-[var(--t4)]">
            {WEARABLES_ENABLED ? "No wearable data yet. Ask this athlete to connect Garmin, WHOOP, or Apple Health on their Connections page." : "No recovery numbers yet. They appear here when this athlete logs sleep or checks in."}
          </p>
        </div>
      </div>
    );
  }

  // Compute HRV trend vs baseline (days 7-14) for the alert preview.
  const withHrv = rows.filter(r => typeof r.hrvMs === "number" && (r.hrvMs ?? 0) > 0);
  let hrvDeltaPct: number | null = null;
  if (withHrv.length >= 7) {
    const recent = withHrv.slice(0, 3);
    const baseline = withHrv.slice(6, 14);
    if (recent.length === 3 && baseline.length >= 4) {
      const avg = (xs: BiometricRow[]) => xs.reduce((s, r) => s + (r.hrvMs || 0), 0) / xs.length;
      const ra = avg(recent); const ba = avg(baseline);
      if (ba > 0) hrvDeltaPct = (ra - ba) / ba;
    }
  }

  const Stat = ({ label, value, suffix, testId }: { label: string; value: number | null; suffix: string; testId: string }) => (
    <div className="rounded-md p-2.5" style={{ background: C.ink3, border: `1px solid ${C.seam}` }}>
      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--t4)]">{label}</div>
      <div className="tabular-nums" data-testid={testId} style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18, color: C.t1 }}>
        {value != null ? value.toFixed(suffix === "ms" || suffix === "%" || suffix === "bpm" ? 0 : 1) : "—"}
        {value != null && <span className="text-xs font-medium text-[var(--t4)] ml-1">{suffix}</span>}
      </div>
    </div>
  );

  // Per-provider sync status: latest sample timestamp per source so the coach
  // can spot a Garmin device that hasn't reported in days.
  const providers = WEARABLES_ENABLED ? ["garmin", "whoop", "oura", "withings", "strava", "fitbit", "healthkit", "manual"] : ["manual"];
  const lastBySource = new Map<string, BiometricRow>();
  for (const r of rows) {
    if (!lastBySource.has(r.source)) lastBySource.set(r.source, r);
  }

  // 7-day HRV trend: oldest → newest, normalized to a sparkline.
  const trendDays = withHrv.slice(0, 7).reverse();
  const trendVals = trendDays.map(r => r.hrvMs as number);
  const trendMin = trendVals.length ? Math.min(...trendVals) : 0;
  const trendMax = trendVals.length ? Math.max(...trendVals) : 1;
  const trendRange = Math.max(1, trendMax - trendMin);

  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-biometrics">
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <Heart className="h-3.5 w-3.5" style={{ color: C.sapphire }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">{WEARABLES_ENABLED ? "Wearable Biometrics" : "Biometrics"}</h4>
          </div>
          <span className="text-[10px] text-[var(--t4)]" data-testid="text-biometrics-source">
            {latest.source} · {latest.recordedDate}
          </span>
        </div>

        {/* Provider sync-state cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-3" data-testid="grid-provider-status">
          {providers.map(p => {
            const last = lastBySource.get(p);
            const ageDays = last ? Math.floor((Date.now() - asDate(last.recordedDate).getTime()) / (24 * 60 * 60 * 1000)) : null;
            const stale = ageDays != null && ageDays > 2;
            const tcol = !last ? C.t4 : stale ? C.amber : C.emerald;
            return (
              <div key={p} className="rounded-md p-1.5" style={{ color: tcol, border: `1px solid ${tint(tcol, 40)}` }} data-testid={`provider-status-${p}`}>
                <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">{p}</div>
                <div className="text-[10px] font-medium" data-testid={`provider-age-${p}`}>
                  {!last ? "no data" : ageDays === 0 ? "today" : `${ageDays}d ago`}
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Stat label="HRV" value={latest.hrvMs} suffix="ms" testId="stat-hrv" />
          <Stat label="Resting HR" value={latest.restingHrBpm} suffix="bpm" testId="stat-rhr" />
          <Stat label="Sleep" value={latest.sleepHours} suffix="h" testId="stat-sleep" />
          <Stat label="Recovery" value={latest.recoveryScore} suffix="%" testId="stat-recovery" />
        </div>

        {/* 7-day HRV sparkline trend */}
        {trendVals.length >= 2 && (
          <div className="mt-3" data-testid="chart-hrv-trend">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--t4)]">HRV · last 7 days</span>
              <span className="text-[10px] tabular-nums text-[var(--t4)]" data-testid="text-hrv-range">
                {Math.round(trendMin)}–{Math.round(trendMax)} ms
              </span>
            </div>
            <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="w-full h-6">
              <polyline
                fill="none"
                stroke={C.sapphire}
                strokeWidth="1.5"
                points={trendVals.map((v, i) => {
                  const x = trendVals.length === 1 ? 50 : (i / (trendVals.length - 1)) * 100;
                  const y = 22 - ((v - trendMin) / trendRange) * 20;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                }).join(" ")}
              />
            </svg>
          </div>
        )}

        {hrvDeltaPct != null && (
          <div className="mt-3 text-[11px] font-medium" style={{ color: hrvDeltaPct <= -0.2 ? C.amber : C.t4 }} data-testid="text-hrv-trend">
            HRV trend: {hrvDeltaPct >= 0 ? "+" : ""}{(hrvDeltaPct * 100).toFixed(0)}% vs 7–14d baseline
            {hrvDeltaPct <= -0.2 && " — recovery alert active"}
          </div>
        )}
      </div>
    </div>
  );
}

// Coach surface for an unresolved PAR-Q+ medical-clearance flag. Renders only
// when the athlete has hasDisqualifier=true and no coach has acknowledged it.
// Once cleared, the athlete's home/workout banner clears server-side and the
// PARQ_LOCKED save guard releases. Confirmation is gated behind an explicit
// checkbox so a coach can't tap-through without affirming clinical review.
const PARQ_QUESTION_LABELS: Record<string, string> = {
  heartCondition: "Heart condition diagnosed by a doctor",
  chestPainActivity: "Chest pain during physical activity",
  chestPainRest: "Chest pain at rest in the past month",
  balanceLoss: "Loss of balance from dizziness / loss of consciousness",
  boneJointProblem: "Bone, joint or soft-tissue problem worsened by activity",
  bloodPressureMeds: "Currently on blood pressure or heart medication",
  otherReason: "Other reason a doctor advised against unsupervised activity",
};
function ClientParqClearanceCard({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const [confirmed, setConfirmed] = useState(false);
  // Optional free-form note the coach can leave on the clearance record.
  // Stored on both the live assessment row and the history snapshot, and
  // surfaced on the athlete's own assessments page so both sides see the
  // same audit trail. We keep it short (server caps at 2000 chars) and
  // reset it after a successful submission.
  const [note, setNote] = useState("");
  const { data } = useQuery<AssessmentRecord[]>({
    queryKey: ["/api/coach/clients", clientId, "assessments"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/assessments`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const ackMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assessments/parq_plus/acknowledge`, {
        note: note.trim() || null,
        reviewedWithAthlete: true,
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Athlete cleared to train", description: "Their dashboard banner will switch to cleared within a few seconds." });
      setConfirmed(false);
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "assessments"] });
      // History list pulls from a separate endpoint — invalidate it so the
      // newly recorded clearance appears immediately.
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "assessments", "parq_plus", "clearance-history"] });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const parq = (data || []).find(a => a.assessmentType === "parq_plus");
  if (!parq || !parq.hasDisqualifier || parq.acknowledgedByCoach) return null;

  const result = (parq.resultJson || {}) as Record<string, unknown>;
  const flaggedFromResult = Array.isArray(result.flagged) ? (result.flagged as string[]) : [];
  // Fall back to recomputing from raw answers in case the row was migrated
  // before the server stored a `flagged` array.
  const flagged = flaggedFromResult.length
    ? flaggedFromResult
    : Object.keys(PARQ_QUESTION_LABELS).filter(q => result[q] === "yes");
  const notes = typeof result.notes === "string" ? (result.notes as string).trim() : "";
  const completedAt = parq.completedAt ? new Date(parq.completedAt).toLocaleDateString() : null;

  return (
    <div
      style={{
        background: "linear-gradient(135deg, #2a0a0a 0%, #1a0707 100%)",
        border: `1px solid ${C.crimson}`,
        borderLeft: `3px solid ${C.amber}`,
      }}
      data-testid="card-parq-clearance"
    >
      <div className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div
            style={{
              width: 32, height: 32, borderRadius: "50%",
              background: "rgba(245,158,11,.18)", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <AlertTriangle className="h-4 w-4" style={{ color: C.amber }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: C.amber }}>
              Medical clearance required
            </div>
            <div className="text-sm font-semibold mt-0.5" style={{ color: C.t1 }} data-testid="text-parq-headline">
              PAR-Q+ flagged {flagged.length} risk {flagged.length === 1 ? "answer" : "answers"}
              {completedAt ? ` · submitted ${completedAt}` : ""}
            </div>
            <div className="text-[11px] mt-1" style={{ color: "rgba(255,255,255,.75)" }}>
              This athlete cannot generate a new program or update their PAR-Q+ until you record clearance. Review the flagged answers below and only acknowledge after an appropriate clinical review.
            </div>
          </div>
        </div>

        <div className="rounded-md p-3" style={{ background: C.ink3, border: `1px solid ${C.seam}` }}>
          <div className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: C.t4 }}>
            Flagged answers
          </div>
          <ul className="space-y-1.5" data-testid="list-parq-flagged">
            {flagged.length === 0 && (
              <li className="text-xs" style={{ color: C.t4 }}>No specific PAR-Q+ items recorded — review with the athlete directly.</li>
            )}
            {flagged.map(q => (
              <li
                key={q}
                className="flex items-start gap-2 text-xs"
                style={{ color: C.t1 }}
                data-testid={`item-parq-flagged-${q}`}
              >
                <span style={{ color: C.crimson, marginTop: 1 }}>•</span>
                <span>{PARQ_QUESTION_LABELS[q] ?? q}</span>
              </li>
            ))}
          </ul>
          {notes && (
            <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.seam}` }}>
              <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: C.t4 }}>
                Athlete notes
              </div>
              <p className="text-xs whitespace-pre-wrap" style={{ color: C.t2 }} data-testid="text-parq-notes">{notes}</p>
            </div>
          )}
        </div>

        <div className="rounded-md p-3 flex items-start gap-2" style={{ background: C.ink3, border: `1px solid ${C.seam}` }}>
          <ClipboardList className="h-3.5 w-3.5 mt-0.5" style={{ color: C.sapphire }} />
          <div className="text-[11px]" style={{ color: C.t2 }}>
            <span className="font-semibold" style={{ color: C.t1 }}>Recommended pathway: </span>
            <span data-testid="text-parq-recommended-pathway">{PATHWAYS.rehab.label}</span>
            <span style={{ color: C.t4 }}> — {PATHWAYS.rehab.description}</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <FormLabel
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: C.t4 }}
            htmlFor="parq-clearance-note"
          >
            Note for the record (optional)
          </FormLabel>
          <Textarea
            id="parq-clearance-note"
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="e.g. cleared after physician note dated 2026-04-20; restrict heavy axial loading for 2 weeks."
            rows={3}
            maxLength={2000}
            className="text-xs"
            style={{ background: C.ink3, border: `1px solid ${C.seam}`, color: C.t1 }}
            data-testid="input-parq-clearance-note"
          />
          <div className="text-[10px]" style={{ color: C.t4 }}>
            Stored on the athlete&rsquo;s clearance record and visible to both of you.
          </div>
        </div>

        <label
          className="flex items-start gap-2 text-xs cursor-pointer select-none"
          style={{ color: C.t2 }}
          data-testid="label-parq-confirm"
        >
          <input
            type="checkbox"
            checked={confirmed}
            onChange={e => setConfirmed(e.target.checked)}
            className="mt-0.5"
            data-testid="checkbox-parq-confirm"
          />
          <span>
            I&rsquo;ve gone over these answers with this athlete, and they&rsquo;re cleared to train.
          </span>
        </label>

        <div className="flex justify-end">
          <VoltBtn
            onClick={() => ackMutation.mutate()}
            disabled={!confirmed || ackMutation.isPending}
            style={{
              opacity: !confirmed || ackMutation.isPending ? 0.5 : 1,
              cursor: !confirmed || ackMutation.isPending ? "not-allowed" : "pointer",
            }}
            data-testid="button-parq-acknowledge"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            {ackMutation.isPending ? "Recording…" : "Acknowledge clearance"}
          </VoltBtn>
        </div>
      </div>
    </div>
  );
}

// Chronological audit list of every PAR-Q+ clearance event for this athlete.
// Always rendered (even when the live row isn't currently flagged) so coaches
// can see the full history — e.g. previous clearances tied to older PAR-Q+
// submissions that the athlete has since updated. Hides itself when there's
// nothing to show, since most athletes never had a flag in the first place.
function ClientParqClearanceHistory({ clientId }: { clientId: string }) {
  const { data, isLoading } = useQuery<ClearanceHistoryRow[]>({
    queryKey: ["/api/coach/clients", clientId, "assessments", "parq_plus", "clearance-history"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/assessments/parq_plus/clearance-history`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) return null;
  const rows = data || [];
  if (rows.length === 0) return null;

  return (
    <div
      style={{ background: C.ink2, border: `1px solid ${C.seam}` }}
      data-testid="card-parq-clearance-history"
    >
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider">PAR-Q+ clearance history</p>
            <p className="text-[10px]" style={{ color: C.t4 }}>
              {rows.length} clearance {rows.length === 1 ? "event" : "events"} · newest first
            </p>
          </div>
          <ClipboardList className="h-4 w-4" style={{ color: C.t4 }} />
        </div>
        <ul className="space-y-2">
          {rows.map(row => (
            <li
              key={row.id}
              className="rounded-md p-2.5 space-y-1.5"
              style={{ background: C.ink3, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.emerald}` }}
              data-testid={`row-parq-clearance-${row.id}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold truncate" style={{ color: C.t1 }} data-testid={`text-parq-clearance-coach-${row.id}`}>
                  Cleared by {row.coachDisplayName}
                </div>
                <div className="text-[10px] shrink-0" style={{ color: C.t4 }} data-testid={`text-parq-clearance-time-${row.id}`}>
                  {new Date(row.recordedAt).toLocaleString()}
                </div>
              </div>
              {row.clearanceNote ? (
                <p
                  className="text-[11px] whitespace-pre-wrap"
                  style={{ color: C.t2 }}
                  data-testid={`text-parq-clearance-note-${row.id}`}
                >
                  {row.clearanceNote}
                </p>
              ) : (
                <p className="text-[10px] italic" style={{ color: C.t4 }} data-testid={`text-parq-clearance-no-note-${row.id}`}>
                  No note recorded.
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// Task #412 — Ghost Mode evidence card. Lists the trailing 30-day
// auto-resolved missed days with the wearable evidence that earned
// each one its `unstructured_high_output` reclassification, plus a
// one-click override that flips the day back to "missed" if the
// coach disagrees with the auto-resolve. The override is non-
// destructive (the row is kept with `coach_overridden=true`) so the
// audit trail survives.
interface GhostModeRow {
  id: number;
  resolutionDate: string;
  status: string;
  coachOverridden: boolean;
  coachOverriddenAt: string | null;
  coachOverriddenBy: string | null;
  evidence: {
    zone2PlusMinutes: number | null;
    activeKcal: number | null;
    sessionDurationMinutes: number | null;
    strengthSessionLogged: boolean;
    primaryActivity: string | null;
    source: string | null;
    pathway: string | null;
    reason?: string;
  } | null;
}

function ClientGhostModeCard({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<{ resolutions: GhostModeRow[] }>({
    queryKey: ["/api/coach/clients", clientId, "ghost-mode"],
  });
  const overrideMut = useMutation({
    mutationFn: async (date: string) => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/ghost-mode/${date}/override`, {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "ghost-mode"] });
      toast({ title: "Marked as missed", description: "Reverted ghost-mode resolution." });
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-ghost-mode-loading">
        <div className="p-4 text-xs text-[var(--t4)] inline-flex items-center gap-2"><Dots /> Loading wearable adherence…</div>
      </div>
    );
  }
  const rows = (data?.resolutions || []);
  if (rows.length === 0) {
    return (
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-ghost-mode-empty">
        <div className="p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider mb-1">Ghost Mode (last 30d)</h4>
          <p className="text-xs text-[var(--t4)]">No auto-resolved missed days. Athlete has been logging or has no qualifying wearable activity.</p>
        </div>
      </div>
    );
  }
  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-ghost-mode">
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-xs font-bold uppercase tracking-wider">Ghost Mode — Wearable-counted Days</h4>
          <span className="text-[10px] text-[var(--t4)]">{rows.filter(r => !r.coachOverridden).length} active · {rows.length} total</span>
        </div>
        <ul className="space-y-2" data-testid="list-ghost-rows">
          {rows.map(row => {
            const ev = row.evidence ?? {} as GhostModeRow["evidence"];
            const chips: string[] = [];
            if (ev?.zone2PlusMinutes) chips.push(`${ev.zone2PlusMinutes} min Zone 2+`);
            if (ev?.activeKcal) chips.push(`${ev.activeKcal} kcal`);
            if (ev?.strengthSessionLogged) chips.push("Strength session");
            if (ev?.sessionDurationMinutes && !ev.zone2PlusMinutes) chips.push(`${ev.sessionDurationMinutes} min session`);
            if (ev?.primaryActivity) chips.push(ev.primaryActivity);
            const accent = row.coachOverridden ? C.t4 : C.amber;
            return (
              <li
                key={row.id}
                data-testid={`row-ghost-${row.resolutionDate}`}
                style={{
                  border: `1px solid ${tint(accent, 30)}`,
                  borderLeft: `3px solid ${accent}`,
                  borderRadius: 6, padding: "8px 10px",
                  background: row.coachOverridden ? "transparent" : tint(C.amber, 0.06),
                  display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12,
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold tabular-nums" style={{ color: C.t1 }}>{row.resolutionDate}</span>
                    {row.coachOverridden ? (
                      <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: C.t4 }} data-testid={`badge-overridden-${row.resolutionDate}`}>
                        Marked as missed
                      </span>
                    ) : (
                      <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: C.amber }}>
                        Counted via {ev?.source ?? "wearable"}
                      </span>
                    )}
                  </div>
                  {chips.length > 0 && (
                    <div className="text-[10px] mt-1" style={{ color: C.t3 }} data-testid={`text-evidence-${row.resolutionDate}`}>
                      {chips.join(" · ")}
                    </div>
                  )}
                  {ev?.reason && (
                    <div className="text-[10px] italic mt-0.5" style={{ color: C.t4 }}>{ev.reason}</div>
                  )}
                </div>
                {!row.coachOverridden && (
                  <button
                    type="button"
                    data-testid={`button-mark-missed-${row.resolutionDate}`}
                    onClick={() => overrideMut.mutate(row.resolutionDate)}
                    disabled={overrideMut.isPending}
                    style={{
                      background: "transparent", color: C.crimson,
                      border: `1px solid ${tint(C.crimson, 40)}`,
                      borderRadius: 6, padding: "4px 8px", fontSize: 10,
                      fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase",
                      cursor: overrideMut.isPending ? "wait" : "pointer", whiteSpace: "nowrap",
                    }}
                  >
                    Mark as missed
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// Task #268 — squat-coaching anthropometry intake. Coach measures the
// athlete's femur, torso, and tibia (in inches) and we surface the
// femur:torso leverage ratio. Those measurements feed the form-audit
// pipeline so squat reviews get build-aware cues instead of the generic
// "knees over toes" warning.
type AnthropometryResponse = {
  femurLengthIn: number | null;
  torsoLengthIn: number | null;
  tibiaLengthIn: number | null;
  femurTorsoRatio: number | null;
};

function ClientAnthropometryCard({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<AnthropometryResponse>({
    queryKey: ["/api/coach/clients", clientId, "anthropometry"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/anthropometry`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const [femur, setFemur] = useState<string>("");
  const [torso, setTorso] = useState<string>("");
  const [tibia, setTibia] = useState<string>("");
  const [editing, setEditing] = useState(false);

  // Keep the inputs in sync with the latest server values when not
  // editing — refetch shouldn't clobber the coach's in-flight typing.
  useEffect(() => {
    if (editing || !data) return;
    setFemur(data.femurLengthIn != null ? String(data.femurLengthIn) : "");
    setTorso(data.torsoLengthIn != null ? String(data.torsoLengthIn) : "");
    setTibia(data.tibiaLengthIn != null ? String(data.tibiaLengthIn) : "");
  }, [editing, data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parseNum = (s: string) => {
        const trimmed = s.trim();
        if (!trimmed) return null;
        const n = Number(trimmed);
        return Number.isFinite(n) ? n : null;
      };
      return apiRequest("PATCH", `/api/coach/clients/${clientId}/anthropometry`, {
        femurLengthIn: parseNum(femur),
        torsoLengthIn: parseNum(torso),
        tibiaLengthIn: parseNum(tibia),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "anthropometry"] });
      setEditing(false);
      toast({ title: "Anthropometry saved", description: "Squat audits will use these measurements going forward." });
    },
    onError: (err: any) => {
      toast({ title: "Couldn't save", description: err?.message || "Try again.", variant: "destructive" });
    },
  });

  // Pre-compute the leverage bucket so we can echo back what the form-audit
  // engine will say. Mirrors `bucketForFemurTorso` thresholds in
  // shared/squat-anthropometry.ts.
  const ratio = data?.femurTorsoRatio ?? null;
  const bucketLabel = ratio == null
    ? "—"
    : ratio >= 1.10 ? "Long femur"
    : ratio <= 0.95 ? "Short femur"
    : "Balanced";
  const bucketColor = ratio == null
    ? C.t4
    : ratio >= 1.10 ? C.amber
    : ratio <= 0.95 ? C.sapphire
    : C.emerald;

  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-anthropometry">
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <Ruler className="h-3.5 w-3.5" style={{ color: C.sapphire }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">Squat Anthropometry</h4>
          </div>
          {ratio != null && (
            <span
              className="text-[10px] font-bold uppercase tracking-wider tabular-nums"
              style={{ color: bucketColor }}
              data-testid="text-leverage-bucket"
            >
              {bucketLabel} · {ratio.toFixed(2)}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="text-xs text-[var(--t4)] inline-flex items-center gap-2"><Dots /> Loading…</div>
        ) : (
          <>
            <p className="text-[11px] text-[var(--t4)] mb-3">
              Measure femur (greater trochanter → lateral knee), torso (greater
              trochanter → acromion, sitting), and tibia (lateral knee → lateral
              malleolus). Femur ÷ torso drives squat-cue selection.
            </p>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div>
                <FormLabel className="text-[10px] uppercase tracking-wider text-[var(--t4)]">Femur (in)</FormLabel>
                <Input
                  type="number"
                  step="0.25"
                  min="8"
                  max="40"
                  value={femur}
                  onFocus={() => setEditing(true)}
                  onChange={(e) => { setEditing(true); setFemur(e.target.value); }}
                  data-testid="input-femur-length"
                />
              </div>
              <div>
                <FormLabel className="text-[10px] uppercase tracking-wider text-[var(--t4)]">Torso (in)</FormLabel>
                <Input
                  type="number"
                  step="0.25"
                  min="8"
                  max="40"
                  value={torso}
                  onFocus={() => setEditing(true)}
                  onChange={(e) => { setEditing(true); setTorso(e.target.value); }}
                  data-testid="input-torso-length"
                />
              </div>
              <div>
                <FormLabel className="text-[10px] uppercase tracking-wider text-[var(--t4)]">Tibia (in)</FormLabel>
                <Input
                  type="number"
                  step="0.25"
                  min="8"
                  max="40"
                  value={tibia}
                  onFocus={() => setEditing(true)}
                  onChange={(e) => { setEditing(true); setTibia(e.target.value); }}
                  data-testid="input-tibia-length"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <VoltBtn
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
                style={{ padding: "6px 14px", fontSize: 11 }}
                data-testid="button-save-anthropometry"
              >
                {saveMutation.isPending ? "Saving…" : "Save measurements"}
              </VoltBtn>
              {editing && (
                <GhostBtn
                  onClick={() => {
                    setEditing(false);
                    setFemur(data?.femurLengthIn != null ? String(data.femurLengthIn) : "");
                    setTorso(data?.torsoLengthIn != null ? String(data.torsoLengthIn) : "");
                    setTibia(data?.tibiaLengthIn != null ? String(data.tibiaLengthIn) : "");
                  }}
                  style={{ padding: "6px 12px", fontSize: 11 }}
                  data-testid="button-cancel-anthropometry"
                >
                  Cancel
                </GhostBtn>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Task #271 — Coach-side cardiometabolic safety flags ──────────────────────
// Coaches can flip the HTN / T2D flags on a client during intake without
// waiting for the athlete to log in. The flags drive the cardio engine's
// 75% HRmax safety cap on speed/grade prescriptions and surface the
// 48-hour aerobic-gap risk on the schedule. The athlete sees the same
// state from the Cardio settings panel — last write wins, since both
// surfaces edit the same `userProfiles` row.
type CoachHealthFlagsResp = { hasHypertension: boolean; hasType2Diabetes: boolean };

function ClientHealthFlagsCard({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<CoachHealthFlagsResp>({
    queryKey: ["/api/coach/clients", clientId, "health-flags"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/health-flags`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const [htn, setHtn] = useState(false);
  const [t2d, setT2d] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (editing || !data) return;
    setHtn(!!data.hasHypertension);
    setT2d(!!data.hasType2Diabetes);
  }, [editing, data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("PATCH", `/api/coach/clients/${clientId}/health-flags`, {
        hasHypertension: htn,
        hasType2Diabetes: t2d,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", clientId, "health-flags"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/aerobic-overview"] });
      setEditing(false);
      toast({
        title: "Health flags saved",
        description: htn || t2d ? "Cardio prescriptions will respect the 75% HRmax cap." : "Cardio prescriptions will run uncapped.",
      });
    },
    onError: (err: any) => {
      toast({ title: "Couldn't save", description: err?.message || "Try again.", variant: "destructive" });
    },
  });

  const dirty = data ? (htn !== !!data.hasHypertension || t2d !== !!data.hasType2Diabetes) : false;
  const anyFlag = htn || t2d;

  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-health-flags">
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" style={{ color: anyFlag ? C.amber : C.t3 }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">Cardiometabolic Flags</h4>
          </div>
          {anyFlag && (
            <span
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: C.amber }}
              data-testid="text-health-flag-cap"
            >
              ≤ 75% HRmax cap
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="text-xs text-[var(--t4)] inline-flex items-center gap-2"><Dots /> Loading…</div>
        ) : (
          <>
            <p className="text-[11px] text-[var(--t4)] mb-3">
              When set, the cardio prescription engine caps target intensity at
              75% of HRmax for safety, and the schedule surfaces a 48-hour
              aerobic-gap risk for diabetic clients training fewer than 4
              days/week.
            </p>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => { setEditing(true); setHtn(v => !v); }}
                data-testid="button-coach-flag-hypertension"
                className="text-xs font-semibold rounded-md px-3 py-2 inline-flex items-center justify-between gap-2"
                style={{
                  background: htn ? tint(C.amber, 14) : C.ink3,
                  border: `1px solid ${htn ? tint(C.amber, 30) : C.seam}`,
                  color: htn ? C.amber : C.t2,
                }}
              >
                <span>Hypertension</span>
                {htn && <Check className="h-3 w-3" />}
              </button>
              <button
                type="button"
                onClick={() => { setEditing(true); setT2d(v => !v); }}
                data-testid="button-coach-flag-t2-diabetes"
                className="text-xs font-semibold rounded-md px-3 py-2 inline-flex items-center justify-between gap-2"
                style={{
                  background: t2d ? tint(C.amber, 14) : C.ink3,
                  border: `1px solid ${t2d ? tint(C.amber, 30) : C.seam}`,
                  color: t2d ? C.amber : C.t2,
                }}
              >
                <span>Type 2 Diabetes</span>
                {t2d && <Check className="h-3 w-3" />}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <VoltBtn
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || !dirty}
                style={{ padding: "6px 14px", fontSize: 11 }}
                data-testid="button-save-health-flags"
              >
                {saveMutation.isPending ? "Saving…" : "Save flags"}
              </VoltBtn>
              {editing && dirty && (
                <GhostBtn
                  onClick={() => {
                    setEditing(false);
                    setHtn(!!data?.hasHypertension);
                    setT2d(!!data?.hasType2Diabetes);
                  }}
                  style={{ padding: "6px 12px", fontSize: 11 }}
                  data-testid="button-cancel-health-flags"
                >
                  Cancel
                </GhostBtn>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Task #270 — Coach AI Training Emphasis card ──────────────────────────────
// Athlete-facing cycle data is *never* surfaced here. The endpoint returns a
// scrubbed projection (label + emphasis) attributed to the platform AI, gated
// on the athlete's coach-share opt-in. When the athlete hasn't opted in, the
// endpoint returns `{ emphasis: null }` and we render nothing — there is no
// "athlete has not opted in" disclosure either, by design.
function ClientTrainingEmphasisCard({ clientId }: { clientId: string }) {
  type EmphasisResp = {
    emphasis: null | {
      label: string;
      emphasis: string;
      detail: string;
      intensityBias: "lower" | "build" | "peak" | "maintain";
    };
    source: null | "platform_ai";
  };
  const { data, isLoading } = useQuery<EmphasisResp>({
    queryKey: ["/api/coach/clients", clientId, "training-emphasis"],
  });
  if (isLoading || !data?.emphasis) return null;
  const e = data.emphasis;
  // Color the chip by intensity bias so the coach can scan severity at a
  // glance — same palette other badges in this file use, never linked to a
  // physiological cause.
  const tone = e.intensityBias === "lower" ? C.amber
    : e.intensityBias === "peak" ? C.orchid
    : e.intensityBias === "build" ? C.sapphire
    : C.t3;
  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${tone}` }} data-testid="card-training-emphasis">
      <div className="p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" style={{ color: tone }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">AI Training Emphasis</h4>
          </div>
          <span className="text-[10px] uppercase tracking-wider text-[var(--t4)]">Platform AI</span>
        </div>
        <div className="mb-1.5 inline-flex items-center gap-2 px-2 py-1 rounded"
          style={{ background: tint(tone, 18), border: `1px solid ${tint(tone, 40)}` }} data-testid="chip-emphasis-label">
          <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: tone }}>{e.label}</span>
        </div>
        <p className="text-xs text-[var(--t2)]" data-testid="text-emphasis-summary">{e.emphasis}</p>
        <p className="text-[11px] text-[var(--t4)] mt-2" data-testid="text-emphasis-detail">{e.detail}</p>
      </div>
    </div>
  );
}

// ── Task #270 — Coach Readiness card (HRV + ACWR) ────────────────────────────
// Green / Caution / Stop verdict surfaced from the platform's autonomic load-
// readiness model. Coach-neutral copy throughout — reasons may mention "HRV"
// and "ACWR" because those are the actual signals, but never cycle.
function ClientReadinessCard({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  type Readiness = {
    verdict: "green" | "caution" | "stop" | "unknown";
    lnRmssdToday: number | null;
    lnRmssdBaseline: number | null;
    lnRmssdZ: number | null;
    acuteLoad: number;
    chronicLoadWeeklyAvg: number;
    acwr: number | null;
    reasons: string[];
    coachSummary: string;
  };
  const { data, isLoading } = useQuery<Readiness>({
    queryKey: ["/api/coach/clients", clientId, "readiness"],
  });
  const recommendDeloadMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/coach/clients/${clientId}/readiness/recommend-deload`, {}),
    onSuccess: (r: any) => {
      toast({
        title: "Deload routed to approvals",
        description: `${r?.suggestionsCreated ?? 0} per-exercise reductions queued for your approval.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
    },
    onError: (e: any) => toast({ title: "Could not route deload", description: e?.message ?? "Try again.", variant: "destructive" }),
  });
  if (isLoading) {
    return (
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-readiness-loading">
        <div className="p-4 text-xs text-[var(--t4)] inline-flex items-center gap-2"><Dots /> Loading readiness…</div>
      </div>
    );
  }
  if (!data) return null;
  const tone = data.verdict === "stop" ? C.orchid
    : data.verdict === "caution" ? C.amber
    : data.verdict === "green" ? C.emerald
    : C.t4;
  const verdictLabel = data.verdict === "stop" ? "Stop"
    : data.verdict === "caution" ? "Caution"
    : data.verdict === "green" ? "Green"
    : "Insufficient data";
  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${tone}` }} data-testid="card-readiness">
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Heart className="h-3.5 w-3.5" style={{ color: tone }} />
            <h4 className="text-xs font-bold uppercase tracking-wider">AI Readiness</h4>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded"
            style={{ background: tint(tone, 18), border: `1px solid ${tint(tone, 40)}`, color: tone }}
            data-testid="chip-readiness-verdict">{verdictLabel}</span>
        </div>
        <p className="text-xs text-[var(--t2)]" data-testid="text-readiness-summary">{data.coachSummary}</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-md p-2.5" style={{ background: C.ink3, border: `1px solid ${C.seam}` }}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--t4)]">HRV today</div>
            <div className="tabular-nums" data-testid="num-readiness-hrv-today" style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18 }}>
              {data.lnRmssdToday != null ? Math.exp(data.lnRmssdToday).toFixed(0) : "—"}
              {data.lnRmssdToday != null && <span className="text-xs font-medium text-[var(--t4)] ml-1">ms</span>}
            </div>
          </div>
          <div className="rounded-md p-2.5" style={{ background: C.ink3, border: `1px solid ${C.seam}` }}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--t4)]">7-day Z</div>
            <div className="tabular-nums" data-testid="num-readiness-hrv-z" style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18 }}>
              {data.lnRmssdZ != null ? data.lnRmssdZ.toFixed(2) : "—"}
            </div>
          </div>
          <div className="rounded-md p-2.5" style={{ background: C.ink3, border: `1px solid ${C.seam}` }}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--t4)]">ACWR</div>
            <div className="tabular-nums" data-testid="num-readiness-acwr" style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18 }}>
              {data.acwr != null ? data.acwr.toFixed(2) : "—"}
            </div>
          </div>
        </div>
        {data.reasons.length > 0 && (
          <ul className="text-[11px] text-[var(--t3)] space-y-1" data-testid="list-readiness-reasons">
            {data.reasons.map((r, i) => <li key={i} className="inline-flex items-start gap-1.5"><Minus className="h-3 w-3 mt-0.5 text-[var(--t4)]" />{r}</li>)}
          </ul>
        )}
        {(data.verdict === "stop" || data.verdict === "caution") && (
          <button
            onClick={() => recommendDeloadMutation.mutate()}
            disabled={recommendDeloadMutation.isPending}
            data-testid="button-recommend-deload"
            style={{
              background: tone, color: "#000", border: "none",
              borderRadius: 8, padding: "10px 14px",
              fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 700,
              cursor: recommendDeloadMutation.isPending ? "not-allowed" : "pointer",
              display: "inline-flex", alignItems: "center", gap: 6,
              opacity: recommendDeloadMutation.isPending ? 0.6 : 1,
            }}>
            {recommendDeloadMutation.isPending ? <Dots /> : <AlertTriangle className="h-3.5 w-3.5" />}
            Recommend deload (route to approvals)
          </button>
        )}
      </div>
    </div>
  );
}

// Task #402 — Read-only pain log for the coach. Surfaces the athlete's
// 30 most recent pain reports with severity, location, outcome, and any
// red flags from the triage engine. Coach can see at a glance whether
// the athlete should be on a deload or under clinical care.
type CoachPainReport = {
  id: number;
  location: string;
  severity: number;
  painType: string | null;
  onset: string | null;
  outcome: "train_around" | "reduce_load" | "rest" | "see_professional";
  notes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  modificationsApplied: {
    windowDays: number;
    avoidMuscleGroups: string[];
    reduceLoadMuscleGroups: string[];
    loadReductionPct: number;
    reasoning: string[];
    redFlags: string[];
  };
};

const PAIN_OUTCOME_TONE: Record<CoachPainReport["outcome"], string> = {
  train_around: C.emerald,
  reduce_load:  C.amber,
  rest:         C.orange,
  see_professional: C.crimson,
};

function ClientPainLogSection({ clientId }: { clientId: string }) {
  const { data } = useQuery<CoachPainReport[]>({
    queryKey: ["/api/coach/clients", clientId, "pain-reports"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/pain-reports`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-client-pain-log">
      <div className="p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider">Pain log</p>
          <ShieldAlert className="h-4 w-4 text-[var(--t4)]" />
        </div>

        {(!data || data.length === 0) && (
          <p className="text-[10px] text-[var(--t4)]" data-testid="text-pain-log-empty">
            No pain reports filed.
          </p>
        )}

        {data && data.length > 0 && (
          <div className="space-y-2" data-testid="list-pain-reports">
            {/* Server caps the response at 30 most recent; render them
                all so the coach has the full picture in-line. */}
            {data.map(r => {
              const tone = PAIN_OUTCOME_TONE[r.outcome];
              const dt = new Date(r.createdAt);
              return (
                <div
                  key={r.id}
                  data-testid={`row-pain-report-${r.id}`}
                  style={{
                    background: tint(tone, 5),
                    borderLeft: `2px solid ${tone}`,
                    padding: "8px 10px",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12px] font-semibold" style={{ color: C.t1 }}>
                      <span data-testid={`text-pain-loc-${r.id}`}>{r.location.replace(/_/g, " ")}</span>
                      <span style={{ color: C.t4, fontWeight: 500 }}> · </span>
                      <span style={{ color: tone }} data-testid={`text-pain-sev-${r.id}`}>{r.severity}/10</span>
                    </div>
                    <Pill color={tone}>{r.outcome.replace(/_/g, " ").toUpperCase()}</Pill>
                  </div>
                  <div className="text-[10px] text-[var(--t4)] mt-1">
                    {dt.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    {r.painType ? ` · ${r.painType.replace(/_/g, " ")}` : ""}
                    {r.modificationsApplied?.windowDays ? ` · ${r.modificationsApplied.windowDays}d window` : ""}
                    {r.resolvedAt ? " · resolved" : ""}
                  </div>
                  {r.modificationsApplied?.redFlags?.length > 0 && (
                    <div
                      className="mt-1 text-[10px] flex items-start gap-1"
                      style={{ color: C.crimson }}
                      data-testid={`text-pain-redflags-${r.id}`}
                    >
                      <AlertTriangle className="h-3 w-3 mt-0.5 flex-shrink-0" />
                      <span>{r.modificationsApplied.redFlags.join(" · ")}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ClientAssessmentsSection({ clientId }: { clientId: string }) {
  const { toast } = useToast();
  const { data, refetch } = useQuery<AssessmentRecord[]>({
    queryKey: ["/api/coach/clients", clientId, "assessments"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/clients/${clientId}/assessments`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const reRequestMutation = useMutation({
    mutationFn: async (type: string) => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assessments/${type}/request-reassessment`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => { toast({ title: "Re-assessment requested" }); refetch(); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const ackMutation = useMutation({
    mutationFn: async (type: string) => {
      const res = await apiRequest("POST", `/api/coach/clients/${clientId}/assessments/${type}/acknowledge`);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => { toast({ title: "Medical clearance acknowledged" }); refetch(); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  if (!data || data.length === 0) {
    return (
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-client-assessments-empty">
        <div className="p-3.5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider">Assessments</p>
              <p className="text-[10px] text-[var(--t4)]">No assessments completed yet.</p>
            </div>
            <ClipboardList className="h-4 w-4 text-[var(--t4)]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}` }} data-testid="card-client-assessments">
      <div className="p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider">Assessments</p>
          <ClipboardList className="h-4 w-4 text-[var(--t4)]" />
        </div>
        {data.map(a => (
          <div
            key={a.id}
            className="rounded-md p-2.5 space-y-1.5"
            style={{ background: C.ink3, border: `1px solid ${C.seam}` }}
            data-testid={`row-client-assessment-${a.assessmentType}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold truncate">{ASSESSMENT_LABELS[a.assessmentType] || a.assessmentType}</span>
                {a.hasDisqualifier && !a.acknowledgedByCoach && (
                  <Pill color={C.crimson}>FLAGGED</Pill>
                )}
                {a.status === "needs_reassessment" && (
                  <Pill color={C.amber}>RE-REQUESTED</Pill>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {a.hasDisqualifier && !a.acknowledgedByCoach && a.assessmentType !== "parq_plus" && (
                  <GhostBtn
                    style={{ padding: "4px 8px", fontSize: 10, borderColor: tint(C.emerald, 40), color: C.emerald }}
                    onClick={() => ackMutation.mutate(a.assessmentType)}
                    disabled={ackMutation.isPending}
                    data-testid={`button-ack-${a.assessmentType}`}
                  >
                    <Check className="h-3 w-3" strokeWidth={1.6} /> Acknowledge
                  </GhostBtn>
                )}
                {a.assessmentType === "parq_plus" && a.hasDisqualifier && a.acknowledgedByCoach && (
                  <Pill color={C.emerald}>CLEARED</Pill>
                )}
                <GhostBtn
                  style={{ padding: "4px 8px", fontSize: 10 }}
                  onClick={() => reRequestMutation.mutate(a.assessmentType)}
                  disabled={reRequestMutation.isPending}
                  data-testid={`button-rerequest-${a.assessmentType}`}
                >
                  <ClipboardList className="h-3 w-3" strokeWidth={1.6} /> Re-request
                </GhostBtn>
              </div>
            </div>
            {a.resultJson?.summary && (
              <p className="text-[10px] text-[var(--t4)]" data-testid={`text-assessment-summary-${a.assessmentType}`}>
                {a.resultJson.summary}
              </p>
            )}
            {a.contraindications?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {a.contraindications.map((c, i) => (
                  <Pill key={i} color={C.amber}>{c}</Pill>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Task #419 — Coach-side Commitment Contract panel ─────────────────────
// Read-only view: shows the in-flight contract for this client (with live
// adherence + days remaining) and a short list of past contracts. Coaches
// can't create contracts on behalf of clients — that's an athlete-driven
// commitment by design.
interface CoachCommitmentContract {
  id: number;
  userId: string;
  startDate: string;
  endDate: string;
  blockWeeks: number;
  targetPct: number;
  stakeCents: number;
  forfeitDestination: string;
  charityKey: string | null;
  status: string;
  finalAdherencePct: number | null;
  adherence: { combinedAdherencePct: number; daysElapsed: number; daysTotal: number } | null;
}

function CommitmentContractCoachPanel({ clientUserId }: { clientUserId: string }) {
  const { data } = useQuery<{ contracts: CoachCommitmentContract[]; forfeitsToCoachCents: number }>({
    queryKey: ["/api/coach/commitment-contracts"],
  });
  if (!data) return null;
  const mine = data.contracts.filter(c => c.userId === clientUserId);
  if (mine.length === 0) return null;
  const active = mine.find(c => c.status === "active" || c.status === "pending_payment");
  const past = mine.filter(c => c !== active).slice(0, 4);
  // Per-client forfeits earned by this coach across all of this client's
  // failed contracts. Surfaces the earnings line the athlete-side spec
  // calls a "friction tax" to coach.
  const forfeitsFromThisClientCents = mine
    .filter(c => c.status === "failed" && c.forfeitDestination === "coach")
    .reduce((s, c) => s + c.stakeCents, 0);

  return (
    <div data-testid="panel-commitment-contract-coach">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--t4)]">Commitment Contract</h3>
        {forfeitsFromThisClientCents > 0 && (
          <span style={{ fontSize: 11, color: "var(--t4)" }} data-testid="text-coach-forfeit-total">
            Earned from forfeits: <strong style={{ color: C.volt }}>${(forfeitsFromThisClientCents / 100).toFixed(0)}</strong>
            <span style={{ opacity: 0.6 }}> · all clients ${(data.forfeitsToCoachCents / 100).toFixed(0)}</span>
          </span>
        )}
      </div>
      {active && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 8, padding: 14, marginBottom: 10 }} data-testid="card-coach-active-contract">
          <div className="flex items-center justify-between">
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, color: C.volt }}>${(active.stakeCents / 100).toFixed(0)}</div>
              <div style={{ fontSize: 11, color: "var(--t4)" }}>
                {active.blockWeeks}wk · target {active.targetPct}% · {active.forfeitDestination === "coach" ? "forfeits to you" : "donates to charity"}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              {active.adherence ? (
                <>
                  <div style={{ fontSize: 18, fontWeight: 800, color: active.adherence.combinedAdherencePct >= active.targetPct ? "#30D158" : "#FFB020" }}>
                    {Math.round(active.adherence.combinedAdherencePct)}%
                  </div>
                  <div style={{ fontSize: 11, color: "var(--t4)" }}>
                    {Math.max(0, active.adherence.daysTotal - active.adherence.daysElapsed)} days left
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 11, color: "var(--t4)" }}>Awaiting payment</div>
              )}
            </div>
          </div>
        </div>
      )}
      {past.length > 0 && (
        <div className="space-y-1.5">
          {past.map(c => (
            <div key={c.id} style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 6, padding: 10, fontSize: 12 }} className="flex items-center justify-between" data-testid={`row-coach-past-contract-${c.id}`}>
              <span>${(c.stakeCents / 100).toFixed(0)} · {c.blockWeeks}wk</span>
              <span style={{ color: c.status === "succeeded" ? "#30D158" : c.status === "failed" ? "#FF453A" : "var(--t4)", fontWeight: 700, textTransform: "uppercase", fontSize: 10, letterSpacing: "0.08em" }}>
                {c.status === "succeeded" ? "Refunded" : c.status === "failed" ? `Forfeit · ${c.forfeitDestination === "coach" ? "to you" : "charity"}` : c.status}
                {c.finalAdherencePct != null ? ` · ${Math.round(c.finalAdherencePct)}%` : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

