/**
 * client/src/pages/power-profile.tsx
 *
 * Page: Power Profile / Rate of Force Development.
 * Route: /power-profile
 * Displays mean propulsive velocity trends, load-velocity profiles,
 * peak velocity cards, and a VBT device connect prompt.
 */

import { useState, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Zap, TrendingUp, Activity, BarChart3 } from "lucide-react";
import { C, tint, Dots, Label, Num, Rule } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ATHLETIC_TEST_TYPES, ATHLETIC_TESTS, RATING_LABELS, EXTERNAL_LOAD_METRICS,
  type AthleticTestType, type Rating,
} from "@shared/athletic-testing";

// ─── Types ─────────────────────────────────────────────────────────────────

interface VelocitySample {
  id: number;
  userId: number;
  exerciseId: number;
  workoutLogId: number;
  repNumber: number;
  meanPropulsiveVelocityMps: number;
  peakVelocityMps: number;
  recordedAt: string;
}

interface LoadVelocityProfile {
  id: number;
  userId: number;
  exerciseId: number;
  slope: number;
  intercept: number;
  rSquared: number;
  mvtMps: number;
  e1RmLb: number;
  baselineVelocityMps: number;
}

interface PowerProfileResponse {
  samples: VelocitySample[];
  profiles: LoadVelocityProfile[];
}

// ─── Design tokens ─────────────────────────────────────────────────────────

const D = {
  bg: C.ink,
  card: C.ink2,
  card2: C.ink3,
  border: C.seam,
  volt: C.volt,
  t1: C.t1,
  t2: C.t2,
  t3: C.t3,
  t4: C.t4,
  emerald: C.emerald,
  amber: C.amber,
  crimson: C.crimson,
  sapphire: C.sapphire,
  orchid: C.orchid,
  sans: "'DM Sans',sans-serif",
  disp: "'Rajdhani',sans-serif",
};

// ─── Lift colours per exercise id (fallback palette) ──────────────────────

const LIFT_COLOURS = [C.volt, C.sapphire, C.orchid, C.amber, C.emerald, C.crimson];
const MAIN_LIFTS: Record<number, string> = { 1: "Squat", 2: "Bench", 3: "Deadlift" };

function liftColor(idx: number) {
  return LIFT_COLOURS[idx % LIFT_COLOURS.length];
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function fmtVel(v: number) {
  return `${v.toFixed(2)} m/s`;
}

// Build chart series: one line per exerciseId, x-axis = date
function buildChartData(samples: VelocitySample[]) {
  const byDate: Record<string, Record<string, number | string>> = {};
  const exerciseIds = Array.from(new Set(samples.map((s) => s.exerciseId)));

  for (const s of samples) {
    const date = fmtDate(s.recordedAt);
    if (!byDate[date]) byDate[date] = { date: String(s.recordedAt) };
    const key = `ex_${s.exerciseId}`;
    const existing = byDate[date][key];
    byDate[date][key] =
      existing == null ? s.meanPropulsiveVelocityMps : ((existing as number) + s.meanPropulsiveVelocityMps) / 2;
  }

  const rows = Object.values(byDate).sort(
    (a, b) => new Date(a.date as string).getTime() - new Date(b.date as string).getTime()
  );
  return { rows, exerciseIds };
}

// Compute % of e1RM vs velocity pairs for load-velocity table
function buildLvTable(samples: VelocitySample[], profile: LoadVelocityProfile) {
  const mine = samples
    .filter((s) => s.exerciseId === profile.exerciseId)
    .map((s) => {
      const pct1rm = profile.e1RmLb > 0
        ? Math.round(((profile.slope * s.meanPropulsiveVelocityMps + profile.intercept) / profile.e1RmLb) * 100)
        : null;
      return {
        date: s.recordedAt,
        mpv: s.meanPropulsiveVelocityMps,
        pct1rm,
      };
    })
    .sort((a, b) => (b.pct1rm ?? 0) - (a.pct1rm ?? 0))
    .slice(0, 6);
  return mine;
}

// Get last sample + 4-week delta for a given exerciseId
function peakStats(samples: VelocitySample[], exerciseId: number) {
  const mine = samples
    .filter((s) => s.exerciseId === exerciseId)
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());

  if (!mine.length) return null;
  const latest = mine[0].peakVelocityMps;

  const fourWeeksAgo = Date.now() - 28 * 24 * 60 * 60 * 1000;
  const older = mine.filter((s) => new Date(s.recordedAt).getTime() < fourWeeksAgo);
  const baseline = older.length ? older[0].peakVelocityMps : null;
  const delta = baseline != null ? latest - baseline : null;

  return { latest, delta };
}

// ─── Sub-components ────────────────────────────────────────────────────────

function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        background: D.card,
        border: `1px solid ${D.border}`,
        borderRadius: 12,
        padding: "20px 24px",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
      <span style={{ color: D.volt }}>{icon}</span>
      <span
        style={{
          color: D.t1,
          fontSize: 15,
          fontWeight: 700,
          fontFamily: D.disp,
          letterSpacing: 0.5,
          textTransform: "uppercase",
        }}
      >
        {children}
      </span>
    </div>
  );
}

// VBT device connect prompt
function ConnectVBTSection() {
  return (
    <Card
      style={{
        background: tint(C.volt, 4),
        border: `1px solid ${tint(C.volt, 18)}`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
        padding: "40px 24px",
        textAlign: "center",
      }}
    >
      <div
        style={{
          width: 64,
          height: 64,
          borderRadius: "50%",
          background: tint(C.volt, 12),
          border: `2px solid ${tint(C.volt, 30)}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Zap size={28} color={D.volt} />
      </div>
      <div>
        <div
          style={{
            color: D.t1,
            fontSize: 18,
            fontWeight: 700,
            fontFamily: D.disp,
            letterSpacing: 0.4,
            marginBottom: 8,
          }}
        >
          Connect a VBT Device
        </div>
        <div
          style={{
            color: D.t3,
            fontSize: 13,
            fontFamily: D.sans,
            lineHeight: 1.6,
            maxWidth: 420,
          }}
        >
          Velocity-based training sensors (like GymAware, Push Band, or Beast Sensor) attach to the
          bar and measure real-time bar speed. This data drives your power profile, force-velocity
          curve, and peak RFD analysis.
        </div>
      </div>
      <button
        style={{
          background: D.volt,
          color: "#000",
          border: "none",
          borderRadius: 8,
          padding: "10px 28px",
          fontSize: 13,
          fontWeight: 700,
          fontFamily: D.sans,
          cursor: "pointer",
          letterSpacing: 0.5,
        }}
      >
        Connect VBT Device
      </button>
      <div style={{ color: D.t4, fontSize: 11, fontFamily: D.sans }}>
        Compatible: GymAware RS, Push Band 2.0, Beast Sensor, OpenBarbell, Vmaxpro
      </div>
    </Card>
  );
}

// Power Profile line chart
function PowerProfileChart({
  samples,
  exerciseNames,
}: {
  samples: VelocitySample[];
  exerciseNames: Record<number, string>;
}) {
  const { rows, exerciseIds } = buildChartData(samples);

  const tooltipStyle: CSSProperties = {
    background: D.card2,
    border: `1px solid ${D.border}`,
    borderRadius: 8,
    color: D.t1,
    fontFamily: D.sans,
    fontSize: 12,
  };

  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={tint(C.seam, 60)} strokeDasharray="3 3" />
        <XAxis
          dataKey="date"
          tickFormatter={(v) => fmtDate(v)}
          tick={{ fill: D.t4, fontSize: 10, fontFamily: D.sans }}
          axisLine={{ stroke: D.border }}
          tickLine={false}
        />
        <YAxis
          tickFormatter={(v) => `${Number(v).toFixed(2)}`}
          tick={{ fill: D.t4, fontSize: 10, fontFamily: D.sans }}
          axisLine={false}
          tickLine={false}
          unit=" m/s"
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => fmtDate(v)}
          formatter={(val: number, name: string) => [
            fmtVel(val),
            name.replace("ex_", "Ex "),
          ]}
        />
        <Legend
          wrapperStyle={{ fontSize: 11, fontFamily: D.sans, color: D.t4 }}
          formatter={(val) => {
            const id = Number(val.replace("ex_", ""));
            return exerciseNames[id] || `Exercise ${id}`;
          }}
        />
        {exerciseIds.map((id, idx) => (
          <Line
            key={id}
            type="monotone"
            dataKey={`ex_${id}`}
            stroke={liftColor(idx)}
            strokeWidth={2}
            dot={{ r: 3, fill: liftColor(idx) }}
            activeDot={{ r: 5 }}
            connectNulls
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

// Load-velocity table for one profile
function LVProfileTable({
  profile,
  samples,
  exerciseName,
  color,
}: {
  profile: LoadVelocityProfile;
  samples: VelocitySample[];
  exerciseName: string;
  color: string;
}) {
  const rows = buildLvTable(samples, profile);

  return (
    <div
      style={{
        background: D.card2,
        border: `1px solid ${D.border}`,
        borderRadius: 10,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "10px 16px",
          background: tint(color, 8),
          borderBottom: `1px solid ${D.border}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ color: color, fontSize: 12, fontWeight: 700, fontFamily: D.disp, letterSpacing: 0.5 }}>
          {exerciseName.toUpperCase()}
        </span>
        <span style={{ color: D.t4, fontSize: 10, fontFamily: D.sans }}>
          R² = {profile.rSquared.toFixed(3)} | MVT = {profile.mvtMps.toFixed(2)} m/s
        </span>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: `1px solid ${D.border}` }}>
            {["Date", "% 1RM", "MPV (m/s)"].map((h) => (
              <th
                key={h}
                style={{
                  padding: "6px 16px",
                  color: D.t4,
                  fontSize: 10,
                  fontFamily: D.sans,
                  fontWeight: 600,
                  textAlign: "left",
                  letterSpacing: 1,
                  textTransform: "uppercase",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={3}
                style={{
                  padding: "14px 16px",
                  color: D.t4,
                  fontSize: 12,
                  fontFamily: D.sans,
                  textAlign: "center",
                }}
              >
                No velocity data recorded yet
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr
                key={i}
                style={{ borderBottom: i < rows.length - 1 ? `1px solid ${tint(C.seam, 50)}` : "none" }}
              >
                <td style={{ padding: "8px 16px", color: D.t3, fontSize: 12, fontFamily: D.sans }}>
                  {fmtDate(row.date)}
                </td>
                <td style={{ padding: "8px 16px", color: D.t1, fontSize: 12, fontWeight: 700, fontFamily: D.sans }}>
                  {row.pct1rm != null ? `${row.pct1rm}%` : "—"}
                </td>
                <td style={{ padding: "8px 16px" }}>
                  <span
                    style={{
                      color,
                      fontSize: 12,
                      fontWeight: 700,
                      fontFamily: D.sans,
                    }}
                  >
                    {row.mpv.toFixed(2)}
                  </span>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// Peak velocity card for a main lift
function PeakVelocityCard({
  label,
  stats,
  color,
}: {
  label: string;
  stats: { latest: number; delta: number | null } | null;
  color: string;
}) {
  const trendUp = stats?.delta != null && stats.delta > 0;
  const trendDown = stats?.delta != null && stats.delta < 0;

  return (
    <div
      style={{
        flex: "1 1 0",
        minWidth: 140,
        background: D.card2,
        border: `1px solid ${D.border}`,
        borderRadius: 10,
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <Label color={color}>{label}</Label>
      {stats ? (
        <>
          <Num size={28} color={D.t1} unit="m/s">
            {stats.latest.toFixed(2)}
          </Num>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {stats.delta != null ? (
              <>
                <TrendingUp
                  size={13}
                  color={trendUp ? C.emerald : trendDown ? C.crimson : D.t4}
                  style={{ transform: trendDown ? "scaleY(-1)" : "none" }}
                />
                <span
                  style={{
                    color: trendUp ? C.emerald : trendDown ? C.crimson : D.t4,
                    fontSize: 11,
                    fontFamily: D.sans,
                    fontWeight: 600,
                  }}
                >
                  {stats.delta > 0 ? "+" : ""}
                  {stats.delta.toFixed(2)} m/s vs 4 wks
                </span>
              </>
            ) : (
              <span style={{ color: D.t4, fontSize: 11, fontFamily: D.sans }}>No 4-week baseline</span>
            )}
          </div>
        </>
      ) : (
        <span style={{ color: D.t4, fontSize: 12, fontFamily: D.sans }}>No data</span>
      )}
    </div>
  );
}

// RFD explanation card
function RFDExplainerCard() {
  return (
    <Card style={{ borderLeft: `3px solid ${D.volt}` }}>
      <SectionTitle icon={<Activity size={17} />}>What is RFD?</SectionTitle>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p style={{ color: D.t2, fontSize: 13, fontFamily: D.sans, lineHeight: 1.7, margin: 0 }}>
          <strong style={{ color: D.t1 }}>Rate of Force Development (RFD)</strong> is how quickly
          your muscles can generate force — the "explosive" component of strength. While maximal
          strength (1RM) measures the ceiling, RFD determines how fast you reach it.
        </p>
        <p style={{ color: D.t2, fontSize: 13, fontFamily: D.sans, lineHeight: 1.7, margin: 0 }}>
          <strong style={{ color: D.t1 }}>Mean Propulsive Velocity (MPV)</strong> is the average
          bar speed during the accelerating portion of a lift. Higher MPV at a given % of 1RM
          indicates greater power expression and neuromuscular efficiency.
        </p>
        <p style={{ color: D.t2, fontSize: 13, fontFamily: D.sans, lineHeight: 1.7, margin: 0 }}>
          <strong style={{ color: D.t1 }}>Why it matters:</strong> For sprinters, jumpers, and
          combat athletes, RFD often correlates more with field performance than raw 1RM. Tracking
          velocity across loads reveals your personal force-velocity profile and identifies whether
          you need more strength, speed-strength, or pure speed work.
        </p>
        <div
          style={{
            background: tint(D.volt, 5),
            border: `1px solid ${tint(D.volt, 15)}`,
            borderRadius: 8,
            padding: "10px 14px",
          }}
        >
          <span style={{ color: D.t3, fontSize: 12, fontFamily: D.sans }}>
            <strong style={{ color: D.volt }}>Pro tip:</strong> A drop in MPV at sub-maximal loads
            (e.g., 60% 1RM) can be an early indicator of accumulated fatigue — often before
            subjective soreness or performance decline becomes apparent.
          </span>
        </div>
      </div>
    </Card>
  );
}

// Empty state when no data at all
function EmptyState() {
  return (
    <div
      style={{
        textAlign: "center",
        padding: "60px 24px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
      }}
    >
      <div
        style={{
          width: 72,
          height: 72,
          borderRadius: "50%",
          background: tint(C.volt, 8),
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          border: `2px solid ${tint(C.volt, 22)}`,
        }}
      >
        <BarChart3 size={30} color={C.volt} />
      </div>
      <div style={{ color: D.t1, fontSize: 18, fontWeight: 700, fontFamily: D.disp }}>
        Start tracking with a VBT device
      </div>
      <div
        style={{
          color: D.t4,
          fontSize: 13,
          fontFamily: D.sans,
          lineHeight: 1.6,
          maxWidth: 360,
        }}
      >
        Connect a bar speed sensor to begin building your personal power profile, load-velocity
        curve, and RFD analytics.
      </div>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────

// Athletic / field-sport testing — record jump/sprint/agility, see rating vs
// sex-specific norms + best/latest + derived peak power. Fills the team-sport
// gap the audit flagged (the rest of the page is strength/VBT-focused).
type AthleticByType = {
  type: AthleticTestType;
  def: { label: string; unit: string; higherIsBetter: boolean; blurb: string };
  latest: { value: number; testedAt: string } | null;
  best: { value: number } | null;
  score: { rating: Rating; ratingLabel: string; percentile: number } | null;
};
type AthleticResp = { byType: AthleticByType[]; peakPowerW: number | null };

const RATING_COLOR: Record<Rating, string> = {
  poor: C.crimson, below_average: C.crimson, average: C.amber,
  good: C.emerald, excellent: C.emerald, elite: C.volt,
};

function AthleticTestingSection() {
  const { toast } = useToast();
  const { data } = useQuery<AthleticResp>({ queryKey: ["/api/athletic-tests"] });
  const [openType, setOpenType] = useState<AthleticTestType | null>(null);
  const [value, setValue] = useState("");
  const [jumpCm, setJumpCm] = useState("");
  const [contactMs, setContactMs] = useState("");
  const addMut = useMutation({
    mutationFn: async (payload: any) => apiRequest("POST", "/api/athletic-tests", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/athletic-tests"] });
      setOpenType(null); setValue(""); setJumpCm(""); setContactMs("");
      toast({ title: "Test recorded" });
    },
    onError: (e: any) => toast({ title: "Could not save", description: e?.message, variant: "destructive" }),
  });
  const submit = (type: AthleticTestType) => {
    if (type === "rsi" && !value) {
      const jc = parseFloat(jumpCm), cm = parseFloat(contactMs);
      if (!(jc > 0) || !(cm > 0)) { toast({ title: "Enter RSI, or jump height + contact time", variant: "destructive" }); return; }
      addMut.mutate({ testType: type, jumpHeightCm: jc, contactTimeMs: cm });
      return;
    }
    const v = parseFloat(value);
    if (!(v > 0)) { toast({ title: "Enter a value", variant: "destructive" }); return; }
    addMut.mutate({ testType: type, value: v });
  };

  const byType = data?.byType ?? [];
  return (
    <Card>
      <SectionTitle icon={<Activity size={17} />}>Athletic Testing</SectionTitle>
      {data?.peakPowerW != null && (
        <div style={{ marginBottom: 14, fontSize: 12, color: D.t3 }}>
          Estimated peak power (Sayers, from vertical jump): <span style={{ color: C.volt, fontWeight: 800 }}>{data.peakPowerW} W</span>
        </div>
      )}
      <div style={{ display: "grid", gap: 10 }}>
        {ATHLETIC_TEST_TYPES.map((type) => {
          const row = byType.find((b) => b.type === type);
          const def = ATHLETIC_TESTS[type];
          const open = openType === type;
          const score = row?.score ?? null;
          return (
            <div key={type} data-testid={`row-athletic-${type}`} style={{ border: `1px solid ${D.border}`, borderRadius: 10, padding: "11px 13px", background: D.card2 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: D.t1 }}>{def.label}</div>
                  <div style={{ fontSize: 10, color: D.t4, marginTop: 1 }}>{def.blurb}</div>
                </div>
                {row?.latest ? (
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: D.t1 }}>{row.latest.value}<span style={{ fontSize: 10, color: D.t4 }}> {def.unit}</span></div>
                    {row.best && <div style={{ fontSize: 9, color: D.t4 }}>best {row.best.value}{def.unit}</div>}
                  </div>
                ) : (
                  <span style={{ fontSize: 11, color: D.t4 }}>no data</span>
                )}
                {score && (
                  <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, color: RATING_COLOR[score.rating], background: tint(RATING_COLOR[score.rating], 12), border: `1px solid ${tint(RATING_COLOR[score.rating], 38)}`, borderRadius: 999, padding: "2px 8px" }} data-testid={`badge-rating-${type}`}>
                    {RATING_LABELS[score.rating]}
                  </span>
                )}
                <button onClick={() => setOpenType(open ? null : type)} data-testid={`button-athletic-add-${type}`} style={{ padding: "5px 10px", borderRadius: 8, background: open ? "transparent" : C.volt, color: open ? D.t3 : C.ink, border: open ? `1px solid ${D.border}` : "none", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>
                  {open ? "Cancel" : "Log"}
                </button>
              </div>
              {open && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  {type === "rsi" ? (
                    <>
                      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="RSI (m/s)" type="number" data-testid="input-rsi-value" style={inputStyle} />
                      <span style={{ fontSize: 11, color: D.t4 }}>or</span>
                      <input value={jumpCm} onChange={(e) => setJumpCm(e.target.value)} placeholder="jump cm" type="number" data-testid="input-rsi-jump" style={{ ...inputStyle, width: 90 }} />
                      <input value={contactMs} onChange={(e) => setContactMs(e.target.value)} placeholder="contact ms" type="number" data-testid="input-rsi-contact" style={{ ...inputStyle, width: 100 }} />
                    </>
                  ) : (
                    <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={def.unit} type="number" data-testid={`input-athletic-value-${type}`} style={inputStyle} />
                  )}
                  <button onClick={() => submit(type)} disabled={addMut.isPending} data-testid={`button-athletic-save-${type}`} style={{ padding: "8px 16px", borderRadius: 8, background: C.volt, color: C.ink, border: "none", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>Save</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 10, color: D.t4, marginTop: 12, lineHeight: 1.4 }}>
        Ratings are adult athletic-population coaching references, not lab percentiles.
      </div>
    </Card>
  );
}

const inputStyle: CSSProperties = {
  width: 110, padding: "8px 10px", borderRadius: 8,
  background: C.ink, border: `1px solid ${C.seam}`, color: C.t1, fontSize: 13,
};

// External (GPS) load — log a session's running output and read the
// acute:chronic workload ratio per metric (same sweet-spot logic as internal
// strength load). Fills the team-sport external-load gap.
type ExternalLoadResp = {
  sessions: Array<{ id: number; sessionDate: string; totalDistanceM: number | null; highSpeedDistanceM: number | null; sprintCount: number | null; topSpeedKmh: number | null; playerLoad: number | null }>;
  acute: Record<string, number>;
  acwr: Record<string, number | null>;
};
function ExternalLoadSection() {
  const { toast } = useToast();
  const { data } = useQuery<ExternalLoadResp>({ queryKey: ["/api/external-load"] });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const addMut = useMutation({
    mutationFn: async (payload: any) => apiRequest("POST", "/api/external-load", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/external-load"] });
      setForm({}); setOpen(false);
      toast({ title: "Session logged" });
    },
    onError: (e: any) => toast({ title: "Could not save", description: e?.message, variant: "destructive" }),
  });
  const submit = () => {
    const payload: Record<string, number> = {};
    for (const m of EXTERNAL_LOAD_METRICS) {
      const v = parseFloat(form[m.key]);
      if (Number.isFinite(v)) payload[m.key] = v;
    }
    if (Object.keys(payload).length === 0) { toast({ title: "Enter at least one metric", variant: "destructive" }); return; }
    addMut.mutate(payload);
  };
  const acwrColor = (r: number | null): string =>
    r == null ? D.t4 : r > 1.5 ? C.crimson : r >= 0.8 && r <= 1.3 ? C.emerald : C.amber;
  return (
    <Card>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <SectionTitle icon={<TrendingUp size={17} />}>External Load (GPS)</SectionTitle>
        <button onClick={() => setOpen(!open)} data-testid="button-external-load-toggle" style={{ padding: "5px 12px", borderRadius: 8, background: open ? "transparent" : C.volt, color: open ? D.t3 : C.ink, border: open ? `1px solid ${D.border}` : "none", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>{open ? "Cancel" : "Log session"}</button>
      </div>
      {open && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6, marginBottom: 12 }}>
          {EXTERNAL_LOAD_METRICS.map((m) => (
            <input key={m.key} type="number" placeholder={`${m.label}${m.unit ? ` (${m.unit})` : ""}`} value={form[m.key] ?? ""} onChange={(e) => setForm({ ...form, [m.key]: e.target.value })} data-testid={`input-extload-${m.key}`} style={{ ...inputStyle, width: 150 }} />
          ))}
          <button onClick={submit} disabled={addMut.isPending} data-testid="button-external-load-save" style={{ padding: "8px 16px", borderRadius: 8, background: C.volt, color: C.ink, border: "none", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>Save</button>
        </div>
      )}
      {/* ACWR chips per metric */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {EXTERNAL_LOAD_METRICS.map((m) => {
          const acute = data?.acute?.[m.key] ?? 0;
          const r = data?.acwr?.[m.key] ?? null;
          return (
            <div key={m.key} data-testid={`chip-extload-${m.key}`} style={{ flex: "1 1 130px", minWidth: 0, border: `1px solid ${D.border}`, borderRadius: 10, padding: "9px 11px", background: D.card2 }}>
              <div style={{ fontSize: 10, color: D.t4, textTransform: "uppercase", letterSpacing: 0.5 }}>{m.label}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: D.t1, marginTop: 2 }}>{Math.round(acute)}<span style={{ fontSize: 9, color: D.t4 }}> {m.unit || ""}/7d</span></div>
              <div style={{ fontSize: 10, fontWeight: 700, color: acwrColor(r), marginTop: 1 }}>{r == null ? "ACWR —" : `ACWR ${r.toFixed(2)}`}</div>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 10, color: D.t4, marginTop: 10, lineHeight: 1.4 }}>
        ACWR sweet spot 0.8–1.3; &gt;1.5 = spike (injury-risk window). Acute = trailing 7 days.
      </div>
    </Card>
  );
}

export default function PowerProfilePage() {
  const { data, isLoading, isError } = useQuery<PowerProfileResponse>({
    queryKey: ["/api/power-profile"],
  });

  const samples = data?.samples ?? [];
  const profiles = data?.profiles ?? [];
  const hasData = samples.length > 0;

  // Build a simple exercise name map: prefer MAIN_LIFTS, fallback to "Exercise N"
  const exerciseNames: Record<number, string> = {};
  for (const s of samples) {
    exerciseNames[s.exerciseId] = MAIN_LIFTS[s.exerciseId] || `Exercise ${s.exerciseId}`;
  }

  return (
    <div
      data-testid="page-power-profile"
      style={{
        minHeight: "100vh",
        background: D.bg,
        color: D.t1,
        fontFamily: D.sans,
        padding: "24px 16px 64px",
        maxWidth: 880,
        margin: "0 auto",
      }}
    >
      {/* Page header */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <Zap size={22} color={C.volt} />
          <span
            style={{
              color: D.t1,
              fontSize: 22,
              fontWeight: 700,
              fontFamily: D.disp,
              letterSpacing: 1,
              textTransform: "uppercase",
            }}
          >
            Power Profile
          </span>
        </div>
        <div style={{ color: D.t4, fontSize: 13 }}>
          Rate of Force Development &amp; Velocity-Based Training Analytics
        </div>
      </div>

      {isLoading ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
            paddingTop: 80,
          }}
        >
          <Dots color={C.volt} size={8} />
          <span style={{ color: D.t4, fontSize: 13 }}>Loading velocity data…</span>
        </div>
      ) : isError ? (
        <Card>
          <div style={{ color: C.crimson, fontSize: 13 }}>
            Failed to load power profile data. Please refresh.
          </div>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* VBT connect prompt if no velocity data */}
          {!hasData && <ConnectVBTSection />}

          {/* Empty state if truly nothing */}
          {!hasData && <EmptyState />}

          {hasData && (
            <>
              {/* Power Profile Chart */}
              <Card>
                <SectionTitle icon={<BarChart3 size={17} />}>MPV Trends by Lift</SectionTitle>
                <div style={{ color: D.t4, fontSize: 12, marginBottom: 16 }}>
                  Mean Propulsive Velocity over time — higher is more explosive at that load.
                </div>
                <PowerProfileChart samples={samples} exerciseNames={exerciseNames} />
              </Card>

              {/* Load-Velocity Profile table */}
              {profiles.length > 0 && (
                <Card>
                  <SectionTitle icon={<Activity size={17} />}>Load-Velocity Profile</SectionTitle>
                  <div style={{ color: D.t4, fontSize: 12, marginBottom: 16 }}>
                    Your personal force-velocity curve — % of 1RM versus bar velocity (m/s).
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {profiles.map((p, idx) => (
                      <LVProfileTable
                        key={p.id}
                        profile={p}
                        samples={samples}
                        exerciseName={exerciseNames[p.exerciseId] || `Exercise ${p.exerciseId}`}
                        color={liftColor(idx)}
                      />
                    ))}
                  </div>
                </Card>
              )}

              {/* Peak Velocity Cards */}
              <Card>
                <SectionTitle icon={<TrendingUp size={17} />}>Peak Velocity — Main Lifts</SectionTitle>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                  {([
                    { id: 1, label: "Squat", color: C.volt },
                    { id: 2, label: "Bench", color: C.sapphire },
                    { id: 3, label: "Deadlift", color: C.orchid },
                  ] as const).map(({ id, label, color }) => (
                    <PeakVelocityCard
                      key={id}
                      label={label}
                      stats={peakStats(samples, id)}
                      color={color}
                    />
                  ))}
                </div>
              </Card>

              <Rule color={C.seam} />
            </>
          )}

          {/* Athletic / field-sport testing — always shown */}
          <AthleticTestingSection />

          {/* External (GPS) load — always shown */}
          <ExternalLoadSection />

          {/* RFD explainer — always shown */}
          <RFDExplainerCard />
        </div>
      )}
    </div>
  );
}
