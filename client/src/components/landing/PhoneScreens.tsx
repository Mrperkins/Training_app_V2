import { Activity, Dumbbell, Flame, TrendingUp, Target, BarChart3, CheckCircle2, Users } from "lucide-react";
import { C, tint } from "@/lib/volt";

const labelStyle: React.CSSProperties = {
  fontSize: 9,
  letterSpacing: "0.16em",
  textTransform: "uppercase",
  color: C.t4,
  fontWeight: 700,
  fontFamily: "'DM Sans',sans-serif",
};

const heading: React.CSSProperties = {
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.02em",
  color: C.t1,
};

const card: React.CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 10,
  padding: 10,
};

function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <div style={{ height: 4, background: C.seam, borderRadius: 2, overflow: "hidden" }}>
      <div style={{ width: `${Math.min(100, Math.max(0, pct))}%`, height: "100%", background: color }} />
    </div>
  );
}

export function ProgressScreen() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={labelStyle}>Progress</span>
        <span style={{ ...labelStyle, color: C.volt }}>Week 4</span>
      </div>
      <div style={card}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
          <span style={{ ...heading, fontSize: 28, color: C.volt }}>28.4K</span>
          <span style={{ fontSize: 11, color: C.t4 }}>lbs vol</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
          <TrendingUp style={{ width: 11, height: 11, color: C.emerald }} />
          <span style={{ fontSize: 10, color: C.emerald, fontWeight: 700 }}>+17.8%</span>
          <span style={{ fontSize: 10, color: C.t4 }}>vs last week</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 36, marginTop: 10 }}>
          {[62, 58, 72, 55, 84, 30, 0].map((v, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: Math.max(4, (v / 84) * 36),
                background: i === 4 ? C.volt : v > 0 ? tint(C.volt, 35) : C.ink4,
                borderRadius: 2,
              }}
            />
          ))}
        </div>
      </div>
      <div style={{ ...card, display: "flex", justifyContent: "space-between" }}>
        <div>
          <span style={labelStyle}>Streak</span>
          <div style={{ ...heading, fontSize: 20, color: C.amber, marginTop: 2 }}>14</div>
          <span style={{ fontSize: 9, color: C.t4 }}>days</span>
        </div>
        <Flame style={{ width: 28, height: 28, color: C.amber }} />
      </div>
      <div style={card}>
        <span style={labelStyle}>PR · Bench Press</span>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
          <span style={{ ...heading, fontSize: 18 }}>210 lb</span>
          <CheckCircle2 style={{ width: 14, height: 14, color: C.emerald }} />
        </div>
      </div>
    </div>
  );
}

export function WorkoutScreen() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={labelStyle}>Push Day A</span>
        <span style={{ ...labelStyle, color: C.volt }}>3/6</span>
      </div>
      <div style={card}>
        <span style={labelStyle}>Current</span>
        <div style={{ ...heading, fontSize: 16, marginTop: 3 }}>Bench Press</div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
          <div>
            <span style={labelStyle}>Sets</span>
            <div style={{ ...heading, fontSize: 18, color: C.t1 }}>4 × 8</div>
          </div>
          <div>
            <span style={labelStyle}>Target</span>
            <div style={{ ...heading, fontSize: 18, color: C.volt }}>185</div>
          </div>
          <div>
            <span style={labelStyle}>RPE</span>
            <div style={{ ...heading, fontSize: 18, color: C.amber }}>8</div>
          </div>
        </div>
      </div>
      <div style={card}>
        <span style={labelStyle}>Set 3 of 4</span>
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              style={{
                flex: 1,
                height: 22,
                borderRadius: 6,
                background: s < 3 ? tint(C.emerald, 18) : s === 3 ? tint(C.volt, 18) : C.ink4,
                border: `1px solid ${s === 3 ? C.volt : s < 3 ? tint(C.emerald, 32) : C.seam}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 700,
                color: s < 3 ? C.emerald : s === 3 ? C.volt : C.t4,
              }}
            >
              {s < 3 ? "✓" : s}
            </div>
          ))}
        </div>
      </div>
      <div style={{ ...card, textAlign: "center", background: tint(C.volt, 8), border: `1px solid ${tint(C.volt, 24)}` }}>
        <span style={{ ...labelStyle, color: C.volt }}>Rest</span>
        <div style={{ ...heading, fontSize: 22, color: C.volt, marginTop: 2 }}>1:45</div>
      </div>
    </div>
  );
}

export function TrainerScreen() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={labelStyle}>Roster</span>
        <Users style={{ width: 12, height: 12, color: C.t4 }} />
      </div>
      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <div>
            <div style={{ ...heading, fontSize: 13 }}>Marcus J.</div>
            <span style={{ fontSize: 9, color: C.t4 }}>Hypertrophy · 94%</span>
          </div>
          <span style={{ fontSize: 9, color: C.emerald, fontWeight: 700 }}>ELITE</span>
        </div>
        <Bar pct={94} color={C.emerald} />
      </div>
      <div style={{ ...card, borderColor: tint(C.amber, 28) }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <div>
            <div style={{ ...heading, fontSize: 13 }}>Keisha T.</div>
            <span style={{ fontSize: 9, color: C.amber }}>Protein 38% low</span>
          </div>
          <span style={{ fontSize: 9, color: C.amber, fontWeight: 700 }}>ALERT</span>
        </div>
        <Bar pct={62} color={C.amber} />
      </div>
      <div style={{ ...card, borderColor: tint(C.crimson, 28) }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <div>
            <div style={{ ...heading, fontSize: 13 }}>Priya S.</div>
            <span style={{ fontSize: 9, color: C.crimson }}>3 sessions missed</span>
          </div>
          <span style={{ fontSize: 9, color: C.crimson, fontWeight: 700 }}>RISK</span>
        </div>
        <Bar pct={32} color={C.crimson} />
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <div style={{ ...card, flex: 1, textAlign: "center" }}>
          <span style={labelStyle}>Active</span>
          <div style={{ ...heading, fontSize: 16, color: C.volt }}>62</div>
        </div>
        <div style={{ ...card, flex: 1, textAlign: "center" }}>
          <span style={labelStyle}>MRR</span>
          <div style={{ ...heading, fontSize: 16, color: C.volt }}>$4.2K</div>
        </div>
      </div>
    </div>
  );
}

export function ExercisesScreen() {
  const list = [
    { name: "Barbell Squat", muscle: "Quads", icon: Dumbbell },
    { name: "RDL", muscle: "Hamstrings", icon: Activity },
    { name: "Bench Press", muscle: "Chest", icon: Target },
    { name: "Pull-up", muscle: "Back", icon: BarChart3 },
    { name: "OHP", muscle: "Shoulders", icon: Dumbbell },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={labelStyle}>Exercises</span>
        <span style={{ ...labelStyle, color: C.volt }}>240+</span>
      </div>
      <div
        style={{
          background: C.ink2,
          border: `1px solid ${C.seam}`,
          borderRadius: 8,
          padding: "6px 10px",
          fontSize: 10,
          color: C.t4,
        }}
      >
        Search lifts…
      </div>
      {list.map((it, i) => (
        <div key={i} style={{ ...card, display: "flex", alignItems: "center", gap: 8, padding: 8 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              background: tint(C.volt, 12),
              border: `1px solid ${tint(C.volt, 24)}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <it.icon style={{ width: 14, height: 14, color: C.volt }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...heading, fontSize: 11 }}>{it.name}</div>
            <div style={{ fontSize: 9, color: C.t4 }}>{it.muscle}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export const PHONE_SCREENS = [
  { key: "progress", label: "Progress", Component: ProgressScreen },
  { key: "workout", label: "Workout", Component: WorkoutScreen },
  { key: "trainer", label: "Trainer", Component: TrainerScreen },
  { key: "exercises", label: "Exercises", Component: ExercisesScreen },
];
