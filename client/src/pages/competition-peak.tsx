/**
 * client/src/pages/competition-peak.tsx
 *
 * Page: Competition Peaking Calculator. Allows athletes to create
 * competition goals and view AI-generated periodization plans with
 * a visual phase timeline.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, tint, Ic, Label, Num, ThinBar, Dots } from "@/lib/volt";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Trophy,
  Target,
  Calendar,
  Trash2,
  Plus,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Zap,
  Apple,
  BookOpen,
  ArrowLeft,
} from "lucide-react";
import { Link } from "wouter";
import { asDate } from "@/lib/dates";
import { kgToLb, lbToKg } from "@/lib/units";
import { useUnits } from "@/hooks/use-units";

// ─── Types ────────────────────────────────────────────────────────────

type Sport = "powerlifting" | "weightlifting" | "bodybuilding" | "crossfit" | "other";

interface CompetitionGoal {
  id: number;
  name: string;
  competitionDate: string;
  sport: Sport;
  targetBodyweightKg?: number | null;
  targetTotalKg?: number | null;
  createdAt: string;
}

interface PeriodizationPhase {
  phaseName: string;
  phaseType: "Hypertrophy" | "Strength" | "Peaking" | "Peak Week";
  startDate: string;
  endDate: string;
  weeksOut: number;
  focusDescription: string;
  intensityMin: number | null;
  intensityMax: number | null;
  keyExercises: string[];
  weeklyPrescription: string;
  nutritionNotes: string;
}

interface PeriodizationPlan {
  phases: PeriodizationPhase[];
  totalWeeks: number;
  competitionDate: string;
}

/** The server's phase, as this page draws it. */
interface ServerPhase {
  name: string; startDate: string; endDate: string; weeksOut: number; focus: string;
  intensityRange: string; keyExercises: string[]; weeklyPrescription: string; nutritionNotes: string;
}
function toPhase(p: ServerPhase): PeriodizationPhase {
  const n = p.name.toLowerCase();
  const phaseType: PeriodizationPhase["phaseType"] =
    /peak week|taper|final prep|competition week/.test(n) ? "Peak Week"
    : /peaking|pre-contest|competition (prep|conditioning)|immediate/.test(n) ? "Peaking"
    : /strength|intensification|contest prep/.test(n) ? "Strength" : "Hypertrophy";
  const [lo, hi] = (p.intensityRange.match(/\d+/g) ?? []).map(Number);
  return {
    phaseName: p.name, phaseType, startDate: p.startDate, endDate: p.endDate, weeksOut: p.weeksOut,
    focusDescription: p.focus, intensityMin: lo ?? null, intensityMax: hi ?? lo ?? null,
    keyExercises: p.keyExercises, weeklyPrescription: p.weeklyPrescription, nutritionNotes: p.nutritionNotes,
  };
}
const weeksText = (n: number) => `${n} week${n === 1 ? "" : "s"}`;

// ─── Design tokens ────────────────────────────────────────────────────

const D = {
  bg: C.ink,
  card: C.ink2,
  card2: C.ink3,
  border: C.seam,
  border2: C.seamB,
  white: C.t1,
  off: C.t2,
  soft: C.t3,
  muted: C.t4,
  volt: C.volt,
  blue: C.sapphire,
  orange: C.amber,
  red: C.crimson,
  gold: "#F5C842",
  sans: "var(--font-sans)",
  disp: "var(--font-sans)",
};

// ─── Phase color map ──────────────────────────────────────────────────

function phaseColor(type: PeriodizationPhase["phaseType"]): string {
  switch (type) {
    case "Hypertrophy": return D.blue;
    case "Strength": return D.orange;
    case "Peaking": return D.red;
    case "Peak Week": return D.gold;
    default: return D.volt;
  }
}

function phaseIcon(type: PeriodizationPhase["phaseType"]) {
  switch (type) {
    case "Hypertrophy": return <Dumbbell size={14} />;
    case "Strength": return <Zap size={14} />;
    case "Peaking": return <Flame size={14} />;
    case "Peak Week": return <Trophy size={14} />;
    default: return <Target size={14} />;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────

function fmtDate(iso: string): string {
  return asDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function weeksUntil(dateStr: string): number {
  const now = new Date();
  const target = asDate(dateStr);
  const ms = target.getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24 * 7)));
}

function sportLabel(s: Sport): string {
  return { powerlifting: "Powerlifting", weightlifting: "Weightlifting", bodybuilding: "Bodybuilding", crossfit: "CrossFit", other: "Other" }[s] ?? s;
}

// ─── Phase Card ───────────────────────────────────────────────────────

function PhaseCard({ phase, index, total }: { phase: PeriodizationPhase; index: number; total: number }) {
  const color = phaseColor(phase.phaseType);
  const [open, setOpen] = useState(false);

  return (
    <div
      data-testid={`phase-card-${index}`}
      style={{
        background: D.card,
        border: `1px solid ${D.border}`,
        borderLeft: `3px solid ${color}`,
        borderRadius: 10,
        overflow: "hidden",
        transition: "box-shadow 0.15s",
      }}
    >
      {/* Timeline connector */}
      <div style={{ display: "flex", alignItems: "stretch" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "16px 0 16px 0", width: 40, flexShrink: 0 }}>
          <div style={{
            width: 28, height: 28, borderRadius: "50%",
            background: tint(color, 18),
            border: `2px solid ${color}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            color: color, flexShrink: 0,
          }}>
            {phaseIcon(phase.phaseType)}
          </div>
          {index < total - 1 && (
            <div style={{ width: 2, flex: 1, background: D.border, marginTop: 6 }} />
          )}
        </div>

        <div style={{ flex: 1, padding: "14px 14px 14px 8px" }}>
          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{
                background: tint(color, 14),
                color, fontSize: 9, fontWeight: 700, letterSpacing: 1.5,
                textTransform: "uppercase", padding: "2px 7px", borderRadius: 4,
                fontFamily: D.sans,
              }}>
                {phase.phaseType}
              </span>
              <span style={{ color: D.muted, fontSize: 11, fontFamily: D.sans }}>
                {weeksText(phase.weeksOut)} out
              </span>
            </div>
            <button
              onClick={() => setOpen(!open)}
              style={{
                background: "transparent", border: "none", cursor: "pointer",
                color: D.muted, display: "flex", alignItems: "center", gap: 3,
                fontSize: 11, fontFamily: D.sans, padding: 4,
              }}
              aria-label={open ? "Collapse phase" : "Expand phase"}
            >
              {open ? "Less" : "More"}
              <ChevronRight size={12} style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 0.2s" }} />
            </button>
          </div>

          {/* Phase name */}
          <div style={{ fontSize: 15, fontWeight: 700, color: D.white, fontFamily: D.disp, marginBottom: 4 }}>
            {phase.phaseName}
          </div>

          {/* Dates */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Calendar size={12} color={D.muted} />
            <span style={{ fontSize: 11, color: D.soft, fontFamily: D.sans }}>
              {fmtDate(phase.startDate)} — {fmtDate(phase.endDate)}
            </span>
          </div>

          {/* Intensity bar */}
          {phase.intensityMin != null && phase.intensityMax != null && <div style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <Label color={D.muted}>Intensity</Label>
              <span style={{ fontSize: 11, color, fontFamily: D.sans, fontWeight: 700 }}>
                {phase.intensityMin}–{phase.intensityMax}%
              </span>
            </div>
            <div style={{ height: 4, background: D.border, borderRadius: 2, overflow: "hidden" }}>
              <div style={{
                height: "100%",
                marginLeft: `${phase.intensityMin}%`,
                width: `${Math.max(1, phase.intensityMax - phase.intensityMin)}%`,
                background: color,
                borderRadius: 2,
                boxShadow: `0 0 8px ${tint(color, 40)}`,
              }} />
            </div>
          </div>}

          {/* Focus */}
          <p style={{ fontSize: 12, color: D.soft, fontFamily: D.sans, margin: "0 0 6px 0", lineHeight: 1.5 }}>
            {phase.focusDescription}
          </p>

          {/* Expanded details */}
          {open && (
            <div style={{ marginTop: 12, borderTop: `1px solid ${D.border}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Key exercises */}
              {phase.keyExercises && phase.keyExercises.length > 0 && (
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <Dumbbell size={12} color={color} />
                    <Label color={D.muted}>Key Exercises</Label>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {phase.keyExercises.map((ex, i) => (
                      <span key={i} style={{
                        background: D.card2, color: D.off,
                        fontSize: 11, fontFamily: D.sans,
                        padding: "3px 8px", borderRadius: 4,
                        border: `1px solid ${D.border}`,
                      }}>
                        {ex}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Weekly prescription */}
              {phase.weeklyPrescription && (
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                    <BookOpen size={12} color={color} />
                    <Label color={D.muted}>Weekly Prescription</Label>
                  </div>
                  <p style={{ fontSize: 12, color: D.soft, fontFamily: D.sans, margin: 0, lineHeight: 1.5 }}>
                    {phase.weeklyPrescription}
                  </p>
                </div>
              )}

              {/* Nutrition notes */}
              {phase.nutritionNotes && (
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                    <Apple size={12} color={color} />
                    <Label color={D.muted}>Nutrition Notes</Label>
                  </div>
                  <p style={{ fontSize: 12, color: D.soft, fontFamily: D.sans, margin: 0, lineHeight: 1.5 }}>
                    {phase.nutritionNotes}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Goal Card ────────────────────────────────────────────────────────

function GoalListItem({
  goal,
  isSelected,
  onSelect,
  onDelete,
}: {
  goal: CompetitionGoal;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const weeks = weeksUntil(goal.competitionDate);
  const isPast = weeks === 0;

  return (
    <div
      data-testid={`goal-item-${goal.id}`}
      onClick={onSelect}
      style={{
        background: isSelected ? tint(D.volt, 8) : D.card,
        border: `1px solid ${isSelected ? D.volt : D.border}`,
        borderRadius: 10,
        padding: "12px 14px",
        cursor: "pointer",
        transition: "border-color 0.15s, background 0.15s",
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <div style={{
        width: 36, height: 36, borderRadius: 8,
        background: tint(D.volt, 12),
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
      }}>
        <Trophy size={18} color={D.volt} />
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: D.white, fontFamily: D.disp, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {goal.name}
        </div>
        <div style={{ fontSize: 11, color: D.muted, fontFamily: D.sans, marginTop: 2 }}>
          {sportLabel(goal.sport)} · {fmtDate(goal.competitionDate)}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {isPast ? (
          <span style={{ fontSize: 10, color: D.muted, fontFamily: D.sans }}>Past</span>
        ) : (
          <span style={{ fontSize: 11, color: D.volt, fontWeight: 700, fontFamily: D.sans }}>
            {weeks}w
          </span>
        )}
        <button
          data-testid={`button-delete-goal-${goal.id}`}
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          aria-label="Delete goal"
          style={{
            background: "transparent", border: "none", cursor: "pointer",
            color: D.muted, padding: 4, display: "flex", alignItems: "center",
            borderRadius: 4,
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Create Form ──────────────────────────────────────────────────────

function inputStyle(focused?: boolean): React.CSSProperties {
  return {
    background: "#111",
    border: `1px solid ${focused ? D.volt : D.border}`,
    borderRadius: 7,
    color: D.white,
    fontSize: 14,
    fontFamily: D.sans,
    padding: "8px 12px",
    width: "100%",
    outline: "none",
    boxSizing: "border-box" as const,
    transition: "border-color 0.15s",
  };
}

function fieldLabel(text: string, optional?: boolean) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 5 }}>
      <Label color={D.muted}>{text}</Label>
      {optional && <span style={{ fontSize: 9, color: D.muted, fontFamily: D.sans }}>(optional)</span>}
    </div>
  );
}

interface CreateFormData {
  name: string;
  competitionDate: string;
  sport: Sport | "";
  targetBodyweightKg: string;
  targetTotalKg: string;
}

function CreateGoalForm({ onSuccess }: { onSuccess: () => void }) {
  const { toast } = useToast();
  const { weightUnit } = useUnits();
  // Targets are typed in her unit and stored in kilograms.
  const typedKg = (v: string) => Math.round((weightUnit === "lb" ? lbToKg(parseFloat(v)) : parseFloat(v)) * 100) / 100;
  const [form, setForm] = useState<CreateFormData>({
    name: "",
    competitionDate: "",
    sport: "",
    targetBodyweightKg: "",
    targetTotalKg: "",
  });
  const [focused, setFocused] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: async (data: CreateFormData) => {
      const body: Record<string, unknown> = {
        name: data.name,
        competitionDate: data.competitionDate,
        sport: data.sport,
      };
      if (data.targetBodyweightKg) body.targetBodyweightKg = typedKg(data.targetBodyweightKg);
      if (data.targetTotalKg) body.targetTotalKg = typedKg(data.targetTotalKg);
      const res = await apiRequest("POST", "/api/competition-goals", body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/competition-goals"] });
      toast({ title: "Competition goal created!", description: "Your periodization plan is ready." });
      onSuccess();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to create goal", description: err.message, variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { toast({ title: "Name is required", variant: "destructive" }); return; }
    if (!form.competitionDate) { toast({ title: "Competition date is required", variant: "destructive" }); return; }
    if (!form.sport) { toast({ title: "Sport is required", variant: "destructive" }); return; }
    createMut.mutate(form);
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        {fieldLabel("Goal Name")}
        <input
          data-testid="input-goal-name"
          type="text"
          placeholder='e.g. "Nationals 2026"'
          value={form.name}
          onChange={(e) => setForm(p => ({ ...p, name: e.target.value }))}
          onFocus={() => setFocused("name")}
          onBlur={() => setFocused(null)}
          style={inputStyle(focused === "name")}
        />
      </div>

      <div>
        {fieldLabel("Competition Date")}
        <input
          data-testid="input-competition-date"
          type="date"
          value={form.competitionDate}
          onChange={(e) => setForm(p => ({ ...p, competitionDate: e.target.value }))}
          onFocus={() => setFocused("date")}
          onBlur={() => setFocused(null)}
          style={{ ...inputStyle(focused === "date"), colorScheme: "dark" }}
        />
      </div>

      <div>
        {fieldLabel("Sport")}
        <Select
          value={form.sport}
          onValueChange={(v) => setForm(p => ({ ...p, sport: v as Sport }))}
        >
          <SelectTrigger aria-label="Sport"
            data-testid="select-sport"
            style={{ background: "#111", border: `1px solid ${D.border}`, color: D.white, fontFamily: D.sans }}
          >
            <SelectValue placeholder="Select sport" />
          </SelectTrigger>
          <SelectContent style={{ background: "#111", border: `1px solid ${D.border}` }}>
            <SelectItem value="powerlifting" style={{ color: D.white }}>Powerlifting</SelectItem>
            <SelectItem value="weightlifting" style={{ color: D.white }}>Weightlifting</SelectItem>
            <SelectItem value="bodybuilding" style={{ color: D.white }}>Bodybuilding</SelectItem>
            <SelectItem value="crossfit" style={{ color: D.white }}>CrossFit</SelectItem>
            <SelectItem value="other" style={{ color: D.white }}>Other</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          {fieldLabel(`Target Bodyweight (${weightUnit})`, true)}
          <input
            data-testid="input-target-bodyweight"
            type="number"
            step="0.1"
            min="0"
            placeholder={weightUnit === "lb" ? "183" : "83"}
            value={form.targetBodyweightKg}
            onChange={(e) => setForm(p => ({ ...p, targetBodyweightKg: e.target.value }))}
            onFocus={() => setFocused("bw")}
            onBlur={() => setFocused(null)}
            style={inputStyle(focused === "bw")}
          />
        </div>
        <div>
          {fieldLabel(`Target Total (${weightUnit})`, true)}
          <input
            data-testid="input-target-total"
            type="number"
            step="0.5"
            min="0"
            placeholder={weightUnit === "lb" ? "1320" : "600"}
            value={form.targetTotalKg}
            onChange={(e) => setForm(p => ({ ...p, targetTotalKg: e.target.value }))}
            onFocus={() => setFocused("total")}
            onBlur={() => setFocused(null)}
            style={inputStyle(focused === "total")}
          />
        </div>
      </div>

      <button
        data-testid="button-create-goal"
        type="submit"
        disabled={createMut.isPending}
        style={{
          background: createMut.isPending ? tint(D.volt, 40) : D.volt,
          color: "#000",
          border: "none",
          borderRadius: 8,
          padding: "11px 0",
          fontSize: 14,
          fontWeight: 800,
          fontFamily: D.sans,
          cursor: createMut.isPending ? "not-allowed" : "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          letterSpacing: 0.3,
        }}
      >
        {createMut.isPending ? <Dots color="#000" /> : <><Plus size={16} /> Create Competition Goal</>}
      </button>
    </form>
  );
}

// ─── Plan View ────────────────────────────────────────────────────────

function PlanView({ goalId, competitionDate }: { goalId: number; competitionDate: string }) {
  const { data: plan, isLoading, isError } = useQuery<PeriodizationPlan>({
    queryKey: ["/api/competition-goals", goalId, "plan"],
    queryFn: async () => {
      const res = await fetch(`/api/competition-goals/${goalId}/plan`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      const raw = await res.json();
      return { ...raw, phases: (raw.phases ?? []).map(toPhase) };
    },
  });

  const weeks = weeksUntil(competitionDate);

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {[1, 2, 3, 4].map(i => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (isError || !plan) {
    return (
      <div style={{
        background: D.card, border: `1px solid ${D.border}`, borderRadius: 10,
        padding: 20, textAlign: "center",
      }}>
        <Target size={32} color={D.muted} style={{ margin: "0 auto 10px" }} />
        <p style={{ color: D.muted, fontFamily: D.sans, fontSize: 13 }}>
          Could not load periodization plan. The plan will be generated after goal creation.
        </p>
      </div>
    );
  }

  // Phase type legend colors
  const phaseTypes = ["Hypertrophy", "Strength", "Peaking", "Peak Week"] as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Stats bar */}
      <div style={{
        background: D.card, border: `1px solid ${D.border}`, borderRadius: 10,
        padding: "12px 16px",
        display: "grid", gridTemplateColumns: "1fr 1fr 1fr",
        gap: 12,
      }}>
        <div style={{ textAlign: "center" }}>
          <Num size={24} color={D.volt} unit="wks">{plan.totalWeeks}</Num>
          <Label color={D.muted} style={{ marginTop: 4 }}>Total Weeks</Label>
        </div>
        <div style={{ textAlign: "center" }}>
          <Num size={24} color={weeks > 4 ? D.volt : D.red} unit="wks">{weeks}</Num>
          <Label color={D.muted} style={{ marginTop: 4 }}>Until Comp</Label>
        </div>
        <div style={{ textAlign: "center" }}>
          <Num size={24} color={D.white}>{plan.phases.length}</Num>
          <Label color={D.muted} style={{ marginTop: 4 }}>Phases</Label>
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {phaseTypes.map(pt => (
          <div key={pt} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: 2, background: phaseColor(pt) }} />
            <span style={{ fontSize: 11, color: D.muted, fontFamily: D.sans }}>{pt}</span>
          </div>
        ))}
      </div>

      {/* Timeline bar */}
      {plan.phases.length > 0 && (
        <div style={{ height: 8, borderRadius: 4, overflow: "hidden", display: "flex" }}>
          {plan.phases.map((ph, i) => (
            <div
              key={i}
              title={ph.phaseName}
              style={{
                flex: 1,
                background: phaseColor(ph.phaseType),
                marginRight: i < plan.phases.length - 1 ? 2 : 0,
              }}
            />
          ))}
        </div>
      )}

      {/* Phase cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
        {plan.phases.map((phase, i) => (
          <PhaseCard key={i} phase={phase} index={i} total={plan.phases.length} />
        ))}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────

export default function CompetitionPeakPage() {
  const { weightUnit } = useUnits();
  const showKg = (kg: number) => `${Math.round((weightUnit === "lb" ? kgToLb(kg) : kg) * 10) / 10} ${weightUnit}`;
  const { toast } = useToast();
  const [selectedGoalId, setSelectedGoalId] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const goalsQ = useQuery<CompetitionGoal[]>({
    queryKey: ["/api/competition-goals"],
    queryFn: async () => {
      const res = await fetch("/api/competition-goals", { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/competition-goals/${id}`),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/competition-goals"] });
      if (selectedGoalId === id) setSelectedGoalId(null);
      toast({ title: "Goal deleted" });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to delete", description: err.message, variant: "destructive" });
    },
  });

  const goals = goalsQ.data ?? [];
  const selectedGoal = goals.find(g => g.id === selectedGoalId) ?? null;

  // Auto-select first goal when loaded
  if (!selectedGoalId && goals.length > 0 && !goalsQ.isLoading) {
    setSelectedGoalId(goals[0].id);
  }

  const countdownWeeks = selectedGoal ? weeksUntil(selectedGoal.competitionDate) : null;

  return (
    <div
      data-testid="page-competition-peak"
      style={{
        minHeight: "100vh",
        background: D.bg,
        color: D.white,
        fontFamily: D.sans,
        padding: "0 0 80px",
      }}
    >
      {/* Header */}
      <div style={{
        background: D.card,
        borderBottom: `1px solid ${D.border}`,
        padding: "16px 20px",
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <div style={{ maxWidth: 700, margin: "0 auto", display: "flex", alignItems: "center", gap: 12 }}>
          <Link href="/">
            <button
              aria-label="Back"
              style={{ background: "transparent", border: "none", color: D.muted, cursor: "pointer", display: "flex", alignItems: "center", padding: 4 }}
            >
              <ArrowLeft size={20} />
            </button>
          </Link>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Trophy size={18} color={D.volt} />
              <span style={{ fontSize: 17, fontWeight: 800, color: D.white, fontFamily: D.disp, letterSpacing: 0.5 }}>
                Competition Peaking
              </span>
            </div>
            {selectedGoal && countdownWeeks !== null && (
              <div style={{ fontSize: 11, color: D.muted, marginTop: 2 }}>
                <span style={{ color: countdownWeeks <= 4 ? D.red : D.volt, fontWeight: 700 }}>
                  {countdownWeeks} week{countdownWeeks !== 1 ? "s" : ""}
                </span>
                {" "}until competition
              </div>
            )}
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <button
                data-testid="button-open-create"
                style={{
                  background: D.volt,
                  color: "#000",
                  border: "none",
                  borderRadius: 8,
                  padding: "8px 14px",
                  fontSize: 13,
                  fontWeight: 800,
                  fontFamily: D.sans,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Plus size={15} />
                New Goal
              </button>
            </DialogTrigger>
            <DialogContent style={{ background: "#111", border: `1px solid ${D.border}`, maxWidth: 480 }}>
              <DialogHeader>
                <DialogTitle style={{ color: D.white, fontFamily: D.disp, fontSize: 18 }}>
                  Create Competition Goal
                </DialogTitle>
              </DialogHeader>
              <CreateGoalForm onSuccess={() => setDialogOpen(false)} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div style={{ maxWidth: 700, margin: "0 auto", padding: "20px 16px" }}>
        {/* Goals list */}
        {goalsQ.isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {[1, 2].map(i => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
          </div>
        ) : goals.length === 0 ? (
          <div style={{
            background: D.card,
            border: `1px solid ${D.border}`,
            borderRadius: 12,
            padding: "32px 20px",
            textAlign: "center",
            marginBottom: 24,
          }}>
            <Trophy size={40} color={D.muted} style={{ margin: "0 auto 12px" }} />
            <div style={{ fontSize: 16, fontWeight: 700, color: D.white, marginBottom: 6 }}>
              No competition goals yet
            </div>
            <p style={{ fontSize: 13, color: D.muted, margin: "0 0 16px", lineHeight: 1.5 }}>
              Create your first competition goal to generate a periodization plan tailored to your timeline.
            </p>
            <button
              onClick={() => setDialogOpen(true)}
              style={{
                background: D.volt, color: "#000", border: "none",
                borderRadius: 8, padding: "10px 20px", fontSize: 14,
                fontWeight: 800, fontFamily: D.sans, cursor: "pointer",
                display: "inline-flex", alignItems: "center", gap: 6,
              }}
            >
              <Plus size={15} /> Create Your First Goal
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {goals.map(goal => (
              <GoalListItem
                key={goal.id}
                goal={goal}
                isSelected={selectedGoalId === goal.id}
                onSelect={() => setSelectedGoalId(goal.id)}
                onDelete={() => deleteMut.mutate(goal.id)}
              />
            ))}
          </div>
        )}

        {/* Plan view */}
        {selectedGoal && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <Target size={14} color={D.volt} />
              <Label color={D.volt}>Periodization Plan</Label>
              <span style={{ fontSize: 11, color: D.muted, fontFamily: D.sans }}>
                {selectedGoal.name} · {sportLabel(selectedGoal.sport)}
              </span>
            </div>

            {/* Countdown */}
            {countdownWeeks !== null && (
              <div style={{
                background: countdownWeeks <= 4 ? tint(D.red, 10) : tint(D.volt, 8),
                border: `1px solid ${countdownWeeks <= 4 ? tint(D.red, 25) : tint(D.volt, 20)}`,
                borderRadius: 10,
                padding: "12px 16px",
                marginBottom: 16,
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}>
                <Clock size={18} color={countdownWeeks <= 4 ? D.red : D.volt} />
                <div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: D.white, fontFamily: D.disp }}>
                    {countdownWeeks > 0
                      ? `${countdownWeeks} week${countdownWeeks !== 1 ? "s" : ""} until competition`
                      : "Competition day!"}
                  </div>
                  <div style={{ fontSize: 11, color: D.muted, fontFamily: D.sans, marginTop: 2 }}>
                    {fmtDate(selectedGoal.competitionDate)} · {sportLabel(selectedGoal.sport)}
                    {selectedGoal.targetTotalKg && ` · Target: ${showKg(selectedGoal.targetTotalKg)} total`}
                    {selectedGoal.targetBodyweightKg && ` · ${showKg(selectedGoal.targetBodyweightKg)} bodyweight`}
                  </div>
                </div>
              </div>
            )}

            <PlanView goalId={selectedGoal.id} competitionDate={selectedGoal.competitionDate} />
          </div>
        )}
      </div>
    </div>
  );
}
