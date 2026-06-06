// Pelvic Floor Health Module — postpartum and general women's health.
// Route: /pelvic-floor
//
// Sections:
//   1. Friendly clinical intro
//   2. Daily symptom check-in (leakage, pressure, pain — 0-3 each)
//   3. Daily kegel log (sets × reps)
//   4. Optional notes
//   5. 30-day trend charts (symptoms line, kegel compliance bar)
//   6. Safe Exercise Guidelines card (caution cards for high-symptom days)
//   7. Kegel Protocol card (4-week progressive plan)
//   8. "See a Pelvic PT" CTA when any symptom ≥ 2 for 3+ consecutive days

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Heart, Activity, AlertCircle, CheckCircle2, ChevronDown,
  Dumbbell, TrendingUp, Info, Stethoscope,
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from "recharts";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, tint, Label as VLabel } from "@/lib/volt";

// ── Types ─────────────────────────────────────────────────────────────────────

type SymptomLevel = 0 | 1 | 2 | 3;

interface PelvicFloorLog {
  id: number;
  logDate: string;
  leakageLevel: SymptomLevel;
  pressureLevel: SymptomLevel;
  painLevel: SymptomLevel;
  kegelSetsCompleted: number;
  kegelRepsPerSet: number;
  notes?: string | null;
  createdAt?: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const SYMPTOM_LABELS: Record<SymptomLevel, string> = {
  0: "None",
  1: "Mild",
  2: "Moderate",
  3: "Severe",
};

const SYMPTOM_COLORS: Record<SymptomLevel, string> = {
  0: C.emerald,
  1: C.volt,
  2: C.amber,
  3: C.crimson,
};

const KEGEL_PROTOCOL = [
  { weeks: "Weeks 1–2", sets: 3, reps: 10, hold: 3 },
  { weeks: "Weeks 3–4", sets: 4, reps: 12, hold: 5 },
  { weeks: "Week 5+",   sets: 5, reps: 15, hold: 8 },
];

const CAUTION_EXERCISES = [
  {
    name: "Heavy Lifting",
    description: "Reduce load or avoid on high-symptom days. Prioritise breath and brace technique.",
    icon: Dumbbell,
    color: C.amber,
  },
  {
    name: "Jumping / Plyometrics",
    description: "Box jumps, jump rope, and similar impact movements increase intra-abdominal pressure.",
    icon: TrendingUp,
    color: C.orange,
  },
  {
    name: "High-Impact Cardio",
    description: "Running, HIIT, and sprinting. Consider low-impact alternatives (cycling, swimming) when symptoms are present.",
    icon: Activity,
    color: C.crimson,
  },
];

// ── Helper utilities ──────────────────────────────────────────────────────────

function shortDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Returns true if any single symptom score is ≥ 2 for 3+ consecutive days. */
function shouldShowPtCta(logs: PelvicFloorLog[]): boolean {
  const sorted = [...logs].sort((a, b) => a.logDate.localeCompare(b.logDate));
  const keys: (keyof Pick<PelvicFloorLog, "leakageLevel" | "pressureLevel" | "painLevel">)[] =
    ["leakageLevel", "pressureLevel", "painLevel"];
  for (const key of keys) {
    let streak = 0;
    for (const log of sorted) {
      if (log[key] >= 2) {
        streak++;
        if (streak >= 3) return true;
      } else {
        streak = 0;
      }
    }
  }
  return false;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SymptomSelector({
  label, value, onChange, testPrefix,
}: {
  label: string;
  value: SymptomLevel;
  onChange: (v: SymptomLevel) => void;
  testPrefix: string;
}) {
  const levels: SymptomLevel[] = [0, 1, 2, 3];
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{
        fontSize: 12, fontWeight: 600, color: C.t3,
        letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 8,
      }}>{label}</div>
      <div style={{ display: "flex", gap: 6 }}>
        {levels.map(lvl => {
          const active = value === lvl;
          const col = SYMPTOM_COLORS[lvl];
          return (
            <button
              key={lvl}
              type="button"
              data-testid={`${testPrefix}-${lvl}`}
              onClick={() => onChange(lvl)}
              style={{
                flex: 1, padding: "10px 6px", borderRadius: 10,
                background: active ? tint(col, 18) : tint(C.t4, 5),
                color: active ? col : C.t3,
                border: `1px solid ${active ? col : C.seam}`,
                fontWeight: 700, fontSize: 11, letterSpacing: 0.5,
                cursor: "pointer", transition: "all 0.15s",
                textTransform: "uppercase",
              }}
            >
              {SYMPTOM_LABELS[lvl]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StepSelector({
  label, value, onChange, min, max, unit, testid,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  unit: string;
  testid: string;
}) {
  return (
    <div style={{ flex: 1 }}>
      <div style={{
        fontSize: 11, fontWeight: 600, color: C.t3,
        letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 8,
      }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button
          type="button"
          data-testid={`${testid}-dec`}
          onClick={() => onChange(Math.max(min, value - 1))}
          style={stepBtn()}
        >–</button>
        <div style={{
          flex: 1, textAlign: "center", fontSize: 22, fontWeight: 700,
          color: C.t1, fontFamily: "'Rajdhani', sans-serif",
        }} data-testid={`${testid}-value`}>
          {value}
          <span style={{ fontSize: 12, color: C.t4, marginLeft: 4 }}>{unit}</span>
        </div>
        <button
          type="button"
          data-testid={`${testid}-inc`}
          onClick={() => onChange(Math.min(max, value + 1))}
          style={stepBtn()}
        >+</button>
      </div>
    </div>
  );
}

function stepBtn() {
  return {
    width: 36, height: 36, borderRadius: 10,
    background: tint(C.t4, 8), border: `1px solid ${C.seam}`,
    color: C.t1, fontSize: 18, fontWeight: 700, cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
  } as const;
}

// ── Custom Recharts tooltip ───────────────────────────────────────────────────

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: C.ink, border: `1px solid ${C.seam}`,
      borderRadius: 10, padding: "10px 14px", fontSize: 12,
    }}>
      <div style={{ color: C.t3, marginBottom: 6, fontWeight: 600 }}>{label}</div>
      {payload.map((p: any) => (
        <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: p.color, display: "inline-block" }} />
          <span style={{ color: C.t2 }}>{p.name}:</span>
          <span style={{ color: C.t1, fontWeight: 700 }}>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function PelvicFloor() {
  const { toast } = useToast();
  const qc = useQueryClient();

  // Form state
  const [leakage, setLeakage] = useState<SymptomLevel>(0);
  const [pressure, setPressure] = useState<SymptomLevel>(0);
  const [pain, setPain] = useState<SymptomLevel>(0);
  const [sets, setSets] = useState(3);
  const [reps, setReps] = useState(10);
  const [notes, setNotes] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const logsQuery = useQuery<PelvicFloorLog[]>({
    queryKey: ["/api/pelvic-floor"],
  });

  const logs = logsQuery.data ?? [];

  const logMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/pelvic-floor", {
        logDate: todayIso(),
        leakageLevel: leakage,
        pressureLevel: pressure,
        painLevel: pain,
        kegelSetsCompleted: sets,
        kegelRepsPerSet: reps,
        notes: notes.trim() || null,
      });
      return res.json() as Promise<PelvicFloorLog>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/pelvic-floor"] });
      setSubmitted(true);
      toast({ title: "Check-in saved", description: "Great work — keep it consistent!" });
    },
    onError: (e: any) => {
      toast({
        title: "Couldn't save check-in",
        description: e?.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  // Chart data — last 30 sorted oldest-first
  const chartData = useMemo(() => {
    return [...logs]
      .sort((a, b) => a.logDate.localeCompare(b.logDate))
      .slice(-30)
      .map(l => ({
        date: shortDate(l.logDate),
        Leakage: l.leakageLevel,
        Pressure: l.pressureLevel,
        Pain: l.painLevel,
        kegelSets: l.kegelSetsCompleted,
      }));
  }, [logs]);

  const showPtCta = useMemo(() => shouldShowPtCta(logs), [logs]);

  // Common style helpers
  const wrap = {
    minHeight: "100vh",
    background: C.void,
    color: C.t1,
    padding: "16px 16px 80px",
    maxWidth: 600,
    margin: "0 auto",
  } as const;

  const card = {
    background: tint(C.ink, 60),
    border: `1px solid ${C.seam}`,
    borderRadius: 14,
    padding: "18px 16px",
    marginBottom: 16,
  } as const;

  const titleStyle = {
    fontFamily: "'Bebas Neue','Anton',sans-serif",
    fontSize: 32,
    lineHeight: 0.95,
    letterSpacing: 1.2,
    textTransform: "uppercase" as const,
  };

  const sectionTitle = {
    fontSize: 13,
    fontWeight: 700,
    color: C.t1,
    marginBottom: 14,
    display: "flex",
    alignItems: "center",
    gap: 8,
  } as const;

  return (
    <div style={wrap} data-testid="page-pelvic-floor">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          <div style={{
            width: 38, height: 38, borderRadius: 12,
            background: tint(C.orchid, 14),
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Heart size={20} color={C.orchid} />
          </div>
          <div style={{ ...titleStyle }}>
            <span style={{ color: C.orchid }}>Pelvic</span> Floor Health
          </div>
        </div>
        <p style={{ fontSize: 13, color: C.t3, lineHeight: 1.6, maxWidth: 520 }}>
          The pelvic floor is a group of muscles that support your bladder, bowel, and uterus.
          Keeping them strong helps with core stability, bladder control, and postpartum recovery.
          Daily awareness — even brief — makes a real difference over time.
        </p>
      </div>

      {/* ── See a Pelvic PT CTA (conditional) ─────────────────────────────── */}
      {showPtCta && (
        <div
          data-testid="card-pelvic-pt-cta"
          style={{
            background: tint(C.orchid, 6),
            border: `1px solid ${tint(C.orchid, 30)}`,
            borderLeft: `4px solid ${C.orchid}`,
            borderRadius: 14,
            padding: "16px 16px",
            marginBottom: 16,
            display: "flex",
            gap: 12,
            alignItems: "flex-start",
          }}
        >
          <Stethoscope size={20} color={C.orchid} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: C.orchid, marginBottom: 4 }}>
              Consider seeing a Pelvic Floor PT
            </div>
            <div style={{ fontSize: 12.5, color: C.t2, lineHeight: 1.55 }}>
              You've logged moderate or higher symptoms for 3 or more consecutive days.
              A pelvic floor physiotherapist can provide personalised assessment and treatment —
              many symptoms respond very well to hands-on care.
            </div>
          </div>
        </div>
      )}

      {/* ── Daily Check-in ─────────────────────────────────────────────────── */}
      <div style={card} data-testid="card-daily-checkin">
        <div style={sectionTitle}>
          <Activity size={16} color={C.volt} />
          Today's Check-in
        </div>

        {submitted ? (
          <div style={{ textAlign: "center", padding: "20px 0" }} data-testid="checkin-submitted">
            <CheckCircle2 size={32} color={C.emerald} style={{ margin: "0 auto 10px" }} />
            <div style={{ fontWeight: 700, color: C.emerald, fontSize: 15 }}>Check-in logged!</div>
            <div style={{ fontSize: 12, color: C.t3, marginTop: 4 }}>Come back tomorrow to continue your streak.</div>
            <button
              type="button"
              onClick={() => setSubmitted(false)}
              data-testid="button-checkin-again"
              style={{
                marginTop: 14, padding: "9px 18px", borderRadius: 10,
                background: "transparent", color: C.t3,
                border: `1px solid ${C.seam}`, fontSize: 12, cursor: "pointer",
              }}
            >
              Edit today's log
            </button>
          </div>
        ) : (
          <>
            <SymptomSelector
              label="Leakage"
              value={leakage}
              onChange={setLeakage}
              testPrefix="sel-leakage"
            />
            <SymptomSelector
              label="Pressure / Prolapse feeling"
              value={pressure}
              onChange={setPressure}
              testPrefix="sel-pressure"
            />
            <SymptomSelector
              label="Pain or Discomfort"
              value={pain}
              onChange={setPain}
              testPrefix="sel-pain"
            />

            <div style={{ marginBottom: 16 }}>
              <div style={{
                fontSize: 12, fontWeight: 600, color: C.t3,
                letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 12,
              }}>
                Kegel Sets Completed Today
              </div>
              <div style={{ display: "flex", gap: 16 }}>
                <StepSelector
                  label="Sets"
                  value={sets}
                  onChange={setSets}
                  min={0}
                  max={5}
                  unit="sets"
                  testid="kegel-sets"
                />
                <div style={{ width: 1, background: C.seam, margin: "0 4px" }} />
                <StepSelector
                  label="Reps per Set"
                  value={reps}
                  onChange={setReps}
                  min={0}
                  max={20}
                  unit="reps"
                  testid="kegel-reps"
                />
              </div>
            </div>

            <div style={{ marginBottom: 18 }}>
              <div style={{
                fontSize: 11, fontWeight: 600, color: C.t3,
                letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 8,
              }}>
                Notes (optional)
              </div>
              <textarea
                data-testid="input-pelvic-notes"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="How are you feeling today? Any observations…"
                style={{
                  width: "100%", padding: "10px 12px", borderRadius: 10,
                  background: tint(C.t4, 5), color: C.t1,
                  border: `1px solid ${C.seam}`, fontSize: 13,
                  resize: "vertical", boxSizing: "border-box",
                  fontFamily: "inherit",
                }}
              />
            </div>

            <button
              type="button"
              data-testid="button-submit-checkin"
              onClick={() => logMutation.mutate()}
              disabled={logMutation.isPending}
              style={{
                width: "100%", padding: "13px 14px", borderRadius: 10,
                background: logMutation.isPending ? tint(C.orchid, 50) : C.orchid,
                color: "#fff", border: "none",
                fontWeight: 700, fontSize: 13, letterSpacing: 0.6,
                textTransform: "uppercase", cursor: logMutation.isPending ? "default" : "pointer",
              }}
            >
              {logMutation.isPending ? "Saving…" : "Save Check-in"}
            </button>
          </>
        )}
      </div>

      {/* ── 30-Day Charts ──────────────────────────────────────────────────── */}
      {chartData.length > 0 && (
        <div style={card} data-testid="card-pelvic-charts">
          <div style={sectionTitle}>
            <TrendingUp size={16} color={C.sapphire} />
            30-Day Trends
          </div>

          <div style={{
            fontSize: 11, fontWeight: 600, color: C.t3,
            letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 10,
          }}>
            Symptoms (0 = None, 3 = Severe)
          </div>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={chartData} margin={{ top: 4, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={tint(C.seam, 60)} />
              <XAxis
                dataKey="date"
                tick={{ fill: C.t4, fontSize: 10 }}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={[0, 3]}
                ticks={[0, 1, 2, 3]}
                tick={{ fill: C.t4, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend
                wrapperStyle={{ fontSize: 11, color: C.t3, paddingTop: 8 }}
              />
              <Line
                type="monotone" dataKey="Leakage"
                stroke={C.sapphire} strokeWidth={2} dot={false}
              />
              <Line
                type="monotone" dataKey="Pressure"
                stroke={C.amber} strokeWidth={2} dot={false}
              />
              <Line
                type="monotone" dataKey="Pain"
                stroke={C.crimson} strokeWidth={2} dot={false}
              />
            </LineChart>
          </ResponsiveContainer>

          <div style={{
            fontSize: 11, fontWeight: 600, color: C.t3,
            letterSpacing: 1.1, textTransform: "uppercase",
            marginTop: 20, marginBottom: 10,
          }}>
            Kegel Sets Completed
          </div>
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={chartData} margin={{ top: 4, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={tint(C.seam, 60)} />
              <XAxis
                dataKey="date"
                tick={{ fill: C.t4, fontSize: 10 }}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={[0, 5]}
                ticks={[0, 1, 2, 3, 4, 5]}
                tick={{ fill: C.t4, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="kegelSets" name="Sets" fill={C.orchid} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* ── Safe Exercise Guidelines ────────────────────────────────────────── */}
      <div style={card} data-testid="card-exercise-guidelines">
        <div style={sectionTitle}>
          <AlertCircle size={16} color={C.amber} />
          Safe Exercise Guidelines
        </div>
        <p style={{ fontSize: 12.5, color: C.t3, lineHeight: 1.55, marginBottom: 14 }}>
          On high-symptom days (Moderate or Severe), consider modifying or skipping
          the following exercise types. Always prioritise symptom management over performance.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {CAUTION_EXERCISES.map(ex => {
            const Icon = ex.icon;
            return (
              <div
                key={ex.name}
                data-testid={`card-caution-${ex.name.toLowerCase().replace(/\s+/g, "-")}`}
                style={{
                  background: tint(ex.color, 6),
                  border: `1px solid ${tint(ex.color, 20)}`,
                  borderLeft: `3px solid ${ex.color}`,
                  borderRadius: 10,
                  padding: "12px 14px",
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                }}
              >
                <Icon size={18} color={ex.color} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: ex.color, marginBottom: 4 }}>
                    {ex.name}
                  </div>
                  <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>
                    {ex.description}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Kegel Protocol ─────────────────────────────────────────────────── */}
      <div style={card} data-testid="card-kegel-protocol">
        <div style={sectionTitle}>
          <Heart size={16} color={C.orchid} />
          Progressive Kegel Protocol
        </div>
        <p style={{ fontSize: 12.5, color: C.t3, lineHeight: 1.55, marginBottom: 16 }}>
          A structured progression builds strength sustainably. Hold each contraction for
          the listed duration, then fully relax — the relaxation phase is just as important.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {KEGEL_PROTOCOL.map((week, i) => (
            <div
              key={week.weeks}
              data-testid={`card-protocol-week-${i + 1}`}
              style={{
                background: tint(C.orchid, i === 0 ? 8 : i === 1 ? 6 : 5),
                border: `1px solid ${tint(C.orchid, i === 0 ? 22 : i === 1 ? 16 : 12)}`,
                borderRadius: 10,
                padding: "12px 14px",
                display: "flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <div style={{
                width: 34, height: 34, borderRadius: 10,
                background: tint(C.orchid, 18),
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 14, fontWeight: 700, color: C.orchid,
                flexShrink: 0,
              }}>
                {i + 1}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: C.t1, marginBottom: 3 }}>
                  {week.weeks}
                </div>
                <div style={{ fontSize: 12, color: C.t3 }}>
                  {week.sets} sets × {week.reps} reps · {week.hold}s hold
                </div>
              </div>
              <div style={{
                textAlign: "right",
                fontSize: 11, color: C.orchid, fontWeight: 600,
              }}>
                {week.hold}s<br />
                <span style={{ color: C.t4, fontWeight: 400 }}>hold</span>
              </div>
            </div>
          ))}
        </div>
        <div style={{
          marginTop: 14, padding: "10px 12px",
          background: tint(C.ink, 40), border: `1px solid ${C.seam}`,
          borderRadius: 10, display: "flex", gap: 8, alignItems: "flex-start",
        }}>
          <Info size={14} color={C.t4} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: 11.5, color: C.t3, lineHeight: 1.55 }}>
            Squeeze as if stopping the flow of urine, hold for the recommended time, then
            completely relax for equal time. Avoid holding your breath — breathe normally throughout.
          </div>
        </div>
      </div>

    </div>
  );
}
